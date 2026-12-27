"use strict";
/* =========================================================================
   GLIMMERLOOP — a neon maze chase (round 2)
   -------------------------------------------------------------------------
   You are GLIM, a loose spark loose in the grid. Eat every mote to open the
   next sector while four hunters try to unplug you. Grab a SURGE star and
   the hunt reverses — for a few glorious seconds, you are the monster.

   Round 2 architecture: ALL simulation lives in js/core.js (pure, DOM-free,
   seeded — the same file powers test/bot.js).  This file is the shell:
   input, rendering, particles, HUD, menus and the audio glue.  Positions
   arrive from the core in TILE UNITS; everything drawn multiplies by TILE.

   Everything is drawn and synthesised at runtime: no images, no audio
   files, no fonts, no network. Works from file:// or any static server.
   ========================================================================= */

const TILE = 32;
const COLS = CORE.W,
	ROWS = CORE.H; // 21 x 21
const HUD_H = 76;
const LW = COLS * TILE,
	LH = ROWS * TILE + HUD_H;

const DX = CORE.DX,
	DY = CORE.DY,
	REV = CORE.REV; // fixed reversal (round 1 had a 90° bug)
const HUNTER_DEFS = CORE.HUNTER_DEFS;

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

// Browsers do not count gamepad presses as a user activation, so a
// controller-only player may never unlock WebAudio.  We track real gestures
// (keys / pointer) and show a persistent unlock hint while audio is locked.
let gestureSeen = false;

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

	poll() {
		const [x, y] = this.vec();
		const gp = getGamepad();
		const B = (i) => !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
		const a = B(0),
			b = B(1),
			st = B(9),
			se = B(8);
		if (a || b || st || se) AudioSys.ensure(); // best effort; see gestureSeen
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
			gestureSeen = true;
			AudioSys.ensure();
		});
		window.addEventListener("keyup", (e) => this.down.delete(e.code));
		window.addEventListener("blur", () => {
			this.down.clear();
			pauseIfPlaying();
		});
		window.addEventListener("gamepadconnected", () => {
			toast("CONTROLLER LINKED");
			AudioSys.ensure();
		});
		window.addEventListener("pointerdown", () => {
			gestureSeen = true;
			AudioSys.ensure();
		});
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) pauseIfPlaying();
		});
	},
};

// --- shell state -------------------------------------------------------------
let screen = "title"; // title | howto | game
let core = null; // the simulation (js/core.js)
let paused = false;
let time = 0,
	lastTs = 0;
let hiScore = 0,
	hiAtStart = 0,
	newRecord = false;
try {
	hiScore = parseInt(localStorage.getItem("glimmerloop_hi") || "0", 10) || 0;
} catch {
	/* ignore */
}

let palette = null,
	wallLayer = null,
	dotSprite = null,
	levelName = "";
let menuSel = 0,
	hitstop = 0,
	trailT = 0;
let toastMsg = null;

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

// --- art: palette, dot sprite, wall layer ------------------------------------
function makePalette(hue) {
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

function gridIsWall(grid, x, y) {
	if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return true;
	return grid[y][x] === "#";
}

function renderWallLayer() {
	const grid = core.meta.grid;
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
			if (grid[y][x] === "#") g.fillRect(x * TILE, y * TILE, TILE, TILE);
		}
	}
	// faint circuit texture inside walls
	g.fillStyle = "rgba(255,255,255,0.045)";
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (grid[y][x] === "#") {
				g.fillRect(x * TILE + TILE / 2 - 1, y * TILE + TILE / 2 - 1, 2, 2);
			}
		}
	}
	// neon edges where wall meets corridor
	const segs = [];
	for (let y = 0; y < ROWS; y++) {
		for (let x = 0; x < COLS; x++) {
			if (grid[y][x] !== "#") continue;
			const px = x * TILE,
				py = y * TILE,
				inset = 5;
			if (!gridIsWall(grid, x + 1, y))
				segs.push([px + TILE - inset, py, px + TILE - inset, py + TILE]);
			if (!gridIsWall(grid, x - 1, y))
				segs.push([px + inset, py, px + inset, py + TILE]);
			if (!gridIsWall(grid, x, y + 1))
				segs.push([px, py + TILE - inset, px + TILE, py + TILE - inset]);
			if (!gridIsWall(grid, x, y - 1))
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

	// tunnel mouths: chevrons marking the wrap-around rows
	g.strokeStyle = palette.wallEdge;
	g.lineWidth = 2;
	for (const ry of core.meta.tunnelRows) {
		const cy = ry * TILE + TILE / 2;
		g.globalAlpha = 0.6;
		for (let i = 0; i < 2; i++) {
			const lx = 7 + i * 7;
			g.beginPath();
			g.moveTo(lx + 4, cy - 5);
			g.lineTo(lx, cy);
			g.lineTo(lx + 4, cy + 5);
			g.stroke();
			const rx = c.width - 7 - i * 7;
			g.beginPath();
			g.moveTo(rx - 4, cy - 5);
			g.lineTo(rx, cy);
			g.lineTo(rx - 4, cy + 5);
			g.stroke();
		}
		g.globalAlpha = 1;
	}
	return c;
}

// --- game flow ----------------------------------------------------------------
function buildLevelFx() {
	palette = makePalette(core.meta.hue);
	levelName = core.meta.name;
	wallLayer = renderWallLayer();
	dotSprite = makeDotSprite(palette.dot);
	particles.length = 0;
	popups.length = 0;
}

function startGame() {
	core = new CORE.Core(MAZES);
	const evs = core.newGame();
	handleEvents(evs);
	screen = "game";
	paused = false;
	hiAtStart = hiScore;
	newRecord = false;
}

function quitToTitle() {
	screen = "title";
	paused = false;
	menuSel = 0;
	core = null;
	AudioSys.setDuck(false);
	AudioSys.setIntense(false);
}

function pauseIfPlaying() {
	if (screen === "game" && core && core.status === "play" && !paused) {
		paused = true;
		AudioSys.setDuck(true);
	}
}
function pauseGame() {
	if (screen !== "game" || !core || core.status !== "play" || paused) return;
	paused = true;
	AudioSys.setDuck(true);
}
function resumeGame() {
	if (!paused) return;
	paused = false;
	AudioSys.setDuck(false);
}

function saveHi() {
	if (core && core.score > hiScore) {
		hiScore = core.score;
		try {
			localStorage.setItem("glimmerloop_hi", String(hiScore));
		} catch {
			/* ignore */
		}
	}
}

function endRunFlags() {
	newRecord = core.score > hiAtStart && core.score > 0;
	saveHi();
}

// --- core events -> sound & fx --------------------------------------------------
function handleEvents(evs) {
	for (const ev of evs) {
		switch (ev.t) {
			case "level":
				buildLevelFx();
				break;
			case "munch": {
				AudioSys.sfx.eat();
				burst(ev.x * TILE, ev.y * TILE, palette.dot, 4, 60);
				break;
			}
			case "surge": {
				AudioSys.sfx.surge();
				AudioSys.setIntense(true);
				popup(ev.x * TILE, ev.y * TILE - 10, "SURGE!", "#ffd54a");
				burst(ev.x * TILE, ev.y * TILE, "#ffd54a", 30, 170);
				shake(4, 0.25);
				break;
			}
			case "surgeEnd":
				AudioSys.setIntense(false);
				break;
			case "devour": {
				const hd = HUNTER_DEFS.find((h) => h.type === ev.which);
				AudioSys.sfx.munch(ev.chain);
				popup(ev.x * TILE, ev.y * TILE - 6, "+" + ev.pts, "#9ef0ff");
				hitstop = 0.09;
				shake(5, 0.3);
				burst(ev.x * TILE, ev.y * TILE, hd ? hd.color : "#ffffff", 26, 160);
				break;
			}
			case "death": {
				AudioSys.setIntense(false);
				burst(ev.x * TILE, ev.y * TILE, "#41e8ff", 44, 190);
				burst(ev.x * TILE, ev.y * TILE, "#ffffff", 16, 120);
				shake(9, 0.5);
				glitchT = 0.55;
				AudioSys.sfx.death();
				break;
			}
			case "extra":
				popup(ev.x * TILE, ev.y * TILE - 14, "EXTRA LIFE", "#7cff4f");
				AudioSys.sfx.extra();
				break;
			case "release":
				AudioSys.sfx.release();
				break;
			case "clear":
				AudioSys.setIntense(false);
				AudioSys.sfx.clear();
				saveHi();
				break;
			case "gameover":
				AudioSys.setIntense(false);
				endRunFlags();
				AudioSys.sfx.gameover();
				break;
			case "victory":
				AudioSys.setIntense(false);
				endRunFlags();
				AudioSys.sfx.victory();
				break;
		}
	}
}

// --- update ---------------------------------------------------------------------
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

	// GLIM's trail while cruising the grid
	trailT -= dt;
	if (
		trailT <= 0 &&
		screen === "game" &&
		core &&
		core.status === "play" &&
		!paused &&
		core.player.active
	) {
		trailT = 0.03;
		const p = core.player;
		const d = p.dir >= 0 ? p.dir : 3;
		particles.push({
			x: p.x * TILE - DX[d] * 9 + (Math.random() - 0.5) * 5,
			y: p.y * TILE - DY[d] * 9 + (Math.random() - 0.5) * 5,
			vx: -DX[d] * 22,
			vy: -DY[d] * 22,
			life: 0.3,
			max: 0.3,
			size: 3,
			color:
				core.surgeT > 0
					? `hsl(${(time * 420) % 360} 100% 70%)`
					: "#41e8ff",
		});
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
			screen = "howto";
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

function updateEndScreen(inp) {
	// gameover / victory: A or B -> title, START -> run it back
	if (inp.A || inp.Bk) {
		AudioSys.sfx.uiBack();
		quitToTitle();
	} else if (inp.St) {
		AudioSys.sfx.uiOk();
		startGame();
	}
}

function update(dt, inp) {
	if (inp.Se) {
		const m = AudioSys.toggleMute();
		toast(m ? "SOUND OFF" : "SOUND ON");
	}
	updateFx(dt);

	if (screen === "title") {
		updateTitle(dt, inp);
		return;
	}
	if (screen === "howto") {
		if (inp.A || inp.Bk || inp.St) {
			screen = "title";
			menuSel = 0;
			AudioSys.sfx.uiBack();
		}
		return;
	}

	// --- game screen ---
	if (!core) {
		quitToTitle();
		return;
	}
	if (core.status === "gameover" || core.status === "victory") {
		updateEndScreen(inp);
		return;
	}
	if (paused) {
		if (inp.St || inp.A) resumeGame();
		else if (inp.Bk) {
			AudioSys.setDuck(false);
			AudioSys.sfx.uiBack();
			quitToTitle();
		}
		return;
	}
	if (inp.St && core.status === "play") {
		pauseGame();
		return;
	}

	let simDt = dt;
	if (hitstop > 0) {
		hitstop -= dt;
		simDt = 0; // freeze the world for a beat, keep input buffering alive
	}
	const evs = core.update(simDt, { dir: inp.dir });
	handleEvents(evs);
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
	for (const k of core.dots) {
		const ci = k.indexOf(",");
		const x = +k.slice(0, ci),
			y = +k.slice(ci + 1);
		ctx.drawImage(
			dotSprite,
			x * TILE + TILE / 2 - 12,
			y * TILE + TILE / 2 - 12,
		);
	}
	ctx.globalAlpha = 1;
}

function drawSurges() {
	for (const s of core.surges) {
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
	const gx = core.door.x * TILE,
		gy = core.door.y * TILE;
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

	if (core && core.surgeT > 0 && screen === "game") {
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

	const d = dir === undefined ? core.player.dir : dir;
	const ax = DX[d >= 0 ? d : 3],
		ay = DY[d >= 0 ? d : 3];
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
	const p = core.player;
	const x = p.x * TILE,
		y = p.y * TILE;
	if (core.status === "dying") {
		const k = Math.max(0, core.dieT / 1.7);
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate((1 - k) * 7);
		ctx.scale(Math.max(0.05, k), Math.max(0.05, k));
		ctx.globalAlpha = 0.35 + 0.65 * k;
		glimBody(0, 0, TILE * 0.4, 1);
		ctx.restore();
		ctx.globalAlpha = 1;
		return;
	}
	glimBody(x, y, TILE * 0.4);
}

function eyesOnly(x, y, dir, r) {
	const d = dir >= 0 ? dir : 3;
	const ax = DX[d],
		ay = DY[d];
	const px = -ay,
		py = ax;
	let lx = core.player.x * TILE - x,
		ly = core.player.y * TILE - y;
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
	const x = e.x * TILE,
		y = e.y * TILE + penBob;
	const r = TILE * 0.44;
	if (e.mode === "eaten") {
		eyesOnly(x, y, e.dir, r);
		return;
	}

	let body = e.color;
	const scared = e.mode === "frightened";
	if (scared) {
		const flash = core.surgeT < 2 && ((time * 6) | 0) % 2 === 0;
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
		const d = e.dir >= 0 ? e.dir : 3;
		const ax = DX[d],
			ay = DY[d];
		ctx.moveTo(x + ax * r, y + ay * r);
		ctx.lineTo(x - ax * r * 0.7 + ay * r * 0.9, y - ay * r * 0.7 + ax * r * 0.9);
		ctx.lineTo(x - ax * r * 0.7 - ay * r * 0.9, y - ay * r * 0.7 - ax * r * 0.9);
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
	text(
		"SECTOR " + Math.min(core.level + 1, MAZES.length),
		LW - 16,
		20,
		F_LABEL,
		"#8ea0c0",
		"right",
	);
	setLS("0px");

	text(String(core.score).padStart(6, "0"), 16, 44, F_NUM, "#ffffff", "left");
	text(
		String(hiScore).padStart(6, "0"),
		LW / 2,
		44,
		F_NUM,
		core.score >= hiScore && core.score > 0 ? "#ffd54a" : "#c8d4ee",
		"center",
	);
	text(levelName, LW - 16, 42, F_SMALL, palette.hud, "right");

	// lives
	const nl = Math.min(core.lives, 6);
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
	if (core.lives > 6)
		text("+" + (core.lives - 6), 24 + 6 * 22 + 8, 66, F_SMALL, "#41e8ff", "left");

	// surge bar + chain
	if (core.surgeT > 0) {
		const bw = 170,
			bx = LW / 2 - bw / 2,
			by = 56;
		ctx.fillStyle = "rgba(255,255,255,0.12)";
		ctx.fillRect(bx, by, bw, 8);
		const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
		grad.addColorStop(0, "#41e8ff");
		grad.addColorStop(1, "#ff2d78");
		ctx.fillStyle = grad;
		ctx.fillRect(bx, by, bw * clamp(core.surgeT / core.surgeMax, 0, 1), 8);
		text("SURGE", bx - 8, by + 8, F_LABEL, "#ffd54a", "right");
		if (core.combo > 0) {
			text(
				"CHAIN ×" + CORE.MUNCH_PTS[Math.min(core.combo - 1, 3)],
				bx + bw + 8,
				by + 8,
				F_LABEL,
				"#9ef0ff",
				"left",
			);
		}
	} else if (core.dotsLeft > 0) {
		text(core.dotsLeft + " MOTES LEFT", LW - 16, 62, F_LABEL, "#5d6b8a", "right");
	}
}

function dim(a) {
	ctx.fillStyle = `rgba(3,4,10,${a})`;
	ctx.fillRect(0, 0, LW, LH);
}

function drawOverlays() {
	const cx = LW / 2;
	if (core.status === "ready" && core.readyTotal >= 2) {
		// sector card (doubles as the READY beat)
		const a = clamp(
			Math.min(core.readyT / 0.4, (core.readyTotal - core.readyT) / 0.3),
			0,
			1,
		);
		ctx.globalAlpha = a;
		dim(0.55);
		text(
			"SECTOR " + (core.level + 1),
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
		ctx.globalAlpha = 1;
	} else if (core.status === "ready") {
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
	} else if (paused) {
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
	} else if (core.status === "clear") {
		dim(0.5);
		text("SECTOR CLEAR", cx, LH * 0.4, F_BIG, "#7cff4f", "center", 26);
		text(
			"+" + core.clearBonus + " BONUS",
			cx,
			LH * 0.4 + 40,
			F_NUM_S,
			"#ffd54a",
			"center",
			10,
		);
		text(
			core.level + 1 < MAZES.length ? "next sector inbound…" : "final gate opening…",
			cx,
			LH * 0.4 + 72,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
	} else if (core.status === "gameover") {
		dim(0.72);
		text("SIGNAL LOST", cx, LH * 0.34, F_BIG, "#ff2d78", "center", 30);
		text(
			"SCORE  " + String(core.score).padStart(6, "0"),
			cx,
			LH * 0.34 + 52,
			F_NUM,
			"#ffffff",
			"center",
		);
		text(
			"SECTOR " + Math.min(core.level + 1, MAZES.length) + "  ·  HI " + String(hiScore).padStart(6, "0"),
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
	} else if (core.status === "victory") {
		// --- the ending ---
		dim(0.78);
		const pu = 0.8 + 0.2 * Math.sin(time * 3);
		ctx.globalAlpha = pu;
		text("LOOP CLOSED", cx, LH * 0.24, F_BIG, "#7cff4f", "center", 30);
		ctx.globalAlpha = 1;
		const story = [
			"Five sectors purged. The loop unwinds, gate by gate,",
			"and GLIM slips out of the last tunnel as the grid",
			"goes dark behind — four shadows in the static,",
			"already forgetting how to lose you.",
		];
		story.forEach((l, i) => {
			text(l, cx, LH * 0.34 + i * 24, F_SMALL, "#c8d4ee", "center");
		});
		const mm = Math.floor(core.stats.time / 60),
			ss = Math.floor(core.stats.time % 60);
		text(
			"SCORE  " + String(core.score).padStart(6, "0"),
			cx,
			LH * 0.52,
			F_NUM,
			"#ffffff",
			"center",
		);
		text(
			"TIME " + mm + ":" + String(ss).padStart(2, "0") +
				"   ·   DEATHS " + core.stats.deaths +
				"   ·   HI " + String(hiScore).padStart(6, "0"),
			cx,
			LH * 0.52 + 30,
			F_SMALL,
			"#8ea0c0",
			"center",
		);
		if (newRecord) {
			ctx.globalAlpha = 0.7 + 0.3 * Math.sin(time * 6);
			text("★ NEW RECORD ★", cx, LH * 0.52 + 62, F_MENU, "#ffd54a", "center", 16);
			ctx.globalAlpha = 1;
		}
		text(
			"the loop is never really closed — RUN IT BACK?",
			cx,
			LH * 0.74,
			F_SMALL,
			"#5d6b8a",
			"center",
		);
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

// Gamepads cannot unlock WebAudio in Chrome/Firefox (no user activation),
// so a controller-only player needs to know why it is quiet.
function drawAudioHint() {
	if (AudioSys.isReady()) return;
	const pu = 0.55 + 0.45 * Math.sin(time * 4);
	ctx.globalAlpha = pu;
	const gp = getGamepad();
	text(
		"SOUND LOCKED — press " + (gp ? "ENTER or click " : "") + "once to unlock",
		LW / 2,
		LH - 40,
		F_LABEL,
		"#ffd54a",
		"center",
		8,
	);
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
	glimBodyTitle(d.x, d.y, TILE * 0.4, Math.cos(time * 0.6) > 0 ? 0 : 1);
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

// title-screen variant of glimBody (no core / surge ring)
function glimBodyTitle(x, y, r, dir) {
	const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
	g.addColorStop(0, "rgba(90,230,255,0.5)");
	g.addColorStop(1, "rgba(90,230,255,0)");
	ctx.fillStyle = g;
	ctx.beginPath();
	ctx.arc(x, y, r * 2.4, 0, 7);
	ctx.fill();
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
	const ax = DX[dir],
		ay = DY[dir];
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
		"Side tunnels wrap the maze and slow hunters down. Use them.",
		"Cornering is forgiving: turn just before or after a junction.",
	];
	lines.forEach((l, i) => {
		text(l, cx, 112 + i * 22, F_SMALL, "#c8d4ee", "center");
	});

	// hunter roster
	const ry = 262;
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
	const cy2 = 408;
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
	text("A / B / START — back", cx, LH - 58, F_SMALL, "#8ea0c0", "center");
	ctx.globalAlpha = 1;
}

function renderGame() {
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
	for (const e of core.enemies) drawEnemy(e);
	drawParticles();
	drawPopups();
	ctx.restore();

	drawHUD();
	drawOverlays();
}

function render() {
	ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
	const bg = ctx.createLinearGradient(0, 0, 0, LH);
	bg.addColorStop(0, "#070a16");
	bg.addColorStop(1, "#04050c");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, LW, LH);
	drawOrbs();

	if (screen === "title" || screen === "howto") {
		if (screen === "title") renderTitle();
		else renderHowto();
		drawToast();
		drawAudioHint();
		return;
	}

	renderGame();
	drawToast();
	drawAudioHint();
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
	update(dt, inp);
	render();
}

// --- boot ----------------------------------------------------------------------------
fit();
Input.init();
dotSprite = makeDotSprite("#8fd8ff"); // fallback sprite for the title screen
requestAnimationFrame(frame);