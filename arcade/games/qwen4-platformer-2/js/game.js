/* ============================================================
 * game.js — Ember & the Clockwork King (round 2 rebuild)
 * Platformer engine: fixed-substep physics, forgiving jump,
 * checkpoints, honest pits, telegraphed enemies, camera that
 * shows what is coming. All art is drawn on canvas.
 *
 * Round 2 changes (see RESEARCH.md):
 *  - 120Hz physics substeps + swept landing: no more tunnelling
 *    through floors at speed;
 *  - head-corner correction, coyote 0.12s, jump buffer 0.15s,
 *    variable jump with a 1-tile minimum hop, apex hang;
 *  - hurtboxes inset on both sides, spikes only bite low,
 *    1.6s i-frames, knockback away from danger;
 *  - checkpoints refill hearts; falling costs one heart and
 *    respawns you at the last checkpoint (never a silent trap);
 *  - camera look-ahead + vertical dead-zone band + snap on
 *    respawn; kill plane makes every fall visible and honest;
 *  - telegraphs: bats pose+chirp before diving, drones mark the
 *    ground before bombing, the King marks his slam target;
 *  - hit-stop on impacts, dust, squash & stretch, rumble.
 * ============================================================ */
"use strict";

/* ---------------- constants ---------------- */
const T = 32;
const W = 960, H = 540;

// movement (px/s)
const MOVE      = 280;   // top run speed
const GND_ACC   = 3200;
const AIR_ACC   = 2200;
const GND_FRIC  = 2800;
const AIR_FRIC  = 600;

// jump
const JUMP_V    = 700;   // full-hold jump
const GRAV_RISE = 1800;  // gravity while rising
const GRAV_FALL = 2500;  // gravity while falling (snappier arcs)
const GRAV_APEX = 900;   // floaty apex while jump is held
const MAX_FALL  = 950;
const JUMP_CUT  = 340;   // releasing jump caps rise here -> 1-tile min hop
const COYOTE    = 0.12;  // grace after leaving a ledge
const BUFFER    = 0.15;  // early press remembered
const STEP      = 1 / 120; // physics substep

const IFRAMES   = 1.6;   // mercy window after a hit

const cv  = document.getElementById("game");
const ctx = cv.getContext("2d");

/* ---------------- state ---------------- */
let state = "title";          // title|howto|play|pause|clear|gameover|ending
let levelIndex = 0;
let lv = null, tiles = [], Wd = 0, Hd = 0;
let player = null;
let enemies = [], sparksArr = [], checkpoints = [], heartsArr = [];
let hazards = [], particles = [];
let platforms = [];           // moving platforms (px based)
let boss = null;
let cam = { x: 0, y: 0 };
let shake = 0, hitstop = 0;
let globalT = 0, levelTitleT = 0;
let stats = { sparks: 0, deaths: 0, stomps: 0 };
let respawn = { x: 64, y: 300 };
let menuIndex = 0;
let transition = 0;           // fade-in after respawn / level load
let hbT = 0;                  // heartbeat timer at 1 heart
let sparkleT = 0;

/* ---------------- helpers ---------------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

function tileAt(x, y) {
  if (x < 0 || y < 0 || y >= Hd || x >= Wd) return ".";
  return tiles[y][x];
}
const solidAt = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === "#";
const onewayAt = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === "=";

function hurtBox(p) { return { x: p.x + 4, y: p.y + 3, w: p.w - 8, h: p.h - 6 }; }
function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/* ---------------- level loading ---------------- */
function loadLevel(i) {
  levelIndex = i;
  lv = Levels.all[i]();
  tiles = lv.grid.map(r => r.split(""));
  Hd = tiles.length; Wd = tiles[0].length;

  // moving platforms (tile coords -> px)
  platforms = (lv.platforms || []).map(p => ({
    x: p.x * T, y: p.y * T, w: p.w * T, h: 14,
    x0: p.x * T, x1: p.x2 * T, y0: p.y * T, y1: p.y2 * T,
    speed: p.speed, dir: 1, t: 0, dx: 0, dy: 0,
  }));

  enemies = lv.enemies.map(e => makeEnemy(e));
  sparksArr = lv.sparks.map(s => ({ x: s.x * T + 8, y: s.y * T + 8, taken: false, t: Math.random() * 6 }));
  checkpoints = lv.checkpoints.map(c => ({ x: c.x, y: c.y, on: false }));
  heartsArr = (lv.hearts || []).map(h => ({ x: h.x * T + 8, y: h.y * T + 8, taken: false, t: Math.random() * 6 }));
  hazards = [];
  particles = [];
  boss = lv.boss ? makeBoss() : null;

  respawn = spawnPoint(lv.spawn);
  player = makePlayer(respawn.x, respawn.y);
  cam.x = 0; cam.y = 0;
  snapCamera();
  levelTitleT = 3.2;
  transition = 0.5;
  hbT = 0;
  AudioSys.playMusic(lv.music);
}

function spawnPoint(s) {
  // s.y is the surface row; stand the player on top of it
  return { x: s.x * T + 6, y: s.y * T - 27 };
}

function makePlayer(x, y) {
  return {
    x, y, w: 20, h: 26, vx: 0, vy: 0,
    face: 1, grounded: false, coyote: 0, buffer: 0,
    jumpHeld: false, dropT: 0, acc: 0,
    squash: 0, stretch: 0, inv: 0, anim: 0,
    hearts: 3, onPlat: null,
  };
}

function makeEnemy(e) {
  const base = { type: e.type, x: e.x * T, y: e.y * T, t: Math.random() * 6, dead: false, deadT: 0 };
  if (e.type === "walker")  return Object.assign(base, { w: 26, h: 20, vx: 60, vy: 0, dir: 1 });
  if (e.type === "hopper")  return Object.assign(base, { w: 24, h: 20, vx: 0, vy: 0, hopT: rnd(0.5, 1.5) });
  if (e.type === "bat")     return Object.assign(base, { w: 24, h: 18, vx: 0, vy: 0, hx: e.x * T, hy: e.y * T, dive: 0, tell: 0, dvx: 0, dvy: 0 });
  if (e.type === "drone")   return Object.assign(base, { w: 28, h: 18, vx: 50, dir: 1, x0: (e.x - 3) * T, x1: (e.x + 3) * T, cool: rnd(1, 2.5), markT: 0, markX: 0 });
  return base;
}

function makeBoss() {
  return {
    x: Wd * T / 2 - 60, y: 4 * T, w: 122, h: 110,
    vx: 0, vy: 0, hp: 3, maxHp: 3,
    phase: "intro", t: 0,
    floorY: (Hd - 3) * T,
    hoverY: 4.5 * T,
    targetX: 0, slamState: 0, // 0 idle 1 windup 2 falling 3 stunned
    gearTimer: 2, waveTimer: 4,
    flash: 0, face: -1,
  };
}

/* ---------------- particles ---------------- */
function burst(x, y, n, color, speed, grav) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(speed * 0.3, speed);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3,
      life: rnd(0.3, 0.7), t: 0, color, r: rnd(2, 4), grav: grav === undefined ? 600 : grav,
    });
  }
}
function dust(x, y, n) {
  for (let i = 0; i < n; i++)
    particles.push({
      x: x + rnd(-8, 8), y, vx: rnd(-40, 40), vy: rnd(-60, -10),
      life: rnd(0.25, 0.5), t: 0, color: "#c9b8a4", r: rnd(2, 3.5), grav: 200,
    });
}
function updateParticles(dt) {
  for (const p of particles) {
    p.t += dt;
    p.vy += p.grav * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  particles = particles.filter(p => p.t < p.life);
  // ambient sparkles at secret spots
  sparkleT -= dt;
  if (sparkleT <= 0 && lv.sparkles) {
    sparkleT = 0.12;
    for (const s of lv.sparkles) {
      if (Math.abs(s.x * T - cam.x - W / 2) < W) particles.push({
        x: s.x * T + rnd(6, 26), y: s.y * T + rnd(6, 26),
        vx: rnd(-6, 6), vy: rnd(-22, -8), life: rnd(0.6, 1.1), t: 0,
        color: "#ffd24a", r: rnd(1.2, 2.2), grav: 0,
      });
    }
  }
}

/* ---------------- camera ---------------- */
function camTarget() {
  const mapW = Wd * T, mapH = Hd * T;
  const pcx = player.x + player.w / 2, pcy = player.y + player.h / 2;
  let tx, ty;
  if (mapW <= W) tx = (mapW - W) / 2;
  else {
    // look ahead in the running direction so you see what is coming
    const look = player.face * (60 + Math.min(Math.abs(player.vx), MOVE) * 0.25);
    tx = clamp(pcx + look - W / 2, 0, mapW - W);
  }
  if (mapH <= H) ty = (mapH - H) / 2;
  else {
    // vertical dead-zone band: small hops never scroll the camera
    const top = cam.y + H * 0.42, bot = cam.y + H * 0.72;
    ty = cam.y;
    if (pcy < top) ty = pcy - H * 0.42;
    else if (pcy > bot) ty = pcy - H * 0.72;
    ty = clamp(ty, 0, mapH - H);
  }
  return { tx, ty };
}
function updateCamera(dt) {
  const { tx, ty } = camTarget();
  cam.x += (tx - cam.x) * (1 - Math.exp(-6 * dt));
  cam.y += (ty - cam.y) * (1 - Math.exp(-8 * dt));
}
function snapCamera() {
  if (!player) return;
  const { tx, ty } = camTarget();
  cam.x = tx; cam.y = ty;
}

/* ---------------- player physics (fixed substeps) ---------------- */
function updatePlayer(dt) {
  const p = player;
  p.anim += dt;
  if (p.inv > 0) p.inv -= dt;
  if (p.squash > 0) p.squash -= dt * 4;
  if (p.stretch > 0) p.stretch -= dt * 4;
  if (levelTitleT > 0) levelTitleT -= dt;
  if (transition > 0) transition -= dt;

  // ride moving platform
  if (p.onPlat) { p.x += p.onPlat.dx; p.y += p.onPlat.dy; }

  // input (read once per frame)
  let dir = 0;
  if (Input.down("left")) dir -= 1;
  if (Input.down("right")) dir += 1;
  if (dir !== 0) p.face = dir;
  p.jumpHeld = Input.down("jump");
  if (Input.pressed("jump")) p.buffer = BUFFER;
  // variable jump height: release caps the rise (min hop = 1 tile)
  if (Input.released("jump") && p.vy < -JUMP_CUT) p.vy = -JUMP_CUT;

  // fixed substeps: collision can never tunnel at any frame rate
  p.acc = (p.acc || 0) + dt;
  let guard = 0;
  while (p.acc >= STEP && guard++ < 40) {
    p.acc -= STEP;
    substep(p, STEP, dir);
  }

  // hazards / pickups / checkpoints are frame-rate checks
  checkSpikes(p);
  checkPickups(p, dt);
  checkKillPlane(p);
}

function substep(p, h, dir) {
  p.coyote -= h; p.buffer -= h; if (p.dropT > 0) p.dropT -= h;

  // horizontal accel / friction
  const acc = p.grounded ? GND_ACC : AIR_ACC;
  if (dir !== 0) {
    p.vx += dir * acc * h;
    if (Math.abs(p.vx) > MOVE) p.vx = Math.sign(p.vx) * MOVE;
  } else {
    const fr = (p.grounded ? GND_FRIC : AIR_FRIC) * h;
    if (Math.abs(p.vx) <= fr) p.vx = 0; else p.vx -= Math.sign(p.vx) * fr;
  }

  // jump (with drop-through when holding down on a one-way platform)
  if (p.buffer > 0 && p.coyote > 0) {
    const feetRow = Math.floor((p.y + p.h + 2) / T);
    const belowOneway = onewayAt(p.x + p.w / 2, p.y + p.h + 2) && !solidAt(p.x + p.w / 2, p.y + p.h + 2);
    if (Input.down("down") && (belowOneway || p.onPlat)) {
      p.dropT = 0.22; p.grounded = false; p.onPlat = null; p.buffer = 0;
    } else {
      p.vy = -JUMP_V; p.grounded = false; p.coyote = 0; p.buffer = 0;
      p.stretch = 1; p.onPlat = null;
      AudioSys.sfx("jump");
      dust(p.x + p.w / 2, p.y + p.h, 4);
    }
  }

  // gravity shaping: rise, floaty apex while held, snappy fall
  let g = p.vy < 0 ? GRAV_RISE : GRAV_FALL;
  if (p.jumpHeld && Math.abs(p.vy) < 160) g = GRAV_APEX;
  p.vy = Math.min(p.vy + g * h, MAX_FALL);

  moveAndCollide(p, h);
}

function moveAndCollide(p, h) {
  const prevBottom = p.y + p.h;
  const wasGrounded = p.grounded;

  /* horizontal */
  p.x += p.vx * h;
  if (p.vx > 0) {
    const edge = p.x + p.w;
    if (solidAt(edge, p.y + 2) || solidAt(edge, p.y + p.h / 2) || solidAt(edge, p.y + p.h - 2)) {
      p.x = Math.floor(edge / T) * T - p.w - 0.01; p.vx = 0;
    }
  } else if (p.vx < 0) {
    if (solidAt(p.x, p.y + 2) || solidAt(p.x, p.y + p.h / 2) || solidAt(p.x, p.y + p.h - 2)) {
      p.x = (Math.floor(p.x / T) + 1) * T + 0.01; p.vx = 0;
    }
  }
  // level edge walls
  p.x = clamp(p.x, 0, Wd * T - p.w);

  /* vertical with swept row scan: feet can cross at most one row per substep,
     and every row crossed is tested, so thick floors can never be skipped */
  p.y += p.vy * h;
  p.grounded = false; p.onPlat = null;
  if (p.vy > 0) {
    const foot = p.y + p.h;
    const ty0 = Math.floor(prevBottom / T), ty1 = Math.floor(foot / T);
    let landed = false;
    for (let ty = ty0; ty <= ty1 && !landed; ty++) {
      for (const cx of [p.x + 3, p.x + p.w - 3]) {
        const t = tileAt(Math.floor(cx / T), ty);
        if (t === "#") { landOn(p, ty * T); landed = true; break; }
        if (t === "=" && p.dropT <= 0 && prevBottom <= ty * T + 6) { landOn(p, ty * T); landed = true; break; }
      }
    }
    // moving platforms
    if (!landed && p.vy >= 0) {
      for (const pl of platforms) {
        if (p.x + p.w > pl.x && p.x < pl.x + pl.w &&
            prevBottom <= pl.y + 8 && p.y + p.h >= pl.y && p.y + p.h <= pl.y + pl.h + 14) {
          landOn(p, pl.y); p.onPlat = pl; landed = true; break;
        }
      }
    }
  } else if (p.vy < 0) {
    // head bump + corner correction
    const hl = solidAt(p.x + 3, p.y), hr = solidAt(p.x + p.w - 3, p.y);
    if (hl || hr) {
      let nudged = false;
      const bodyFree = (nx) => !solidAt(nx + 3, p.y) && !solidAt(nx + p.w - 3, p.y) &&
        !solidAt(nx + 3, p.y + p.h / 2) && !solidAt(nx + p.w - 3, p.y + p.h / 2);
      if (hl && !hr) {
        const nx = (Math.floor((p.x + 3) / T) + 1) * T + 0.01;
        if (nx - p.x > 0 && nx - p.x <= 10 && bodyFree(nx)) { p.x = nx; nudged = true; }
      } else if (hr && !hl) {
        const nx = Math.floor((p.x + p.w - 3) / T) * T - p.w - 0.01;
        if (p.x - nx > 0 && p.x - nx <= 10 && bodyFree(nx)) { p.x = nx; nudged = true; }
      }
      if (!nudged) { p.y = (Math.floor(p.y / T) + 1) * T + 0.01; p.vy = 0; }
    }
  }

  if (p.grounded) {
    p.coyote = COYOTE;
    if (!wasGrounded) {
      p.squash = 1;
      if (p.vy > 350) { AudioSys.sfx("land"); dust(p.x + p.w / 2, p.y + p.h, 6); }
    }
  }
}

function landOn(p, surfaceY) {
  const fast = p.vy;
  p.y = surfaceY - p.h - 0.01;
  p.vy = 0;
  p.grounded = true;
  if (fast > 500) p.squash = 1;
}

/* ---------------- hazards & damage ---------------- */
function checkSpikes(p) {
  if (p.inv > 0) return;
  const hb = hurtBox(p);
  const x0 = Math.floor(hb.x / T), x1 = Math.floor((hb.x + hb.w) / T);
  const y0 = Math.floor(hb.y / T), y1 = Math.floor((hb.y + hb.h) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tileAt(tx, ty) !== "^") continue;
    // spikes only bite the lower ~60% of the tile: forgiving hurtbox
    const sb = { x: tx * T + 4, y: ty * T + 12, w: T - 8, h: T - 12 };
    if (overlap(hb, sb)) { hurtPlayer(false, tx * T + T / 2); return; }
  }
}

function checkKillPlane(p) {
  const killY = (lv.killY !== undefined ? lv.killY : Hd + 1.5) * T;
  if (p.y > killY) hurtPlayer(true, p.x);
}

function hurtPlayer(fell, srcX) {
  const p = player;
  if (!fell && p.inv > 0) return;
  p.hearts--;
  stats.deaths++;
  hitstop = 0.06;
  shake = Math.max(shake, 6);
  AudioSys.sfx("hurt");
  Input.rumble(0.5, 140);
  burst(p.x + p.w / 2, p.y + p.h / 2, 14, "#ff8c42", 220, 500);

  if (p.hearts <= 0) {
    state = "gameover";
    AudioSys.stopMusic();
    AudioSys.sfx("gameover");
    return;
  }

  if (fell) {
    // honest pit: one heart, back to the last checkpoint
    p.x = respawn.x; p.y = respawn.y;
    p.vx = 0; p.vy = 0;
    p.inv = IFRAMES;
    transition = 0.35;
    snapCamera();
    burst(p.x + p.w / 2, p.y + p.h / 2, 10, "#9ad1ff", 160, 300);
    AudioSys.sfx("fall");
  } else {
    // knockback away from the danger, never into it
    p.vy = -300;
    p.vx = (p.x + p.w / 2 < srcX ? -1 : 1) * 180;
    p.inv = IFRAMES;
  }
}

/* ---------------- enemies (all telegraphed) ---------------- */
function updateEnemies(dt) {
  const p = player;
  for (const e of enemies) {
    e.t += dt;
    if (e.dead) { e.deadT += dt; continue; }

    if (e.type === "walker") {
      e.vy = Math.min(e.vy + GRAV_FALL * dt, MAX_FALL);
      e.x += e.vx * dt;
      // turn at walls and ledges (never walks off a cliff)
      const aheadX = e.vx > 0 ? e.x + e.w + 2 : e.x - 2;
      const footY = e.y + e.h + 4;
      if (solidAt(aheadX, e.y + e.h / 2) || !solidAt(aheadX, footY)) {
        e.vx *= -1; e.dir *= -1;
      }
      e.y += e.vy * dt;
      const ty = Math.floor((e.y + e.h) / T);
      for (const cx of [e.x + 3, e.x + e.w - 3]) {
        if (tileAt(Math.floor(cx / T), ty) === "#" && e.y + e.h > ty * T) {
          e.y = ty * T - e.h; e.vy = 0; break;
        }
      }
    }

    if (e.type === "hopper") {
      e.vy = Math.min(e.vy + GRAV_FALL * dt, MAX_FALL);
      e.x += e.vx * dt;
      const aheadX = e.vx > 0 ? e.x + e.w + 2 : e.x - 2;
      if (solidAt(aheadX, e.y + e.h / 2)) { e.vx *= -1; }
      e.y += e.vy * dt;
      const ty = Math.floor((e.y + e.h) / T);
      let grounded = false;
      for (const cx of [e.x + 3, e.x + e.w - 3]) {
        if (tileAt(Math.floor(cx / T), ty) === "#" && e.y + e.h > ty * T) {
          e.y = ty * T - e.h; e.vy = 0; grounded = true; break;
        }
      }
      if (grounded) {
        e.hopT -= dt;
        if (e.hopT <= 0) {
          e.vy = -430;
          e.vx = (p.x > e.x ? 1 : -1) * 90;
          e.hopT = rnd(1.1, 1.9);
          AudioSys.sfx("hop");
        }
      }
    }

    if (e.type === "bat") {
      if (e.tell > 0) {
        // telegraph: pose in place, wings spread, chirp already played
        e.tell -= dt;
        if (e.tell <= 0) {
          e.dive = 1;
          const dx = (p.x + p.w / 2) - (e.x + e.w / 2);
          const dy = (p.y + p.h / 2) - (e.y + e.h / 2);
          const d = Math.max(1, Math.hypot(dx, dy));
          e.dvx = (dx / d) * 260; e.dvy = (dy / d) * 260;
        }
      } else if (e.dive) {
        e.x += e.dvx * dt; e.y += e.dvy * dt;
        e.diveT = (e.diveT || 0) + dt;
        if (e.diveT > 0.55 || solidAt(e.x + e.w / 2, e.y + e.h / 2)) {
          e.dive = 0; e.diveT = 0;
        }
      } else {
        // hover home; start a telegraphed dive when the player is close
        e.x = lerp(e.x, e.hx + Math.sin(e.t * 1.7) * 26, 1 - Math.exp(-3 * dt));
        e.y = lerp(e.y, e.hy + Math.sin(e.t * 2.3) * 10, 1 - Math.exp(-3 * dt));
        const dx = p.x - e.x, dy = p.y - e.y;
        if (dx * dx + dy * dy < 190 * 190 && Math.abs(dx) < 150 && dy > -40 && dy < 160) {
          e.tell = 0.35;
          AudioSys.sfx("batwarn");
        }
      }
    }

    if (e.type === "drone") {
      e.x += e.vx * dt;
      if (e.x < e.x0) { e.x = e.x0; e.vx = Math.abs(e.vx); }
      if (e.x > e.x1) { e.x = e.x1; e.vx = -Math.abs(e.vx); }
      e.y += Math.sin(e.t * 3) * 6 * dt;
      if (e.markT > 0) {
        // ground marker counting down to the drop
        e.markT -= dt;
        if (e.markT <= 0) {
          hazards.push({ x: e.x + e.w / 2, y: e.y + e.h, vx: 0, vy: 80, r: 8, grav: 800, boom: true, t: 0 });
          AudioSys.sfx("drop");
        }
      } else {
        e.cool -= dt;
        if (e.cool <= 0 && Math.abs(p.x - e.x) < 220 && p.y > e.y) {
          // find the ground below before promising a bomb
          let gy = -1;
          for (let ty = Math.floor((e.y + e.h) / T) + 1; ty < Hd; ty++)
            if (tileAt(Math.floor((e.x + e.w / 2) / T), ty) === "#") { gy = ty * T; break; }
          if (gy > 0) { e.markT = 0.5; e.markX = e.x + e.w / 2; e.markY = gy; AudioSys.sfx("marker"); }
          e.cool = rnd(2.2, 3.4);
        }
      }
    }

    // contact with the player (ignored while rising, so a bounce or a
    // jump-through never turns into a hit you did not see coming)
    const hb = hurtBox(p);
    const eb = { x: e.x + 3, y: e.y + 3, w: e.w - 6, h: e.h - 6 };
    if (overlap(hb, eb) && p.vy >= 0) {
      // generous stomp window: feet within the top 75% of the enemy
      const stomp = p.vy > 40 && (p.y + p.h - e.y) < e.h * 0.75;
      if (stomp) {
        e.dead = true; stats.stomps++;
        p.vy = Input.down("jump") ? -460 : -330;   // bounce (higher if held)
        p.buffer = 0;
        hitstop = 0.05; shake = Math.max(shake, 3);
        AudioSys.sfx("stomp");
        Input.rumble(0.3, 70);
        burst(e.x + e.w / 2, e.y + e.h / 2, 12, "#ffb347", 200, 500);
        if (p.hearts < 3 && Math.random() < 0.3)
          heartsArr.push({ x: e.x + e.w / 2 - 8, y: e.y + 4, taken: false, t: 0 });
      } else {
        hurtPlayer(false, e.x + e.w / 2);
      }
    }
  }
  enemies = enemies.filter(e => !e.dead || e.deadT < 0.5);
}

/* ---------------- bombs / shockwaves ---------------- */
function updateHazards(dt) {
  const p = player;
  for (const h of hazards) {
    h.t += dt;
    if (h.grav) h.vy = (h.vy || 0) + h.grav * dt;
    h.x += (h.vx || 0) * dt; h.y += (h.vy || 0) * dt;
    if (h.boom) {
      // explode on the ground
      const ty = Math.floor((h.y + h.r) / T);
      if (tileAt(Math.floor(h.x / T), ty) === "#" && h.y + h.r > ty * T) {
        h.dead = true;
        burst(h.x, h.y, 16, "#ff8c42", 240, 400);
        AudioSys.sfx("boom");
        shake = Math.max(shake, 5);
        const hb = hurtBox(p);
        const db = { x: h.x - 34, y: h.y - 34, w: 68, h: 68 };
        if (overlap(hb, db)) hurtPlayer(false, h.x);
      }
    }
    if (h.type === "wave") {
      // shockwave: a low triangle you can jump
      const hb = hurtBox(p);
      const wb = { x: h.x - h.w / 2, y: h.y - h.h, w: h.w, h: h.h };
      if (overlap(hb, wb)) hurtPlayer(false, h.x);
    }
    if (h.type === "gear") {
      const hb = hurtBox(p);
      const gb = { x: h.x - h.r, y: h.y - h.r, w: h.r * 2, h: h.r * 2 };
      if (overlap(hb, gb)) {
        hurtPlayer(false, h.x);
        h.dead = true;
        burst(h.x, h.y, 12, "#c9a227", 200, 400);
      }
      // shatter on the floor instead of sinking through it
      const gty = Math.floor((h.y + h.r) / T);
      if (tileAt(Math.floor(h.x / T), gty) === "#" && h.y + h.r > gty * T) {
        h.dead = true;
        burst(h.x, h.y, 8, "#c9a227", 160, 400);
      }
      if (h.y > Hd * T + 60) h.dead = true;
    }
    if (h.type === "wave" && (h.x < 70 || h.x > Wd * T - 70)) h.dead = true;
  }
  hazards = hazards.filter(h => !h.dead);
}

/* ---------------- moving platforms ---------------- */
function updatePlatforms(dt) {
  for (const pl of platforms) {
    const px = pl.x, py = pl.y;
    pl.t += dt * pl.speed * pl.dir;
    if (pl.y0 === pl.y1) {           // horizontal ferry
      pl.x = lerp(pl.x0, pl.x1, (Math.sin(pl.t / T * 0.9) + 1) / 2);
    } else {                          // vertical lift
      pl.y = lerp(pl.y0, pl.y1, (Math.sin(pl.t / T * 0.9) + 1) / 2);
    }
    pl.dx = pl.x - px; pl.dy = pl.y - py;
  }
}

/* ---------------- pickups ---------------- */
function checkPickups(p, dt) {
  const pb = { x: p.x, y: p.y, w: p.w, h: p.h };
  for (const s of sparksArr) {
    if (s.taken) continue;
    s.t += dt;
    if (overlap(pb, { x: s.x - 4, y: s.y - 4, w: 24, h: 24 })) {
      s.taken = true; stats.sparks++;
      AudioSys.sfx("spark");
      burst(s.x + 8, s.y + 8, 6, "#ffd24a", 120, 100);
    }
  }
  for (const h of heartsArr) {
    if (h.taken) continue;
    h.t += dt;
    if (overlap(pb, { x: h.x - 6, y: h.y - 6, w: 28, h: 28 })) {
      h.taken = true;
      if (p.hearts < 3) {
        p.hearts = Math.min(3, p.hearts + 1);
        AudioSys.sfx("heart");
      } else {
        stats.sparks++;
        AudioSys.sfx("spark");
      }
      burst(h.x + 8, h.y + 8, 10, "#ff6b81", 150, 200);
    }
  }
  for (const c of checkpoints) {
    if (c.on) continue;
    if (overlap(pb, { x: c.x * T - 6, y: c.y * T - 40, w: 44, h: 72 })) {
      c.on = true;
      respawn = { x: c.x * T + 6, y: c.y * T - 27 };
      p.hearts = 3;
      AudioSys.sfx("checkpoint");
      burst(c.x * T + 16, c.y * T - 24, 16, "#7CFFB2", 180, 200);
    }
  }
  // goal
  if (lv.goal && !lv._cleared) {
    const g = lv.goal;
    if (overlap(pb, { x: g.x * T - 4, y: g.y * T - 56, w: 40, h: 88 })) {
      lv._cleared = true;
      state = "clear";
      AudioSys.sfx("fanfare");
      burst(g.x * T + 16, g.y * T - 24, 24, "#9ad1ff", 240, 200);
    }
  }
}

/* ---------------- the Clockwork King ---------------- */
function updateBoss(dt) {
  const b = boss, p = player;
  if (!b) return;
  b.t += dt;
  if (b.flash > 0) b.flash -= dt;
  b.face = p.x + p.w / 2 < b.x + b.w / 2 ? -1 : 1;

  if (b.phase === "intro") {
    if (b.t > 2) { b.phase = "fight"; b.t = 0; }
    return;
  }

  if (b.slamState === 3) {           // stunned: core is open
    b.t2 = (b.t2 || 0) + dt;
    b.y = lerp(b.y, b.floorY - b.h / 2, 1 - Math.exp(-6 * dt));
    if (b.t2 > 2.4) { b.slamState = 0; b.t2 = 0; b.vy = -300; }
  }

  // stomp the exposed core while stunned
  if (b.slamState === 3) {
    const core = { x: b.x + b.w / 2 - 16, y: b.y - b.h / 2 - 10, w: 32, h: 26 };
    const hb = hurtBox(p);
    if (overlap(hb, core) && p.vy > 60) {
      b.hp--; b.flash = 0.4; b.slamState = 0; b.vy = -350;
      stats.stomps++;
      hitstop = 0.09; shake = Math.max(shake, 8);
      AudioSys.sfx("bossHit");
      Input.rumble(0.8, 220);
      burst(b.x + b.w / 2, b.y - b.h / 2, 24, "#ffd24a", 280, 400);
      if (b.hp <= 0) { killBoss(); return; }
    }
  }

  // movement / attack brain
  if (b.slamState === 0) {
    // hover and drift toward the player
    const tx = clamp(p.x + p.w / 2 - b.w / 2, 140, Wd * T - 140 - b.w);
    b.x = lerp(b.x, tx, 1 - Math.exp(-1.2 * dt));
    b.y = lerp(b.y, b.hoverY, 1 - Math.exp(-2 * dt));
    b.gearTimer -= dt; b.waveTimer -= dt;

    if (b.gearTimer <= 0) {
      // arcing gear projectile, telegraphed by sound
      b.gearTimer = clamp(3.4 - b.hp * 0.5, 1.8, 3.4);
      const gx = b.x + b.w / 2, gy = b.y + 30;
      const dx = (p.x + p.w / 2) - gx;
      hazards.push({ type: "gear", x: gx, y: gy, vx: clamp(dx * 0.9, -260, 260), vy: -220, r: 12, grav: 620, t: 0 });
      AudioSys.sfx("gear");
    }
    if (b.waveTimer <= 0 && b.hp < 3) {
      // slam: marks the target on the floor first, then falls
      b.waveTimer = clamp(5.5 - (3 - b.hp) * 1.2, 2.6, 5.5);
      b.slamState = 1; b.t2 = 0;
      b.targetX = clamp(p.x + p.w / 2, 160, Wd * T - 160);
      AudioSys.sfx("slamwind");
    }
  }

  if (b.slamState === 1) {           // windup: floor marker blinks
    b.t2 += dt;
    b.x = lerp(b.x, b.targetX - b.w / 2, 1 - Math.exp(-4 * dt));
    b.y = lerp(b.y, b.hoverY - 20, 1 - Math.exp(-3 * dt));
    if (b.t2 > 0.8) { b.slamState = 2; b.vy = 0; }
  }

  if (b.slamState === 2) {           // falling
    b.vy += 2600 * dt;
    b.y += b.vy * dt;
    if (b.y + b.h / 2 >= b.floorY) {
      b.y = b.floorY - b.h / 2;
      b.slamState = 3; b.t2 = 0;
      shake = Math.max(shake, 10);
      AudioSys.sfx("bossSlam");
      Input.rumble(0.6, 180);
      burst(b.x + b.w / 2, b.floorY, 20, "#c9a227", 260, 500);
      // two shockwaves run outward; jump them or stand on the refuge steps
      hazards.push({ type: "wave", x: b.x - 20, y: b.floorY, vx: -260, w: 30, h: 26, t: 0 });
      hazards.push({ type: "wave", x: b.x + b.w + 20, y: b.floorY, vx: 260, w: 30, h: 26, t: 0 });
      // mercy: a heart appears on a refuge step if you are hurt
      if (p.hearts < 3) {
        const spot = Math.random() < 0.5 ? { x: 6, y: 11 } : { x: 23, y: 11 };
        heartsArr.push({ x: spot.x * T + 8, y: spot.y * T + 8, taken: false, t: 0 });
      }
    }
  }

  // boss body hurts on contact (unless stunned core window)
  const hb = hurtBox(p);
  const bb = { x: b.x + 10, y: b.y - b.h / 2 + 10, w: b.w - 20, h: b.h - 10 };
  if (b.slamState !== 3 && overlap(hb, bb)) hurtPlayer(false, b.x + b.w / 2);
}

function killBoss() {
  boss = null;
  stats.stomps++;
  shake = 14;
  AudioSys.sfx("bossdie");
  burst(Wd * T / 2, 8 * T, 60, "#ffd24a", 400, 300);
  hazards = [];
  setTimeout(() => { if (state === "play") { state = "ending"; AudioSys.stopMusic(); AudioSys.playMusic("ending"); } }, 1400);
}

/* ---------------- master update ---------------- */
function update(dt) {
  globalT += dt;
  shake = Math.max(0, shake - dt * 30);

  if (state === "play") {
    if (hitstop > 0) { hitstop -= dt; return; }   // impact freeze
    updatePlatforms(dt);
    updatePlayer(dt);
    updateEnemies(dt);
    updateBoss(dt);
    updateHazards(dt);
    updateParticles(dt);
    updateCamera(dt);
    // heartbeat warning at one heart
    hbT -= dt;
    if (player.hearts === 1 && hbT <= 0) { hbT = 1.1; AudioSys.sfx("heartbeat"); }
  } else {
    updateParticles(dt);
  }
}

/* ============================================================
 * drawing
 * ============================================================ */
function drawGear(x, y, r, teeth, rot, color, hole) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + 0.18) * (r + 6), Math.sin(a + 0.18) * (r + 6));
    ctx.lineTo(Math.cos(a2 - 0.18) * (r + 6), Math.sin(a2 - 0.18) * (r + 6));
    ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
  }
  ctx.closePath(); ctx.fill();
  if (hole) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
}

function drawBackground() {
  const theme = lv ? lv.theme : "meadow";
  const t = globalT;
  if (theme === "meadow") {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#6db3e8"); g.addColorStop(0.6, "#a8d8f0"); g.addColorStop(1, "#d8ecd4");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // sun
    ctx.fillStyle = "rgba(255,240,180,0.9)";
    ctx.beginPath(); ctx.arc(W - 140, 90, 42, 0, Math.PI * 2); ctx.fill();
    // parallax hills
    for (const [f, col, amp, base] of [[0.15, "#7fae6f", 60, 380], [0.3, "#5f9455", 90, 440]]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) {
        const wx = x + cam.x * f;
        ctx.lineTo(x, base + Math.sin(wx * 0.004) * amp * 0.5 + Math.sin(wx * 0.011) * amp * 0.3);
      }
      ctx.lineTo(W, H); ctx.fill();
    }
    // clouds
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 260 + 80) - cam.x * 0.1 + t * 6) % (W + 200) - 100;
      const cy = 60 + (i % 3) * 45;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.arc(cx + 24, cy + 6, 16, 0, Math.PI * 2);
      ctx.arc(cx - 24, cy + 8, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === "cave") {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#221c33"); g.addColorStop(1, "#0e0b16");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(120,90,200,0.06)";
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 173) - cam.x * 0.2) % (W + 160) - 80;
      ctx.beginPath(); ctx.arc(cx, 100 + (i % 4) * 110, 60 + (i % 3) * 30, 0, Math.PI * 2); ctx.fill();
    }
  } else if (theme === "sky") {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#274b8f"); g.addColorStop(0.55, "#6fa8dc"); g.addColorStop(1, "#ffd9a0");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stars up high
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 24; i++) {
      const sx = (i * 137) % W, sy = (i * 71) % (H * 0.5);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
      ctx.globalAlpha = tw * clamp(1 - sy / (H * 0.5), 0, 1);
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    // drifting cloud bands
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 210 + 60) - cam.x * 0.25 + t * 10) % (W + 240) - 120;
      const cy = 120 + (i % 3) * 130 - cam.y * 0.05;
      ctx.beginPath(); ctx.ellipse(cx, cy, 70, 16, 0, 0, Math.PI * 2); ctx.fill();
    }
    // cloud sea at the kill plane
    const seaY = (lv.killY !== undefined ? lv.killY : Hd) * T - cam.y;
    if (seaY < H + 60) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 24)
        ctx.lineTo(x, seaY + Math.sin(x * 0.05 + t * 1.5) * 8);
      ctx.lineTo(W, H); ctx.fill();
    }
  } else { // hall
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#33243d"); g.addColorStop(1, "#150e1c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // giant background gears
    ctx.globalAlpha = 0.18;
    drawGear(160 - cam.x * 0.1, 140, 90, 10, t * 0.2, "#c9a227", true);
    drawGear(W - 150 - cam.x * 0.1, 380, 120, 12, -t * 0.15, "#8a6d1f", true);
    drawGear(W / 2 - cam.x * 0.05, 60, 60, 8, t * 0.3, "#c9a227", true);
    ctx.globalAlpha = 1;
    // pillars
    ctx.fillStyle = "rgba(90,70,110,0.35)";
    for (let i = 0; i < 5; i++) {
      const px = i * 240 - (cam.x * 0.3) % 240;
      ctx.fillRect(px, 0, 34, H);
    }
  }
}

function drawTiles() {
  const theme = lv.theme;
  const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(Wd - 1, Math.ceil((cam.x + W) / T));
  const y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(Hd - 1, Math.ceil((cam.y + H) / T));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const t = tiles[ty][tx];
      const x = tx * T, y = ty * T;
      if (t === "#") {
        const open = tileAt(tx, ty - 1) !== "#";
        if (theme === "meadow") {
          ctx.fillStyle = "#7a4f2c"; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "#8f6239";
          ctx.fillRect(x + 4, y + 10, 6, 5); ctx.fillRect(x + 20, y + 20, 5, 4);
          if (open) {
            ctx.fillStyle = "#58c470"; ctx.fillRect(x, y, T, 10);
            ctx.fillStyle = "#7ade8b"; ctx.fillRect(x, y, T, 4);
          }
        } else if (theme === "cave") {
          ctx.fillStyle = "#443d58"; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "#575070";
          if (open) ctx.fillRect(x, y, T, 6);
          ctx.fillRect(x + 6, y + 14, 8, 6); ctx.fillRect(x + 20, y + 24, 6, 4);
        } else if (theme === "sky") {
          ctx.fillStyle = "#b9c8de"; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "#d3deed";
          if (open) { ctx.fillRect(x, y, T, 8); ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, T, 3); }
          ctx.fillStyle = "#a4b4cc"; ctx.fillRect(x + 8, y + 16, 7, 5);
        } else {
          ctx.fillStyle = "#4e4260"; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "#5d5072";
          if (open) ctx.fillRect(x, y, T, 6);
          ctx.fillStyle = "#c9a227";
          ctx.fillRect(x + 13, y + 13, 6, 6);   // rivet
        }
      } else if (t === "=") {
        ctx.fillStyle = theme === "sky" ? "#e8eef7" : theme === "cave" ? "#6b5a3e" : theme === "hall" ? "#8a6d3f" : "#a8703d";
        ctx.fillRect(x, y + 4, T, 10);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(x, y + 12, T, 2);
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(x, y + 4, T, 3);
      } else if (t === "^") {
        ctx.fillStyle = "#9aa0ac";
        for (let i = 0; i < 4; i++) {
          const sx = x + i * 8;
          ctx.beginPath();
          ctx.moveTo(sx, y + T); ctx.lineTo(sx + 4, y + 10); ctx.lineTo(sx + 8, y + T);
          ctx.fill();
        }
        ctx.fillStyle = "#5d6470";
        ctx.fillRect(x, y + T - 4, T, 4);
      }
    }
  }
}

function drawPlatforms() {
  for (const pl of platforms) {
    ctx.fillStyle = "#8a6d3f";
    ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
    ctx.fillStyle = "#c9a227";
    ctx.fillRect(pl.x, pl.y, pl.w, 4);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(pl.x + 4, pl.y + pl.h - 3, pl.w - 8, 3);
    // little thruster glow
    ctx.fillStyle = "rgba(154,209,255," + (0.4 + 0.3 * Math.sin(globalT * 8)) + ")";
    ctx.beginPath(); ctx.ellipse(pl.x + pl.w / 2, pl.y + pl.h + 4, pl.w * 0.3, 5, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCheckpoints() {
  for (const c of checkpoints) {
    const x = c.x * T + 16, base = c.y * T;
    ctx.fillStyle = "#6b6480";
    ctx.fillRect(x - 3, base - 40, 6, 40);
    if (c.on) {
      const fl = 0.7 + 0.3 * Math.sin(globalT * 6);
      ctx.fillStyle = "rgba(124,255,178," + fl + ")";
      ctx.beginPath(); ctx.arc(x, base - 46, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7CFFB2";
      ctx.beginPath();
      ctx.moveTo(x, base - 58 - 4 * fl); ctx.lineTo(x + 6, base - 46); ctx.lineTo(x - 6, base - 46);
      ctx.fill();
    } else {
      ctx.fillStyle = "#8b84a0";
      ctx.beginPath(); ctx.arc(x, base - 46, 7, 0, Math.PI * 2); ctx.fill();
    }
    // flag
    ctx.fillStyle = c.on ? "#7CFFB2" : "#5d5878";
    ctx.beginPath();
    ctx.moveTo(x + 3, base - 38); ctx.lineTo(x + 22, base - 32); ctx.lineTo(x + 3, base - 26);
    ctx.fill();
  }
}

function drawGoal() {
  if (!lv.goal) return;
  const g = lv.goal, x = g.x * T + 16, base = g.y * T;
  const pul = 0.6 + 0.4 * Math.sin(globalT * 3);
  ctx.fillStyle = "rgba(154,209,255," + 0.25 * pul + ")";
  ctx.beginPath(); ctx.ellipse(x, base - 28, 26, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#9ad1ff"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(x, base - 28, 18, 28, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255," + 0.7 * pul + ")";
  ctx.beginPath(); ctx.ellipse(x, base - 28, 8, 14, 0, 0, Math.PI * 2); ctx.fill();
}

function drawSparks() {
  for (const s of sparksArr) {
    if (s.taken) continue;
    const bob = Math.sin(s.t * 3) * 3;
    ctx.save();
    ctx.translate(s.x + 8, s.y + 8 + bob);
    ctx.rotate(s.t);
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * 3, Math.sin(a + Math.PI / 4) * 3);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawHearts() {
  for (const h of heartsArr) {
    if (h.taken) continue;
    const bob = Math.sin(h.t * 3) * 3;
    const pul = 1 + 0.12 * Math.sin(h.t * 6);
    ctx.save();
    ctx.translate(h.x + 8, h.y + 8 + bob);
    ctx.scale(pul, pul);
    ctx.fillStyle = "rgba(255,107,129,0.3)";
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff6b81";
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.bezierCurveTo(-10, 0, -8, -8, 0, -3);
    ctx.bezierCurveTo(8, -8, 10, 0, 0, 8);
    ctx.fill();
    ctx.restore();
  }
}

function drawEnemies() {
  for (const e of enemies) {
    if (e.dead) {
      ctx.globalAlpha = 1 - e.deadT * 2;
      ctx.fillStyle = "#888";
      ctx.fillRect(e.x, e.y + e.h - 6, e.w, 6);
      ctx.globalAlpha = 1;
      continue;
    }
    if (e.type === "walker") {
      const leg = Math.sin(e.t * 10) * 3;
      ctx.fillStyle = "#7a5c3e";
      ctx.beginPath(); ctx.ellipse(e.x + e.w / 2, e.y + e.h / 2 + 2, e.w / 2, e.h / 2 - 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#5d452e";
      ctx.fillRect(e.x + 4, e.y + e.h - 4 + leg, 5, 4);
      ctx.fillRect(e.x + e.w - 9, e.y + e.h - 4 - leg, 5, 4);
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath(); ctx.arc(e.x + (e.vx > 0 ? e.w - 7 : 7), e.y + 8, 3, 0, Math.PI * 2); ctx.fill();
      drawGear(e.x + e.w / 2, e.y + 6, 6, 6, e.t * 3, "#c9a227", false);
    } else if (e.type === "hopper") {
      const sq = e.vy === 0 ? 0.7 : 1.15;
      ctx.save();
      ctx.translate(e.x + e.w / 2, e.y + e.h);
      ctx.scale(1 / sq, sq);
      ctx.fillStyle = "#4f7ca8";
      ctx.beginPath(); ctx.ellipse(0, -e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#9aa0ac"; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) ctx.arc(0, -4 - i * 4, 6, 0, Math.PI);
      ctx.stroke();
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath(); ctx.arc(0, -e.h / 2 - 2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (e.type === "bat") {
      const flap = Math.sin(e.t * 14) * (e.tell > 0 ? 2 : 6);
      ctx.save();
      ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
      ctx.fillStyle = "#6b4f8f";
      // wings
      ctx.beginPath();
      ctx.moveTo(-4, 0); ctx.quadraticCurveTo(-16, -8 - flap, -22, 2 - flap); ctx.quadraticCurveTo(-12, 4, -4, 4);
      ctx.moveTo(4, 0); ctx.quadraticCurveTo(16, -8 - flap, 22, 2 - flap); ctx.quadraticCurveTo(12, 4, 4, 4);
      ctx.fill();
      ctx.fillStyle = "#8464ad";
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = e.tell > 0 ? "#ff5d5d" : "#ffd24a";
      ctx.beginPath(); ctx.arc(-3, -1, 2, 0, Math.PI * 2); ctx.arc(3, -1, 2, 0, Math.PI * 2); ctx.fill();
      if (e.tell > 0) {
        // exclamation telegraph
        ctx.fillStyle = "#ff5d5d";
        ctx.font = "bold 16px monospace";
        ctx.fillText("!", -2, -14);
      }
      ctx.restore();
    } else if (e.type === "drone") {
      const prop = Math.sin(e.t * 30) * 8;
      ctx.fillStyle = "#5d6470";
      ctx.fillRect(e.x - 2 + prop * 0, e.y - 4, e.w + 4, 3);
      ctx.fillStyle = "#78828f";
      ctx.beginPath(); ctx.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2 - 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff8c42";
      ctx.beginPath(); ctx.arc(e.x + e.w / 2, e.y + e.h / 2, 4, 0, Math.PI * 2); ctx.fill();
      if (e.markT > 0) {
        // ground marker: where the bomb will land
        const pul = 0.5 + 0.5 * Math.sin(e.t * 20);
        ctx.strokeStyle = "rgba(255,93,93," + pul + ")";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(e.markX, e.markY, 16 + 6 * pul, 6 + 2 * pul, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(e.markX - 6, e.markY - 14); ctx.lineTo(e.markX, e.markY - 6); ctx.lineTo(e.markX + 6, e.markY - 14);
        ctx.stroke();
      }
    }
  }
}

function drawBoss() {
  const b = boss;
  if (!b) return;
  const cx = b.x + b.w / 2, cy = b.y;
  // slam target marker
  if (b.slamState === 1) {
    const pul = 0.5 + 0.5 * Math.sin(globalT * 24);
    ctx.strokeStyle = "rgba(255,93,93," + pul + ")";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(b.targetX, b.floorY, 40, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.targetX - 10, b.floorY - 40); ctx.lineTo(b.targetX, b.floorY - 22); ctx.lineTo(b.targetX + 10, b.floorY - 40);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(cx, cy);
  if (b.flash > 0) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(globalT * 60); }
  // body
  ctx.fillStyle = "#8a6d3f";
  ctx.beginPath();
  ctx.moveTo(-b.w / 2, b.h / 2);
  ctx.lineTo(-b.w / 2 + 12, -b.h / 2 + 18);
  ctx.lineTo(b.w / 2 - 12, -b.h / 2 + 18);
  ctx.lineTo(b.w / 2, b.h / 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#6e5730";
  ctx.fillRect(-b.w / 2 + 12, -b.h / 2 + 18, b.w - 24, 10);
  // crown
  ctx.fillStyle = "#c9a227";
  for (let i = 0; i < 5; i++) {
    const sx = -32 + i * 16;
    ctx.beginPath();
    ctx.moveTo(sx, -b.h / 2 + 18); ctx.lineTo(sx + 8, -b.h / 2 - 6); ctx.lineTo(sx + 16, -b.h / 2 + 18);
    ctx.fill();
  }
  // face
  ctx.fillStyle = b.slamState === 3 ? "#5d5878" : "#ff8c42";
  const eye = b.slamState === 3 ? 3 : 6;
  ctx.beginPath(); ctx.arc(-18 * b.face - 6, -b.h / 2 + 40, eye, 0, Math.PI * 2);
  ctx.arc(-18 * b.face + 14, -b.h / 2 + 40, eye, 0, Math.PI * 2); ctx.fill();
  // core gear
  drawGear(0, 6, 22, 8, globalT * (b.slamState === 3 ? 0.5 : 2), b.slamState === 3 ? "#ffd24a" : "#c9a227", true);
  if (b.slamState === 3) {
    // exposed core: stomp here
    const pul = 0.6 + 0.4 * Math.sin(globalT * 10);
    ctx.fillStyle = "rgba(255,210,74," + pul + ")";
    ctx.beginPath(); ctx.arc(0, -b.h / 2 - 14, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px monospace";
    ctx.fillText("!", -3, -b.h / 2 - 9);
  }
  ctx.restore();
  // hp pips
  for (let i = 0; i < b.maxHp; i++) {
    ctx.fillStyle = i < b.hp ? "#ff8c42" : "rgba(255,255,255,0.2)";
    ctx.beginPath(); ctx.arc(cx - 24 + i * 24, cy - b.h / 2 - 26, 7, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHazards() {
  for (const h of hazards) {
    if (h.type === "gear") {
      drawGear(h.x, h.y, h.r, 8, h.t * 8, "#c9a227", true);
    } else if (h.type === "wave") {
      ctx.fillStyle = "#c9a227";
      ctx.beginPath();
      ctx.moveTo(h.x - h.w / 2, h.y);
      ctx.lineTo(h.x, h.y - h.h - 6);
      ctx.lineTo(h.x + h.w / 2, h.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,210,74,0.5)";
      ctx.fillRect(h.x - h.w / 2, h.y - 3, h.w, 3);
    } else {
      // bomb
      ctx.fillStyle = "#3d3d4d";
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff8c42";
      ctx.beginPath(); ctx.arc(h.x + 3, h.y - 3, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawPlayer() {
  const p = player;
  if (p.inv > 0 && Math.floor(globalT * 20) % 2 === 0 && state === "play") return; // blink
  const sq = 1 + Math.max(0, p.squash) * 0.25 - Math.max(0, p.stretch) * 0.15;
  const st = 1 - Math.max(0, p.squash) * 0.2 + Math.max(0, p.stretch) * 0.25;
  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + p.h);
  ctx.scale(sq, st);
  // glow
  ctx.fillStyle = "rgba(255,140,66,0.25)";
  ctx.beginPath(); ctx.arc(0, -13, 20, 0, Math.PI * 2); ctx.fill();
  // body
  const g = ctx.createLinearGradient(0, -26, 0, 0);
  g.addColorStop(0, "#ffd24a"); g.addColorStop(0.5, "#ff8c42"); g.addColorStop(1, "#e85d2a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(-10, -14);
  ctx.quadraticCurveTo(-10, -24, 0, -24);
  ctx.quadraticCurveTo(10, -24, 10, -14);
  ctx.lineTo(10, 0);
  ctx.closePath(); ctx.fill();
  // flame hair
  const fl = Math.sin(globalT * 12) * 3;
  ctx.fillStyle = "#ffd24a";
  ctx.beginPath();
  ctx.moveTo(-5, -22);
  ctx.quadraticCurveTo(-2 + fl * 0.4, -34 - fl, 0, -30 - fl);
  ctx.quadraticCurveTo(2 + fl * 0.3, -36 + fl, 5, -22);
  ctx.fill();
  // eyes
  ctx.fillStyle = "#3d2b1f";
  const ex = p.face * 3;
  ctx.beginPath(); ctx.arc(-4 + ex, -14, 2.4, 0, Math.PI * 2); ctx.arc(4 + ex, -14, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawDarkness() {
  const px = player.x + player.w / 2 - cam.x, py = player.y + player.h / 2 - cam.y;
  const g = ctx.createRadialGradient(px, py, 60, px, py, 300);
  g.addColorStop(0, "rgba(8,6,14,0)");
  g.addColorStop(1, "rgba(8,6,14,0.88)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/* ---------------- HUD ---------------- */
function drawHUD() {
  if (state !== "play" && state !== "pause") return;
  const p = player;
  // hearts
  for (let i = 0; i < 3; i++) {
    const x = 26 + i * 34, y = 26;
    const on = i < p.hearts;
    const pul = on && p.hearts === 1 ? 1 + 0.15 * Math.sin(globalT * 8) : 1;
    ctx.save();
    ctx.translate(x, y); ctx.scale(pul, pul);
    ctx.fillStyle = on ? "#ff6b81" : "rgba(255,255,255,0.15)";
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.bezierCurveTo(-11, 0, -9, -9, 0, -3);
    ctx.bezierCurveTo(9, -9, 11, 0, 0, 9);
    ctx.fill();
    ctx.restore();
  }
  // sparks
  ctx.fillStyle = "#ffd24a";
  ctx.save();
  ctx.translate(W - 78, 26); ctx.rotate(globalT);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
    ctx.lineTo(Math.cos(a + Math.PI / 4) * 3.5, Math.sin(a + Math.PI / 4) * 3.5);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 18px monospace";
  ctx.textAlign = "left";
  ctx.fillText(String(stats.sparks), W - 62, 32);
  // mute state
  if (AudioSys.isMuted()) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "14px monospace";
    ctx.fillText("muted (M)", W - 110, H - 14);
  }
  // one-heart red vignette
  if (p.hearts === 1) {
    const a = 0.12 + 0.08 * Math.sin(globalT * 6);
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.75);
    g.addColorStop(0, "rgba(255,0,0,0)");
    g.addColorStop(1, "rgba(200,0,0," + a + ")");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // level title card
  if (levelTitleT > 0 && state === "play") {
    const a = clamp(levelTitleT > 2.6 ? (3.2 - levelTitleT) / 0.6 : levelTitleT / 1.2, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, H / 2 - 54, W, 108);
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 34px monospace";
    ctx.textAlign = "center";
    ctx.fillText(lv.name, W / 2, H / 2 - 8);
    ctx.fillStyle = "#d8d4e8";
    ctx.font = "16px monospace";
    ctx.fillText(lv.sub, W / 2, H / 2 + 26);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }
  // respawn / level-load fade
  if (transition > 0) {
    ctx.fillStyle = "rgba(0,0,0," + clamp(transition * 2.2, 0, 1) + ")";
    ctx.fillRect(0, 0, W, H);
  }
}

/* ---------------- menus & screens ---------------- */
const MENUS = {
  title: () => ["New Game", "How to Play"],
  pause: () => ["Resume", "Restart Level", "Sound: " + (AudioSys.isMuted() ? "Off" : "On"), "Quit to Title"],
  gameover: () => ["Try Again", "Quit to Title"],
  clear: () => ["Continue"],
  ending: () => ["Play Again"],
};

function menuActions() { return MENUS[state] ? MENUS[state]() : []; }

function updateMenu(dt) {
  const items = menuActions();
  if (Input.pressed("down"))  { menuIndex = (menuIndex + 1) % items.length; AudioSys.sfx("menu"); }
  if (Input.pressed("up"))    { menuIndex = (menuIndex + items.length - 1) % items.length; AudioSys.sfx("menu"); }

  if (Input.pressed("jump")) {
    AudioSys.sfx("confirm");
    const pick = items[menuIndex];
    if (state === "title") {
      if (pick === "New Game") startGame();
      else { state = "howto"; menuIndex = 0; }
    } else if (state === "pause") {
      if (pick === "Resume") state = "play";
      else if (pick === "Restart Level") { loadLevel(levelIndex); state = "play"; }
      else if (pick.startsWith("Sound")) AudioSys.toggleMute();
      else { state = "title"; menuIndex = 0; AudioSys.stopMusic(); AudioSys.playMusic("menu"); }
    } else if (state === "gameover") {
      if (pick === "Try Again") { loadLevel(levelIndex); state = "play"; }
      else { state = "title"; menuIndex = 0; AudioSys.stopMusic(); AudioSys.playMusic("menu"); }
    } else if (state === "clear") {
      if (levelIndex + 1 < 4) { loadLevel(levelIndex + 1); state = "play"; }
      else { state = "ending"; AudioSys.stopMusic(); AudioSys.playMusic("ending"); }
    } else if (state === "ending") {
      state = "title"; menuIndex = 0; AudioSys.stopMusic(); AudioSys.playMusic("menu");
    }
    menuIndex = 0;
  }
  if (Input.pressed("back")) {
    AudioSys.sfx("back");
    if (state === "howto") { state = "title"; menuIndex = 0; }
    else if (state === "pause") state = "play";
    else if (state === "gameover") { state = "title"; menuIndex = 0; }
    menuIndex = 0;
  }
  // resume with the pause button as well
  if (state === "pause" && Input.pressed("pause")) state = "play";
}

function drawMenuScreen(title, titleColor, lines) {
  ctx.fillStyle = "rgba(8,6,14,0.78)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = titleColor;
  ctx.font = "bold 40px monospace";
  ctx.fillText(title, W / 2, 130);
  const items = menuActions();
  let y = 220;
  if (lines) for (const ln of lines) {
    ctx.fillStyle = "#cfc9de";
    ctx.font = "16px monospace";
    ctx.fillText(ln, W / 2, y);
    y += 28;
  }
  y += 16;
  items.forEach((it, i) => {
    const sel = i === menuIndex;
    ctx.fillStyle = sel ? "#ffd24a" : "#9a94ad";
    ctx.font = (sel ? "bold " : "") + "22px monospace";
    ctx.fillText((sel ? "▸ " : "   ") + it + (sel ? " ◂" : ""), W / 2, y);
    y += 36;
  });
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "13px monospace";
  ctx.fillText("A/Enter confirm · B/Esc back · controller works everywhere", W / 2, H - 24);
  ctx.textAlign = "left";
}

function drawTitle() {
  // animated ember logo
  const pul = 1 + 0.06 * Math.sin(globalT * 3);
  ctx.save();
  ctx.translate(W / 2, 150);
  ctx.scale(pul, pul);
  ctx.fillStyle = "rgba(255,140,66,0.2)";
  ctx.beginPath(); ctx.arc(0, 0, 70, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(0, -50, 0, 40);
  g.addColorStop(0, "#ffd24a"); g.addColorStop(1, "#e85d2a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-30, 40); ctx.lineTo(-30, -10);
  ctx.quadraticCurveTo(-30, -40, 0, -40);
  ctx.quadraticCurveTo(30, -40, 30, -10);
  ctx.lineTo(30, 40); ctx.closePath(); ctx.fill();
  const fl = Math.sin(globalT * 10) * 6;
  ctx.fillStyle = "#ffd24a";
  ctx.beginPath();
  ctx.moveTo(-14, -34);
  ctx.quadraticCurveTo(-6 + fl, -70 - fl, 0, -60 - fl);
  ctx.quadraticCurveTo(6 - fl, -74 + fl, 14, -34);
  ctx.fill();
  ctx.fillStyle = "#3d2b1f";
  ctx.beginPath(); ctx.arc(-10, -12, 5, 0, Math.PI * 2); ctx.arc(10, -12, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd24a";
  ctx.font = "bold 44px monospace";
  ctx.fillText("EMBER", W / 2, 250);
  ctx.fillStyle = "#d8d4e8";
  ctx.font = "bold 22px monospace";
  ctx.fillText("& the Clockwork King", W / 2, 282);

  const items = menuActions();
  let y = 340;
  items.forEach((it, i) => {
    const sel = i === menuIndex;
    ctx.fillStyle = sel ? "#ffd24a" : "#9a94ad";
    ctx.font = (sel ? "bold " : "") + "22px monospace";
    ctx.fillText((sel ? "▸ " : "   ") + it + (sel ? " ◂" : ""), W / 2, y);
    y += 36;
  });

  // sound unlock prompt: browsers need a key/click; gamepad buttons don't count
  ctx.font = "15px monospace";
  if (AudioSys.isRunning()) {
    ctx.fillStyle = "rgba(124,255,178,0.8)";
    ctx.fillText("♪ sound on", W / 2, H - 52);
  } else {
    const pul2 = 0.6 + 0.4 * Math.sin(globalT * 4);
    ctx.fillStyle = "rgba(255,210,74," + pul2 + ")";
    ctx.fillText("♪ press any key or click once to enable sound", W / 2, H - 52);
  }
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = "13px monospace";
  ctx.fillText("A/Enter confirm · B/Esc back · M mute — keyboard or controller", W / 2, H - 24);
  ctx.textAlign = "left";
}

function drawHowto() {
  ctx.fillStyle = "rgba(8,6,14,0.92)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd24a";
  ctx.font = "bold 30px monospace";
  ctx.fillText("HOW TO PLAY", W / 2, 80);
  const lines = [
    "move: ←→ / A-D / stick or d-pad      jump: Z / Space / A",
    "down + jump: drop through thin platforms      pause: Esc / Start",
    "",
    "· stomp machines from above — their sides hurt you",
    "· red rings and ! marks mean something is coming: give it half a second",
    "· falling costs one heart and returns you to the last green flag",
    "· green flags refill your hearts — touch them all",
    "· golden sparkles hide secrets; hearts mend you",
    "· the King marks his slam on the floor — jump the waves or use the steps",
  ];
  let y = 150;
  ctx.font = "16px monospace";
  for (const ln of lines) {
    ctx.fillStyle = ln.startsWith("·") ? "#cfc9de" : "#9ad1ff";
    ctx.fillText(ln, W / 2, y);
    y += 34;
  }
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "14px monospace";
  ctx.fillText("B / Esc to go back", W / 2, H - 40);
  ctx.textAlign = "left";
}

function drawEnding() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#1a1030"); g.addColorStop(1, "#3d2b1f");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // rising embers
  ctx.fillStyle = "rgba(255,180,80,0.7)";
  for (let i = 0; i < 40; i++) {
    const x = (i * 97) % W;
    const y = H - ((globalT * 30 + i * 53) % (H + 40));
    ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd24a";
  ctx.font = "bold 36px monospace";
  ctx.fillText("THE LAST EMBER ESCAPES", W / 2, 140);
  ctx.fillStyle = "#e8e2f4";
  ctx.font = "17px monospace";
  const story = [
    "The Clockwork King winds down, gear by gear.",
    "Where his crown falls, small green things already push up",
    "through the oil and the rust. The meadow remembers spring.",
    "You carry the last light down from the mountain —",
    "not as a flame that conquers, but as one that stays.",
  ];
  let y = 210;
  for (const ln of story) { ctx.fillText(ln, W / 2, y); y += 30; }
  ctx.fillStyle = "#9ad1ff";
  ctx.font = "15px monospace";
  ctx.fillText(`sparks ${stats.sparks}   falls & hits ${stats.deaths}   stomps ${stats.stomps}`, W / 2, y + 24);
  ctx.textAlign = "left";
}

/* ---------------- flow ---------------- */
function startGame() {
  stats = { sparks: 0, deaths: 0, stomps: 0 };
  loadLevel(0);
  state = "play";
}

/* ---------------- master draw ---------------- */
function draw() {
  ctx.clearRect(0, 0, W, H);
  if (state === "title" || state === "howto") {
    drawBackground();
    if (state === "title") drawTitle(); else drawHowto();
    return;
  }
  if (state === "ending") {
    drawEnding();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 22px monospace";
    ctx.fillText("▸ Play Again ◂", W / 2, H - 60);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "13px monospace";
    ctx.fillText("A / Enter", W / 2, H - 36);
    ctx.textAlign = "left";
    return;
  }

  drawBackground();
  const shx = shake > 0 ? rnd(-shake, shake) * 0.5 : 0;
  const shy = shake > 0 ? rnd(-shake, shake) * 0.5 : 0;
  ctx.save();
  ctx.translate(-Math.round(cam.x) + shx, -Math.round(cam.y) + shy);
  drawTiles();
  drawPlatforms();
  drawCheckpoints();
  drawGoal();
  drawSparks();
  drawHearts();
  drawEnemies();
  drawBoss();
  drawHazards();
  drawPlayer();
  drawParticles();
  ctx.restore();
  if (lv.dark && state === "play") drawDarkness();
  drawHUD();

  if (state === "pause") drawMenuScreen("PAUSED", "#9ad1ff", null);
  if (state === "gameover") drawMenuScreen("THE EMBER GUTTERED OUT", "#ff6b81",
    ["the world does not punish you for trying.", "try the jumps again — you know more now."]);
  if (state === "clear") drawMenuScreen("LEVEL CLEAR", "#7CFFB2",
    [lv.name + " complete", "sparks so far: " + stats.sparks]);
}

/* ---------------- main loop ---------------- */
let lastT = 0;
let menuMusicStarted = false;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  Input.update();
  // browsers unlock audio on key/click only; start menu music the moment that happens
  if (!menuMusicStarted && AudioSys.isRunning() && (state === "title" || state === "howto")) {
    AudioSys.playMusic("menu");
    menuMusicStarted = true;
  }
  if (Input.pressed("mute")) AudioSys.toggleMute();   // works in every state
  if (state === "play") {
    if (Input.pressed("pause")) { state = "pause"; menuIndex = 0; }
  } else {
    updateMenu(dt);
  }
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

/* ---------------- boot ---------------- */
lv = Levels.all[0]();
tiles = lv.grid.map(r => r.split(""));
Hd = tiles.length; Wd = tiles[0].length;
AudioSys.playMusic("menu");
document.getElementById("padhint") && Input.update();
requestAnimationFrame(frame);

/* ---------------- debug hooks (used by automated playtests) ---------------- */
window.EMBER = {
  warp: (i) => { loadLevel(i); state = "play"; },
  state: () => state,
  hearts: () => player ? player.hearts : -1,
  hurt: () => hurtPlayer(false, (player ? player.x : 0) + 100),
  player: () => player,
  level: () => ({ name: lv.name, Wd, Hd, spawn: lv.spawn, checkpoints: lv.checkpoints, goal: lv.goal }),
  enemies: () => enemies.map(e => ({ type: e.type, x: e.x, y: e.y, dead: e.dead })),
  boss: () => boss,
  killBoss: () => killBoss(),
  cam: () => ({ x: cam.x, y: cam.y }),
  respawn: () => respawn,
  stats: () => stats,
  platforms: () => platforms,
};
