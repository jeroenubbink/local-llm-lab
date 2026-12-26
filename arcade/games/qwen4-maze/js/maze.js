"use strict";
/* GLIMMERLOOP — maze generator.
 *
 * Tile maze (0 = open, 1 = wall) built from a recursive-backtracker on a
 * cell grid, then "braided" (extra openings carved in) to create loops —
 * loops matter a lot in a chase game: pure trees are death traps for the
 * player. A sealed hunter pen is carved in the lower middle, with one gap
 * on top. Everything is seeded per level, so a sector always looks the same
 * within a run but differs between sectors.
 */

const MAZE_W = 19;
const MAZE_H = 19;

function mulberry32(seed) {
	let a = seed >>> 0;
	return function () {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function generateLevel(level) {
	const W = MAZE_W,
		H = MAZE_H;
	const rng = mulberry32(((level * 2654435761) ^ 0x5eed) >>> 0);
	const idx = (x, y) => y * W + x;
	const g = new Uint8Array(W * H).fill(1);

	const CXN = 9,
		CYN = 9; // cell grid (tiles 2c+1)
	const DXC = [1, -1, 0, 0],
		DYC = [0, 0, 1, -1];
	// cells occupied by the hunter pen are excluded from generation
	const forb = (cx, cy) => cx >= 3 && cx <= 5 && cy >= 6 && cy <= 7;

	// --- recursive backtracker -------------------------------------------
	const visited = new Uint8Array(CXN * CYN);
	const startCell = [4, 8]; // tile (9,17) — player start
	visited[startCell[1] * CXN + startCell[0]] = 1;
	g[idx(9, 17)] = 0;
	const stack = [startCell];
	while (stack.length) {
		const [cx, cy] = stack[stack.length - 1];
		const opts = [];
		for (let k = 0; k < 4; k++) {
			const nx = cx + DXC[k],
				ny = cy + DYC[k];
			if (nx < 0 || ny < 0 || nx >= CXN || ny >= CYN) continue;
			if (forb(nx, ny) || visited[ny * CXN + nx]) continue;
			opts.push([nx, ny, k]);
		}
		if (!opts.length) {
			stack.pop();
			continue;
		}
		const [nx, ny, k] = opts[(rng() * opts.length) | 0];
		visited[ny * CXN + nx] = 1;
		g[idx(nx * 2 + 1, ny * 2 + 1)] = 0;
		g[idx(cx * 2 + 1 + DXC[k], cy * 2 + 1 + DYC[k])] = 0;
		stack.push([nx, ny]);
	}

	// --- braid: knock holes so the maze has loops -------------------------
	const braidP = Math.min(0.55, 0.12 + level * 0.045);
	for (let cy = 0; cy < CYN; cy++) {
		for (let cx = 0; cx < CXN; cx++) {
			if (forb(cx, cy)) continue;
			let deg = 0;
			const walls = [];
			for (let k = 0; k < 4; k++) {
				const nx = cx + DXC[k],
					ny = cy + DYC[k];
				if (nx < 0 || ny < 0 || nx >= CXN || ny >= CYN || forb(nx, ny))
					continue;
				const wx = cx * 2 + 1 + DXC[k],
					wy = cy * 2 + 1 + DYC[k];
				if (g[idx(wx, wy)] === 0)
					deg++; // a wall was carved this way
				else walls.push([wx, wy]);
			}
			const p = deg === 1 ? braidP : braidP * 0.45;
			if (walls.length && rng() < p) {
				const w = walls[(rng() * walls.length) | 0];
				g[idx(w[0], w[1])] = 0;
			}
		}
	}

	// --- hunter pen --------------------------------------------------------
	const penZone = new Set();
	for (let x = 8; x <= 10; x++) {
		for (let y = 13; y <= 14; y++) {
			g[idx(x, y)] = 0;
			penZone.add(x + "," + y);
		}
	}
	for (let x = 7; x <= 11; x++) {
		g[idx(x, 12)] = 1;
		g[idx(x, 15)] = 1;
	}
	for (let y = 12; y <= 15; y++) {
		g[idx(7, y)] = 1;
		g[idx(11, y)] = 1;
	}
	g[idx(9, 12)] = 0; // the single gap on top
	penZone.add("9,12");

	// --- dots & surges ------------------------------------------------------
	const surges = [
		{ x: 1, y: 1 },
		{ x: 17, y: 1 },
		{ x: 1, y: 17 },
		{ x: 17, y: 17 },
	];
	const surgeSet = new Set(surges.map((s) => s.x + "," + s.y));
	const noDot = new Set(["9,17", "9,11", "9,12"]); // player start + exit column
	const dots = [];
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			if (g[idx(x, y)] !== 0) continue;
			const k = x + "," + y;
			if (penZone.has(k) || noDot.has(k) || surgeSet.has(k)) continue;
			dots.push({ x, y });
		}
	}

	return {
		grid: g,
		W,
		H,
		dots,
		surges,
		penZone,
		playerStart: { x: 9, y: 17 },
		exit: { x: 9, y: 11 },
		gap: { x: 9, y: 12 },
		penCenter: { x: 9, y: 13 },
		spawns: [
			{ x: 8, y: 13 },
			{ x: 10, y: 13 },
			{ x: 8, y: 14 },
			{ x: 10, y: 14 },
		],
	};
}

// allow `require` from Node for testing without affecting the browser
if (typeof module !== "undefined" && module.exports) {
	module.exports = { generateLevel, MAZE_W, MAZE_H };
}
