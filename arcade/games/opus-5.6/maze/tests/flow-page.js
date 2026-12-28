/* Runs inside the page (tools/play.mjs js:maze/tests/flow-page.js with Q="?skipgate=1&seed=2"): title, play, pause, clear, next garden, game over, retry, last garden, ending, Second Night, scores. */
(async () => {
  const G = MW.Game, D = G.store.data, frame = () => new Promise((r) => requestAnimationFrame(r)), sleep = (t) => new Promise((r) => setTimeout(r, t)), out = {};
  const until = async (f, ms = 40000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) return false; await frame(); } return true; };
  const key = async (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); await frame(); await frame(); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); await sleep(300); };
  const eatAll = () => { const S = G.S, p = S.player, i = Math.round(p.y) * S.maze.w + Math.round(p.x); S.dew.fill(0); const n = S.m.next[i * 4 + p.dir] >= 0 ? S.m.next[i * 4 + p.dir] : S.m.next[i * 4 + ((p.dir + 2) & 3)]; S.dew[n] = 1; S.dew[i] = 1; S.dewLeft = 2; };
  const live = () => until(() => G.state === 'play' && G.S.phase === 'play');
  await until(() => G.state === 'title'); await key('Enter'); out.live = await live(); await key('Escape'); out.pause = [G.state, MW.UI.current]; await key('Escape'); out.resumed = G.state;
  eatAll(); out.clear = await until(() => G.state === 'clear'); await sleep(1500); out.unlocked = D.unlocked; out.tally = document.querySelector('#s-clear .tally').innerText.replace(/\s+/g, ' ');
  await key('Enter'); out.next = await live(); out.garden = G.garden; out.scoreKept = G.S.score; G.S.lives = 1;
  { const S = G.S; const t = performance.now(); while (G.state === 'play' && performance.now() - t < 45000) { const g = S.gloams.find((x) => x.mode === 'hunt' || x.mode === 'wander'); if (g && S.phase === 'play') { S.player.x = S.player.px = g.x; S.player.y = S.player.py = g.y; S.player.flitT = 0; S.player.bloomT = 0; } await frame(); } }
  out.over = G.state; await sleep(1400); out.overText = document.querySelector('#s-over .tally').innerText.replace(/\s+/g, ' '); out.scores = D.scores.length; await key('Enter'); out.retry = await live(); out.retryGarden = G.garden;
  G.garden = 5; G.S.maze && eatAll(); out.lastClear = await until(() => G.state === 'clear'); await sleep(400); await key('Enter'); out.ending = await until(() => G.state === 'ending'); out.finished = D.finished; await sleep(400); await key('Enter'); await sleep(900); await key('Enter'); await sleep(900); if (G.state === 'ending') await key('Enter'); out.second = await live(); out.loop = G.loop; return out;
})()
