/* LS.Painter: paints terrain chunks in a background thread, for browsers where one chunk takes longer than a frame can spare. The thread runs the very same files as the
   page (r0, r1, r3, from LS.parts), passed along as text, so it also works from file://. Without threads or OffscreenCanvas everything simply stays on the page.
   choose(ms per chunk) -> on or off; level(S) starts a level; ask([[distance, layer, cx, cy, key]]) nearest first; take() -> one finished { k, a, n } or { k, none } */
(function (root) {
  'use strict';
  const LS = root.LS, U = LS.RU, FLIGHT = 4; let worker = null, id = 0, busy = new Set(), done = [], failed = false;
  const forced = /[?&]painter=(page|thread)/.exec(root.location?.search ?? '')?.[1];
  const P = (LS.Painter = { on: false, painted: 0 });
  function inside(parts) { // runs in the thread
    self.LS = {}; parts.forEach((p) => p(self)); const LS = self.LS; let ter = null, id = 0;
    self.onmessage = ({ data: d }) => { if (d.level) { id = d.id; LS.Terrain.signs = d.signs.map((s) => { const c = new OffscreenCanvas(s.width, s.height); c.getContext('2d').putImageData(s, 0, 0); return c; }); const t = d.tiles; ter = LS.Terrain.create({ level: d.level, tiles: (x, y) => t[y]?.[x] }); return; }
      if (d.id !== id || !ter) return; const p = d.l === 't' ? ter.paint(d.cx, d.cy) : ter.paintWall(d.cx, d.cy); if (!p) { self.postMessage({ id, k: d.k, none: true }); return; }
      const a = p.a.transferToImageBitmap(), n = p.n.transferToImageBitmap(); self.postMessage({ id, k: d.k, a, n }, [a, n]); };
  }
  const stop = (why) => { console.warn('terrain stays on the page: ' + why); failed = true; P.on = false; worker?.terminate(); worker = null; busy.clear(); done = []; };
  function start() { if (worker || failed) return !!worker; try { if (typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.transferToImageBitmap || !new OffscreenCanvas(1, 1).getContext('2d')) throw new Error('no OffscreenCanvas');
      const url = URL.createObjectURL(new Blob(['(' + inside + ')([' + LS.parts.join(',\n') + '])'], { type: 'text/javascript' })); worker = new Worker(url); worker.onerror = (e) => { e.preventDefault?.(); stop(e.message ?? 'thread error'); };
      worker.onmessage = ({ data: d }) => { if (d.id !== id) { d.a?.close(); d.n?.close(); return; } busy.delete(d.k); done.push(d); P.painted++; }; } catch (e) { stop(e.message); } return !!worker; }
  P.choose = (ms) => { P.ms = ms; P.on = !failed && (forced ? forced === 'thread' : P.on || ms > 4) && start(); };
  P.level = (S) => { if (!P.on) return; id++; busy.clear(); for (const d of done) { d.a?.close(); d.n?.close(); } done = []; const L = S.level, tiles = [];
    for (let y = 0; y < L.h; y++) { const r = []; for (let x = 0; x < L.w; x++) r.push(S.tiles(x, y)); tiles.push(r); }
    const signs = LS.Terrain.SIGNS.map((_, i) => { const c = U.canvas(232, 48), g = c.getContext('2d', { willReadFrequently: true }); g.scale(2, 2); g.translate(58, 13); g.fillStyle = U.css('#ffe9b8', 0.9); LS.Terrain.sign(g, i); return g.getImageData(0, 0, 232, 48); });
    const { w, h, theme, regions, ents } = L; worker.postMessage({ id, tiles, signs, level: JSON.parse(JSON.stringify({ w, h, theme, regions, ents: ents ?? [] })) }); };
  P.ask = (want) => { for (const [, l, cx, cy, k] of want) { if (busy.size + done.length >= FLIGHT) return; if (busy.has(k) || done.some((d) => d.k === k)) continue; busy.add(k); worker.postMessage({ id, l, cx, cy, k }); } };
  P.take = () => done.shift();
})(typeof window !== 'undefined' ? window : globalThis);
