"use strict";
/* =========================================================================
   GLIMMERLOOP — core simulation.  No DOM, no canvas, no audio: pure state
   and rules, so the same code runs in the browser and headless in Node
   (test/bot.js).  Positions are in TILE UNITS (float): tile (x,y) covers
   [x,x+1)×[y,y+1), its centre is (x+0.5, y+0.5).  Speeds are tiles/second.
   Everything that moves is deterministic given the same inputs (seeded RNG),
   which is what makes the bot tests reproducible.
   ========================================================================= */

const CORE = (() => {
	const DX = [1, -1, 0, 0]; // dir indices: 0=R 1=L 2=D 3=U
	const DY = [0, 0, 1, -1];
	// opposite direction: R<->L, D<->U  (round 1 used (d+2)%4, which is a
	// 90° turn, not a reversal — fixed here)
	const REV = (d) => (d >= 0 ? d ^ 1 : d);
	const W = 21,
		H = 21;

	// --- tuning knobs (see RESEARCH.md for why) ---------------------------
	const PLAYER_SPEED = 6.7; // tiles/s — always a touch faster than hunters
	const PLAYER_SURGE_SPEED = 7.3;
	const FRIGHT_MUL = 0.62; // frightened hunters drag their feet
	const EATEN_MUL = 2.3; // …but race home fast once devoured
	const TUNNEL_MUL = 0.55; // wrap-around tunnels slow hunters, not GLIM
	const TURN_MUL = 0.68; // hunters shed speed while cornering
	const TURN_T = 0.16; // …for this long after a turn
	const HIT_DIST = 0.58; // centre distance that counts as a hit (< 1 tile)
	const SURGE_PICK = 0.7; // how close you must get to a surge star
	const CORNER_PRE = 0.3; // tiles before a centre a turn still counts
	const CORNER_POST = 0.34; // …and just after it (forgiving cornering)
	const NOX_HOVER = 4.5; // NOX keeps roughly this much distance
	const BRUTE_WAYPOINT_T = 5; // seconds before BRUTE picks a new stroll
	// round 3: the dash — a short burst charged by collecting, that passes
	// straight through hunters, so a pincer is never a guaranteed death
	const DASH_T = 0.38; // seconds of burst
	const DASH_MUL = 1.75; // speed multiplier while dashing
	const DASH_PER_DOT = 1 / 15; // charge per mote eaten
	const DASH_PER_SURGE = 0.5; // …and per surge star
	// round 3: quiet mercy — every death in a maze makes the hunters a little
	// slower (3 % per death, up to 3 deaths), so a death is never a spiral
	const MERCY_PER_DEATH = 0.03, MERCY_MAX = 3;
	const EXTRA_AT = [10000, 25000, 45000, 70000, 100000];
	const MUNCH_PTS = [200, 400, 800, 1600];
	const DOT_PTS = 10,
		SURGE_PTS = 50;
	const RELEASE_ORDER = [1, 0, 3, 2]; // KIP, VEX, NOX, BRUTE — threat ramps up
	const PEN_SLOTS = [
		{ x: 9.78, y: 10.62 },
		{ x: 11.22, y: 10.62 },
		{ x: 9.78, y: 11.38 },
		{ x: 11.22, y: 11.38 },
	];
	const DOOR = { x: 10, y: 9 };
	const PLAYER_START = { x: 9, y: 17 };
	const SURGE_TILES = [
		{ x: 1, y: 1 },
		{ x: 19, y: 1 },
		{ x: 1, y: 19 },
		{ x: 19, y: 19 },
	];
	const PRIORITY = [3, 1, 2, 0]; // tie-break: up, left, down, right

	// the four hunters — same cast, colours and shapes as round 1
	const HUNTER_DEFS = [
		{
			type: "vex",
			name: "VEX",
			color: "#ff2d78",
			shape: "diamond",
			corner: { x: 19, y: 1 },
			blurb: "chases you head-on",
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
			corner: { x: 19, y: 19 },
			blurb: "wanders, then charges",
		},
		{
			type: "nox",
			name: "NOX",
			color: "#b26bff",
			shape: "tri",
			corner: { x: 1, y: 19 },
			blurb: "keeps its distance, herds you",
		},
	];

	function mulberry32(a) {
		return function () {
			a |= 0;
			a = (a + 0x9e3779b9) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	const key = (x, y) => x + "," + y;

	class Core {
		constructor(mazes) {
			this.mazes = mazes;
			this.status = "boot"; // ready|play|dying|clear|gameover|victory
			this.level = 0;
			this.score = 0;
			this.lives = 3;
			this.extraIdx = 0;
			this.stats = { time: 0, deaths: 0, surges: 0, dots: 0 };
			this.player = {
				x: 0,
				y: 0,
				dir: 3,
				wantDir: null,
				active: false,
				blocked: false,
			};
			this.enemies = [];
		}

		// --- level setup ---------------------------------------------------
		newGame() {
			this.score = 0;
			this.lives = 3;
			this.extraIdx = 0;
			this.level = 0;
			this.stats = { time: 0, deaths: 0, surges: 0, dots: 0 };
			this.loadLevel(0);
			this.status = "ready";
			this.readyT = 2.2;
			this.readyTotal = 2.2;
			return [{ t: "level", index: 0 }];
		}

		loadLevel(i) {
			const m = this.mazes[i];
			this.meta = m;
			this.diff = m.diff;
			this.walls = new Uint8Array(W * H);
			for (let y = 0; y < H; y++)
				for (let x = 0; x < W; x++)
					this.walls[y * W + x] = m.grid[y][x] === "#" ? 1 : 0;
			this.tunnelRows = new Set(m.tunnelRows);
			this.door = { ...DOOR };
			// round 3: every maze brings its own surge stars and spawn tile
			this.surgeTiles = (m.surges || SURGE_TILES.map((s) => [s.x, s.y])).map(
				([x, y]) => ({ x, y }),
			);
			this.playerStart = m.start
				? { x: m.start[0], y: m.start[1] }
				: { ...PLAYER_START };
			this.penRect = { x0: 9, y0: 10, x1: 11, y1: 11 };

			// dots on every floor tile except start, door and surge stars
			this.dots = new Set();
			this.surges = this.surgeTiles.map((s) => ({ ...s, eaten: false }));
			const skip = new Set([
				key(this.playerStart.x, this.playerStart.y),
				key(DOOR.x, DOOR.y),
				...this.surgeTiles.map((s) => key(s.x, s.y)),
			]);
			for (let y = 0; y < H; y++)
				for (let x = 0; x < W; x++)
					if (this.walls[y * W + x] === 0 && !skip.has(key(x, y)))
						this.dots.add(key(x, y));
			this.dotsTotal = this.dots.size;
			this.dotsLeft = this.dots.size;
			// mercy + dash state, per maze
			this.deathsHere = 0;
			this.mercyMul = 1;
			this.dash = { charge: 0, t: 0 };

			// open-tile list (for BRUTE strolls) + BFS home field for eaten hunters
			this.openTiles = [];
			for (let y = 0; y < H; y++)
				for (let x = 0; x < W; x++)
					if (this.walls[y * W + x] === 0) this.openTiles.push({ x, y });
			this.flowDoor = this.#bfs(DOOR.x, DOOR.y);

			this.rng = mulberry32((i + 1) * 2654435761 + 12345);
			this.enemies = HUNTER_DEFS.map((d, idx) => ({
				...d,
				i: idx,
				slot: RELEASE_ORDER.indexOf(idx),
				x: PEN_SLOTS[RELEASE_ORDER.indexOf(idx)].x,
				y: PEN_SLOTS[RELEASE_ORDER.indexOf(idx)].y,
				dir: -1,
				mode: "pen", // pen|active|frightened|eaten
				penT: 0,
				turnT: 0,
				wp: null,
				wpT: 0,
				blocked: false,
				halt: false,
			}));

			this.resetPositions(true);
			return [];
		}

		resetPositions(full) {
			const p = this.player;
			p.x = this.playerStart.x + 0.5;
			p.y = this.playerStart.y + 0.5;
			p.dir = 3;
			p.wantDir = null;
			p.active = false;
			p.blocked = false;
			for (const e of this.enemies) {
				const s = PEN_SLOTS[e.slot];
				e.x = s.x;
				e.y = s.y;
				e.dir = -1;
				e.mode = "pen";
				e.penT = 0;
				e.turnT = 0;
				e.wp = null;
				e.wpT = 0;
				e.blocked = false;
				e.halt = false;
			}
			if (full) {
				this.releaseIdx = 0;
				this.releaseT = this.diff.firstRelease;
				this.waveT = 0;
				this.lastHunt = null;
				this.huntNow = this.diff.waves[0][1];
				this.surgeT = 0;
				this.surgeMax = this.diff.surgeDur;
				this.combo = 0;
				this.dash = { charge: 0, t: 0 };
				for (const s of this.surges) s.eaten = false;
			}
		}

		// --- grid helpers ----------------------------------------------------
		tileWrap(x) {
			return ((x % W) + W) % W;
		}
		passable(x, y) {
			if (y < 0 || y >= H) return false;
			if (x < 0 || x >= W) {
				if (!this.tunnelRows.has(y)) return false;
				x = this.tileWrap(x);
			}
			return this.walls[y * W + x] === 0;
		}
		tileOf(e) {
			return {
				x: ((Math.floor(e.x) % W) + W) % W,
				y: Math.min(H - 1, Math.max(0, Math.floor(e.y))),
			};
		}
		// toroidal manhattan distance (tunnels are shortcuts for everyone)
		tdist(x1, y1, x2, y2) {
			let dx = Math.abs(x1 - x2),
				dy = Math.abs(y1 - y2);
			dx = Math.min(dx, W - dx);
			dy = Math.min(dy, H - dy);
			return dx + dy;
		}
		#bfs(sx, sy) {
			const dist = new Int16Array(W * H).fill(-1);
			const q = [sy * W + sx];
			dist[sy * W + sx] = 0;
			let h = 0;
			while (h < q.length) {
				const i = q[h++],
					x = i % W,
					y = (i / W) | 0,
					d = dist[i];
				for (let k = 0; k < 4; k++) {
					const nx = this.tileWrap(x + DX[k]),
						ny = y + DY[k];
					if (ny < 0 || ny >= H) continue;
					const j = ny * W + nx;
					if (dist[j] !== -1 || this.walls[j] !== 0) continue;
					dist[j] = d + 1;
					q.push(j);
				}
			}
			return dist;
		}
		randomOpen() {
			return this.openTiles[(this.rng() * this.openTiles.length) | 0];
		}
		nearDoor(minDist) {
			const p = this.player;
			const dx = Math.min(
				Math.abs(p.x - (DOOR.x + 0.5)),
				W - Math.abs(p.x - (DOOR.x + 0.5)),
			);
			const dy = Math.abs(p.y - (DOOR.y + 0.5));
			return Math.hypot(dx, dy) < minDist;
		}

		// --- shared tile-to-tile movement ------------------------------------
		// Moves `dist` tiles along e.dir; onArrive(e, tile) fires whenever e
		// lands exactly on a tile centre — the only place a turn may happen.
		// x wraps through tunnel rows; y never does.
		#step(e, dist, onArrive) {
			let rem = dist,
				guard = 24;
			e.blocked = false;
			while (rem > 1e-9 && guard-- > 0) {
				const t = this.tileOf(e);
				const cx = t.x + 0.5,
					cy = t.y + 0.5;
				const s = (cx - e.x) * DX[e.dir] + (cy - e.y) * DY[e.dir];
				const hx = t.x + DX[e.dir],
					hy = t.y + DY[e.dir];
				const okN = this.passable(hx, hy);
				const nx = this.tileWrap(hx);

				if (s > 1e-6) {
					// centre is ahead: walk to it
					const mv = Math.min(rem, s);
					e.x += DX[e.dir] * mv;
					e.y += DY[e.dir] * mv;
					rem -= mv;
					if (mv >= s - 1e-9) {
						e.x = cx;
						e.y = cy;
						if (onArrive) onArrive(e, t);
						if (e.halt) {
							e.halt = false;
							return;
						}
						if (!okN) {
							e.blocked = true;
							return;
						}
						if (rem <= 1e-9) return;
					}
					continue;
				}

				// at or past the centre
				if (!okN) {
					e.x = cx;
					e.y = cy;
					if (onArrive) onArrive(e, t);
					if (e.halt) {
						e.halt = false;
						return;
					}
					if (this.passable(t.x + DX[e.dir], t.y + DY[e.dir])) continue;
					e.blocked = true;
					return;
				}
				const tdist = 1 + s; // next centre is one tile along dir
				const mv = Math.min(rem, tdist);
				e.x += DX[e.dir] * mv;
				e.y += DY[e.dir] * mv;
				rem -= mv;
				if (mv >= tdist - 1e-9) {
					e.x = nx + 0.5;
					e.y = ny + 0.5;
					if (onArrive) onArrive(e, { x: nx, y: ny });
					if (e.halt) {
						e.halt = false;
						return;
					}
					if (rem <= 1e-9) return;
				}
			}
		}
		#wrapX(e) {
			if (e.x < 0) e.x += W;
			else if (e.x >= W) e.x -= W;
		}

		// --- the player: buffering, instant reversal, forgiving corners -----
		requestDash() {
			this._wantDash = true;
		}

		#tryDash(evs) {
			const d = this.dash;
			if (!this._wantDash) return;
			this._wantDash = false;
			const p = this.player;
			if (d.charge >= 1 && d.t <= 0 && p.active && this.status === "play") {
				d.t = DASH_T;
				d.charge = 0;
				evs.push({ t: "dash", x: p.x, y: p.y });
			}
		}

		#updatePlayer(dt, inp) {
			const p = this.player;
			if (inp && inp.dir !== null && inp.dir !== undefined)
				p.wantDir = inp.dir;
			this.#tryDash(this._evs);

			if (!p.active) {
				// hold still until the first usable input
				if (
					p.wantDir !== null &&
					this.passable(
						Math.floor(p.x) + DX[p.wantDir],
						Math.floor(p.y) + DY[p.wantDir],
					)
				) {
					p.dir = p.wantDir;
					p.wantDir = null;
					p.active = true;
				} else return;
			}

			// instant reversal anywhere in a corridor
			if (p.wantDir !== null && p.wantDir === REV(p.dir)) {
				p.dir = p.wantDir;
				p.wantDir = null;
			}

			// cornering assist: a turn pressed just before or just after a
			// centre still counts — snap to the centre and take it.  Only for
			// a NEW turn input: holding the current direction must not snap.
			if (p.wantDir !== null && p.wantDir !== p.dir && p.wantDir !== REV(p.dir)) {
				const t = this.tileOf(p);
				const cx = t.x + 0.5,
					cy = t.y + 0.5;
				const s = (cx - p.x) * DX[p.dir] + (cy - p.y) * DY[p.dir];
				if (this.passable(t.x + DX[p.wantDir], t.y + DY[p.wantDir])) {
					if (
						(s > 0 && s <= CORNER_PRE) ||
						(s <= 0 && s >= -CORNER_POST)
					) {
						p.x = cx;
						p.y = cy;
						p.dir = p.wantDir;
						p.wantDir = null;
					}
				}
			}

			let speed = this.surgeT > 0 ? PLAYER_SURGE_SPEED : PLAYER_SPEED;
			if (this.dash.t > 0) speed *= DASH_MUL;
			this.#step(p, speed * dt, (e, t) => this.#playerArrive(e, t));
			this.#wrapX(p);

			// eat the mote under us
			const t = this.tileOf(p);
			const k = key(t.x, t.y);
			if (this.dots.has(k)) {
				this.dots.delete(k);
				this.dotsLeft--;
				this.score += DOT_PTS;
				this.stats.dots++;
				this.dash.charge = Math.min(1, this.dash.charge + DASH_PER_DOT);
				this.#emit({ t: "munch", x: t.x + 0.5, y: t.y + 0.5 });
				this.#checkExtra(t.x + 0.5, t.y + 0.5);
			}
			// grab a surge star
			for (const s of this.surges) {
				if (s.eaten) continue;
				const dx = Math.min(Math.abs(p.x - (s.x + 0.5)), W - Math.abs(p.x - (s.x + 0.5)));
				const dy = Math.abs(p.y - (s.y + 0.5));
				if (Math.hypot(dx, dy) < SURGE_PICK) this.#eatSurge(s);
			}
		}

		#playerArrive(e, t) {
			if (
				e.wantDir !== null &&
				e.wantDir !== REV(e.dir) &&
				this.passable(t.x + DX[e.wantDir], t.y + DY[e.wantDir])
			) {
				e.dir = e.wantDir;
				e.wantDir = null;
			}
		}

		// --- hunters -----------------------------------------------------------
		#release(e, evs) {
			if (this.nearDoor(1.6)) {
				// don't pop out on top of the player — retry shortly
				e.penT = 0.3;
				return;
			}
			e.x = DOOR.x + 0.5;
			e.y = DOOR.y + 0.5;
			e.dir = -1;
			e.mode = this.surgeT > 0 ? "frightened" : "active";
			e.turnT = 0;
			evs.push({ t: "release", which: e.type });
		}

		#updateEnemy(e, dt, evs) {
			if (e.mode === "pen") {
				if (e.penT > 0) {
					e.penT -= dt;
					if (e.penT <= 0) {
						e.penT = 0;
						this.#release(e, evs); // retry until the door is clear
					}
				}
				return;
			}
			if (e.wpT > 0) e.wpT -= dt;

			let sp = this.diff.enemySpeed * this.mercyMul;
			const pt = this.tileOf(this.player);
			const et = this.tileOf(e);
			if (e.mode === "frightened") sp *= FRIGHT_MUL * (this.diff.frightMul || 1);
			else if (e.mode === "eaten") sp *= EATEN_MUL;
			else {
				if (e.type === "brute")
					sp *= this.tdist(et.x, et.y, pt.x, pt.y) <= this.diff.bruteRadius ? 1.08 : 0.88;
				if (this.tunnelRows.has(et.y)) sp *= TUNNEL_MUL;
				if (e.turnT > 0) {
					sp *= TURN_MUL;
					e.turnT -= dt;
				}
			}
			this.#step(e, sp * dt, (en, t) => this.#enemyArrive(en, t, evs));
			this.#wrapX(e);
		}

		#enemyArrive(e, t, evs) {
			if (e.mode === "eaten") {
				if (t.x === DOOR.x && t.y === DOOR.y) {
					e.mode = "pen";
					e.penT = 2.0;
					const s = PEN_SLOTS[e.slot];
					e.x = s.x;
					e.y = s.y;
					e.dir = -1;
					return;
				}
				this.#decideEaten(e);
				return;
			}
			this.#decide(e, evs);
		}

		// Hunters choose a direction ONLY at tile centres (junctions), commit
		// to it until the next centre, and never reverse mid-corridor (except
		// on a phase flip).  They follow a BFS flow field towards their target
		// greedily — good at closing distance, but committed, slower than the
		// player and blind outside junctions, so loops and tunnels beat them.
		#decide(e, evs) {
			const t = this.tileOf(e);
			const rev = e.dir >= 0 ? REV(e.dir) : -1;
			let opts = [];
			for (const k of PRIORITY) {
				if (k === rev) continue;
				if (this.passable(t.x + DX[k], t.y + DY[k])) opts.push(k);
			}
			if (!opts.length) {
				// only ever happens if a hunter was somehow boxed in: reverse
				if (rev >= 0 && this.passable(t.x + DX[rev], t.y + DY[rev]))
					opts = [rev];
				else {
					e.halt = true;
					return;
				}
			}
			const pt = this.tileOf(this.player);
			let pick;
			if (e.mode === "frightened") {
				// flee: run towards the tile farthest from the player
				const field = this.#bfs(pt.x, pt.y);
				let bestVal = -1;
				pick = opts[0];
				for (const k of opts) {
					const nx = this.tileWrap(t.x + DX[k]),
						ny = t.y + DY[k];
					const v = field[ny * W + nx];
					if (v > bestVal) {
						bestVal = v;
						pick = k;
					}
				}
			} else {
				// hunt/scatter/wander: greedily descend the BFS flow field
				const tg = this.#huntTarget(e, t, pt);
				const target = this.#snapOpen(tg.x, tg.y);
				const field = this.#bfs(target.x, target.y);
				let bestVal = Infinity;
				pick = -1;
				for (const k of opts) {
					// PRIORITY order makes ties deterministic => readable
					const nx = this.tileWrap(t.x + DX[k]),
						ny = t.y + DY[k];
					const v = field[ny * W + nx];
					if (v >= 0 && v < bestVal) {
						bestVal = v;
						pick = k;
					}
				}
				if (pick < 0) {
					// standing on the target (or walled in): keep going
					pick = opts.includes(e.dir) ? e.dir : opts[0];
				}
			}
			if (pick !== e.dir) {
				if (e.mode === "active" || e.mode === "frightened") e.turnT = TURN_T;
				e.dir = pick;
			}
			e.halt = false;
		}

		// nearest open tile to (x,y) — targets like KIP's aim-point can land
		// on a wall; snap deterministically (rings, then priority order)
		#snapOpen(x, y) {
			x = this.tileWrap(x);
			if (y >= 0 && y < H && this.walls[y * W + x] === 0) return { x, y };
			for (let r = 1; r <= 5; r++) {
				for (let dy = -r; dy <= r; dy++)
					for (let dx = -r; dx <= r; dx++) {
						if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
						const nx = this.tileWrap(x + dx),
							ny = y + dy;
						if (ny >= 0 && ny < H && this.walls[ny * W + nx] === 0)
							return { x: nx, y: ny };
					}
			}
			return { x, y };
		}

		#decideEaten(e) {
			const t = this.tileOf(e);
			const here = this.flowDoor[t.y * W + t.x];
			let best = -1,
				bestVal = Infinity;
			for (const k of PRIORITY) {
				const nx = this.tileWrap(t.x + DX[k]),
					ny = t.y + DY[k];
				if (ny < 0 || ny >= H || this.walls[ny * W + nx] !== 0) continue;
				const d = this.flowDoor[ny * W + nx];
				if (d >= 0 && d < bestVal) {
					bestVal = d;
					best = k;
				}
			}
			if (best >= 0 && bestVal < here) {
				if (best !== e.dir) e.dir = best;
			} else if (best >= 0) e.dir = best;
			e.halt = false;
		}

		#huntTarget(e, t, pt) {
			if (!this.huntNow) return e.corner; // scatter: retreat home
			switch (e.type) {
				case "vex":
					return pt; // head-on chase
				case "kip": {
					// aim four tiles along the player's heading
					const d = this.player.dir >= 0 ? this.player.dir : 0;
					return {
						x: this.tileWrap(pt.x + DX[d] * 4),
						y: Math.min(H - 1, Math.max(0, pt.y + DY[d] * 4)),
					};
				}
				case "brute": {
					if (this.tdist(t.x, t.y, pt.x, pt.y) <= this.diff.bruteRadius)
						return pt; // charge!
					if (!e.wp || e.wpT <= 0 || (e.wp.x === t.x && e.wp.y === t.y)) {
						e.wp = this.randomOpen();
						e.wpT = BRUTE_WAYPOINT_T;
					}
					return e.wp; // amble
				}
				case "nox": {
					// keep its distance: close in, then peel off and herd
					return this.tdist(t.x, t.y, pt.x, pt.y) <= NOX_HOVER
						? e.corner
						: pt;
				}
			}
			return pt;
		}

		// --- surge / devour / death ------------------------------------------
		#eatSurge(s) {
			s.eaten = true;
			this.score += SURGE_PTS;
			this.stats.surges++;
			this.dash.charge = Math.min(1, this.dash.charge + DASH_PER_SURGE);
			this.surgeT = this.diff.surgeDur;
			this.surgeMax = this.diff.surgeDur;
			this.combo = 0;
			for (const e of this.enemies)
				if (e.mode === "active") {
					e.mode = "frightened";
					if (e.dir >= 0) e.dir = REV(e.dir); // visible U-turn: intent
					e.turnT = 0;
				}
			this.#emit({ t: "surge", x: s.x + 0.5, y: s.y + 0.5 });
			this.#checkExtra(s.x + 0.5, s.y + 0.5);
		}

		#devour(e) {
			this.combo++;
			const pts = MUNCH_PTS[Math.min(this.combo - 1, 3)];
			this.score += pts;
			e.mode = "eaten";
			e.dir = e.dir >= 0 ? REV(e.dir) : 0;
			e.turnT = 0;
			this.#emit({
				t: "devour",
				x: e.x,
				y: e.y,
				pts,
				chain: this.combo,
				which: e.type,
			});
			this.#checkExtra(e.x, e.y);
		}

		#emit(e) {
			this._evs.push(e);
		}

		#die() {
			this.status = "dying";
			this.dieT = 1.7;
			this.lives--;
			this.stats.deaths++;
			this.deathsHere++;
			// quiet mercy: the pack slows down a little after every death
			this.mercyMul = 1 - MERCY_PER_DEATH * Math.min(this.deathsHere, MERCY_MAX);
			this.surgeT = 0;
			this.dash = { charge: this.dash.charge, t: 0 };
			this.#emit({ t: "death", x: this.player.x, y: this.player.y, mercy: this.mercyMul });
		}

		#checkExtra(x, y) {
			while (
				this.extraIdx < EXTRA_AT.length &&
				this.score >= EXTRA_AT[this.extraIdx]
			) {
				this.extraIdx++;
				this.lives++;
				this.#emit({ t: "extra", x, y });
			}
		}

		#collide(evs) {
			const p = this.player;
			const dashing = this.dash.t > 0;
			for (const e of this.enemies) {
				if (e.mode !== "active" && e.mode !== "frightened") continue;
				let dx = Math.abs(e.x - p.x);
				dx = Math.min(dx, W - dx);
				const dy = Math.abs(e.y - p.y);
				if (Math.hypot(dx, dy) < HIT_DIST) {
					if (e.mode === "frightened") this.#devour(e);
					else if (dashing)
						// the dash slips straight through hunters
						this.#emit({ t: "slip", x: e.x, y: e.y });
					else {
						this.#die();
						return;
					}
				}
			}
		}

		// --- phase machine -----------------------------------------------------
		#computePhase() {
			let t = this.waveT;
			for (const [dur, hunt] of this.diff.waves) {
				if (dur === null) {
					this.huntNow = hunt;
					return;
				}
				if (t < dur) {
					this.huntNow = hunt;
					return;
				}
				t -= dur;
			}
			this.huntNow = true;
		}

		// --- main update ---------------------------------------------------------
		update(rawDt, inp) {
			const dt = Math.min(Math.max(rawDt, 0), 0.04); // no tunnelling on hitches
			const evs = [];
			this._evs = evs;
			switch (this.status) {
				case "ready":
					this.readyT -= dt;
					if (this.readyT <= 0) {
						this.status = "play";
						evs.push({ t: "go" });
					}
					break;
				case "play":
					this.stats.time += dt;
					this.#playTick(dt, inp, evs);
					break;
				case "dying":
					this.dieT -= dt;
					if (this.dieT <= 0) {
						if (this.lives <= 0) {
							this.status = "gameover";
							evs.push({ t: "gameover" });
						} else {
							this.resetPositions(true);
							this.status = "ready";
							this.readyT = 1.4;
							this.readyTotal = 1.4;
							evs.push({ t: "respawn" });
						}
					}
					break;
				case "clear":
					this.clearT -= dt;
					if (this.clearT <= 0) {
						this.level++;
						if (this.level >= this.mazes.length) {
							this.status = "victory";
							evs.push({ t: "victory" });
						} else {
							this.loadLevel(this.level);
							this.status = "ready";
							this.readyT = 2.2;
							this.readyTotal = 2.2;
							evs.push({ t: "level", index: this.level });
						}
					}
					break;
				default:
					break;
			}
			this.events = evs;
			return evs;
		}

		#playTick(dt, inp, evs) {
			// scatter/hunt waves — on every flip the hunters visibly reverse
			this.waveT += dt;
			const prev = this.lastHunt;
			this.#computePhase();
			if (prev !== null && this.huntNow !== prev) {
				for (const e of this.enemies)
					if (
						(e.mode === "active" || e.mode === "frightened") &&
						e.dir >= 0
					)
						e.dir = REV(e.dir);
				evs.push({ t: "phase", hunt: this.huntNow });
			}
			this.lastHunt = this.huntNow;

			// one hunter leaves home at a time
			if (this.releaseIdx < this.enemies.length) {
				this.releaseT -= dt;
				if (this.releaseT <= 0) {
					const e = this.enemies[RELEASE_ORDER[this.releaseIdx]];
					const before = e.mode;
					this.#release(e, evs);
					if (e.mode !== "pen" || before !== "pen") {
						this.releaseIdx++;
						this.releaseT =
							this.releaseIdx < this.enemies.length
								? this.diff.releaseGap
								: Infinity;
					}
				}
			}

			this.#updatePlayer(dt, inp);
			for (const e of this.enemies) this.#updateEnemy(e, dt, evs);

			// dash countdown
			if (this.dash.t > 0) {
				this.dash.t -= dt;
				if (this.dash.t <= 0) {
					this.dash.t = 0;
					evs.push({ t: "dashEnd" });
				}
			}

			// surge countdown
			if (this.surgeT > 0) {
				this.surgeT -= dt;
				if (this.surgeT <= 0) {
					this.surgeT = 0;
					for (const e of this.enemies)
						if (e.mode === "frightened") e.mode = "active";
					this.combo = 0;
					evs.push({ t: "surgeEnd" });
				}
			}

			this.#collide(evs);

			if (this.status === "play" && this.dotsLeft <= 0) {
				this.status = "clear";
				this.clearT = 2.4;
				this.clearBonus = 250 * (this.level + 1);
				this.score += this.clearBonus;
				evs.push({ t: "clear", bonus: this.clearBonus });
			}
		}
	}

	return {
		Core,
		HUNTER_DEFS,
		DX,
		DY,
		REV,
		W,
		H,
		EXTRA_AT,
		MUNCH_PTS,
		PLAYER_SPEED,
		DOOR,
		PLAYER_START,
		PEN_SLOTS,
		key,
	};
})();

// Node (tests) — browsers just use the global CORE
if (typeof module !== "undefined" && module.exports) {
	module.exports = CORE;
}