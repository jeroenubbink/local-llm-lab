#!/usr/bin/env python3
"""Generate the OVERCLOCK round-2 mazes.

How a maze is grown
-------------------
The playfield is a lattice of "nodes" at every odd (row, column); the cell
between two neighbouring nodes is the corridor tile that joins them.  Corridors
are therefore exactly one tile wide and an open 2x2 block is structurally
impossible: every even/even cell is always wall.

On that lattice we only ever add **whole loops** (walk out of the maze through a
wall, wander, come back).  A set of cells that is a union of cycles has no dead
end and no bridge, so two of the four requirements are true by construction:

    dead ends 0   trap (bridge) cells 0   open 2x2 blocks 0

and the generator keeps growing loops until `mazecheck.py` also agrees with

    longest corridor <= 8   and   tiles per junction <= ~6

The enemy pen is placed on cells that are already wall, so the maze the player
walks (and that mazecheck.py measures) is never carved at all.

Usage:  python3 tools/gen_mazes.py            # write mazes.json + js/mazes.js
        python3 tools/gen_mazes.py --report   # measure only, write nothing
        python3 tools/gen_mazes.py --art      # also print ASCII pictures
"""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

import mazecheck as mc  # noqa: E402

W, H = 28, 21                    # playfield cells
NR, NC = (H - 1) // 2, W // 2    # node lattice: 10 x 13 nodes
MAX_LONGEST = 8
PEN_COLS = (12, 13, 14, 15)

LEVELS = [
    dict(seed=10434, name="BOOT LOOP", tag="learn the loops",
         floor=(150, 178), tunnels=2, longest=7, tpj=(3.6, 5.2), powers=4),
    dict(seed=20771, name="HEAT SINK", tag="two escape tunnels",
         floor=(154, 182), tunnels=2, longest=8, tpj=(4.0, 5.4), powers=4),
    dict(seed=31337, name="PARALLEL BUS", tag="long lanes, few turns",
         floor=(158, 186), tunnels=2, longest=8, tpj=(4.4, 5.8), powers=4),
    dict(seed=42101, name="RING BUFFER", tag="one tunnel left",
         floor=(160, 188), tunnels=1, longest=8, tpj=(4.6, 6.0), powers=4),
    dict(seed=53309, name="STACK OVERFLOW", tag="tight and twisty",
         floor=(162, 190), tunnels=1, longest=8, tpj=(4.6, 6.0), powers=4),
    dict(seed=61279, name="ROOT ACCESS", tag="the whole machine runs",
         floor=(164, 192), tunnels=1, longest=8, tpj=(4.6, 6.0), powers=4),
]


# ------------------------------------------------------------ lattice <-> cells
def ncell(node):
    """Node (i, j) -> playfield cell."""
    return 2 * node[0] + 1, 2 * node[1] + 1


def edge_cell(a, b):
    """Corridor cell between two neighbouring nodes."""
    return a[0] + b[0] + 1, a[1] + b[1] + 1


def nnbrs(node):
    i, j = node
    for di, dj in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ni, nj = i + di, j + dj
        if 0 <= ni < NR and 0 <= nj < NC:
            yield ni, nj


def cells_of(openN, openE):
    return {ncell(n) for n in openN} | set(openE)


def cells_to_rows(cells):
    return ["".join("." if (r, c) in cells else "#" for c in range(W)) for r in range(H)]


def ascii_art(cells, pen=None):
    rows = cells_to_rows(cells)
    if pen:
        rows = list(rows)
        for (r, c) in pen:
            rows[r] = rows[r][:c] + "o" + rows[r][c + 1:]
    return "\n".join("    " + row.replace("#", " ").replace(".", "\u00b7").replace("o", "O")
                     for row in rows)


# ------------------------------------------------------------- graph measuring
def nbrs(cell, walk):
    """Neighbours exactly as mazecheck.nbrs() sees them: columns wrap when both
    edge cells of that row are floor (a tunnel)."""
    r, c = cell
    out = []
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        rr, cc = r + dr, c + dc
        if not 0 <= rr < H:
            continue
        if 0 <= cc < W:
            nb = (rr, cc)
        elif dc and (r, 0) in walk and (r, W - 1) in walk:
            nb = (r, cc % W)
        else:
            continue
        if nb in walk:
            out.append(nb)
    return out


def bfs_field(start, walk):
    dist = {start: 0}
    dq = deque([start])
    while dq:
        cur = dq.popleft()
        for nb in nbrs(cur, walk):
            if nb not in dist:
                dist[nb] = dist[cur] + 1
                dq.append(nb)
    return dist


def metrics(cells):
    rep = mc.check(cells_to_rows(cells))
    return dict(cells=rep["floor"], dead=rep["dead_ends"], trap=rep["trap_cells"],
                open22=rep["open_2x2"], junctions=rep["junctions"],
                tpj=rep["tiles_per_junction"], longest=rep["longest_corridor"])


def quick_stats(S, want_chain=False):
    """Dead ends, junction count and longest degree-2 chain in O(N)."""
    deg = {p: sum(1 for n in n4(p) if n in S) for p in S}
    dead = sum(1 for d in deg.values() if d <= 1)
    junc = sum(1 for d in deg.values() if d >= 3)
    seen, longest, chain_best = set(), 0, []
    for p in S:
        if deg[p] != 2 or p in seen:
            continue
        chain, stack = [p], [p]
        seen.add(p)
        while stack:
            q = stack.pop()
            for n in n4(q):
                if n in S and deg[n] == 2 and n not in seen:
                    seen.add(n)
                    chain.append(n)
                    stack.append(n)
        if len(chain) > longest:
            longest, chain_best = len(chain), chain
    if want_chain:
        return dead, junc, longest, chain_best
    return dead, junc, longest


def mid_node_of(chain):
    """A node-lattice node near the middle of a corridor chain: growing a new
    loop out of that node splits the corridor into two shorter ones."""
    nodes = [c for c in chain if c[0] % 2 == 1 and c[1] % 2 == 1]
    if not nodes:
        return None
    r, c = sorted(nodes, key=lambda p: (p[0], p[1]))[len(nodes) // 2]
    return (r - 1) // 2, (c - 1) // 2


def n4(cell):
    r, c = cell
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        yield r + dr, c + dc


def spans_field(S):
    rs = [r for r, _ in S]
    cs = [c for _, c in S]
    return min(rs) <= 3 and max(rs) >= H - 4 and min(cs) <= 4 and max(cs) >= W - 5


def quick_ok(cells, spec):
    n = len(cells)
    if not spec["floor"][0] - 6 <= n <= spec["floor"][1] + 6:
        return False
    dead, junc, longest = quick_stats(cells)
    if dead or longest > spec["longest"]:
        return False
    tpj = n / max(1, junc)
    if not spec["tpj"][0] - 0.4 <= tpj <= spec["tpj"][1] + 0.4:
        return False
    return spans_field(cells)


def wellformed(cells, spec):
    """Authoritative test: mazecheck.py plus connectivity."""
    m = metrics(cells)
    if m["dead"] or m["trap"] or m["open22"] or m["longest"] > spec["longest"]:
        return None
    if not spec["floor"][0] <= m["cells"] <= spec["floor"][1]:
        return None
    if not spec["tpj"][0] <= m["tpj"] <= spec["tpj"][1]:
        return None
    walk = {c: 1 for c in cells}
    if len(bfs_field(max(cells), walk)) != m["cells"]:
        return None
    if not spans_field(cells):
        return None
    return m


# ---------------------------------------------------------------- wall posts
# A 1x1 wall post is a wall tile whose four neighbours are all corridor.
# The reference game builds its mazes from pieces and has 0-2 per maze; a
# field of posts reads as a lattice, not as built hardware. After growing we
# merge posts into nearby wall pieces: close the corridor tile between a post
# and the next wall (turning the post into a 2-tile bar) as long as every
# mazecheck rule stays green, until at most MAX_POSTS are left.
MAX_POSTS = 2


def count_posts(cells):
    """Wall cells whose four orthogonal neighbours are all corridor."""
    posts = []
    for r in range(1, H - 1):
        for c in range(1, W - 1):
            if (r, c) in cells:
                continue
            if all(n in cells for n in n4((r, c))):
                posts.append((r, c))
    return posts


def merge_candidates(p, cells):
    """Groups of corridor tiles that, if closed, merge the post p into wall
    material: straight bars (post + 1 tile + wall), diagonal joins (the corner
    between a post and a diagonal wall or another post), and as a fallback a
    2-tile bridge to a wall three cells away."""
    r, c = p
    singles = []
    for d in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        m = (r + d[0], c + d[1])
        t = (r + 2 * d[0], c + 2 * d[1])
        if m in cells and 0 <= t[0] < H and 0 <= t[1] < W and t not in cells:
            singles.append((m,))
    for dd in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        t = (r + dd[0], c + dd[1])
        if not (0 <= t[0] < H and 0 <= t[1] < W) or t in cells:
            continue
        for m in ((r + dd[0], c), (r, c + dd[1])):
            if m in cells and (m,) not in singles:
                singles.append((m,))
    if singles:
        out = list(singles)
    else:
        out = []
    # L pairs: two perpendicular neighbours of the post — closes into an L
    # piece even when no straight bar is legal
    for a, b in (((-1, 0), (0, -1)), ((-1, 0), (0, 1)), ((1, 0), (0, -1)), ((1, 0), (0, 1))):
        m1 = (r + a[0], c + a[1])
        m2 = (r + b[0], c + b[1])
        if m1 in cells and m2 in cells and (m1, m2) not in out and (m2, m1) not in out:
            out.append((m1, m2))
    if not singles:
        pairs = []
        for d in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            m1 = (r + d[0], c + d[1])
            m2 = (r + 2 * d[0], c + 2 * d[1])
            t = (r + 3 * d[0], c + 3 * d[1])
            if m1 in cells and m2 in cells and 0 <= t[0] < H and 0 <= t[1] < W and t not in cells:
                pairs.append((m1, m2))
        out = pairs + out
    return out


def merge_posts(cells, rng, max_posts=MAX_POSTS, protect=()):
    protect = set(protect)
    cells = set(cells)
    while True:
        posts = count_posts(cells)
        if len(posts) <= max_posts:
            return cells, len(posts)
        rng.shuffle(posts)
        merged = False
        for p in posts:
            cands = [g for g in merge_candidates(p, cells)
                     if not any(m in protect for m in g)]
            rng.shuffle(cands)
            for group in cands:
                trial = cells - set(group)
                rep = mc.check(cells_to_rows(trial))
                if (rep["dead_ends"] or rep["trap_cells"] or rep["open_2x2"]
                        or rep["longest_corridor"] > MAX_LONGEST):
                    continue
                walk = {c: 1 for c in trial}
                if len(bfs_field(max(trial), walk)) != len(trial):
                    continue
                cells = trial
                merged = True
                break
            if merged:
                break
        if not merged:
            return cells, len(count_posts(cells))


# ------------------------------------------------------------------- the grower
def grow_loop(openN, openE, rng, maxlen, tries=24, pull=None, anchor=None):
    """Walk out of the maze, wander over closed nodes, and step back in: that
    closes a loop, so every cell added stays on a cycle.

    With `anchor` set, first try the cheapest loop of all: open one node that
    touches the anchor and one other corridor cell (a "bump").  That puts a
    junction right in the middle of a long corridor."""
    if anchor is not None and anchor in openN:
        bumps = []
        for v in nnbrs(anchor):
            if v in openN:
                continue
            closes = [w for w in nnbrs(v) if w in openN and w != anchor]
            if closes:
                bumps.append((v, closes))
        if bumps:
            v, closes = rng.choice(bumps)
            openE.add(edge_cell(anchor, v))
            openN.add(v)
            openE.add(edge_cell(v, rng.choice(closes)))
            return True

    for _ in range(tries):
        if anchor is not None and anchor in openN:
            starts = [(anchor, v) for v in nnbrs(anchor) if v not in openN]
        else:
            starts = [(u, v) for u in openN for v in nnbrs(u) if v not in openN]
        if not starts:
            return False

        if pull is not None and anchor is None:
            near = sorted(starts, key=lambda s: abs(s[0][0] - pull[0]) + abs(s[0][1] - pull[1]))
            u, v = rng.choice(near[:max(4, len(near) // 4)])
            target = pull
        else:
            ci = sum(n[0] for n in openN) / len(openN)
            cj = sum(n[1] for n in openN) / len(openN)
            roll = rng.random()
            pick = max((rng.choice(starts) for _ in range(5)),
                       key=lambda s: (s[0][0] - ci) ** 2 + (s[0][1] - cj) ** 2)
            u, v = pick
            target = pull
            if target is None and roll < 0.5:
                target = (rng.choice([0, NR - 1]), rng.choice([0, NC - 1]))

        path = [v]
        for _ in range(maxlen):
            opts = [w for w in nnbrs(path[-1]) if w not in openN and w not in path]
            if not opts:
                break
            if target is not None:
                opts.sort(key=lambda w: abs(w[0] - target[0]) + abs(w[1] - target[1]))
                nxt = opts[0] if rng.random() < 0.72 else rng.choice(opts)
            else:
                nxt = rng.choice(opts)
            path.append(nxt)
            closes = [w for w in nnbrs(nxt) if w in openN and (w != u or len(path) >= 3)]
            if closes:
                prev = u
                for node in path:
                    openE.add(edge_cell(prev, node))
                    openN.add(node)
                    prev = node
                openE.add(edge_cell(prev, rng.choice(closes)))
                return True
    return False


def emptiest_target(openN, rng):
    """A node in the quarter of the field with the least maze so far."""
    mi, mj = (NR - 1) / 2.0, (NC - 1) / 2.0
    counts = [0, 0, 0, 0]
    for (i, j) in openN:
        counts[(0 if i < mi else 1) * 2 + (0 if j < mj else 1)] += 1
    q = min(range(4), key=lambda k: (counts[k], k))
    ti = rng.randint(0, max(0, int(mi))) if q < 2 else rng.randint(int(mi) + 1, NR - 1)
    tj = rng.randint(0, max(0, int(mj))) if q % 2 == 0 else rng.randint(int(mj) + 1, NC - 1)
    return (ti, tj)


def grow_field(rng, spec, deadline=None):
    lo, hi = spec["floor"][0], spec["floor"][1]
    for _try in range(80):
        if deadline is not None and time.monotonic() > deadline:
            return None, None
        i0 = rng.randint(1, NR - 4)
        j0 = rng.randint(1, NC - 4)
        ring = [(i0, j0), (i0 + 1, j0), (i0 + 1, j0 + 1), (i0, j0 + 1)]
        openN, openE = set(ring), set()
        prev = ring[-1]
        for node in ring:
            openE.add(edge_cell(prev, node))
            prev = node
        loops = 1

        def accept():
            cells = cells_of(openN, openE)
            if not lo <= len(cells) <= hi or not quick_ok(cells, spec):
                return None, None
            m = wellformed(cells, spec)
            return (cells, m) if m is not None else (None, None)

        while len(openN) + len(openE) <= hi:
            cells, m = accept()
            if m is not None:
                return cells, m
            live = cells_of(openN, openE)
            if len(live) >= lo:
                _d, _j, longest, chain = quick_stats(live, want_chain=True)
            else:
                longest, chain = 0, []
            # short corridors and an even spread decide where the next loop goes
            anchor = mid_node_of(chain) if longest > spec["longest"] else None
            if anchor is not None and rng.random() < 0.4:
                anchor = None
            pull = None if anchor is not None else (emptiest_target(openN, rng) if loops % 2 == 0 else None)
            if not grow_loop(openN, openE, rng, rng.choice([3, 4, 5, 6, 7]), pull=pull, anchor=anchor):
                if not grow_loop(openN, openE, rng, rng.choice([5, 6, 7, 8]), tries=50,
                                 pull=pull, anchor=anchor):
                    break
            loops += 1
        cells, m = accept()
        if m is not None:
            return cells, m
    return None, None


# ------------------------------------------------------------------ decoration
def add_tunnels(cells, rng, want):
    """Open the edge tiles of a node row whose two end nodes are corridor: that
    is a real wrap-around tunnel and it stays on a cycle."""
    rows = []
    for i in range(NR):
        r = 2 * i + 1
        if (r, 1) in cells and (r, W - 3) in cells and (r, 0) not in cells:
            rows.append(r)
    rng.shuffle(rows)
    chosen = []
    for r in rows:
        if len(chosen) >= want:
            break
        if any(abs(r - o) < 5 for o in chosen):
            continue
        trial = set(cells) | {(r, 0), (r, W - 1)}
        m = metrics(trial)
        if m["dead"] == 0 and m["trap"] == 0 and m["open22"] == 0 and m["longest"] <= MAX_LONGEST:
            cells = trial
            chosen.append(r)
    return cells, chosen


def find_pen(cells, rng):
    """A 4x2 block of already-wall cells near the middle, with two gate cells on
    one side whose outer neighbours are corridor."""
    floor = set(cells)
    order = [(r0, side) for r0 in range(2, H - 4) for side in (-1, 1)]
    rng.shuffle(order)
    order.sort(key=lambda p: abs(p[0] + 0.5 - (H - 1) / 2))
    for r0, side in order:
        gr = r0 - 1 if side < 0 else r0 + 2          # gate row, just outside the pen
        orow = r0 - 2 if side < 0 else r0 + 3        # corridor the enemies walk out into
        rect = [(r, c) for r in (r0, r0 + 1) for c in PEN_COLS]
        gates = [(gr, 13), (gr, 14)]
        outside = [(orow, 13), (orow, 14)]
        if any(cell in floor for cell in rect + gates):
            continue
        if not all(cell in floor for cell in outside):
            continue
        return dict(rect=rect, gates=gates, outside=outside, row=r0, side=side)
    return None


def place_powers(cells, rng, count):
    walk = {c: 1 for c in cells}
    field = bfs_field(max(cells), walk)
    if len(field) != len(cells):
        return None
    picks = [max(field, key=lambda p: (field[p], p))]
    while len(picks) < count:
        fields = [bfs_field(p, walk) for p in picks]
        cand = max(cells, key=lambda p: (min(f.get(p, -1) for f in fields), p))
        if min(f.get(cand, -1) for f in fields) < 6:
            return None
        picks.append(cand)
    return sorted(picks)


def place_player(cells, exits, rng):
    """The player starts as far from the daemon exits as the maze allows."""
    walk = {c: 1 for c in cells}
    fields = [bfs_field(e, walk) for e in exits]
    cand = [p for p in cells if all(p in f for f in fields)]
    far = max(min(f[p] for f in fields) for p in cand)
    cand = [p for p in cand if min(f[p] for f in fields) >= far * 0.7]
    cand.sort(key=lambda p: (abs(p[1] - (W - 1) / 2.0), -p[0]))
    return cand[0]


def place_drops(cells, player, powers, rng, count=3):
    walk = {c: 1 for c in cells}
    deg2 = [p for p in cells if len(nbrs(p, walk)) == 2 and p != player and p not in powers]
    picks = []
    for cand in sorted(deg2, key=lambda p: rng.random()):
        if len(picks) >= count:
            break
        if abs(cand[0] - player[0]) + abs(cand[1] - player[1]) < 9:
            continue
        if any(abs(cand[0] - p[0]) + abs(cand[1] - p[1]) < 10 for p in picks + list(powers)):
            continue
        picks.append(cand)
    return sorted(picks) if len(picks) == count else None


# --------------------------------------------------------------------- builder
def build(spec, art=False, budget=60.0):
    rng = random.Random(spec["seed"])
    deadline = time.monotonic() + budget
    attempts = 0
    while time.monotonic() <= deadline:
        attempts += 1
        cells, m = grow_field(rng, spec, deadline)
        if cells is None:
            continue
        cells, tunnels = add_tunnels(cells, rng, spec["tunnels"])
        if len(tunnels) < spec["tunnels"]:
            continue
        pen = find_pen(cells, rng)
        if pen is None:
            continue
        # merging only closes corridor tiles, so the pen's gates and exit
        # corridor are protected and stay exactly as found
        cells, posts = merge_posts(
            cells, rng,
            protect=set(pen["rect"]) | set(pen["gates"]) | set(pen["outside"]))
        if posts > MAX_POSTS:
            continue
        fspec = dict(spec)
        fspec["floor"] = (spec["floor"][0] - 18, spec["floor"][1])
        m = wellformed(cells, fspec)
        if m is None:
            continue
        powers = place_powers(cells, rng, spec["powers"])
        if powers is None:
            continue
        player = place_player(cells, pen["outside"], rng)
        drops = place_drops(cells, player, powers, rng)
        if drops is None:
            continue

        rep = mc.check(cells_to_rows(cells))
        if (rep["dead_ends"] or rep["trap_cells"] or rep["open_2x2"]
                or rep["longest_corridor"] > MAX_LONGEST):
            continue

        print(f"    {spec['name']:13s} {rep['floor']:3d} floor  dead {rep['dead_ends']}  "
              f"trap {rep['trap_cells']}  2x2 {rep['open_2x2']}  longest {rep['longest_corridor']}  "
              f"posts {count_posts(cells)}  "
              f"tiles/junction {rep['tiles_per_junction']}  junctions {rep['junctions']}  "
              f"tunnels {tunnels}  pen row {pen['row']}  (try {attempts})", flush=True)
        if art:
            print(ascii_art(cells, [tuple(p) for p in pen["rect"]]))
        return dict(
            name=spec["name"], tag=spec["tag"], rows=cells_to_rows(cells),
            pen=[[c, r] for (r, c) in pen["rect"]],
            gates=[[c, r] for (r, c) in pen["gates"]],
            penOutside=[[c, r] for (r, c) in pen["outside"]],
            berths=[[c, r] for (r, c) in pen["rect"]],
            player=[player[1], player[0]],
            powers=[[c, r] for (r, c) in powers],
            drops=[[c, r] for (r, c) in drops],
            tunnels=tunnels,
        )
    return None


def rows_to_cells(rows):
    return {(r, c) for r, row in enumerate(rows) for c, ch in enumerate(row) if ch != "#"}


def fix_posts_mode(protect_extra=()):
    """Repair the already-shipped mazes: merge their 1x1 wall posts without
    regrowing, so the measured difficulty curve barely moves. Tries several
    rng streams per maze and keeps the best valid result (0-2 posts)."""
    data = json.load(open(os.path.join(ROOT, "mazes.json")))
    js = open(os.path.join(ROOT, "js", "mazes.js")).read()
    mazes = json.loads(js[js.index("OC.MAZES = ") + len("OC.MAZES = "):js.rindex(";")])
    out_rows, report = [], []
    for idx, (rows, def_) in enumerate(zip(data, mazes)):
        cells0 = rows_to_cells(rows)
        prot = {tuple(reversed(p)) for p in def_["pen"]}          # [c,r] -> (r,c)
        prot |= {tuple(reversed(p)) for p in def_["gates"]}
        prot |= {tuple(reversed(p)) for p in def_["penOutside"]}
        prot |= set(protect_extra)
        best = None
        for seed in range(600):
            rng = random.Random(9973 + seed)
            cells, posts = merge_posts(cells0, rng, max_posts=MAX_POSTS, protect=prot)
            rep = mc.check(cells_to_rows(cells))
            if (rep["dead_ends"] or rep["trap_cells"] or rep["open_2x2"]
                    or rep["longest_corridor"] > MAX_LONGEST):
                continue
            if rep["floor"] < len(cells0) - 12:   # stay recognisably the same maze
                continue
            walk = {c: 1 for c in cells}
            if len(bfs_field(max(cells), walk)) != len(cells):
                continue
            cand = (posts, rep["floor"], seed, cells)
            if best is None or cand[0] < best[0] or (cand[0] == best[0] and cand[1] > best[1]):
                best = cand
            if best[0] == 0:
                break
        posts, floor, seed, cells = best
        # tunnels must not have changed
        tunnels = sum(1 for row in cells_to_rows(cells) if row[0] != "#" and row[-1] != "#")
        report.append((def_["name"], len(count_posts(cells0)), posts, floor, tunnels, seed))
        out_rows.append(cells_to_rows(cells))
        # patch the matching definition's rows too
        def_["rows"] = cells_to_rows(cells)
    for name, before, after, floor, tunnels, seed in report:
        print(f"  {name:14s} posts {before:2d} -> {after}  floor {floor}  tunnels {tunnels}  (rng {seed})")
    with open(os.path.join(ROOT, "mazes.json"), "w") as fh:
        json.dump(out_rows, fh, indent=1)
        fh.write("\n")
    js_out = ("// GENERATED by tools/gen_mazes.py — do not edit by hand.\n"
              "// Regenerate with:  python3 tools/gen_mazes.py\n"
              "OC.MAZES = " + json.dumps(mazes, indent=1) + ";\n")
    with open(os.path.join(ROOT, "js", "mazes.js"), "w") as fh:
        fh.write(js_out)
    print("wrote mazes.json and js/mazes.js")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--fixposts", action="store_true",
                    help="merge 1x1 wall posts in the existing mazes.json, no regrow")
    ap.add_argument("--art", action="store_true", help="print the mazes as ASCII")
    ap.add_argument("--budget", type=float, default=60.0, help="seconds per maze")
    args = ap.parse_args()

    if args.fixposts:
        return fix_posts_mode()

    mazes = []
    for spec in LEVELS:
        print(f"building {spec['name']} (seed {spec['seed']}) ...", flush=True)
        maze = build(spec, art=args.art, budget=args.budget)
        if maze is None:
            print(f"FAILED to build {spec['name']}", file=sys.stderr)
            return 1
        mazes.append(maze)

    print("\nmazecheck.py on the exported mazes:")
    bad = False
    for i, maze in enumerate(mazes, 1):
        rep = mc.check(maze["rows"])
        ok = (rep["dead_ends"] == 0 and rep["trap_cells"] == 0 and rep["open_2x2"] == 0
              and rep["longest_corridor"] <= MAX_LONGEST)
        bad = bad or not ok
        print(f"  {i} {maze['name']:14s} {'PASS' if ok else 'FAIL'}  {rep}")
    if bad:
        print("mazes rejected", file=sys.stderr)
        return 1

    if not args.report:
        with open(os.path.join(ROOT, "mazes.json"), "w") as fh:
            json.dump([m["rows"] for m in mazes], fh, indent=1)
            fh.write("\n")
        js = ("// GENERATED by tools/gen_mazes.py — do not edit by hand.\n"
              "// Regenerate with:  python3 tools/gen_mazes.py\n"
              "OC.MAZES = " + json.dumps(mazes, indent=1) + ";\n")
        with open(os.path.join(ROOT, "js", "mazes.js"), "w") as fh:
            fh.write(js)
        print("\nwrote mazes.json and js/mazes.js")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
