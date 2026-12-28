/* World renderer, part 0: random numbers, tileable noise fields, colours, painterly helpers. Files r0..r5 and render.js load in alphabetical order. */
(function (part) { const root = typeof window !== 'undefined' ? window : globalThis; root.LS = root.LS || {}; (root.LS.parts = root.LS.parts || []).push(part); part(root); })(function (root) { // kept in LS.parts: painter.js runs these files in a background thread too
  'use strict';
  const LS = (root.LS = root.LS || {}), U = (LS.RU = {});
  U.rng = (seed) => { let a = seed >>> 0; const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a0, b0) => a0 + (b0 - a0) * f(); f.i = (a0, b0) => Math.floor(f.r(a0, b0 + 1)); f.pick = (l) => l[Math.floor(f() * l.length)]; f.s = () => f() * 2 - 1; return f; };
  U.hash = (x, y = 0, s = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v); U.lerp = (a, b, t) => a + (b - a) * t;
  U.ss = (a, b, v) => { v = U.clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  U.canvas = (w, h) => { w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h)); if (typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const hexCache = {};
  U.rgb = (c) => { if (typeof c !== 'string') return c; return hexCache[c] ?? (hexCache[c] = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]); };
  U.css = (c, a = 1) => { c = U.rgb(c); return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; };
  U.mix = (a, b, t) => { a = U.rgb(a); b = U.rgb(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  U.jit = (c, r, amt) => { c = U.rgb(c); const l = (r() - 0.5) * amt * 2; return [U.clamp(c[0] + l + (r() - 0.5) * amt * 0.5, 0, 255), U.clamp(c[1] + l + (r() - 0.5) * amt * 0.5, 0, 255), U.clamp(c[2] + l + (r() - 0.5) * amt * 0.5, 0, 255)]; };

  /* tileable noise: 512x512 fields in 0..1, sampled with integer world pixels */
  const N = 512, M = N - 1;
  function grad(ix, iy, p, s, dx, dy) { const h = U.hash(((ix % p) + p) % p, ((iy % p) + p) % p, s) * 6.2831853; return Math.cos(h) * dx + Math.sin(h) * dy; }
  U.field = (base, oct, seed) => {
    const f = new Float32Array(N * N); let amp = 1, tot = 0;
    for (let o = 0, p = base; o < oct; o++, p *= 2, amp *= 0.5) {
      if (p > N / 2) break; tot += amp; const st = p / N;
      // gradients of this octave, looked up instead of rehashed per pixel
      const gx = new Float32Array(p * p), gy = new Float32Array(p * p); for (let i = 0; i < p * p; i++) { const h = U.hash(i % p, (i / p) | 0, seed + o * 31) * 6.2831853; gx[i] = Math.cos(h); gy[i] = Math.sin(h); }
      for (let y = 0, k = 0; y < N; y++) { const fy = y * st, iy = Math.floor(fy), dy = fy - iy, v = dy * dy * dy * (dy * (dy * 6 - 15) + 10), y0 = iy * p, y1 = ((iy + 1) % p) * p;
        for (let x = 0; x < N; x++, k++) { const fx = x * st, ix = Math.floor(fx), dx = fx - ix, u = dx * dx * dx * (dx * (dx * 6 - 15) + 10), x1 = (ix + 1) % p;
          const a = gx[y0 + ix] * dx + gy[y0 + ix] * dy, b = gx[y0 + x1] * (dx - 1) + gy[y0 + x1] * dy, c = gx[y1 + ix] * dx + gy[y1 + ix] * (dy - 1), d = gx[y1 + x1] * (dx - 1) + gy[y1 + x1] * (dy - 1);
          f[k] += amp * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v); } }
    }
    let lo = 9, hi = -9; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; } const k = 1 / (hi - lo); for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) * k; return f;
  };
  U.worley = (cells, seed) => { // F1, F2-F1, cell id
    const d1 = new Float32Array(N * N), ed = new Float32Array(N * N), id = new Float32Array(N * N), s = N / cells, px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
    for (let i = 0; i < cells * cells; i++) { px[i] = U.hash(i, 1, seed); py[i] = U.hash(i, 2, seed); }
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) { const cx = Math.floor(x / s), cy = Math.floor(y / s); let a = 1e9, b = 1e9, w = 0;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells), dx = (cx + i + px[q]) * s - x, dy = (cy + j + py[q]) * s - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; w = q; } else if (d < b) b = d; }
      a = Math.sqrt(a) / s; b = Math.sqrt(b) / s; d1[k] = a; ed[k] = b - a; id[k] = U.hash(w, 7, seed); }
    return { d: d1, e: ed, id };
  };
  let F = null;
  U.noise = () => F ?? (F = { a: U.field(4, 6, 11), b: U.field(3, 5, 77), c: U.field(8, 5, 401), f: U.field(48, 3, 5), g: U.field(128, 2, 9), w: U.worley(12, 3), w2: U.worley(28, 8) });
  U.at = (f, x, y) => f[((y & M) << 9) | (x & M)];

  /* bake a material: fn(x,y,o) sets o[0..2] colour 0..255 and o[3] height (0..1). Returns albedo + half-size normal canvases. */
  U.bake = (size, fn, strength = 3) => {
    const a = U.canvas(size, size), ac = a.getContext('2d'), im = ac.createImageData(size, size), D = im.data, H = new Float32Array(size * size), o = [0, 0, 0, 0];
    for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k++) { fn(x, y, o); const i = k * 4; D[i] = o[0]; D[i + 1] = o[1]; D[i + 2] = o[2]; D[i + 3] = 255; H[k] = o[3]; }
    ac.putImageData(im, 0, 0);
    const hs = size >> 1, n = U.canvas(hs, hs), nc = n.getContext('2d'), ni = nc.createImageData(hs, hs), ND = ni.data;
    for (let y = 0, k = 0; y < hs; y++) for (let x = 0; x < hs; x++, k += 4) { const X = x * 2, Y = y * 2, l = H[Y * size + ((X - 2 + size) % size)], r = H[Y * size + ((X + 2) % size)], u = H[((Y - 2 + size) % size) * size + X], d = H[((Y + 2) % size) * size + X];
      const nx = (l - r) * strength, ny = (u - d) * strength, q = 1 / Math.hypot(nx, ny, 1); ND[k] = 128 + nx * q * 127; ND[k + 1] = 128 + ny * q * 127; ND[k + 2] = 0; ND[k + 3] = 255; }
    nc.putImageData(ni, 0, 0); return { albedo: a, normal: n, size };
  };
  /* grey noise tile as an overlay pattern: value -> alpha of black/white */
  U.noiseTile = (field, fn, size = 512) => { const c = U.canvas(size, size), x = c.getContext('2d'), im = x.createImageData(size, size), D = im.data; for (let i = 0; i < size * size; i++) { const v = fn(field[i], i & 511, i >> 9); D[i * 4] = v[0]; D[i * 4 + 1] = v[1]; D[i * 4 + 2] = v[2]; D[i * 4 + 3] = v[3]; } x.putImageData(im, 0, 0); return c; };
  let paint = null;
  /* overlays that make any flat shape look like gouache on paper */
  U.paint = () => { if (paint) return paint; const f = U.noise();
    paint = {
      blotch: U.noiseTile(f.a, (v) => (v > 0.5 ? [255, 246, 225, (v - 0.5) * 210] : [20, 16, 50, (0.5 - v) * 230])),
      wash: U.noiseTile(f.b, (v) => (v > 0.52 ? [255, 240, 215, (v - 0.52) * 260] : [30, 22, 66, (0.52 - v) * 260])),
      grain: U.noiseTile(f.g, (v, x, y) => { const q = (v + U.at(f.f, x, y)) / 2; return q > 0.5 ? [255, 255, 255, (q - 0.5) * 190] : [0, 0, 20, (0.5 - q) * 210]; }),
      dry: U.noiseTile(f.f, (v, x, y) => { const q = U.at(f.f, x >> 3, y * 2) * 0.6 + U.at(f.a, x, y) * 0.4; return [255, 250, 235, q > 0.56 ? (q - 0.56) * 420 : 0]; }),
    };
    return paint; };
  /* overlay the paint textures on what is already painted (keeps alpha) */
  U.gouache = (ctx, x, y, w, h, k = 1, o = {}) => { const p = U.paint(); ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    for (const [img, a, sc] of [[p.wash, 0.5, o.big ?? 2.6], [p.blotch, 0.42, 1.1], [p.dry, o.dry ?? 0.25, 1.4], [p.grain, 0.3, 1]]) { ctx.globalAlpha = a * k; const pt = ctx.createPattern(img, 'repeat'); pt.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); ctx.fillStyle = pt; ctx.fillRect(x, y, w, h); }
    ctx.restore(); };
  /* irregular ink line through points */
  U.ink = (ctx, pts, w, col, r, close) => { ctx.save(); ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let k = 0; k < 2; k++) { ctx.lineWidth = w * (k ? 0.55 : 1); ctx.globalAlpha *= k ? 0.7 : 0.9; ctx.beginPath(); pts.forEach((p, i) => { const x = p[0] + r.s() * w * 0.3, y = p[1] + r.s() * w * 0.3; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); if (close) ctx.closePath(); ctx.stroke(); } ctx.restore(); };
  U.poly = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
  U.rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  /* filled shape with watercolour edge: colour, darker rim, ink */
  U.shape = (ctx, pts, col, r, o = {}) => { U.poly(ctx, pts); ctx.fillStyle = Array.isArray(col) || col[0] === '#' ? U.css(col) : col; ctx.fill(); if (o.rim !== 0) { ctx.save(); ctx.clip(); ctx.strokeStyle = U.css(o.rimCol ?? '#1a1438', 0.16 * (o.rim ?? 1)); for (const w of [18, 9]) { ctx.lineWidth = w; U.poly(ctx, pts); ctx.stroke(); } ctx.restore(); } if (o.ink) U.ink(ctx, pts, o.ink, o.inkCol ?? 'rgba(38,26,54,.85)', r, true); };
  U.grad = (ctx, x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c, a]) => g.addColorStop(t, U.css(c, a ?? 1))); return g; };
  U.rad = (ctx, x, y, r, stops, r0 = 0) => { const g = ctx.createRadialGradient(x, y, r0, x, y, r); stops.forEach(([t, c, a]) => g.addColorStop(t, U.css(c, a ?? 1))); return g; };
  const glowCache = {};
  U.glow = (col = '#ffffff') => { const k = String(col); if (glowCache[k]) return glowCache[k]; const c = U.canvas(256, 256), x = c.getContext('2d'); x.fillStyle = U.rad(x, 128, 128, 128, [[0, col, 1], [0.12, col, 0.72], [0.3, col, 0.34], [0.6, col, 0.09], [1, col, 0]]); x.fillRect(0, 0, 256, 256); return (glowCache[k] = c); };
  /* painted cumulus: puffs from back to front, each a small sphere lit from one side, then dry brush; flat, fading underside */
  U.cloud = (w, h, seed, o) => { const c = U.canvas(w, h), x = c.getContext('2d'), r = U.rng(seed), n = o.n ?? 70, base = h * (o.base ?? 0.78), m = o.lobes ?? 5, lobes = [], lx = o.lx ?? -0.3, ly = o.ly ?? -0.5;
    for (let i = 0; i < m; i++) lobes.push([w * (0.17 + 0.66 * (i + 0.5) / m) + r.s() * w * 0.04, r.r(0.5, 1) * (1 - Math.abs((i + 0.5) / m - 0.5) * 1.05), w * 0.62 / m]);
    const puffs = []; for (let i = 0; i < n; i++) { const l = lobes[i % m], a = r() * 3.1416, d = Math.sqrt(r()), top = base * 0.84 * l[1], R = h * (0.2 - 0.1 * d) * (0.75 + r() * 0.5), cx = U.clamp(l[0] + Math.cos(a) * d * l[2] * 1.1, R + 3, w - R - 3), cy = U.clamp(base - Math.sin(a) * d * top - R * 0.15, R + 3, h - R - 2); puffs.push([cx, cy, R, d]); } puffs.sort((a, b) => b[3] - a[3] + (a[1] - b[1]) * 0.0035);
    x.globalAlpha = o.a ?? 1; for (const [cx, cy, R] of puffs) { const up = U.clamp((base - cy) / (base * 0.8), 0, 1), li = U.mix(o.mid, o.light, 0.25 + 0.75 * up), md = U.mix(o.dark, o.mid, 0.35 + 0.65 * up), g = x.createRadialGradient(cx + lx * R * 0.75, cy + ly * R * 0.75, R * 0.05, cx, cy, R); g.addColorStop(0, U.css(li, 0.95)); g.addColorStop(0.42, U.css(U.mix(li, md, 0.45), 0.92)); g.addColorStop(0.78, U.css(md, 0.85)); g.addColorStop(0.92, U.css(U.mix(md, o.dark, 0.5), 0.5)); g.addColorStop(1, U.css(o.dark, 0)); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < n * 1.5; i++) { const [cx, cy, R] = r.pick(puffs), q = Math.atan2(ly, lx) + r.s() * 0.9; x.strokeStyle = U.css(cy < base * 0.75 ? o.light : o.mid, 0.12 + r() * 0.16); x.lineWidth = 2 + r() * h * 0.025; x.lineCap = 'round'; x.beginPath(); x.arc(cx, cy, R * (0.6 + r() * 0.3), q - 0.35, q + 0.35); x.stroke(); }
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = U.grad(x, 0, base - h * 0.1, 0, h, [[0, '#000000', 0], [0.7, '#000000', 0.8], [1, '#000000', 1]]); x.fillRect(0, base - h * 0.1, w, h); x.globalCompositeOperation = 'source-over'; U.gouache(x, 0, 0, w, h, o.paint ?? 0.5, { dry: 0.4 }); return c; };
});
