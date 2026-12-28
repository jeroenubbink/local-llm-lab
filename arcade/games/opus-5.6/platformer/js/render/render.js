/* World renderer: LS.Render (contract in DESIGN.md). Owns the frame: parallax back, world (walls, terrain, objects, actors), light, water, weather, grade. */
(function (root) {
  'use strict';
  const LS = root.LS, U = LS.RU, T = 64; const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  /* light and mood per theme */
  const ENV = (LS.RenderEnv = {
    harbour: { uAmb: [1.0, 0.94, 0.92], uSunC: [0.62, 0.46, 0.26], uSunD: norm([-0.6, -0.55, 0.58]), uFog: [1.0, 0.84, 0.66], uFogK: 0.1, uShaft: 0.13, uShaftC: [1.0, 0.8, 0.5], uWaterC: [0.36, 0.66, 0.66], uWaterA: [0.42, 0.8, 0.82], lo: [0.95, 0.92, 1.06], hi: [1.05, 1.0, 0.93], sat: 1.06, con: 1.04, vig: 0.26, bloom: 0.2, bloomTh: 0.86 },
    farms: { darkK: 0.5, uAmb: [0.98, 0.88, 0.86], uSunC: [0.78, 0.46, 0.2], uSunD: norm([0.72, -0.42, 0.55]), uFog: [1.0, 0.68, 0.46], uFogK: 0.14, uShaft: 0.15, uShaftC: [1.0, 0.66, 0.32], uWaterC: [0.5, 0.55, 0.6], uWaterA: [0.6, 0.75, 0.8], lo: [0.92, 0.86, 1.1], hi: [1.07, 1.0, 0.9], sat: 1.06, con: 1.05, vig: 0.3, bloom: 0.24, bloomTh: 0.84 },
    arcade: { uAmb: [0.78, 0.9, 0.92], uSunC: [0.34, 0.5, 0.46], uSunD: norm([0.12, -0.85, 0.5]), uFog: [0.2, 0.52, 0.56], uFogK: 0.16, uShaft: 0.2, uShaftC: [0.55, 0.95, 0.82], uWaterC: [0.3, 0.68, 0.66], uWaterA: [0.5, 0.88, 0.92], lo: [0.86, 0.98, 1.08], hi: [1.03, 1.03, 0.96], sat: 1.08, con: 1.05, vig: 0.36, bloom: 0.2, bloomTh: 0.86 },
    tower: { uAmb: [0.74, 0.74, 0.96], uSunC: [0.24, 0.3, 0.5], uSunD: norm([-0.45, -0.7, 0.55]), uFog: [0.26, 0.3, 0.52], uFogK: 0.24, uShaft: 0, uShaftC: [0, 0, 0], uRain: 0.85, uWaterC: [0.25, 0.4, 0.6], uWaterA: [0.4, 0.6, 0.8], lo: [0.9, 0.92, 1.12], hi: [1.04, 1.0, 0.95], sat: 1.05, con: 1.06, vig: 0.36, bloom: 0.24, bloomTh: 0.84 },
  });
  const R = (LS.Render = { mode: null }); let G = null, O = null, oc = null, ter = null, obj = null, info = null, scene = null, chunks = new Map(), curS = null, flash = 0, nextBolt = 6, dusk = 0, viewNow = { x: 0, y: 0, w: 1920, h: 1080, zoom: 1 };
  R.init = (canvas) => { if (G) return R.mode; try { G = LS.GL.create(canvas); } catch (e) { console.warn('WebGL2 renderer failed, using 2D: ' + e.message); const c2 = canvas.cloneNode(); canvas.replaceWith(c2); canvas = c2; G = null; } G = G ?? LS.GL.create2d(canvas); R.mode = G.gl ? 'webgl2' : '2d'; R.canvas = canvas; O = U.canvas(4, 4); oc = O.getContext('2d'); LS.Actors?.init?.();
    if (G.gl) G.onrestore = () => { chunks.clear(); if (curS) { tileInfo(curS); warm(curS, true); } }; return R.mode; };
  R.resize = (w, h) => { if (!G) return; G.resize(w, h); O.width = w; O.height = h; };

  /* Firefox draws a canvas on the graphics card only while most of its shapes are ones it has seen before. After some frames in which more than about two thirds are new
     (people, ropes and wind change shape all the time) it moves the whole canvas to the processor for good: drawing gets 4x slower and handing the picture over 40x.
     A few hundred nearly invisible 1 px pictures per frame (about 0.2 ms) keep that share low. Measure with tools/firefox.mjs before changing this. */
  let grain = null; const FF = /Firefox\//.test(root.navigator?.userAgent ?? '');
  function steady(c, n) { if (!FF) return; if (!grain) { grain = U.canvas(4, 4); const g = grain.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.004)'; g.fillRect(0, 0, 4, 4); } c.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < n; i++) c.drawImage(grain, i % 40, (i / 40) | 0, 1, 1); }

  function dropChunks() { if (G.gl) for (const c of chunks.values()) { G.del(c.a); G.del(c.n); } chunks.clear(); }
  /* water depth, indoor mask for the shader */
  function tileInfo(S) { const L = S.level, w = L.w, h = L.h, b = new Uint8Array(w * h * 4), m = new Uint8Array(w * h * 4); const wat = (x, y) => S.tiles(x, y) === '~' || L.regions.some((r) => r.type === 'water' && x * T >= r.x && x * T < r.x + r.w && y * T >= r.y && y * T < r.y + r.h);
    let any = false; for (let x = 0; x < w; x++) { let d = -1, top = 0; for (let y = 0; y < h; y++) { const i = (y * w + x) * 4, W = wat(x, y); if (W) { any = true; if (d < 0) { const c = y > 0 ? S.tiles(x, y - 1) : ' '; top = c === '#' || c === '%' ? 40 : 0; d = 0; // under a roof: no surface there, borrow the depth of the neighbour
            if (top) { const l = x > 0 ? b[((y * w + x - 1) * 4) + 1] : 0; top = Math.max(1, l || 3); } } b[i] = 255; b[i + 1] = Math.min(255, d + top); d++; } else d = -1; b[i + 3] = 255; } }
    for (const r of L.regions) if (r.type === 'indoor') for (let y = Math.max(0, r.y / T | 0); y < Math.min(h, (r.y + r.h) / T); y++) for (let x = Math.max(0, r.x / T | 0); x < Math.min(w, (r.x + r.w) / T); x++) m[(y * w + x) * 4] = 255;
    if (info?.tiles) { G.del?.(info.tiles); G.del?.(info.indoor); } info = { w, h, water: any, bytes: b }; if (G.gl) { info.tiles = G.data(w, h, b, false); info.indoor = G.data(w, h, m, true); } }
  R.loadLevel = (S) => { if (!G) return; const theme = LS.Terrain.themes[S.level.theme] ? S.level.theme : 'harbour'; dropChunks(); curS = S; tileInfo(S); LS.Materials.warm(theme); ter = LS.Terrain.create(S); obj = LS.Objects?.create(S, ter) ?? null; getScene(theme); flash = 0; nextBolt = 5; viewNow = viewOf(S, 1, 1); warm(S, true); };
  function viewOf(S, alpha, sk) { const c = S.cam, zoom = U.lerp(c.pzoom ?? c.zoom ?? 1, c.zoom ?? 1, alpha), x = U.lerp(c.px, c.x, alpha) + (c.shx ?? 0) * sk, y = U.lerp(c.py, c.y, alpha) + (c.shy ?? 0) * sk; return { x: x - 960 / zoom, y: y - 540 / zoom, w: 1920 / zoom, h: 1080 / zoom, zoom }; }
  function getScene(name) { if (!LS.Scenes) return (scene = null); if (scene?.name !== name) { scene?.sources?.forEach((s) => G.free(s)); scene = LS.Scenes.create(name, G); scene.name = name; } return scene; }

  /* chunks: everything within one chunk of the view must exist; within two is painted ahead, one per frame */
  const CH = 512, PAD = 2;
  let spent = 0, painted = 0; // what one chunk costs on this browser (empty ones do not count)
  function keep(p) { if (!p) return { none: true }; if (G.gl) return { a: G.upload(p.a, { mip: false }), n: G.upload(p.n, { mip: false }) }; const c = U.canvas(p.a.width, p.a.height); c.getContext('2d').drawImage(p.a, 0, 0); return { c }; }
  function make(layer, cx, cy) { const t0 = performance.now(), p = keep(layer === 't' ? ter.paint(cx, cy) : ter.paintWall(cx, cy)); if (!p.none) { spent += performance.now() - t0; painted++; } return p; }
  let tick = 0;
  /* Fast browsers paint the next chunk right here. Where that takes longer than a few ms (Firefox: about 15) a background thread paints and this only hands the
     result to the graphics card, one chunk per frame. What is already in view and still missing is always painted at once. */
  function warm(S, load) { if (!ter) return; const v = viewNow, max = [ter.W * T, ter.H * T], P = LS.Painter; tick++; const want = [], layers = ter.hasWall ? ['t', 'w'] : ['t'];
    if (!load && P.on) { const r = P.take(); if (r && !chunks.has(r.k)) { const m = keep(r.none ? null : r); m.used = tick; chunks.set(r.k, m); } r?.a?.close(); r?.n?.close(); }
    const M = 1024, x0 = Math.floor((v.x - M) / CH), x1 = Math.floor((v.x + v.w + M) / CH), y0 = Math.floor((v.y - M * 0.75) / CH), y1 = Math.floor((v.y + v.h + M * 0.75) / CH);
    for (let cy = Math.max(-1, y0); cy <= Math.min(Math.ceil(max[1] / CH), y1); cy++) for (let cx = Math.max(-1, x0); cx <= Math.min(Math.ceil(max[0] / CH), x1); cx++) for (const l of layers) { const k = l + cx + ',' + cy, c = chunks.get(k); if (c) { c.used = tick; continue; }
      const d = Math.max((cx * CH - (v.x + v.w)), v.x - (cx + 1) * CH, (cy * CH - (v.y + v.h)), v.y - (cy + 1) * CH); if (d < 0) { const m = make(l, cx, cy); m.used = tick; chunks.set(k, m); } else want.push([d, l, cx, cy, k]); }
    if (load || (!P.on && painted > 5)) { const was = P.on; if (painted > 5) { P.choose(spent / painted); painted = spent = 0; } if (P.on && (load || !was)) P.level(S); }
    if (want.length) { want.sort((a, b) => a[0] - b[0]); if (P.on) P.ask(want); else for (const w of load ? want : want.slice(0, 1)) { const m = make(w[1], w[2], w[3]); m.used = tick; chunks.set(w[4], m); } }
    if (tick % 30 === 0) for (const [k, c] of chunks) if (tick - c.used > 600) { if (G.gl && !c.none) { G.del(c.a); G.del(c.n); } chunks.delete(k); } }
  function drawChunks(l, v) { const s = v.zoom; for (let cy = Math.floor(v.y / CH); cy <= Math.floor((v.y + v.h) / CH); cy++) for (let cx = Math.floor(v.x / CH); cx <= Math.floor((v.x + v.w) / CH); cx++) { const c = chunks.get(l + cx + ',' + cy); if (!c || c.none) continue; const x = (cx * CH - v.x) * s, y = (cy * CH - v.y) * s; if (G.gl) G.chunk(c.a, c.n, x, y, CH * s, CH * s, PAD / (CH + 2 * PAD)); else G.img(c.c, x, y, CH * s, CH * s, { sx: PAD, sy: PAD, sw: CH, sh: CH }); } }

  R.event = (e, S) => { obj?.event?.(e, S); if (e.t === 'lightning') flash = Math.max(flash, 0.55); if (e.t === 'bossPhase' || e.t === 'bossStart') flash = Math.max(flash, 0.5); if (e.t === 'bossLamp') flash = Math.max(flash, 0.35); };
  R.flash = (v) => { flash = Math.max(flash, v); };
  R.view = () => viewNow;

  const lerp = U.lerp;
  R.draw = (S, alpha, dt, now, o = {}) => {
    if (!G || G.lost || !G.W) return; const name = o.scene ?? (S ? 'play' : 'title');
    if (!S || name !== 'play') return stage(name, dt, now, o, S);
    if (curS !== S) R.loadLevel(S);
    const v = (viewNow = viewOf(S, alpha, o.reduced ? 0.25 : 1));
    warm(S, false); const E = ENV[ter.theme], env = S.env ?? {}, time = now;
    // own weather lightning in the tower (gentle), and flashes from the game
    flash = Math.max(0, flash - dt * 1.7); if (ter.theme === 'tower' && now > nextBolt) { nextBolt = now + 6 + Math.random() * 9; flash = Math.max(flash, 0.2 + Math.random() * 0.2); scene?.bolt?.(now); } const fl = flash * (0.75 + 0.25 * Math.sin(now * 47)) * (o.reduced ? 0.15 : 1);
    const e = { ...E, x: v.x, y: v.y, w: v.w, h: v.h, time, uFlash: fl, uDark: (env.dark ?? 0) * (E.darkK ?? 1), uWaterK: info.water ? 1 : 0, uFogK: E.uFogK * (1 - 0.4 * (env.dark ?? 0)), fade: S.fade ?? 0, lights: [] }; if (S.boss && S.boss.phase >= 4) e.uRain = (E.uRain ?? 0) * 0.35;
    if (G.gl) G.pass('back'); else { G.ctx.setTransform(1, 0, 0, 1, 0, 0); G.ctx.fillStyle = '#223'; G.ctx.fillRect(0, 0, G.W, G.H); }
    scene?.draw(G, { v, now, dt, S, L: S.level, flash: fl, env, reduced: o.reduced });
    if (G.gl) G.pass('world'); drawChunks('w', v); obj?.behind?.(G, v, S, alpha, now); drawChunks('t', v);
    // overlay: my objects, then the actors, all in world units with one sub-pixel transform
    const s = (G.W / 1920) * v.zoom; oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, O.width, O.height); steady(oc, 300); oc.setTransform(s, 0, 0, s, -v.x * s, -v.y * s);
    // Bront stands behind the bell and the awnings, and rises from behind the gallery floor: clipped at the floor line
    if (LS.Actors?.drawBehind) { oc.save(); if (S.boss) { oc.beginPath(); oc.rect(v.x - 50, v.y - 50, v.w + 100, S.boss.floor - v.y + 50); oc.clip(); obj?.back?.(oc, S, alpha, now, v, dt); } LS.Actors.drawBehind(oc, S, alpha, now, v); oc.restore(); oc.setTransform(s, 0, 0, s, -v.x * s, -v.y * s); oc.globalAlpha = 1; oc.globalCompositeOperation = 'source-over'; }
    obj?.draw?.(oc, S, alpha, now, v, dt, o); if (LS.Actors?.draw) LS.Actors.draw(oc, S, alpha, now, v); else standins(oc, S, alpha, v); oc.setTransform(s, 0, 0, s, -v.x * s, -v.y * s); oc.globalAlpha = 1; oc.globalCompositeOperation = 'source-over'; obj?.front?.(oc, S, alpha, now, v, dt, o);
    if (G.gl) { G.overlay(O); const l = [...(LS.Actors?.lights?.(S, alpha, now) ?? []), ...(obj?.lights?.(S, alpha, now, v) ?? [])].filter((q) => q && q.x + q.r > v.x && q.x - q.r < v.x + v.w && q.y + q.r > v.y && q.y - q.r < v.y + v.h && q.i > 0.01); if (l.length > 24) { const cx = v.x + v.w / 2, cy = v.y + v.h / 2; l.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - a.r - Math.hypot(b.x - cx, b.y - cy) + b.r); } e.lights = l; G.composite(e, info); scene?.front?.(G, { v, now, dt, S, L: S.level, flash: fl, env, reduced: o.reduced }); G.finish(e); }
    else flat(S, e, v, now, () => scene?.front?.(G, { v, now, dt, S, L: S.level, flash: fl, env, reduced: o.reduced }));
  };
  /* the 2D fallback: same pictures, simple water, tint and vignette */
  let vig = null;
  function flat(S, e, v, now, front) { const g = G.ctx, W = G.W, H = G.H, s = (W / 1920) * v.zoom; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(O, 0, 0);
    if (info.water) { g.setTransform(s, 0, 0, s, -v.x * s, -v.y * s); const w = info.w, x0 = Math.max(0, Math.floor(v.x / T)), x1 = Math.min(w - 1, Math.floor((v.x + v.w) / T)), y0 = Math.max(0, Math.floor(v.y / T)), y1 = Math.min(info.h - 1, Math.floor((v.y + v.h) / T)); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const i = (y * w + x) * 4; if (!info.bytes[i]) continue; const d = info.bytes[i + 1]; let n = 1; while (y + n <= y1 && info.bytes[((y + n) * w + x) * 4]) n++; const top = d === 0 ? 8 : 0; g.fillStyle = 'rgba(30,120,130,.34)'; g.fillRect(x * T, y * T + top, T + 0.5, n * T - top); if (d === 0) { g.strokeStyle = 'rgba(235,255,250,.85)'; g.lineWidth = 3; g.beginPath(); for (let q = 0; q <= 4; q++) { const X = x * T + q * 16, Y = y * T + 8 + Math.sin(X * 0.021 + now * 1.9) * 3.2 + Math.sin(X * 0.047 - now * 2.6) * 1.7; q ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); } y += n; } g.setTransform(1, 0, 0, 1, 0, 0); }
    if (e.uRain) { g.setTransform(W / 1920, 0, 0, W / 1920, 0, 0); g.strokeStyle = `rgba(190,205,255,${0.2 * e.uRain})`; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 90; i++) { const X = (U.hash(i, 1) * 2100 + now * -260 * (0.7 + U.hash(i, 3)) - v.x * 0.6) % 2100, Y = (U.hash(i, 2) * 1200 + now * 1500 * (0.8 + U.hash(i, 4) * 0.5)) % 1200, xx = X < 0 ? X + 2100 : X; g.moveTo(xx, Y - 60); g.lineTo(xx - 12, Y); } g.stroke(); g.setTransform(1, 0, 0, 1, 0, 0); }
    front(); g.setTransform(1, 0, 0, 1, 0, 0); if (e.uDark > 0.01) { g.fillStyle = `rgba(10,8,34,${0.45 * e.uDark})`; g.fillRect(0, 0, W, H); } if (e.uFlash > 0.01) { g.fillStyle = `rgba(200,215,255,${0.3 * e.uFlash})`; g.fillRect(0, 0, W, H); }
    if (!vig) { vig = U.canvas(480, 270); const x = vig.getContext('2d'); x.scale(480 / 270, 1); x.fillStyle = U.rad(x, 135, 135, 190, [[0, '#0a0620', 0], [0.55, '#0a0620', 0], [1, '#0a0620', 0.5]]); x.fillRect(0, 0, 270, 270); } g.drawImage(vig, 0, 0, W, H); if (e.fade > 0) { g.fillStyle = `rgba(0,0,0,${e.fade})`; g.fillRect(0, 0, W, H); } }
  /* title, map and story: one painted scene through the same light passes */
  const blank = { w: 1, h: 1 };
  function stage(name, dt, now, o, S) { if (o.card && LS.Actors?.card) name = 'story'; const sc = getScene(name === 'play' ? 'title' : name) ?? null, E = sc?.env ?? ENV.harbour; flash = Math.max(0, flash - dt * 1.6); const v = { x: 0, y: 0, w: 1920, h: 1080, zoom: 1 }, ctx = { v, now, dt, S: null, flash, env: {}, reduced: o.reduced, o };
    const s = G.W / 1920, card = name === 'story' && o.card && LS.Actors?.card; oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, O.width, O.height); steady(oc, 300); oc.setTransform(s, 0, 0, s, 0, 0);
    if (G.gl) G.pass('back'); else { G.ctx.setTransform(1, 0, 0, 1, 0, 0); G.ctx.fillStyle = '#223'; G.ctx.fillRect(0, 0, G.W, G.H); }
    sc?.draw(G, ctx); if (card) { oc.save(); LS.Actors.card(oc, o.card, o.cardT ?? now, 1920, 1080); oc.restore(); } else sc?.overlay?.(oc, ctx);
    if (G.gl) { G.pass('world'); G.overlay(O); if (!blank.tiles) { blank.tiles = G.data(1, 1, new Uint8Array(4), false); blank.indoor = G.data(1, 1, new Uint8Array(4), true); } const e = { ...E, ...(card ? { uFogK: 0, uShaft: 0, uRain: 0 } : {}), uAmb: [1, 1, 1], uSunC: [0, 0, 0], x: 0, y: 0, w: 1920, h: 1080, time: now, uFlash: o.reduced ? flash * 0.2 : flash, uDark: 0, uWaterK: 0, lights: [], fade: 0 }; G.composite(e, blank); sc?.front?.(G, ctx); G.finish(e); }
    else { G.ctx.setTransform(1, 0, 0, 1, 0, 0); G.ctx.drawImage(O, 0, 0); sc?.front?.(G, ctx); } }
  function standins(c, S, al, v) { const h = S.hero, X = lerp(h.px, h.x, al), Y = lerp(h.py, h.y, al); c.fillStyle = '#f3c53a'; U.rr(c, X - 30, Y - 90, 60, 90, 24); c.fill(); c.strokeStyle = '#2b1b36'; c.lineWidth = 4; c.stroke(); c.strokeStyle = '#c8323c'; c.lineWidth = 8; c.beginPath(); c.moveTo(X + 34 * h.face, Y - 30); c.lineTo(X + 34 * h.face, Y - 110); c.stroke();
    for (const e of S.ents) { if (e.dead || e.x < v.x - 100 || e.x > v.x + v.w + 100) continue; const f = /button|tea|letter/.test(e.type); if (f) { c.fillStyle = e.type === 'button' ? '#ffcf5a' : e.type === 'tea' ? '#ff8f7a' : '#fff6e0'; c.beginPath(); c.arc(e.x, e.y, e.r, 0, 7); c.fill(); } else if (/nipper|sootling|burr|gustling|jelly|puffer|npc|postbox/.test(e.type)) { c.fillStyle = e.type === 'postbox' ? '#c8323c' : '#7a4a90'; U.rr(c, e.x - e.w / 2, e.y - (e.r ? e.r : e.h), e.w, e.h, 12); c.fill(); } } }
})(typeof window !== 'undefined' ? window : globalThis);
