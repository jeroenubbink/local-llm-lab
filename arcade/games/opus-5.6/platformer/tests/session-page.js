/* A whole session inside the real page, first title to last map, everything through key presses; the demo bot plays the levels.
   SIZE=640x360 LIMIT=1500 SHOTS=dir Q="?skipgate=1&bot=1&seed=1" node tools/play.mjs platformer/index.html js:platformer/tests/session-page.js "eval:T.to('map')" shot:map "eval:T.card()" shot:card ...
   T.to(state[, level]) goes on until that state; T.card() until the next story card; T.fast = speed of the levels. */
(() => {
  const G = LS.Game, sleep = (t) => new Promise((r) => setTimeout(r, t)), key = async (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); await sleep(90); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); await sleep(160); };
  const text = () => (document.querySelector('#ui')?.innerText ?? '').replace(/\s+/g, ' ').trim(), T = (window.T = { fast: 4, log: [], worst: 0 }); let last = '', card = '';
  const note = () => { const s = G.state + (G.S ? ' L' + (G.level + 1) : ''); if (s !== last) { last = s; T.log.push(s); } };
  T.until = async (stop, ms = 600000) => { const t0 = performance.now(); let press = 0; for (;;) { note(); if (stop()) { await sleep(900); return JSON.stringify({ at: last, log: T.log.splice(0), stamps: G.total(), deaths: G.S?.deaths, time: G.S && +G.S.time.toFixed(1), said: text().slice(0, 260) }); }
    if (performance.now() - t0 > ms) return JSON.stringify({ TIMEOUT: last, log: T.log, state: window.state });
    if (G.state === 'play' && !G.reading) { if (G.S && !(G.S.timeScale > 1)) G.S.timeScale = T.fast; await sleep(60); } else if (performance.now() - press > 700) { await key('Enter'); press = performance.now(); } else await sleep(60); } };
  T.to = (state, level) => { const from = last; let left = G.state !== state; return T.until(() => { if (G.state !== state) left = true; return left && G.state === state && (!level || G.level + 1 === level); }); };
  T.card = () => { const was = card; return T.until(() => { const c = G.state === 'story' ? text() : ''; if (c && c !== was) { card = c; return true; } return false; }); };
  T.reading = () => T.until(() => !!G.reading && G.reading.t > 1);
  return 'ready';
})();
