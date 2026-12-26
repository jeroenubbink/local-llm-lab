/* ============================================================
 * game.js — Ember & the Clockwork King
 * A tiny platformer about a last ember climbing out of a
 * dying clockwork world. Everything is drawn & synthesized
 * at runtime; no external assets.
 * ============================================================ */
"use strict";

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const T = 32; // tile size

  // ---------- physics constants ----------
  const GRAV = 1900;
  const MOVE = 250;
  const AIR_ACC = 1400, GND_ACC = 2200;
  const JUMP_V = 740;
  const COYOTE = 0.10, BUFFER = 0.12;
  const MAX_FALL = 900;

  // ---------- game state ----------
  let state = "title";        // title|howto|play|pause|clear|gameover|ending
  let menu = null;            // active menu descriptor
  let levelIndex = 0;
  let lv = null;              // current level data
  let tiles = [];             // mutable copy of grid
  let player = null;
  let enemies = [], sparks = [], platforms = [], hazards = [];
  let checkpoints = [], goal = null;
  let boss = null;
  let particles = [];
  let cam = { x: 0, y: 0 };
  let hearts = 3, sparkCount = 0, sparkTotal = 0;
  let stats = { deaths: 0, time: 0, sparks: 0 };
  let levelTitleTimer = 0;
  let transition = 0;         // fade timer
  let transitionTo = null;
  let shake = 0;
  let endingPhase = 0, endingTimer = 0;
  let globalTime = 0;
  let respawn = { x: 0, y: 0 };
  let clearTimer = 0;

  // ============================================================
  // level loading
  // ============================================================
  function loadLevel(i) {
    levelIndex = i;
    lv = Levels.all[i]();
    tiles = lv.grid.map(r => r.split(""));
    const Ht = tiles.length, Wd = tiles[0].length;

    enemies = lv.enemies.map(e => makeEnemy(e));
    sparks = (lv.sparks || []).map(s => makeSpark(s.x, s.y));
    platforms = lv.platforms.map(p => ({
      x: p.x * T, y: p.y * T, w: p.w * T, h: 12,
      x0: p.x * T, y0: p.y * T, x1: p.x2 * T, y1: p.y2 * T,
      speed: p.speed, t: Math.random() * 2, dx: 0, dy: 0,
    }));
    checkpoints = lv.checkpoints.map(c => ({ x: c.x * T, y: c.y * T, on: false }));
    goal = lv.goal ? { x: lv.goal.x * T, y: lv.goal.y * T } : null;
    boss = lv.boss ? makeBoss() : null;

    respawn = { x: lv.spawn.x * T, y: lv.spawn.y * T };
    player = makePlayer(respawn.x, respawn.y);
    hearts = 3;
    sparkCount = 0;
    sparkTotal = countSparks(lv);
    levelTitleTimer = 3.0;
    particles = [];
    cam.x = clamp(player.x - W / 2, 0, Math.max(0, Wd * T - W));
    cam.y = clamp(player.y - H / 2, 0, Math.max(0, Ht * T - H));
    AudioSys.playMusic(lv.music);
  }

  function countSparks(lvd) {
    return (lvd.sparks || []).length;
  }

  function tileAt(px, py) {
    const x = Math.floor(px / T), y = Math.floor(py / T);
    if (x < 0 || y < 0 || y >= tiles.length || x >= tiles[0].length) return "#";
    return tiles[y][x];
  }
  function solidAt(px, py) { return tileAt(px, py) === "#"; }

  // ============================================================
  // entities
  // ============================================================
  function makePlayer(x, y) {
    return {
      x, y, w: 20, h: 26, vx: 0, vy: 0,
      face: 1, grounded: false, coyote: 0, buffer: 0,
      inv: 0, squash: 0, stretch: 0, onPlat: null,
      anim: 0, dead: false,
    };
  }

  function makeEnemy(e) {
    const x = e.x * T, y = e.y * T;
    const base = { x, y, vx: 0, vy: 0, dead: false, hurtT: 0, t: Math.random() * 6 };
    if (e.type === "walker")
      return Object.assign(base, { type: "walker", w: 26, h: 18, dir: Math.random() < 0.5 ? -1 : 1, speed: 55 });
    if (e.type === "hopper")
      return Object.assign(base, { type: "hopper", w: 22, h: 20, hopT: 1 + Math.random() * 2, grounded: false });
    if (e.type === "bat")
      return Object.assign(base, { type: "bat", w: 24, h: 18, hx: x, hy: y, phase: Math.random() * 6, dive: 0 });
    if (e.type === "drone")
      return Object.assign(base, { type: "drone", w: 28, h: 20, dir: 1, speed: 70, x0: x - 3 * T, x1: x + 3 * T, dropT: 2 + Math.random() * 2 });
    return base;
  }

  function makeSpark(x, y) {
    return { x: x * T + T / 2, y: y * T + T / 2, taken: false, t: Math.random() * 6 };
  }

  // ============================================================
  // boss: The Clockwork King
  // ============================================================
  function makeBoss() {
    const floorY = (tiles.length - 3) * T;
    return {
      x: (tiles[0].length / 2) * T, y: 4 * T,
      w: 110, h: 110,
      hp: 3, phase: "intro", t: 0,
      vx: 0, vy: 0, targetX: 0,
      stunT: 0, slamCd: 3, dropCd: 1.5,
      dir: 1, hitFlash: 0, coreOpen: 0,
      floorY, dead: false, deadT: 0,
    };
  }

  function updateBoss(dt) {
    const b = boss;
    if (!b || b.dead) {
      if (b && b.dead) {
        b.deadT += dt;
        if (b.deadT > 0.1 && Math.random() < 0.3) {
          burst(b.x + Math.random() * b.w - b.w / 2, b.y + Math.random() * b.h - b.h / 2, 8, "#ffd24a");
          AudioSys.sfx("stomp");
        }
        if (b.deadT > 2.6 && state === "play") startEnding();
      }
      return;
    }
    b.t += dt;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    const speedMul = 1 + (3 - b.hp) * 0.35;

    if (b.phase === "intro") {
      b.y += (b.floorY - 260 - b.y) * dt * 2;
      if (b.t > 2) { b.phase = "hover"; b.t = 0; }
      return;
    }

    if (b.phase === "hover") {
      // drift side to side near the top
      const cx = (tiles[0].length / 2) * T;
      b.x = cx + Math.sin(b.t * 0.9 * speedMul) * (tiles[0].length * T / 2 - 140);
      b.y = 3.2 * T + Math.sin(b.t * 2.2) * 10;

      b.dropCd -= dt * speedMul;
      if (b.dropCd <= 0) {
        b.dropCd = 1.7 - (3 - b.hp) * 0.25;
        const px = player.x + player.w / 2;
        const g = { x: b.x, y: b.y + 40, vx: clamp((px - b.x) * 0.6, -300, 300), vy: -120, r: 12, grav: 900, boom: true };
        hazards.push(g);
        AudioSys.sfx("tick");
      }

      b.slamCd -= dt * speedMul;
      if (b.slamCd <= 0) {
        b.phase = "slamWindup";
        b.t = 0;
        b.targetX = player.x + player.w / 2;
      }
      return;
    }

    if (b.phase === "slamWindup") {
      b.hitFlash = (Math.floor(b.t * 12) % 2) ? 0.06 : 0;
      if (b.t > 0.7) {
        b.phase = "slam";
        b.vy = 0;
        AudioSys.sfx("bossSlam");
      }
      return;
    }

    if (b.phase === "slam") {
      b.x += (b.targetX - b.x) * Math.min(1, dt * 6);
      b.vy += GRAV * 1.4 * dt;
      b.y += b.vy * dt;
      if (b.y + b.h / 2 >= b.floorY) {
        b.y = b.floorY - b.h / 2;
        b.phase = "stun";
        b.stunT = 2.4 - (3 - b.hp) * 0.25;
        b.coreOpen = 1;
        shake = 14;
        AudioSys.sfx("bossSlam");
        // shockwaves along the floor
        const floorTop = b.floorY;
        hazards.push({ wave: true, x: b.x, y: floorTop, vx: -260, w: 34, h: 26, life: 2.2 });
        hazards.push({ wave: true, x: b.x, y: floorTop, vx: 260, w: 34, h: 26, life: 2.2 });
        for (let i = 0; i < 24; i++)
          burst(b.x + (Math.random() - 0.5) * 120, floorTop - 6, 3, "#c9a15a");
      }
      return;
    }

    if (b.phase === "stun") {
      b.stunT -= dt;
      // stomping the core damages the king
      const core = { x: b.x - 20, y: b.y - b.h / 2 - 8, w: 40, h: 24 };
      if (rectsOverlap(player.x, player.y, player.w, player.h, core.x, core.y, core.w, core.h)
          && player.vy > 60) {
        b.hp--;
        b.hitFlash = 0.4;
        b.coreOpen = 0;
        player.vy = -520;
        shake = 10;
        AudioSys.sfx("bossHit");
        burst(b.x, b.y - 30, 26, "#ffd24a");
        if (b.hp <= 0) {
          b.dead = true;
          hazards.length = 0;
          AudioSys.stopMusic();
          shake = 20;
        } else {
          b.phase = "getup";
          b.t = 0;
        }
      } else if (b.stunT <= 0) {
        b.phase = "getup";
        b.t = 0;
      }
      return;
    }

    if (b.phase === "getup") {
      b.y += ((3.2 * T) - b.y) * dt * 3;
      if (b.t > 1) { b.phase = "hover"; b.t = 0; b.slamCd = 2.2; }
      return;
    }
  }

  function drawBoss() {
    const b = boss;
    if (!b) return;
    const x = b.x, y = b.y;
    ctx.save();
    ctx.translate(x, y);
    if (b.dead) {
      ctx.globalAlpha = Math.max(0, 1 - b.deadT / 2.4);
      ctx.rotate(b.deadT * 3);
    }
    if (b.phase === "stun") ctx.rotate(Math.sin(globalTime * 30) * 0.04);

    // big gear body
    const flash = b.hitFlash > 0;
    drawGear(0, 0, 52, 12, globalTime * (b.phase === "hover" ? 1.2 : 0.2),
      flash ? "#ffffff" : "#8a6d3b", flash ? "#fff" : "#5c4a26");
    drawGear(0, 0, 34, 8, -globalTime * 1.8,
      flash ? "#ffe9b0" : "#b08d4f", "#7a6234");
    // crown
    ctx.fillStyle = flash ? "#fff" : "#d9b45c";
    ctx.beginPath();
    ctx.moveTo(-30, -46); ctx.lineTo(-30, -66); ctx.lineTo(-18, -52);
    ctx.lineTo(-6, -70); ctx.lineTo(6, -52); ctx.lineTo(18, -66);
    ctx.lineTo(30, -46); ctx.closePath(); ctx.fill();
    // eyes
    const angry = b.hp <= 1;
    ctx.fillStyle = flash ? "#fff" : (angry ? "#ff5a3c" : "#ffd24a");
    ctx.beginPath(); ctx.arc(-14, -8, 7, 0, 7); ctx.arc(14, -8, 7, 0, 7); ctx.fill();
    ctx.fillStyle = "#201505";
    ctx.beginPath(); ctx.arc(-14 + Math.sin(globalTime) * 2, -8, 3, 0, 7);
    ctx.arc(14 + Math.sin(globalTime) * 2, -8, 3, 0, 7); ctx.fill();
    // mouth grille
    ctx.strokeStyle = "#3a2d12";
    ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * 10, 14); ctx.lineTo(i * 10, 30); ctx.stroke();
    }
    // exposed core when stunned
    if (b.coreOpen > 0) {
      const pulse = 0.7 + Math.sin(globalTime * 12) * 0.3;
      ctx.fillStyle = `rgba(255,90,60,${pulse})`;
      ctx.beginPath(); ctx.arc(0, -b.h / 2 + 2, 14, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff2c9";
      ctx.beginPath(); ctx.arc(0, -b.h / 2 + 2, 7, 0, 7); ctx.fill();
    }
    ctx.restore();

    // hp pips
    if (!b.dead && state === "play") {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < b.hp ? "#ff5a3c" : "#3a2a1a";
        ctx.fillRect(W / 2 - 33 + i * 24, 54, 18, 8);
      }
    }
  }

  function drawGear(cx, cy, r, teeth, rot, fill, stroke) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
      const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
      ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a1) * (r + 9), Math.sin(a1) * (r + 9));
      ctx.lineTo(Math.cos(a2) * (r + 9), Math.sin(a2) * (r + 9));
      ctx.lineTo(Math.cos(a3) * r, Math.sin(a3) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7);
    ctx.fillStyle = stroke; ctx.fill();
    ctx.restore();
  }

  // ============================================================
  // helpers
  // ============================================================
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function burst(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 220;
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
        life: 0.4 + Math.random() * 0.5, maxLife: 0.9, color, size: 2 + Math.random() * 3,
      });
    }
  }

  // ============================================================
  // player update
  // ============================================================
  function updatePlayer(dt) {
    const p = player;
    p.anim += dt;
    p.inv = Math.max(0, p.inv - dt);
    p.squash = Math.max(0, p.squash - dt * 4);
    p.stretch = Math.max(0, p.stretch - dt * 4);

    const left = Input.down("left"), right = Input.down("right");
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    const acc = p.grounded ? GND_ACC : AIR_ACC;
    if (dir !== 0) {
      p.vx += dir * acc * dt;
      p.vx = clamp(p.vx, -MOVE, MOVE);
      p.face = dir;
    } else {
      const fr = p.grounded ? 2600 : 500;
      if (p.vx > 0) p.vx = Math.max(0, p.vx - fr * dt);
      else p.vx = Math.min(0, p.vx + fr * dt);
    }

    // jump buffering & coyote
    if (Input.pressed("jump")) p.buffer = BUFFER;
    p.buffer -= dt;
    p.coyote -= dt;
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = -JUMP_V;
      p.buffer = 0; p.coyote = 0;
      p.grounded = false;
      p.stretch = 1;
      AudioSys.sfx("jump");
      for (let i = 0; i < 6; i++)
        particles.push({ x: p.x + p.w / 2 + (Math.random() - 0.5) * 12, y: p.y + p.h,
          vx: (Math.random() - 0.5) * 60, vy: 30 + Math.random() * 40,
          life: 0.3, maxLife: 0.3, color: "#ffb347", size: 2 });
    }
    // variable jump height
    if (!Input.down("jump") && p.vy < -340) p.vy = -340;

    p.vy = Math.min(p.vy + GRAV * dt, MAX_FALL);

    // ride moving platform
    if (p.onPlat) {
      p.x += p.onPlat.dx;
      p.y += p.onPlat.dy;
    }

    moveAndCollide(p, dt);

    // platform landing check happens inside moveAndCollide via onPlat
    if (p.grounded) p.coyote = COYOTE;

    // fell off the world
    if (p.y > tiles.length * T + 80) hurtPlayer(true);

    // ember trail
    if (Math.abs(p.vx) > 30 || !p.grounded) {
      if (Math.random() < 0.35)
        particles.push({ x: p.x + p.w / 2 - p.face * 6, y: p.y + p.h - 6,
          vx: -p.face * 30 + (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 30,
          life: 0.35, maxLife: 0.35, color: Math.random() < 0.5 ? "#ff8c2a" : "#ffd24a", size: 2.5 });
    }
  }

  function moveAndCollide(p, dt) {
    const prevBottom = p.y + p.h;
    // horizontal
    p.x += p.vx * dt;
    if (p.vx > 0) {
      const edge = p.x + p.w;
      if (solidAt(edge, p.y + 2) || solidAt(edge, p.y + p.h - 2)) {
        p.x = Math.floor(edge / T) * T - p.w - 0.01;
        p.vx = 0;
      }
    } else if (p.vx < 0) {
      if (solidAt(p.x, p.y + 2) || solidAt(p.x, p.y + p.h - 2)) {
        p.x = (Math.floor(p.x / T) + 1) * T + 0.01;
        p.vx = 0;
      }
    }
    // vertical
    p.y += p.vy * dt;
    p.grounded = false;
    p.onPlat = null;
    if (p.vy > 0) {
      const foot = p.y + p.h;
      const ty = Math.floor(foot / T);
      let landed = false;
      for (const cx of [p.x + 3, p.x + p.w - 3]) {
        const t = tileAt(cx, foot);
        if (t === "#") { landed = true; break; }
        if (t === "=" && prevBottom <= ty * T + 6) { landed = true; break; }
      }
      if (landed) {
        p.y = ty * T - p.h - 0.01;
        if (p.vy > 350) { p.squash = 1; AudioSys.sfx("land"); }
        p.vy = 0;
        p.grounded = true;
      }
    } else if (p.vy < 0) {
      if (solidAt(p.x + 3, p.y) || solidAt(p.x + p.w - 3, p.y)) {
        p.y = (Math.floor(p.y / T) + 1) * T + 0.01;
        p.vy = 0;
      }
    }
    // moving platforms (one-way)
    if (p.vy >= 0) {
      for (const pl of platforms) {
        if (p.x + p.w > pl.x && p.x < pl.x + pl.w &&
            prevBottom <= pl.y + 8 && p.y + p.h >= pl.y && p.y + p.h <= pl.y + pl.h + 14) {
          p.y = pl.y - p.h;
          p.vy = 0;
          p.grounded = true;
          p.onPlat = pl;
        }
      }
    }
  }

  function hurtPlayer(fell) {
    const p = player;
    if (p.inv > 0 && !fell) return;
    hearts--;
    stats.deaths++;
    shake = 8;
    AudioSys.sfx("hurt");
    burst(p.x + p.w / 2, p.y + p.h / 2, 14, "#ff5a3c");
    if (hearts <= 0) {
      state = "gameover";
      AudioSys.stopMusic();
      AudioSys.sfx("gameover");
      openMenu(gameOverMenu());
      return;
    }
    if (fell) {
      p.x = respawn.x; p.y = respawn.y;
      p.vx = 0; p.vy = 0;
      p.inv = 1.5;
    } else {
      p.inv = 1.3;
      p.vy = -320;
      p.vx = (p.face) * -220;
    }
  }

  // ============================================================
  // enemies
  // ============================================================
  function updateEnemies(dt) {
    for (const e of enemies) {
      if (e.dead) continue;
      e.t += dt;
      if (e.type === "walker") {
        e.vx = e.dir * e.speed;
        e.vy += GRAV * dt;
        e.x += e.vx * dt;
        // wall turn
        const ahead = e.dir > 0 ? e.x + e.w + 2 : e.x - 2;
        if (solidAt(ahead, e.y + e.h / 2)) { e.dir *= -1; e.x += e.dir * 2; }
        e.y += e.vy * dt;
        // ground snap
        const foot = e.y + e.h;
        if (solidAt(e.x + 2, foot) || solidAt(e.x + e.w - 2, foot) ||
            tileAt(e.x + 2, foot) === "=" || tileAt(e.x + e.w - 2, foot) === "=") {
          e.y = Math.floor(foot / T) * T - e.h;
          e.vy = 0;
        }
        // edge turn
        if (e.vy === 0) {
          const edgeX = e.dir > 0 ? e.x + e.w + 4 : e.x - 4;
          const below = tileAt(edgeX, e.y + e.h + 6);
          if (below !== "#" && below !== "=") { e.dir *= -1; e.x += e.dir * 2; }
        }
      } else if (e.type === "hopper") {
        e.vy += GRAV * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        const foot = e.y + e.h;
        let onGround = solidAt(e.x + 2, foot) || solidAt(e.x + e.w - 2, foot) ||
          tileAt(e.x + 2, foot) === "=" || tileAt(e.x + e.w - 2, foot) === "=";
        if (onGround && e.vy >= 0) {
          e.y = Math.floor(foot / T) * T - e.h;
          e.vy = 0; e.vx *= 0.8;
          e.grounded = true;
        } else e.grounded = false;
        if (e.grounded) {
          e.hopT -= dt;
          if (e.hopT <= 0) {
            e.hopT = 1.4 + Math.random() * 1.4;
            const toward = Math.sign(player.x - e.x) || 1;
            e.vy = -430;
            e.vx = toward * (90 + Math.random() * 60);
          }
        }
        if (solidAt(e.x + (e.vx > 0 ? e.w + 2 : -2), e.y + e.h / 2)) e.vx *= -0.5;
      } else if (e.type === "bat") {
        if (e.dive > 0) {
          e.x += e.dvx * dt;
          e.y += e.dvy * dt;
          e.dive -= dt;
          if (e.dive <= 0) { e.dive = -1; e.returnT = 1.2; }
        } else if (e.dive === 0) {
          e.x = e.hx + Math.sin(e.t * 1.3 + e.phase) * 46;
          e.y = e.hy + Math.sin(e.t * 2.6 + e.phase) * 14;
          const d = Math.hypot(player.x - e.x, player.y - e.y);
          if (d < 130 && Math.random() < 0.02) {
            e.dive = 1;
            e.dvx = (player.x - e.x) / 0.9;
            e.dvy = (player.y - e.y) / 0.9;
          }
        } else {
          e.returnT -= dt;
          e.x += (e.hx - e.x) * dt * 2;
          e.y += (e.hy - e.y) * dt * 2;
          if (e.returnT <= 0) e.dive = 0;
        }
      } else if (e.type === "drone") {
        e.x += e.dir * e.speed * dt;
        if (e.x < e.x0 || e.x > e.x1) { e.dir *= -1; e.x = clamp(e.x, e.x0, e.x1); }
        e.y += Math.sin(e.t * 3) * 12 * dt;
        e.dropCd = (e.dropCd || 2.5) - dt;
        if (e.dropCd <= 0 && Math.abs(player.x - e.x) < 160 && player.y > e.y) {
          e.dropCd = 2.4 + Math.random();
          hazards.push({ x: e.x + e.w / 2, y: e.y + e.h, vx: 0, vy: 60, r: 8, grav: 800, boom: true });
        }
      }

      // contact with player
      if (state === "play" && player.inv <= 0 &&
          rectsOverlap(player.x, player.y, player.w, player.h, e.x, e.y, e.w, e.h)) {
        const stomping = player.vy > 100 && (player.y + player.h) < e.y + e.h * 0.6;
        if (stomping) {
          e.dead = true;
          player.vy = -400;
          player.stretch = 1;
          AudioSys.sfx("stomp");
          burst(e.x + e.w / 2, e.y + e.h / 2, 12, e.type === "bat" ? "#8a7bff" : "#c9803a");
        } else {
          hurtPlayer(false);
        }
      }
    }
  }

  // ============================================================
  // hazards (boss gears, shockwaves, drone bombs)
  // ============================================================
  function updateHazards(dt) {
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if (h.wave) {
        h.x += h.vx * dt;
        h.life -= dt;
        if (h.life <= 0) { hazards.splice(i, 1); continue; }
        if (player.inv <= 0 &&
            rectsOverlap(player.x, player.y, player.w, player.h,
              h.x - h.w / 2, h.y - h.h, h.w, h.h)) {
          hurtPlayer(false);
        }
        continue;
      }
      h.vy += (h.grav || 0) * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      const hitGround = solidAt(h.x, h.y + h.r) || tileAt(h.x, h.y + h.r) === "=";
      if (hitGround || h.y > tiles.length * T + 40) {
        if (hitGround) {
          burst(h.x, h.y, 10, "#ff8c2a");
          AudioSys.sfx("tick");
          if (player.inv <= 0 && Math.hypot(player.x + player.w / 2 - h.x, player.y + player.h / 2 - h.y) < 46)
            hurtPlayer(false);
        }
        hazards.splice(i, 1);
        continue;
      }
      if (player.inv <= 0 &&
          rectsOverlap(player.x, player.y, player.w, player.h, h.x - h.r, h.y - h.r, h.r * 2, h.r * 2)) {
        hurtPlayer(false);
        hazards.splice(i, 1);
      }
    }
  }

  function drawHazards() {
    for (const h of hazards) {
      if (h.wave) {
        ctx.fillStyle = `rgba(255,180,60,${clamp(h.life, 0, 1) * 0.8})`;
        ctx.beginPath();
        ctx.moveTo(h.x - h.w / 2, h.y);
        ctx.lineTo(h.x, h.y - h.h - Math.sin(globalTime * 20) * 4);
        ctx.lineTo(h.x + h.w / 2, h.y);
        ctx.closePath();
        ctx.fill();
      } else {
        drawGear(h.x, h.y, h.r, 6, globalTime * 8, "#b08d4f", "#5c4a26");
      }
    }
  }

  // ============================================================
  // sparks / checkpoints / goal
  // ============================================================
  function updatePickups(dt) {
    for (const s of sparks) {
      if (s.taken) continue;
      s.t += dt;
      const sy = s.y + Math.sin(s.t * 3) * 4;
      if (rectsOverlap(player.x, player.y, player.w, player.h, s.x - 10, sy - 10, 20, 20)) {
        s.taken = true;
        sparkCount++;
        stats.sparks++;
        AudioSys.sfx("spark");
        burst(s.x, sy, 8, "#ffd24a");
      }
    }
    for (const c of checkpoints) {
      if (!c.on && rectsOverlap(player.x, player.y, player.w, player.h, c.x - 6, c.y - 40, 44, 72)) {
        c.on = true;
        respawn = { x: c.x, y: c.y - 40 };
        hearts = 3;
        AudioSys.sfx("checkpoint");
        burst(c.x + 16, c.y - 20, 16, "#7dff9a");
      }
    }
    if (goal && rectsOverlap(player.x, player.y, player.w, player.h, goal.x, goal.y - 40, 48, 72)) {
      state = "clear";
      clearTimer = 0;
      AudioSys.sfx("door");
      burst(goal.x + 24, goal.y - 10, 30, "#7dff9a");
    }
  }

  // ============================================================
  // particles & camera
  // ============================================================
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.vy += 500 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
  }

  function updateCamera(dt) {
    const tx = clamp(player.x + player.w / 2 - W / 2 + player.face * 40,
      0, Math.max(0, tiles[0].length * T - W));
    const ty = clamp(player.y + player.h / 2 - H / 2,
      0, Math.max(0, tiles.length * T - H));
    cam.x += (tx - cam.x) * Math.min(1, dt * 6);
    cam.y += (ty - cam.y) * Math.min(1, dt * 6);
  }

  // ============================================================
  // rendering — backgrounds
  // ============================================================
  function drawBackground() {
    const theme = lv.theme;
    if (theme === "meadow") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#7ec8e3"); g.addColorStop(0.6, "#cfe8d0"); g.addColorStop(1, "#e8d9a0");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // sun
      ctx.fillStyle = "rgba(255,240,180,0.9)";
      ctx.beginPath(); ctx.arc(W - 140, 90, 46, 0, 7); ctx.fill();
      // hills parallax
      drawHills(0.2, "#9fb98a", 0.75);
      drawHills(0.4, "#7ba06b", 0.85);
      // sunken gear ruins
      ctx.save();
      ctx.globalAlpha = 0.4;
      drawGear(W - 200 - cam.x * 0.3 % (W + 400), H - 60, 70, 10, globalTime * 0.05, "#5a6b4a", "#39442f");
      ctx.restore();
    } else if (theme === "cave") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#141021"); g.addColorStop(1, "#241a30");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // stalactite silhouettes
      ctx.fillStyle = "#0d0a18";
      for (let i = 0; i < 14; i++) {
        const x = ((i * 173 - cam.x * 0.3) % (W + 200) + W + 200) % (W + 200) - 100;
        const hgt = 60 + (i * 37 % 90);
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + 26, 0); ctx.lineTo(x + 13, hgt);
        ctx.closePath(); ctx.fill();
      }
      // glow crystals
      for (let i = 0; i < 8; i++) {
        const x = ((i * 251 - cam.x * 0.5) % (W + 160) + W + 160) % (W + 160) - 80;
        const y = H - 60 - (i * 53 % 120);
        const pulse = 0.4 + Math.sin(globalTime * 2 + i) * 0.2;
        ctx.fillStyle = `rgba(120,90,255,${pulse})`;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      }
    } else if (theme === "sky") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#2b3a67"); g.addColorStop(0.55, "#7a5d9e"); g.addColorStop(1, "#e8985e");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // giant background gears
      ctx.save();
      ctx.globalAlpha = 0.18;
      drawGear(160 - cam.x * 0.1 % 300, 140 - cam.y * 0.15 % 300, 110, 12, globalTime * 0.1, "#fff", "#fff");
      drawGear(W - 120 - cam.x * 0.08 % 300, 300 - cam.y * 0.12 % 300, 80, 10, -globalTime * 0.15, "#fff", "#fff");
      ctx.restore();
      // clouds
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      for (let i = 0; i < 6; i++) {
        const x = ((i * 217 - cam.x * 0.4 + globalTime * 8) % (W + 240)) - 120;
        const y = 80 + (i * 97 % 300) - cam.y * 0.1;
        ctx.beginPath();
        ctx.ellipse(x, y, 60, 16, 0, 0, 7);
        ctx.ellipse(x + 30, y - 10, 34, 13, 0, 0, 7);
        ctx.fill();
      }
    } else if (theme === "hall") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#1a0f14"); g.addColorStop(1, "#33201a");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // huge slow gears behind
      ctx.save();
      ctx.globalAlpha = 0.22;
      drawGear(W * 0.25, H * 0.35, 130, 14, globalTime * 0.15, "#5c4a26", "#3a2d12");
      drawGear(W * 0.75, H * 0.3, 100, 12, -globalTime * 0.2, "#5c4a26", "#3a2d12");
      drawGear(W * 0.5, H * 0.7, 160, 16, globalTime * 0.08, "#4a3a1e", "#2e2410");
      ctx.restore();
      // pillars
      ctx.fillStyle = "#241511";
      for (let i = 0; i < 5; i++) {
        const x = i * (W / 4) - (cam.x * 0.3 % (W / 4));
        ctx.fillRect(x, 0, 34, H);
      }
    }
  }

  function drawHills(par, color, scale) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const wx = x + cam.x * par;
      const y = H * scale + Math.sin(wx * 0.004) * 50 + Math.sin(wx * 0.011) * 24;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  // ============================================================
  // rendering — tiles & entities
  // ============================================================
  function drawTiles() {
    const theme = lv.theme;
    const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(tiles[0].length - 1, Math.ceil((cam.x + W) / T));
    const y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(tiles.length - 1, Math.ceil((cam.y + H) / T));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = tiles[y][x];
        if (t === ".") continue;
        const px = x * T - cam.x, py = y * T - cam.y;
        const hash = (x * 73856093 ^ y * 19349663) >>> 0;
        if (t === "#") {
          let top, body, edge;
          if (theme === "meadow") { top = "#6fbf4a"; body = "#8a5a33"; edge = "#5c3d22"; }
          else if (theme === "cave") { top = "#4a3f63"; body = "#332b47"; edge = "#241d33"; }
          else if (theme === "sky") { top = "#9fb4cc"; body = "#5d728c"; edge = "#42536b"; }
          else { top = "#4a3226"; body = "#33211a"; edge = "#20140f"; }
          const openTop = y === 0 || tiles[y - 1][x] !== "#";
          ctx.fillStyle = body;
          ctx.fillRect(px, py, T, T);
          ctx.fillStyle = edge;
          ctx.fillRect(px, py + T - 3, T, 3);
          ctx.fillRect(px + T - 3, py, 3, T);
          if (openTop) {
            ctx.fillStyle = top;
            ctx.fillRect(px, py, T, 8);
            if (theme === "meadow") {
              ctx.fillStyle = "#8fd964";
              for (let i = 0; i < 4; i++) {
                const gx = px + (hash >> (i * 3)) % 28;
                ctx.fillRect(gx, py - 3, 2, 4);
              }
            }
          }
          // speckles
          ctx.fillStyle = "rgba(0,0,0,0.15)";
          ctx.fillRect(px + (hash % 20) + 4, py + ((hash >> 4) % 18) + 8, 4, 4);
        } else if (t === "=") {
          const col = theme === "cave" ? "#6a5a8a" : theme === "sky" ? "#c9d8e8" : theme === "hall" ? "#7a5a30" : "#b98a4a";
          ctx.fillStyle = col;
          ctx.fillRect(px, py + 2, T, 10);
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.fillRect(px, py + 10, T, 3);
        } else if (t === "^") {
          ctx.fillStyle = theme === "cave" ? "#8a7bd8" : "#b8b8c0";
          for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(px + i * 8, py + T);
            ctx.lineTo(px + i * 8 + 4, py + 8);
            ctx.lineTo(px + i * 8 + 8, py + T);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = "rgba(255,255,255,0.3)";
          for (let i = 0; i < 4; i++) ctx.fillRect(px + i * 8 + 3, py + 12, 2, 8);
        }
      }
    }
  }

  function drawPlayer() {
    const p = player;
    if (p.inv > 0 && Math.floor(globalTime * 16) % 2 === 0) return;
    const sx = 1 + p.squash * 0.25 - p.stretch * 0.15;
    const sy = 1 - p.squash * 0.25 + p.stretch * 0.2;
    const cx = p.x + p.w / 2, by = p.y + p.h;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(sx, sy);
    // glow
    const g = ctx.createRadialGradient(0, -14, 2, 0, -14, 26);
    g.addColorStop(0, "rgba(255,190,80,0.5)");
    g.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-26, -40, 52, 52);
    // flame body
    const wob = Math.sin(p.anim * 10) * 2;
    ctx.fillStyle = "#ff8c2a";
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.quadraticCurveTo(-11, -16, -3 + wob * 0.4, -24);
    ctx.quadraticCurveTo(0, -30 - wob, 3 - wob * 0.4, -24);
    ctx.quadraticCurveTo(11, -16, 9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.quadraticCurveTo(-6, -10, -1, -16);
    ctx.quadraticCurveTo(1, -19, 2, -15);
    ctx.quadraticCurveTo(6, -9, 5, 0);
    ctx.closePath();
    ctx.fill();
    // eyes
    ctx.fillStyle = "#402008";
    const ex = p.face * 2;
    ctx.beginPath();
    ctx.arc(-3 + ex, -12, 2.2, 0, 7);
    ctx.arc(4 + ex, -12, 2.2, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  function drawEnemies() {
    for (const e of enemies) {
      if (e.dead) continue;
      const x = e.x - cam.x, y = e.y - cam.y;
      if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
      if (e.type === "walker") {
        ctx.fillStyle = "#a8622a";
        ctx.beginPath();
        ctx.ellipse(x + e.w / 2, y + e.h - 6, e.w / 2, e.h - 4, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = "#7a4218";
        ctx.fillRect(x + 2, y + e.h - 7, e.w - 4, 7);
        // legs
        ctx.strokeStyle = "#5c3210";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const lx = x + 5 + i * 8;
          const ph = Math.sin(e.t * 12 + i) * 3;
          ctx.beginPath(); ctx.moveTo(lx, y + e.h - 2); ctx.lineTo(lx + ph, y + e.h + 3); ctx.stroke();
        }
        ctx.fillStyle = "#ffd24a";
        ctx.beginPath(); ctx.arc(x + e.w / 2 + e.dir * 5, y + e.h - 12, 2.5, 0, 7); ctx.fill();
      } else if (e.type === "hopper") {
        const sq = e.grounded ? 1 : 0.8;
        ctx.fillStyle = "#5a9e4a";
        ctx.beginPath();
        ctx.ellipse(x + e.w / 2, y + e.h - 8 * sq, e.w / 2, 9 * sq, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = "#3d7031";
        ctx.fillRect(x + 3, y + e.h - 5, e.w - 6, 5);
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(x + e.w / 2 - 4, y + e.h - 12, 3, 0, 7);
        ctx.arc(x + e.w / 2 + 4, y + e.h - 12, 3, 0, 7); ctx.fill();
        ctx.fillStyle = "#222";
        ctx.beginPath(); ctx.arc(x + e.w / 2 - 4, y + e.h - 12, 1.4, 0, 7);
        ctx.arc(x + e.w / 2 + 4, y + e.h - 12, 1.4, 0, 7); ctx.fill();
      } else if (e.type === "bat") {
        const flap = Math.sin(e.t * 14) * 8;
        ctx.fillStyle = "#6a5ab8";
        // wings
        ctx.beginPath();
        ctx.moveTo(x + e.w / 2, y + 8);
        ctx.quadraticCurveTo(x - 8, y - 4 + flap, x - 2, y + 12);
        ctx.quadraticCurveTo(x + 6, y + 10, x + e.w / 2, y + 12);
        ctx.moveTo(x + e.w / 2, y + 8);
        ctx.quadraticCurveTo(x + e.w + 8, y - 4 + flap, x + e.w + 2, y + 12);
        ctx.quadraticCurveTo(x + e.w - 6, y + 10, x + e.w / 2, y + 12);
        ctx.fill();
        ctx.fillStyle = "#8a7bd8";
        ctx.beginPath(); ctx.arc(x + e.w / 2, y + 9, 7, 0, 7); ctx.fill();
        ctx.fillStyle = "#ff5a6e";
        ctx.beginPath(); ctx.arc(x + e.w / 2 - 3, y + 8, 1.6, 0, 7);
        ctx.arc(x + e.w / 2 + 3, y + 8, 1.6, 0, 7); ctx.fill();
      } else if (e.type === "drone") {
        ctx.fillStyle = "#8a8f9e";
        ctx.fillRect(x + 4, y + 6, e.w - 8, e.h - 8);
        ctx.fillStyle = "#5d6270";
        ctx.fillRect(x + 4, y + e.h - 6, e.w - 8, 4);
        // rotor
        ctx.strokeStyle = "#c9ccd4";
        ctx.lineWidth = 2;
        const rw = 16 * Math.abs(Math.sin(e.t * 20));
        ctx.beginPath();
        ctx.moveTo(x + e.w / 2 - rw, y + 4); ctx.lineTo(x + e.w / 2 + rw, y + 4);
        ctx.stroke();
        ctx.fillStyle = "#ff5a3c";
        ctx.beginPath(); ctx.arc(x + e.w / 2, y + e.h / 2 + 2, 3.5, 0, 7); ctx.fill();
      }
    }
  }

  function drawSparks() {
    for (const s of sparks) {
      if (s.taken) continue;
      const x = s.x - cam.x, y = s.y + Math.sin(s.t * 3) * 4 - cam.y;
      if (x < -20 || x > W + 20) continue;
      const pulse = 0.7 + Math.sin(s.t * 5) * 0.3;
      ctx.fillStyle = `rgba(255,210,74,${pulse * 0.35})`;
      ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffd24a";
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s.t * 2);
      ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = "#fff2c9";
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }
  }

  function drawCheckpoints() {
    for (const c of checkpoints) {
      const x = c.x - cam.x, y = c.y - cam.y;
      ctx.fillStyle = "#5c5470";
      ctx.fillRect(x + 12, y - 36, 8, 40);
      ctx.fillStyle = c.on ? "#7dff9a" : "#3a3550";
      ctx.beginPath();
      ctx.moveTo(x + 16, y - 36);
      ctx.lineTo(x + 40 + (c.on ? Math.sin(globalTime * 6) * 3 : 0), y - 28);
      ctx.lineTo(x + 16, y - 18);
      ctx.closePath();
      ctx.fill();
      if (c.on) {
        ctx.fillStyle = "rgba(125,255,154,0.25)";
        ctx.beginPath(); ctx.arc(x + 16, y - 28, 18 + Math.sin(globalTime * 4) * 3, 0, 7); ctx.fill();
      }
    }
  }

  function drawGoal() {
    if (!goal) return;
    const x = goal.x - cam.x, y = goal.y - cam.y;
    // door frame
    ctx.fillStyle = "#5c4a26";
    ctx.fillRect(x - 6, y - 46, 60, 50);
    const g = ctx.createLinearGradient(x, y - 40, x, y);
    const pulse = 0.6 + Math.sin(globalTime * 3) * 0.25;
    g.addColorStop(0, `rgba(125,255,154,${pulse})`);
    g.addColorStop(1, `rgba(40,160,90,${pulse})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y - 40, 48, 42);
    ctx.fillStyle = "#fff2c9";
    ctx.font = "10px monospace";
    ctx.textAlign = "center";
    ctx.fillText("EXIT", x + 24, y - 50);
  }

  function drawParticles() {
    for (const pt of particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - cam.x - pt.size / 2, pt.y - cam.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawDarkness() {
    if (!lv.dark) return;
    const px = player.x + player.w / 2 - cam.x;
    const py = player.y + player.h / 2 - cam.y;
    const r = 150 + Math.sin(globalTime * 3) * 8;
    const g = ctx.createRadialGradient(px, py, r * 0.35, px, py, r);
    g.addColorStop(0, "rgba(5,3,12,0)");
    g.addColorStop(1, "rgba(5,3,12,0.93)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // ============================================================
  // HUD & screens
  // ============================================================
  function drawHUD() {
    // hearts as little flames
    for (let i = 0; i < 3; i++) {
      const x = 18 + i * 30, y = 22;
      ctx.fillStyle = i < hearts ? "#ff8c2a" : "#3a2a2a";
      ctx.beginPath();
      ctx.moveTo(x, y + 8);
      ctx.quadraticCurveTo(x - 8, y - 2, x, y - 10);
      ctx.quadraticCurveTo(x + 8, y - 2, x, y + 8);
      ctx.fill();
      if (i < hearts) {
        ctx.fillStyle = "#ffd24a";
        ctx.beginPath();
        ctx.moveTo(x, y + 5);
        ctx.quadraticCurveTo(x - 4, y, x, y - 5);
        ctx.quadraticCurveTo(x + 4, y, x, y + 5);
        ctx.fill();
      }
    }
    // sparks
    ctx.fillStyle = "#ffd24a";
    ctx.fillRect(W - 110, 14, 10, 10);
    ctx.fillStyle = "#fff";
    ctx.font = "16px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`${sparkCount}/${sparkTotal}`, W - 94, 24);
    // mute indicator
    if (AudioSys.isMuted()) {
      ctx.fillStyle = "#8888aa";
      ctx.fillText("muted (M)", W - 110, H - 14);
    }
    // level title card
    if (levelTitleTimer > 0) {
      const a = clamp(levelTitleTimer > 2.4 ? (3 - levelTitleTimer) / 0.6 : levelTitleTimer / 0.8, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, H / 2 - 54, W, 108);
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 30px monospace";
      ctx.textAlign = "center";
      ctx.fillText(lv.name, W / 2, H / 2 - 6);
      ctx.fillStyle = "#c9c9de";
      ctx.font = "15px monospace";
      ctx.fillText(lv.sub, W / 2, H / 2 + 26);
      ctx.globalAlpha = 1;
    }
  }

  function textButton(label, x, y, selected) {
    ctx.textAlign = "center";
    if (selected) {
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 22px monospace";
      const bob = Math.sin(globalTime * 6) * 3;
      ctx.fillText("▶", x - ctx.measureText(label).width / 2 - 22, y + bob);
      ctx.fillText("◀", x + ctx.measureText(label).width / 2 + 22, y - bob);
    }
    ctx.fillStyle = selected ? "#ffffff" : "#9a9ab8";
    ctx.font = (selected ? "bold " : "") + "22px monospace";
    ctx.fillText(label, x, y);
  }

  function drawTitle() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1a1026"); g.addColorStop(0.7, "#3a1f2a"); g.addColorStop(1, "#5c2a1a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // floating embers
    for (let i = 0; i < 26; i++) {
      const x = (i * 137 + globalTime * (12 + i % 5) * 3) % W;
      const y = H - ((i * 71 + globalTime * (20 + i % 7) * 2) % H);
      ctx.fillStyle = `rgba(255,${140 + i * 3 % 80},60,${0.3 + (i % 4) * 0.15})`;
      ctx.fillRect(x, y, 3, 3);
    }
    // big gear silhouette
    ctx.save();
    ctx.globalAlpha = 0.2;
    drawGear(W / 2, H / 2 - 40, 150, 14, globalTime * 0.1, "#8a6d3b", "#5c4a26");
    ctx.restore();

    ctx.textAlign = "center";
    ctx.fillStyle = "#ff8c2a";
    ctx.font = "bold 52px monospace";
    ctx.fillText("EMBER", W / 2, 130);
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 24px monospace";
    ctx.fillText("& the Clockwork King", W / 2, 170);
    ctx.fillStyle = "#9a9ab8";
    ctx.font = "13px monospace";
    ctx.fillText("the last spark against the machine that winds the world too tight", W / 2, 200);

    textButton("New Game", W / 2, 300, menu.index === 0);
    textButton("How to Play", W / 2, 345, menu.index === 1);

    ctx.fillStyle = "#565672";
    ctx.font = "13px monospace";
    ctx.fillText(Input.isPad() ? "gamepad: D-pad/stick · A confirm · B back · Start pause"
                                : "keyboard: arrows/WASD · Z/Space confirm · X back · Esc/P pause",
      W / 2, H - 24);
    ctx.fillText("v1.0 — a tiny game made of code & sound", W / 2, H - 44);
  }

  function drawHowto() {
    ctx.fillStyle = "#14101e"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 28px monospace";
    ctx.fillText("HOW TO PLAY", W / 2, 70);
    const lines = [
      "",
      "You are the last ember. Climb out of the clockwork world.",
      "",
      "Move  ........  arrows / WASD  or  D-pad / left stick",
      "Jump  ........  Z / Space / K  or  A button   (hold = higher)",
      "Back  ........  X / Backspace  or  B button",
      "Pause  .......  Esc / P  or  Start button",
      "Mute  ........  M",
      "",
      "Stomp enemies from above to burst them.",
      "Touch side or bottom and you lose a flame. Three flames out:",
      "the ember goes out. Green flags are checkpoints (they refill you).",
      "Reach the EXIT door. Collect sparks — the ending counts them.",
      "",
      "Level 4 holds the Clockwork King. When he slams and staggers,",
      "his core is exposed — land on it. Three times.",
    ];
    ctx.font = "15px monospace";
    ctx.fillStyle = "#c9c9de";
    lines.forEach((l, i) => ctx.fillText(l, W / 2, 110 + i * 22));
    ctx.fillStyle = "#9a9ab8";
    ctx.fillText("B / X — back", W / 2, H - 30);
  }

  function drawPause() {
    ctx.fillStyle = "rgba(8,6,16,0.78)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 34px monospace";
    ctx.fillText("PAUSED", W / 2, 150);
    menu.items.forEach((it, i) =>
      textButton(it.label, W / 2, 230 + i * 45, menu.index === i));
    ctx.fillStyle = "#565672";
    ctx.font = "13px monospace";
    ctx.fillText("Start/A resume · B back", W / 2, H - 40);
  }

  function drawGameOver() {
    ctx.fillStyle = "rgba(10,4,8,0.88)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ff5a3c";
    ctx.font = "bold 44px monospace";
    ctx.fillText("THE EMBER GOES OUT", W / 2, 170);
    ctx.fillStyle = "#9a9ab8";
    ctx.font = "16px monospace";
    ctx.fillText("but embers remember how to burn", W / 2, 210);
    menu.items.forEach((it, i) =>
      textButton(it.label, W / 2, 290 + i * 45, menu.index === i));
  }

  function drawClear() {
    ctx.fillStyle = "rgba(6,14,8,0.7)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#7dff9a";
    ctx.font = "bold 36px monospace";
    ctx.fillText(levelIndex < 3 ? "LEVEL CLEAR" : "THE KING FALLS", W / 2, H / 2 - 10);
    ctx.fillStyle = "#c9c9de";
    ctx.font = "15px monospace";
    ctx.fillText(levelIndex < 3 ? "the door hums — climb higher" : "the winding stops...", W / 2, H / 2 + 28);
  }

  const ENDING_LINES = [
    "The great gear slows... and stops.",
    "",
    "Across the world, rust loosens.",
    "Grass pushes through floorboards.",
    "In the Gloam Deep, crystals wake up glowing,",
    "and for the first time in a hundred years,",
    "nothing in the dark is hungry.",
    "",
    "And on the summit, a small ember",
    "settles into the warm earth,",
    "and dares to become a seed instead.",
  ];

  function drawEnding(dt) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0d1a2a"); g.addColorStop(1, "#2a4a3a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // rising seeds of light
    for (let i = 0; i < 20; i++) {
      const x = (i * 151 + Math.sin(globalTime + i) * 30) % W;
      const y = H - ((i * 97 + globalTime * 25) % (H + 40));
      ctx.fillStyle = `rgba(125,255,154,${0.2 + (i % 3) * 0.15})`;
      ctx.fillRect(x, y, 3, 3);
    }
    endingTimer += dt;
    const shown = Math.floor(endingTimer / 0.7);
    ctx.textAlign = "center";
    ctx.font = "18px monospace";
    for (let i = 0; i < Math.min(shown, ENDING_LINES.length); i++) {
      const a = clamp((endingTimer - i * 0.7) / 0.6, 0, 1);
      ctx.fillStyle = `rgba(230,240,230,${a})`;
      ctx.fillText(ENDING_LINES[i], W / 2, 90 + i * 30);
    }
    if (shown >= ENDING_LINES.length + 1) {
      const a = clamp((endingTimer - (ENDING_LINES.length + 1) * 0.7) / 1.2, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 40px monospace";
      ctx.fillText("THE END", W / 2, H - 130);
      ctx.font = "15px monospace";
      ctx.fillStyle = "#c9c9de";
      const mins = Math.floor(stats.time / 60), secs = Math.floor(stats.time % 60);
      ctx.fillText(`sparks kept: ${stats.sparks}   ·   times extinguished: ${stats.deaths}   ·   time: ${mins}:${String(secs).padStart(2, "0")}`, W / 2, H - 90);
      ctx.fillStyle = "#9a9ab8";
      ctx.fillText("EMBER & the Clockwork King — made of code, noise and light", W / 2, H - 60);
      if (a >= 1) {
        ctx.fillStyle = Math.floor(globalTime * 2) % 2 ? "#fff" : "#9a9ab8";
        ctx.fillText("A / Enter — back to title", W / 2, H - 26);
        if (Input.pressed("jump")) { AudioSys.sfx("confirm"); toTitle(); }
      }
      ctx.globalAlpha = 1;
    }
  }

  // ============================================================
  // menus
  // ============================================================
  function openMenu(m) { menu = m; }
  function titleMenu() {
    return { index: 0, items: [
      { label: "New Game", act: () => { stats = { deaths: 0, time: 0, sparks: 0 }; startLevel(0); } },
      { label: "How to Play", act: () => { state = "howto"; AudioSys.sfx("menu"); } },
    ] };
  }
  function pauseMenu() {
    return { index: 0, items: [
      { label: "Resume", act: resumeGame },
      { label: "Restart Level", act: () => startLevel(levelIndex) },
      { label: "Sound: On", labelFn: () => AudioSys.isMuted() ? "Sound: Off" : "Sound: On",
        act: () => { AudioSys.toggleMute(); } },
      { label: "Quit to Title", act: toTitle },
    ] };
  }
  function gameOverMenu() {
    return { index: 0, items: [
      { label: "Try Again", act: () => startLevel(levelIndex) },
      { label: "Quit to Title", act: toTitle },
    ] };
  }

  function menuNav() {
    if (!menu) return;
    const n = menu.items.length;
    if (Input.pressed("down")) { menu.index = (menu.index + 1) % n; AudioSys.sfx("menu"); }
    if (Input.pressed("up")) { menu.index = (menu.index - 1 + n) % n; AudioSys.sfx("menu"); }
    if (Input.pressed("jump")) {
      const it = menu.items[menu.index];
      AudioSys.sfx("confirm");
      it.act();
      if (menu && menu.items[menu.index] && menu.items[menu.index].labelFn)
        menu.items[menu.index].label = menu.items[menu.index].labelFn();
    }
  }

  function startLevel(i) {
    loadLevel(i);
    state = "play";
    menu = null;
  }
  function resumeGame() { state = "play"; menu = null; AudioSys.playMusic(lv.music); }
  function toTitle() {
    state = "title";
    menu = titleMenu();
    AudioSys.playMusic("title");
  }

  function startEnding() {
    state = "ending";
    endingPhase = 0;
    endingTimer = 0;
    AudioSys.playMusic("ending");
  }

  // ============================================================
  // main update
  // ============================================================
  function update(dt) {
    globalTime += dt;
    Input.update();
    shake = Math.max(0, shake - dt * 30);

    switch (state) {
      case "title":
        menuNav();
        break;
      case "howto":
        if (Input.pressed("back") || Input.pressed("jump")) {
          AudioSys.sfx("back");
          state = "title"; menu = titleMenu();
        }
        break;
      case "play": {
        if (Input.pressed("pause")) {
          state = "pause"; menu = pauseMenu(); AudioSys.sfx("back");
          break;
        }
        stats.time += dt;
        levelTitleTimer = Math.max(0, levelTitleTimer - dt);
        // moving platforms first, so riders get this frame's delta
        for (const pl of platforms) {
          pl.t += dt;
          const range = Math.hypot(pl.x1 - pl.x0, pl.y1 - pl.y0) || 1;
          const omega = pl.speed * Math.PI / range;
          const prog = (Math.sin(pl.t * omega) + 1) / 2;
          const nx = pl.x0 + (pl.x1 - pl.x0) * prog;
          const ny = pl.y0 + (pl.y1 - pl.y0) * prog;
          pl.dx = nx - pl.x; pl.dy = ny - pl.y;
          pl.x = nx; pl.y = ny;
        }
        updatePlayer(dt);
        updateEnemies(dt);
        updateBoss(dt);
        updateHazards(dt);
        updatePickups(dt);
        updateParticles(dt);
        updateCamera(dt);
        break;
      }
      case "clear":
        clearTimer += dt;
        updateParticles(dt);
        if (clearTimer > 2.2) {
          if (levelIndex < 3) startLevel(levelIndex + 1);
          else startEnding();
        }
        break;
      case "pause":
        menuNav();
        if (Input.pressed("pause")) resumeGame();
        if (Input.pressed("back")) resumeGame();
        break;
      case "gameover":
        menuNav();
        if (Input.pressed("back")) { AudioSys.sfx("back"); toTitle(); }
        break;
      case "ending":
        break;
    }
  }

  // ============================================================
  // main draw
  // ============================================================
  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    if (state === "title") { drawTitle(); return; }
    if (state === "howto") { drawHowto(); return; }
    if (state === "ending") { drawEnding(dt); return; }

    ctx.save();
    if (shake > 0)
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawBackground();
    drawTiles();
    drawCheckpoints();
    drawGoal();
    drawSparks();
    drawEnemies();
    drawBoss();
    drawHazards();
    drawPlayer();
    drawParticles();
    ctx.restore();

    drawDarkness();
    drawHUD();

    if (state === "pause") drawPause();
    if (state === "gameover") drawGameOver();
    if (state === "clear") drawClear();
  }

  // ============================================================
  // loop
  // ============================================================
  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 1 / 20);
    update(dt);
    draw(dt);
    requestAnimationFrame(frame);
  }

  // keyboard mute
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM") AudioSys.toggleMute();
  });

  toTitle();
  requestAnimationFrame(frame);

  // small debug hooks (used by the browser-check tests; harmless in play)
  window.EMBER = {
    warp: (i) => startLevel(i),
    state: () => state,
    hearts: () => hearts,
    hurt: () => hurtPlayer(false),
    boss: () => boss,
    player: () => player,
    level: () => levelIndex,
    enemies: () => enemies,
    killBoss: () => { if (boss) { boss.hp = 0; boss.dead = true; hazards.length = 0; AudioSys.stopMusic(); } },
  };
})();