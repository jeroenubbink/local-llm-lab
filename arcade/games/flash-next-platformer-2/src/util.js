/* EMBERLING — src/util.js
   Small helpers: math, deterministic noise, particle pool, camera, shake,
   tween helpers and a guarded localStorage save (best time / best score).
*/
(function (PL) {
  'use strict';

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sign(v) { return v < 0 ? -1 : v > 0 ? 1 : 0; }
  function approach(v, target, step) {
    if (v < target) return Math.min(v + step, target);
    if (v > target) return Math.max(v - step, target);
    return v;
  }
  // Frame-rate independent smoothing that behaves well at a fixed 60 Hz step.
  function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randi(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function chance(p) { return Math.random() < p; }

  // Deterministic value noise for backgrounds/terrain decoration.
  function hash2(x, y) {
    var n = (x | 0) * 374761393 + (y | 0) * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }
  function noise2(x, y) {
    var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    var s = function (t) { return t * t * (3 - 2 * t); };
    var a = hash2(x0, y0), b = hash2(x0 + 1, y0), c = hash2(x0, y0 + 1), d = hash2(x0 + 1, y0 + 1);
    var u = s(fx), v = s(fy);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  function aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function circRect(cx, cy, r, rx, ry, rw, rh) {
    var nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
    var dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(c1, c2, t) {
    return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
  }
  function shade(c, k) {
    return [clamp(Math.round(c[0] * k), 0, 255), clamp(Math.round(c[1] * k), 0, 255), clamp(Math.round(c[2] * k), 0, 255)];
  }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  /* ---------------- particles ---------------- */
  function Particles(cap) {
    this.cap = cap || 900;
    this.list = [];
    for (var i = 0; i < this.cap; i++) this.list.push({ life: 0 });
    this.i = 0;
  }
  Particles.prototype.spawn = function (p) {
    // round-robin slot search, skipping dead particles quickly
    for (var n = 0; n < 24; n++) {
      var q = this.list[this.i++ % this.cap];
      if (!q.life) {
        q.life = p.life || 30; q.max = q.life;
        q.x = p.x; q.y = p.y; q.vx = p.vx || 0; q.vy = p.vy || 0;
        q.g = p.g == null ? 0.12 : p.g;
        q.drag = p.drag == null ? 1 : p.drag;
        q.size = p.size || 2;
        q.col = p.col || '#fff';
        q.shape = p.shape || 'rect';   // rect | spark | ring | smoke | text
        q.rot = p.rot || 0; q.vr = p.vr || 0;
        q.fade = p.fade == null ? 1 : p.fade;
        q.text = p.text || '';
        q.grow = p.grow || 0;
        q.z = p.z || 0;
        return q;
      }
    }
    return null;
  };
  Particles.prototype.burst = function (x, y, n, opts) {
    opts = opts || {};
    for (var i = 0; i < n; i++) {
      var a = opts.a == null ? Math.random() * TAU : opts.a + rand(-((opts.spread || TAU) / 2), (opts.spread || TAU) / 2);
      var sp = rand(opts.smin == null ? 0.4 : opts.smin, opts.smax == null ? 2.4 : opts.smax);
      var ox = opts.ox || 0, oy = opts.oy || 0;
      this.spawn({
        x: x + rand(-ox, ox), y: y + rand(-oy, oy),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opts.up || 0),
        life: randi(opts.lmin || 14, opts.lmax || 40),
        col: Array.isArray(opts.col) ? pick(opts.col) : (opts.col || '#fff'),
        size: opts.size == null ? 2 : (Array.isArray(opts.size) ? randi(opts.size[0], opts.size[1]) : opts.size),
        g: opts.g, drag: opts.drag, shape: opts.shape, rot: Math.random() * TAU, vr: opts.vr,
        fade: opts.fade, grow: opts.grow, z: opts.z
      });
    }
  };
  Particles.prototype.update = function () {
    for (var i = 0; i < this.cap; i++) {
      var p = this.list[i];
      if (!p.life) continue;
      p.life--;
      p.vy += p.g;
      p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx; p.y += p.vy;
      p.rot += p.vr;
      p.size = Math.max(0, p.size + p.grow);
    }
  };
  Particles.prototype.draw = function (ctx, camx, camy, front) {
    for (var i = 0; i < this.cap; i++) {
      var p = this.list[i];
      if (!p.life) continue;
      if (!!p.z !== !!front) continue;
      var t = p.life / p.max, sx = p.x - camx, sy = p.y - camy;
      if (sx < -20 || sy < -20 || sx > PL.VW + 20 || sy > PL.VH + 20) continue;
      ctx.globalAlpha = p.fade ? Math.max(0, t) : 1;
      ctx.fillStyle = p.col;
      if (p.shape === 'spark') {
        var L = Math.max(1.5, Math.min(9, Math.hypot(p.vx, p.vy) * 2.4));
        var a = Math.atan2(p.vy, p.vx);
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
        ctx.fillRect(-L, -Math.max(0.5, p.size / 2), L + p.size, Math.max(1, p.size));
        ctx.restore();
      } else if (p.shape === 'ring') {
        ctx.save(); ctx.translate(sx, sy);
        ctx.strokeStyle = p.col; ctx.lineWidth = Math.max(1, p.size * 0.35);
        ctx.beginPath(); ctx.arc(0, 0, p.size * (1.7 - t * 1.3), 0, TAU); ctx.stroke();
        ctx.restore();
      } else if (p.shape === 'text') {
        PL.font.text(ctx, p.text, sx, sy, p.col, p.size || 1, { align: 'center' });
      } else {
        var s = Math.max(1, Math.round(p.size));
        ctx.fillRect(Math.round(sx), Math.round(sy), s, s);
      }
    }
    ctx.globalAlpha = 1;
  };
  Particles.prototype.clear = function () {
    for (var i = 0; i < this.cap; i++) this.list[i].life = 0;
  };

  /** Convenience: emit a burst into whatever owns the particle pool.
      `host` may be the World, the Game, or a Particles pool itself. */
  function burstAt(host, x, y, n, opts) {
    var ps = host && host.parts ? host.parts : host;
    if (ps && ps.burst) ps.burst(x, y, n, opts);
  }

  /* ---------------- camera ----------------
     Three jobs, in order of how much they matter: look a little way in the
     direction you are heading, keep the landing surface on screen while you
     fall, and stay absolutely still while you walk a ledge (any drift at all
     reads as wobble). Smoothing is time based, so it behaves the same whatever
     the refresh rate. */
  function Camera() {
    this.x = 0; this.y = 0; this.ox = 0; this.oy = 0;
    this.shake = 0; this.shakeT = 0; this.lock = 0;
    this.tx = 0; this.ty = 0; this.vy = 0;
  }
  Camera.prototype.bounds = function (w, h) { this.w = w; this.h = h; };
  /* biasY: where the player sits on the screen (0.58 = a bit below centre).
     rate: how fast the view catches up; the caller raises it for a hard fall. */
  Camera.prototype.follow = function (px, py, w, h, snap, biasY, rate) {
    this.tx = clamp(px - PL.VW / 2, 0, Math.max(0, this.w - PL.VW));
    this.ty = clamp(py - PL.VH * (biasY == null ? 0.58 : biasY), 0, Math.max(0, this.h - PL.VH));
    if (snap) { this.x = this.tx; this.y = this.ty; this.vy = 0; }
    else {
      this.x = damp(this.x, this.tx, 11, 1 / 60);
      var prev = this.y;
      this.y = damp(this.y, this.ty, rate || 8.5, 1 / 60);
      this.vy = this.y - prev;
    }
  };
  Camera.prototype.quake = function (amount, time) {
    this.shake = Math.max(this.shake, amount);
    this.shakeT = Math.max(this.shakeT, time || 18);
  };
  Camera.prototype.update = function () {
    if (this.shakeT > 0) {
      this.shakeT--;
      var k = this.shake * (this.shakeT / 24);
      this.ox = Math.round(rand(-k, k));
      this.oy = Math.round(rand(-k, k));
      if (this.shakeT <= 0) { this.shake = 0; this.ox = this.oy = 0; }
    } else { this.ox = this.oy = 0; }
  };
  Camera.prototype.rx = function () { return Math.round(this.x + this.ox); };
  Camera.prototype.ry = function () { return Math.round(this.y + this.oy); };

  /* ---------------- save ---------------- */
  var KEY = 'emberling.save.v1';
  var save = { best: null, seenIntro: false, music: true, sfx: true, assist: null };
  try {
    var raw = window.localStorage.getItem(KEY);
    if (raw) { var o = JSON.parse(raw); for (var k in o) if (o.hasOwnProperty(k)) save[k] = o[k]; }
  } catch (e) { /* file:// with storage disabled: run without saves */ }
  function flush() { try { window.localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } }

  PL.util = {
    TAU: TAU, clamp: clamp, lerp: lerp, sign: sign, approach: approach, damp: damp,
    rand: rand, randi: randi, pick: pick, chance: chance,
    hash2: hash2, noise2: noise2, aabb: aabb, circRect: circRect,
    rgb: rgb, rgba: rgba, mix: mix, shade: shade,
    burstAt: burstAt,
    Particles: Particles, Camera: Camera, save: save, flush: flush
  };
})(window.EMBERLING = window.EMBERLING || {});
