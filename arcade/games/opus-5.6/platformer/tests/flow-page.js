/* Runs inside the page (tools/play.mjs js:platformer/tests/flow-page.js with Q="?skipgate=1&nostory=1"): level start, postbox, quit, continue, finish, results, map. */
(async () => {
  const G = LS.Game, D = G.store.data, frame = () => new Promise((r) => requestAnimationFrame(r)), sleep = (t) => new Promise((r) => setTimeout(r, t)), out = {};
  const until = async (f, ms = 30000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) return false; await frame(); } return true; };
  const key = async (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); await frame(); await frame(); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); await sleep(350); };
  const menu = async (act) => { const e = Platform.Menu.items().find((x) => x.dataset.act === act); if (!e) return 'no item ' + act; Platform.Menu.focus(e); await key('Enter'); return 'ok'; };
  await until(() => G.state === 'title'); await key('Enter'); out.started = await until(() => G.state === 'play');
  let S = G.S; out.atStart = [S.hero.x - S.level.start.x, S.hero.y - S.level.start.y, S.checkpoint];
  await sleep(500); const cp = S.level.checkpoints[1] ?? S.level.checkpoints[0], n = S.level.checkpoints.indexOf(cp); Object.assign(S.hero, { x: cp.x, y: cp.y, px: cp.x, py: cp.y, vx: 0, vy: 0 }); S.letters[1] = true; S.buttons = 17; out.touched = await until(() => S.checkpoint === n); await sleep(300); out.saved = JSON.parse(JSON.stringify(D.resume));
  await key('Escape'); out.pause = [G.state, LS.UI.current]; out.leave = await menu('map'); await until(() => G.state === 'map'); await sleep(500); await key('Escape'); await until(() => G.state === 'title'); await sleep(500); out.title = Platform.Menu.cur?.textContent.trim();
  await key('Enter'); await until(() => G.state === 'map'); await sleep(500); await key('Enter'); out.ask = [LS.UI.current, Platform.Menu.cur?.textContent.trim()]; await key('Enter'); await until(() => G.state === 'play'); S = G.S; await frame();
  out.continued = { dx: S.hero.x - cp.x, dy: S.hero.y - cp.y, cp: S.checkpoint, letters: S.letters, buttons: S.buttons };
  await sleep(500); await key('Escape'); out.again = await menu('cp'); await until(() => G.state === 'play'); await sleep(500); out.retry = { cp: G.S.checkpoint, buttons: G.S.buttons, dx: G.S.hero.x - cp.x };
  G.S.finish(); out.results = await until(() => G.state === 'results'); await sleep(2600); out.stamps = G.stamps(0); out.resumeGone = D.resume; await key('Enter'); await until(() => G.state === 'map' || G.state === 'story'); await sleep(600); out.after = [G.state, Platform.Menu.cur?.dataset.id]; await key('Enter'); out.level2 = await until(() => G.state === 'play'); out.l2 = [G.level, G.S.checkpoint, G.S.hero.x - G.S.level.start.x];
  return out;
})()
