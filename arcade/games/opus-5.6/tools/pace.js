/* Runs inside a page: frame times, the clock the page gets, script time per frame, and (platformer) how evenly the picture moves.
   jerk = spread of the camera's step per frame against its neighbours, in pixels at 1920 wide: 0 is perfectly smooth at constant speed. */
function pace(ms) {
  return new Promise((res) => {
    const now = performance.now.bind(performance), t = [], raf = [], work = [], cam = [], slow = [], own = window.requestAnimationFrame.bind(window); const Rd = window.LS?.Render, real = Rd?.draw; let inDraw = 0;
    const cbs = window.__pace ?? (window.__pace = { on: true }); void cbs;
    if (Rd) Rd.draw = function (...a) { const s = now(); const r = real.apply(this, a); inDraw += now() - s; const v = Rd.view?.(); if (v) cam.push(v.x); return r; };
    let last = now(), lastR = null; const end = last + ms;
    const f = (stamp) => { const n = now(); t.push(n - last); if (lastR !== null) raf.push(stamp - lastR); last = n; lastR = stamp; if (Rd) { work.push(inDraw); if (inDraw > 12) slow.push(+inDraw.toFixed(0)); inDraw = 0; } if (n < end) return own(f);
      if (Rd) Rd.draw = real; const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
      const d = cam.slice(1).map((x, i) => x - cam[i]), j = d.slice(1, -1).map((x, i) => Math.abs(x - (d[i] + d[i + 2]) / 2)).filter((_, i) => Math.abs(d[i + 1]) > 0.5);
      const gl = document.createElement("canvas").getContext("webgl2"), dbg = gl?.getExtension("WEBGL_debug_renderer_info");
      res({ fps: +(1000 * t.length / t.reduce((a, b) => a + b, 0)).toFixed(1), frame: { median: q(t, 0.5), p95: q(t, 0.95), p99: q(t, 0.99), max: q(t, 1) }, over20ms: t.filter((x) => x > 20).length, over34ms: t.filter((x) => x > 34).length, of: t.length,
        clock: { distinctSteps: [...new Set(raf.map((x) => x.toFixed(2)))].length, some: raf.slice(20, 32).map((x) => +x.toFixed(2)) }, draw: work.length ? { median: q(work, 0.5), p95: q(work, 0.95), max: q(work, 1), slow: slow.slice(0, 14) } : null, camera: j.length > 20 ? { moving: j.length, jerkMean: +(j.reduce((a, b) => a + b, 0) / j.length).toFixed(2), jerkP95: q(j, 0.95), jerkMax: q(j, 1) } : null,
        gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl ? "webgl2" : "no webgl", mode: Rd?.mode ?? window.MW?.Render?.mode }); };
    own(f);
  });
}
