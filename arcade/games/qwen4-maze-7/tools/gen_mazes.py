#!/usr/bin/env python3
"""Generate the five GLIMMERLOOP sectors (round 3).

Every maze gets its own SILHOUETTE: a mask function says which tiles are
"inside" the maze.  Tiles outside the mask are void — the renderer shows the
themed scene there and draws a glowing outline around the silhouette.  The
corridors are the borders between the remaining wall pieces, so the wall
masses read as long blocks and L/T/U shapes instead of a field of 1x1 posts.

Method per maze:
  1. DFS randomised backtracker spanning tree over the inside cells
     (cells at odd tile coordinates), pen cells excluded.
  2. Carve the maze's wrap-around tunnel rows (full-width floor rows; the
     row must lie inside the mask so the wrap never pokes outside).
  3. Seal the 3x2 hunter pen, open the door tile above it.
  4. Repair until mazecheck.check() reports 0 dead ends, 0 trap cells,
     0 open 2x2 blocks, longest corridor <= 8:
       a. braid every leaf (carve a slot to any inside neighbour cell —
          the new edge shares a cycle with the tree path, killing both the
          dead end and any bridge it formed),
       b. kill remaining bridges (carve a slot whose two cells lie in
          different components of the graph minus the bridge edge),
       c. split corridors longer than 8 near the middle.
  5. Try several seeds; keep the first candidate that passes everything,
     including 1-2 tunnels and tiles-per-junction <= 6.5.

Also picks per-maze surge-star tiles and the player start (nearest odd/odd
floor tiles to spread-out targets), and writes:
  mazes.json   — grids for `python3 mazecheck.py mazes.json` (void = '#')
  js/mazes.js  — what the game loads: grid, outline rows ('#' wall, '.'
                 floor, ' ' void), tunnelRows, surges, start, diff knobs.

Deterministic given the seed list.  Run from the game folder:
  python3 tools/gen_mazes.py
"""
import json
import os
import random
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import mazecheck  # noqa: E402

W = H = 21
NC = 10
PEN_CELLS = {(4, 5), (5, 5)}
PEN_TILES = {(x, y) for x in range(9, 12) for y in range(10, 12)}
DOOR = (10, 9)
DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


# --- silhouettes -------------------------------------------------------------
def m_rect(x, y):
    """Full 21x21 board — the baseline."""
    return True


def m_octagon(x, y, c=5):
    """Octagon: all four corners chamfered diagonally."""
    return not (
        x + y < c
        or (W - 1 - x) + y < c
        or x + (H - 1 - y) < c
        or (W - 1 - x) + (H - 1 - y) < c
    )


def m_cross(x, y, c=6):
    """Cross/plus: the four corner squares cut away."""
    return not (
        (x < c and y < c)
        or (W - 1 - x < c and y < c)
        or (x < c and H - 1 - y < c)
        or (W - 1 - x < c and H - 1 - y < c)
    )


def m_lens(x, y, R=13):
    """Lens/eye: |dx|+|dy| <= R — flat top and bottom, pointed sides."""
    return abs(x - 10) + abs(y - 10) <= R


def m_house(x, y, c=7):
    """House: a pitched roof (top corners chamfered), square body below."""
    return not (x + y < c or (W - 1 - x) + y < c)


def m_vault(x, y, r=11.4, cy=10.5, c=4):
    """Sunrise arch: a true dome over straight sides, tapered base.
    Iteration 5: the dome circle is smaller (r 12.6 -> 11.4) so it is no
    longer clipped flat by the board edges — row 0 is 9 tiles wide and the
    curvature runs through row 5 before the sides go straight, so the top
    reads as a dome beside the cross/lens/house of the other sectors.
    The base corners chamfer one row deeper and two tiles narrower than
    round 4 (c 3 -> 4: rows 17-20 taper 21 -> 19 -> 17 -> 15 -> 13) so the
    bottom reads as a tapered vault foot, not cut corners. A deeper taper
    (c=5, rows 16-20 down to 11) was measured and rejected: it costs 10
    floor tiles and drops the competent bot's sector-1 session to 44.7 s,
    under the session bar. The tunnel row (y=7) stays full width."""
    if y < cy:
        return (x - 10) ** 2 + (y - cy) ** 2 <= r * r
    return not (x + (H - 1 - y) < c or (W - 1 - x) + (H - 1 - y) < c)


def tile_to_cell(x, y):
    if x % 2 == 1 and y % 2 == 1:
        return (x // 2, y // 2)
    return None


def cell_ok(c, mask):
    if c is None or c in PEN_CELLS:
        return False
    if not (0 <= c[0] < NC and 0 <= c[1] < NC):
        return False
    return mask(c[0] * 2 + 1, c[1] * 2 + 1)


def inside_floor(mask, x, y):
    return 0 <= x < W and 0 <= y < H and mask(x, y)


def nbrs(g, x, y):
    for dx, dy in DIRS:
        nx, ny = x + dx, y + dy
        if ny < 0 or ny >= H:
            continue
        if nx < 0 or nx >= W:
            if g[y][0] != "#" and g[y][W - 1] != "#":
                nx %= W
            else:
                continue
        if g[ny][nx] != "#":
            yield nx, ny


def degree(g, x, y):
    return len(set(nbrs(g, x, y)))


def floor_tiles(g):
    return [(x, y) for y in range(H) for x in range(W) if g[y][x] != "#"]


def set_tile(g, x, y, ch):
    g[y] = g[y][:x] + ch + g[y][x + 1:]


def wall_slot_between(c1, c2):
    tx = c1[0] + c2[0] + 1
    ty = c1[1] + c2[1] + 1
    if 0 < tx < W - 1 and 0 < ty < H - 1:
        return tx, ty
    return None


def carveable(g, x, y, mask):
    """Interior wall slot between two existing inside (non-pen) cells."""
    if not (0 < x < W - 1 and 0 < y < H - 1):
        return False
    if (x, y) in PEN_TILES or g[y][x] != "#":
        return False
    if not mask(x, y):
        return False
    cells = [tile_to_cell(x + dx, y + dy) for dx, dy in DIRS]
    cells = [c for c in cells if cell_ok(c, mask)]
    return len(cells) == 2


def creates_2x2(g, x, y):
    """Would carving floor at (x,y) complete an open 2x2 floor block?"""
    for dx in (-1, 0):
        for dy in (-1, 0):
            ok = True
            for ax in (0, 1):
                for ay in (0, 1):
                    nx, ny = x + dx + ax, y + dy + ay
                    if not (0 <= nx < W and 0 <= ny < H):
                        ok = False
                        break
                    if g[ny][nx] != ".":
                        ok = False
                        break
                if not ok:
                    break
            if ok:
                return True
    return False


def completes_post(g, x, y):
    """Would carving floor at (x,y) complete all four slots around one of
    the diagonal corner tiles — isolating that corner as a 1x1 post?"""
    for dx in (-1, 1):
        for dy in (-1, 1):
            cx, cy = x + dx, y + dy
            if not (0 < cx < W - 1 and 0 < cy < H - 1):
                continue
            if g[cy][cx] != "#":
                continue  # corner itself is floor: cannot become a post
            slots = (
                (cx - 1, cy),
                (cx + 1, cy),
                (cx, cy - 1),
                (cx, cy + 1),
            )
            others = [s for s in slots if s != (x, y)]
            if all(
                0 <= s[0] < W and 0 <= s[1] < H and g[s[1]][s[0]] == "."
                for s in others
            ):
                return True
    return False


def carve_safe(g, x, y, mask):
    """Carve a wall slot unless it opens a 2x2 room; False if unsafe."""
    if not carveable(g, x, y, mask) or creates_2x2(g, x, y):
        return False
    set_tile(g, x, y, ".")
    return True


def all_slots(g, mask):
    out = []
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if carveable(g, x, y, mask):
                out.append((x, y))
    return out


def slot_cells(g, x, y, mask):
    cs = [tile_to_cell(x + dx, y + dy) for dx, dy in DIRS]
    return [c for c in cs if cell_ok(c, mask)]


def pick_start_cell(mask, rng, want=(9, 17)):
    """Odd/odd inside cell nearest `want` (jittered among equals)."""
    cands = []
    for cy in range(NC):
        for cx in range(NC):
            c = (cx, cy)
            if not cell_ok(c, mask):
                continue
            tx, ty = cx * 2 + 1, cy * 2 + 1
            d = (tx - want[0]) ** 2 + (ty - want[1]) ** 2
            if d <= 9:
                cands.append((d, c))
    if not cands:
        cands = [
            ((cx * 2 + 1 - want[0]) ** 2 + (cy * 2 + 1 - want[1]) ** 2, (cx, cy))
            for cy in range(NC)
            for cx in range(NC)
            if cell_ok((cx, cy), mask)
        ]
    best = min(d for d, _ in cands)
    pool = [c for d, c in cands if d == best]
    return rng.choice(sorted(pool))


def dfs_tree(rng, g, mask, start_cell):
    visited = {start_cell}
    sx, sy = start_cell[0] * 2 + 1, start_cell[1] * 2 + 1
    set_tile(g, sx, sy, ".")
    stack = [start_cell]
    while stack:
        c = stack[-1]
        opts = []
        for dx, dy in DIRS:
            n = (c[0] + dx, c[1] + dy)
            if cell_ok(n, mask) and n not in visited:
                opts.append((n, (dx, dy)))
        if not opts:
            stack.pop()
            continue
        # prefer edges whose slot does not isolate a corner as a 1x1 post
        def post_risk(nd):
            n, d = nd
            slot = wall_slot_between(c, n)
            return completes_post(g, slot[0], slot[1]) if slot else True
        opts.sort(key=post_risk)
        best = [o for o in opts if not post_risk(o)]
        n, _ = (best or opts)[rng.randrange(len(best or opts))]
        visited.add(n)
        slot = wall_slot_between(c, n)
        set_tile(g, slot[0], slot[1], ".")
        set_tile(g, n[0] * 2 + 1, n[1] * 2 + 1, ".")
        stack.append(n)
    return visited


def carve_tunnel_row(g, y, mask, cols):
    for x in range(W):
        if not mask(x, y):
            return False  # row leaves the silhouette: not a tunnel
        set_tile(g, x, y, ".")
    for x in cols:
        for dy in (-1, 1):
            yy = y + dy
            if not (0 < yy < H - 1) or g[yy][x] != "#":
                continue
            if not mask(x, yy):
                continue
            if cell_ok(tile_to_cell(x, yy - 1), mask) and cell_ok(
                tile_to_cell(x, yy + 1), mask
            ):
                if not creates_2x2(g, x, yy):
                    set_tile(g, x, yy, ".")
    return True


def find_bridges(g):
    cells = set(floor_tiles(g))
    idx, low, bridges, t = {}, {}, set(), [0]
    for s in cells:
        if s in idx:
            continue
        idx[s] = low[s] = t[0]
        t[0] += 1
        st = [(s, None, iter(sorted(set(nbrs(g, *s)))))]
        while st:
            v, par, it = st[-1]
            for w in it:
                if w == par:
                    continue
                if w in idx:
                    low[v] = min(low[v], idx[w])
                else:
                    idx[w] = low[w] = t[0]
                    t[0] += 1
                    st.append((w, v, iter(sorted(set(nbrs(g, *w))))))
                    break
            else:
                st.pop()
                if par is not None:
                    low[par] = min(low[par], low[v])
                    if low[v] > idx[par]:
                        bridges.add((par, v))
    return bridges


def comp_avoiding_edge(g, start, edge):
    seen = {start}
    stack = [start]
    while stack:
        v = stack.pop()
        for w in nbrs(g, *v):
            if (v, w) == edge or (w, v) == edge:
                continue
            if w not in seen:
                seen.add(w)
                stack.append(w)
    return seen


def long_chains(g, limit=8):
    cells = set(floor_tiles(g))
    deg = {p: degree(g, *p) for p in cells}
    seen, out = set(), []
    for p in cells:
        if deg[p] != 2 or p in seen:
            continue
        chain, stack = [], [p]
        seen.add(p)
        while stack:
            q = stack.pop()
            chain.append(q)
            for n in nbrs(g, *q):
                if deg[n] == 2 and n not in seen:
                    seen.add(n)
                    stack.append(n)
        if len(chain) > limit:
            out.append(chain)
    return out


def dead_end_tiles(g):
    return [p for p in floor_tiles(g) if degree(g, *p) == 1]


def slots_near(g, tile, mask):
    out = []
    for dx, dy in DIRS:
        x, y = tile[0] + dx, tile[1] + dy
        if carveable(g, x, y, mask):
            out.append((x, y))
    return out


def posts(g, mask):
    """Isolated 1x1 wall posts: a wall tile whose four orthogonal neighbours
    are all floor.  They read as loose pillars, not wall masses."""
    out = []
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if g[y][x] != "#" or (x, y) in PEN_TILES:
                continue
            if all(g[y + dy][x + dx] != "#" for dx, dy in DIRS):
                out.append((x, y))
    return out


def merge_posts(g, rng, mask):
    """Un-carve one slot next to each isolated post so it fuses with the
    neighbouring wall mass, then re-repair (un-carving can strand a cell).
    Prefer slots whose two cells keep degree >= 2 (no stranding); randomised
    tie-breaks; ban only the slot we filled when repair re-carves it."""
    banned = {}  # post tile -> slots already filled and re-carved by repair
    for _ in range(60):
        ps = posts(g, mask)
        if not ps:
            break
        filled = {}
        for p in ps:
            ban = banned.get(p, ())
            cands = []
            for dx, dy in DIRS:
                s = (p[0] + dx, p[1] + dy)
                if not (0 < s[0] < W - 1 and 0 < s[1] < H - 1):
                    continue
                if g[s[1]][s[0]] != "." or s in ban:
                    continue
                if not mask(*s):
                    continue
                cs = [
                    tile_to_cell(s[0] + ex, s[1] + ey)
                    for ex, ey in DIRS
                ]
                cs = [c for c in cs if cell_ok(c, mask)]
                if len(cs) != 2:
                    continue
                degs = [
                    degree(g, c[0] * 2 + 1, c[1] * 2 + 1) for c in cs
                ]
                cands.append((min(degs), s))
            if not cands:
                continue
            rng.shuffle(cands)
            best = max(cands, key=lambda t: t[0])
            set_tile(g, *best[1], "#")
            filled[p] = best[1]
        ok, res = repair(g, rng, mask)
        if not ok:
            return ok, res
        # a post that survived had the slot we filled re-carved: ban it
        for p in posts(g, mask):
            if p in filled:
                ban = set(banned.get(p, ()))
                ban.add(filled[p])
                banned[p] = ban
    return repair(g, rng, mask)


def repair(g, rng, mask):
    # 1. braid every dead end (leaf cells).  Any neighbouring cell works:
    #    the new edge + the tree path back through the parent forms a cycle.
    #    Prefer slots that do not open a 2x2 room.
    for _ in range(200):
        dead = dead_end_tiles(g)
        if not dead:
            break
        for p in dead:
            cands = slots_near(g, p, mask)
            rng.shuffle(cands)
            safe = [
                c
                for c in cands
                if not creates_2x2(g, c[0], c[1])
                and not completes_post(g, c[0], c[1])
            ]
            mid = [c for c in cands if not creates_2x2(g, c[0], c[1])]
            pick = (safe or mid or cands)[0] if (safe or mid or cands) else None
            if pick:
                set_tile(g, *pick, ".")
    # 2. bridges: carve a slot whose cells sit in different components of
    #    the graph minus the bridge edge, without opening a 2x2 room.
    for _ in range(300):
        bridges = find_bridges(g)
        if not bridges:
            break
        e = rng.choice(sorted(bridges))
        cu = comp_avoiding_edge(g, e[0], e)
        cv = comp_avoiding_edge(g, e[1], e)
        placed = False
        order = all_slots(g, mask)
        rng.shuffle(order)
        order.sort(key=lambda s: (creates_2x2(g, s[0], s[1]), completes_post(g, s[0], s[1])))
        for s in order:
            cs = slot_cells(g, s[0], s[1], mask)
            if len(cs) != 2:
                continue
            ta = (cs[0][0] * 2 + 1, cs[0][1] * 2 + 1)
            tb = (cs[1][0] * 2 + 1, cs[1][1] * 2 + 1)
            if (ta in cu and tb in cv) or (tb in cu and ta in cv):
                set_tile(g, *s, ".")
                placed = True
                break
        if not placed:
            break
    # 3. corridors longer than 8 tiles: split near the middle.
    for _ in range(300):
        chains = long_chains(g)
        if not chains:
            break
        chain = max(chains, key=len)
        order = list(chain)
        rng.shuffle(order)
        lo, hi = len(order) // 3, len(order) - len(order) // 3
        mid = set(order[lo:max(hi, lo + 1)])
        order.sort(key=lambda p: 0 if p in mid else 1)
        placed = False
        for p in order:
            cands = slots_near(g, p, mask)
            rng.shuffle(cands)
            safe = [
                c
                for c in cands
                if not creates_2x2(g, c[0], c[1])
                and not completes_post(g, c[0], c[1])
            ]
            mid = [c for c in cands if not creates_2x2(g, c[0], c[1])]
            pick = (safe or mid or cands)[0] if (safe or mid or cands) else None
            if pick:
                set_tile(g, *pick, ".")
                placed = True
                break
        if not placed:
            break
    res = mazecheck.check(g)
    ok = (
        res["dead_ends"] == 0
        and res["trap_cells"] == 0
        and res["open_2x2"] == 0
        and res["longest_corridor"] <= 8
    )
    return ok, res


def spread_tiles(g, mask, rng, targets, avoid, count=4):
    """Nearest odd/odd floor tiles to the targets, all distinct."""
    floor_odd = [
        (x, y)
        for (x, y) in floor_tiles(g)
        if x % 2 == 1 and y % 2 == 1 and (x, y) not in avoid
    ]
    out = []
    for t in targets:
        best, best_d = None, 1e9
        for p in floor_odd:
            if p in out:
                continue
            d = (p[0] - t[0]) ** 2 + (p[1] - t[1]) ** 2
            if d < best_d:
                best, best_d = p, d
        if best is None:
            return None
        out.append(best)
    return out if len(out) == count else None


def generate(seed, mask, tunnel_rows, scene):
    rng = random.Random(seed)
    g = ["#" * W for _ in range(H)]
    start_cell = pick_start_cell(mask, rng)
    dfs_tree(rng, g, mask, start_cell)
    for y in tunnel_rows:
        if not carve_tunnel_row(g, y, mask, cols=(1, 5, 9, 13, 17)):
            return None
    set_tile(g, DOOR[0], DOOR[1], ".")
    for (x, y) in PEN_TILES:
        set_tile(g, x, y, "#")
    ok, res = repair(g, rng, mask)
    if not ok:
        return None
    ok, res = merge_posts(g, rng, mask)
    if not ok:
        return None
    if posts(g, mask):
        return None
    if not (1 <= res["tunnels"] <= 2):
        return None
    if res["tiles_per_junction"] > 6.5:
        return None

    start = (start_cell[0] * 2 + 1, start_cell[1] * 2 + 1)
    surges = spread_tiles(
        g, mask, rng, [(3, 3), (17, 3), (3, 17), (17, 17)],
        avoid={start, DOOR},
    )
    if surges is None:
        return None
    for (x, y) in [start, DOOR] + surges:
        assert g[y][x] != "#", f"required tile {(x, y)} is wall"
    for (x, y) in PEN_TILES:
        assert g[y][x] == "#", f"pen tile {(x, y)} not wall"

    outline = []
    for y in range(H):
        row = []
        for x in range(W):
            if not mask(x, y):
                row.append(" ")
            elif g[y][x] == "#":
                row.append("#")
            else:
                row.append(".")
        outline.append("".join(row))
    return dict(grid=g, outline=outline, start=list(start), surges=surges, res=res)


# --- sector definitions -------------------------------------------------------
SECTORS = [
    # name, seeds to try, mask, tunnel rows, hue, scene
    ("FIRST LIGHT", [44, 22, 33, 11, 55, 20251227, 66], m_vault, [7], 190, "grid"),
    ("CINDER WORKS", [777001, 55, 66, 77, 88, 99], m_octagon, [5, 13], 20, "embers"),
    ("VERDANT LOOP", [424242, 88, 99, 110, 121, 132], m_cross, [7, 13], 130, "spores"),
    ("NULL SECTOR", [90210, 121, 132, 143, 187, 198, 209, 220], m_lens,
     [7], 265, "stars"),
    ("CRIMSON CIRCUIT", [31337, 154, 165, 176], m_house, [9, 15], 340, "circuit"),
]

# Per-sector difficulty knobs, read by js/core.js.  The ramp target (test/bot.js
# novice mode) is ~100% clear on sector 1 falling gently to ~50% on sector 5:
#   enemySpeed   hunter cruise speed (player is 6.7)
#   firstRelease / releaseGap   pen timings in seconds
#   surgeDur     power-star length
#   waves        [wander-seconds, hunt?] phases; last entry runs forever
#   bruteRadius  BRUTE speeds up inside this radius
#   frightMul    multiplier on the frightened speed drag (power-up payoff)
DIFF = [
    # iteration 5: the arch silhouette re-carved sector 1 to 201 floor tiles
    # (was 212), so the novice bot lost one run in 40; 4.2 -> 4.05 tiles/s
    # restores 40/40 while keeping sector 1 the gentlest sector by far.
    dict(enemySpeed=4.05, firstRelease=6.0, releaseGap=6.0, surgeDur=11.0,
         waves=[[26, False], [3, True], [14, False], [4, True], [12, False],
                [None, True]], bruteRadius=3.5, frightMul=0.85),
    # iteration 3 retune: widen the gaps between adjacent sectors so the
    # novice curve is monotonic even under 12-run sampling noise
    dict(enemySpeed=4.7, firstRelease=2.8, releaseGap=3.8, surgeDur=8.5,
         waves=[[8, False], [5, True], [8, False], [5, True], [9, False],
                [None, True]], bruteRadius=6.5, frightMul=1.0),
    # iteration 4 retune: reviewer asked for ~100/90/80/65/50 (was
    # 100/88/70/43/30 at 40 runs).  Structural separation between 3/4/5
    # (release timing + hunt-wave length) instead of fine speed tweaks,
    # because sectors 4/5 are bimodal under small knob moves.
    dict(enemySpeed=5.35, firstRelease=1.9, releaseGap=2.5, surgeDur=6.5,
         waves=[[6, False], [7, True], [6, False], [7, True], [9, False],
                [None, True]], bruteRadius=6.5, frightMul=1.0),
    dict(enemySpeed=5.3, firstRelease=1.6, releaseGap=2.0, surgeDur=6.5,
         waves=[[3, False], [11, True], [3, False], [11, True], [7, False],
                [None, True]], bruteRadius=8.5, frightMul=1.1),
    # the finale: the house silhouette is open inside, so hunters cut off
    # escapes easily — its knobs stay gentler than sector 4's to compensate
    dict(enemySpeed=5.25, firstRelease=1.75, releaseGap=2.35, surgeDur=6.0,
         waves=[[4, False], [9, True], [4, False], [9, True], [8, False],
                [None, True]], bruteRadius=7.5, frightMul=1.1),
]


def main():
    mazes_json, mazes_js = [], []
    masks = [s[2] for s in SECTORS]
    for i, (name, seeds, mask, tunnels, hue, scene) in enumerate(SECTORS):
        got = None
        for seed in seeds:
            got = generate(seed, mask, tunnels, scene)
            if got:
                got["seed"] = seed
                break
        if got is None:
            print(f"{i + 1}. {name}: no candidate passed — aborting",
                  file=sys.stderr)
            sys.exit(1)
        res = got["res"]
        print(f"{i + 1}. {name} (seed {got['seed']}): floor={res['floor']} "
              f"junctions={res['junctions']} ({res['tiles_per_junction']} "
              f"tiles/junction) longest={res['longest_corridor']} "
              f"tunnels={res['tunnels']} dead={res['dead_ends']} "
              f"trap={res['trap_cells']} 2x2={res['open_2x2']} "
              f"posts={len(posts(got['grid'], masks[i]))}")
        print("   " + "\n   ".join(got["outline"]))
        mazes_json.append(got["grid"])
        mazes_js.append(dict(name=name, hue=hue, scene=scene,
                             grid=got["grid"], outline=got["outline"],
                             tunnelRows=tunnels, surges=got["surges"],
                             start=got["start"], diff=DIFF[i]))

    with open(os.path.join(ROOT, "mazes.json"), "w") as f:
        json.dump(mazes_json, f, indent=1)

    js = []
    js.append('"use strict";')
    js.append("/* GLIMMERLOOP — the five sectors.\n"
              " * Generated by tools/gen_mazes.py: each sector has its own silhouette\n"
              " * (mask), carved as a DFS tree, braided, de-bridged and corridor-split\n"
              " * until mazecheck.py reports 0 dead ends, 0 trap cells, 0 open 2x2\n"
              " * blocks and corridors <= 8 tiles.  Do not edit by hand:\n"
              " * regenerate with  python3 tools/gen_mazes.py\n"
              " *\n"
              " * grid:    '#' wall, '.' floor (void counts as wall for the checker)\n"
              " * outline: same size — '#' wall, '.' floor, ' ' void (outside the\n"
              " *          silhouette; the renderer shows the scene there and draws\n"
              " *          a glowing outline around the maze)\n"
              " * surges:  the four power-star tiles\n"
              " * start:   the player's spawn tile\n"
              " * The pen is the sealed 3x2 wall block at tiles (9..11, 10..11);\n"
              " * enemies wait inside it and pop out at the door tile (10, 9).\n"
              " */")
    js.append("")
    js.append("const MAZES = [")
    for m in mazes_js:
        js.append("  {")
        js.append(f"    name: {json.dumps(m['name'])}, hue: {m['hue']}, "
                  f"scene: {json.dumps(m['scene'])},")
        js.append("    grid: [")
        for row in m["grid"]:
            js.append(f"      {json.dumps(row)},")
        js.append("    ],")
        js.append("    outline: [")
        for row in m["outline"]:
            js.append(f"      {json.dumps(row)},")
        js.append("    ],")
        js.append(f"    tunnelRows: {json.dumps(m['tunnelRows'])},")
        js.append(f"    surges: {json.dumps(m['surges'])},")
        js.append(f"    start: {json.dumps(m['start'])},")
        js.append(f"    diff: {json.dumps(m['diff'])},")
        js.append("  },")
    js.append("];")
    js.append("")
    js.append("// allow `require` from Node for testing without affecting the browser")
    js.append('if (typeof module !== "undefined" && module.exports) {')
    js.append("\tmodule.exports = { MAZES };")
    js.append("}")
    js.append("")
    with open(os.path.join(ROOT, "js", "mazes.js"), "w") as f:
        f.write("\n".join(js))
    print(f"\nwrote mazes.json and js/mazes.js ({len(mazes_js)} sectors)")


if __name__ == "__main__":
    main()