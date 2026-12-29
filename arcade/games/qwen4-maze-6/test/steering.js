"use strict";
/* GLIMMERLOOP steering test.  Uses a synthetic maze with one long corridor
   and known junctions to verify the three guarantees from the review:
     1. an early turn is buffered and taken at the NEXT junction
     2. a turn pressed just past a centre still counts (cornering assist)
     3. the player never turns by itself (no input -> keeps going straight)
   Run: node test/steering.js */

const { MAZES, Core } = require("./bot.js");

// synthetic 21x21 maze: corridor row y=5 (x=1..19), down-branch at x=6
// (y=6..8), up-branch at x=14 (y=2..4), door column x=10 (y=6..9).
// Hunters never release (firstRelease huge) so only the player is tested.
function syntheticMaze() {
	const g = Array.from({ length: 21 }, () => Array(21).fill("#"));
	for (let x = 1; x <= 19; x++) g[5][x] = ".";
	for (let y = 6; y <= 8; y++) g[y][6] = ".";
	for (let y = 2; y <= 4; y++) g[y][14] = ".";
	for (let y = 6; y <= 9; y++) g[y][10] = ".";
	return {
		name: "STEERING TEST",
		hue: 0,
		scene: "grid",
		grid: g.map((r) => r.join("")),
		outline: g.map((r) => r.join("")),
		tunnelRows: [],
		surges: [
			[1, 1],
			[19, 19],
		],
		start: [3, 5],
		diff: { ...MAZES[0].diff, firstRelease: 9999, releaseGap: 9999 },
	};
}

const DT = 1 / 120;
let failures = 0;
function check(name, cond, extra = "") {
	if (cond) console.log(`  PASS  ${name}`);
	else {
		failures++;
		console.log(`  FAIL  ${name} ${extra}`);
	}
}

function newCore() {
	const core = new Core([syntheticMaze()]);
	core.newGame();
	// run out the READY intro
	for (let i = 0; i < 400 && core.status !== "play"; i++) core.update(DT, {});
	if (core.status !== "play") throw new Error("never reached play");
	return core;
}

// step until predicate(x,y) is true or t expires; feed dir each step
function runUntil(core, pred, dir, maxT = 10) {
	let t = 0;
	const p = core.player;
	while (t < maxT) {
		core.update(DT, { dir });
		t += DT;
		if (pred(p.x, p.y)) return true;
	}
	return false;
}

console.log("GLIMMERLOOP steering test (dt=1/120)");

// 1) buffered early turn: press DOWN far before the x=6 junction; the turn
//    must happen AT the junction centre (x=6.5), not before.
{
	const core = newCore();
	let turnedAt = null;
	const p = core.player;
	// activate going right, then press down once at x ~ 4.5
	runUntil(core, (x) => x >= 4.5, 0);
	const pressedAt = { x: p.x };
	let t = 0;
	while (t < 6) {
		const dir = p.x >= pressedAt.x + 0.9 ? 2 : 0; // one press, then hold R
		core.update(DT, { dir });
		t += DT;
		if (p.dir === 2) {
			turnedAt = { x: p.x, y: p.y };
			break;
		}
	}
	check(
		"early turn is taken at the next junction",
		turnedAt !== null &&
			Math.abs(turnedAt.x - 6.5) < 0.06 &&
			turnedAt.y > 5.4,
		JSON.stringify(turnedAt),
	);
}

// 1b) a turn pressed just BEFORE the centre (within CORNER_PRE) still counts
{
	const core = newCore();
	const p = core.player;
	runUntil(core, (x) => x >= 6.3, 0); // inside the 0.3-tile pre-window
	core.update(DT, { dir: 2 });
	let t = 0,
		turned = false;
	while (t < 2) {
		core.update(DT, { dir: p.dir });
		t += DT;
		if (p.dir === 2) {
			turned = true;
			break;
		}
	}
	check(
		"turn pressed just before a centre snaps and counts",
		turned && Math.abs(p.x - 6.5) < 0.06,
		`x=${p.x.toFixed(3)}`,
	);
}

// 2) a turn pressed just PAST the centre still counts (cornering assist):
//    cross x=6.5 going right, press DOWN at x ~ 6.65 (within 0.34 post)
{
	const core = newCore();
	const p = core.player;
	runUntil(core, (x) => x > 6.55, 0);
	const pastAt = p.x;
	core.update(DT, { dir: 2 }); // press late, just past the centre
	let t = 0,
		turned = false;
	while (t < 2) {
		core.update(DT, { dir: p.dir });
		t += DT;
		if (p.dir === 2) {
			turned = true;
			break;
		}
	}
	check(
		"turn pressed just past a centre still counts",
		turned && pastAt < 6.5 + 0.34 && Math.abs(p.x - 6.5) < 0.06,
		`pressed at x=${pastAt.toFixed(3)}`,
	);
}

// 2b) …but a turn pressed well past the centre (> 0.34) must NOT snap:
//     the player keeps going straight until the next junction.
{
	const core = newCore();
	const p = core.player;
	runUntil(core, (x) => x > 6.9, 0); // past the assist window
	core.update(DT, { dir: 2 }); // press late, well past the assist window
	let t = 0,
		snapped = false;
	for (let i = 0; i < 12; i++) {
		core.update(DT, {}); // release: the buffered turn waits for a junction
		t += DT;
		if (p.dir === 2 || p.x < 6.5) {
			snapped = true;
			break;
		}
	}
	check(
		"turn pressed far past a centre does not snap (waits for a junction)",
		!snapped && p.dir === 0 && p.x > 6.9,
		`dir=${p.dir} x=${p.x.toFixed(3)}`,
	);
}

// 3) the player never turns by itself: straight corridor, junctions passed,
//    no input after activation -> direction and row never change.
{
	const core = newCore();
	const p = core.player;
	runUntil(core, (x) => x >= 3.5, 0);
	let t = 0,
		drift = false;
	const y0 = p.y;
	while (t < 1.4) {
		core.update(DT, {}); // NO input at all
		t += DT;
		if (p.dir !== 0 || Math.abs(p.y - y0) > 1e-9) {
			drift = true;
			break;
		}
	}
	check(
		"with no input the player never turns or drifts (passes junctions straight)",
		!drift && p.dir === 0 && Math.abs(p.y - y0) < 1e-9 && p.x > 12,
		`x=${p.x.toFixed(2)} y=${p.y.toFixed(2)} dir=${p.dir}`,
	);
}

// 3b) holding the current direction must not snap the player to centres
//     (regression: cornering assist only reacts to a NEW turn input)
{
	const core = newCore();
	const p = core.player;
	runUntil(core, (x) => x >= 6.3, 0);
	let t = 0,
		snapped = false;
	const xs = [];
	while (t < 0.5) {
		core.update(DT, { dir: 0 }); // keep holding RIGHT through the junction
		t += DT;
		xs.push(p.x);
		if (p.dir !== 0) {
			snapped = true;
			break;
		}
	}
	// x must be strictly increasing (no backward snap to 6.5)
	const monotone = xs.every((v, i) => i === 0 || v >= xs[i - 1] - 1e-9);
	check(
		"holding the current direction never snaps or turns",
		!snapped && monotone && p.x > 6.5,
		`x=${p.x.toFixed(3)}`,
	);
}

console.log(failures === 0 ? "ALL STEERING TESTS PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);