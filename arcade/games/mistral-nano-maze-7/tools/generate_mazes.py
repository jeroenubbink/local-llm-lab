#!/usr/bin/env python3
"""Build LUMEN//RUN's four looped mazes from irregular cell graphs.

The tile grid uses odd/odd cells for maze vertices, odd/even or even/odd
cells for corridors, and even/even cells for wall posts.  Consequently a
2x2 open room is impossible by construction.  Edges are removed only when
the remaining graph is connected, has no bridges, and keeps every vertex at
degree two or more.  That gives loops without dead ends or trap corridors.
One or two outside rows are then opened as genuine wrap tunnels.

Standard library only.  Run from any directory with:
    python3 tools/generate_mazes.py
"""

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from mazecheck import check

W, H = 31, 23
CW, CH = 15, 11

NAMES = [
    ("SHIELD CIRCUIT", "FOLLOW THE CURRENT"),
    ("HOUSE OF ECHOES", "MIND THE TURN"),
    ("EVENTIDE RING", "CHASE THE LAST LIGHT"),
    ("CRESCENT AFTERGLOW", "ONE MORE ESCAPE"),
]
THEMES = [
    {"palette": "solar", "key": "C major", "tempo": 112},
    {"palette": "copper", "key": "D minor", "tempo": 120},
    {"palette": "violet", "key": "A minor", "tempo": 128},
    {"palette": "aurora", "key": "E minor", "tempo": 136},
]

# A deterministic pool of graph seeds per silhouette.  The pool is deliberately
# larger than the old single winning seed: wall-post cleanup is a second,
# connectivity-safe optimization, and some graphs cannot reach the same low
# post count from a different starting graph.  Selection still measures every
# candidate; these seeds merely keep generation quick and reproducible.
CANDIDATE_SEEDS = [
    [1184, 1030, 1008, 1152, 1065, 1070, 1091, 1109, 1123, 1205, 1533, 1547],
    [2062, 2082, 2031, 2088, 2087, 2012, 2017, 2003, 2009, 2013],
    [3111, 3009, 3024, 3083, 3014, 3001, 3002, 3011, 3012, 3008],
    [4090, 4102, 4146, 4148, 4151, 4165, 4060, 4078, 4109, 4160],
]


def allowed_cells(kind):
    cells = {(x, y) for y in range(CH) for x in range(CW)}
    if kind == 0:  # stepped shield
        cells = {
            (x, y)
            for (x, y) in cells
            if not (y == 0 and not 2 <= x <= 12)
            and not (y == 1 and not 1 <= x <= 13)
            and not (y == 9 and not 1 <= x <= 13)
            and not (y == 10 and not 2 <= x <= 12)
        }
    elif kind == 1:  # house / roof
        cells = {
            (x, y)
            for (x, y) in cells
            if (y == 0 and 5 <= x <= 9)
            or (y == 1 and 3 <= x <= 11)
            or (2 <= y <= 10 and 0 <= x <= 14)
        }
    elif kind == 2:  # ring with a large central void
        cells = {(x, y) for (x, y) in cells if not (5 <= x <= 9 and 3 <= y <= 7)}
    elif kind == 3:  # crescent, with a bite out of the right side
        cells = {(x, y) for (x, y) in cells if not (x >= 10 and 3 <= y <= 7)}
        cells = {
            (x, y)
            for (x, y) in cells
            if not (y == 0 and x >= 12) and not (y == 10 and x >= 12)
        }
    return cells


def neighbors(cell, cells):
    x, y = cell
    return [
        (nx, ny)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1))
        if (nx, ny) in cells
    ]


def edge_list(cells):
    return [(a, b) for a in sorted(cells) for b in neighbors(a, cells) if a < b]


def bridge_set(vertices, edges):
    """Return edges which are bridges in a small undirected graph."""
    adj = {v: [] for v in vertices}
    for i, (a, b) in enumerate(edges):
        adj[a].append((b, i))
        adj[b].append((a, i))
    index = {}
    low = {}
    bridges = set()
    clock = [0]

    def visit(v, parent_edge):
        index[v] = low[v] = clock[0]
        clock[0] += 1
        for w, edge_id in adj[v]:
            if edge_id == parent_edge:
                continue
            if w in index:
                low[v] = min(low[v], index[w])
            else:
                visit(w, edge_id)
                low[v] = min(low[v], low[w])
                if low[w] > index[v]:
                    bridges.add(edge_id)

    for v in vertices:
        if v not in index:
            visit(v, -1)
    return bridges


def connected(vertices, edges):
    if not vertices:
        return True
    adj = {v: [] for v in vertices}
    for a, b in edges:
        adj[a].append(b)
        adj[b].append(a)
    seen = {next(iter(vertices))}
    stack = list(seen)
    while stack:
        for w in adj[stack.pop()]:
            if w not in seen:
                seen.add(w)
                stack.append(w)
    return len(seen) == len(vertices)


def make_graph(kind, seed):
    """Return a dense, irregular 2-edge-connected graph on one silhouette."""
    cells = allowed_cells(kind)
    edges = edge_list(cells)
    if bridge_set(cells, edges):
        raise ValueError(f"silhouette {kind} starts with a bridge")
    rng = random.Random(seed)
    # Keep a connected cycle with a modest number of branches.  Dense graphs
    # create a junction every few tiles; the selection below targets roughly
    # six tiles between choices without sacrificing loops or safe routes.
    target = int(len(cells) * rng.uniform(1.24, 1.36))
    rng.shuffle(edges)
    degrees = {v: len(neighbors(v, cells)) for v in cells}
    kept = list(edges)
    for edge in edges:
        if len(kept) <= target:
            break
        a, b = edge
        if degrees[a] <= 2 or degrees[b] <= 2:
            continue
        trial = [e for e in kept if e != edge]
        if not connected(cells, trial) or bridge_set(cells, trial):
            continue
        kept = trial
        degrees[a] -= 1
        degrees[b] -= 1
    return cells, kept


def tile_grid(cells, edges, tunnel_rows):
    grid = [["#" for _ in range(W)] for _ in range(H)]
    for x, y in cells:
        grid[2 * y + 1][2 * x + 1] = "."
    for (ax, ay), (bx, by) in edges:
        grid[ay + by + 1][ax + bx + 1] = "."
    for y in tunnel_rows:
        grid[2 * y + 1][0] = "."
        grid[2 * y + 1][W - 1] = "."
    return grid


def silhouette_mask(cells):
    """Return the tile-space outline used only by the renderer.

    A coarse cell owns a 3x3 tile neighbourhood.  Their union describes the
    shield/house/ring/crescent without changing the playable floor graph.
    Wall cells outside this mask are scenery, not part of the maze.
    """
    inside = set()
    for x, y in cells:
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                tx, ty = 2 * x + 1 + dx, 2 * y + 1 + dy
                if 0 <= tx < W and 0 <= ty < H:
                    inside.add((tx, ty))
    return [
        "".join("1" if (x, y) in inside else "0" for x in range(W)) for y in range(H)
    ]


def floor_neighbors(grid, x, y):
    result = []
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        xx, yy = x + dx, y + dy
        if 0 <= xx < W and 0 <= yy < H and grid[yy][xx] != "#":
            result.append((xx, yy))
    return result


def isolated_wall_posts(rows):
    """Count wall tiles with open floor on all four sides."""
    count = 0
    for y, row in enumerate(rows):
        for x, cell in enumerate(row):
            if cell != "#":
                continue
            neighbours = []
            for xx, yy in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                neighbours.append(rows[yy][xx] if 0 <= yy < H and 0 <= xx < W else "#")
            if all(neighbour != "#" for neighbour in neighbours):
                count += 1
    return count


def valid_geometry(metrics):
    return (
        metrics["dead_ends"] == 0
        and metrics["trap_cells"] == 0
        and metrics["open_2x2"] == 0
        and metrics["longest_corridor"] <= 8
        and 1 <= metrics["tunnels"] <= 2
        and 4.5 <= metrics["tiles_per_junction"] <= 6.5
    )


def merge_wall_posts(cells, edges, tunnel_rows):
    """Remove a few safe corridor edges to turn posts into wall pieces.

    The graph remains connected, bridgeless, and at least two edges at every
    vertex.  Each candidate is checked in tile space before it is accepted;
    this is deliberately conservative because a long corridor can otherwise
    be created by an apparently harmless edge removal.
    """
    edges = list(edges)
    grid = tile_grid(cells, edges, tunnel_rows)
    rows = ["".join(row) for row in grid]
    for _ in range(32):
        degrees = {cell: 0 for cell in cells}
        for a, b in edges:
            degrees[a] += 1
            degrees[b] += 1
        old_post_count = isolated_wall_posts(rows)
        best = None
        for edge in sorted(edges):
            a, b = edge
            if degrees[a] <= 2 or degrees[b] <= 2:
                continue
            trial_edges = [candidate for candidate in edges if candidate != edge]
            if not connected(cells, trial_edges) or bridge_set(cells, trial_edges):
                continue
            trial_grid = tile_grid(cells, trial_edges, tunnel_rows)
            trial_rows = ["".join(row) for row in trial_grid]
            metrics = check(trial_rows)
            if not valid_geometry(metrics):
                continue
            post_count = isolated_wall_posts(trial_rows)
            if post_count >= old_post_count:
                continue
            # Prefer the largest reduction, then short corridors and frequent
            # choices.  The final edge key makes ties reproducible.
            score = (
                old_post_count - post_count,
                -float(metrics["longest_corridor"]),
                -float(metrics["tiles_per_junction"]),
                edge,
            )
            if best is None or score > best[0]:
                best = (score, trial_edges)
        if best is None:
            break
        edges = best[1]
        grid = tile_grid(cells, edges, tunnel_rows)
        rows = ["".join(row) for row in grid]
    return edges, grid


def place_specials(grid, cells, seed):
    """Place four wall homes, release gates, player and four Prisms."""
    rng = random.Random(seed ^ 0x51A7)
    targets = [(2, 2), (28, 2), (2, 20), (28, 20)]
    homes, gates = [], []
    used_gates = set()
    for quadrant, (tx, ty) in enumerate(targets):
        candidates = []
        for y in range(2, H - 2, 2):
            for x in range(2, W - 2, 2):
                if grid[y][x] != "#":
                    continue
                # Keep homes in their own quadrant and away from the outer
                # decorative frame.
                if (x < W / 2) != (tx < W / 2) or (y < H / 2) != (ty < H / 2):
                    continue
                for gx, gy in floor_neighbors(grid, x, y):
                    if (gx, gy) in used_gates:
                        continue
                    distance = abs(gx - tx) + abs(gy - ty)
                    candidates.append((distance + rng.random() * 5, (x, y), (gx, gy)))
        if not candidates:
            raise ValueError(f"no home/gate pair in quadrant {quadrant}")
        _, home, gate = min(candidates)
        homes.append({"x": home[0], "y": home[1]})
        gates.append({"x": gate[0], "y": gate[1]})
        used_gates.add(gate)

    # Start near the middle of the silhouette, on a real maze vertex.
    vertices = [(2 * x + 1, 2 * y + 1) for x, y in cells]
    px, py = min(vertices, key=lambda p: abs(p[0] - 15) + abs(p[1] - 11) + rng.random())
    grid[py][px] = "P"

    # Prisms are spread around the map, not stacked in one corridor.
    open_cells = [
        (x, y)
        for y in range(H)
        for x in range(W)
        if grid[y][x] == "." and (x, y) not in used_gates
    ]
    chosen = []
    for target in [(4, 4), (26, 4), (4, 18), (26, 18)]:
        if not open_cells:
            break
        p = min(
            open_cells,
            key=lambda q: (
                abs(q[0] - target[0]) + abs(q[1] - target[1]) + rng.random() * 3
            ),
        )
        chosen.append(p)
        open_cells.remove(p)
    for x, y in chosen:
        grid[y][x] = "*"
    # Leave breathing room in the floor: a full tile of dots on every cell
    # makes a four-maze run needlessly long.  These are empty floor cells,
    # not walls, so all geometry and connectivity measurements are unchanged.
    for y in range(H):
        for x in range(W):
            if grid[y][x] == "." and rng.random() < 0.38:
                grid[y][x] = " "
    return homes, gates, {"x": px, "y": py}


def candidate(kind, seed, merge_posts=False):
    cells, edges = make_graph(kind, seed)
    # Prefer one tunnel on the outer rows and two on the more open layouts.
    possible_rows = [y for y in range(CH) if (0, y) in cells and (CW - 1, y) in cells]
    count = 1 if kind in (0, 2) else 2
    if len(possible_rows) < count:
        count = 1
    tunnel_rows = sorted(random.Random(seed ^ 0x7A11).sample(possible_rows, count))
    if merge_posts:
        edges, grid = merge_wall_posts(cells, edges, tunnel_rows)
    else:
        grid = tile_grid(cells, edges, tunnel_rows)
    homes, gates, player = place_specials(grid, cells, seed)
    mask = silhouette_mask(cells)
    rows = ["".join(row) for row in grid]
    # Numeric gates are floor in both runtime and checker copies.  Homes
    # remain # wall pockets, exactly as required by the export format.
    for i, gate in enumerate(gates):
        x, y = gate["x"], gate["y"]
        row = list(rows[y])
        row[x] = str(i + 1)
        rows[y] = "".join(row)
    metrics = check(rows)
    return {
        "rows": rows,
        "silhouette": mask,
        "homes": homes,
        "gates": gates,
        "player": player,
        "metrics": metrics,
        "cells": len(cells),
        "edges": len(edges),
    }


def select_candidate(kind):
    best = None
    best_score = None
    for seed in CANDIDATE_SEEDS[kind]:
        try:
            # Merge every candidate, not just the old winning graph.  Tile-space
            # checks in merge_wall_posts reject any edge removal that would
            # introduce a dead end, trap, open room, or overlong corridor.
            item = candidate(kind, seed, merge_posts=True)
        except (ValueError, IndexError):
            continue
        m = item["metrics"]
        if not valid_geometry(m):
            continue
        posts = isolated_wall_posts(item["rows"])
        ideal_edges = item["cells"] * 1.16
        # Wall shape is the first aesthetic criterion; playability metrics
        # remain hard constraints and break ties deterministically.
        score = (
            posts,
            -abs(item["edges"] - ideal_edges) * 0.12,
            -m["longest_corridor"] * 4,
            -abs(m["tiles_per_junction"] - 6.0) * 2,
        )
        if best_score is None or score < best_score:
            best, best_score = item, score
    if best is None:
        raise RuntimeError(f"no valid candidate for maze {kind + 1}")
    return best


def main():
    levels = []
    checker_maps = []
    for kind in range(4):
        item = select_candidate(kind)
        name, tag = NAMES[kind]
        levels.append(
            {
                "name": name,
                "tag": tag,
                "rows": item["rows"],
                "silhouette": item["silhouette"],
                "player": item["player"],
                "homes": item["homes"],
                "gates": item["gates"],
                "theme": THEMES[kind],
                "metrics": item["metrics"],
            }
        )
        checker_maps.append(item["rows"])
        print(
            kind + 1,
            name,
            item["metrics"],
            f"cells={item['cells']} edges={item['edges']}",
        )
    (ROOT / "mazes.json").write_text(json.dumps(checker_maps, indent=2) + "\n")
    data = "// Generated by tools/generate_mazes.py; rows mirror mazes.json.\n"
    data += "// Numeric release gates are floor; enemy homes remain # wall pockets.\n"
    data += "(function (root, factory) {\n  const data = factory();\n"
    data += (
        "  if (typeof module === 'object' && module.exports) module.exports = data;\n"
    )
    data += "  else root.LUMEN_DATA = data;\n"
    data += "})(typeof globalThis !== 'undefined' ? globalThis : this, function () {\n  return "
    data += json.dumps({"levels": levels}, indent=2) + ";\n});\n"
    (ROOT / "maze-data.js").write_text(data)


if __name__ == "__main__":
    main()
