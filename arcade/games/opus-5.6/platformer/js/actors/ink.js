/* Ink and gouache: the drawing kit all characters share. A shape is a Path2D; Ink.paint() gives it an ink outline that is
   thicker on the shadow side, a flat gouache base, a hard painted shadow, a rim of light and visible brush grain. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const TAU = Math.PI * 2;
  const K = (LS.Ink = { INK: '#2b2036', TAU, grain: null, grainL: null, ready: false, lx: -1, ly: -1 });
  const clamp = (K.clamp = (v, a, b) => (v < a ? a : v > b ? b : v));
  K.lerp = (a, b, t) => a + (b - a) * t;
  K.damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
  K.smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  K.outBack = (t) => { t = clamp(t, 0, 1) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };
  K.outCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  K.hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  K.noise = (t, s = 0) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return (K.hash(i + s * 57) * (1 - u) + K.hash(i + 1 + s * 57) * u) * 2 - 1; };
  K.rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // damped spring on a tiny object {v: value, s: speed}
  K.spring = (o, target, stiff, dampf, dt) => { const n = dt > 1 / 90 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) { o.s += ((target - o.v) * stiff - o.s * dampf) * h; o.v += o.s * h; } return o.v; };
  K.canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  K.init = () => {
    if (K.ready) return; K.ready = true;
    // brush grain: long soft strokes plus speckle, light and dark, almost transparent
    const make = (seed, strokes, aMax, size) => {
      const c = K.canvas(size, size), g = c.getContext('2d'), r = K.rng(seed);
      g.lineCap = 'round';
      for (let i = 0; i < strokes; i++) {
        const x = r() * size, y = r() * size, a = -0.6 + r() * 0.5, l = 8 + r() * 34, dark = r() < 0.55;
        g.strokeStyle = dark ? `rgba(60,25,60,${r() * aMax})` : `rgba(255,248,225,${r() * aMax * 1.25})`; g.lineWidth = 0.6 + r() * 3.2;
        for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { if (x + ox < -50 || x + ox > size + 50 || y + oy < -50 || y + oy > size + 50) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + r() * 2, y + oy + Math.sin(a) * l * 0.5 + 3, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
      }
      for (let i = 0; i < strokes * 2; i++) { g.fillStyle = r() < 0.5 ? `rgba(50,20,50,${r() * aMax})` : `rgba(255,250,235,${r() * aMax})`; g.fillRect(r() * size, r() * size, 0.6 + r(), 0.6 + r()); }
      return c;
    };
    K.grainCv = make(7, 420, 0.16, 256); K.grainBigCv = make(19, 700, 0.2, 512);
    const g = K.canvas(4, 4).getContext('2d'); K.grain = g.createPattern(K.grainCv, 'repeat'); K.grainL = g.createPattern(K.grainBigCv, 'repeat');
  };

  /* paint(ctx, path, fill, lw, shade, light, sx, sy, grain)
     shade / light: strength 0..1 of the painted shadow (lower right) and rim light (upper left); sx, sy how deep they reach. */
  K.shadeCol = 'rgba(74,24,84,'; K.lightCol = 'rgba(255,246,214,';
  K.paint = (c, p, fill, lw = 3, shade = 0.26, light = 0.4, sx = 5, sy = 6, grain = 1) => {
    if (lw > 0) { c.strokeStyle = K.INK; c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = lw; K.stroke(c, p); c.translate(lw * 0.13, lw * 0.22); K.stroke(c, p); c.translate(-lw * 0.13, -lw * 0.22); }
    if (!shade && !light && !grain) { c.fillStyle = fill; K.fill(c, p); return; }
    /* One clip, and inside it plain fills. A clip inside a clip looks the same but takes Firefox twice as long; measure with tools/firefox.mjs before touching this.
       K.reach: how far from the origin a shape may extend (smaller is faster; the game sets it per character, cards and portraits use the default) */
    const r = K.reach; c.save(); K.clip(c, p); c.fillStyle = fill; c.fillRect(-r, -r, 2 * r, 2 * r);
    if (grain) { const g = Math.min(r, 300); c.globalAlpha *= grain; c.fillStyle = K.grain; c.fillRect(-g, -g, 2 * g, 2 * g); c.globalAlpha /= grain; }
    if (shade) rim(c, p, K.lx * sx, K.ly * sy, K.shadeCol + shade + ')');
    if (light) rim(c, p, -K.lx * sx * 0.45, -K.ly * sy * 0.45, K.lightCol + light + ')');
    c.restore();
  };
  K.reach = 3000;
  // colours the part of the current clip that the shape, moved a little, leaves free
  const around = new WeakMap();
  function rim(c, p, dx, dy, color) { const r = K.reach; c.fillStyle = color; c.translate(dx, dy);
    if (p.run) { c.beginPath(); c.rect(-r, -r, 2 * r, 2 * r); p.run(c); c.fill('evenodd'); } else { let q = around.get(p); if (!q || q.r !== r) { q = { r, path: new Path2D() }; q.path.rect(-r, -r, 2 * r, 2 * r); q.path.addPath(p); around.set(p, q); } c.fill(q.path, 'evenodd'); }
    c.translate(-dx, -dy); }

  /* A shape that changes every frame: written down as numbers and drawn as the canvas's current path. `new Path2D()` is for shapes that stay: Firefox stops for 0.1 s and
     more each time a page has made another million of them, which took this game one minute. K.fill, K.stroke and K.clip take both kinds. */
  K.Shape = class { constructor() { this.o = []; }
    moveTo(x, y) { this.o.push(0, x, y); } lineTo(x, y) { this.o.push(1, x, y); } quadraticCurveTo(a, b, x, y) { this.o.push(2, a, b, x, y); } bezierCurveTo(a, b, d, e, x, y) { this.o.push(3, a, b, d, e, x, y); }
    ellipse(x, y, rx, ry, rot, a0, a1) { this.o.push(4, x, y, rx, ry, rot, a0, a1); } arc(x, y, r, a0, a1) { this.o.push(4, x, y, r, r, 0, a0, a1); } rect(x, y, w, h) { this.o.push(5, x, y, w, h); } closePath() { this.o.push(6); }
    run(c) { const o = this.o; for (let i = 0; i < o.length;) switch (o[i]) {
      case 0: c.moveTo(o[i + 1], o[i + 2]); i += 3; break; case 1: c.lineTo(o[i + 1], o[i + 2]); i += 3; break; case 2: c.quadraticCurveTo(o[i + 1], o[i + 2], o[i + 3], o[i + 4]); i += 5; break;
      case 3: c.bezierCurveTo(o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5], o[i + 6]); i += 7; break; case 4: c.ellipse(o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5], o[i + 6], o[i + 7]); i += 8; break;
      case 5: c.rect(o[i + 1], o[i + 2], o[i + 3], o[i + 4]); i += 5; break; default: c.closePath(); i += 1; } } };
  K.fill = (c, p) => { if (p.run) { c.beginPath(); p.run(c); c.fill(); } else c.fill(p); };
  K.stroke = (c, p) => { if (p.run) { c.beginPath(); p.run(c); c.stroke(); } else c.stroke(p); };
  K.clip = (c, p) => { if (p.run) { c.beginPath(); p.run(c); c.clip(); } else c.clip(p); };
  // tapered ink stroke through points [x,y,...]: a filled sliver, thick in the middle, thin at the ends
  K.brush = (c, pts, w, color = K.INK) => {
    const n = pts.length / 2; if (n < 2) return; c.fillStyle = color; c.beginPath();
    for (let side = 0; side < 2; side++) for (let k = 0; k < n; k++) {
      const i = side ? n - 1 - k : k, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = pts[b * 2] - pts[a * 2], dy = pts[b * 2 + 1] - pts[a * 2 + 1], l = Math.hypot(dx, dy) || 1, hw = w * 0.5 * (0.18 + 0.82 * Math.sin((Math.PI * (i + 0.35)) / (n - 0.3))) * (side ? -1 : 1);
      const x = pts[i * 2] - (dy / l) * hw, y = pts[i * 2 + 1] + (dx / l) * hw; if (!side && !k) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath(); c.fill();
  };
  K.line = (c, x0, y0, x1, y1, w, color = K.INK) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  K.curve = (c, x0, y0, cx, cy, x1, y1, w, color = K.INK) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke(); };
  K.dot = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  K.oval = (c, x, y, rx, ry, color, rot = 0) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); c.fill(); };
  K.ovalP = (x, y, rx, ry, rot = 0) => { const p = new K.Shape(); p.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); return p; };
  // smooth closed blob through points (Catmull-Rom style with quadratic midpoints)
  K.blob = (pts) => { const p = new K.Shape(), n = pts.length / 2; p.moveTo((pts[0] + pts[n * 2 - 2]) / 2, (pts[1] + pts[n * 2 - 1]) / 2); for (let i = 0; i < n; i++) { const j = ((i + 1) % n) * 2; p.quadraticCurveTo(pts[i * 2], pts[i * 2 + 1], (pts[i * 2] + pts[j]) / 2, (pts[i * 2 + 1] + pts[j + 1]) / 2); } p.closePath(); return p; };
  K.star = (x, y, r1, r2, n, rot = 0) => { const p = new K.Shape(); for (let i = 0; i < n * 2; i++) { const a = rot + (i * Math.PI) / n, r = i & 1 ? r2 : r1; i ? p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : p.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } p.closePath(); return p; };

  // soft glow, pre-rendered once per colour
  const glows = new Map();
  K.glow = (c, x, y, r, color, a = 1) => {
    if (a <= 0.004) return; let s = glows.get(color);
    if (!s) { s = K.canvas(128, 128); const g = s.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, color); d.addColorStop(0.18, color); d.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 1; g.fillStyle = d; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'destination-in'; const m = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 10; i++) m.addColorStop(i / 10, `rgba(0,0,0,${Math.pow(1 - i / 10, 2.2)})`); g.fillStyle = m; g.fillRect(0, 0, 128, 128); glows.set(color, s); }
    const o = c.globalCompositeOperation, ga = c.globalAlpha; c.globalCompositeOperation = 'lighter'; c.globalAlpha = ga * a; c.drawImage(s, x - r, y - r, r * 2, r * 2); c.globalCompositeOperation = o; c.globalAlpha = ga;
  };
  // eye: white with a big glossy iris. open 0..1, gx/gy -1..1
  K.eye = (c, x, y, rx, ry, open, gx, gy, iris = '#3a2436', white = '#fffaf0', pupil = 0.66) => {
    if (open < 0.12) { K.curve(c, x - rx, y, x, y + ry * 0.45, x + rx, y, 2.1); return; }
    c.save(); const p = K.ovalP(x, y, rx, ry * open); c.fillStyle = white; K.fill(c, p); c.save(); K.clip(c, p);
    const px = x + gx * rx * 0.42, py = y + gy * ry * 0.34, pr = rx * (pupil + 0.12);
    K.oval(c, px, py, pr, pr * 1.18, iris); K.oval(c, px, py + pr * 0.42, pr * 0.62, pr * 0.5, 'rgba(190,120,110,.35)');
    K.dot(c, px - pr * 0.34, py - pr * 0.48, pr * 0.34, '#fff'); K.dot(c, px + pr * 0.38, py + pr * 0.42, pr * 0.15, 'rgba(255,255,255,.8)');
    c.fillStyle = 'rgba(70,30,80,.2)'; c.fillRect(x - rx, y - ry * open, rx * 2, ry * open * 0.38);
    c.restore(); c.strokeStyle = K.INK; c.lineCap = 'round'; c.lineWidth = 1; K.stroke(c, p); c.lineWidth = 2.1; c.beginPath(); c.ellipse(x, y, rx, ry * open, 0, Math.PI * 1.06, Math.PI * 1.94); c.stroke(); c.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);
