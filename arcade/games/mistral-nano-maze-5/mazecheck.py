#!/usr/bin/env python3
"""Measure how playable a maze-chase layout is. Input: a JSON list of mazes, each a list of strings; '#' is wall, anything else
is floor. A floor cell on the left and right edge of the same row is a wrap-around tunnel.
  mazecheck.py mazes.json      prints per maze: dead ends, junction spacing, longest corridor without a choice, trap corridors
A trap corridor is a stretch you can only leave the way you came, or that splits the maze in two: there an enemy behind you
and one ahead always catch you. open_2x2 counts open 2x2 floor blocks: corridors should be one tile wide.
tunnels counts wrap-around rows: 1-2 are escape routes, more make you watch both sides of the screen at once.
A good chase maze has 1-2 tunnels, 0 dead ends, 0 trap cells, 0 open 2x2 blocks, and a choice at least every ~6 tiles."""

import json
import sys
from collections.abc import Iterator
from typing import TypedDict


class Metrics(TypedDict):
    floor: int
    tunnels: int
    open_2x2: int
    dead_ends: int
    junctions: int
    tiles_per_junction: float
    longest_corridor: int
    trap_cells: int
    trap_share: str


def nbrs(g: list[str], r: int, c: int) -> Iterator[tuple[int, int]]:
    H, W = len(g), len(g[0])
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        rr, cc = r + dr, (c + dc) % W  # columns wrap: tunnels
        if (
            0 <= rr < H
            and (c + dc in range(W) or g[r][0] != "#" and g[r][W - 1] != "#")
            and g[rr][cc] != "#"
        ):
            yield rr, cc


def check(g: list[str]) -> Metrics:
    W = max(map(len, g))
    g = [row.ljust(W, "#") for row in g]
    cells = [(r, c) for r, row in enumerate(g) for c, ch in enumerate(row) if ch != "#"]
    deg = {p: len(set(nbrs(g, *p))) for p in cells}
    dead = sum(1 for d in deg.values() if d == 1)
    junc = [p for p, d in deg.items() if d >= 3]
    # corridors: chains of degree-2 cells between junctions/dead ends
    seen, longest = set(), 0
    for p in cells:
        if deg[p] != 2 or p in seen:
            continue
        chain, stack = 0, [p]
        seen.add(p)
        while stack:
            q = stack.pop()
            chain += 1
            for n in nbrs(g, *q):
                if deg[n] == 2 and n not in seen:
                    seen.add(n)
                    stack.append(n)
        longest = max(longest, chain)
    # bridges (Tarjan, iterative) on the cell graph: cells on a bridge edge are trap cells
    idx: dict[tuple[int, int], int] = {}
    low: dict[tuple[int, int], int] = {}
    trap: set[tuple[int, int]] = set()
    t = [0]
    for s in cells:
        if s in idx:
            continue
        idx[s] = low[s] = t[0]
        t[0] += 1
        st: list[
            tuple[tuple[int, int], tuple[int, int] | None, Iterator[tuple[int, int]]]
        ] = [(s, None, iter(set(nbrs(g, *s))))]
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
                    st.append((w, v, iter(set(nbrs(g, *w)))))
                    break
            else:
                st.pop()
                if par is not None:
                    low[par] = min(low[par], low[v])
                    if low[v] > idx[par]:
                        trap |= {v, par}
    rooms = sum(
        1
        for r in range(len(g) - 1)
        for c in range(W - 1)
        if "#" not in g[r][c : c + 2] + g[r + 1][c : c + 2]
    )
    tunnels = sum(1 for row in g if row[0] != "#" and row[-1] != "#")
    return {
        "floor": len(cells),
        "tunnels": tunnels,
        "open_2x2": rooms,
        "dead_ends": dead,
        "junctions": len(junc),
        "tiles_per_junction": round(len(cells) / max(1, len(junc)), 1),
        "longest_corridor": longest,
        "trap_cells": len(trap),
        "trap_share": f"{100 * len(trap) / len(cells):.0f}%",
    }


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        mazes = json.load(source)
    for i, maze in enumerate(mazes, 1):
        print(i, check(maze))
