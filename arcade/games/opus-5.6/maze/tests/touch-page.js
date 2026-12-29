/* Swiping, tested in the page itself.
   TOUCH=1 GPU=1 LIMIT=400 Q="?garden=1&skipgate=1" node tools/play.mjs maze/index.html js:maze/tests/touch-page.js wait:4000 "eval:W.swipes()" "eval:W.play()"
   W.swipes(): hundreds of sloppy swipes and taps (crooked, short, slow, in a bow, one finger that never lifts) against what was meant.
   W.play():   the careful bot plays a garden; its wishes reach the game only as swipes and taps. */
(() => {
  const G = MW.Game, P = Platform, T = P.Touch, W = (window.W = {}), DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  let clock = null; const send = (type, id, x, y) => { const e = new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }); if (clock !== null) Object.defineProperty(e, 'timeStamp', { value: clock }); document.body.dispatchEvent(e); };
  W.swipes = () => { // no waiting: the events carry their own times
    const kinds = { quick: [60, 45, 0], normal: [130, 70, 0], slow: [330, 60, 0], short: [90, 26, 0], bow: [150, 80, 0.35] }, out = {}, was = T.onswipe; let got = []; T.onswipe = (d) => got.push(d); const cx = innerWidth * 0.3, cy = innerHeight * 0.5; clock = performance.now();
    for (const k in kinds) { const [ms, len, bow] = kinds[k]; let ok = 0, none = 0, extra = 0; const n = 200;
      for (let i = 0; i < n; i++) { const d = Math.floor(rnd() * 4), a = Math.atan2(DIR[d][1], DIR[d][0]) + gauss() * 0.6, L = len * (0.85 + rnd() * 0.5), N = Math.max(3, Math.round(ms / 16)), side = rnd() < 0.5 ? -1 : 1; got = []; clock += 400; send('pointerdown', 9, cx, cy);
        for (let j = 1; j <= N; j++) { clock += 16; const t = j / N, b = side * bow * L * t * t; send('pointermove', 9, cx + Math.cos(a) * L * t - Math.sin(a) * b + gauss(), cy + Math.sin(a) * L * t + Math.cos(a) * b + gauss()); } send('pointerup', 9, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
        if (!got.length) none++; else if (got[0] === d) { ok++; if (got.length > 1) extra++; } } out[k] = { right: (ok / n * 100).toFixed(1) + ' %', nothing: none, second: extra }; }
    { let ok = 0, n = 0; let x = cx, y = cy, last = -1; send('pointerdown', 9, x, y); for (let i = 0; i < 200; i++) { let d; do d = Math.floor(rnd() * 4); while (d === last); last = d; got = []; const a = Math.atan2(DIR[d][1], DIR[d][0]) + gauss() * 0.4; for (let j = 0; j < 7; j++) { clock += 16; x += Math.cos(a) * 8; y += Math.sin(a) * 8; send('pointermove', 9, x, y); } n++; if (got[got.length - 1] === d) ok++; clock += 120; } send('pointerup', 9, x, y); out.neverLifting = { right: (ok / n * 100).toFixed(1) + ' %' }; }
    clock = null; T.onswipe = was; { let flits = 0; const poke = P.Input.poke; P.Input.poke = (a) => { if (a === 'a') flits++; poke(a); }; for (let i = 0; i < 100; i++) { send('pointerdown', 9, cx, cy); send('pointermove', 9, cx + gauss() * 6, cy + gauss() * 6); send('pointerup', 9, cx, cy); } P.Input.poke = poke; P.Input.flush(); out.taps = flits + ' of 100 flit'; } return out;
  };
  W.play = async (ms = 200000, fast = 1) => {
    const tick = P.Input.tick, bot = MW.Bot.create('careful', 3), S = G.S, r = { swipes: 0, taps: 0, steps: 0, same: 0 }; let last = -1, x = 0, y = 0; const mid = () => { x = innerWidth * 0.3; y = innerHeight * 0.5; };
    P.Input.tick = function () { const S = G.S; if (G.state === 'play' && S && S.phase !== 'clear' && S.phase !== 'over') { const b = bot.think(S) ?? {}, d = b.dir ?? -1;
      if (d >= 0 && (d !== last || (b.held && G.wish !== d))) { last = d; r.swipes++; mid(); const a = Math.atan2(DIR[d][1], DIR[d][0]) + gauss() * 0.4; send('pointerdown', 9, x, y); for (let j = 1; j <= 4; j++) send('pointermove', 9, x + Math.cos(a) * 11 * j, y + Math.sin(a) * 11 * j); send('pointerup', 9, x + Math.cos(a) * 44, y + Math.sin(a) * 44); }
      if (b.flit) { r.taps++; send('pointerdown', 8, 200, 150); send('pointerup', 8, 200, 150); } r.steps++; if (d < 0 || G.wish === d) r.same++; } return tick.call(P.Input); };
    const t = performance.now(); while (performance.now() - t < ms && G.S === S && G.state === 'play' && S.phase !== 'clear' && S.phase !== 'over') await new Promise((f) => setTimeout(f, 60)); P.Input.tick = tick; return { phase: S.phase, state: G.state, left: S.dewLeft, deaths: S.deaths, score: S.score, time: +S.time.toFixed(1), ...r };
  };
  return 'ready';
})();
