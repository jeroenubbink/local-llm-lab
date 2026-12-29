/* A level played with fingers: the demo bot decides, but its wishes reach the game only as touches on the glass (pointer events on the drawn controls).
   "Down" is never corrected on land: the first version of this test did, and so it missed that nobody could drop through the planks of level 2.
   TOUCH=1 GPU=1 LIMIT=400 Q="?level=1&skipgate=1&nostory=1" node tools/play.mjs platformer/index.html js:platformer/tests/touch-page.js "eval:F.run()" shot:end */
(async () => {
  if (!LS.Bot) await new Promise((r) => { const s = document.createElement('script'); s.src = 'js/bot.js'; s.onload = r; document.head.append(s); });
  const G = LS.Game, P = Platform, T = P.Touch, tick = P.Input.tick, F = (window.F = { fast: 3, wrong: 0, steps: 0, touches: 0, log: [] }); let bot = null, S0 = null; const on = {};
  const send = (type, id, x, y) => { F.touches++; const L = P.View.L; const [cx, cy] = L.turned ? [innerWidth - y, x] : [x, y]; (document.elementFromPoint(cx, cy) ?? document.body).dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: cx, clientY: cy, bubbles: true, cancelable: true })); };
  const down = (id, x, y) => { on[id] = [x, y]; send('pointerdown', id, x, y); }, to = (id, x, y) => { const [a, b] = on[id]; if (a === x && b === y) return; for (let i = 1; i <= 3; i++) send('pointermove', id, a + ((x - a) * i) / 3, b + ((y - b) * i) / 3); on[id] = [x, y]; }, up = (id) => { if (on[id]) send('pointerup', id, ...on[id]); delete on[id]; };
  const centre = (e) => { const r = e.getBoundingClientRect(), L = P.View.L, x = r.x + r.width / 2, y = r.y + r.height / 2; return L.turned ? [y, innerWidth - x] : [x, y]; };
  let want = null, home = null;
  function act(w) {
    const u = T.u, water = G.S.hero.inWater, a = centre(document.querySelector('.t-a')), x = centre(document.querySelector('.t-x')); home ??= centre(document.querySelector('.t-pad'));
    if (F.after) { if (w.a) w = { ...w, a: false, moveY: 0, pressed: {} }; else F.after = false; } // the rest of the same press: the tap on the "down" button was all of it
    const key = [w.moveX, w.moveY, water] + ''; if (water && key !== F.key) up(1); F.key = key; // under water a fresh thumb for every direction, seen from the middle of the pad as it is drawn at that moment
    if (water && (w.moveX || w.moveY)) { if (!on[1]) { const c = centre(document.querySelector('.t-pad')); down(1, c[0] + w.moveX * u * 0.4, c[1] + w.moveY * u * 0.4); } }
    else if (w.moveX || w.moveY) { if (!w.moveX && !water && on[1] && !F.flick) up(1); F.flick = !w.moveX && !water; const px = home[0] + w.moveX * u * 0.5, py = home[1] + w.moveY * u * 0.5; if (!on[1]) { down(1, px || home[0], water ? py : home[1]); if (!water && w.moveY) to(1, px, py); } else to(1, px, py); } else up(1);
    if (w.a && (!on[2] || w.pressed.a)) { up(2); down(2, ...a); } else if (!w.a) up(2); up(3); if (w.pressed.x) down(3, ...x);
  }
  P.Input.tick = function () {
    const S = G.S; if (S !== S0) { S0 = S; bot = S && LS.Bot.create(S); if (S) Object.defineProperty(S.assist, 'touch', { get: () => false, set() {} }); /* the routes are exact to a step and know nothing of the extra forgiveness for touch */ for (const i of [1, 2, 3]) up(i); } want = null;
    if (G.state === 'play' && S && !G.reading && !(G.grace > 0) && !(G.hold > 0)) {
      want = F.wait ?? bot.think(S);
      if (want && want.moveY > 0 && want.pressed.a && !S.hero.inWater) F.pend = true; // pressed a moment before landing: a thumb can only do it after
      if (F.pend && S.hero.onGround) { // down + jump on planks: only the drawn "down" button may do that. The world waits until it has appeared; if it never does, the run ends here
        const d = document.querySelector('.t-d'); if (!F.wait) F.wait0 = performance.now(); F.wait = want;
        if (getComputedStyle(d).visibility !== 'visible') { if (performance.now() - F.wait0 > 1500) F.missing = [Math.round(S.hero.x / 64), Math.round(S.hero.y / 64)]; G.grace = 1e-6; return tick.call(P.Input); }
        F.wait = null; F.pend = false; for (const i of [1, 2, 3]) up(i); down(4, ...centre(d)); up(4); F.drops = (F.drops ?? 0) + 1; F.after = true; want.tapped = true;
      } else if (want) act(F.pend ? { ...want, moveY: 0, a: false, pressed: {} } : want); }
    const got = tick.call(P.Input), n = (g) => (S.hero.inWater ? Math.round(g * 1.3) : g); F.idle = want ? 0 : (F.idle ?? 0) + 1; if (F.after && !F.pend) got.a = !!want?.a; /* the recorded route keeps jump held after a drop (the umbrella then opens by itself); held only, so this can never cause the drop */
      if (want?.tapped) { F.steps++; got.moveX = 0; } else if (want) { F.steps++; if (!F.after && !F.pend && (n(got.moveX) !== want.moveX || n(got.moveY) !== want.moveY || !!got.a !== !!want.a || !!got.pressed.a !== !!want.pressed.a || !!got.pressed.x !== !!want.pressed.x)) { F.wrong++; if (F.log.length < 12) F.log.push([F.steps, [want.moveX, want.moveY, +!!want.a, Object.keys(want.pressed).join('')], [got.moveX, got.moveY, +!!got.a, Object.keys(got.pressed).join('')], Math.round(S.hero.x)]); }
      // same wish, exact numbers: a finger cannot be as straight as a key, and here it goes down and moves within one step
      got.moveX = want.moveX; if (S.hero.inWater || n(got.moveY) === want.moveY) got.moveY = want.moveY; for (const d of S.hero.inWater ? ['left', 'right', 'up', 'down'] : ['left', 'right']) { got[d] = want[d]; delete got.pressed[d]; delete got.released[d]; } }
    return got;
  };
  F.run = async (ms = 240000) => { while (!G.S) await new Promise((r) => setTimeout(r, 50)); const t = performance.now(); let S = G.S; while (performance.now() - t < ms && G.state === 'play' && S.phase !== 'exit' && !F.missing && !(F.idle > 1200 && !G.reading)) { S = G.S ?? S; if (G.reading && performance.now() - (F.tap ?? 0) > 900) { F.tap = performance.now(); F.taps = (F.taps ?? 0) + 1; down(5, 400, 200); up(5); } if (!(S.timeScale > 1)) S.timeScale = F.fast; await new Promise((r) => setTimeout(r, 50)); }
    return { finished: S.phase === 'exit' || !G.S, state: G.state, letterTaps: F.taps, turned: P.View.L.turned, time: +S.time?.toFixed(1), deaths: S.deaths, x: Math.round(S.hero.x), steps: F.steps, wrong: F.wrong, touches: F.touches, drops: F.drops ?? 0, downButtonMissing: F.missing ?? false, log: F.log }; };
  return 'ready';
})();
