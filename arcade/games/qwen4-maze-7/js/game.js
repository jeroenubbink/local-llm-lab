/* =========================================================================
   GLIMMERLOOP — game shell, rendering, input, screens.
   Round 3: full 16:9 presentation — 1920x1080 design size, side-margin HUD
   with big type, per-maze silhouette/palette/textures/light, animated
   characters, fixed 1/120 s timestep with interpolated drawing, reactive
   music hooks, dash meter, progress meter and mercy feedback.
   Simulation lives in js/core.js (untouched by this file).
   ========================================================================= */
(() => {
	"use strict";

	const { Core, HUNTER_DEFS, DX, DY, REV, W, H } = CORE;

	// ------------------------------------------------------------------
	// Design space: the whole presentation is laid out for 1920x1080 and
	// scaled to fit the window (16:9 letterboxed by the page).
	// ------------------------------------------------------------------
	const W0 = 1920;
	const H0 = 1080;
	const TILE = 49;
	const BOARD = W * TILE; // 1029
	const BOARD_X = Math.floor((W0 - BOARD) / 2); // 445
	const BOARD_Y = Math.floor((H0 - BOARD) / 2); // 25
	const PANEL_L = { x: 24, y: 24, w: 397, h: H0 - 48 };
	const PANEL_R = { x: W0 - 24 - 397, y: 24, w: 397, h: H0 - 48 };
	const SIM_DT = 1 / 120; // fixed simulation step

	const canvas = document.getElementById("game");
	const ctx = canvas.getContext("2d");
	let DPR = 1;

	function fit() {
		DPR = Math.min(2, window.devicePixelRatio || 1);
		canvas.width = Math.round(W0 * DPR);
		canvas.height = Math.round(H0 * DPR);
		const s = Math.min(window.innerWidth / W0, window.innerHeight / H0);
		const stage = document.getElementById("stage");
		stage.style.width = Math.floor(W0 * s) + "px";
		stage.style.height = Math.floor(H0 * s) + "px";
	}
	window.addEventListener("resize", fit);

	// ------------------------------------------------------------------
	// Fonts
	// ------------------------------------------------------------------
	const F_LABEL = "700 19px 'Segoe UI', system-ui, sans-serif";
	const F_BODY = "600 21px 'Segoe UI', system-ui, sans-serif";
	const F_NAME = "800 33px 'Arial Black', 'Segoe UI', sans-serif";
	const F_NUM = "800 50px 'Consolas', 'Courier New', monospace";
	const F_NUM_M = "700 30px 'Consolas', monospace";
	const F_NUM_S = "700 21px 'Consolas', monospace";
	const F_MENU = "700 27px 'Consolas', monospace";
	const F_BIG = "900 74px 'Arial Black', sans-serif";
	const F_HUGE = "900 108px 'Arial Black', sans-serif";
	const MONO = "'Consolas', 'Courier New', monospace";

	// ------------------------------------------------------------------
	// Input — keyboard + gamepad. Buffered: a tap is remembered, the player
	// never auto-picks a direction, and menu actions are edge-triggered.
	// ------------------------------------------------------------------
	const Input = (() => {
		const down = new Set();
		const edge = new Set();
		let gpPrev = [];
		let pointerEdge = false;
		let prevVec = [0, 0];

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
			)
				e.preventDefault();
			if (!down.has(e.code)) edge.add(e.code);
			down.add(e.code);
			AudioSys.ensure(); // first real key press is a sound gesture
		});
		window.addEventListener("keyup", (e) => down.delete(e.code));
		window.addEventListener("pointerdown", () => {
			pointerEdge = true;
			AudioSys.ensure();
		});
		window.addEventListener("gamepadconnected", (e) => {
			toast(`🎮 ${e.gamepad.id.slice(0, 34)} LINKED`);
		});
		function getGamepad() {
			const gps = navigator.getGamepads ? navigator.getGamepads() : [];
			for (const g of gps) if (g && g.connected) return g;
			return null;
		}
		function vec() {
			let x = 0;
			let y = 0;
			if (down.has("ArrowLeft") || down.has("KeyA")) x -= 1;
			if (down.has("ArrowRight") || down.has("KeyD")) x += 1;
			if (down.has("ArrowUp") || down.has("KeyW")) y -= 1;
			if (down.has("ArrowDown") || down.has("KeyS")) y += 1;
			const gp = getGamepad();
			if (gp) {
				const dz = 0.35;
				const ax = gp.axes[0] || 0;
				const ay = gp.axes[1] || 0;
				if (Math.abs(ax) > dz) x += ax;
				if (Math.abs(ay) > dz) y += ay;
				const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
				if (b(14)) x -= 1;
				if (b(15)) x += 1;
				if (b(12)) y -= 1;
				if (b(13)) y += 1;
			}
			return [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
		}
		return {
			poll() {
				const [x, y] = vec();
				const gp = getGamepad();
				const B = (i) => !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
				const a = B(0);
				const b = B(1);
				const st = B(9);
				const se = B(8);
				const rb = B(5);
				if (a || b || st || se || rb) AudioSys.ensure();
				// any button newly pressed (for the boot screen)
				let gpAny = false;
				if (gp)
					gp.buttons.forEach((btn, i) => {
						if (btn.pressed && !gpPrev[i]) gpAny = true;
					});
				const A =
					edge.has("Enter") || edge.has("Space") || (a && !gpPrev[0]);
				const Bk =
					edge.has("Backspace") || edge.has("Escape") || (b && !gpPrev[1]);
				const St =
					edge.has("KeyP") ||
					edge.has("Escape") ||
					(st && !gpPrev[9]);
				const Se = edge.has("KeyM") || (se && !gpPrev[8]);
				const dash =
					edge.has("ShiftLeft") ||
					edge.has("ShiftRight") ||
					edge.has("KeyX") ||
					(rb && !gpPrev[5]);
				// horizontal / vertical edges (menus + volume sliders)
				let vEdge = 0;
				if (y !== 0 && prevVec[1] === 0) vEdge = Math.sign(y);
				let hEdge = 0;
				if (x !== 0 && prevVec[0] === 0) hEdge = Math.sign(x);
				const any =
					edge.size > 0 || pointerEdge || gpAny || A || Bk || St;
				let dir = null;
				if (Math.abs(x) > 0.45 || Math.abs(y) > 0.45)
					dir =
						Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 1) : y > 0 ? 2 : 3;
				prevVec = [x, y];
				gpPrev = gp ? gp.buttons.map((btn) => btn.pressed) : [];
				edge.clear();
				pointerEdge = false;
				return { A, Bk, St, Se, vEdge, hEdge, dir, dash, any };
			},
		};
	})();

	// ------------------------------------------------------------------
	// Shell state
	// ------------------------------------------------------------------
	let screen = "boot"; // boot | title | howto | settings | game
	let core = null;
	let paused = false;
	let time = 0;
	let hiScore = 0;
	try {
		hiScore = parseInt(localStorage.getItem("glimmerloop_hi") || "0", 10) || 0;
	} catch {
		hiScore = 0;
	}
	let endRunFlags = { newHi: false };

	// transitions ---------------------------------------------------------
	let trans = null; // {t, dur, phase:'out'|'in', cb}
	function fadeTo(cb) {
		if (trans) return;
		trans = { t: 0, dur: 0.32, phase: "out", cb };
	}

	// fx state --------------------------------------------------------------
	let toastText = "";
	let toastT = 0;
	let shakeT = 0;
	let shakeMag = 0;
	let glitchT = 0;
	let hitstop = 0;
	let deathSlowT = 0;
	let goT = 0;
	let phaseFlashT = 0;
	let pauseToggledAt = -9;
	let eatRun = 0;
	let proxSmooth = 0;
	let darkness = 0.32;
	const parts = [];
	const popups = [];
	const trail = [];
	const sceneFx = { embers: [], spores: [], twinkle: [], pulses: [], glows: [], fireflies: [], shoots: [] };
	let shootTimer = 3;

	function toast(msg) {
		toastText = msg;
		toastT = 3.2;
	}
	function burst(x, y, n, color, spd = 160, life = 0.6) {
		for (let i = 0; i < n; i++) {
			const a = Math.random() * Math.PI * 2;
			const s = spd * (0.3 + Math.random() * 0.9);
			parts.push({
				x,
				y,
				vx: Math.cos(a) * s,
				vy: Math.sin(a) * s,
				life: life * (0.5 + Math.random() * 0.7),
				max: life,
				color,
				size: 1.5 + Math.random() * 3,
			});
		}
		if (parts.length > 420) parts.splice(0, parts.length - 420);
	}
	function ring(x, y, color, r = 30) {
		parts.push({ x, y, vx: 0, vy: 0, life: 0.4, max: 0.4, color, size: r, ring: true });
	}
	function popup(x, y, text, color = "#fff", size = 22) {
		popups.push({ x, y, text, color, size, life: 1.15, max: 1.15 });
	}
	function shake(mag, t = 0.35) {
		shakeMag = Math.max(shakeMag, mag);
		shakeT = Math.max(shakeT, t);
	}

	// small deterministic rng for textures ---------------------------------
	function srand(seed) {
		let s = seed >>> 0;
		return () => {
			s = (s + 0x6d2b79f5) | 0;
			let t = Math.imul(s ^ (s >>> 15), 1 | s);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
	const lerp = (a, b, t) => a + (b - a) * t;

	// ------------------------------------------------------------------
	// Per-maze palette derived from the sector hue
	// ------------------------------------------------------------------
	function makePalette(hue, scene) {
		const h = hue;
		// wall body lightness per material: the brushed-vault scene (sector 1)
		// gets a brighter body so its panels read with real contrast against
		// the floor, matching the forge and the garden
		const lift = scene === "grid" ? 9 : 0;
		return {
			hue: h,
			scene,
			wallTop: `hsl(${h} 44% ${26 + lift}%)`,
			wallBot: `hsl(${h} 56% ${11 + lift}%)`,
			wallLine: `hsl(${h} 55% 22%)`,
			rim: `hsl(${h} 95% 62%)`,
			core: `hsl(${h} 100% 86%)`,
			glow: `hsla(${h} 95% 60% / 0.9)`,
			// floor: same family but much darker + desaturated, so wall mass
			// and floor never read as the same material
			wallSide: `hsl(${h} 55% 6%)`, // extruded side face under the mass
			// floor: shifted hue family + its own material so it never reads
			// as "more wall"
			floor: `hsl(${(h + 20) % 360} 26% 9%)`,
			floorGrain: `hsl(${h} 40% 16%)`,
			dot: `hsl(${(h + 45) % 360} 95% 78%)`,
			hud: `hsl(${h} 88% 72%)`,
			hudDim: `hsla(${h} 60% 70% / 0.55)`,
			bg0: `hsl(${h} 44% 9%)`,
			bg1: `hsl(${(h + 35) % 360} 52% 4%)`,
			accent: `hsl(${(h + 170) % 360} 92% 66%)`,
			warm: `hsl(${(h + 20) % 360} 95% 60%)`,
		};
	}
	let pal = makePalette(195, "stars"); // title palette until a sector loads

	// offscreen layers ------------------------------------------------------
	let sceneLayer = null;
	let mazeLayer = null;
	let dotSprite = null;
	const lightCv = document.createElement("canvas");
	lightCv.width = W0;
	lightCv.height = H0;
	const lightCtx = lightCv.getContext("2d");

	// interpolation snapshots ------------------------------------------------
	let snapP = null;
	let snapE = [];
	function snapshot() {
		snapP = { x: core.player.x, y: core.player.y };
		snapE = core.enemies.map((e) => ({ x: e.x, y: e.y }));
	}
	let alpha = 0;
	function ix(cur, prev, span) {
		if (prev === undefined || prev === null) return cur;
		let d = cur - prev;
		if (Math.abs(d) > span * 0.5) return cur; // wrapped around a tunnel
		return prev + d * alpha;
	}
	// ------------------------------------------------------------------
	// Themed scene outside the maze (static layer + animated elements)
	// ------------------------------------------------------------------
	function buildSceneLayer(palette, scene) {
		const c = document.createElement("canvas");
		c.width = W0;
		c.height = H0;
		const g = c.getContext("2d");
		const rng = srand(1234 + palette.hue * 7 + scene.length);
		sceneFx.embers.length = 0;
		sceneFx.spores.length = 0;
		sceneFx.twinkle.length = 0;
		sceneFx.pulses.length = 0;
		sceneFx.glows.length = 0;
		sceneFx.fireflies.length = 0;
		sceneFx.shoots.length = 0;
		shootTimer = 2 + rng() * 4;

		// base gradient
		const bg = g.createLinearGradient(0, 0, 0, H0);
		bg.addColorStop(0, palette.bg0);
		bg.addColorStop(1, palette.bg1);
		g.fillStyle = bg;
		g.fillRect(0, 0, W0, H0);

		// sector aura behind the board: cells outside the silhouette must read
		// as glowing scene, never as more wall
		const bx = BOARD_X + BOARD / 2;
		const by = BOARD_Y + BOARD / 2;
		const aura = g.createRadialGradient(bx, by, BOARD * 0.16, bx, by, BOARD * 0.8);
		aura.addColorStop(0, `hsla(${palette.hue} 75% 46% / 0.26)`);
		aura.addColorStop(0.65, `hsla(${palette.hue} 75% 40% / 0.12)`);
		aura.addColorStop(1, "rgba(0,0,0,0)");
		g.fillStyle = aura;
		g.fillRect(0, 0, W0, H0);

		if (scene === "grid") {
			const hz = H0 * 0.42;
			const sun = g.createRadialGradient(W0 / 2, hz, 0, W0 / 2, hz, 560);
			sun.addColorStop(0, `hsla(${palette.hue} 90% 60% / 0.30)`);
			sun.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = sun;
			g.fillRect(0, 0, W0, H0);
			g.strokeStyle = `hsla(${palette.hue} 90% 65% / 0.14)`;
			g.lineWidth = 1.5;
			for (let i = -16; i <= 16; i++) {
				g.beginPath();
				g.moveTo(W0 / 2 + i * 36, hz);
				g.lineTo(W0 / 2 + i * 330, H0 + 60);
				g.stroke();
			}
			for (let k = 1; k <= 13; k++) {
				const y = hz + k * k * 3.4;
				g.globalAlpha = 0.05 + k * 0.006;
				g.beginPath();
				g.moveTo(0, y);
				g.lineTo(W0, y);
				g.stroke();
			}
			g.globalAlpha = 1;
		} else if (scene === "embers") {
			const glow = g.createRadialGradient(W0 / 2, H0 + 100, 0, W0 / 2, H0 + 100, 900);
			glow.addColorStop(0, "hsla(24 95% 55% / 0.30)");
			glow.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = glow;
			g.fillRect(0, 0, W0, H0);
			for (let i = 0; i < 120; i++)
				sceneFx.embers.push({
					x: rng() * W0,
					y: rng() * H0,
					v: 18 + rng() * 52,
					w: 0.8 + rng() * 2.6,
					ph: rng() * 7,
					a: 0.35 + rng() * 0.5,
				});
			// furnace glows pulsing along the bottom edge
			for (let i = 0; i < 5; i++)
				sceneFx.glows.push({
					x: rng() * W0,
					y: H0 - 40 - rng() * 220,
					r: 180 + rng() * 260,
					ph: rng() * 7,
					sp: 0.5 + rng() * 0.9,
					a: 0.08 + rng() * 0.08,
				});
		} else if (scene === "spores") {
			for (let i = 0; i < 6; i++) {
				const x = rng() * W0;
				const y = rng() * H0;
				const r = 220 + rng() * 320;
				const mg = g.createRadialGradient(x, y, 0, x, y, r);
				mg.addColorStop(0, `hsla(${palette.hue} 80% 55% / ${0.05 + rng() * 0.06})`);
				mg.addColorStop(1, "rgba(0,0,0,0)");
				g.fillStyle = mg;
				g.fillRect(0, 0, W0, H0);
			}
			for (let i = 0; i < 70; i++)
				sceneFx.spores.push({
					x: rng() * W0,
					y: rng() * H0,
					v: 8 + rng() * 22,
					sw: 12 + rng() * 30,
					ph: rng() * 7,
					r: 1.2 + rng() * 2.6,
					a: 0.3 + rng() * 0.45,
				});
			// slow fireflies drifting through the canopy
			for (let i = 0; i < 12; i++)
				sceneFx.fireflies.push({
					x: rng() * W0,
					y: rng() * H0,
					vx: (rng() - 0.5) * 14,
					vy: (rng() - 0.5) * 10,
					ph: rng() * 7,
					sp: 0.8 + rng() * 1.6,
				});
		} else if (scene === "stars") {
			for (let i = 0; i < 3; i++) {
				const x = rng() * W0;
				const y = rng() * H0;
				const r = 260 + rng() * 380;
				const nb = g.createRadialGradient(x, y, 0, x, y, r);
				nb.addColorStop(0, `hsla(${(palette.hue + i * 60) % 360} 85% 60% / 0.07)`);
				nb.addColorStop(1, "rgba(0,0,0,0)");
				g.fillStyle = nb;
				g.fillRect(0, 0, W0, H0);
			}
			for (let i = 0; i < 180; i++) {
				const x = rng() * W0;
				const y = rng() * H0;
				const r = 0.5 + rng() * 1.7;
				const a = 0.25 + rng() * 0.65;
				g.fillStyle = `rgba(235,242,255,${a})`;
				g.beginPath();
				g.arc(x, y, r, 0, 7);
				g.fill();
				if (i % 7 === 0)
					sceneFx.twinkle.push({ x, y, r: r + 0.6, ph: rng() * 7, sp: 1 + rng() * 2.4 });
			}
		} else if (scene === "circuit") {
			const step = 44;
			for (let t = 0; t < 15; t++) {
				let x = Math.floor(rng() * (W0 / step)) * step + step / 2;
				let y = Math.floor(rng() * (H0 / step)) * step + step / 2;
				const pts = [{ x, y }];
				const n = 6 + Math.floor(rng() * 9);
				let horiz = rng() < 0.5;
				for (let s = 0; s < n; s++) {
					const len = (2 + Math.floor(rng() * 6)) * step * (rng() < 0.5 ? -1 : 1);
					if (horiz) x += len;
					else y += len;
					x = clamp(x, step / 2, W0 - step / 2);
					y = clamp(y, step / 2, H0 - step / 2);
					pts.push({ x, y });
					horiz = !horiz;
				}
				g.strokeStyle = `hsla(${palette.hue} 85% 60% / 0.18)`;
				g.lineWidth = 2;
				g.beginPath();
				g.moveTo(pts[0].x, pts[0].y);
				for (const p of pts) g.lineTo(p.x, p.y);
				g.stroke();
				for (const p of [pts[0], pts[pts.length - 1]]) {
					g.fillStyle = `hsla(${palette.hue} 90% 65% / 0.3)`;
					g.beginPath();
					g.arc(p.x, p.y, 5, 0, 7);
					g.fill();
				}
				if (t < 14) sceneFx.pulses.push({ pts, t: rng(), sp: 0.12 + rng() * 0.2 });
			}
		}

		// soft vignette so the board pops — light enough that the themed
		// scene stays visible in the margins, behind the panels too
		const vg = g.createRadialGradient(W0 / 2, H0 / 2, H0 * 0.42, W0 / 2, H0 / 2, H0 * 1.02);
		vg.addColorStop(0, "rgba(0,0,0,0)");
		vg.addColorStop(1, "rgba(0,0,0,0.34)");
		g.fillStyle = vg;
		g.fillRect(0, 0, W0, H0);
		return c;
	}

	function updateSceneFx(dt) {
		if (sceneFx.embers.length)
			for (const e of sceneFx.embers) {
				e.y -= e.v * dt;
				e.ph += dt;
				if (e.y < -8) {
					e.y = H0 + 8;
					e.x = Math.random() * W0;
				}
			}
		if (sceneFx.spores.length)
			for (const s of sceneFx.spores) {
				s.y -= s.v * dt;
				s.ph += dt * 0.7;
				if (s.y < -8) {
					s.y = H0 + 8;
					s.x = Math.random() * W0;
				}
			}
		if (sceneFx.pulses.length)
			for (const p of sceneFx.pulses) p.t = (p.t + p.sp * dt) % 1;
		if (sceneFx.glows.length)
			for (const gl of sceneFx.glows) gl.ph += gl.sp * dt;
		if (sceneFx.fireflies.length)
			for (const f of sceneFx.fireflies) {
				f.ph += f.sp * dt;
				f.x += f.vx * dt;
				f.y += f.vy * dt;
				if (f.x < -20) f.x = W0 + 20;
				if (f.x > W0 + 20) f.x = -20;
				if (f.y < -20) f.y = H0 + 20;
				if (f.y > H0 + 20) f.y = -20;
			}
		// shooting stars in the starfield scene
		if (pal.scene === "stars") {
			shootTimer -= dt;
			if (shootTimer <= 0 && sceneFx.shoots.length < 2) {
				shootTimer = 3.5 + Math.random() * 5;
				const sx = W0 * (0.15 + Math.random() * 0.7);
				sceneFx.shoots.push({
					x: sx,
					y: 40 + Math.random() * 240,
					vx: (Math.random() < 0.5 ? -1 : 1) * (340 + Math.random() * 260),
					vy: 150 + Math.random() * 130,
					life: 1.4,
					max: 1.4,
				});
			}
		}
		for (let i = sceneFx.shoots.length - 1; i >= 0; i--) {
			const s = sceneFx.shoots[i];
			s.life -= dt;
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			if (s.life <= 0) sceneFx.shoots.splice(i, 1);
		}
	}

	function drawSceneFx() {
		const t = time;
		if (sceneFx.embers.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const e of sceneFx.embers) {
				const x = e.x + Math.sin(e.ph * 1.7 + e.y * 0.01) * 14;
				ctx.globalAlpha = e.a * (0.6 + 0.4 * Math.sin(e.ph * 3));
				ctx.fillStyle = "#ffb347";
				ctx.beginPath();
				ctx.arc(x, e.y, e.w, 0, 7);
				ctx.fill();
			}
			ctx.restore();
		}
		if (sceneFx.spores.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const s of sceneFx.spores) {
				const x = s.x + Math.sin(s.ph) * s.sw;
				ctx.globalAlpha = s.a;
				ctx.fillStyle = `hsl(${pal.hue} 85% 72%)`;
				ctx.beginPath();
				ctx.arc(x, s.y, s.r, 0, 7);
				ctx.fill();
			}
			ctx.restore();
		}
		if (sceneFx.twinkle.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const s of sceneFx.twinkle) {
				ctx.globalAlpha = 0.3 + 0.55 * Math.abs(Math.sin(t * s.sp + s.ph));
				ctx.fillStyle = "#eaf2ff";
				ctx.beginPath();
				ctx.arc(s.x, s.y, s.r, 0, 7);
				ctx.fill();
			}
			ctx.restore();
		}
		if (sceneFx.pulses.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const p of sceneFx.pulses) {
				// walk the polyline by fraction t
				let total = 0;
				const lens = [];
				for (let i = 1; i < p.pts.length; i++) {
					const l = Math.hypot(p.pts[i].x - p.pts[i - 1].x, p.pts[i].y - p.pts[i - 1].y);
					lens.push(l);
					total += l;
				}
				let d = p.t * total;
				for (let i = 0; i < lens.length; i++) {
					if (d <= lens[i]) {
						const f = d / lens[i];
						const x = lerp(p.pts[i].x, p.pts[i + 1].x, f);
						const y = lerp(p.pts[i].y, p.pts[i + 1].y, f);
						ctx.globalAlpha = 0.8;
						ctx.fillStyle = pal.core;
						ctx.beginPath();
						ctx.arc(x, y, 3.4, 0, 7);
						ctx.fill();
						break;
					}
					d -= lens[i];
				}
			}
			ctx.restore();
		}
		// furnace glows (CINDER WORKS)
		if (sceneFx.glows.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const gl of sceneFx.glows) {
				const a = gl.a * (0.65 + 0.35 * Math.sin(gl.ph));
				const gr = ctx.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, gl.r);
				gr.addColorStop(0, `hsla(24 95% 55% / ${a})`);
				gr.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = gr;
				ctx.beginPath();
				ctx.arc(gl.x, gl.y, gl.r, 0, 7);
				ctx.fill();
			}
			ctx.restore();
		}
		// fireflies (VERDANT LOOP)
		if (sceneFx.fireflies.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const f of sceneFx.fireflies) {
				const a = 0.25 + 0.55 * Math.max(0, Math.sin(f.ph * 2.2));
				ctx.globalAlpha = a;
				const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 16);
				gr.addColorStop(0, `hsla(${pal.hue + 30} 95% 70% / 0.9)`);
				gr.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = gr;
				ctx.beginPath();
				ctx.arc(f.x, f.y, 16, 0, 7);
				ctx.fill();
				ctx.fillStyle = "#eaffd8";
				ctx.beginPath();
				ctx.arc(f.x, f.y, 1.8, 0, 7);
				ctx.fill();
			}
			ctx.restore();
		}
		// shooting stars (NULL SECTOR)
		if (sceneFx.shoots.length) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			for (const s of sceneFx.shoots) {
				const a = clamp(s.life / s.max, 0, 1);
				const tx = s.x - s.vx * 0.22;
				const ty = s.y - s.vy * 0.22;
				const gr = ctx.createLinearGradient(s.x, s.y, tx, ty);
				gr.addColorStop(0, `rgba(235,242,255,${0.85 * a})`);
				gr.addColorStop(1, "rgba(235,242,255,0)");
				ctx.strokeStyle = gr;
				ctx.lineWidth = 2.4;
				ctx.beginPath();
				ctx.moveTo(s.x, s.y);
				ctx.lineTo(tx, ty);
				ctx.stroke();
			}
			ctx.restore();
		}
		// pulsing horizon sun (FIRST LIGHT grid)
		if (pal.scene === "grid") {
			const hz = H0 * 0.42;
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			const r = 430 + Math.sin(time * 0.7) * 46;
			const a = 0.1 + 0.05 * Math.sin(time * 1.15);
			const gr = ctx.createRadialGradient(W0 / 2, hz, 0, W0 / 2, hz, r);
			gr.addColorStop(0, `hsla(${pal.hue} 90% 62% / ${a})`);
			gr.addColorStop(1, "rgba(0,0,0,0)");
			ctx.fillStyle = gr;
			ctx.beginPath();
			ctx.arc(W0 / 2, hz, r, 0, 7);
			ctx.fill();
			// slow scan band drifting down the horizon
			const by = hz + ((time * 26) % (H0 - hz));
			const band = ctx.createLinearGradient(0, by - 60, 0, by + 60);
			band.addColorStop(0, "rgba(0,0,0,0)");
			band.addColorStop(0.5, `hsla(${pal.hue} 90% 65% / 0.05)`);
			band.addColorStop(1, "rgba(0,0,0,0)");
			ctx.fillStyle = band;
			ctx.fillRect(0, by - 60, W0, 120);
			ctx.restore();
		}
	}

	// ------------------------------------------------------------------
	// Maze layer — drawn once per sector: textured floor, merged wall mass
	// with rounded exposed corners, neon rim, per-tile variation, tunnel
	// mouths and the hunter pen gate.
	// ------------------------------------------------------------------
	function buildMazeLayer(mz, seedBase) {
		const grid = mz.grid;
		const outline = mz.outline || grid;
		const isWall = (x, y) =>
			x >= 0 && y >= 0 && x < W && y < H && outline[y][x] === "#";
		const isFloor = (x, y) =>
			x >= 0 && y >= 0 && x < W && y < H && grid[y][x] === ".";
		const isVoid = (x, y) =>
			x >= 0 && y >= 0 && x < W && y < H && outline[y][x] === " ";

		const c = document.createElement("canvas");
		c.width = BOARD;
		c.height = BOARD;
		const g = c.getContext("2d");
		const rng = srand((seedBase || 0) * 99991 + 7);

		// ---- floor pass — every sector lays its own floor material, shifted
		// off the wall hue family so floor and walls never read as one thing
		const fh = (pal.hue + 20) % 360;
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				if (!isFloor(x, y)) continue;
				const px = x * TILE;
				const py = y * TILE;
				const j = (rng() - 0.5) * 2.2;
				g.fillStyle = `hsl(${fh} 26% ${8.5 + j}%)`;
				g.fillRect(px, py, TILE, TILE);

				if (pal.scene === "grid") {
					// tech tiles: grooved seams, plate rivets, glowing accents
					g.strokeStyle = "rgba(0,0,0,0.42)";
					g.lineWidth = 2;
					g.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
					g.strokeStyle = "rgba(255,255,255,0.05)";
					g.lineWidth = 1;
					g.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
					if (x % 2 === 0 && y % 2 === 0) {
						g.fillStyle = "rgba(255,255,255,0.12)";
						g.beginPath();
						g.arc(px + 6, py + 6, 1.8, 0, 7);
						g.fill();
						g.fillStyle = "rgba(0,0,0,0.4)";
						g.beginPath();
						g.arc(px + 6.8, py + 6.8, 1.2, 0, 7);
						g.fill();
					}
					if (rng() < 0.1) {
						g.strokeStyle = pal.rim;
						g.globalAlpha = 0.1;
						g.lineWidth = 1.5;
						g.beginPath();
						if (rng() < 0.5) {
							g.moveTo(px + 2, py + TILE / 2);
							g.lineTo(px + TILE - 2, py + TILE / 2);
						} else {
							g.moveTo(px + TILE / 2, py + 2);
							g.lineTo(px + TILE / 2, py + TILE - 2);
						}
						g.stroke();
						g.globalAlpha = 1;
					} else if (rng() < 0.07) {
						g.strokeStyle = "rgba(0,0,0,0.35)";
						g.lineWidth = 2;
						for (let k = 0; k < 4; k++) {
							g.beginPath();
							g.moveTo(px + 12 + k * 8, py + TILE / 2 - 8);
							g.lineTo(px + 12 + k * 8, py + TILE / 2 + 8);
							g.stroke();
						}
					}
				} else if (pal.scene === "embers") {
					// ash and gravel: soot blotches, speckle, cracked embers
					for (let i = 0; i < 10; i++) {
						g.fillStyle = `hsla(${20 + rng() * 20} ${12 + rng() * 16}% ${24 + rng() * 22}% / ${0.07 + rng() * 0.1})`;
						g.fillRect(px + rng() * TILE, py + rng() * TILE, 1.5 + rng() * 2.5, 1.5 + rng() * 2.5);
					}
					if (rng() < 0.16) {
						const cx2 = px + TILE / 2;
						const cy2 = py + TILE / 2;
						const r2 = TILE * (0.3 + rng() * 0.3);
						const sg = g.createRadialGradient(cx2, cy2, 0, cx2, cy2, r2);
						sg.addColorStop(0, "rgba(0,0,0,0.22)");
						sg.addColorStop(1, "rgba(0,0,0,0)");
						g.fillStyle = sg;
						g.fillRect(px, py, TILE, TILE);
					}
					if (rng() < 0.4) {
						// cracked fissure, some glowing at the forge heat
						let cx2 = px + rng() * TILE;
						let cy2 = py + rng() * TILE;
						g.beginPath();
						g.moveTo(cx2, cy2);
						for (let k = 0; k < 3; k++) {
							cx2 += (rng() - 0.5) * TILE * 0.7;
							cy2 += (rng() - 0.5) * TILE * 0.7;
							g.lineTo(clamp(cx2, px, px + TILE), clamp(cy2, py, py + TILE));
						}
						g.strokeStyle = "rgba(0,0,0,0.5)";
						g.lineWidth = 1.6;
						g.stroke();
						if (rng() < 0.55) {
							g.strokeStyle = `hsla(${20 + rng() * 16} 95% 55% / ${0.14 + rng() * 0.14})`;
							g.lineWidth = 1;
							g.stroke();
						}
					}
				} else if (pal.scene === "spores") {
					// mossy earth: mottled patches, organic speckle, spore dots
					for (let i = 0; i < 3; i++) {
						g.fillStyle = `hsla(${pal.hue + (rng() - 0.5) * 40} 42% ${14 + rng() * 12}% / ${0.1 + rng() * 0.1})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 5 + rng() * 12, 0, 7);
						g.fill();
					}
					for (let i = 0; i < 6; i++) {
						g.fillStyle = `hsla(${pal.hue} 30% ${30 + rng() * 20}% / ${0.06 + rng() * 0.07})`;
						g.fillRect(px + rng() * TILE, py + rng() * TILE, 1 + rng() * 2, 1 + rng() * 2);
					}
					if (rng() < 0.5) {
						const n = 3 + Math.floor(rng() * 3);
						for (let i = 0; i < n; i++) {
							g.fillStyle = `hsla(${pal.hue + 20} 75% 62% / ${0.12 + rng() * 0.14})`;
							g.beginPath();
							g.arc(px + rng() * TILE, py + rng() * TILE, 0.8 + rng() * 1.2, 0, 7);
							g.fill();
						}
					}
				} else if (pal.scene === "stars") {
					// deck plating: horizontal planks, nail heads, metal streaks
					g.strokeStyle = "rgba(0,0,0,0.45)";
					g.lineWidth = 2;
					g.beginPath();
					g.moveTo(px, py + TILE - 1);
					g.lineTo(px + TILE, py + TILE - 1);
					g.stroke();
					g.strokeStyle = "rgba(255,255,255,0.05)";
					g.lineWidth = 1;
					g.beginPath();
					g.moveTo(px, py + TILE - 2.5);
					g.lineTo(px + TILE, py + TILE - 2.5);
					g.stroke();
					for (let i = 0; i < 3; i++) {
						g.strokeStyle = `rgba(255,255,255,${0.03 + rng() * 0.03})`;
						g.beginPath();
						const sy = py + 4 + rng() * (TILE - 8);
						g.moveTo(px + 2, sy);
						g.lineTo(px + TILE - 2, sy + (rng() - 0.5) * 3);
						g.stroke();
					}
					if (rng() < 0.5) {
						g.fillStyle = "rgba(255,255,255,0.14)";
						g.beginPath();
						g.arc(px + 5, py + TILE - 6, 1.4, 0, 7);
						g.arc(px + TILE - 5, py + TILE - 6, 1.4, 0, 7);
						g.fill();
					}
					if (rng() < 0.3) {
						g.fillStyle = `rgba(230,238,255,${0.08 + rng() * 0.1})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 0.7 + rng(), 0, 7);
						g.fill();
					}
				} else {
					// circuit: PCB substrate, right-angle traces, pads, vias
					if (rng() < 0.55) {
						const th = (pal.hue + 28) % 360;
						let cx2 = px + rng() * TILE;
						let cy2 = py + rng() * TILE;
						const horiz = rng() < 0.5;
						const len = TILE * (0.3 + rng() * 0.5);
						const ex = horiz ? cx2 + len : cx2;
						const ey = horiz ? cy2 : cy2 + len;
						g.strokeStyle = `hsla(${th} 85% 58% / ${0.1 + rng() * 0.08})`;
						g.lineWidth = 1.6;
						g.beginPath();
						g.moveTo(cx2, cy2);
						g.lineTo(ex, ey);
						g.stroke();
						g.fillStyle = `hsla(${th} 85% 62% / 0.2)`;
						g.beginPath();
						g.arc(ex, ey, 2, 0, 7);
						g.fill();
					}
					if (rng() < 0.12) {
						g.strokeStyle = `hsla(${pal.hue} 70% 60% / 0.16)`;
						g.lineWidth = 1.4;
						g.beginPath();
						g.arc(px + TILE / 2, py + TILE / 2, 4.5, 0, 7);
						g.stroke();
					}
					for (let i = 0; i < 5; i++) {
						g.fillStyle = `hsla(${pal.hue} 40% ${40 + rng() * 20}% / ${0.05 + rng() * 0.05})`;
						g.fillRect(px + rng() * TILE, py + rng() * TILE, 1.4, 1.4);
					}
				}
				// soft contact shadows where floor meets wall
				const shade = (x0, y0, x1, y1) => {
					const gr = g.createLinearGradient(x0, y0, x1, y1);
					gr.addColorStop(0, "rgba(0,0,0,0.42)");
					gr.addColorStop(1, "rgba(0,0,0,0)");
					g.fillStyle = gr;
					g.fillRect(px, py, TILE, TILE);
				};
				if (isWall(x, y - 1)) shade(px, py, px, py + 13);
				if (isWall(x, y + 1)) shade(px, py + TILE, px, py + TILE - 13);
				if (isWall(x - 1, y)) shade(px, py, px + 13, py);
				if (isWall(x + 1, y)) shade(px + TILE, py, px + TILE - 13, py);
				// light spill where a floor tile opens onto the void (tunnel mouths)
				if (isVoid(x, y - 1) || isVoid(x, y + 1) || isVoid(x - 1, y) || isVoid(x + 1, y)) {
					g.strokeStyle = pal.rim;
					g.globalAlpha = 0.5;
					g.lineWidth = 2;
					g.beginPath();
					if (isVoid(x, y - 1)) {
						g.moveTo(px, py + 1);
						g.lineTo(px + TILE, py + 1);
					}
					if (isVoid(x, y + 1)) {
						g.moveTo(px, py + TILE - 1);
						g.lineTo(px + TILE, py + TILE - 1);
					}
					if (isVoid(x - 1, y)) {
						g.moveTo(px + 1, py);
						g.lineTo(px + 1, py + TILE);
					}
					if (isVoid(x + 1, y)) {
						g.moveTo(px + TILE - 1, py);
						g.lineTo(px + TILE - 1, py + TILE);
					}
					g.stroke();
					g.globalAlpha = 1;
				}
			}

		// ---- wall mass path (corner-aware rounded rects, union-filled)
		const R = TILE * 0.26;
		const path = new Path2D();
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				if (!isWall(x, y)) continue;
				const wl = isWall(x - 1, y);
				const wr = isWall(x + 1, y);
				const wu = isWall(x, y - 1);
				const wb = isWall(x, y + 1);
				// overlap into wall neighbours so the union has no seams
				const oL = wl ? 0.8 : 0;
				const oR = wr ? 0.8 : 0;
				const oT = wu ? 0.8 : 0;
				const oB = wb ? 0.8 : 0;
				const x0 = x * TILE - oL;
				const x1 = x * TILE + TILE + oR;
				const y0 = y * TILE - oT;
				const y1 = y * TILE + TILE + oB;
				const rTL = !wl && !wu ? R : 0;
				const rTR = !wr && !wu ? R : 0;
				const rBR = !wr && !wb ? R : 0;
				const rBL = !wl && !wb ? R : 0;
				path.moveTo(x0 + rTL, y0);
				path.lineTo(x1 - rTR, y0);
				if (rTR) path.arcTo(x1, y0, x1, y0 + rTR, rTR);
				else path.lineTo(x1, y0);
				path.lineTo(x1, y1 - rBR);
				if (rBR) path.arcTo(x1, y1, x1 - rBR, y1, rBR);
				else path.lineTo(x1, y1);
				path.lineTo(x0 + rBL, y1);
				if (rBL) path.arcTo(x0, y1, x0, y1 - rBL, rBL);
				else path.lineTo(x0, y1);
				path.lineTo(x0, y0 + rTL);
				if (rTL) path.arcTo(x0, y0, x0 + rTL, y0, rTL);
				else path.lineTo(x0, y0);
				path.closePath();
			}

		// drop shadow: the mass floats above the scene, so the silhouette
		// reads even where the scene behind it is bright
		g.save();
		g.shadowColor = "rgba(0,0,0,0.85)";
		g.shadowBlur = 34;
		g.shadowOffsetY = 14;
		g.fillStyle = "#000";
		g.fill(path);
		g.restore();

		// extruded side face: the same mass offset downward in a darker tone,
		// so every block reads as raised with real height over the floor
		g.save();
		g.translate(0, 9);
		g.fillStyle = pal.wallSide;
		g.fill(path);
		g.restore();

		// rim: wide blurred glow first, then a thin hot core; the mass fill
		// that follows covers everything inside, leaving a neon edge outside.
		g.save();
		g.lineJoin = "round";
		g.lineCap = "round";
		g.strokeStyle = pal.rim;
		g.shadowColor = pal.glow;
		g.shadowBlur = 36;
		g.lineWidth = 7;
		g.globalAlpha = 0.95;
		g.stroke(path);
		g.shadowBlur = 72;
		g.globalAlpha = 0.45;
		g.lineWidth = 3;
		g.stroke(path);
		g.shadowBlur = 0;
		g.globalAlpha = 0.95;
		g.strokeStyle = pal.core;
		g.lineWidth = 2.8;
		g.stroke(path);
		g.restore();

		// mass fill
		const wg = g.createLinearGradient(0, 0, 0, BOARD);
		wg.addColorStop(0, pal.wallTop);
		wg.addColorStop(1, pal.wallBot);
		g.fillStyle = wg;
		g.fill(path);

		// texture inside the mass (clipped): per-sector wall material —
		// brushed panels, forge bricks, leafy growth, hull plates, PCB
		g.save();
		g.clip(path);
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				if (!isWall(x, y)) continue;
				const px = x * TILE;
				const py = y * TILE;
				// every wall tile differs: seeded tint + speckles
				g.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.10)";
				g.fillRect(px, py, TILE, TILE);
				for (let i = 0; i < 8; i++) {
					g.fillStyle = `hsla(${pal.hue} 60% ${rng() < 0.5 ? 72 : 8}% / ${0.06 + rng() * 0.08})`;
					g.fillRect(px + rng() * TILE, py + rng() * TILE, 1 + rng() * 2.4, 1 + rng() * 2.4);
				}

				if (pal.scene === "grid") {
					// brushed vault panels: deep inset seams, bevelled edges,
					// specular rivets, hairlines, and a dawn rim-light on every
					// exposed top edge so the mass catches the "first light"
					g.strokeStyle = "rgba(0,0,0,0.44)";
					g.lineWidth = 2;
					g.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
					g.strokeStyle = "rgba(255,255,255,0.20)";
					g.lineWidth = 1.4;
					g.beginPath();
					g.moveTo(px + 4, py + 4.6);
					g.lineTo(px + TILE - 4, py + 4.6);
					g.stroke();
					g.strokeStyle = "rgba(0,0,0,0.42)";
					g.beginPath();
					g.moveTo(px + 4, py + TILE - 4.4);
					g.lineTo(px + TILE - 4, py + TILE - 4.4);
					g.stroke();
					for (const [rx, ry] of [[7, 7], [TILE - 7, 7], [7, TILE - 7], [TILE - 7, TILE - 7]]) {
						g.fillStyle = "rgba(0,0,0,0.5)";
						g.beginPath();
						g.arc(px + rx + 0.8, py + ry + 0.8, 1.9, 0, 7);
						g.fill();
						g.fillStyle = "rgba(255,255,255,0.42)";
						g.beginPath();
						g.arc(px + rx, py + ry, 1.5, 0, 7);
						g.fill();
					}
					for (let i = 0; i < 4; i++) {
						g.strokeStyle = `rgba(255,255,255,${0.05 + rng() * 0.05})`;
						g.lineWidth = 1;
						g.beginPath();
						const ly = py + 7 + rng() * (TILE - 14);
						g.moveTo(px + 5, ly);
						g.lineTo(px + TILE - 5, ly + (rng() - 0.5) * 2);
						g.stroke();
					}
					// dawn rim-light on exposed top edges: the sector's signature
					if (!isWall(x, y - 1)) {
						const dg = g.createLinearGradient(0, py, 0, py + 12);
						dg.addColorStop(0, "rgba(255,196,110,0.42)");
						dg.addColorStop(1, "rgba(255,196,110,0)");
						g.fillStyle = dg;
						g.fillRect(px + 2, py, TILE - 4, 12);
					}
					if (rng() < 0.14) {
						g.strokeStyle = "rgba(0,0,0,0.4)";
						g.lineWidth = 2;
						for (let k = 0; k < 3; k++) {
							g.beginPath();
							g.moveTo(px + TILE / 2 - 7 + k * 7, py + TILE / 2 - 6);
							g.lineTo(px + TILE / 2 - 7 + k * 7, py + TILE / 2 + 6);
							g.stroke();
						}
					}
				} else if (pal.scene === "embers") {
					// forge bricks: staggered courses, mortar, heat cracks
					const ch = TILE / 3;
					for (let k = 0; k <= 3; k++) {
						const by2 = py + k * ch;
						g.strokeStyle = "rgba(0,0,0,0.38)";
						g.lineWidth = 1.6;
						g.beginPath();
						g.moveTo(px, by2);
						g.lineTo(px + TILE, by2);
						g.stroke();
						if (k < 3) {
							// vertical joint, staggered per course
							const off = ((y * 3 + k) % 2) * (TILE / 2);
							for (let jx = off; jx < TILE; jx += TILE / 2) {
								if (jx === 0) continue;
								g.beginPath();
								g.moveTo(px + jx, by2);
								g.lineTo(px + jx, by2 + ch);
								g.stroke();
							}
							// brick face tint variation
							g.fillStyle = rng() < 0.5 ? "rgba(255,140,60,0.045)" : "rgba(0,0,0,0.09)";
							g.fillRect(px, by2, TILE, ch);
						}
					}
					if (rng() < 0.22) {
						// glowing heat crack
						let cx2 = px + rng() * TILE;
						let cy2 = py + rng() * TILE;
						g.beginPath();
						g.moveTo(cx2, cy2);
						for (let k = 0; k < 3; k++) {
							cx2 += (rng() - 0.5) * TILE * 0.6;
							cy2 += (rng() - 0.5) * TILE * 0.6;
							g.lineTo(clamp(cx2, px, px + TILE), clamp(cy2, py, py + TILE));
						}
						g.strokeStyle = `hsla(${22 + rng() * 18} 95% 55% / ${0.2 + rng() * 0.16})`;
						g.lineWidth = 1.4;
						g.stroke();
					}
					if (rng() < 0.3) {
						g.fillStyle = `hsla(${24 + rng() * 16} 95% 58% / ${0.1 + rng() * 0.12})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 1 + rng() * 1.8, 0, 7);
						g.fill();
					}
				} else if (pal.scene === "spores") {
					// leafy growth: mottled canopy, veins, leaf clusters, dew
					for (let i = 0; i < 3; i++) {
						g.fillStyle = `hsla(${pal.hue + (rng() - 0.5) * 36} 55% ${18 + rng() * 14}% / ${0.1 + rng() * 0.1})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 6 + rng() * 13, 0, 7);
						g.fill();
					}
					if (rng() < 0.7) {
						g.strokeStyle = `hsla(${pal.hue + 14} 65% ${44 + rng() * 16}% / ${0.1 + rng() * 0.08})`;
						g.lineWidth = 1.2;
						g.beginPath();
						const vx = px + rng() * TILE;
						g.moveTo(vx, py);
						g.quadraticCurveTo(vx + (rng() - 0.5) * TILE, py + TILE / 2, px + rng() * TILE, py + TILE);
						g.stroke();
					}
					if (rng() < 0.35) {
						const lx = px + 8 + rng() * (TILE - 16);
						const ly = py + 8 + rng() * (TILE - 16);
						g.save();
						g.translate(lx, ly);
						g.rotate(rng() * Math.PI);
						g.fillStyle = `hsla(${pal.hue + 24} 70% ${40 + rng() * 18}% / ${0.16 + rng() * 0.12})`;
						g.beginPath();
						g.ellipse(0, 0, 6.5, 3, 0, 0, 7);
						g.fill();
						g.restore();
					}
					if (rng() < 0.22) {
						g.fillStyle = `rgba(235,255,230,${0.14 + rng() * 0.14})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 0.9 + rng() * 0.9, 0, 7);
						g.fill();
					}
				} else if (pal.scene === "stars") {
					// hull plates: seam grid, rivet lines, star flecks
					g.strokeStyle = "rgba(0,0,0,0.34)";
					g.lineWidth = 1.6;
					g.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
					g.strokeStyle = "rgba(255,255,255,0.07)";
					g.lineWidth = 1;
					g.beginPath();
					g.moveTo(px + 3, py + 3.5);
					g.lineTo(px + TILE - 3, py + 3.5);
					g.stroke();
					for (let k = 0; k < 3; k++) {
						const rx = px + 8 + k * ((TILE - 16) / 2);
						g.fillStyle = "rgba(255,255,255,0.13)";
						g.beginPath();
						g.arc(rx, py + 6, 1.5, 0, 7);
						g.fill();
						g.beginPath();
						g.arc(rx, py + TILE - 6, 1.5, 0, 7);
						g.fill();
					}
					if (rng() < 0.55) {
						g.fillStyle = `rgba(240,245,255,${0.1 + rng() * 0.16})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 0.8 + rng(), 0, 7);
						g.fill();
					}
					if (rng() < 0.1) {
						// hazard stripe panel
						g.save();
						g.beginPath();
						g.rect(px + 4, py + 4, TILE - 8, TILE - 8);
						g.clip();
						g.strokeStyle = `hsla(${pal.hue} 80% 60% / 0.08)`;
						g.lineWidth = 5;
						for (let k = -1; k < 4; k++) {
							g.beginPath();
							g.moveTo(px + k * 16, py + TILE);
							g.lineTo(px + k * 16 + TILE, py);
							g.stroke();
						}
						g.restore();
					}
				} else {
					// circuit plates: traces, chips with pins, glow nodes
					const th = (pal.hue + 26) % 360;
					if (rng() < 0.6) {
						g.strokeStyle = `hsla(${th} 90% 62% / ${0.14 + rng() * 0.1})`;
						g.lineWidth = 1.4;
						const ty = py + 6 + rng() * (TILE - 12);
						g.beginPath();
						g.moveTo(px, ty);
						g.lineTo(px + TILE * (0.4 + rng() * 0.4), ty);
						g.lineTo(px + TILE * (0.5 + rng() * 0.4), py + TILE);
						g.stroke();
						g.fillStyle = `hsla(${th} 90% 68% / 0.3)`;
						g.beginPath();
						g.arc(px + TILE * (0.4 + rng() * 0.001), ty, 2.2, 0, 7);
						g.fill();
					}
					if (rng() < 0.24) {
						// chip: dark body + pin stubs
						const cw = TILE * 0.5;
						const cxp = px + (TILE - cw) / 2;
						const cyp = py + TILE * 0.28;
						g.fillStyle = "rgba(0,0,0,0.4)";
						g.fillRect(cxp, cyp, cw, TILE * 0.42);
						g.strokeStyle = `hsla(${th} 70% 60% / 0.22)`;
						g.lineWidth = 1;
						g.strokeRect(cxp, cyp, cw, TILE * 0.42);
						g.fillStyle = `hsla(${th} 80% 65% / 0.3)`;
						for (let k = 0; k < 3; k++) {
							g.fillRect(cxp - 3, cyp + 3 + k * (TILE * 0.42 - 6) / 2, 3, 2);
							g.fillRect(cxp + cw, cyp + 3 + k * (TILE * 0.42 - 6) / 2, 3, 2);
						}
					}
					if (rng() < 0.16) {
						g.fillStyle = `hsla(${th} 95% 66% / ${0.25 + rng() * 0.15})`;
						g.beginPath();
						g.arc(px + rng() * TILE, py + rng() * TILE, 1.6 + rng() * 1.4, 0, 7);
						g.fill();
					}
				}
				// darker side face on every exposed bottom edge: block height
				if (!isWall(x, y + 1)) {
					const fg = g.createLinearGradient(0, py + TILE * 0.52, 0, py + TILE);
					fg.addColorStop(0, "rgba(0,0,0,0)");
					fg.addColorStop(1, "rgba(0,0,0,0.4)");
					g.fillStyle = fg;
					g.fillRect(px, py + TILE * 0.52, TILE, TILE * 0.48);
				}
				// top-edge highlight / bottom shadow per exposed edge
				if (!isWall(x, y - 1)) {
					g.save();
					g.strokeStyle = "rgba(255,255,255,0.38)";
					g.shadowColor = "rgba(255,255,255,0.55)";
					g.shadowBlur = 7;
					g.lineWidth = 2.5;
					g.beginPath();
					g.moveTo(px + 4, py + 2.5);
					g.lineTo(px + TILE - 4, py + 2.5);
					g.stroke();
					g.restore();
				}
				if (!isWall(x, y + 1)) {
					g.strokeStyle = "rgba(0,0,0,0.5)";
					g.lineWidth = 3.5;
					g.beginPath();
					g.moveTo(px + 3, py + TILE - 2);
					g.lineTo(px + TILE - 3, py + TILE - 2);
					g.stroke();
				}
			}
		// depth wash over the whole mass
		const dw = g.createLinearGradient(0, 0, 0, BOARD);
		dw.addColorStop(0, "rgba(255,255,255,0.045)");
		dw.addColorStop(0.5, "rgba(0,0,0,0)");
		dw.addColorStop(1, "rgba(0,0,0,0.22)");
		g.fillStyle = dw;
		g.fillRect(0, 0, BOARD, BOARD);

		// hunter pen: hatch the sealed block + gate marks
		const pen = mz.penRect || { x0: 9, y0: 10, x1: 11, y1: 11 };
		g.strokeStyle = "rgba(255,80,120,0.16)";
		g.lineWidth = 3;
		for (let i = -2; i < 8; i++) {
			g.beginPath();
			g.moveTo(pen.x0 * TILE + i * 18, pen.y1 * TILE + TILE);
			g.lineTo(pen.x0 * TILE + i * 18 + 40, pen.y0 * TILE);
			g.stroke();
		}
		g.restore(); // unclip

		// gate: dashed neon line above the pen
		g.save();
		g.strokeStyle = "#ff5f8f";
		g.shadowColor = "#ff5f8f";
		g.shadowBlur = 12;
		g.lineWidth = 3;
		g.setLineDash([7, 6]);
		g.beginPath();
		g.moveTo(pen.x0 * TILE + 4, pen.y0 * TILE + 1);
		g.lineTo((pen.x1 + 1) * TILE - 4, pen.y0 * TILE + 1);
		g.stroke();
		g.restore();

		// tunnel mouths: chevrons + light band (pointing outward)
		for (const row of mz.tunnelRows) {
			const cy = row * TILE + TILE / 2;
			for (const side of [0, 1]) {
				const bx = side ? BOARD - 14 : 14;
				const d = side ? 1 : -1;
				g.save();
				g.strokeStyle = pal.core;
				g.shadowColor = pal.glow;
				g.shadowBlur = 10;
				g.lineWidth = 3;
				for (let k = 0; k < 2; k++) {
					g.globalAlpha = 0.85 - k * 0.35;
					const ox = bx + d * k * 9;
					g.beginPath();
					g.moveTo(ox - d * 6, cy - 9);
					g.lineTo(ox + d * 4, cy);
					g.lineTo(ox - d * 6, cy + 9);
					g.stroke();
				}
				g.restore();
			}
		}
		return c;
	}

	// dot sprite — bigger, brighter, with a real glow halo ---------------
	function buildDotSprite() {
		const c = document.createElement("canvas");
		c.width = 64;
		c.height = 64;
		const g = c.getContext("2d");
		const dh = pal.scene === "embers" ? 46 : (pal.hue + 45) % 360;
		const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
		gr.addColorStop(0, "#ffffff");
		gr.addColorStop(0.18, "#ffffff");
		gr.addColorStop(0.34, pal.dot);
		gr.addColorStop(0.58, `hsla(${dh} 95% 64% / 0.5)`);
		gr.addColorStop(1, "rgba(0,0,0,0)");
		g.fillStyle = gr;
		g.fillRect(0, 0, 64, 64);
		// faint twinkle cross so motes glint as you pass them
		g.strokeStyle = "rgba(255,255,255,0.28)";
		g.lineWidth = 1.2;
		g.beginPath();
		g.moveTo(32, 17);
		g.lineTo(32, 23);
		g.moveTo(32, 41);
		g.lineTo(32, 47);
		g.moveTo(17, 32);
		g.lineTo(23, 32);
		g.moveTo(41, 32);
		g.lineTo(47, 32);
		g.stroke();
		return c;
	}

	function buildLevelFx() {
		pal = makePalette(core.meta.hue, core.meta.scene);
		sceneLayer = buildSceneLayer(pal, pal.scene);
		mazeLayer = buildMazeLayer(core.meta, core.level);
		dotSprite = buildDotSprite();
		parts.length = 0;
		popups.length = 0;
		trail.length = 0;
		eatRun = 0;
		snapP = null;
		snapE = [];
		AudioSys.setMaze(core.level);
	}

	// ------------------------------------------------------------------
	// Characters — all procedural, with bobbing, squash, look-ahead eyes,
	// blink and per-hunter silhouettes that match their hunt style.
	// ------------------------------------------------------------------
	const DIR_ANG = [0, Math.PI, Math.PI / 2, -Math.PI / 2]; // dir -> angle

	function blinkPhase(t, seed) {
		const cyc = (t + seed) % 3.4;
		return cyc < 0.12 ? cyc / 0.12 : 1; // 0..1..0 quick blink
	}

	function drawEyes(x, y, dir, r, seed, opt = {}) {
		const ang = DIR_ANG[dir] ?? 0;
		const fx = Math.cos(ang);
		const fy = Math.sin(ang);
		// perpendicular
		const px = -fy;
		const py = fx;
		const blink = opt.blink === undefined ? 1 : opt.blink;
		const eo = r * (opt.eyeOff ?? 0.34); // eye separation
		const fo = r * (opt.eyeFwd ?? 0.26); // eyes shifted toward facing
		const po = r * (opt.pupil ?? 0.12); // pupil look-ahead
		for (const s of [-1, 1]) {
			const ex = x + px * eo * s + fx * fo;
			const ey = y + py * eo * s + fy * fo;
			ctx.fillStyle = "#fff";
			ctx.beginPath();
			ctx.ellipse(ex, ey, r * 0.24, r * 0.24 * blink, 0, 0, 7);
			ctx.fill();
			if (blink > 0.35) {
				ctx.fillStyle = opt.pupilColor || "#101425";
				ctx.beginPath();
				ctx.arc(ex + fx * po, ey + fy * po, r * 0.115, 0, 7);
				ctx.fill();
			}
		}
	}

	function glowAt(x, y, r, color, a = 0.5) {
		const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
		gr.addColorStop(0, color);
		gr.addColorStop(1, "rgba(0,0,0,0)");
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		ctx.globalAlpha = a;
		ctx.fillStyle = gr;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, 7);
		ctx.fill();
		ctx.restore();
	}

	function drawGlim(x, y, dir, o = {}) {
		const r = TILE * 0.36;
		const t = time;
		let yy = y;
		let sx = 1;
		let sy = 1;
		let rot = 0;
		if (o.dash) {
			rot = DIR_ANG[dir] ?? 0;
			sx = 1.5;
			sy = 0.66;
		} else if (o.moving) {
			yy += Math.sin(o.phase * 9.5) * 1.7; // run bob
		} else {
			yy += Math.sin(t * 2.3) * 1.2; // idle breathe
		}
		// dash afterimages
		if (o.dash) {
			const ang = DIR_ANG[dir] ?? 0;
			for (let k = 1; k <= 3; k++) {
				ctx.save();
				ctx.globalAlpha = 0.22 / k;
				ctx.fillStyle = "#41e8ff";
				ctx.beginPath();
				ctx.arc(x - Math.cos(ang) * k * 13, yy - Math.sin(ang) * k * 13, r * (1 - k * 0.18), 0, 7);
				ctx.fill();
				ctx.restore();
			}
		}
		glowAt(x, yy, r * 2.7, o.surge ? "rgba(255,220,120,0.55)" : "rgba(65,232,255,0.5)", 0.6);
		ctx.save();
		ctx.translate(x, yy);
		if (rot) ctx.rotate(rot);
		ctx.scale(sx, sy);
		// surge: cycling rainbow body + orbiting ring
		let bodyCol = "#41e8ff";
		if (o.surge) {
			bodyCol = `hsl(${(t * 420) % 360} 95% 66%)`;
			ctx.save();
			ctx.rotate(t * 3);
			ctx.strokeStyle = `hsla(${(t * 300) % 360} 95% 70% / 0.8)`;
			ctx.lineWidth = 2;
			ctx.setLineDash([5, 7]);
			ctx.beginPath();
			ctx.arc(0, 0, r * 1.5, 0, 7);
			ctx.stroke();
			ctx.restore();
		}
		ctx.shadowColor = bodyCol;
		ctx.shadowBlur = 18;
		ctx.fillStyle = bodyCol;
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, 7);
		ctx.fill();
		ctx.shadowBlur = 0;
		// inner core
		ctx.fillStyle = "rgba(234,255,255,0.9)";
		ctx.beginPath();
		ctx.arc(-r * 0.18, -r * 0.2, r * 0.42, 0, 7);
		ctx.fill();
		ctx.restore();
		// eyes look ahead (not rotated with squash)
		drawEyes(x, yy, dir, r, 0.4, { blink: blinkPhase(t, 0.4), eyeFwd: 0.3, pupil: 0.14 });
		if (o.dash) {
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			ctx.strokeStyle = "rgba(255,255,255,0.7)";
			ctx.lineWidth = 2;
			const ang = DIR_ANG[dir] ?? 0;
			for (const s of [-0.5, 0.5]) {
				ctx.beginPath();
				ctx.moveTo(x - Math.cos(ang + s) * r * 1.2, yy - Math.sin(ang + s) * r * 1.2);
				ctx.lineTo(x - Math.cos(ang + s) * r * 2.4, yy - Math.sin(ang + s) * r * 2.4);
				ctx.stroke();
			}
			ctx.restore();
		}
	}

	function scaredBody(x, y, r, flash) {
		ctx.save();
		ctx.shadowColor = flash ? "#ffffff" : "#4a6bff";
		ctx.shadowBlur = 14;
		ctx.fillStyle = flash ? "#eef2ff" : "#3550ff";
		ctx.beginPath();
		ctx.arc(x, y - r * 0.1, r, Math.PI, 0);
		const wav = 4;
		for (let i = 0; i <= wav; i++) {
			const wx = x + r - (i * 2 * r) / wav;
			const wy = y + r * 0.85 + (i % 2 ? -r * 0.22 : 0);
			ctx.lineTo(wx, wy);
		}
		ctx.closePath();
		ctx.fill();
		ctx.shadowBlur = 0;
		// scared face
		ctx.fillStyle = flash ? "#3550ff" : "#dfe8ff";
		for (const s of [-1, 1]) {
			ctx.fillRect(x + s * r * 0.34 - r * 0.12, y - r * 0.42, r * 0.24, r * 0.3);
		}
		ctx.strokeStyle = flash ? "#3550ff" : "#dfe8ff";
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let i = 0; i <= 6; i++) {
			const zx = x - r * 0.5 + (i * r) / 6;
			const zy = y + r * 0.3 + (i % 2 ? -3 : 3);
			if (i === 0) ctx.moveTo(zx, zy);
			else ctx.lineTo(zx, zy);
		}
		ctx.stroke();
		ctx.restore();
	}

	function drawEnemy(e, x, y) {
		const t = time;
		const base = e.type === "brute" ? TILE * 0.46 : TILE * 0.4;
		let r = base;
		if (e.mode === "eaten") {
			drawEyes(x, y, e.dir, base * 0.9, e.i * 1.3, { pupil: 0.16 });
			return;
		}
		const inPen = e.mode === "pen";
		const bob =
			Math.sin(t * (e.type === "brute" ? 3.4 : 4.2) + e.i * 2.1) *
			(e.type === "brute" ? 2.6 : 1.8) +
			(inPen ? Math.sin(t * 4 + e.i * 1.9) * 2.6 : 0);
		y += bob;
		ctx.save();
		if (inPen) ctx.globalAlpha = 0.55;

		if (e.mode === "frightened") {
			const flash = core.surgeT < 2 && Math.floor(t * 6) % 2 === 0;
			scaredBody(x, y, base, flash);
			ctx.restore();
			return;
		}

		glowAt(x, y, base * 2.2, e.color, 0.4);
		ctx.shadowColor = e.color;
		ctx.shadowBlur = 14;
		ctx.fillStyle = e.color;

		if (e.shape === "diamond") {
			// VEX — sharp, fast, head-on: slight speed wobble + trail lines
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(Math.sin(t * 6 + e.i) * 0.1);
			ctx.beginPath();
			ctx.moveTo(0, -r * 1.12);
			ctx.lineTo(r * 0.92, 0);
			ctx.lineTo(0, r * 1.12);
			ctx.lineTo(-r * 0.92, 0);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
			if (e.mode === "active") {
				const ang = DIR_ANG[e.dir] ?? 0;
				ctx.strokeStyle = e.color;
				ctx.globalAlpha = 0.4;
				ctx.lineWidth = 2;
				for (const s of [-0.35, 0.35]) {
					ctx.beginPath();
					ctx.moveTo(x - Math.cos(ang + s) * r, y - Math.sin(ang + s) * r);
					ctx.lineTo(x - Math.cos(ang + s) * r * 2.1, y - Math.sin(ang + s) * r * 2.1);
					ctx.stroke();
				}
				ctx.globalAlpha = 1;
			}
		} else if (e.shape === "blob") {
			// KIP — soft wobbling blob that aims ahead
			ctx.beginPath();
			for (let i = 0; i <= 22; i++) {
				const a = (i / 22) * Math.PI * 2;
				const rr = r * (1 + Math.sin(a * 3 + t * 5 + e.i) * 0.09);
				const px = x + Math.cos(a) * rr;
				const py = y + Math.sin(a) * rr;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
			ctx.fill();
		} else if (e.shape === "hex") {
			// BRUTE — heavy rotating hexagon with an armour plate
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(t * 0.5 + e.i);
			ctx.beginPath();
			for (let i = 0; i < 6; i++) {
				const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
				const px = Math.cos(a) * r * 1.06;
				const py = Math.sin(a) * r * 1.06;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
			ctx.fill();
			ctx.shadowBlur = 0;
			ctx.strokeStyle = "rgba(0,0,0,0.35)";
			ctx.lineWidth = 3;
			ctx.beginPath();
			for (let i = 0; i < 6; i++) {
				const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
				const px = Math.cos(a) * r * 0.6;
				const py = Math.sin(a) * r * 0.6;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
			ctx.stroke();
			ctx.restore();
		} else if (e.shape === "tri") {
			// NOX — triangle that points where it goes, keeps its distance
			let target = e._rot ?? DIR_ANG[e.dir] ?? 0;
			if (e._rot === undefined) e._rot = target;
			let d = target - e._rot;
			while (d > Math.PI) d -= Math.PI * 2;
			while (d < -Math.PI) d += Math.PI * 2;
			e._rot += d * 0.2;
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(e._rot);
			ctx.beginPath();
			ctx.moveTo(r * 1.15, 0);
			ctx.lineTo(-r * 0.8, r * 0.85);
			ctx.lineTo(-r * 0.45, 0);
			ctx.lineTo(-r * 0.8, -r * 0.85);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		}
		ctx.shadowBlur = 0;
		ctx.restore();
		drawEyes(x, y, e.dir, base, e.i * 1.3, { eyeOff: 0.36, eyeFwd: 0.24, pupil: 0.15 });
	}

	function drawEntities() {
		// enemies first, player on top; positions interpolated between steps
		for (const e of core.enemies) {
			const s = snapE[e.i];
			const x = ix(e.x, s ? s.x : null, W) * TILE;
			const y = ix(e.y, s ? s.y : null, H) * TILE;
			drawEnemy(e, x, y);
		}
		const p = core.player;
		const px = ix(p.x, snapP ? snapP.x : null, W) * TILE;
		const py = ix(p.y, snapP ? snapP.y : null, H) * TILE;
		const moving = p.dir >= 0 && core.status === "play";
		drawGlim(px, py, p.dir, {
			moving,
			phase: time,
			surge: core.surgeT > 0,
			dash: core.dash.t > 0,
		});
	}

	// ------------------------------------------------------------------
	// Lighting overlay — darkness with holes punched around lights
	// ------------------------------------------------------------------
	function punch(lg, x, y, r, s) {
		const g = lg.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, `rgba(255,255,255,${s})`);
		g.addColorStop(0.55, `rgba(255,255,255,${s * 0.5})`);
		g.addColorStop(1, "rgba(255,255,255,0)");
		lg.fillStyle = g;
		lg.beginPath();
		lg.arc(x, y, r, 0, 7);
		lg.fill();
	}

	function drawLight() {
		const lg = lightCtx;
		lg.setTransform(1, 0, 0, 1, 0, 0);
		lg.clearRect(0, 0, W0, H0);
		lg.fillStyle = `rgba(2,4,12,${darkness})`;
		lg.fillRect(0, 0, W0, H0);
		lg.globalCompositeOperation = "destination-out";
		const p = core.player;
		const px = BOARD_X + ix(p.x, snapP ? snapP.x : null, W) * TILE;
		const py = BOARD_Y + ix(p.y, snapP ? snapP.y : null, H) * TILE;
		punch(lg, px, py, TILE * (core.dash.t > 0 ? 7.4 : 6.2), 1.0);
		for (const e of core.enemies) {
			if (e.mode === "eaten") continue;
			const s = snapE[e.i];
			const ex = BOARD_X + ix(e.x, s ? s.x : null, W) * TILE;
			const ey = BOARD_Y + ix(e.y, s ? s.y : null, H) * TILE;
			punch(lg, ex, ey, TILE * (e.mode === "frightened" ? 2.3 : 3.1), e.mode === "pen" ? 0.45 : 0.9);
		}
		for (const s of core.surges) {
			if (s.eaten) continue;
			punch(lg, BOARD_X + s.x * TILE, BOARD_Y + s.y * TILE, TILE * 2.2, 0.8);
		}
		lg.globalCompositeOperation = "source-over";
		ctx.drawImage(lightCv, 0, 0, W0, H0);
	}

	// coloured light pools drawn additively over the darkness: the GLIM casts
	// a warm pool, every hunter its own colour, surge stars gold
	function drawLightGlows() {
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		const p = core.player;
		const px = BOARD_X + ix(p.x, snapP ? snapP.x : null, W) * TILE;
		const py = BOARD_Y + ix(p.y, snapP ? snapP.y : null, H) * TILE;
		const surge = core.surgeT > 0;
		glowAt(px, py, TILE * (surge ? 4.2 : 3.4), surge ? "rgba(255,230,109,0.85)" : pal.warm, surge ? 0.3 : 0.22);
		for (const e of core.enemies) {
			if (e.mode === "eaten" || e.mode === "pen") continue;
			const s = snapE[e.i];
			const ex = BOARD_X + ix(e.x, s ? s.x : null, W) * TILE;
			const ey = BOARD_Y + ix(e.y, s ? s.y : null, H) * TILE;
			if (e.mode === "frightened") glowAt(ex, ey, TILE * 1.8, "rgba(127,156,255,0.8)", 0.18);
			else glowAt(ex, ey, TILE * 2.2, e.color, 0.24);
		}
		for (const s of core.surges) {
			if (s.eaten) continue;
			glowAt(BOARD_X + s.x * TILE, BOARD_Y + s.y * TILE, TILE * 1.9, "rgba(255,230,109,0.9)", 0.28);
		}
		ctx.restore();
	}

	// ------------------------------------------------------------------
	// HUD — big type in the side margins
	// ------------------------------------------------------------------
	function setLS(px) {
		try {
			ctx.letterSpacing = px + "px";
		} catch {
			/* older browsers */
		}
	}

	function panel(p) {
		ctx.save();
		// tinted body: the sector's own hue, dark enough that type stays
		// readable but clearly "that sector's colour", not a flat black box
		const pg = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
		pg.addColorStop(0, `hsla(${pal.hue} 42% 12% / 0.80)`);
		pg.addColorStop(1, `hsla(${pal.hue} 48% 6% / 0.84)`);
		ctx.fillStyle = pg;
		ctx.beginPath();
		ctx.roundRect(p.x, p.y, p.w, p.h, 16);
		ctx.fill();
		// a little of the sector's material inside the panel: one faint motif
		// per scene so the whole screen changes with the sector
		ctx.save();
		ctx.clip();
		ctx.lineWidth = 1;
		if (pal.scene === "grid") {
			ctx.strokeStyle = `hsla(${pal.hue} 70% 65% / 0.05)`;
			for (let x = p.x - p.h; x < p.x + p.w; x += 26) {
				ctx.beginPath();
				ctx.moveTo(x, p.y + p.h);
				ctx.lineTo(x + p.h, p.y);
				ctx.stroke();
			}
		} else if (pal.scene === "embers") {
			for (let i = 0; i < 26; i++) {
				const rx = p.x + ((i * 73) % p.w),
					ry2 = p.y + ((i * 137) % p.h);
				ctx.fillStyle = `hsla(${28 + (i % 14)} 95% 60% / ${0.03 + (i % 5) * 0.012})`;
				ctx.fillRect(rx, ry2, 2, 2);
			}
		} else if (pal.scene === "spores") {
			for (let i = 0; i < 22; i++) {
				const rx = p.x + ((i * 91) % p.w),
					ry2 = p.y + ((i * 57) % p.h);
				ctx.fillStyle = `hsla(${pal.hue} 70% 60% / ${0.03 + (i % 4) * 0.012})`;
				ctx.beginPath();
				ctx.arc(rx, ry2, 1.6 + (i % 3), 0, 7);
				ctx.fill();
			}
		} else if (pal.scene === "stars") {
			for (let i = 0; i < 30; i++) {
				const rx = p.x + ((i * 67) % p.w),
					ry2 = p.y + ((i * 113) % p.h);
				ctx.fillStyle = `hsla(${pal.hue} 80% 78% / ${0.04 + (i % 6) * 0.012})`;
				ctx.fillRect(rx, ry2, 1.6, 1.6);
			}
		} else {
			// circuit traces
			ctx.strokeStyle = `hsla(${pal.hue} 80% 62% / 0.06)`;
			for (let y = p.y + 24; y < p.y + p.h; y += 46) {
				ctx.beginPath();
				ctx.moveTo(p.x + 10, y);
				ctx.lineTo(p.x + p.w * 0.4, y);
				ctx.lineTo(p.x + p.w * 0.4 + 18, y + 18);
				ctx.lineTo(p.x + p.w - 10, y + 18);
				ctx.stroke();
			}
		}
		ctx.restore();
		// tinted double frame: soft outer, hot inner hairline
		ctx.strokeStyle = `hsla(${pal.hue} 75% 60% / 0.38)`;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.roundRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2, 15);
		ctx.stroke();
		ctx.strokeStyle = `hsla(${pal.hue} 90% 78% / 0.14)`;
		ctx.lineWidth = 5;
		ctx.beginPath();
		ctx.roundRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8, 12);
		ctx.stroke();
		// accent bar on the board-facing edge
		ctx.fillStyle = pal.rim;
		ctx.globalAlpha = 0.55;
		const ax = p.x === PANEL_L.x ? p.x + p.w - 3 : p.x + 1;
		ctx.fillRect(ax, p.y + 18, 2, p.h - 36);
		ctx.restore();
	}

	function label(text, x, y, align = "left", color = pal.hudDim) {
		ctx.font = F_LABEL;
		ctx.textAlign = align;
		setLS(3);
		ctx.fillStyle = color;
		ctx.fillText(text, x, y);
		setLS(0);
	}

	// fitText: shrink the font size until the string fits maxW, so long panel
	// lines can never run into the panel edge at any wording or window size
	function fitText(text, x, y, maxW, fontStr, color, ls = 0, align = "left") {
		let size = parseInt(fontStr.match(/(\d+)px/)[1], 10);
		ctx.textAlign = align;
		ctx.fillStyle = color;
		for (;;) {
			ctx.font = fontStr.replace(/\d+px/, size + "px");
			setLS(ls);
			if (ctx.measureText(text).width <= maxW || size <= 12) break;
			size--;
		}
		ctx.fillText(text, x, y);
		setLS(0);
	}

	function meter(x, y, w, h, frac, col, glowFull = false) {
		frac = clamp(frac, 0, 1);
		ctx.fillStyle = "rgba(255,255,255,0.08)";
		ctx.beginPath();
		ctx.roundRect(x, y, w, h, h / 2);
		ctx.fill();
		if (frac > 0.01) {
			ctx.save();
			if (glowFull && frac >= 1) {
				ctx.shadowColor = col;
				ctx.shadowBlur = 12 + Math.sin(time * 6) * 5;
			}
			const gr = ctx.createLinearGradient(x, y, x + w * frac, y);
			gr.addColorStop(0, col);
			gr.addColorStop(1, "#ffffff");
			ctx.fillStyle = gr;
			ctx.beginPath();
			ctx.roundRect(x, y, Math.max(h, w * frac), h, h / 2);
			ctx.fill();
			ctx.restore();
		}
		ctx.strokeStyle = "rgba(255,255,255,0.18)";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.roundRect(x, y, w, h, h / 2);
		ctx.stroke();
	}

	function hunterStatus(e) {
		switch (e.mode) {
			case "pen":
				return ["IN THE PEN", "rgba(200,210,235,0.5)"];
			case "active":
				return core.huntNow
					? ["HUNTING YOU", e.color]
					: ["PATROLLING", "rgba(200,210,235,0.75)"];
			case "frightened":
				return ["PANICKING", "#9fb4ff"];
			case "eaten":
				return ["REGROUPING", "rgba(200,210,235,0.4)"];
		}
		return ["", "#fff"];
	}

	function drawHUD() {
		const m = core.meta;
		// ---------------- left panel
		panel(PANEL_L);
		const LX = PANEL_L.x + 30;
		const LW = PANEL_L.w - 60;
		label(`SECTOR ${core.level + 1} / ${MAZES.length}`, LX, PANEL_L.y + 52);
		ctx.font = F_NAME;
		ctx.textAlign = "left";
		let nameSize = 33;
		while (nameSize > 22 && ctx.measureText(m.name).width > LW) {
			nameSize--;
			ctx.font = `800 ${nameSize}px 'Arial Black', 'Segoe UI', sans-serif`;
		}
		ctx.fillStyle = pal.hud;
		ctx.shadowColor = pal.rim;
		ctx.shadowBlur = 14;
		ctx.fillText(m.name, LX, PANEL_L.y + 96);
		ctx.shadowBlur = 0;

		label("SCORE", LX, PANEL_L.y + 156);
		ctx.font = F_NUM;
		ctx.fillStyle = "#fff";
		ctx.shadowColor = pal.rim;
		ctx.shadowBlur = 16;
		ctx.fillText(String(core.score).padStart(6, "0"), LX, PANEL_L.y + 208);
		ctx.shadowBlur = 0;

		label("HI-SCORE", LX, PANEL_L.y + 254);
		ctx.font = F_NUM_M;
		ctx.fillStyle = "rgba(230,238,255,0.85)";
		ctx.fillText(String(Math.max(hiScore, core.score)).padStart(6, "0"), LX, PANEL_L.y + 288);

		// lives
		label("GLIMS", LX, PANEL_L.y + 340);
		for (let i = 0; i < core.lives; i++) {
			const lx = LX + 12 + i * 30;
			const ly = PANEL_L.y + 368;
			glowAt(lx, ly, 14, "rgba(65,232,255,0.6)", 0.5);
			ctx.fillStyle = "#41e8ff";
			ctx.beginPath();
			ctx.arc(lx, ly, 9, 0, 7);
			ctx.fill();
		}

		// progress
		const eaten = core.dotsTotal - core.dotsLeft;
		const prog = core.dotsTotal ? eaten / core.dotsTotal : 0;
		label("SECTOR PROGRESS", LX, PANEL_L.y + 440);
		meter(LX, PANEL_L.y + 454, LW, 18, prog, pal.rim);
		ctx.font = F_NUM_S;
		ctx.textAlign = "left";
		ctx.fillStyle = "rgba(220,230,250,0.8)";
		ctx.fillText(`${eaten} / ${core.dotsTotal} motes`, LX, PANEL_L.y + 498);
		ctx.textAlign = "right";
		ctx.fillStyle = pal.hud;
		ctx.fillText(`${Math.round(prog * 100)}%`, LX + LW, PANEL_L.y + 498);

		// dash
		const charge = clamp(core.dash.charge, 0, 1);
		const ready = charge >= 1;
		label("DASH", LX, PANEL_L.y + 556);
		ctx.font = F_NUM_S;
		ctx.textAlign = "right";
		ctx.fillStyle = ready ? pal.core : "rgba(220,230,250,0.6)";
		ctx.fillText(ready ? "READY" : `${Math.round(charge * 100)}%`, LX + LW, PANEL_L.y + 556);
		meter(LX, PANEL_L.y + 570, LW, 18, charge, ready ? "#ffe66d" : pal.accent, true);
		fitText("SHIFT / X / RB — PHASE DASH", LX, PANEL_L.y + 614, LW, F_LABEL, "rgba(200,210,235,0.5)", 2);

		// mercy
		if (core.mercyMul < 1) {
			const pct = Math.round((1 - core.mercyMul) * 100);
			label("MERCY PROTOCOL", LX, PANEL_L.y + 664, "left", "rgba(124,255,79,0.8)");
			ctx.font = F_NUM_S;
			ctx.fillStyle = "rgba(124,255,79,0.9)";
			ctx.fillText(`hunters ${pct}% slower (${core.deathsHere}/3)`, LX, PANEL_L.y + 692);
		}

		// pack intel: who is who, in one line each
		label("PACK INTEL", LX, PANEL_L.y + 724);
		HUNTER_DEFS.forEach((d, i) => {
			const iy = PANEL_L.y + 756 + i * 50;
			ctx.save();
			ctx.fillStyle = d.color;
			ctx.shadowColor = d.color;
			ctx.shadowBlur = 6;
			ctx.beginPath();
			ctx.arc(LX + 8, iy - 6, 6, 0, 7);
			ctx.fill();
			ctx.restore();
			ctx.font = "800 19px 'Segoe UI', system-ui, sans-serif";
			ctx.textAlign = "left";
			ctx.fillStyle = d.color;
			ctx.fillText(d.name, LX + 24, iy);
			fitText(d.blurb.toUpperCase(), LX + 24, iy + 20, PANEL_L.w - 84, F_LABEL, "rgba(200,210,235,0.55)", 1);
		});

		// ---------------- right panel
		panel(PANEL_R);
		const RX = PANEL_R.x + 30;
		label("THE HUNTERS", RX, PANEL_R.y + 52);
		core.enemies.forEach((e, i) => {
			const ry = PANEL_R.y + 100 + i * 84;
			const px0 = RX + 22;
			const py0 = ry + 10;
			// live portrait: body + eyes that track the player
			ctx.save();
			ctx.translate(px0, py0 + Math.sin(time * 3.6 + i * 2.1) * 1.6);
			ctx.fillStyle = e.color;
			ctx.shadowColor = e.color;
			ctx.shadowBlur = e.mode === "active" ? 14 : 6;
			ctx.beginPath();
			if (e.shape === "diamond") {
				ctx.moveTo(0, -15);
				ctx.lineTo(12, 0);
				ctx.lineTo(0, 15);
				ctx.lineTo(-12, 0);
			} else if (e.shape === "blob") {
				ctx.arc(0, 0, 14, 0, 7);
			} else if (e.shape === "hex") {
				for (let k = 0; k < 6; k++) {
					const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
					if (k === 0) ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15);
					else ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
				}
			} else {
				ctx.moveTo(15, 0);
				ctx.lineTo(-11, 11);
				ctx.lineTo(-7, 0);
				ctx.lineTo(-11, -11);
			}
			ctx.closePath();
			ctx.fill();
			ctx.shadowBlur = 0;
			// eyes look toward the player
			const dd = tileDist(e, core.player) || 1;
			let ex = clamp((core.player.x - e.x) / dd, -1, 1) * 2.6;
			let ey = clamp((core.player.y - e.y) / dd, -1, 1) * 2.6;
			ctx.fillStyle = "#fff";
			ctx.beginPath();
			ctx.arc(-4.5 + ex, -2 + ey, 3.4, 0, 7);
			ctx.arc(4.5 + ex, -2 + ey, 3.4, 0, 7);
			ctx.fill();
			ctx.fillStyle = "#0a0e1a";
			ctx.beginPath();
			ctx.arc(-4.5 + ex * 1.3, -2 + ey * 1.3, 1.5, 0, 7);
			ctx.arc(4.5 + ex * 1.3, -2 + ey * 1.3, 1.5, 0, 7);
			ctx.fill();
			ctx.restore();
			ctx.font = "800 25px 'Segoe UI', system-ui, sans-serif";
			ctx.textAlign = "left";
			ctx.fillStyle = "#eef2ff";
			ctx.fillText(e.name, RX + 52, ry + 6);
			const [st, sc] = hunterStatus(e);
			ctx.font = F_LABEL;
			setLS(2);
			ctx.fillStyle = sc;
			ctx.fillText(st, RX + 52, ry + 30);
			setLS(0);
			// live distance readout
			ctx.font = F_NUM_S;
			ctx.textAlign = "right";
			ctx.fillStyle = "rgba(200,210,235,0.45)";
			ctx.fillText(`${tileDist(e, core.player).toFixed(1)}t`, RX + PANEL_R.w - 60, ry + 18);
			ctx.textAlign = "left";
			// proximity pulse: hunters close by throb
			if (e.mode === "active") {
				const d = tileDist(e, core.player);
				if (d < 4.5) {
					ctx.save();
					ctx.globalAlpha = 0.35 + 0.3 * Math.sin(time * 8);
					ctx.strokeStyle = e.color;
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.arc(px0, py0, 22, 0, 7);
					ctx.stroke();
					ctx.restore();
				}
			}
		});

		// pack phase
		const py = PANEL_R.y + 430;
		ctx.strokeStyle = "rgba(255,255,255,0.12)";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(RX, py - 24);
		ctx.lineTo(RX + PANEL_R.w - 60, py - 24);
		ctx.stroke();
		label("PACK MODE", RX, py);
		ctx.font = "800 26px 'Segoe UI', system-ui, sans-serif";
		ctx.fillStyle = core.huntNow ? "#ff6b8d" : "#8fe8ff";
		if (phaseFlashT > 0) {
			ctx.shadowColor = ctx.fillStyle;
			ctx.shadowBlur = 16 * phaseFlashT;
		}
		ctx.fillText(core.huntNow ? "HUNTING" : "SCATTERING", RX, py + 34);
		ctx.shadowBlur = 0;

		// sector scan (iter-5 review): the band between PACK MODE and TIME
		// used to sit empty. It now carries a live mini-map of the current
		// sector — walls, remaining motes, twinkling surge stars and player /
		// hunter blips — with the sector identity beside it. During a surge
		// the side column becomes the surge readout, so the band is never
		// dead and the layout never jumps.
		const scanY = PANEL_R.y + 506;
		const scanSc = 5.0;
		const scanW = W * scanSc; // 105 px, square like the sector preview
		const colX = RX + scanW + 22;
		const colW = RX + PANEL_R.w - 60 - colX;
		label("SECTOR SCAN", RX, PANEL_R.y + 492);
		const scanOutline = m.outline || m.grid;
		for (let gy = 0; gy < H; gy++)
			for (let gx = 0; gx < W; gx++) {
				const ch = scanOutline[gy][gx];
				if (ch === "#") {
					ctx.fillStyle = `hsla(${m.hue} 65% 44% / 0.8)`;
					ctx.fillRect(RX + gx * scanSc, scanY + gy * scanSc, scanSc, scanSc);
				} else if (ch === ".") {
					ctx.fillStyle = `hsla(${m.hue} 40% 16% / 0.65)`;
					ctx.fillRect(RX + gx * scanSc, scanY + gy * scanSc, scanSc - 0.7, scanSc - 0.7);
				}
			}
		// remaining motes
		ctx.fillStyle = "rgba(255,255,255,0.45)";
		for (const k of core.dots) {
			const [dx2, dy2] = k.split(",").map(Number);
			ctx.fillRect(RX + dx2 * scanSc + 1.6, scanY + dy2 * scanSc + 1.6, 1.8, 1.8);
		}
		// surge stars twinkle gold
		for (const [sx2, sy2] of m.surges) {
			const tw = 0.6 + 0.4 * Math.sin(time * 5 + sx2 + sy2);
			ctx.fillStyle = `rgba(255,230,109,${tw.toFixed(3)})`;
			ctx.fillRect(RX + sx2 * scanSc + 0.8, scanY + sy2 * scanSc + 0.8, 3.4, 3.4);
		}
		// hunter blips in their own colour
		core.enemies.forEach((e) => {
			if (e.mode === "eaten") return;
			ctx.fillStyle = e.mode === "frightened" ? "#9fb4ff" : e.color;
			ctx.beginPath();
			ctx.arc(RX + e.x * scanSc + scanSc / 2, scanY + e.y * scanSc + scanSc / 2, 2.6, 0, 7);
			ctx.fill();
		});
		// player blip
		const plx = RX + core.player.x * scanSc + scanSc / 2;
		const ply = scanY + core.player.y * scanSc + scanSc / 2;
		glowAt(plx, ply, 8, "rgba(65,232,255,0.8)", 0.5);
		ctx.fillStyle = "#fff";
		ctx.beginPath();
		ctx.arc(plx, ply, 2.8, 0, 7);
		ctx.fill();
		ctx.strokeStyle = "rgba(255,255,255,0.14)";
		ctx.lineWidth = 1;
		ctx.strokeRect(RX - 3.5, scanY - 3.5, scanW + 7, scanW + 7);

		if (core.surgeT > 0) {
			// surge readout in the side column
			label("SURGE ACTIVE", colX, scanY + 16, "left", "#ffe66d");
			meter(colX, scanY + 28, colW, 12, core.surgeT / core.surgeMax, "#ffe66d");
			ctx.font = F_NUM_S;
			ctx.textAlign = "left";
			ctx.fillStyle = "#ffe66d";
			ctx.fillText(`${core.surgeT.toFixed(1)}s`, colX, scanY + 64);
			if (core.combo > 0) {
				ctx.textAlign = "right";
				ctx.fillStyle = "#fff";
				ctx.fillText(`CHAIN ×${core.combo}`, colX + colW, scanY + 64);
			}
			fitText(
				"HUNTERS FLEE — EAT THEM FOR CHAINS",
				colX,
				scanY + 92,
				colW,
				"600 15px 'Segoe UI', sans-serif",
				"rgba(255,230,109,0.6)",
				1
			);
		} else {
			// sector identity beside the map
			fitText(
				m.name.toUpperCase(),
				colX,
				scanY + 26,
				colW,
				"800 21px 'Segoe UI', system-ui, sans-serif",
				`hsl(${m.hue} 85% 70%)`,
				1
			);
			fitText(
				`SECTOR ${core.level + 1} OF ${MAZES.length} — ${m.scene.toUpperCase()}`,
				colX,
				scanY + 56,
				colW,
				"600 16px 'Segoe UI', sans-serif",
				"rgba(200,210,235,0.55)",
				1
			);
			fitText(
				`WRAP TUNNELS · ${m.tunnelRows.map((r) => "ROW " + r).join(" + ")}`,
				colX,
				scanY + 84,
				colW,
				"600 16px 'Segoe UI', sans-serif",
				"rgba(200,210,235,0.55)",
				1
			);
		}

		// run stats
		const mm = Math.floor(core.stats.time / 60);
		const ss = Math.floor(core.stats.time % 60);
		label("TIME", RX, PANEL_R.y + 636);
		label("DEATHS", RX, PANEL_R.y + 672);
		label("SURGES", RX, PANEL_R.y + 708);
		ctx.font = F_NUM_S;
		ctx.textAlign = "right";
		ctx.fillStyle = "rgba(220,230,250,0.8)";
		ctx.fillText(`${mm}:${String(ss).padStart(2, "0")}`, RX + PANEL_R.w - 60, PANEL_R.y + 636);
		ctx.fillText(String(core.stats.deaths), RX + PANEL_R.w - 60, PANEL_R.y + 672);
		ctx.fillText(String(core.stats.surges), RX + PANEL_R.w - 60, PANEL_R.y + 708);

		// next-sector preview: the silhouette of where you're headed
		const nxy = PANEL_R.y + 730;
		const next = MAZES[core.level + 1];
		label(next ? "NEXT SECTOR" : "FINAL SECTOR", RX, nxy);
		if (next) {
			ctx.font = "800 22px 'Segoe UI', system-ui, sans-serif";
			ctx.textAlign = "left";
			ctx.fillStyle = `hsl(${next.hue} 85% 70%)`;
			ctx.fillText(next.name, RX, nxy + 28);
			const sc = 4.4;
			const ox = RX + (PANEL_R.w - 60 - W * sc) / 2;
			const oy = nxy + 44;
			const outline = next.outline || next.grid;
			for (let gy = 0; gy < H; gy++)
				for (let gx = 0; gx < W; gx++) {
					const ch = outline[gy][gx];
					if (ch === "#") {
						ctx.fillStyle = `hsla(${next.hue} 70% 46% / 0.75)`;
						ctx.fillRect(ox + gx * sc, oy + gy * sc, sc, sc);
					} else if (ch === ".") {
						ctx.fillStyle = `hsla(${next.hue} 40% 20% / 0.5)`;
						ctx.fillRect(ox + gx * sc, oy + gy * sc, sc - 0.6, sc - 0.6);
					}
				}
			fitText(
				`SECTOR ${core.level + 2} OF ${MAZES.length} — ${next.scene.toUpperCase()}`,
				RX,
				oy + W * sc + 26,
				PANEL_R.w - 60,
				F_LABEL,
				"rgba(200,210,235,0.5)",
				2,
			);
		} else {
			ctx.font = F_LABEL;
			ctx.textAlign = "left";
			setLS(2);
			ctx.fillStyle = "rgba(255,230,109,0.75)";
			ctx.fillText("CLOSE THE LOOP — SURVIVE", RX, nxy + 30);
			setLS(0);
		}

		// hints
		ctx.font = F_LABEL;
		ctx.textAlign = "left";
		setLS(2);
		ctx.fillStyle = "rgba(200,210,235,0.4)";
		ctx.fillText("START — PAUSE", RX, PANEL_R.y + PANEL_L.h - 52);
		ctx.fillText("M — SOUND", RX, PANEL_R.y + PANEL_L.h - 26);
		setLS(0);
	}

	function tileDist(a, b) {
		let dx = Math.abs(a.x - b.x);
		if (dx > W / 2) dx = W - dx;
		const dy = Math.abs(a.y - b.y);
		return Math.hypot(dx, dy);
	}

	// ------------------------------------------------------------------
	// Screens
	// ------------------------------------------------------------------
	let menuIdx = 0;
	const MENU_ITEMS = ["START RUN", "HOW TO PLAY", "SETTINGS", "SOUND: ON"];
	let setIdx = 0;
	const SET_ITEMS = ["MUSIC", "SFX", "SOUND", "BACK"];

	function startGame() {
		core = new Core(MAZES);
		const evs = core.newGame();
		const m = /sector=(\d+)/.exec(location.hash || "");
		if (m) {
			core.level = clamp(parseInt(m[1], 10) - 1, 0, MAZES.length - 1);
			core.loadLevel(core.level);
			core.status = "ready";
			core.readyT = 2.2;
			core.readyTotal = 2.2;
		}
		handleEvents(evs);
		if (m) buildLevelFx();
		// hash-gated juice hooks for screenshotting staged moments
		const DBGH = location.hash || "";
		if (/stagedclear/.test(DBGH)) {
			core.status = "clear";
			core.clearT = 2.4;
			core.clearBonus = 250 * (core.level + 1);
			core.score += core.clearBonus;
		} else if (/deathon/.test(DBGH)) {
			core.__deathon = true;
		}
		screen = "game";
		paused = false;
		AudioSys.setDuck(false);
	}

	function quitToTitle() {
		fadeTo(() => {
			core = null;
			screen = "title";
			paused = false;
			menuIdx = 0;
			pal = makePalette(195, "stars");
			sceneLayer = buildSceneLayer(pal, "stars");
			mazeLayer = null;
			buildAttract();
			AudioSys.setMaze(0);
			AudioSys.setProximity(0);
			AudioSys.setIntense(false);
		});
	}

	function saveHi() {
		if (core && core.score > hiScore) {
			hiScore = core.score;
			try {
				localStorage.setItem("glimmerloop_hi", String(hiScore));
			} catch {
				/* private mode */
			}
			return true;
		}
		return false;
	}

	function pauseIfPlaying() {
		if (screen === "game" && core && !paused && core.status !== "gameover" && core.status !== "victory") {
			paused = true;
			AudioSys.setDuck(true);
		}
	}
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) pauseIfPlaying();
	});
	window.addEventListener("blur", pauseIfPlaying);

	// ------------------------------------------------------------------
	// Core events -> sound + juice
	// ------------------------------------------------------------------
	function handleEvents(evs) {
		for (const ev of evs) {
			switch (ev.t) {
				case "level":
					buildLevelFx();
					break;
				case "munch":
					AudioSys.sfx.eat(eatRun++);
					burst(ev.x * TILE + TILE / 2, ev.y * TILE + TILE / 2, 6, pal.dot, 120, 0.45);
					// floating score number: every third mote, small and brief
					if (eatRun % 3 === 0)
						popup(ev.x * TILE + TILE / 2, ev.y * TILE, "+10", pal.dot, 15);
					break;
				case "surge":
					AudioSys.sfx.surge();
					AudioSys.setIntense(true);
					eatRun = 0;
					popup(BOARD / 2, BOARD / 2 - 40, "SURGE!", "#ffe66d", 34);
					burst(BOARD / 2, BOARD / 2, 26, "#ffe66d", 240, 0.8);
					shake(6, 0.3);
					break;
				case "surgeEnd":
					AudioSys.setIntense(false);
					break;
				case "devour":
					AudioSys.sfx.munch(ev.chain);
					hitstop = 0.09;
					shake(7, 0.35);
					popup(ev.x * TILE, ev.y * TILE, `+${ev.pts}`, "#ffe66d", 26);
					burst(ev.x * TILE, ev.y * TILE, 18, "#ff2d78", 220, 0.7);
					break;
				case "death":
					AudioSys.sfx.death();
					eatRun = 0;
					deathSlowT = 0.55;
					shake(10, 0.5);
					glitchT = 0.5;
					burst(BOARD / 2, BOARD / 2, 34, "#41e8ff", 260, 0.9);
					if (ev.mercy && ev.mercy < 1) {
						const pct = Math.round((1 - ev.mercy) * 100);
						popup(BOARD / 2, BOARD / 2 + 46, `MERCY — PACK ${pct}% SLOWER`, "#7cff4f", 20);
					}
					break;
				case "dash":
					AudioSys.sfx.dash();
					break;
				case "slip":
					AudioSys.sfx.slip();
					popup(ev.x * TILE, ev.y * TILE, "SLIP!", "#9fe8ff", 20);
					burst(ev.x * TILE, ev.y * TILE, 10, "#9fe8ff", 160, 0.5);
					break;
				case "release":
					AudioSys.sfx.release();
					break;
				case "phase":
					phaseFlashT = 0.8;
					AudioSys.sfx.release();
					break;
				case "go":
					goT = 0.8;
					break;
				case "respawn":
					eatRun = 0;
					break;
				case "extra":
					AudioSys.sfx.extra();
					popup(BOARD / 2, BOARD / 2, "EXTRA GLIM!", "#7cff4f", 30);
					break;
				case "clear":
					AudioSys.sfx.clear();
					saveHi();
					// staged clear lives in the draw pass: maze flashes, the
					// bonus counts up, then the board fades into the next sector
					break;
				case "gameover":
					AudioSys.sfx.gameover();
					endRunFlags.newHi = saveHi();
					break;
				case "victory":
					AudioSys.sfx.victory();
					endRunFlags.newHi = saveHi();
					break;
			}
		}
	}

	// ------------------------------------------------------------------
	// Update — menus, transitions, fx, audio reaction (real-time dt)
	// ------------------------------------------------------------------
	function updateUI(dt, inp) {
		if (inp.Se) {
			AudioSys.toggleMute();
			toast(AudioSys.isMuted() ? "SOUND MUTED" : "SOUND ON");
		}

		// transitions
		if (trans) {
			trans.t += dt;
			if (trans.phase === "out" && trans.t >= trans.dur) {
				trans.cb();
				trans.phase = "in";
				trans.t = 0;
			} else if (trans.phase === "in" && trans.t >= trans.dur) {
				trans = null;
			}
		}

		if (toastT > 0) toastT -= dt;
		if (shakeT > 0) shakeT -= dt;
		if (glitchT > 0) glitchT -= dt;
		if (goT > 0) goT -= dt;
		if (phaseFlashT > 0) phaseFlashT -= dt;

		// fx particles / popups / trail
		for (let i = parts.length - 1; i >= 0; i--) {
			const p = parts[i];
			p.life -= dt;
			if (!p.ring) {
				p.x += p.vx * dt;
				p.y += p.vy * dt;
				p.vx *= 0.92;
				p.vy *= 0.92;
			}
			if (p.life <= 0) parts.splice(i, 1);
		}
		for (let i = popups.length - 1; i >= 0; i--) {
			const p = popups[i];
			p.life -= dt;
			p.y -= 34 * dt;
			if (p.life <= 0) popups.splice(i, 1);
		}
		updateSceneFx(dt);

		// screen routing
		if (screen === "boot") {
			if (inp.any && !trans) {
				AudioSys.ensure();
				fadeTo(() => {
					screen = "title";
					pal = makePalette(195, "stars");
					sceneLayer = buildSceneLayer(pal, "stars");
					buildAttract();
				});
			}
			return;
		}

		if (screen === "title") {
			updateAttract(dt);
			if (inp.vEdge) {
				menuIdx = (menuIdx + inp.vEdge + MENU_ITEMS.length) % MENU_ITEMS.length;
				AudioSys.sfx.uiMove();
			}
			if (inp.A) {
				AudioSys.sfx.uiOk();
				if (menuIdx === 0) fadeTo(startGame);
				else if (menuIdx === 1) {
					screen = "howto";
					menuIdx = 0;
				} else if (menuIdx === 2) {
					screen = "settings";
					setIdx = 0;
				} else {
					AudioSys.toggleMute();
				}
			}
			return;
		}

		if (screen === "howto" || screen === "settings") {
			if (inp.Bk || inp.St) {
				AudioSys.sfx.uiBack();
				screen = "title";
			} else if (screen === "howto") {
				if (inp.A) AudioSys.sfx.uiOk();
			} else {
				if (inp.vEdge) {
					setIdx = (setIdx + inp.vEdge + SET_ITEMS.length) % SET_ITEMS.length;
					AudioSys.sfx.uiMove();
				}
				if (inp.hEdge) {
					if (setIdx === 0) {
						AudioSys.setMusicVol(AudioSys.getMusicVol() + inp.hEdge * 0.05);
						AudioSys.sfx.uiMove();
					} else if (setIdx === 1) {
						AudioSys.setSfxVol(AudioSys.getSfxVol() + inp.hEdge * 0.05);
						AudioSys.sfx.uiMove();
					}
				}
				if (inp.A) {
					if (setIdx === 2) {
						AudioSys.toggleMute();
						AudioSys.sfx.uiOk();
					} else if (setIdx === 3) {
						AudioSys.sfx.uiBack();
						screen = "title";
					} else {
						AudioSys.sfx.uiOk();
					}
				}
			}
			return;
		}

		// ---- game screen
		if (!core) return;

		// pause / resume
		if (inp.St && core.status !== "gameover" && core.status !== "victory") {
			paused = !paused;
			pauseToggledAt = time;
			AudioSys.setDuck(paused);
			AudioSys.sfx.uiMove();
		}
		if (paused) {
			// B leaves to the title — but not the same press that paused us
			if (inp.Bk && time - pauseToggledAt > 0.3) {
				AudioSys.sfx.uiBack();
				quitToTitle();
			}
			return;
		}

		// end screens
		if (core.status === "gameover" || core.status === "victory") {
			if (inp.A || inp.Bk) {
				AudioSys.sfx.uiOk();
				quitToTitle();
			} else if (inp.St) {
				AudioSys.sfx.uiOk();
				fadeTo(startGame);
			}
			return;
		}

		// audio reaction: proximity of hunters + surge intensity
		let nearest = 99;
		if (core.status === "play")
			for (const e of core.enemies) {
				if (e.mode !== "active") continue;
				nearest = Math.min(nearest, tileDist(e, core.player));
			}
		const target = core.status === "play" ? clamp((6.5 - nearest) / 5, 0, 1) : 0;
		proxSmooth += (target - proxSmooth) * Math.min(1, dt * 4);
		AudioSys.setProximity(proxSmooth);
		AudioSys.setIntense(core.surgeT > 0);

		// dash is a per-frame edge, applied before stepping
		if (inp.dash && core.status === "play") core.requestDash();

		// darkness mood
		let dTarget = 0.32;
		if (core.surgeT > 0) dTarget = 0.2;
		if (core.status === "dying") dTarget = 0.5;
		if (core.status === "ready") dTarget = 0.26;
		darkness += (dTarget - darkness) * Math.min(1, dt * 3);

		// player trail while moving
		if (core.status === "play" && core.player.dir >= 0) {
			const p = core.player;
			trail.push({
				x: ix(p.x, snapP ? snapP.x : null, W) * TILE,
				y: ix(p.y, snapP ? snapP.y : null, H) * TILE,
				life: 0.3,
				max: 0.3,
				surge: core.surgeT > 0,
			});
			if (trail.length > 40) trail.shift();
		}
		for (let i = trail.length - 1; i >= 0; i--) {
			trail[i].life -= dt;
			if (trail[i].life <= 0) trail.splice(i, 1);
		}
	}

	// ------------------------------------------------------------------
	// Render helpers
	// ------------------------------------------------------------------
	function drawDots() {
		const pulse = 0.92 + 0.08 * Math.sin(time * 5);
		ctx.save();
		ctx.globalAlpha = pulse;
		for (const k of core.dots.keys()) {
			const [x, y] = k.split(",").map(Number);
			ctx.drawImage(dotSprite, x * TILE + TILE / 2 - 17, y * TILE + TILE / 2 - 17, 34, 34);
		}
		ctx.restore();
	}

	function drawSurges() {
		for (const s of core.surges) {
			if (s.eaten) continue;
			const cx = s.x * TILE + TILE / 2;
			const cy = s.y * TILE + TILE / 2;
			const r = TILE * 0.42 * (1 + 0.16 * Math.sin(time * 6));
			glowAt(cx, cy, r * 2.8, "rgba(255,230,109,0.75)", 0.75);
			// expanding pulse ring — the power star breathes
			const rp = (time * 0.8) % 1;
			ctx.save();
			ctx.strokeStyle = `rgba(255,230,109,${0.45 * (1 - rp)})`;
			ctx.lineWidth = 2.5;
			ctx.beginPath();
			ctx.arc(cx, cy, r * (1.3 + rp * 1.7), 0, 7);
			ctx.stroke();
			ctx.restore();
			ctx.save();
			ctx.translate(cx, cy);
			ctx.rotate(time * 1.6);
			ctx.fillStyle = "#ffe66d";
			ctx.shadowColor = "#ffe66d";
			ctx.shadowBlur = 16;
			ctx.beginPath();
			for (let i = 0; i < 10; i++) {
				const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
				const rr = i % 2 ? r * 0.45 : r;
				if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
				else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
			}
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		}
	}

	function drawParticles() {
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		for (const p of parts) {
			const a = clamp(p.life / p.max, 0, 1);
			if (p.ring) {
				ctx.globalAlpha = a * 0.8;
				ctx.strokeStyle = p.color;
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.arc(p.x, p.y, p.size * (1.6 - a), 0, 7);
				ctx.stroke();
			} else {
				ctx.globalAlpha = a;
				ctx.fillStyle = p.color;
				ctx.beginPath();
				ctx.arc(p.x, p.y, p.size * a + 0.4, 0, 7);
				ctx.fill();
			}
		}
		// player trail
		for (const t of trail) {
			const a = clamp(t.life / t.max, 0, 1);
			ctx.globalAlpha = a * 0.4;
			ctx.fillStyle = t.surge ? "#ffe66d" : "#41e8ff";
			ctx.beginPath();
			ctx.arc(t.x, t.y, TILE * 0.3 * a, 0, 7);
			ctx.fill();
		}
		ctx.restore();
	}

	function drawPopups() {
		ctx.save();
		ctx.textAlign = "center";
		for (const p of popups) {
			const a = clamp(p.life / p.max, 0, 1);
			ctx.globalAlpha = a;
			ctx.font = `800 ${p.size}px ${MONO}`;
			ctx.fillStyle = p.color;
			ctx.shadowColor = p.color;
			ctx.shadowBlur = 12;
			ctx.fillText(p.text, p.x, p.y);
		}
		ctx.restore();
	}

	function drawBoard() {
		ctx.save();
		let sx = 0;
		let sy = 0;
		if (shakeT > 0) {
			sx = (Math.random() - 0.5) * shakeMag * shakeT * 3;
			sy = (Math.random() - 0.5) * shakeMag * shakeT * 3;
		} else {
			shakeMag = 0;
		}
		ctx.translate(BOARD_X + sx, BOARD_Y + sy);
		if (mazeLayer) ctx.drawImage(mazeLayer, 0, 0);
		drawDots();
		drawSurges();
		drawEntities();
		drawParticles();
		drawPopups();
		ctx.restore();
	}

	function centerText(text, y, font, color, glow = 0, ls = 0) {
		ctx.font = font;
		ctx.textAlign = "center";
		setLS(ls);
		ctx.fillStyle = color;
		if (glow) {
			ctx.shadowColor = color;
			ctx.shadowBlur = glow;
		}
		ctx.fillText(text, W0 / 2, y);
		ctx.shadowBlur = 0;
		setLS(0);
	}

	function drawOverlays() {
		// ready card — iter-5 review: the banner no longer floats half-
		// transparent over the pen and maze. It sits on a solid dark plate
		// (same style as the title menu plate) with a rim accent, pops in
		// with a quick scale, and fades out cleanly as the phase ends.
		if (core.status === "ready") {
			const fade = clamp(core.readyT / 0.45, 0, 1);
			ctx.fillStyle = `rgba(2,4,10,${(0.62 * fade).toFixed(3)})`;
			ctx.fillRect(BOARD_X - 20, BOARD_Y - 20, BOARD + 40, BOARD + 40);
			if (fade > 0.01) {
				const cx = W0 / 2;
				const cy = BOARD_Y + BOARD / 2 + 15;
				const pw = 900;
				const ph = 250;
				// pop-in: 0.94 -> 1 over the first 0.25 s of the phase
				const k = clamp((core.readyTotal - core.readyT) / 0.25, 0, 1);
				const sc = 0.94 + 0.06 * (1 - Math.pow(1 - k, 3));
				ctx.save();
				ctx.translate(cx, cy);
				ctx.scale(sc, sc);
				ctx.globalAlpha = fade;
				ctx.fillStyle = "rgba(4,7,16,0.94)";
				ctx.beginPath();
				ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 18);
				ctx.fill();
				ctx.strokeStyle = pal.hud;
				ctx.globalAlpha = fade * 0.45;
				ctx.lineWidth = 1.5;
				ctx.stroke();
				ctx.globalAlpha = fade * 0.7;
				ctx.fillStyle = pal.rim;
				ctx.fillRect(-pw / 2 + 26, -ph / 2 + 4, pw - 52, 2.5);
				ctx.restore();
				ctx.save();
				ctx.globalAlpha = fade;
				centerText(`SECTOR ${core.level + 1}`, cy - 70, F_LABEL, pal.hud, 0, 6);
				ctx.shadowColor = "#fff";
				ctx.shadowBlur = 22;
				fitText(core.meta.name, W0 / 2, cy + 12, 820, F_BIG, "#fff", 3, "center");
				ctx.shadowBlur = 0;
				centerText("READY", cy + 84, F_NUM_M, `hsla(${(time * 200) % 360} 90% 70% / 1)`, 14, 4);
				ctx.restore();
			}
		}
		// GO!
		if (goT > 0) {
			const k = 1 - goT / 0.8;
			ctx.save();
			ctx.globalAlpha = clamp(goT / 0.3, 0, 1);
			ctx.translate(W0 / 2, BOARD_Y + BOARD / 2);
			ctx.scale(0.7 + k * 0.6, 0.7 + k * 0.6);
			ctx.font = F_HUGE;
			ctx.textAlign = "center";
			setLS(4);
			ctx.fillStyle = "#7cff4f";
			ctx.shadowColor = "#7cff4f";
			ctx.shadowBlur = 30;
			ctx.fillText("GO!", 0, 24);
			ctx.restore();
		}
		// sector clear — staged: flash the maze, count the bonus up, then fade
		if (core.status === "clear") {
			const e = 2.4 - core.clearT;
			// 1) the maze flashes gold-white in pulses
			if (e < 0.75) {
				const a = 0.32 * Math.max(0, Math.sin(e * 16)) * (1 - e / 0.75);
				ctx.save();
				ctx.globalCompositeOperation = "lighter";
				ctx.fillStyle = `rgba(255,236,180,${a.toFixed(3)})`;
				ctx.fillRect(BOARD_X, BOARD_Y, BOARD, BOARD);
				ctx.restore();
			}
			ctx.fillStyle = `rgba(2,4,10,${(0.5 * Math.min(1, e / 0.4)).toFixed(3)})`;
			ctx.fillRect(BOARD_X - 20, BOARD_Y - 20, BOARD + 40, BOARD + 40);
			// 2) the bonus counts up
			const ct = Math.min(1, Math.max(0, (e - 0.45) / 1.15));
			const shown = Math.round(core.clearBonus * (1 - Math.pow(1 - ct, 3)));
			centerText("SECTOR CLEAR", BOARD_Y + BOARD / 2 - 46, F_BIG, "#ffe66d", 26, 4);
			centerText(`+${shown}`, BOARD_Y + BOARD / 2 + 16, F_HUGE, "#fff", 10, 4);
			// 3) the next sector is named, then the board fades out
			const next = MAZES[core.level + 1];
			if (next && e > 1.15)
				centerText(`NEXT — ${next.name}`, BOARD_Y + BOARD / 2 + 74, F_NUM_M, "#dfe8ff", 0, 2);
			if (e > 1.9) {
				ctx.fillStyle = `rgba(2,4,10,${Math.min(0.92, (e - 1.9) / 0.5).toFixed(3)})`;
				ctx.fillRect(BOARD_X - 20, BOARD_Y - 20, BOARD + 40, BOARD + 40);
			}
		}
		// paused
		if (paused) {
			ctx.fillStyle = "rgba(2,4,10,0.66)";
			ctx.fillRect(0, 0, W0, H0);
			centerText("PAUSED", H0 / 2 - 20, F_HUGE, "#fff", 24, 8);
			centerText("START — RESUME   ·   B — TITLE   ·   M — SOUND", H0 / 2 + 50, F_BODY, "rgba(220,230,250,0.8)", 0, 2);
		}
		// game over / victory
		if (core.status === "gameover" || core.status === "victory") {
			ctx.fillStyle = "rgba(2,4,10,0.72)";
			ctx.fillRect(0, 0, W0, H0);
			if (core.status === "victory") {
				centerText("THE LOOP IS CLOSED", H0 / 2 - 150, "900 66px 'Arial Black', sans-serif", "#7cff4f", 30, 4);
				const lines = [
					"Five sectors, one unbroken run —",
					"the glimmer owes you everything.",
				];
				lines.forEach((l, i) =>
					centerText(l, H0 / 2 - 80 + i * 36, F_BODY, "rgba(230,240,255,0.9)", 0, 1)
				);
			} else {
				centerText("SIGNAL LOST", H0 / 2 - 130, "900 84px 'Arial Black', sans-serif", "#ff2d78", 30, 6);
			}
			centerText(`SCORE  ${core.score}`, H0 / 2 + 10, F_NUM, "#fff", 16);
			centerText(
				`SECTOR ${core.level + 1}/${MAZES.length}   ·   DEATHS ${core.stats.deaths}   ·   MOTES ${core.stats.dots}`,
				H0 / 2 + 60,
				F_BODY,
				"rgba(220,230,250,0.85)",
				0,
				2
			);
			if (endRunFlags.newHi)
				centerText("★ NEW HI-SCORE ★", H0 / 2 + 110, F_NUM_M, "#ffe66d", 18, 3);
			const blink = 0.55 + 0.45 * Math.sin(time * 4);
			ctx.globalAlpha = blink;
			centerText("A / ENTER — TITLE   ·   START — RUN IT BACK", H0 / 2 + 190, F_BODY, "#9fe8ff", 0, 2);
			ctx.globalAlpha = 1;
		}
	}

	function drawToast() {
		if (toastT <= 0 || !toastText) return;
		const a = clamp(toastT / 0.4, 0, 1);
		ctx.save();
		ctx.globalAlpha = a;
		ctx.font = F_BODY;
		ctx.textAlign = "center";
		const w = ctx.measureText(toastText).width + 44;
		ctx.fillStyle = "rgba(8,12,26,0.92)";
		ctx.beginPath();
		ctx.roundRect(W0 / 2 - w / 2, H0 - 86, w, 42, 21);
		ctx.fill();
		ctx.strokeStyle = "rgba(159,232,255,0.4)";
		ctx.stroke();
		ctx.fillStyle = "#cfe8ff";
		ctx.fillText(toastText, W0 / 2, H0 - 58);
		ctx.restore();
	}

	function drawAudioHint() {
		if (AudioSys.isReady() || screen === "boot") return;
		const blink = 0.5 + 0.5 * Math.sin(time * 3);
		ctx.save();
		ctx.globalAlpha = 0.5 + 0.4 * blink;
		ctx.font = F_BODY;
		ctx.textAlign = "center";
		setLS(2);
		ctx.fillStyle = "#9fe8ff";
		ctx.fillText("PRESS ENTER OR CLICK TO WAKE THE SOUND", W0 / 2, H0 - 24);
		setLS(0);
		ctx.restore();
	}

	function drawTransition() {
		if (!trans) return;
		const a = trans.phase === "out" ? clamp(trans.t / trans.dur, 0, 1) : 1 - clamp(trans.t / trans.dur, 0, 1);
		ctx.fillStyle = `rgba(0,0,0,${a})`;
		ctx.fillRect(0, 0, W0, H0);
	}

	function drawGlitch() {
		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		for (let i = 0; i < 5; i++) {
			const y = Math.floor(Math.random() * canvas.height);
			const h = 4 + Math.floor(Math.random() * 22);
			const dx = Math.floor((Math.random() - 0.5) * 46 * DPR);
			ctx.drawImage(canvas, 0, y, canvas.width, h, dx, y, canvas.width, h);
		}
		ctx.restore();
	}

	// ------------------------------------------------------------------
	// Menu screens
	// ------------------------------------------------------------------
	function drawLogo(cy, size) {
		const word = "GLIMMERLOOP";
		ctx.font = `900 ${size}px 'Arial Black', sans-serif`;
		ctx.textAlign = "left";
		const total = ctx.measureText(word).width;
		let x = W0 / 2 - total / 2;
		for (let i = 0; i < word.length; i++) {
			const ch = word[i];
			const w = ctx.measureText(ch).width;
			const yo = Math.sin(time * 2.4 + i * 0.55) * size * 0.06;
			const hue = (185 + i * 16 + time * 24) % 360;
			ctx.save();
			ctx.shadowColor = `hsl(${hue} 95% 60%)`;
			ctx.shadowBlur = 24;
			ctx.fillStyle = `hsl(${hue} 95% ${68 + Math.sin(time * 3 + i) * 8}%)`;
			ctx.fillText(ch, x, cy + yo);
			ctx.restore();
			x += w;
		}
	}

	function renderBoot() {
		drawLogo(H0 / 2 - 60, 84);
		const blink = 0.5 + 0.5 * Math.sin(time * 3.2);
		ctx.globalAlpha = 0.45 + 0.55 * blink;
		centerText("PRESS ANY KEY OR CLICK", H0 / 2 + 70, F_MENU, "#9fe8ff", 12, 4);
		ctx.globalAlpha = 1;
		centerText("browsers only allow sound after a real key press, click or gamepad button", H0 / 2 + 120, F_LABEL, "rgba(200,210,235,0.55)", 0, 1);
	}

	// ------------------------------------------------------------------
	// Title attract mode — a dim sector maze with hunters patrolling behind
	// the menu, so the title shows the game instead of just text.
	// ------------------------------------------------------------------
	let attract = null;

	function bfsPath(grid, sx, sy, tx, ty) {
		if (sx === tx && sy === ty) return [];
		const prev = new Map([[sx + "," + sy, null]]);
		const q = [[sx, sy]];
		let qi = 0;
		while (qi < q.length) {
			const [cx, cy] = q[qi++];
			for (let d = 0; d < 4; d++) {
				const nx = cx + DX[d];
				const ny = cy + DY[d];
				if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
				if (grid[ny][nx] !== ".") continue;
				const k = nx + "," + ny;
				if (prev.has(k)) continue;
				prev.set(k, cx + "," + cy);
				if (nx === tx && ny === ty) {
					const path = [];
					let cur = k;
					while (cur) {
						const [px, py] = cur.split(",").map(Number);
						path.unshift([px, py]);
						cur = prev.get(cur);
					}
					path.shift();
					return path;
				}
				q.push([nx, ny]);
			}
		}
		return [];
	}

	function buildAttract() {
		const idx = Math.floor(Math.random() * MAZES.length);
		const mz = MAZES[idx];
		const oldPal = pal;
		pal = makePalette(mz.hue, mz.scene);
		const layer = buildMazeLayer(mz, idx * 31 + 5);
		pal = oldPal;
		const floors = [];
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) if (mz.grid[y][x] === ".") floors.push([x, y]);
		const hunters = HUNTER_DEFS.map((def, i) => {
			const [fx, fy] = floors[Math.floor(Math.random() * floors.length)];
			return {
				def,
				x: fx,
				y: fy,
				speed: 3.2 + Math.random() * 1.6,
				path: [],
				fac: {
					type: def.type,
					name: def.name,
					color: def.color,
					shape: def.shape,
					i,
					mode: "active",
					dir: 0,
				},
			};
		});
		attract = { mz, layer, floors, hunters };
	}

	function updateAttract(dt) {
		if (!attract) return;
		for (const h of attract.hunters) {
			if (!h.path.length) {
				const [tx, ty] = attract.floors[Math.floor(Math.random() * attract.floors.length)];
				h.path = bfsPath(attract.mz.grid, Math.round(h.x), Math.round(h.y), tx, ty);
				if (!h.path.length) continue;
			}
			const [nx, ny] = h.path[0];
			const dx = nx - h.x;
			const dy = ny - h.y;
			const dist = Math.hypot(dx, dy);
			const step = h.speed * dt;
			if (dist <= step) {
				h.x = nx;
				h.y = ny;
				h.path.shift();
			} else {
				h.x += (dx / dist) * step;
				h.y += (dy / dist) * step;
			}
			h.fac.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 1) : dy > 0 ? 2 : 3;
		}
	}

	function drawAttract() {
		if (!attract) return;
		const s = 0.56;
		const mw = BOARD * s;
		ctx.save();
		ctx.globalAlpha = 0.45;
		ctx.translate((W0 - mw) / 2, (H0 - mw) / 2 + 30);
		ctx.scale(s, s);
		ctx.drawImage(attract.layer, 0, 0);
		for (const h of attract.hunters)
			drawEnemy(h.fac, h.x * TILE + TILE / 2, h.y * TILE + TILE / 2);
		ctx.restore();
	}

	function renderTitle() {
		drawAttract();
		// drifting demo glimmer along the bottom
		const dx = (time * 90) % (W0 + 200) - 100;
		drawGlim(dx, H0 - 130, 0, { moving: true, phase: time });
		// menu plate: a dark rounded panel so the type never fights the
		// attract-mode maze lines behind it
		const mw = 880;
		const mx = (W0 - mw) / 2;
		const my = 160;
		const mh = 570;
		ctx.save();
		ctx.fillStyle = "rgba(4,7,16,0.82)";
		ctx.beginPath();
		ctx.roundRect(mx, my, mw, mh, 22);
		ctx.fill();
		ctx.strokeStyle = pal.hud;
		ctx.globalAlpha = 0.4;
		ctx.lineWidth = 1.5;
		ctx.stroke();
		ctx.globalAlpha = 0.65;
		ctx.fillStyle = pal.rim;
		ctx.fillRect(mx + 28, my + 4, mw - 56, 2.5);
		ctx.restore();
		drawLogo(250, 108);
		centerText("A  N E O N  M A Z E  C H A S E", 320, F_LABEL, "rgba(200,225,255,0.75)", 0, 6);
		centerText(`HI-SCORE  ${String(hiScore).padStart(6, "0")}`, 386, F_NUM_M, "#ffe66d", 10, 2);

		MENU_ITEMS[3] = `SOUND: ${AudioSys.isMuted() ? "OFF" : "ON"}`;
		MENU_ITEMS.forEach((item, i) => {
			const y = 500 + i * 62;
			const sel = i === menuIdx;
			ctx.save();
			if (sel) {
				ctx.shadowColor = pal.rim;
				ctx.shadowBlur = 18;
				ctx.fillStyle = "#fff";
				ctx.font = F_MENU;
				ctx.textAlign = "center";
				setLS(3);
				ctx.fillText(`◆  ${item}  ◆`, W0 / 2, y);
				setLS(0);
			} else {
				ctx.font = F_MENU;
				ctx.textAlign = "center";
				setLS(3);
				ctx.fillStyle = "rgba(190,205,235,0.6)";
				ctx.fillText(item, W0 / 2, y);
				setLS(0);
			}
			ctx.restore();
		});
		ctx.font = F_LABEL;
		ctx.textAlign = "center";
		setLS(2);
		ctx.fillStyle = "rgba(200,210,235,0.5)";
		ctx.fillText("STICK / D-PAD OR ARROWS — MOVE   ·   A — CONFIRM   ·   B — BACK   ·   START — PAUSE", W0 / 2, H0 - 40);
		setLS(0);
	}

	function renderHowto() {
		centerText("HOW TO PLAY", 120, "900 54px 'Arial Black', sans-serif", "#fff", 18, 6);
		const LX = 240;
		const RX = 1040;
		ctx.textAlign = "left";
		ctx.font = F_BODY;
		const rules = [
			"EAT EVERY MOTE IN THE SECTOR TO OPEN THE NEXT LOOP.",
			"HUNTERS PATROL THE LATTICE — TOUCH ONE AND YOU LOSE A GLIM.",
			"GRAB A SURGE STAR AND THE PACK PANICS: DEVOUR THEM FOR CHAINS.",
			"MOTES CHARGE YOUR DASH — PHASE STRAIGHT THROUGH A HUNTER.",
			"AFTER A DEATH THE PACK CALMS DOWN A LITTLE (UP TO 3 TIMES).",
			"TWO TUNNEL ROWS WRAP AROUND THE EDGE OF EVERY SECTOR.",
		];
		rules.forEach((l, i) => {
			ctx.fillStyle = "rgba(225,235,255,0.92)";
			ctx.fillText(l, LX, 210 + i * 46);
		});
		ctx.font = F_LABEL;
		setLS(3);
		ctx.fillStyle = pal.hud;
		ctx.fillText("THE HUNTERS", LX, 540);
		setLS(0);
		HUNTER_DEFS.forEach((h, i) => {
			const y = 590 + i * 66;
			ctx.save();
			ctx.translate(LX + 18, y - 8);
			ctx.fillStyle = h.color;
			ctx.shadowColor = h.color;
			ctx.shadowBlur = 10;
			ctx.beginPath();
			if (h.shape === "diamond") {
				ctx.moveTo(0, -13);
				ctx.lineTo(11, 0);
				ctx.lineTo(0, 13);
				ctx.lineTo(-11, 0);
			} else if (h.shape === "blob") ctx.arc(0, 0, 12, 0, 7);
			else if (h.shape === "hex") {
				for (let k = 0; k < 6; k++) {
					const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
					if (k === 0) ctx.moveTo(Math.cos(a) * 13, Math.sin(a) * 13);
					else ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
				}
			} else {
				ctx.moveTo(13, 0);
				ctx.lineTo(-9, 9);
				ctx.lineTo(-6, 0);
				ctx.lineTo(-9, -9);
			}
			ctx.closePath();
			ctx.fill();
			ctx.restore();
			ctx.font = "800 24px 'Segoe UI', sans-serif";
			ctx.fillStyle = "#eef2ff";
			ctx.textAlign = "left";
			ctx.fillText(h.name, LX + 48, y);
			ctx.font = F_BODY;
			ctx.fillStyle = "rgba(200,212,238,0.75)";
			ctx.fillText(h.blurb, LX + 48, y + 26);
		});
		ctx.font = F_LABEL;
		setLS(3);
		ctx.fillStyle = pal.hud;
		ctx.fillText("CONTROLS", RX, 210);
		setLS(0);
		const controls = [
			["MOVE", "ARROWS / WASD · STICK · D-PAD"],
			["DASH", "SHIFT / X · RB — WHEN CHARGED"],
			["CONFIRM", "ENTER / SPACE · A"],
			["BACK", "B / ESC · B"],
			["PAUSE", "P / ESC · START"],
			["SOUND", "M · SELECT"],
		];
		controls.forEach(([k, v], i) => {
			const y = 260 + i * 56;
			ctx.font = F_LABEL;
			setLS(3);
			ctx.fillStyle = pal.hud;
			ctx.textAlign = "left";
			ctx.fillText(k, RX, y);
			setLS(0);
			ctx.font = F_NUM_S;
			ctx.fillStyle = "rgba(225,235,255,0.9)";
			ctx.fillText(v, RX, y + 26);
		});
		const blink = 0.5 + 0.5 * Math.sin(time * 4);
		ctx.globalAlpha = blink;
		centerText("B — BACK", H0 - 60, F_BODY, "#9fe8ff", 0, 3);
		ctx.globalAlpha = 1;
	}

	function renderSettings() {
		centerText("SETTINGS", 200, "900 54px 'Arial Black', sans-serif", "#fff", 18, 6);
		const cx = W0 / 2;
		SET_ITEMS.forEach((item, i) => {
			const y = 380 + i * 96;
			const sel = i === setIdx;
			ctx.save();
			if (sel) {
				ctx.shadowColor = pal.rim;
				ctx.shadowBlur = 16;
			}
			ctx.font = F_MENU;
			ctx.textAlign = "left";
			ctx.fillStyle = sel ? "#fff" : "rgba(190,205,235,0.65)";
			ctx.fillText(sel ? `◆ ${item}` : `  ${item}`, cx - 320, y);
			ctx.restore();
			if (i < 2) {
				const v = i === 0 ? AudioSys.getMusicVol() : AudioSys.getSfxVol();
				meter(cx - 40, y - 20, 300, 20, v, pal.rim);
				ctx.font = F_NUM_S;
				ctx.textAlign = "left";
				ctx.fillStyle = "rgba(225,235,255,0.9)";
				ctx.fillText(`${Math.round(v * 100)}%`, cx + 280, y);
				if (sel) {
					ctx.font = F_LABEL;
					ctx.fillStyle = "rgba(200,210,235,0.5)";
					ctx.textAlign = "center";
					ctx.fillText("◀ ▶ ADJUST", cx + 110, y + 34);
				}
			} else if (i === 2) {
				ctx.font = F_NUM_S;
				ctx.textAlign = "left";
				ctx.fillStyle = AudioSys.isMuted() ? "#ff6b8d" : "#7cff4f";
				ctx.fillText(AudioSys.isMuted() ? "OFF — A TO UNMUTE" : "ON — A TO MUTE", cx - 40, y);
			}
		});
		const blink = 0.5 + 0.5 * Math.sin(time * 4);
		ctx.globalAlpha = blink;
		centerText("B — BACK", H0 - 60, F_BODY, "#9fe8ff", 0, 3);
		ctx.globalAlpha = 1;
	}

	// ------------------------------------------------------------------
	// Master render
	// ------------------------------------------------------------------
	function render() {
		const DBG = location.hash;
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
		ctx.clearRect(0, 0, W0, H0);
		if (sceneLayer) ctx.drawImage(sceneLayer, 0, 0, W0, H0);
		else {
			ctx.fillStyle = pal.bg1;
			ctx.fillRect(0, 0, W0, H0);
		}
		if (!DBG.includes("noscene")) drawSceneFx();

		if (screen === "boot") renderBoot();
		else if (screen === "title") renderTitle();
		else if (screen === "howto") renderHowto();
		else if (screen === "settings") renderSettings();
		else if (screen === "game" && core) {
			drawBoard();
			if (!DBG.includes("nolight")) {
				drawLight();
				drawLightGlows();
			}
			if (!DBG.includes("nohud")) drawHUD();
			drawOverlays();
		}

		drawTransition();
		drawToast();
		drawAudioHint();
		if (glitchT > 0) drawGlitch();
	}

	// ------------------------------------------------------------------
	// Main loop — fixed 1/120 s simulation, interpolated drawing
	// ------------------------------------------------------------------
	let lastTs = 0;
	let acc = 0;
	function frame(ts) {
		requestAnimationFrame(frame);
		const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
		lastTs = ts;
		time += dt;
		const inp = Input.poll();
		updateUI(dt, inp);

		// simulation stepping (frozen during hitstop / pause)
		if (screen === "game" && core && !paused) {
			if (hitstop > 0) {
				hitstop -= dt;
			} else {
				let scale = 1;
				if (core.status === "dying" && deathSlowT > 0) {
					deathSlowT -= dt;
					scale = 0.35; // slow-mo impact on death
				}
				if (core.__deathon && core.status === "play") {
					core.__deathon = false;
					const e0 = core.enemies[0];
					e0.mode = "active";
					e0.x = core.player.x;
					e0.y = core.player.y;
				}
				acc += dt * scale;
				let n = 0;
				while (acc >= SIM_DT && n < 10) {
					snapshot();
					const evs = core.update(SIM_DT, { dir: inp.dir });
					handleEvents(evs);
					acc -= SIM_DT;
					n++;
				}
				if (n >= 10) acc = 0; // never spiral
			}
		} else {
			acc = 0;
		}
		alpha = clamp(acc / SIM_DT, 0, 1);
		render();
	}

	// ------------------------------------------------------------------
	// Boot
	// ------------------------------------------------------------------
	fit();
	pal = makePalette(195, "stars");
	sceneLayer = buildSceneLayer(pal, "stars");
	requestAnimationFrame(frame);
})();
