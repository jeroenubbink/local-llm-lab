/* World renderer, part 1: surface materials, baked per pixel (albedo + height -> normal), tileable every 1024 px. */
(function (part) { const root = typeof window !== 'undefined' ? window : globalThis; root.LS = root.LS || {}; (root.LS.parts = root.LS.parts || []).push(part); part(root); })(function (root) { // kept in LS.parts: painter.js runs these files in a background thread too
  'use strict';
  const LS = root.LS, U = LS.RU, MT = (LS.Materials = {}), S = 1024;
  const mod = (a, b) => ((a % b) + b) % b, ss = U.ss;
  /* running-bond blocks. Returns via B: ex = distance to the block edge (px), id = random per block, id2, lx, ly local coords, w, h */
  const B = { ex: 0, id: 0, id2: 0, lx: 0, ly: 0, w: 0, h: 0 };
  function block(x, y, bw, bh, seed, wob) {
    const f = U.noise(); x += (U.at(f.c, x, y) - 0.5) * wob; y += (U.at(f.c, y + 200, x + 90) - 0.5) * wob; x = mod(x, S); y = mod(y, S);
    const rows = Math.round(S / bh), row = Math.floor(y / bh) % rows, n = Math.round(S / bw), off = (row & 1 ? bw / 2 : 0) + (U.hash(row, 1, seed) - 0.5) * bw * 0.3; const X = mod(x + off, S), c = Math.floor(X / bw);
    // every joint is shifted a little, so blocks differ in width
    const jl = c * bw + (U.hash(c, row, seed) - 0.5) * bw * 0.34, jr = (c + 1) * bw + (U.hash((c + 1) % n, row, seed) - 0.5) * bw * 0.34; let col = c, l = jl, r = jr;
    if (X < jl) { col = mod(c - 1, n); r = jl; l = c * bw - bw + (U.hash(col, row, seed) - 0.5) * bw * 0.34; } else if (X > jr) { col = (c + 1) % n; l = jr; r = (c + 2) * bw + (U.hash((c + 2) % n, row, seed) - 0.5) * bw * 0.34; }
    B.lx = X - l; B.ly = y - row * bh; B.w = r - l; B.h = bh; const dx = Math.min(B.lx, B.w - B.lx), dy = Math.min(B.ly, bh - B.ly), q = Math.min(dx, dy), rr = 7; B.ex = dx < rr && dy < rr ? rr - Math.hypot(rr - dx, rr - dy) : q; B.id = U.hash(col, row, seed + 5); B.id2 = U.hash(col, row, seed + 9);
  }
  const set = (o, c, k, h) => { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = h; };
  const mixTo = (o, c, t) => { o[0] += (c[0] - o[0]) * t; o[1] += (c[1] - o[1]) * t; o[2] += (c[2] - o[2]) * t; };
  const R = U.rgb;
  function brick(o, x, y, p) { // p: cols, mortar, bw, bh, seed, moss
    const f = U.noise(), a = U.at(f.a, x, y), g = U.at(f.g, x, y), m = U.at(f.f, x, y), c2 = U.at(f.c, x * 2, y * 2);
    block(x, y, p.bw, p.bh, p.seed, p.wob ?? 5); const e = B.ex + (m - 0.5) * 3.4, ins = ss(p.gap ?? 1.6, (p.gap ?? 1.6) + 2.2, e), col = p.cols[Math.floor(B.id * p.cols.length)];
    const k = 0.82 + B.id2 * 0.26 + (a - 0.5) * 0.3 + (g - 0.5) * 0.2 + (B.ly / B.h < 0.25 ? 0.07 : 0) - ss(0.7, 1, B.ly / B.h) * 0.12; let h = 0.35 + ins * 0.4 + (m - 0.5) * 0.14 * ins + (c2 - 0.5) * 0.12 + (B.id2 - 0.5) * 0.12;
    set(o, col, k, h); if (c2 > 0.72 && B.id > 0.5) { mixTo(o, p.chip ?? [235, 205, 180], (c2 - 0.72) * 2.2); o[3] -= 0.05; }
    if (ins < 1) { const mk = 0.8 + g * 0.35; mixTo(o, [p.mortar[0] * mk, p.mortar[1] * mk, p.mortar[2] * mk], 1 - ins); }
    if (p.moss) { const q = U.at(f.b, x, y) * 0.6 + m * 0.25 + (1 - ins) * 0.24; if (q > p.mossT) { const t = ss(p.mossT, p.mossT + 0.14, q); mixTo(o, [p.moss[0] * (0.7 + g * 0.6), p.moss[1] * (0.7 + g * 0.6), p.moss[2] * (0.7 + g * 0.6)], t * 0.85); o[3] += t * 0.09 * g; } }
  }
  const defs = {
    /* harbour */
    brick: [4, (x, y, o) => brick(o, x, y, { cols: [[186, 96, 72], [203, 116, 84], [168, 82, 68], [214, 134, 98], [176, 104, 92]], mortar: [214, 190, 164], bw: 1024 / 20, bh: 1024 / 46, seed: 3, wob: 4 })],
    plaster: [3.4, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), b = U.at(f.b, x + 90, y), g = U.at(f.g, x, y), m = U.at(f.f, x, y), hole = b * 0.72 + U.at(f.c, x, y) * 0.28;
      const t = ss(0.655, 0.675, hole);
      if (t > 0) { brick(o, x, y, { cols: [[190, 106, 82], [204, 126, 96], [172, 92, 78]], mortar: [206, 184, 160], bw: 1024 / 20, bh: 1024 / 46, seed: 3, wob: 4 }); o[3] -= 0.12; const sh = ss(0.675, 0.7, hole); o[0] *= 0.72 + 0.28 * sh; o[1] *= 0.7 + 0.3 * sh; o[2] *= 0.72 + 0.28 * sh; }
      const k = 0.9 + (a - 0.5) * 0.24 + (g - 0.5) * 0.08 + (m - 0.5) * 0.06, stain = ss(0.5, 0.85, U.at(f.a, x * 2, (y >> 3) + 77)) * 0.16, P = [240 * k, 216 * k, 178 * k]; mixTo(P, [170, 130, 112], stain);
      const cr = U.at(f.w.e, x + ((a * 40) | 0), y + ((b * 40) | 0)); if (cr < 0.035 && U.at(f.b, x + 300, y + 100) > 0.53) mixTo(P, [120, 86, 82], 0.55 * (1 - cr / 0.035));
      const edge = ss(0.63, 0.655, hole); P[0] += edge * 10; P[1] += edge * 10; P[2] += edge * 8; const H = 0.62 + (a - 0.5) * 0.14 + (m - 0.5) * 0.09 - (cr < 0.035 ? 0.05 : 0);
      if (t > 0) { mixTo(P, o, t); o[3] = H + (o[3] - H) * t; } else o[3] = H; o[0] = P[0]; o[1] = P[1]; o[2] = P[2]; }],
    tin: [5, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), g = U.at(f.g, x, y), c = U.at(f.c, x, y), sw = 256, sc = Math.floor(x / sw), yo = mod(y + (sc & 1 ? 128 : 0), S), sr = Math.floor(yo / 256), ly = yo - sr * 256, lx = x - sc * sw, id = U.hash(sc, sr, 21), rid = Math.cos((x / 32) * 6.28318);
      let k = 0.86 + rid * 0.11 + (id - 0.5) * 0.2 + (a - 0.5) * 0.28 + (g - 0.5) * 0.1; const B0 = id > 0.72 ? [106, 152, 146] : id > 0.4 ? [78, 142, 142] : [92, 138, 154]; set(o, B0, k, 0.5 + rid * 0.3);
      const streak = U.at(f.a, x * 3, (y >> 3) + sc * 90), rb = ss(0.5, 0.95, ly / 256) * 0.28 + (ly < 20 ? 0.2 : 0) + (lx < 10 || lx > 246 ? 0.14 : 0), q = c * 0.55 + streak * 0.35 + rb; if (q > 0.62) { const t = ss(0.62, 0.8, q); mixTo(o, [184 - c * 60, 96 - c * 30, 52], t * 0.88); o[3] += (g - 0.5) * 0.18 * t; }
      if (ly < 5) { o[0] *= 0.5; o[1] *= 0.5; o[2] *= 0.55; o[3] -= 0.2; } else if (ly < 14) { const t = 1 - (ly - 5) / 9; o[0] *= 1 - 0.3 * t; o[1] *= 1 - 0.3 * t; o[2] *= 1 - 0.3 * t; }
      const rx = mod(x + 16, 64) - 32, ry = ly - 26, rd = Math.hypot(rx + 16, ry); if (rd < 4.5) { set(o, [214, 206, 178], 1.05 - rd * 0.08, 0.95); } else if (rd < 7) { o[0] *= 0.62; o[1] *= 0.6; o[2] *= 0.62; } }],
    quay: [4.4, (x, y, o) => { brick(o, x, y, { cols: [[206, 172, 146], [190, 156, 140], [216, 186, 154], [178, 148, 140], [200, 164, 148]], mortar: [104, 74, 88], bw: 1024 / 11, bh: 1024 / 20, seed: 33, wob: 8, gap: 2, chip: [240, 220, 190], moss: [142, 150, 84], mossT: 0.7 }); }],
    planks: [4, (x, y, o) => plank(o, x, y, [[168, 118, 78], [186, 136, 92], [146, 100, 70], [176, 128, 96]], 64)],
    darkplanks: [4, (x, y, o) => plank(o, x, y, [[106, 74, 66], [122, 86, 72], [92, 64, 62], [112, 82, 80]], 64)],
    /* farms */
    earth: [4.5, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), g = U.at(f.g, x, y), m = U.at(f.f, x, y), b = U.at(f.b, x, y), st = U.at(f.a, x + ((b * 60) | 0), y * 4 + ((a * 50) | 0)); const k = 0.78 + (a - 0.5) * 0.4 + (g - 0.5) * 0.22 + (st - 0.5) * 0.35; set(o, b > 0.55 ? [158, 98, 66] : [142, 86, 62], k, 0.4 + a * 0.2 + m * 0.12 + st * 0.1); mixTo(o, [196, 142, 88], ss(0.6, 0.8, st) * 0.4);
      const wx = x + ((m * 9) | 0), wy = y + ((g * 7) | 0), id = U.at(f.w.id, wx, wy); if (id > 0.76) { const d = U.at(f.w.d, wx, wy) * (1.3 - (id - 0.76) * 2.4) + (U.at(f.c, x, y) - 0.5) * 0.16, t = 1 - ss(0.27, 0.31, d); if (t > 0) { const q = 0.6 + (id * 37 % 1) * 0.24 + (0.27 - d) * 0.7 + (g - 0.5) * 0.24 + (U.at(f.c, x * 2, y * 2) - 0.5) * 0.3; mixTo(o, id > 0.88 ? [182 * q, 146 * q, 122 * q] : [168 * q, 128 * q, 104 * q], t); o[3] += t * (0.4 - d); } else if (d < 0.37) { o[0] *= 0.72; o[1] *= 0.7; o[2] *= 0.72; } } }],
    drystone: [5, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), g = U.at(f.g, x, y), m = U.at(f.f, x, y); const wx = x + (((a - 0.5) * 26) | 0), wy = y * 2 + (((m - 0.5) * 8) | 0), e = U.at(f.w2.e, wx, wy), id = U.at(f.w2.id, wx, wy), t = ss(0.05, 0.16, e), q = 0.76 + id * 0.36 + (g - 0.5) * 0.2 + (a - 0.5) * 0.3; set(o, id > 0.6 ? [206, 186, 150] : id > 0.3 ? [188, 164, 136] : [198, 170, 128], q, 0.25 + t * 0.5 + (m - 0.5) * 0.12); mixTo(o, [70, 46, 52], (1 - t) * 0.88); const l = U.at(f.b, x + 40, y + 40) * 0.6 + m * 0.4; if (l > 0.6 && t > 0.4) mixTo(o, id > 0.5 ? [152, 160, 84] : [226, 178, 92], ss(0.6, 0.72, l) * 0.6); }],
    /* arcade */
    limestone: [4.5, (x, y, o) => { const f = U.noise(); brick(o, x, y, { cols: [[126, 172, 164], [142, 184, 168], [112, 160, 160], [156, 190, 170]], mortar: [44, 84, 96], bw: 128, bh: 64, seed: 13, wob: 10, gap: 2.4, chip: [206, 226, 196], moss: [66, 128, 92], mossT: 0.62 }); const st = U.at(f.a, x + 30, y * 5); o[0] += (st - 0.5) * 34; o[1] += (st - 0.5) * 34; o[2] += (st - 0.5) * 28; const w = U.at(f.w2.d, x, y), id = U.at(f.w2.id, x, y); if (id > 0.9 && w < 0.34 && U.at(f.b, x, y) > 0.45) { const t = w / 0.34; set(o, [214, 212, 184], 0.55 + t * 0.55, 0.95 - t * 0.35); if (t < 0.36) set(o, [46, 60, 72], 1, 0.5); } }],
    mosaic: [4, (x, y, o) => { const f = U.noise(), g = U.at(f.g, x, y), m = U.at(f.f, x, y), a = U.at(f.a, x, y), s = 16, wx = x + (((m - 0.5) * 3) | 0), wy = y + (((g - 0.5) * 3) | 0), cx = Math.floor(wx / s), cy = Math.floor(wy / s), lx = mod(wx, s), ly = mod(wy, s), e = Math.min(lx, ly, s - lx, s - ly), id = U.hash(mod(cx, 64), mod(cy, 64), 4);
      const u = mod(cx, 16) - 7.5, v = mod(cy, 16) - 7.5, d = Math.hypot(u, v), ang = Math.atan2(v, u); let c = d < 2.2 ? [240, 188, 92] : d < 5.4 + Math.cos(ang * 6) * 1.7 ? [58, 148, 152] : d < 7.2 ? [232, 222, 196] : Math.abs(u) + Math.abs(v) > 12.5 ? [206, 98, 82] : [96, 180, 172];
      const gone = U.at(f.b, x, y) * 0.6 + id * 0.3 > 0.63; if (gone) set(o, [92, 122, 118], 0.72 + a * 0.35 + (g - 0.5) * 0.3, 0.3 + m * 0.14); else { set(o, c, 0.78 + id * 0.3 + (a - 0.5) * 0.24 + (ly < 4 ? 0.1 : 0), 0.7 + (id - 0.5) * 0.18); if (e < 1.6) mixTo(o, [58, 88, 92], 0.85), (o[3] = 0.42); } }],
    /* tower */
    granite: [4.6, (x, y, o) => { const f = U.noise(); brick(o, x, y, { cols: [[104, 108, 148], [116, 118, 156], [92, 98, 140], [128, 124, 160], [110, 104, 142]], mortar: [40, 38, 72], bw: 1024 / 10, bh: 1024 / 20, seed: 23, wob: 9, gap: 2.6, chip: [176, 172, 200] }); const sp = U.at(f.g, x + 51, y + 13); if (sp > 0.76) { o[0] += 30; o[1] += 30; o[2] += 34; } const wet = ss(0.55, 0.85, U.at(f.a, x * 2, (y >> 2) + 40)); o[0] *= 1 - wet * 0.24; o[1] *= 1 - wet * 0.18; o[2] *= 1 - wet * 0.08; }],
    iron: [4, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), g = U.at(f.g, x, y), c = U.at(f.c, x, y), px = Math.floor(x / 128), py = Math.floor(y / 128), lx = mod(x, 128), ly = mod(y, 128), id = U.hash(px, py, 61), e = Math.min(lx, ly, 128 - lx, 128 - ly); set(o, id > 0.5 ? [92, 90, 122] : [82, 86, 116], 0.86 + (a - 0.5) * 0.3 + (g - 0.5) * 0.12 + (id - 0.5) * 0.1, 0.5 + (a - 0.5) * 0.1); if (e < 3) { o[0] *= 0.48; o[1] *= 0.48; o[2] *= 0.55; o[3] = 0.25; } else if (e < 6) { o[0] += 20; o[1] += 20; o[2] += 22; o[3] += 0.14; }
      const rx = mod(lx, 32) - 16, ry = mod(ly, 32) - 16, d = Math.hypot(rx, ry); if (e < 24 && e > 6 && d < 5.5) { set(o, [172, 160, 166], 1.05 - d * 0.07, 1 - d * 0.05); } else if (e < 26 && d < 8) { o[0] *= 0.7; o[1] *= 0.7; o[2] *= 0.74; } const q = c * 0.6 + U.at(f.a, x * 3, y >> 3) * 0.4; if (q > 0.58) mixTo(o, [166, 88, 62], ss(0.58, 0.8, q) * 0.7); }],
    brass: [3, (x, y, o) => { const f = U.noise(), a = U.at(f.a, x, y), br = U.at(f.f, x >> 2, y * 3), c = U.at(f.c, x, y); set(o, [214, 166, 82], 0.8 + (a - 0.5) * 0.4 + (br - 0.5) * 0.22, 0.5 + br * 0.08); if (c > 0.62) mixTo(o, [84, 142, 122], ss(0.62, 0.8, c) * 0.6); }],
  };
  function plank(o, x, y, cols, ph) { const f = U.noise(), row = Math.floor(y / ph), ly = mod(y, ph), X = mod(x + U.hash(row, 3, 7) * S, S), len = 341.34, col = Math.floor(X / len), lx = X - col * len, id = U.hash(col, row, 17), g = U.at(f.g, x, y), e = Math.min(ly, ph - ly), ej = Math.min(lx, len - lx), wv = U.at(f.a, x >> 1, y + ((id * 400) | 0)), gr = Math.sin((ly + wv * 46) * 0.62 + id * 40) * 0.5 + 0.5, fine = U.at(f.f, x >> 3, y * 2 + ((id * 99) | 0));
    set(o, cols[Math.floor(id * cols.length)], 0.82 + gr * 0.13 + (fine - 0.5) * 0.3 + (g - 0.5) * 0.08 + (wv - 0.5) * 0.18, 0.6 + gr * 0.08 + (fine - 0.5) * 0.12); const kx = lx - len * (0.3 + id * 0.4), ky = (ly - ph / 2) * 1.7, kd = Math.hypot(kx, ky); if (id > 0.45 && kd < 15) { o[0] *= 0.6 + (Math.sin(kd * 1.2) * 0.5 + 0.5) * 0.3; o[1] *= 0.56 + (Math.sin(kd * 1.2) * 0.5 + 0.5) * 0.3; o[2] *= 0.6; }
    if (e < 2.5 || ej < 2) { o[0] *= 0.36; o[1] *= 0.34; o[2] *= 0.42; o[3] = 0.2; } else if (ly < 7) { o[0] += 22; o[1] += 20; o[2] += 16; o[3] += 0.06; } if (ej > 6 && ej < 14 && Math.min(Math.abs(ly - 14), Math.abs(ly - ph + 14)) < 4) set(o, [70, 62, 76], 1, 0.75); }
  const cache = {};
  MT.get = (name) => { if (cache[name]) return cache[name]; if (loaded) MT.late.push(name); const d = defs[name]; return (cache[name] = U.bake(S, d[1], d[0])); };
  MT.pattern = (ctx, name, normal) => { const m = MT.get(name), p = ctx.createPattern(normal ? m.normal : m.albedo, 'repeat'); if (normal) p.setTransform(new DOMMatrix([2, 0, 0, 2, 0, 0])); return p; };
  MT.names = Object.keys(defs);
  /* what each kind of level is built from. Making one takes 50 to 130 ms, so it happens while the level loads, never in the middle of a run (MT.late counts the ones that were forgotten here) */
  MT.used = { harbour: ['plaster', 'quay', 'tin', 'planks', 'darkplanks'], farms: ['drystone', 'earth', 'planks'], arcade: ['mosaic', 'limestone', 'brass', 'iron', 'darkplanks'], tower: ['darkplanks', 'granite', 'iron', 'brass'] };
  MT.late = []; let loaded = false; MT.warm = (theme) => { loaded = false; for (const n of MT.used[theme] ?? []) MT.get(n); loaded = true; };
});
