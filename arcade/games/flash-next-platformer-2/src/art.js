/* EMBERLING — src/art.js
   Every image in the game is generated at load time by this file. There are no
   .png files: sprites are drawn with pixel-snapped shapes into offscreen
   canvases and given an automatic 1px dark outline, tiles are painted from
   per-biome palettes, and the parallax backdrops are procedural.

   Contents
     1. canvas/pixel helpers, auto-outline
     2. Pip the ember-fox (player frames)
     3. creatures + boss
     4. pickups, props, hazards, FX bitmaps
     5. tile sets for the four biomes
     6. layered backdrops
*/
(function (PL) {
  'use strict';

  var A = {};
  var cache = {};
  PL.VW = PL.VW || 512;
  PL.VH = PL.VH || 288;

  /* ================= 1. helpers ================= */
  function mk(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    var x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return { c: c, x: x, w: c.width, h: c.height };
  }
  function px(x, a, b, w, h, col) { x.fillStyle = col; x.fillRect(Math.round(a), Math.round(b), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }
  function ell(x, cx, cy, rx, ry, col) {
    x.fillStyle = col;
    var y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (var y = y0; y <= y1; y++) {
      var dy = ry === 0 ? 0 : (y - cy) / ry;
      if (dy < -1 || dy > 1) continue;
      var hw = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      var a = Math.round(cx - hw), b = Math.round(cx + hw);
      if (b < a) continue;
      x.fillRect(Math.round(a), Math.round(y), (b - a) + 1, 1);
    }
  }
  function ring(x, cx, cy, rx, ry, col) {
    x.fillStyle = col;
    var y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (var y = y0; y <= y1; y++) {
      var dy = ry === 0 ? 0 : (y - cy) / ry;
      if (dy < -1 || dy > 1) continue;
      var hw = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      var a = Math.round(cx - hw), b = Math.round(cx + hw);
      x.fillRect(a, Math.round(y), 1, 1); x.fillRect(b, Math.round(y), 1, 1);
    }
    var x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
    for (var xx = x0; xx <= x1; xx++) {
      var dx = rx === 0 ? 0 : (xx - cx) / rx;
      if (dx < -1 || dx > 1) continue;
      var hh = ry * Math.sqrt(Math.max(0, 1 - dx * dx));
      x.fillRect(Math.round(xx), Math.round(cy - hh), 1, 1);
      x.fillRect(Math.round(xx), Math.round(cy + hh), 1, 1);
    }
  }
  function tri(x, p, col) {
    x.fillStyle = col;
    var minx = Math.floor(Math.min(p[0], p[2], p[4])), maxx = Math.ceil(Math.max(p[0], p[2], p[4]));
    var miny = Math.floor(Math.min(p[1], p[3], p[5])), maxy = Math.ceil(Math.max(p[1], p[3], p[5]));
    function edge(a, b, c, d, qx, qy) { return (d - b) * (qx - a) - (c - a) * (qy - b); }
    for (var yy = miny; yy <= maxy; yy++) for (var xx = minx; xx <= maxx; xx++) {
      var d1 = edge(p[0], p[1], p[2], p[3], xx + .5, yy + .5);
      var d2 = edge(p[2], p[3], p[4], p[5], xx + .5, yy + .5);
      var d3 = edge(p[4], p[5], p[0], p[1], xx + .5, yy + .5);
      var neg = (d1 < 0) || (d2 < 0) || (d3 < 0), pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
      if (!(neg && pos)) x.fillRect(xx, yy, 1, 1);
    }
  }
  function line(x, a, b, c, d, col, w) {
    w = w || 1;
    var steps = Math.max(Math.abs(c - a), Math.abs(d - b)) * 2;
    for (var i = 0; i <= steps; i++) {
      var t = i / (steps || 1);
      px(x, a + (c - a) * t, b + (d - b) * t, w, w, col);
    }
  }

  /** Add a 1px outline of `col` around whatever is already drawn. */
  function outline(src, col) {
    var w = src.w, h = src.h;
    var out = mk(w + 2, h + 2);
    var sd = src.x.getImageData(0, 0, w, h).data;
    function solid(i) { return sd[i * 4 + 3] > 12; }
    out.x.fillStyle = col;
    for (var y = 0; y < h; y++) for (var x0 = 0; x0 < w; x0++) {
      var i = y * w + x0;
      if (solid(i)) continue;
      var n = (x0 > 0 && solid(i - 1)) || (x0 < w - 1 && solid(i + 1)) ||
        (y > 0 && solid(i - w)) || (y < h - 1 && solid(i + w));
      if (n) out.x.fillRect(x0 + 1, y + 1, 1, 1);
    }
    out.x.drawImage(src.c, 1, 1);
    return out;
  }

  /** Build a sprite: draw into a clean canvas, then auto-outline it. */
  function bake(w, h, draw, outlineCol) {
    var s = mk(w, h);
    draw(s.x, s);
    if (outlineCol === null) return s;
    return outline(s, outlineCol || '#160f1c');
  }

  /* ================= 2. PIP the ember-fox ================= */
  /* A kit born from a single spark: rusty-orange fur, cream chest, huge ears,
     and a tail that is literally a flame. Drawn sideways, facing right. */
  var P = {
    k: '#1b1020',        // outline
    o: '#ff9e46',        // fur
    O: '#e9702a',        // fur shade
    c: '#ffeccb',        // chest / muzzle
    w: '#fffaf2',        // eye white
    p: '#241726',        // pupil
    n: '#452637',        // nose
    e: '#ffa8c4',        // inner ear
    f: '#fff3b8',        // flame core
    F: '#ffc247',        // flame mid
    G: '#ff6f22'         // flame outer
  };

  // geometry shared by every frame (units: 24x22 sprite box, feet at y=20)
  function fox(x, opt) {
    var o = opt || {}, k = P.k;
    var sq = o.squash || 0;               // vertical squash (-0.2 .. 0.3)
    var lean = o.lean || 0;               // body tilt
    var bob = o.bob || 0;                 // whole-body y offset
    var legs = o.legs || [0, 0, 0, 0];    // per-leg lift
    var ear = o.ear || 0;                 // ear flick
    var tail = o.tail == null ? 0 : o.tail;
    var blink = !!o.blink;
    var eye = o.eye == null ? 1 : o.eye;  // 1 open, 0 shut
    var arm = o.arm || 0;

    var cx = 11, cy = 12 + bob;
    var rx = 5.2 - sq * 1.2, ry = 4.1 + sq * 1.6;

    // --- tail flame: three stacked tongues waving behind the body
    var tw = Math.sin(tail) * 1.6, tw2 = Math.sin(tail * 1.5 + 1.2) * 2.2;
    tri(x, [cx - 4, cy - 1, cx - 12 + tw2, cy - 4 + tw, cx - 5, cy + 2.5], P.G);
    tri(x, [cx - 4, cy - 0.5, cx - 10 + tw, cy - 3 + tw2 * 0.5, cx - 5, cy + 2], P.F);
    tri(x, [cx - 4.5, cy - 0.2, cx - 8 + tw * 0.6, cy - 1.8, cx - 5, cy + 1.4], P.f);

    // --- back legs then body then front legs (crude depth)
    var legCol = P.O;
    for (var i = 0; i < 2; i++) {
      px(x, cx - 3.4 + i * 2.2, cy + ry - 2.6 - legs[i], 2.2, 3.4 + legs[i], legCol);
    }
    // body
    ell(x, cx + lean, cy, rx, ry, P.o);
    ell(x, cx + lean - 1, cy + 1.4, rx - 1.6, ry - 2, P.O);
    ell(x, cx + lean + 0.6, cy + 2, rx - 2.4, ry - 2.6, P.c);
    // head
    var hx = cx + 4.2 + lean, hy = cy - 4.2;
    ell(x, hx, hy, 3.7, 3.3, P.o);
    // ears
    var e1 = -0.6 + ear * 0.5, e2 = 0.55 - ear * 0.4;
    tri(x, [hx - 2.6, hy - 1.4, hx - 3.4 + e1, hy - 5.4 + e1 * 1.4, hx - 0.4, hy - 2.9], P.o);
    tri(x, [hx + 0.6, hy - 2.6, hx + 1.6 + e2, hy - 5.8 + e2, hx + 3.0, hy - 1.6], P.o);
    tri(x, [hx - 2.2, hy - 1.9, hx - 2.7 + e1, hy - 4.4 + e1, hx - 0.9, hy - 2.7], P.e);
    tri(x, [hx + 1.0, hy - 2.6, hx + 1.6 + e2, hy - 4.6 + e2, hx + 2.4, hy - 2.0], P.e);
    // muzzle
    ell(x, hx + 3.0, hy + 1.1, 2.0, 1.5, P.c);
    px(x, hx + 4.2, hy + 0.3, 1.4, 1.2, P.n);
    // eye
    if (eye && !blink) {
      ell(x, hx + 1.5, hy - 0.4, 1.35, 1.5, P.w);
      px(x, hx + 1.9, hy - 0.9, 1.3, 1.9, P.p);
      px(x, hx + 2.1, hy - 0.8, 0.7, 0.7, '#ffffff');
    } else {
      line(x, hx + 0.6, hy - 0.3, hx + 2.6, hy - 0.2, P.p, 1);
    }
    // whisker sparkles for the happy faces
    if (o.spark) { px(x, hx + 5.4, hy - 2.4, 1, 1, P.f); px(x, hx + 6.2, hy + 2.2, 1, 1, P.F); }
    // front legs
    for (var j = 0; j < 2; j++) {
      px(x, cx + 1.2 + j * 2.4 + arm, cy + ry - 2.8 - legs[j + 2], 2.2, 3.6 + legs[j + 2], P.o);
      px(x, cx + 1.2 + j * 2.4 + arm, cy + ry + 0.4 - legs[j + 2] * 0.2, 2.2, 1, P.c);
    }
  }

  function playerFrames() {
    if (cache.player) return cache.player;
    var F = {};
    function b(opt) { return bake(26, 24, function (x) { fox(x, opt); }, P.k); }

    // idle: breathing + tail sway + one blink cycle
    F.idle = [];
    for (var i = 0; i < 6; i++) {
      var t = i / 6 * Math.PI * 2;
      F.idle.push(b({ bob: Math.sin(t) * 0.5, tail: t * 1.4, ear: Math.sin(t * 0.5) * 0.3, blink: i === 4, legs: [0, 0, 0, 0] }));
    }
    // run: 8-frame cycle with body bob and leg alternation
    F.run = [];
    for (var r = 0; r < 8; r++) {
      var a = r / 8 * Math.PI * 2;
      F.run.push(b({
        bob: Math.abs(Math.sin(a)) * -0.9,
        legs: [Math.max(0, Math.sin(a)) * 1.6, Math.max(0, -Math.sin(a)) * 1.6,
        Math.max(0, -Math.sin(a)) * 1.6, Math.max(0, Math.sin(a)) * 1.6],
        lean: 0.5, tail: a * 2, ear: Math.sin(a) * 0.4, arm: Math.sin(a) * 0.6
      }));
    }
    F.jump = b({ squash: -0.28, bob: -0.6, legs: [1.4, 1.4, 0.6, 0.6], tail: 1.1, lean: 0.7, ear: -0.4, spark: 1 });
    F.fall = b({ squash: 0.22, legs: [-0.6, -0.6, 1.2, 1.2], tail: 2.6, lean: 0.4, ear: 0.5 });
    F.dash = b({ squash: -0.42, legs: [2.2, 1.6, 2.2, 1.6], tail: 4.4, lean: 1.6, ear: -0.8, arm: 1.4 });
    F.hurt = b({ squash: 0.1, legs: [-1, -1, -1, -1], tail: -1.2, ear: 1.2, blink: true, lean: -1 });
    F.land = b({ squash: 0.42, legs: [-1, -1, -0.4, -0.4], tail: 0.2, ear: 0.8 });
    F.swim = [];
    for (var s = 0; s < 4; s++) {
      var u = s / 4 * Math.PI * 2;
      F.swim.push(b({
        bob: Math.sin(u) * 0.6, legs: [Math.sin(u) * 1.5, -Math.sin(u) * 1.5, Math.cos(u) * 1.5, -Math.cos(u) * 1.5],
        tail: u * 1.6, lean: -0.2, ear: 0.3
      }));
    }
    F.celebrate = [];
    for (var v = 0; v < 4; v++) {
      var q = v / 4 * Math.PI * 2;
      F.celebrate.push(b({ bob: -Math.abs(Math.sin(q)) * 2.4, legs: [-1.6, -1.6, -1.6, -1.6], tail: q * 2, ear: 1, spark: 1 }));
    }
    cache.player = F;
    return F;
  }

  // flame glow around Pip's tail, drawn additively at runtime
  function glow(color, r) {
    var key = 'glow' + color + r;
    if (cache[key]) return cache[key];
    var n = r * 2, s = mk(n, n);
    var g = s.x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, color);
    g.addColorStop(0.45, color.replace(/[\d.]+\)$/, '0.28)'));
    g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
    s.x.fillStyle = g; s.x.fillRect(0, 0, n, n);
    cache[key] = s;
    return s;
  }

  /* ================= 3. creatures ================= */
  function creatures() {
    if (cache.mob) return cache.mob;
    var M = {};

    // --- RINDBACK: a nervous shell-crawler, mossy carapace, many legs.
    function rind(t, hurt) {
      return bake(20, 16, function (x) {
        var bob = Math.sin(t) * 0.6;
        for (var i = 0; i < 3; i++) {
          var ph = Math.sin(t * 2 + i) * 1.1;
          line(x, 5 + i * 3, 11 + bob, 3 + i * 3 + ph, 14, '#7d5a3a', 1);
          line(x, 6 + i * 3, 11 + bob, 8 + i * 3 - ph, 14, '#7d5a3a', 1);
        }
        ell(x, 9, 9 + bob, 6.2, 4.2, '#3d2b22');
        ell(x, 9, 8 + bob, 6.0, 3.8, '#69a05a');
        ell(x, 8, 7 + bob, 4.4, 2.6, '#8cc873');
        px(x, 4, 6 + bob, 3, 1, '#bfe89a'); px(x, 9, 5 + bob, 4, 1, '#bfe89a');
        ell(x, 14, 9.5 + bob, 2.6, 2.4, '#4a3327');
        px(x, 15, 8.6 + bob, 1.4, 1.4, hurt ? '#ff5a5a' : '#ffe27a');
        px(x, 16.2, 7.2 + bob, 1, 2, '#6b4a34'); px(x, 17.6, 6.6 + bob, 1, 2, '#6b4a34');
      });
    }
    M.rind = [rind(0), rind(1.2), rind(2.4), rind(3.6)];

    // --- SOOTWING: a bat of ash and static.
    function bat(t) {
      return bake(22, 16, function (x) {
        var f = Math.sin(t);
        var dy = f * 2.4;
        tri(x, [9, 8, 1 - 1, 4 + dy, 4, 11], '#4c3a58');
        tri(x, [9, 8, 17 + 1, 4 + dy, 14, 11], '#4c3a58');
        tri(x, [9, 8, 3, 6 + dy * 0.7, 5.5, 11], '#6a527c');
        tri(x, [9, 8, 15, 6 + dy * 0.7, 12.5, 11], '#6a527c');
        ell(x, 9, 8.5, 3.2, 3.4, '#382a44');
        tri(x, [7.4, 6, 7.0, 2.4, 9.2, 5.4], '#382a44');
        tri(x, [10.6, 6, 11.2, 2.4, 9.0, 5.4], '#382a44');
        px(x, 7.4, 7.6, 1.4, 1.4, '#ffd24a'); px(x, 10.0, 7.6, 1.4, 1.4, '#ffd24a');
        px(x, 8.6, 10.2, 1, 1, '#fff'); px(x, 9.8, 10.2, 1, 1, '#fff');
      });
    }
    M.bat = [bat(0), bat(0.9), bat(1.8), bat(2.7), bat(3.6), bat(4.5)];

    // --- CINDEBURR: a spiky seed that opens to spit embers.
    function burr(t, open) {
      return bake(18, 18, function (x) {
        var s = 1 + Math.sin(t) * 0.05, cx = 9, cy = 9;
        for (var i = 0; i < 12; i++) {
          var a = i / 12 * Math.PI * 2;
          var r0 = 4.4 * s, r1 = (open ? 8.2 : 6.6) * s;
          line(x, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, open ? '#ffb14a' : '#8b6a52', 1.6);
        }
        ell(x, cx, cy, 4.8 * s, 4.8 * s, '#5c4234');
        ell(x, cx, cy, 3.6 * s, 3.6 * s, open ? '#ff8a2a' : '#7a5946');
        if (open) { ell(x, cx, cy, 2.1, 2.1, '#fff0a8'); }
        px(x, cx - 2, cy - 1, 1.4, 1.6, '#2a1c22'); px(x, cx + 1, cy - 1, 1.4, 1.6, '#2a1c22');
      });
    }
    M.burr = [burr(0, false), burr(1.6, false), burr(2.6, true), burr(3.4, true)];

    // --- RUSTLING: a foundry drone with a bent rotor.
    function drone(t, tilt) {
      return bake(20, 16, function (x) {
        px(x, 3, 2, 14, 1, '#8d7b84');
        px(x, 3 + Math.abs(Math.sin(t)) * 5, 1, 6, 2, '#c9b6bf');
        px(x, 9, 3, 2, 2, '#6b5b63');
        ell(x, 10, 9, 5.0, 4.2, '#4a4046');
        ell(x, 10, 8.4, 4.2, 3.4, '#6f5f66');
        px(x, 6, 8, 8, 1, '#332b30');
        px(x, 12, 6.4, 2.6, 2.6, '#ff5b3a');
        px(x, 12.6, 7, 1.2, 1.2, '#ffd0a0');
        px(x, 5, 11, 3, 2, '#3a3238'); px(x, 13, 11, 3, 2, '#3a3238');
        if (tilt) px(x, 16, 8 + Math.sin(t * 2) * 1.5, 2, 1, '#ffb14a');
      });
    }
    M.drone = [drone(0, 0), drone(0.8, 1), drone(1.6, 0), drone(2.4, 1)];

    // --- GLOWBELL: an underwater bell-jelly that pulses.
    function bell(t) {
      return bake(20, 22, function (x) {
        var p = 1 + Math.sin(t) * 0.16;
        ell(x, 10, 8, 6.2 * p, 5.2 / p, 'rgba(140,240,255,0.85)');
        ell(x, 10, 7, 4.4 * p, 3.2 / p, 'rgba(230,255,255,0.95)');
        for (var i = 0; i < 5; i++) {
          var bx = 5.5 + i * 2.4;
          for (var k = 0; k < 6; k++) {
            var yy = 12 + k * 1.4, off = Math.sin(t * 1.4 + k * 0.6 + i) * 1.5;
            px(x, bx + off * (k / 6), yy, 1.4, 1.4, k < 2 ? '#8ef0ff' : '#3ba9c8');
          }
        }
        px(x, 8, 6, 1.6, 1.6, '#0f2a3a'); px(x, 11.4, 6, 1.6, 1.6, '#0f2a3a');
      });
    }
    M.bell = [bell(0), bell(0.8), bell(1.6), bell(2.4), bell(3.2), bell(4.0)];

    // --- VOLTRAX, the Storm Moth: boss of the spire.
    function moth(t, hurt, charge) {
      return bake(76, 52, function (x) {
        var f = Math.sin(t), f2 = Math.sin(t + 0.5);
        var w = 38, cy = 28, cx = 38;
        // wings: four panels, bigger when up
        var up = f * 6;
        tri(x, [cx - 3, cy - 3, cx - w + 2, cy - 16 - up, cx - 10, cy + 10], hurt ? '#ffd0d0' : '#5b4a86');
        tri(x, [cx + 3, cy - 3, cx + w - 2, cy - 16 - up, cx + 10, cy + 10], hurt ? '#ffd0d0' : '#5b4a86');
        tri(x, [cx - 3, cy + 1, cx - w + 6, cy + 14 + up * 0.6, cx - 8, cy + 12], hurt ? '#ffbcbc' : '#463868');
        tri(x, [cx + 3, cy + 1, cx + w - 6, cy + 14 + up * 0.6, cx + 8, cy + 12], hurt ? '#ffbcbc' : '#463868');
        // wing eyespots
        [[cx - 22, cy - 3], [cx + 22, cy - 3], [cx - 20, cy + 9], [cx + 20, cy + 9]].forEach(function (p, i) {
          ell(x, p[0], p[1] - up * (i < 2 ? 0.7 : 0.3), 3.6, 3.0, charge > 0 ? '#ffe479' : '#2b2340');
          ell(x, p[0], p[1] - up * (i < 2 ? 0.7 : 0.3), 1.8, 1.6, '#ffb43a');
        });
        // body segments
        for (var i = 0; i < 5; i++) {
          var yy = cy - 6 + i * 4.2;
          ell(x, cx + Math.sin(t * 1.2 + i * 0.5) * 0.8, yy, 4.6 - i * 0.4, 3.2, i % 2 ? '#6b5aa0' : '#57477f');
        }
        // head + antennae + eyes
        ell(x, cx, cy - 12, 5.6, 5.0, '#7c68b4');
        line(x, cx - 3, cy - 16, cx - 9 + f2, cy - 24, '#9d8ad0', 1.6);
        line(x, cx + 3, cy - 16, cx + 9 - f2, cy - 24, '#9d8ad0', 1.6);
        px(x, cx - 10 + f2, cy - 26, 2.4, 2.4, '#ffe479');
        px(x, cx + 8 - f2, cy - 26, 2.4, 2.4, '#ffe479');
        ell(x, cx - 2.6, cy - 12.6, 2.0, 2.2, charge > 0 ? '#fff2a8' : '#ffd24a');
        ell(x, cx + 2.6, cy - 12.6, 2.0, 2.2, charge > 0 ? '#fff2a8' : '#ffd24a');
        px(x, cx - 3.1, cy - 13.2, 1.1, 1.4, '#2b2340'); px(x, cx + 2.1, cy - 13.2, 1.1, 1.4, '#2b2340');
        // proboscis
        line(x, cx, cy - 8, cx + Math.sin(t * 2) * 2, cy - 3, '#3a2f55', 1.4);
      });
    }
    M.moth = [];
    for (var i2 = 0; i2 < 8; i2++) M.moth.push(moth(i2 / 8 * Math.PI * 2, false, 0));
    M.mothHurt = moth(Math.PI * 0.4, true, 0);
    M.mothCharge = [moth(Math.PI * 0.2, false, 1), moth(Math.PI * 0.7, false, 1)];
    cache.mob = M;
    return M;
  }

  /* ================= 4. pickups / props / fx ================= */
  function props() {
    if (cache.prop) return cache.prop;
    var R = {};

    // Ember Mote: the collectible. A warm spark in a shell.
    function mote(t) {
      return bake(12, 12, function (x) {
        var s = 1 + Math.sin(t) * 0.12;
        ell(x, 6, 6, 3.6 * s, 3.6 * s, '#ff8a2a');
        ell(x, 6, 6, 2.4 * s, 2.4 * s, '#ffd257');
        ell(x, 5.4, 5.2, 1.2, 1.2, '#fff6c8');
        px(x, 6, 0.5, 1, 1.6, '#ffe9a0'); px(x, 6, 10, 1, 1.6, '#ffe9a0');
        px(x, 0.6, 6, 1.6, 1, '#ffe9a0'); px(x, 10, 6, 1.6, 1, '#ffe9a0');
      }, '#5a2b10');
    }
    R.mote = [mote(0), mote(1.1), mote(2.2), mote(3.3), mote(4.4), mote(5.5)];

    // Sun Shard: the level prize, on a pedestal.
    function shard(t) {
      return bake(22, 22, function (x) {
        var s = 1 + Math.sin(t) * 0.08, y = 11 - Math.sin(t * 1.3) * 1.2;
        tri(x, [11, y - 8 * s, 15.5, y - 1, 11, y + 1]);
        tri(x, [11, y - 8 * s, 15.5, y - 1, 11, y + 1], '#ffd766');
        tri(x, [11, y - 8 * s, 6.5, y - 1, 11, y + 1], '#ffab32');
        tri(x, [6.5, y - 1, 11, y + 8 * s, 11, y + 1], '#ff8a2a');
        tri(x, [15.5, y - 1, 11, y + 8 * s, 11, y + 1], '#c9591b');
        px(x, 10, y - 3, 2, 3, '#fff8d8');
      }, '#4a2508');
    }
    R.shard = [shard(0), shard(1), shard(2), shard(3), shard(4), shard(5)];

    // Cinder Core: +1 life.
    R.core = bake(16, 16, function (x) {
      ell(x, 8, 8, 5.6, 5.6, '#8d3b1c');
      ell(x, 8, 8, 4.2, 4.2, '#ff7a2a');
      ell(x, 8, 7, 2.6, 2.6, '#ffd66a');
      tri(x, [8, 1, 10.5, 5.4, 5.5, 5.4], '#ffe9a0');
      px(x, 7, 12, 2, 2, '#8d3b1c');
    }, '#4a1d08');

    // Checkpoint: a cold lantern that lights when touched.
    function lantern(on, t) {
      return bake(18, 26, function (x) {
        px(x, 4, 2, 10, 2, '#4b4450');
        px(x, 6, 0, 6, 2, '#6a6070');
        px(x, 3, 4, 12, 1, '#5a5260');
        px(x, 3, 4, 1, 16, '#6a6070'); px(x, 14, 4, 1, 16, '#4b4450');
        px(x, 3, 20, 12, 2, '#5a5260');
        px(x, 5, 22, 8, 2, '#3d3843');
        if (on) {
          var fl = 5 + Math.sin(t) * 1.2;
          px(x, 4, 5, 10, 15, '#241a26');
          ell(x, 9, 14, 4.2, 3.4 + Math.sin(t) * 0.6, '#ff8a2a');
          ell(x, 9, 12, 2.8, fl * 0.7, '#ffd257');
          ell(x, 9, 10.5, 1.4, fl * 0.45, '#fff6c8');
        } else {
          px(x, 4, 5, 10, 15, '#1b1720');
          px(x, 6, 9, 6, 6, '#2a2531');
          px(x, 7, 12, 2, 2, '#453a4e');
        }
      }, '#12101a');
    }
    R.lantern = [lantern(false, 0), lantern(true, 0), lantern(true, 1.3), lantern(true, 2.6)];

    // Bounce pad ("thumpcap"), air pocket, signpost
    function cap(push) {
      return bake(20, 18, function (x) {
        px(x, 4, 12 - push * 5, 12, 5, '#6b5540');
        ell(x, 10, 11 - push * 6, 8.4, 4.2, '#e06a9a');
        ell(x, 10, 9.6 - push * 6, 6.4, 2.6, '#ff9dc0');
        px(x, 6, 16, 8, 2, '#43301f');
      }, '#2b1c26');
    }
    R.cap = [cap(0), cap(0.2), cap(1)];

    R.sign = bake(18, 20, function (x) {
      px(x, 8, 8, 2, 12, '#5a4230');
      px(x, 1, 1, 16, 10, '#7a5b40');
      px(x, 2, 2, 14, 8, '#a87d54');
      px(x, 3, 4, 12, 1, '#5a4230'); px(x, 3, 6, 9, 1, '#5a4230'); px(x, 3, 8, 11, 1, '#5a4230');
    }, '#2b1c26');

    // Steam vent housing + a bolt pre-warning marker
    R.vent = bake(20, 12, function (x) {
      px(x, 2, 4, 16, 8, '#4a4046');
      px(x, 3, 5, 14, 3, '#6f6068');
      px(x, 4, 8, 12, 2, '#2c262b');
      px(x, 1, 3, 18, 1, '#8d7b84');
      px(x, 5, 11, 2, 1, '#ffb14a'); px(x, 13, 11, 2, 1, '#ffb14a');
    }, '#171119');
    R.boltWarn = bake(16, 16, function (x) {
      ring(x, 8, 8, 6, 6, '#ffe479');
      px(x, 7, 5, 2, 6, '#ffe479'); px(x, 5, 7, 6, 2, '#ffe479');
    }, null);

    // water / FX
    R.bubble = bake(10, 10, function (x) {
      ring(x, 5, 5, 3.4, 3.4, 'rgba(200,246,255,0.95)');
      px(x, 3, 3, 1.4, 1.4, 'rgba(255,255,255,0.9)');
    }, null);
    R.airPocket = bake(24, 16, function (x) {
      ell(x, 12, 9, 10, 6, 'rgba(190,246,255,0.22)');
      ring(x, 12, 9, 10, 6, 'rgba(220,250,255,0.6)');
      px(x, 6, 5, 2, 2, 'rgba(255,255,255,0.7)');
    }, null);
    cache.prop = R;
    return R;
  }

  /* ================= 5. tiles ================= */
  var THEMES = {
    moss: {
      base: '#3b4a3c', dark: '#2a3630', light: '#55684f', cap: '#79bd5e', cap2: '#4f9c48',
      grit: '#6b7d5c', spike: '#cfd8b0', name: 'Moss', accent: '#8cc873'
    },
    brass: {
      base: '#4a4046', dark: '#332c33', light: '#6a5c63', cap: '#c8a24a', cap2: '#8d7b84',
      grit: '#8d7b84', spike: '#ffd0a0', name: 'Brass', accent: '#ffb14a'
    },
    tide: {
      base: '#2b3a55', dark: '#1d2942', light: '#3d5273', cap: '#54d8c8', cap2: '#2a9bb0',
      grit: '#6ea6c0', spike: '#bff2ff', name: 'Tide', accent: '#8ef0ff'
    },
    storm: {
      base: '#3a3453', dark: '#262238', light: '#544a72', cap: '#cfe4ff', cap2: '#8fa6d8',
      grit: '#9a92c0', spike: '#ffe9a0', name: 'Storm', accent: '#c9a8ff'
    }
  };
  THEMES.brass.cap = '#c8a24a';

  function noiseFill(x, w, h, cols, seed, dens) {
    for (var i = 0; i < w * h * (dens || 0.25); i++) {
      var a = Math.floor(PL.util.hash2(i * 3 + seed, i * 7 - seed) * w * h);
      var px2 = a % w, py = Math.floor(a / w);
      var c = cols[Math.floor(PL.util.hash2(px2 + seed, py - seed) * cols.length) % cols.length];
      px(x, px2, py, 1, 1, c);
    }
  }

  function buildTiles(theme) {    var key = 't' + theme;
    if (cache[key]) return cache[key];
    var T = THEMES[theme] || THEMES.moss;
    var out = {};

    // solid body
    out.body = bake(16, 16, function (x) {
      px(x, 0, 0, 16, 16, T.base);
      noiseFill(x, 16, 16, [T.dark, T.light, T.base], theme.length * 13, 0.35);
      if (theme === 'brass') {
        px(x, 0, 7, 16, 1, T.dark); px(x, 0, 8, 16, 1, T.light);
        px(x, 2, 2, 2, 2, '#8d7b84'); px(x, 12, 12, 2, 2, '#8d7b84');
        px(x, 2, 12, 2, 2, '#3b3338'); px(x, 12, 2, 2, 2, '#3b3338');
      } else if (theme === 'tide') {
        for (var i = 0; i < 3; i++) {
          var yy = 3 + i * 5;
          px(x, 1 + i * 4, yy, 8, 1, T.light);
        }
      } else if (theme === 'storm') {
        line(x, 0, 12, 16, 6, T.dark, 1); line(x, 0, 4, 16, 11, T.light, 1);
      } else {
        for (var j = 0; j < 4; j++) {
          var ax = 2 + j * 4, ay = 4 + (j % 2) * 6;
          px(x, ax, ay, 3, 2, T.light); px(x, ax, ay + 2, 3, 1, T.dark);
        }
      }
    }, null);

    // solid with a capped top surface
    out.top = bake(16, 16, function (x) {
      px(x, 0, 0, 16, 16, T.base);
      noiseFill(x, 16, 16, [T.dark, T.light, T.base], theme.length * 29 + 5, 0.3);
      px(x, 0, 0, 16, 4, T.cap2);
      px(x, 0, 0, 16, 2, T.cap);
      for (var i = 0; i < 9; i++) {
        var a = Math.floor(PL.util.hash2(i * 7 + 3, i * 5 - 1) * 16), hh = 1 + (i % 3);
        px(x, a, 2, 1, hh, T.cap);
        px(x, (a + 7) % 16, 3, 1, 1, T.cap2);
      }
      px(x, 0, 4, 16, 1, T.dark);
      if (theme === 'moss') { px(x, 3, 0, 2, 1, '#a8e06a'); px(x, 11, 0, 1, 1, '#a8e06a'); }
      if (theme === 'brass') { px(x, 2, 0, 3, 1, '#e8c77a'); px(x, 10, 0, 4, 1, '#e8c77a'); px(x, 4, 5, 2, 2, '#8d7b84'); px(x, 11, 6, 2, 2, '#8d7b84'); }
      if (theme === 'tide') { for (var k = 0; k < 3; k++) { px(x, 2 + k * 5, 1, 2, 2, '#b8fff2'); } }
      if (theme === 'storm') { px(x, 0, 0, 16, 3, '#dfeeff'); px(x, 0, 3, 16, 1, '#9fb8e0'); px(x, 5, 0, 3, 1, '#ffffff'); }
    }, null);

    // one-way platform
    out.plat = bake(16, 8, function (x) {
      px(x, 0, 0, 16, 5, T.base);
      px(x, 0, 0, 16, 2, T.cap);
      px(x, 0, 2, 16, 1, T.cap2);
      px(x, 0, 5, 16, 1, T.dark);
      if (theme === 'moss') { px(x, 1, 3, 4, 2, T.dark); px(x, 9, 3, 5, 2, T.dark); px(x, 2, 6, 2, 1, T.light); }
      if (theme === 'brass') { px(x, 0, 3, 16, 1, '#2c262b'); px(x, 3, 0, 1, 5, '#8d7b84'); px(x, 11, 0, 1, 5, '#8d7b84'); }
      if (theme === 'tide') { px(x, 0, 3, 16, 2, 'rgba(110,166,192,0.5)'); px(x, 4, 1, 3, 1, '#d8fffa'); }
      if (theme === 'storm') { px(x, 0, 3, 16, 2, '#2a2440'); px(x, 1, 0, 14, 1, '#ffffff'); }
    }, null);

    // crumbling platform
    out.crumb = [];
    function crumbPaint(st2) {
      return function (x) {
        px(x, 0, 0, 16, 5, T.base);
        px(x, 0, 0, 16, 2, T.cap);
        px(x, 0, 5, 16, 1, T.dark);
        var cracks = st2 === 0 ? 0 : st2 === 1 ? 3 : 7;
        for (var c = 0; c < cracks; c++) {
          var cx = 1 + Math.floor(PL.util.hash2(c + st2 * 11, c * 3) * 14);
          line(x, cx, 0, cx + (c % 2 ? 2 : -2), 5, 'rgba(0,0,0,0.55)', 1);
        }
        if (st2 === 2) { px(x, 2, 2, 3, 2, T.dark); px(x, 10, 3, 3, 2, T.dark); }
      };
    }
    for (var st = 0; st < 3; st++) out.crumb.push(bake(16, 8, crumbPaint(st), null));

    // spikes
    out.spike = bake(16, 16, function (x) {
      for (var i = 0; i < 4; i++) {
        var bx = i * 4;
        tri(x, [bx, 16, bx + 2, 4 + (i % 2), bx + 4, 16], T.spike);
        tri(x, [bx + 1, 16, bx + 2, 6 + (i % 2), bx + 3, 16], '#ffffffaa');
      }
      px(x, 0, 14, 16, 2, T.dark);
    }, null);

    // conveyor belt (two animation frames)
    out.conv = [0, 1].map(function (dir) {
      return [0, 1, 2].map(function (fr) {
        return bake(16, 12, function (x) {
          px(x, 0, 0, 16, 10, '#3a3238');
          px(x, 0, 0, 16, 2, '#8d7b84');
          px(x, 0, 8, 16, 2, '#241f24');
          for (var i = 0; i < 4; i++) {
            var a = ((i * 5 + fr * 2) * (dir ? 1 : -1)) % 16;
            if (a < 0) a += 16;
            px(x, a, 3, 2, 1, '#ffb14a');
            px(x, a + 2, 4, 2, 1, '#c9772a');
          }
          px(x, 1, 10, 3, 2, '#6b5b63'); px(x, 12, 10, 3, 2, '#6b5b63');
        }, null);
      });
    });

    // background deco chunks (vines / pipes / coral / icicles)
    out.deco = [0, 1, 2].map(function (v) {
      return bake(16, 24, function (x) {
        if (theme === 'moss') {
          for (var i = 0; i < 14; i++) px(x, 6 + Math.round(Math.sin(i * 0.5 + v) * 2), i * 1.7, 2, 2, i % 3 ? '#4f9c48' : '#79bd5e');
        } else if (theme === 'brass') {
          px(x, 5, 0, 5, 24, '#4a4046'); px(x, 6, 0, 1, 24, '#6f6068');
          px(x, 3, 6 + v * 6, 9, 3, '#332c33');
        } else if (theme === 'tide') {
          for (var k = 0; k < 5; k++) tri(x, [6 + k, 24, 8 + k, 12 + (k % 2) * 6, 10 + k, 24], '#2a9bb0');
          px(x, 7, 10, 2, 2, '#b8fff2');
        } else {
          for (var j = 0; j < 4; j++) tri(x, [4 + j * 3, 0, 5 + j * 3, 12 + (j % 2) * 8, 6 + j * 3, 0], '#cfe4ff');
        }
      }, null);
    });

    cache[key] = out;
    return out;
  }

  /* ================= 6. backdrops ================= */
  function grad(x, w, h, stops) {
    var g = x.createLinearGradient(0, 0, 0, h);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }

  /** Returns {sky, layers:[{c, speed, repeat}], tint, fog} */
  function backdrop(theme) {
    var key = 'b' + theme;
    if (cache[key]) return cache[key];
    var VW = PL.VW, VH = PL.VH;
    var L = { theme: theme, layers: [] };

    function layer(speed, draw, w) {
      var c = mk(w || VW * 2, VH);
      draw(c.x, c.w, c.h);
      L.layers.push({ c: c, speed: speed, w: c.w });
    }

    if (theme === 'moss') {
      L.sky = mk(VW, VH); grad(L.sky.x, VW, VH, [[0, '#f7b98a'], [0.34, '#e98a72'], [0.62, '#7a7d96'], [1, '#2f4a4a']]);
      L.sun = '#ffd9a0';
      layer(0.05, function (x, w, h) {   // far hills
        x.fillStyle = '#6f7f8e';
        for (var i = 0; i < w; i++) {
          var y = h * 0.62 + Math.sin(i * 0.011) * 22 + PL.util.noise2(i * 0.02, 1) * 26;
          x.fillRect(i, y, 1, h - y);
        }
      });
      layer(0.13, function (x, w, h) {   // mid trees
        x.fillStyle = '#3d5a52';
        for (var i = 0; i < w; i++) {
          var y = h * 0.72 + Math.sin(i * 0.017 + 2) * 16 + PL.util.noise2(i * 0.03, 7) * 20;
          x.fillRect(i, y, 1, h - y);
        }
        for (var t = 0; t < 16; t++) {  // big trunks
          var tx = t * (w / 16) + 14, th = 60 + (t % 3) * 26;
          px(x, tx, h - th - 30, 9, th + 30, '#33504a');
          ell(x, tx + 4, h - th - 30, 22, 14, '#2f5347');
          ell(x, tx - 6, h - th - 16, 14, 10, '#2f5347');
        }
      });
      layer(0.30, function (x, w, h) {   // near canopy + ferns
        x.fillStyle = '#1f3a33';
        for (var i = 0; i < w; i++) {
          var y = h * 0.86 + Math.sin(i * 0.03) * 8 + PL.util.noise2(i * 0.05, 13) * 12;
          x.fillRect(i, y, 1, h - y);
        }
        for (var f = 0; f < 22; f++) {
          var fx = f * (w / 22) + 6, fh = 22 + (f % 4) * 12;
          for (var k = 0; k < 10; k++) px(x, fx + Math.sin(k * 0.6) * 6, h - k * (fh / 10), 3, 3, k % 2 ? '#28463c' : '#1f3a33');
        }
        for (var v = 0; v < 12; v++) {   // hanging vines
          var vx = v * (w / 12) + 20;
          for (var q = 0; q < 34; q++) px(x, vx + Math.sin(q * 0.35) * 3, q * 2, 2, 2, '#2e5a44');
        }
      });
      L.tint = 'rgba(90,140,110,0.06)'; L.fog = 'rgba(255,190,140,0.05)';
    }

    if (theme === 'brass') {
      L.sky = mk(VW, VH); grad(L.sky.x, VW, VH, [[0, '#2a1c22'], [0.5, '#4a2418'], [0.82, '#8c3a14'], [1, '#ffb14a']]);
      layer(0.06, function (x, w, h) {   // far towers
        for (var i = 0; i < 22; i++) {
          var tw = 18 + (i % 4) * 12, th = 60 + (i % 5) * 34, tx = i * (w / 22);
          px(x, tx, h - th, tw, th, '#3a2530');
          px(x, tx, h - th, tw, 2, '#5a3a40');
          for (var wdw = 0; wdw < 4; wdw++) px(x, tx + 4 + wdw * 6, h - th + 10 + (wdw % 3) * 14, 3, 4, '#ff9a3c');
        }
      });
      layer(0.16, function (x, w, h) {   // mid pipes and silos
        for (var i = 0; i < 12; i++) {
          var cx2 = i * (w / 12) + 10, ch = 40 + (i % 3) * 30;
          px(x, cx2, h - ch, 26, ch, '#332428');
          px(x, cx2, h - ch, 26, 3, '#5a4048');
          px(x, cx2 + 4, h - ch + 8, 18, 2, '#4a3538');
          ell(x, cx2 + 13, h - ch, 13, 6, '#3d2c30');
        }
        px(x, 0, h - 12, w, 12, '#2a1e22');
      });
      layer(0.34, function (x, w, h) {   // near machinery
        for (var i = 0; i < 9; i++) {
          var bx = i * (w / 9), by = h - 26 - (i % 2) * 14;
          px(x, bx, by, 44, h - by, '#241a1e');
          px(x, bx + 4, by - 6, 12, 8, '#241a1e');
          px(x, bx + 6, by + 6, 4, 4, '#ff7a2a');
          px(x, bx + 20, by + 10, 18, 3, '#3a2a2e');
        }
      });
      L.tint = 'rgba(255,120,40,0.07)'; L.fog = 'rgba(255,90,30,0.06)';
    }

    if (theme === 'tide') {
      L.sky = mk(VW, VH); grad(L.sky.x, VW, VH, [[0, '#071527'], [0.45, '#0d2f4a'], [0.8, '#12556b'], [1, '#0a3a50']]);
      layer(0.07, function (x, w, h) {   // far crystal wall
        for (var i = 0; i < 26; i++) {
          var sx = i * (w / 26), sh = 40 + (i % 4) * 30;
          tri(x, [sx, h, sx + 14, h - sh, sx + 28, h], '#14324a');
        }
      });
      layer(0.18, function (x, w, h) {   // stalactites + glow crystals
        for (var i = 0; i < 30; i++) {
          var sx = i * (w / 30) + 4, sh = 24 + (i % 5) * 22;
          tri(x, [sx, 0, sx + 7, sh, sx + 14, 0], '#0f2740');
        }
        for (var k = 0; k < 20; k++) {
          var gx = (k * 61) % w, gy = 30 + ((k * 97) % (h - 60));
          tri(x, [gx, gy + 10, gx + 4, gy - 8, gx + 8, gy + 10], '#2a9bb0');
          tri(x, [gx + 2, gy + 10, gx + 4, gy - 2, gx + 6, gy + 10], '#9be8ff');
        }
      });
      layer(0.33, function (x, w, h) {   // near coral silhouettes
        for (var i = 0; i < 16; i++) {
          var cx2 = i * (w / 16) + 8;
          for (var b = 0; b < 7; b++) {
            var by = h - b * 8;
            ell(x, cx2 + Math.sin(b * 1.1 + i) * 7, by, 8 - b * 0.6, 5, '#0a1e30');
          }
        }
        px(x, 0, h - 6, w, 6, '#081826');
      });
      L.tint = 'rgba(60,170,220,0.10)'; L.fog = 'rgba(90,200,235,0.07)';
    }

    if (theme === 'storm') {
      L.sky = mk(VW, VH); grad(L.sky.x, VW, VH, [[0, '#171334'], [0.4, '#2a2350'], [0.75, '#4a3a72'], [1, '#8a6ab0']]);
      layer(0.05, function (x, w, h) {   // distant spire
        tri(x, [w * 0.55, h, w * 0.66, 20, w * 0.78, h], '#221c3c');
        tri(x, [w * 0.1, h, w * 0.2, 90, w * 0.34, h], '#1d1834');
        for (var i = 0; i < 30; i++) px(x, w * 0.66 + ((i * 13) % 18) - 9, 40 + i * 7, 2, 3, '#ffd76a');
      });
      layer(0.14, function (x, w, h) {   // cloud band
        for (var i = 0; i < 40; i++) {
          var cx2 = (i * 71) % w, cy = 40 + ((i * 37) % (h - 80));
          ell(x, cx2, cy, 34 + (i % 4) * 14, 9 + (i % 3) * 4, i % 2 ? '#2f2752' : '#241e42');
        }
      });
      layer(0.3, function (x, w, h) {    // near broken stairs
        for (var i = 0; i < 20; i++) {
          var sx = i * (w / 20);
          px(x, sx, h - 14 - (i % 3) * 10, 22, 40, '#1b1730');
          px(x, sx, h - 14 - (i % 3) * 10, 22, 2, '#3a3360');
        }
      });
      L.tint = 'rgba(120,90,220,0.08)'; L.fog = 'rgba(160,150,255,0.06)';
    }

    cache[key] = L;
    return L;
  }

  /** Rotating gear bitmap for the foundry, drawn live. */
  function gear(r, col, col2) {
    var key = 'gear' + r + col;
    if (cache[key]) return cache[key];
    var n = r * 2 + 2, s = mk(n, n), x = s.x, c = r + 1;
    var teeth = Math.max(6, Math.round(r / 2.6));
    for (var i = 0; i < teeth; i++) {
      var a = i / teeth * Math.PI * 2;
      px(x, c + Math.cos(a) * (r - 2) - 2, c + Math.sin(a) * (r - 2) - 2, 5, 5, col);
    }
    ell(x, c, c, r - 2, r - 2, col);
    ell(x, c, c, r - 5, r - 5, col2);
    ell(x, c, c, 2.6, 2.6, col);
    for (var k = 0; k < 4; k++) {
      var b = k / 4 * Math.PI * 2;
      line(x, c + Math.cos(b) * 3, c + Math.sin(b) * 3, c + Math.cos(b) * (r - 6), c + Math.sin(b) * (r - 6), col, 2);
    }
    cache[key] = s;
    return s;
  }

  /** Heart icon for the life meter (baked, no font needed). */
  function heart(full) {
    var key = 'heart' + full;
    if (cache[key]) return cache[key];
    cache[key] = bake(12, 11, function (x) {
      var c1 = full ? '#ff5d7a' : '#3a2f42', c2 = full ? '#ffb0c0' : '#4a3f52';
      ell(x, 3.6, 4.2, 3.2, 3.2, c1); ell(x, 8.4, 4.2, 3.2, 3.2, c1);
      tri(x, [0.4, 5.2, 11.6, 5.2, 6, 10.6], c1);
      ell(x, 3.2, 3.4, 1.4, 1.4, c2);
      px(x, 2, 2, 2, 1, full ? '#ffe0ea' : '#5a4f62');
    }, '#1b1020');
    return cache[key];
  }

  A.fox = fox;
  A.playerFrames = playerFrames;
  A.creatures = creatures;
  A.props = props;
  A.tiles = buildTiles;
  A.backdrop = backdrop;
  A.gear = gear;
  A.heart = heart;
  A.glow = glow;
  A.mk = mk;
  A.px = px; A.ell = ell; A.ring = ring; A.tri = tri; A.line = line; A.bake = bake;
  A.P = P;
  A.THEMES = THEMES;
  PL.art = A;
})(window.EMBERLING = window.EMBERLING || {});
