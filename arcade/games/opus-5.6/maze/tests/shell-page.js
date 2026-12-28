/* Runs inside the page of EITHER game (tools/play.mjs <game>/index.html js:maze/tests/shell-page.js with Q="?skipgate=1&garden=1" or "?skipgate=1&level=1&nostory=1"):
   pause on lost focus, grace after pause, pause on controller loss, controller through pause -> settings -> sliders, fullscreen asked by controller, erase asks first. */
(async () => {
  const NS = window.MW ?? window.LS, G = NS.Game, UI = NS.UI, M = Platform.Menu, out = {};
  const frame = () => new Promise((r) => requestAnimationFrame(r)), sleep = (t) => new Promise((r) => setTimeout(r, t));
  const until = async (f, ms = 40000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) return false; await frame(); } return true; };
  const pad = async (i) => { __pad(i, true); await frame(); await frame(); __pad(i, false); await frame(); await sleep(350); };
  const to = async (act) => { for (let n = 0; n < 14 && M.cur?.dataset.act !== act; n++) await pad(13); return M.cur?.dataset.act === act; };
  const why = () => document.querySelector('.why2')?.textContent;
  out.play = await until(() => G.state === 'play');
  window.dispatchEvent(new Event('blur')); await sleep(400); out.blur = [G.state, UI.current, why()];
  const t0 = G.S.t; await sleep(500); out.frozen = G.S.t === t0;
  await pad(0); out.resumed = await until(() => G.state === 'play'); out.device = document.body.dataset.device;
  await sleep(1500); await pad(9); out.start = [G.state, UI.current];
  out.toSettings = await to('settings') || [...M.items()].map((e) => e.dataset.act); await pad(0); out.settings = UI.current;
  await to('music'); const v0 = G.store.data.settings.music; await pad(14); out.music = [v0, G.store.data.settings.music]; await pad(15);
  out.toFull = await to('full'); await pad(0); await sleep(300); out.full = [Platform.Fullscreen.armed, document.querySelector('.fs')?.textContent];
  Platform.Fullscreen.disarm();
  out.toErase = await to('erase'); await pad(0); out.erase = [UI.current, M.cur?.dataset.act]; await pad(1); out.eraseBack = [UI.current, M.cur?.dataset.act];
  await pad(1); out.backToPause = [G.state, UI.current]; await pad(1); out.playAgain = await until(() => G.state === 'play', 5000);
  await sleep(800); const real = navigator.getGamepads; navigator.getGamepads = () => [null, null, null, null]; await sleep(500); out.lost = [G.state, UI.current, why(), document.body.dataset.device]; navigator.getGamepads = real;
  return out;
})()
