"use strict";
/* =========================================================================
   GLIMMERLOOP — a neon maze chase
   -------------------------------------------------------------------------
   You are GLIM, a loose spark loose in the grid. Eat every mote to open the
   next sector while four hunters try to unplug you. Grab a SURGE star and
   the hunt reverses — for a few glorious seconds, you are the monster.

   Everything is drawn and synthesised at runtime: no images, no audio
   files, no fonts, no network. Works from file:// or any static server.
   ========================================================================= */

// --- constants -------------------------------------------------------------
const TILE = 32;
const COLS = 19,
	ROWS = 19;
const HUD_H = 76;
const LW = COLS * TILE,
	LH = ROWS * TILE + HUD_H;

const DX = [1, -1, 0, 0]; // dir indices: 0=R 1=L 2=D 3=U
const DY = [0, 0, 1, -1];
const REV = (d) => (d + 2) % 4;

const LEVEL_NAMES = [
	"FIRST LIGHT",
	"CINDER WORKS",
	"VERDANT LOOP",
	"NULL SECTOR",
	"AMBER DISTRICT",
	"ION GARDEN",
	"CRIMSON CIRCUIT",
	"BLACKOUT REACH",
	"ULTRAVIOLET",
	"TIDE OF EMBER",
	"GHOST FREQUENCY",
	"PRISM FALL",
];

const HUNTER_DEFS = [
	{
		type: "vex",
		name: "VEX",
		color: "#ff2d78",
		shape: "diamond",
		corner: { x: 17, y: 1 },
		blurb: "beelines for you",
	},
	{
		type: "kip",
		name: "KIP",
		color: "#7cff4f",
		shape: "blob",
		corner: { x: 1, y: 1 },
		blurb: "aims ahead, cuts you off",
	},
	{
		type: "brute",
		name: "BRUTE",
		color: "#ff9f1c",
		shape: "hex",
		corner: { x: 17, y: 17 },
		blurb: "wanders, then charges",
	},
	{
		type: "nox",
		name: "NOX",
		color: "#b26bff",
		shape: "tri",
		corner: { x: 1, y: 17 },
		blurb: "mirrors you across the maze",
	},
];

const WAVES = [
	[6, false],
	[18, true],
	[6, false],
	[18, true],
	[5, false],
	[Infinity, true],
];
const EXTRA_AT = [10000, 25000, 45000, 70000, 100000];
const MUNCH_PTS = [200, 400, 800, 1600];

// --- canvas ----------------------------------------------------------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
let DPR = 1;

function fit() {
	DPR = Math.min(2, window.devicePixelRatio || 1);
	canvas.width = Math.round(LW * DPR);
	canvas.height = Math.round(LH * DPR);
	const s = Math.max(
		0.4,
		Math.min((window.innerWidth - 20) / LW, (window.innerHeight - 20) / LH),
	);
	stage.style.width = Math.floor(LW * s) + "px";
	stage.style.height = Math.floor(LH * s) + "px";
}
window.addEventListener("resize", fit);

// --- input (keyboard + standard gamepad) ------------------------------------
function getGamepad() {
	if (!navigator.getGamepads) return null;
	const gps = navigator.getGamepads();
	for (const g of gps) if (g && g.connected) return g;
	return null;
}

const Input = {
	down: new Set(),
	edge: new Set(),
	prevV: 0,
	gpPrev: { 0: false, 1: false, 8: false, 9: false },

	vec() {
		let x = 0,
			y = 0;
		if (this.down.has("ArrowLeft") || this.down.has("KeyA")) x -= 1;
		if (this.down.has("ArrowRight") || this.down.has("KeyD")) x += 1;
		if (this.down.has("ArrowUp") || this.down.has("KeyW")) y -= 1;
		if (this.down.has("ArrowDown") || this.down.has("KeyS")) y += 1;
		const gp = getGamepad();
		if (gp) {
			const B = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
			const dz = (v) => (Math.abs(v) > 0.35 ? v : 0);
			let gx = dz(gp.axes[0] || 0),
				gy = dz(gp.axes[1] || 0);
			if (B(14)) gx = -1;
			if (B(15)) gx = 1;
			if (B(12)) gy = -1;
			if (B(13)) gy = 1;
			if (gx || gy) {
				if (Math.abs(gx) >= Math.abs(gy)) {
					x = gx > 0 ? 1 : -1;
					y = 0;
				} else {
					x = 0;
					y = gy > 0 ? 1 : -1;
				}
			}
		}
		return [x, y];
	},

	dirNow() {
		const [x, y] = this.vec();
		if (!x && !y) return null;
		return Math.abs(x) >= Math.abs(y) ? (x > 0 ? 0 : 1) : y > 0 ? 2 : 3;
	},

	poll() {
		const [x, y] = this.vec();
		const gp = getGamepad();
		const B = (i) => !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
		const a = B(0),
			b = B(1),
			st = B(9),
			se = B(8);
		if (a || b || st || se) AudioSys.ensure(); // gamepad press counts as a gesture
		const A =
			this.edge.has("Enter") ||
			this.edge.has("Space") ||
			(a && !this.gpPrev[0]);
		const Bk = this.edge.has("Backspace") || (b && !this.gpPrev[1]);
		const St =
			this.edge.has("Escape") ||
			this.edge.has("KeyP") ||
			(st && !this.gpPrev[9]);
		const Se = this.edge.has("KeyM") || (se && !this.gpPrev[8]);
		this.gpPrev = { 0: a, 1: b, 8: se, 9: st };
		let vEdge = 0;
		if (y !== 0 && this.prevV === 0) vEdge = y;
		this.prevV = y;
		let dir = null;
		if (x || y)
			dir = Math.abs(x) >= Math.abs(y) ? (x > 0 ? 0 : 1) : y > 0 ? 2 : 3;
		this.edge.clear();
		return { A, Bk, St, Se, vEdge, dir };
	},

	init() {
		window.addEventListener("keydown", (e) => {
			if (
				[
					"ArrowUp",
					"ArrowDown",
					"ArrowLeft",
					"ArrowRight",
					"Space",
					"Backspace",
				].includes(e.code)
			) {
				e.preventDefault();
			}
			if (!e.repeat) this.edge.add(e.code);
			this.down.add(e.code);
			AudioSys.ensure();
		});
		window.addEventListener("keyup", (e) => this.down.delete(e.code));
		window.addEventListener("blur", () => {
			this.down.clear();
			if (state === "play") pauseGame();
		});
		window.addEventListener("gamepadconnected", () => {
			toast("CONTROLLER LINKED");
			AudioSys.ensure();
		});
		window.addEventListener("pointerdown", () => AudioSys.ensure());
		document.addEventListener("visibilitychange", () => {
			if (document.hidden && state === "play") pauseGame();
		});
	},
};

// --- game state -------------------------------------------------------------
let state = "title"; // title|howto|intro|ready|play|pause|dying|clear|gameover
let time = 0,
	lastTs = 0;
let level = 1,
	score = 0,
	lives = 3,
	extraIdx = 0;
let hiScore = 0,
	hiAtStart = 0,
	newRecord = false;
try {
	hiScore = parseInt(localStorage.getItem("glimmerloop_hi") || "0", 10) || 0;
} catch {
	/* ignore */
}

let maze = null,
	dotMap = new Map(),
	dotsLeft = 0,
	openTiles = [];
let palette = null,
	wallLayer = null,
	dotSprite = null;
let fog = false,
	levelName = "",
	surgeDur = 8;
let surgeT = 0,
	chain = 0;
let waveT = 0,
	lastChase = null,
	toRelease = 0,
	releaseT = 0;
let introT = 0,
	readyT = 0,
	dieT = 0,
	clearT = 0,
	clearBonus = 0;
let menuSel = 0,
	hitstop = 0,
	trailT = 0;
let toastMsg = null;

const player = { x: 0, y: 0, dir: 1, queue: null, stopped: false };
let enemies = [];

// fx
const particles = [],
	popups = [];
let shakeT = 0,
	shakeMag = 0;
let glitchT = 0;
const orbs = [];
for (let i = 0; i < 8; i++) {
	orbs.push({
		x: Math.random() * LW,
		y: Math.random() * LH,
		r: 60 + Math.random() * 130,
		hue: Math.random() * 360,
		vx: (Math.random() - 0.5) * 14,
		vy: (Math.random() - 0.5) * 9,
	});
}
const motes = [];
for (let i = 0; i < 26; i++) {
	motes.push({
		x: Math.random() * LW,
		y: Math.random() * LH,
		v: 8 + Math.random() * 20,
		p: Math.random() * 7,
	});
}

// --- helpers ----------------------------------------------------------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const key = (x, y) => x + "," + y;

function openTile(x, y) {
	return (
		x >= 0 && y >= 0 && x < COLS && y < ROWS && maze.grid[y * COLS + x] === 0
	);
}
function passPlayer(x, y) {
	return openTile(x, y) && !maze.penZone.has(key(x, y));
}
function tileOf(e) {
	return {
		x: clamp(Math.floor(e.x / TILE), 0, COLS - 1),
		y: clamp(Math.floor(e.y / TILE), 0, ROWS - 1),
	};
}
function clampTile(t) {
	return { x: clamp(t.x, 0, COLS - 1), y: clamp(t.y, 0, ROWS - 1) };
}
function randomOpenTile() {
	return openTiles[(Math.random() * openTiles.length) | 0];
}
function chasePhase() {
	let t = waveT;
	for (const [dur, chase] of WAVES) {
		if (t < dur) return chase;
		t -= dur;
	}
	return true;
}
function toast(text) {
	toastMsg = { text, t: 2.4 };
}

function burst(x, y, color, n, speed = 110) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * Math.PI * 2;
		const sp = speed * (0.3 + Math.random() * 0.9);
		const l = 0.35 + Math.random() * 0.45;
		particles.push({
			x,
			y,
			vx: Math.cos(a) * sp,
			vy: Math.sin(a) * sp,
			life: l,
			max: l,
			size: 1.5 + Math.random() * 3,
			color,
		});
	}
}
function popup(x, y, text, color) {
	popups.push({ x, y, text, color, t: 1.15 });
}
function shake(mag, dur) {
	shakeMag = mag;
	shakeT = dur;
}

// --- BFS flow fields ---------------------------------------------------------
function fieldFrom(sx, sy, pass) {
	const dist = new Int16Array(COLS * ROWS).fill(-1);
	const q = [sy * COLS + sx];
	dist[sy * COLS + sx] = 0;
	let h = 0;
	while (h < q.length) {
		const i = q[h++];
		const x = i % COLS,
			y = (i / COLS) | 0,
			d = dist[i];
		for (let k = 0; k < 4; k++) {
			const nx = x + DX[k],
				ny = y + DY[k];
			if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
			const j = ny * COLS + nx;
			if (dist[j] !== -1 || !pass(nx, ny)) continue;
			dist[j] = d + 1;
			q.push(j);
		}
	}
	return dist;
}

function passForEnemy(e) {
	const inPen = e.mode === "pen" || e.mode === "out" || e.mode === "eaten";
	return (x, y) => {
		if (!openTile(x, y)) return false;
		if (!maze.penZone.has(key(x, y))) return true;
		return inPen;
	};
}

// --- movement -----------------------------------------------------------------
// Moves `dist` px along e.dir, firing onArrive(e, tile) whenever e lands
// exactly on a tile centre (the only place direction changes may happen).
// `passFn(x, y)` says whether e may enter a tile.
function stepEntity(e, dist, onArrive, passFn) {
	let rem = dist,
		guard = 16;
	while (rem > 1e-9 && guard-- > 0) {
		const t = tileOf(e);
		const cx = (t.x + 0.5) * TILE,
			cy = (t.y + 0.5) * TILE;
		const s = (cx - e.x) * DX[e.dir] + (cy - e.y) * DY[e.dir];
		const nt = { x: t.x + DX[e.dir], y: t.y + DY[e.dir] };

		if (s > 1e-6) {
			// current centre is ahead: walk to it
			const mv = Math.min(rem, s);
			e.x += DX[e.dir] * mv;
			e.y += DY[e.dir] * mv;
			rem -= mv;
			if (mv >= s - 1e-9) {
				e.x = cx;
				e.y = cy;
				if (onArrive) onArrive(e, t);
				if (e.stopped) return;
				if (!passFn(nt.x, nt.y)) {
					e.stopped = true;
					return;
				}
				if (rem <= 1e-9) return;
			}
			continue;
		}

		// at or past the current centre
		if (!passFn(nt.x, nt.y)) {
			// wall ahead: sit on the centre and let the AI react (turn around…)
			e.x = cx;
			e.y = cy;
			if (onArrive) onArrive(e, t);
			if (e.stopped) return;
			if (passFn(t.x + DX[e.dir], t.y + DY[e.dir])) continue; // AI picked a new dir
			e.stopped = true;
			return;
		}
		// distance to the NEXT centre along dir (TILE when exactly on centre)
		const tdist = TILE + s;
		const mv = Math.min(rem, tdist);
		e.x += DX[e.dir] * mv;
		e.y += DY[e.dir] * mv;
		rem -= mv;
		if (mv >= tdist - 1e-9) {
			e.x = (nt.x + 0.5) * TILE;
			e.y = (nt.y + 0.5) * TILE;
			if (onArrive) onArrive(e, nt);
			if (e.stopped) return;
			if (rem <= 1e-9) return;
		}
	}
}

// --- level construction -------------------------------------------------------
function makePalette(lv) {
	const hue = (185 + (lv - 1) * 50) % 360;
	return {
		hue,
		wallFill: `hsl(${hue} 45% 7%)`,
		wallEdge: `hsl(${hue} 95% 62%)`,
		wallCore: `hsl(${hue} 100% 84%)`,
		dot: `hsl(${(hue + 45) % 360} 95% 78%)`,
		hud: `hsl(${hue} 85% 70%)`,
		floor: "#070a14",
	};
}

function makeDotSprite(color) {
	const c = document.createElement("canvas");
	c.width = 24;
	c.height = 24;
	const g = c.getContext("2d");
	const grad = g.createRadialGradient(12, 12, 0, 12, 12, 12);
	grad.addColorStop(0, "rgba(255,255,255,0.95)");
	grad.addColorStop(0.35, color);
	grad.addColorStop(1, "rgba(0,0,0,0)");
	g.fillStyle = grad;
	g.fillRect(0, 0, 24, 24);
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.arc(12, 12, 2.6, 0, 7);
	g.fill();
	return c;
}

function renderWallLayer() {
	const c = document.createElement("canvas");
	c.width = COLS * TILE;
	c.height = ROWS * TILE;
	const g = c.getContext("2d");
	g.fillStyle = palette.floor;
	g.fillRect(0, 0, c.width, c.height);
	// wall bodies
	g.fillStyle = palette.wallFill;
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (maze.grid[y * COLS + x] === 1)
				g.fillRect(x * TILE, y * TILE, TILE, TILE);
		}
	}
	// faint circuit texture inside walls
	g.fillStyle = "rgba(255,255,255,0.045)";
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (maze.grid[y * COLS + x] === 1) {
				g.fillRect(x * TILE + TILE / 2 - 1, y * TILE + TILE / 2 - 1, 2, 2);
			}
		}
	}
	// neon edges where wall meets corridor
	const segs = [];
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (maze.grid[y * COLS + x] !== 1) continue;
			const px = x * TILE,
				py = y * TILE,
				inset = 5;
			if (openTileRaw(x + 1, y))
				segs.push([px + TILE - inset, py, px + TILE - inset, py + TILE]);
			if (openTileRaw(x - 1, y))
				segs.push([px + inset, py, px + inset, py + TILE]);
			if (openTileRaw(x, y + 1))
				segs.push([px, py + TILE - inset, px + TILE, py + TILE - inset]);
			if (openTileRaw(x, y - 1))
				segs.push([px, py + inset, px + TILE, py + inset]);
		}
	}
	g.lineCap = "round";
	g.lineJoin = "round";
	// glow pass
	g.strokeStyle = palette.wallEdge;
	g.lineWidth = 4.5;
	g.shadowColor = palette.wallEdge;
	g.shadowBlur = 15;
	g.globalAlpha = 0.85;
	g.beginPath();
	for (const s of segs) {
		g.moveTo(s[0], s[1]);
		g.lineTo(s[2], s[3]);
	}
	g.stroke();
	// hot core pass
	g.shadowBlur = 0;
	g.globalAlpha = 1;
	g.strokeStyle = palette.wallCore;
	g.lineWidth = 1.6;
	g.beginPath();
	for (const s of segs) {
		g.moveTo(s[0], s[1]);
		g.lineTo(s[2], s[3]);
	}
	g.stroke();
	return c;
}

function openTileRaw(x, y) {
	if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
	return maze.grid[y * COLS + x] === 0;
}

function makeEnemies() {
	enemies = HUNTER_DEFS.map((d, i) => ({
		...d,
		i,
		spawn: maze.spawns[i],
		x: (maze.spawns[i].x + 0.5) * TILE,
		y: (maze.spawns[i].y + 0.5) * TILE,
		dir: 3,
		mode: "pen",
		stopped: false,
		respawnT: 0,
		everReleased: false,
		wp: null,
	}));
}

function buildLevel() {
	maze = generateLevel(level);
	dotMap = new Map();
	for (const d of maze.dots)
		dotMap.set(key(d.x, d.y), { x: d.x, y: d.y, eaten: false });
	dotsLeft = maze.dots.length;
	for (const s of maze.surges) s.eaten = false;
	openTiles = [];
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (openTileRaw(x, y) && !maze.penZone.has(key(x, y)))
				openTiles.push({ x, y });
		}
	}
	palette = makePalette(level);
	fog = level % 4 === 0;
	levelName = LEVEL_NAMES[(level - 1) % LEVEL_NAMES.length];
	surgeDur = Math.max(3.5, 8.5 - level * 0.55);
	wallLayer = renderWallLayer();
	dotSprite = makeDotSprite(palette.dot);
	makeEnemies();
	resetPositions();
	particles.length = 0;
	popups.length = 0;
}

function resetPositions() {
	player.x = (maze.playerStart.x + 0.5) * TILE;
	player.y = (maze.playerStart.y + 0.5) * TILE;
	player.dir = 1;
	player.queue = null;
	player.stopped = true; // hold still until the first input
	for (const e of enemies) {
		e.x = (e.spawn.x + 0.5) * TILE;
		e.y = (e.spawn.y + 0.5) * TILE;
		e.dir = 3;
		e.mode = "pen";
		e.stopped = false;
		e.respawnT = 0;
		e.everReleased = false;
		e.wp = null;
	}
	toRelease = enemies.length;
	releaseT = 0.6;
	waveT = 0;
	lastChase = null;
	surgeT = 0;
	chain = 0;
	AudioSys.setIntense(false);
}

function startGame() {
	score = 0;
	lives = 3;
	level = 1;
	extraIdx = 0;
	hiAtStart = hiScore;
	newRecord = false;
	buildLevel();
	state = "intro";
	introT = 2.2;
}

function saveHi() {
	if (score > hiScore) {
		hiScore = score;
		try {
			localStorage.setItem("glimmerloop_hi", String(hiScore));
		} catch {
			/* ignore */
		}
	}
}

function pauseGame() {
	if (state !== "play") return;
	state = "pause";
	AudioSys.setDuck(true);
}
function resumeGame() {
	if (state !== "pause") return;
	state = "play";
	AudioSys.setDuck(false);
}

// --- gameplay -----------------------------------------------------------------
function onPlayerArrive(e, t) {
	if (e.queue !== null && passPlayer(t.x + DX[e.queue], t.y + DY[e.queue])) {
		e.dir = e.queue;
		e.queue = null;
	}
}

function updatePlayer(dt, inp) {
	const p = player;
	if (inp.dir !== null) p.queue = inp.dir;

	// instant reversal anywhere
	if (p.queue !== null && !p.stopped && p.queue === REV(p.dir)) {
		p.dir = p.queue;
		p.queue = null;
	}

	// cornering assist: just slipped past a centre where the queued dir was open
	if (p.queue !== null) {
		const t = tileOf(p);
		const cx = (t.x + 0.5) * TILE,
			cy = (t.y + 0.5) * TILE;
		const s = (cx - p.x) * DX[p.dir] + (cy - p.y) * DY[p.dir];
		const q = p.queue;
		if (s < 0 && s > -TILE * 0.3 && passPlayer(t.x + DX[q], t.y + DY[q])) {
			p.x = cx;
			p.y = cy;
			p.dir = q;
			p.queue = null;
		}
	}

	if (p.stopped) {
		const d = p.queue !== null ? p.queue : inp.dir;
		const t = tileOf(p);
		if (d === null || !passPlayer(t.x + DX[d], t.y + DY[d])) return;
		p.dir = d;
		p.queue = null;
		p.stopped = false;
	}

	const speed = (surgeT > 0 ? 7.6 : 6.7) * TILE;
	stepEntity(p, speed * dt, onPlayerArrive, passPlayer);

	// trail
	trailT -= dt;
	if (trailT <= 0 && !p.stopped) {
		trailT = 0.03;
		particles.push({
			x: p.x - DX[p.dir] * 9 + (Math.random() - 0.5) * 5,
			y: p.y - DY[p.dir] * 9 + (Math.random() - 0.5) * 5,
			vx: -DX[p.dir] * 22,
			vy: -DY[p.dir] * 22,
			life: 0.3,
			max: 0.3,
			size: 3,
			color: surgeT > 0 ? `hsl(${(time * 420) % 360} 100% 70%)` : "#41e8ff",
		});
	}

	// eat mote
	const t2 = tileOf(p);
	const dot = dotMap.get(key(t2.x, t2.y));
	if (dot && !dot.eaten) {
		dot.eaten = true;
		dotsLeft--;
		score += 10;
		AudioSys.sfx.eat();
		burst((t2.x + 0.5) * TILE, (t2.y + 0.5) * TILE, palette.dot, 4, 60);
		checkExtra();
	}

	// eat surge star
	for (const s of maze.surges) {
		if (s.eaten) continue;
		const d = Math.hypot((s.x + 0.5) * TILE - p.x, (s.y + 0.5) * TILE - p.y);
		if (d < TILE * 0.7) eatSurge(s);
	}
}

function eatSurge(s) {
	s.eaten = true;
	score += 50;
	surgeT = surgeDur;
	chain = 0;
	AudioSys.sfx.surge();
	AudioSys.setIntense(true);
	popup((s.x + 0.5) * TILE, (s.y + 0.5) * TILE - 10, "SURGE!", "#ffd54a");
	burst((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, "#ffd54a", 30, 170);
	shake(4, 0.25);
	for (const e of enemies) if (e.mode === "active") e.mode = "frightened";
	checkExtra();
}

function huntTarget(e, t) {
	if (!chasePhase()) return e.corner;
	const pt = tileOf(player);
	switch (e.type) {
		case "vex":
			return pt;
		case "kip": {
			const d = player.dir;
			return clampTile({ x: pt.x + DX[d] * 4, y: pt.y + DY[d] * 4 });
		}
		case "brute": {
			const md = Math.abs(pt.x - t.x) + Math.abs(pt.y - t.y);
			if (md > 7) {
				if (!e.wp || (e.wp.x === t.x && e.wp.y === t.y))
					e.wp = randomOpenTile();
				return e.wp;
			}
			return pt;
		}
		case "nox":
			return clampTile({ x: pt.x * 2 - t.x, y: pt.y * 2 - t.y });
	}
	return pt;
}

function decide(e) {
	const t = tileOf(e);
	const pass = passForEnemy(e);
	const pt = tileOf(player);
	let field,
		flee = false;
	if (e.mode === "out") field = fieldFrom(maze.exit.x, maze.exit.y, pass);
	else if (e.mode === "eaten")
		field = fieldFrom(maze.penCenter.x, maze.penCenter.y, pass);
	else if (e.mode === "frightened") {
		field = fieldFrom(pt.x, pt.y, pass);
		flee = true;
	} else {
		const tgt = huntTarget(e, t);
		field = fieldFrom(tgt.x, tgt.y, pass);
	}

	const rev = REV(e.dir);
	let best = [],
		bestVal = flee ? -1 : Infinity;
	for (let k = 0; k < 4; k++) {
		if (k === rev) continue;
		const nx = t.x + DX[k],
			ny = t.y + DY[k];
		if (!pass(nx, ny)) continue;
		const d = field[ny * COLS + nx];
		if (d < 0) continue;
		if (flee ? d > bestVal : d < bestVal) {
			bestVal = d;
			best = [k];
		} else if (d === bestVal) best.push(k);
	}
	if (!best.length) {
		// dead end (or cornered): allow reversal, then anything
		const nx = t.x + DX[rev],
			ny = t.y + DY[rev];
		if (pass(nx, ny)) best = [rev];
		else {
			for (let k = 0; k < 4; k++) {
				if (pass(t.x + DX[k], t.y + DY[k])) best.push(k);
			}
		}
	}
	if (best.length) {
		e.dir = best[(Math.random() * best.length) | 0];
		e.stopped = false;
	} else e.stopped = true;
}

function enemyArrive(e, t) {
	if (e.mode === "out" && t.x === maze.exit.x && t.y === maze.exit.y) {
		e.mode = surgeT > 0 ? "frightened" : "active";
		AudioSys.sfx.release();
	}
	if (e.mode === "eaten") {
		if (maze.penZone.has(key(t.x, t.y)) && t.y >= 13) {
			e.mode = "pen";
			e.respawnT = 1.0;
			e.x = (e.spawn.x + 0.5) * TILE;
			e.y = (e.spawn.y + 0.5) * TILE;
			e.dir = 3;
			e.stopped = false;
			return;
		}
	}
	decide(e);
}

function updateEnemy(e, dt) {
	if (e.mode === "pen") {
		if (e.respawnT > 0) e.respawnT -= dt;
		else if (e.everReleased) {
			e.mode = "out";
			e.stopped = false;
		}
		return;
	}
	let sp = 4.9 + Math.min(level, 10) * 0.16;
	if (e.mode === "frightened") sp *= 0.62;
	else if (e.mode === "eaten") sp *= 2.3;
	else if (e.mode === "out") sp *= 0.9;
	stepEntity(e, sp * TILE * dt, enemyArrive, passForEnemy(e));
}

function updatePlay(dt, inp) {
	// scatter / chase waves
	waveT += dt;
	const c = chasePhase();
	if (lastChase !== null && c !== lastChase) {
		for (const e of enemies) {
			if (e.mode === "active" || e.mode === "frightened") e.dir = REV(e.dir);
		}
	}
	lastChase = c;

	// hunter releases
	if (toRelease > 0) {
		releaseT -= dt;
		if (releaseT <= 0) {
			const e = enemies.find((x) => x.mode === "pen" && !x.everReleased);
			if (e) {
				e.everReleased = true;
				e.mode = "out";
				e.stopped = false;
				toRelease--;
				releaseT = 2.6;
				AudioSys.sfx.release();
			} else releaseT = 0.4;
		}
	}

	updatePlayer(dt, inp);
	for (const e of enemies) updateEnemy(e, dt);

	// surge countdown
	if (surgeT > 0) {
		surgeT -= dt;
		if (surgeT <= 0) {
			surgeT = 0;
			for (const e of enemies) if (e.mode === "frightened") e.mode = "active";
			chain = 0;
			AudioSys.setIntense(false);
		}
	}

	collisions();

	if (state === "play" && dotsLeft <= 0) {
		state = "clear";
		clearT = 2.6;
		clearBonus = 250 * level;
		score += clearBonus;
		saveHi();
		AudioSys.sfx.clear();
		AudioSys.setIntense(false);
		checkExtra();
	}
}

function collisions() {
	for (const e of enemies) {
		if (e.mode !== "active" && e.mode !== "frightened" && e.mode !== "out")
			continue;
		const d = Math.hypot(e.x - player.x, e.y - player.y);
		if (d < TILE * 0.62) {
			if (e.mode === "frightened") devour(e);
			else {
				die();
				return;
			}
		}
	}
}

function devour(e) {
	chain++;
	const pts = MUNCH_PTS[Math.min(chain - 1, 3)];
	score += pts;
	popup(e.x, e.y - 6, "+" + pts, "#9ef0ff");
	e.mode = "eaten";
	e.stopped = false;
	e.dir = REV(e.dir);
	hitstop = 0.09;
	shake(5, 0.3);
	burst(e.x, e.y, e.color, 26, 160);
	AudioSys.sfx.munch(chain);
	checkExtra();
}

function die() {
	if (state !== "play") return;
	state = "dying";
	dieT = 1.7;
	lives--;
	surgeT = 0;
	AudioSys.setIntense(false);
	burst(player.x, player.y, "#41e8ff", 44, 190);
	burst(player.x, player.y, "#ffffff", 16, 120);
	shake(9, 0.5);
	glitchT = 0.55;
	AudioSys.sfx.death();
}

function checkExtra() {
	while (extraIdx < EXTRA_AT.length && score >= EXTRA_AT[extraIdx]) {
		extraIdx++;
		lives++;
		popup(player.x, player.y - 14, "EXTRA LIFE", "#7cff4f");
		AudioSys.sfx.extra();
	}
}

// --- update --------------------------------------------------------------------
function updateFx(dt) {
	for (let i = particles.length - 1; i >= 0; i--) {
		const p = particles[i];
		p.x += p.vx * dt;
		p.y += p.vy * dt;
		p.vx *= 0.93;
		p.vy *= 0.93;
		p.life -= dt;
		if (p.life <= 0) particles.splice(i, 1);
	}
	for (let i = popups.length - 1; i >= 0; i--) {
		const p = popups[i];
		p.y -= 26 * dt;
		p.t -= dt;
		if (p.t <= 0) popups.splice(i, 1);
	}
	if (toastMsg) {
		toastMsg.t -= dt;
		if (toastMsg.t <= 0) toastMsg = null;
	}
	shakeT = Math.max(0, shakeT - dt);
	glitchT = Math.max(0, glitchT - dt);
	for (const o of orbs) {
		o.x += o.vx * dt;
		o.y += o.vy * dt;
		if (o.x < -o.r) o.x = LW + o.r;
		if (o.x > LW + o.r) o.x = -o.r;
		if (o.y < -o.r) o.y = LH + o.r;
		if (o.y > LH + o.r) o.y = -o.r;
	}
}

function demoPos() {
	return {
		x: LW / 2 + Math.sin(time * 0.6) * 190,
		y: LH - 96 + Math.sin(time * 1.7) * 10,
	};
}

function updateTitle(dt, inp) {
	const items = 3;
	if (inp.vEdge) {
		menuSel = (menuSel + inp.vEdge + items) % items;
		AudioSys.sfx.uiMove();
	}
	if (inp.A || inp.St) {
		if (menuSel === 0) {
			AudioSys.sfx.uiOk();
			startGame();
		} else if (menuSel === 1) {
			AudioSys.sfx.uiOk();
			state = "howto";
		} else {
			AudioSys.toggleMute();
			AudioSys.sfx.uiOk();
		}
	}
	trailT -= dt;
	if (trailT <= 0) {
		trailT = 0.05;
		const d = demoPos();
		particles.push({
			x: d.x + (Math.random() - 0.5) * 6,
			y: d.y + (Math.random() - 0.5) * 6,
			vx: (Math.random() - 0.5) * 20,
			vy: (Math.random() - 0.5) * 20,
			life: 0.5,
			max: 0.5,
			size: 3,
			color: "#41e8ff",
		});
	}
}

function update(dt, inp) {
	if (inp.Se) {
		const m = AudioSys.toggleMute();
		toast(m ? "SOUND OFF" : "SOUND ON");
	}
	updateFx(dt);
	switch (state) {
		case "title":
			updateTitle(dt, inp);
			break;
		case "howto":
			if (inp.A || inp.Bk || inp.St) {
				state = "title";
				AudioSys.sfx.uiBack();
			}
			break;
		case "intro":
			introT -= dt;
			if (introT <= 0) {
				state = "ready";
				readyT = 1.2;
			}
			break;
		case "ready":
			readyT -= dt;
			if (readyT <= 0) state = "play";
			break;
		case "play":
			if (inp.St) pauseGame();
			else updatePlay(dt, inp);
			break;
		case "pause":
			if (inp.St || inp.A) resumeGame();
			else if (inp.Bk) {
				state = "title";
				AudioSys.setDuck(false);
				AudioSys.setIntense(false);
				AudioSys.sfx.uiBack();
			}
			break;
		case "dying":
			dieT -= dt;
			if (dieT <= 0) {
				if (lives <= 0) {
					state = "gameover";
					newRecord = score > hiAtStart && score > 0;
					saveHi();
					AudioSys.sfx.gameover();
				} else {
					resetPositions();
					state = "ready";
					readyT = 1.3;
				}
			}
			break;
		case "clear":
			clearT -= dt;
			if (clearT <= 0) {
				level++;
				buildLevel();
				state = "intro";
				introT = 2.2;
			}
			break;
		case "gameover":
			if (inp.A) {
				state = "title";
				AudioSys.sfx.uiBack();
			} else if (inp.St) startGame();
			break;
	}
}

// --- rendering --------------------------------------------------------------------
function setLS(v) {
	try {
		ctx.letterSpacing = v;
	} catch {
		/* unsupported */
	}
}

function text(
	str,
	x,
	y,
	font,
	color,
	align = "center",
	glow = 0,
	glowColor = null,
) {
	ctx.font = font;
	ctx.textAlign = align;
	ctx.textBaseline = "alphabetic";
	if (glow) {
		ctx.shadowColor = glowColor || color;
		ctx.shadowBlur = glow;
	}
	ctx.fillStyle = color;
	ctx.fillText(str, x, y);
	ctx.shadowBlur = 0;
}

const F_LABEL = "600 11px 'Segoe UI', system-ui, sans-serif";
const F_SMALL = "600 12px 'Segoe UI', system-ui, sans-serif";
const F_NUM = "700 24px 'Consolas', 'Courier New', monospace";
const F_NUM_S = "700 15px 'Consolas', 'Courier New', monospace";
const F_BIG = "800 46px 'Arial Black', 'Segoe UI', sans-serif";
const F_MENU = "700 19px 'Consolas', 'Courier New', monospace";

function drawOrbs() {
	ctx.save();
	ctx.globalCompositeOperation = "lighter";
	for (const o of orbs) {
		const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
		g.addColorStop(0, `hsla(${o.hue} 80% 55% / 0.05)`);
		g.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(o.x, o.y, o.r, 0, 7);
		ctx.fill();
	}
	ctx.restore();
}

function drawDots() {
	const pulse = 0.72 + 0.28 * Math.sin(time * 4.2);
	ctx.globalAlpha = pulse;
	for (const d of dotMap.values()) {
		if (d.eaten) continue;
		ctx.drawImage(
			dotSprite,
			d.x * TILE + TILE / 2 - 12,
			d.y * TILE + TILE / 2 - 12,
		);
	}
	ctx.globalAlpha = 1;
}

function drawSurges() {
	for (const s of maze.surges) {
		if (s.eaten) continue;
		const x = (s.x + 0.5) * TILE,
			y = (s.y + 0.5) * TILE;
		const pu = 1 + 0.2 * Math.sin(time * 5 + s.x);
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(time * 1.3);
		ctx.shadowColor = "#ffd54a";
		ctx.shadowBlur = 18;
		ctx.fillStyle = "#ffd54a";
		ctx.beginPath();
		const R = TILE * 0.36 * pu;
		for (let i = 0; i < 16; i++) {
			const r = i % 2 === 0 ? R : R * 0.45;
			const a = (i / 16) * Math.PI * 2;
			const px = Math.cos(a) * r,
				py = Math.sin(a) * r;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.fillStyle = "#fff8e0";
		ctx.beginPath();
		ctx.arc(0, 0, R * 0.22, 0, 7);
		ctx.fill();
		ctx.restore();
	}
}

function drawGate() {
	const gx = maze.gap.x * TILE,
		gy = maze.gap.y * TILE;
	ctx.strokeStyle = "rgba(120,230,255,0.5)";
	ctx.lineWidth = 2;
	ctx.setLineDash([4, 4]);
	ctx.beginPath();
	ctx.moveTo(gx + 3, gy + 3);
	ctx.lineTo(gx + TILE - 3, gy + 3);
	ctx.stroke();
	ctx.setLineDash([]);
}

function glimBody(x, y, r, dir) {
	const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
	g.addColorStop(0, "rgba(90,230,255,0.5)");
	g.addColorStop(1, "rgba(90,230,255,0)");
	ctx.fillStyle = g;
	ctx.beginPath();
	ctx.arc(x, y, r * 2.4, 0, 7);
	ctx.fill();

	if (surgeT > 0 && state !== "title") {
		ctx.strokeStyle = `hsla(${(time * 500) % 360},100%,65%,0.9)`;
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		ctx.arc(x, y, r * 1.55 + Math.sin(time * 10) * 1.5, 0, 7);
		ctx.stroke();
	}

	ctx.fillStyle = "#41e8ff";
	ctx.shadowColor = "#41e8ff";
	ctx.shadowBlur = 16;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, 7);
	ctx.fill();
	ctx.shadowBlur = 0;
	ctx.fillStyle = "#eaffff";
	ctx.beginPath();
	ctx.arc(x, y, r * 0.62, 0, 7);
	ctx.fill();

	const d = dir === undefined ? player.dir : dir;
	const ax = DX[d],
		ay = DY[d];
	const px = -ay,
		py = ax;
	const ex = ax * r * 0.34,
		ey = ay * r * 0.34;
	ctx.fillStyle = "#0a2030";
	ctx.beginPath();
	ctx.arc(x + ex + px * r * 0.3, y + ey + py * r * 0.3, r * 0.16, 0, 7);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(x + ex - px * r * 0.3, y + ey - py * r * 0.3, r * 0.16, 0, 7);
	ctx.fill();
}

function drawPlayer() {
	const p = player;
	if (state === "dying") {
		const k = Math.max(0, dieT / 1.7);
		ctx.save();
		ctx.translate(p.x, p.y);
		ctx.rotate((1 - k) * 7);
		ctx.scale(Math.max(0.05, k), Math.max(0.05, k));
		ctx.globalAlpha = 0.35 + 0.65 * k;
		glimBody(0, 0, TILE * 0.4, 1);
		ctx.restore();
		ctx.globalAlpha = 1;
		return;
	}
	glimBody(p.x, p.y, TILE * 0.4);
}

function eyesOnly(x, y, dir, r) {
	const ax = DX[dir],
		ay = DY[dir];
	const px = -ay,
		py = ax;
	let lx = player.x - x,
		ly = player.y - y;
	const ll = Math.hypot(lx, ly) || 1;
	lx /= ll;
	ly /= ll;
	for (const s of [1, -1]) {
		const cx = x + ax * r * 0.28 + px * r * 0.38 * s;
		const cy = y + ay * r * 0.28 + py * r * 0.38 * s;
		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.ellipse(cx, cy, r * 0.27, r * 0.34, 0, 0, 7);
		ctx.fill();
		ctx.fillStyle = "#1c2647";
		ctx.beginPath();
		ctx.arc(cx + lx * r * 0.12, cy + ly * r * 0.12, r * 0.14, 0, 7);
		ctx.fill();
	}
}

function drawEnemy(e) {
	const penBob = e.mode === "pen" ? Math.sin(time * 4 + e.i * 1.9) * 2.5 : 0;
	const x = e.x,
		y = e.y + penBob;
	const r = TILE * 0.44;
	if (e.mode === "eaten") {
		eyesOnly(x, y, e.dir, r);
		return;
	}

	let body = e.color;
	const scared = e.mode === "frightened";
	if (scared) {
		const flash = surgeT < 2 && ((time * 6) | 0) % 2 === 0;
		body = flash ? "#f2f5ff" : "#3550ff";
	}

	ctx.shadowColor = body;
	ctx.shadowBlur = 15;
	ctx.fillStyle = body;
	ctx.beginPath();
	if (e.shape === "diamond") {
		ctx.moveTo(x, y - r);
		ctx.lineTo(x + r, y);
		ctx.lineTo(x, y + r);
		ctx.lineTo(x - r, y);
	} else if (e.shape === "hex") {
		for (let i = 0; i < 6; i++) {
			const a = time * 0.9 + (i * Math.PI) / 3;
			const px = x + Math.cos(a) * r,
				py = y + Math.sin(a) * r;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
	} else if (e.shape === "tri") {
		const ax = DX[e.dir],
			ay = DY[e.dir];
		ctx.moveTo(x + ax * r, y + ay * r);
		ctx.lineTo(
			x - ax * r * 0.7 + ay * r * 0.9,
			y - ay * r * 0.7 + ax * r * 0.9,
		);
		ctx.lineTo(
			x - ax * r * 0.7 - ay * r * 0.9,
			y - ay * r * 0.7 - ax * r * 0.9,
		);
	} else {
		for (let i = 0; i <= 14; i++) {
			const a = (i / 14) * Math.PI * 2;
			const rr = r + Math.sin(a * 3 + time * 7) * 1.8;
			const px = x + Math.cos(a) * rr,
				py = y + Math.sin(a) * rr;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
	}
	ctx.closePath();
	ctx.fill();
	ctx.shadowBlur = 0;

	if (scared) {
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(x - r * 0.44, y - r * 0.28, r * 0.26, r * 0.26);
		ctx.fillRect(x + r * 0.18, y - r * 0.28, r * 0.26, r * 0.26);
		ctx.strokeStyle = "#ffffff";
		ctx.lineWidth = 1.6;
		ctx.beginPath();
		const mw = r * 0.62,
			my = y + r * 0.38;
		ctx.moveTo(x - mw, my);
		for (let i = 0; i < 4; i++)
			ctx.lineTo(x - mw + (i + 0.5) * (mw / 2), my + (i % 2 ? -3 : 3));
		ctx.lineTo(x + mw, my);
		ctx.stroke();
	} else {
		eyesOnly(x, y, e.dir, r);
	}
}

function drawParticles() {
	ctx.save();
	ctx.globalCompositeOperation = "lighter";
	for (const p of particles) {
		ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.9;
		ctx.fillStyle = p.color;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.size * (p.life / p.max + 0.3), 0, 7);
		ctx.fill();
	}
	ctx.restore();
	ctx.globalAlpha = 1;
}

function drawPopups() {
	for (const p of popups) {
		ctx.globalAlpha = Math.min(1, p.t * 2.2);
		text(p.text, p.x, p.y, F_NUM_S, p.color, "center", 10);
	}
	ctx.globalAlpha = 1;
}

function drawFog() {
	const px = player.x,
		py = player.y;
	const g = ctx.createRadialGradient(px, py, TILE * 1.7, px, py, TILE * 4.8);
	g.addColorStop(0, "rgba(2,3,10,0)");
	g.addColorStop(1, "rgba(2,3,10,0.97)");
	ctx.fillStyle = g;
	ctx.fillRect(-TILE, -TILE, LW + TILE * 2, ROWS * TILE + TILE * 2);
}

function drawHUD() {
	ctx.fillStyle = "rgba(5,7,16,0.94)";
	ctx.fillRect(0, 0, LW, HUD_H - 6);
	ctx.strokeStyle = palette.wallEdge;
	ctx.globalAlpha = 0.5;
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(0, HUD_H - 6);
	ctx.lineTo(LW, HUD_H - 6);
	ctx.stroke();
	ctx.globalAlpha = 1;

	setLS("2px");
	text("SCORE", 16, 20, F_LABEL, "#8ea0c0", "left");
	text("HI-SCORE", LW / 2, 20, F_LABEL, "#8ea0c0", "center");
	text("SECTOR " + level, LW - 16, 20, F_LABEL, "#8ea0c0", "right");
	setLS("0px");

	text(String(score).padStart(6, "0"), 16, 44, F_NUM, "#ffffff", "left");
	text(
		String(hiScore).padStart(6, "0"),
		LW / 2,
		44,
		F_NUM,
		score >= hiScore && score > 0 ? "#ffd54a" : "#c8d4ee",
		"center",
	);
	text(
		levelName + (fog ? "  ·  BLACKOUT" : ""),
		LW - 16,
		42,
		F_SMALL,
		fog ? "#ff5d7a" : palette.hud,
		"right",
	);

	// lives
	const nl = Math.min(lives, 6);
	for (let i = 0; i < nl; i++) {
		const x = 24 + i * 22,
			y = 61;
		ctx.fillStyle = "#41e8ff";
		ctx.beginPath();
		ctx.arc(x, y, 6.5, 0, 7);
		ctx.fill();
		ctx.fillStyle = "#eaffff";
		ctx.beginPath();
		ctx.arc(x, y, 3.4, 0, 7);
		ctx.fill();
	}
	if (lives > 6)
		text("+" + (lives - 6), 24 + 6 * 22 + 8, 66, F_SMALL, "#41e8ff", "left");

	// surge bar + chain
	if (surgeT > 0) {
		const bw = 170,
			bx = LW / 2 - bw / 2,
			by = 56;
		ctx.fillStyle = "rgba(255,255,255,0.12)";
		ctx.fillRect(bx, by, bw, 8);
		const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
		grad.addColorStop(0, "#41e8ff");
		grad.addColorStop(1, "#ff2d78");
		ctx.fillStyle = grad;
		ctx.fillRect(bx, by, bw * clamp(surgeT / surgeDur, 0, 1), 8);
		text("SURGE", bx - 8, by + 8, F_LABEL, "#ffd54a", "right");
		if (chain > 0) {
			text(
				"CHAIN ×" + MUNCH_PTS[Math.min(chain - 1, 3)],
				bx + bw + 8,
				by + 8,
				F_LABEL,
				"#9ef0ff",
				"left",
			);
		}
	} else if (dotsLeft > 0) {
		text(dotsLeft + " MOTES LEFT", LW - 16, 62, F_LABEL, "#5d6b8a", "right");
	}
}

function dim(a) {
	ctx.fillStyle = `rgba(3,4,10,${a})`;
	ctx.fillRect(0, 0, LW, LH);
}

function drawOverlays() {
	const cx = LW / 2;
	if (state === "intro") {
		const a = clamp(Math.min(introT / 0.4, (2.2 - introT) / 0.3), 0, 1);
		ctx.globalAlpha = a;
		dim(0.55);
		text(
			"SECTOR " + level,
			cx,
			LH * 0.42,
			F_BIG,
			"#ffffff",
			"center",
			26,
			palette.wallEdge,
		);
		setLS("6px");
		text(levelName, cx, LH * 0.42 + 40, F_MENU, palette.hud, "center", 12);
		setLS("0px");
		if (fog)
			text(
				"BLACKOUT PROTOCOL — LOW VISIBILITY",
				cx,
				LH * 0.42 + 76,
				F_SMALL,
				"#ff5d7a",
				"center",
				10,
			);
		ctx.globalAlpha = 1;
	} else if (state === "ready") {
		const pu = 0.75 + 0.25 * Math.sin(time * 8);
		ctx.globalAlpha = pu;
		text(
			"READY",
			cx,
			HUD_H + (ROWS * TILE) / 2,
			F_BIG,
			"#ffd54a",
			"center",
			24,
		);
		ctx.globalAlpha = 1;
	} else if (state === "pause") {
		dim(0.62);
		text("PAUSED", cx, LH * 0.42, F_BIG, "#ffffff", "center", 22, "#41e8ff");
		text(
			"START / A — resume      B — quit to title",
			cx,
			LH * 0.42 + 44,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
	} else if (state === "clear") {
		dim(0.5);
		text("SECTOR CLEAR", cx, LH * 0.4, F_BIG, "#7cff4f", "center", 26);
		text(
			"+" + clearBonus + " BONUS",
			cx,
			LH * 0.4 + 40,
			F_NUM_S,
			"#ffd54a",
			"center",
			10,
		);
		text(
			"next sector inbound…",
			cx,
			LH * 0.4 + 72,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
	} else if (state === "gameover") {
		dim(0.72);
		text("SIGNAL LOST", cx, LH * 0.34, F_BIG, "#ff2d78", "center", 30);
		text(
			"SCORE  " + String(score).padStart(6, "0"),
			cx,
			LH * 0.34 + 52,
			F_NUM,
			"#ffffff",
			"center",
		);
		text(
			"SECTOR " + level + "  ·  HI " + String(hiScore).padStart(6, "0"),
			cx,
			LH * 0.34 + 82,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
		if (newRecord) {
			const pu = 0.7 + 0.3 * Math.sin(time * 6);
			ctx.globalAlpha = pu;
			text(
				"★ NEW RECORD ★",
				cx,
				LH * 0.34 + 116,
				F_MENU,
				"#ffd54a",
				"center",
				16,
			);
			ctx.globalAlpha = 1;
		}
		text(
			"A — title      START — run it back",
			cx,
			LH * 0.78,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
	}
}

function drawToast() {
	if (!toastMsg) return;
	const a = Math.min(1, toastMsg.t / 0.4);
	ctx.globalAlpha = a;
	ctx.font = F_SMALL;
	const w = ctx.measureText(toastMsg.text).width + 40;
	ctx.fillStyle = "rgba(10,14,30,0.9)";
	const bx = LW / 2 - w / 2,
		by = HUD_H + 10;
	ctx.beginPath();
	ctx.roundRect(bx, by, w, 26, 13);
	ctx.fill();
	ctx.strokeStyle = "rgba(120,220,255,0.4)";
	ctx.lineWidth = 1;
	ctx.stroke();
	text(toastMsg.text, LW / 2, by + 18, F_SMALL, "#bfe9ff", "center");
	ctx.globalAlpha = 1;
}

function drawGlitch() {
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	for (let i = 0; i < 3; i++) {
		const sy = Math.random() * canvas.height;
		const h = (4 + Math.random() * 14) * DPR;
		const dx = (Math.random() - 0.5) * 30 * DPR;
		ctx.drawImage(canvas, 0, sy, canvas.width, h, dx, sy, canvas.width, h);
	}
	ctx.restore();
}

function renderTitle() {
	const cx = LW / 2;
	// floating motes
	ctx.globalAlpha = 0.5;
	for (const m of motes) {
		const y = (((m.y - time * m.v) % LH) + LH) % LH;
		const x = m.x + Math.sin(time + m.p) * 12;
		ctx.drawImage(dotSprite || makeDotSprite("#8fd8ff"), x, y, 10, 10);
	}
	ctx.globalAlpha = 1;

	// logo, per-letter wave
	const word = "GLIMMERLOOP";
	ctx.font = F_BIG;
	setLS("4px");
	const widths = [...word].map((ch) => ctx.measureText(ch).width);
	const total = widths.reduce((a, b) => a + b, 0);
	let x = cx - total / 2;
	const grad = ctx.createLinearGradient(cx - total / 2, 0, cx + total / 2, 0);
	grad.addColorStop(0, "#41e8ff");
	grad.addColorStop(0.5, "#9d7bff");
	grad.addColorStop(1, "#ff2d78");
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	ctx.shadowColor = "rgba(90,220,255,0.85)";
	ctx.shadowBlur = 26;
	ctx.fillStyle = grad;
	[...word].forEach((ch, i) => {
		const y = 148 + Math.sin(time * 2 + i * 0.55) * 5;
		ctx.fillText(ch, x, y);
		x += widths[i];
	});
	ctx.shadowBlur = 0;
	setLS("0px");

	setLS("7px");
	text("A  NEON  MAZE  CHASE", cx, 186, F_SMALL, "#8ea0c0", "center");
	setLS("0px");

	text(
		"HI-SCORE  " + String(hiScore).padStart(6, "0"),
		cx,
		232,
		F_NUM_S,
		"#ffd54a",
		"center",
		8,
	);

	const items = [
		"START RUN",
		"HOW TO PLAY",
		"SOUND: " + (AudioSys.isMuted() ? "OFF" : "ON"),
	];
	items.forEach((label, i) => {
		const y = 316 + i * 46;
		const sel = i === menuSel;
		if (sel) {
			text("◆", cx - 110, y, F_MENU, "#41e8ff", "center", 12);
			text(label, cx, y, F_MENU, "#ffffff", "center", 14, "#41e8ff");
		} else {
			text(label, cx, y, F_MENU, "#5d6b8a", "center");
		}
	});

	// demo glimmer cruising the bottom
	const d = demoPos();
	glimBody(d.x, d.y, TILE * 0.4, Math.cos(time * 0.6) > 0 ? 0 : 1);
	drawParticles();

	const gp = getGamepad();
	text(
		(gp ? "CONTROLLER READY   " : "") +
			"ARROWS/WASD/STICK move · A/ENTER confirm · START pause · M sound",
		cx,
		LH - 20,
		F_LABEL,
		"#5d6b8a",
		"center",
	);
}

function renderHowto() {
	const cx = LW / 2;
	dim(0.35);
	text(
		"HOW TO PLAY",
		cx,
		74,
		"800 30px 'Arial Black', 'Segoe UI', sans-serif",
		"#ffffff",
		"center",
		18,
		"#41e8ff",
	);

	const lines = [
		"Eat every mote in the sector to open the gate to the next.",
		"Four hunters patrol the grid — each of them hunts differently.",
		"Grab a SURGE star and the hunt reverses: devour the panicking",
		"hunters and chain them for 200 → 400 → 800 → 1600 points.",
		"Every 4th sector runs BLACKOUT protocol: low visibility.",
	];
	lines.forEach((l, i) => {
		text(l, cx, 118 + i * 24, F_SMALL, "#c8d4ee", "center");
	});

	// hunter roster
	const ry = 268;
	text("THE HUNTERS", cx, ry, F_LABEL, "#8ea0c0", "center");
	HUNTER_DEFS.forEach((h, i) => {
		const y = ry + 30 + i * 30;
		ctx.fillStyle = h.color;
		ctx.shadowColor = h.color;
		ctx.shadowBlur = 10;
		ctx.beginPath();
		ctx.moveTo(cx - 150, y - 7);
		ctx.lineTo(cx - 143, y);
		ctx.lineTo(cx - 150, y + 7);
		ctx.lineTo(cx - 157, y);
		ctx.closePath();
		ctx.fill();
		ctx.shadowBlur = 0;
		text(h.name, cx - 128, y + 5, F_NUM_S, h.color, "left");
		text(h.blurb, cx - 60, y + 5, F_SMALL, "#8ea0c0", "left");
	});

	// controls
	const cy2 = 420;
	text("CONTROLS", cx, cy2, F_LABEL, "#8ea0c0", "center");
	const kb = [
		"ARROWS / WASD — move",
		"ENTER / SPACE — confirm",
		"ESC / P — pause",
		"BACKSPACE — back",
		"M — sound on/off",
	];
	const gp = [
		"D-PAD / LEFT STICK — move",
		"A — confirm",
		"START — pause",
		"B — back",
		"SELECT — sound on/off",
	];
	kb.forEach((l, i) => {
		text(l, cx - 130, cy2 + 28 + i * 24, F_SMALL, "#c8d4ee", "left");
	});
	gp.forEach((l, i) => {
		text(l, cx + 30, cy2 + 28 + i * 24, F_SMALL, "#c8d4ee", "left");
	});
	text("KEYBOARD", cx - 130, cy2 + 28 + 5 * 24, F_LABEL, "#5d6b8a", "left");
	text(
		"GAMEPAD (8BitDo & friends)",
		cx + 30,
		cy2 + 28 + 5 * 24,
		F_LABEL,
		"#5d6b8a",
		"left",
	);

	const pu = 0.6 + 0.4 * Math.sin(time * 4);
	ctx.globalAlpha = pu;
	text("A / B / START — back", cx, LH - 26, F_SMALL, "#8ea0c0", "center");
	ctx.globalAlpha = 1;
}

function render() {
	ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
	const bg = ctx.createLinearGradient(0, 0, 0, LH);
	bg.addColorStop(0, "#070a16");
	bg.addColorStop(1, "#04050c");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, LW, LH);
	drawOrbs();

	if (state === "title" || state === "howto") {
		if (state === "title") renderTitle();
		else renderHowto();
		drawToast();
		return;
	}

	ctx.save();
	let sx = 0,
		sy = 0;
	if (shakeT > 0) {
		sx = (Math.random() - 0.5) * shakeMag * shakeT * 3;
		sy = (Math.random() - 0.5) * shakeMag * shakeT * 3;
	}
	ctx.translate(sx, sy + HUD_H);
	ctx.drawImage(wallLayer, 0, 0);
	drawDots();
	drawSurges();
	drawGate();
	drawPlayer();
	for (const e of enemies) drawEnemy(e);
	drawParticles();
	if (
		fog &&
		(state === "play" ||
			state === "ready" ||
			state === "pause" ||
			state === "dying" ||
			state === "intro")
	) {
		drawFog();
	}
	drawPopups();
	ctx.restore();

	drawHUD();
	drawOverlays();
	drawToast();
	if (glitchT > 0) drawGlitch();
}

// --- main loop -------------------------------------------------------------------
function frame(ts) {
	requestAnimationFrame(frame);
	if (!lastTs) lastTs = ts;
	let dt = Math.min(0.05, (ts - lastTs) / 1000);
	lastTs = ts;
	time += dt;
	const inp = Input.poll();
	if (hitstop > 0) {
		hitstop -= dt;
		dt = 0;
	}
	update(dt, inp);
	render();
}

// --- boot ----------------------------------------------------------------------------
fit();
Input.init();
dotSprite = makeDotSprite("#8fd8ff"); // fallback sprite for the title screen
requestAnimationFrame(frame);
