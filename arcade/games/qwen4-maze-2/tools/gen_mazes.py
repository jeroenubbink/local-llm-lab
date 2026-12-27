#!/usr/bin/env python3
"""Generate the five GLIMMERLOOP sectors.

Method (see RESEARCH.md §6): recursive-backtracker spanning tree on a 10x10
cell grid (tiles at odd coordinates), the hunter-pen cells excluded, full
wrap-around tunnel rows carved in, a door tile above the pen, then a repair
pass that carves the *minimum* structure needed until mazecheck.check()
reports: 0 dead ends, 0 trap (bridge) cells, 0 open 2x2 blocks, longest
corridor <= 8.

  1. braid every leaf cell: carve a wall slot between the leaf and any
     neighbouring cell.  That removes the dead end *and* puts the leaf's tree
     edge on a cycle (cycle = new edge + tree path back through the parent).
  2. kill remaining bridges: for a bridge edge (u,v), carve any wall slot
     whose two cells lie in different components of the graph minus (u,v);
     the new edge then shares a cycle with (u,v).
  3. split corridors longer than 8: carve a slot next to a mid-chain tile.

Writes mazes.json (for `python3 mazecheck.py mazes.json`) and js/mazes.js
(grid strings + metadata + per-maze difficulty).  Deterministic: fixed seeds.

Run from the game folder:  python3 tools/gen_mazes.py
"""
import json
import os
import random
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import mazecheck  # noqa: E402  (the checker we must satisfy)

W = H = 21                      # tile grid; cells at odd coordinates
NC = 10                         # cells per axis
PEN_CELLS = {(4, 5), (5, 5)}    # cell-grid cells inside the pen block
PEN_TILES = {(x, y) for x in range(9, 12) for y in range(10, 12)}  # 3x2 block
DOOR = (10, 9)                  # tile enemies pop out of / return to
PLAYER_START = (9, 17)          # tile
SURGES = [(1, 1), (19, 1), (1, 19), (19, 19)]  # corner cells, always floor

DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def tile_to_cell(x, y):
    """Tile coords -> cell coords, or None when the tile is a wall/pillar slot."""
    if x % 2 == 1 and y % 2 == 1:
        return (x // 2, y // 2)
    return None


def cell_ok(c):
    return c is not None and 0 <= c[0] < NC and 0 <= c[1] < NC and c not in PEN_CELLS


def nbrs(g, x, y):
    """Floor neighbours of tile (x,y), honouring the wrap-around tunnels."""
    for dx, dy in DIRS:
        nx, ny = x + dx, y + dy
        if ny < 0 or ny >= H:
            continue
        if nx < 0 or nx >= W:
            # wrap only where the whole row is open at both edges (tunnel rows)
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
    """The tile between two orthogonally adjacent cells, if it exists."""
    tx = c1[0] + c2[0] + 1
    ty = c1[1] + c2[1] + 1
    if 0 < tx < W - 1 and 0 < ty < H - 1:
        return tx, ty
    return None


def carveable(g, x, y):
    """Can we carve wall tile (x,y)?  Interior wall slot between two existing
    (non-pen) cells, currently a wall, not part of the pen block."""
    if not (0 < x < W - 1 and 0 < y < H - 1):
        return False
    if (x, y) in PEN_TILES or g[y][x] != "#":
        return False
    cells = [tile_to_cell(x + dx, y + dy) for dx, dy in DIRS]
    cells = [c for c in cells if cell_ok(c)]
    return len(cells) == 2


def all_slots(g):
    """Every carveable wall slot currently a wall."""
    out = []
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if carveable(g, x, y):
                out.append((x, y))
    return out


def slot_cells(g, x, y):
    cs = [tile_to_cell(x + dx, y + dy) for dx, dy in DIRS]
    return [c for c in cs if cell_ok(c)]


def dfs_tree(rng, g):
    """Randomised backtracker spanning tree over the non-pen cells."""
    visited = {(PLAYER_START[0] // 2, PLAYER_START[1] // 2)}
    set_tile(g, PLAYER_START[0], PLAYER_START[1], ".")
    stack = [(PLAYER_START[0] // 2, PLAYER_START[1] // 2)]
    while stack:
        c = stack[-1]
        opts = []
        for dx, dy in DIRS:
            n = (c[0] + dx, c[1] + dy)
            if cell_ok(n) and n not in visited:
                opts.append((n, (dx, dy)))
        if not opts:
            stack.pop()
            continue
        n, _ = opts[rng.randrange(len(opts))]
        visited.add(n)
        slot = wall_slot_between(c, n)
        set_tile(g, slot[0], slot[1], ".")
        set_tile(g, n[0] * 2 + 1, n[1] * 2 + 1, ".")
        stack.append(n)
    return visited


def carve_tunnel_row(g, y, cols):
    """Full-floor wrap-around row + vertical junctions so chains stay short."""
    for x in range(W):
        set_tile(g, x, y, ".")
    for x in cols:
        for dy in (-1, 1):
            yy = y + dy
            if not (0 < yy < H - 1) or g[yy][x] != "#":
                continue
            if cell_ok(tile_to_cell(x, yy - 1)) and cell_ok(tile_to_cell(x, yy + 1)):
                set_tile(g, x, yy, ".")


def find_bridges(g):
    """Bridge edges of the tile graph (both orientations), mazecheck-style."""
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
    """Set of tiles reachable from `start` without using bridge `edge`."""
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
    """Chains of degree-2 tiles longer than `limit`, as lists of tiles."""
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


def slots_near(g, tile):
    """Carveable wall slots orthogonally adjacent to `tile`."""
    out = []
    for dx, dy in DIRS:
        x, y = tile[0] + dx, tile[1] + dy
        if carveable(g, x, y):
            out.append((x, y))
    return out


def repair(g, rng):
    """Braid leaves, kill bridges, split long corridors, then validate."""
    # 1. braid every dead end (leaf cells).  Any neighbouring cell works:
    #    the new edge + the tree path back through the parent forms a cycle.
    for _ in range(200):
        dead = dead_end_tiles(g)
        if not dead:
            break
        for p in dead:
            cands = slots_near(g, p)
            if cands:
                set_tile(g, *rng.choice(cands), ".")
    # 2. bridges: carve a slot whose cells sit in different components of
    #    the graph minus the bridge edge.
    for _ in range(300):
        bridges = find_bridges(g)
        if not bridges:
            break
        e = rng.choice(sorted(bridges))
        cu = comp_avoiding_edge(g, e[0], e)
        cv = comp_avoiding_edge(g, e[1], e)
        placed = False
        for s in all_slots(g):
            cs = slot_cells(g, s[0], s[1])
            if len(cs) != 2:
                continue
            ta = (cs[0][0] * 2 + 1, cs[0][1] * 2 + 1)
            tb = (cs[1][0] * 2 + 1, cs[1][1] * 2 + 1)
            if (ta in cu and tb in cv) or (tb in cu and ta in cv):
                set_tile(g, *s, ".")
                placed = True
                break
        if not placed:
            break  # should not happen; validation below will catch it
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
            cands = slots_near(g, p)
            if cands:
                set_tile(g, *rng.choice(cands), ".")
                placed = True
                break
        if not placed:
            break  # no slot anywhere on the chain: cannot happen, but bail
    res = mazecheck.check(g)
    ok = (res["dead_ends"] == 0 and res["trap_cells"] == 0
          and res["open_2x2"] == 0 and res["longest_corridor"] <= 8)
    return ok, res


def generate(seed, tunnel_rows):
    rng = random.Random(seed)
    g = ["#" * W for _ in range(H)]
    dfs_tree(rng, g)
    for y in tunnel_rows:
        carve_tunnel_row(g, y, cols=(1, 5, 9, 13, 17))
    set_tile(g, DOOR[0], DOOR[1], ".")
    for (x, y) in PEN_TILES:
        set_tile(g, x, y, "#")
    return g, *repair(g, rng)


# --- sector definitions -------------------------------------------------------
SECTORS = [
    # name, seed, tunnel rows, hue
    ("FIRST LIGHT", 20251227, [7], 190),
    ("CINDER WORKS", 777001, [5, 13], 20),
    ("VERDANT LOOP", 424242, [3, 15], 130),
    ("NULL SECTOR", 90210, [5, 13], 265),
    ("CRIMSON CIRCUIT", 31337, [3, 15], 340),
]

DIFF = [
    # per-maze difficulty knobs (see RESEARCH.md §7).  These values are the
    # ones the fairness bot verified (test/bot.js, test/bot_results.txt):
    # maze 1 stays the beginner baseline, mazes 2-5 ramp up.
    dict(enemySpeed=4.55, firstRelease=4.0, releaseGap=4.5, surgeDur=9.0,
         waves=[[18, False], [4, True], [12, False], [5, True], [10, False],
                [None, True]], bruteRadius=4.5),
    dict(enemySpeed=5.05, firstRelease=2.5, releaseGap=3.5, surgeDur=8.0,
         waves=[[9, False], [8, True], [9, False], [8, True], [8, False],
                [None, True]], bruteRadius=6),
    dict(enemySpeed=5.25, firstRelease=2.2, releaseGap=3.0, surgeDur=7.0,
         waves=[[7, False], [9, True], [7, False], [9, True], [9, False],
                [None, True]], bruteRadius=6.5),
    dict(enemySpeed=5.50, firstRelease=2.0, releaseGap=2.6, surgeDur=6.0,
         waves=[[5, False], [11, True], [5, False], [11, True], [7, False],
                [None, True]], bruteRadius=7),
    dict(enemySpeed=5.85, firstRelease=1.8, releaseGap=2.2, surgeDur=5.0,
         waves=[[4, False], [13, True], [4, False], [13, True], [8, False],
                [None, True]], bruteRadius=8),
]


def main():
    mazes_json, mazes_js = [], []
    for i, (name, seed, tunnels, hue) in enumerate(SECTORS):
        g, ok, res = generate(seed, tunnels)
        print(f"{i + 1}. {name}: ok={ok} {res}")
        if not ok:
            print("FAILED CONSTRAINT — aborting", file=sys.stderr)
            sys.exit(1)
        for (x, y) in [PLAYER_START, DOOR] + SURGES:
            assert g[y][x] != "#", f"{name}: required tile {(x, y)} is wall"
        for (x, y) in PEN_TILES:
            assert g[y][x] == "#", f"{name}: pen tile {(x, y)} not wall"
        mazes_json.append(g)
        mazes_js.append(dict(name=name, hue=hue, grid=g, tunnelRows=tunnels,
                             diff=DIFF[i]))

    with open(os.path.join(ROOT, "mazes.json"), "w") as f:
        json.dump(mazes_json, f, indent=1)

    js = []
    js.append('"use strict";')
    js.append("/* GLIMMERLOOP — the five sectors.\n"
              " * Generated by tools/gen_mazes.py (DFS tree + tunnel rows + repair until\n"
              " * mazecheck.py reports 0 dead ends, 0 trap cells, 0 open 2x2 blocks and\n"
              " * corridors <= 8 tiles).  '#' wall, '.' floor.  Do not edit by hand:\n"
              " * regenerate with  python3 tools/gen_mazes.py  and re-run\n"
              " *  python3 mazecheck.py mazes.json\n"
              " *\n"
              " * Each sector: pen is the sealed 3x2 block at tiles (9..11, 10..11);\n"
              " * enemies wait inside it (decorative) and pop out at the door tile.\n"
              " * tunnelRows are full-width wrap-around escape rows; hunters slow down\n"
              " * inside them.  diff holds the per-maze difficulty knobs.\n"
              " */")
    js.append("")
    js.append("const MAZES = [")
    for m in mazes_js:
        js.append("  {")
        js.append(f"    name: {json.dumps(m['name'])}, hue: {m['hue']},")
        js.append("    grid: [")
        for row in m["grid"]:
            js.append(f"      {json.dumps(row)},")
        js.append("    ],")
        js.append(f"    tunnelRows: {json.dumps(m['tunnelRows'])},")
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