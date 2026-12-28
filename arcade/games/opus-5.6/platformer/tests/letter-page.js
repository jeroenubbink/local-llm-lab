/* In the page with Q="?level=4&boss=4&nostory=1" (without nostory the level 4 story card comes first and the test fails): stand near Bront, deliver, letter opens, all lines shown. Stops there; the ending cards are not covered. */
(async () => {
  const G = LS.Game, frame = () => new Promise((r) => requestAnimationFrame(r)), sleep = (t) => new Promise((r) => setTimeout(r, t)), log = [];
  const until = async (f, ms = 40000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) return false; await frame(); } return true; };
  const key = async (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); await frame(); await frame(); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); await sleep(200); };
  await until(() => G.state === 'play'); const S = G.S, B = S.boss; Object.assign(S.hero, { x: B.x - 60, y: B.floor, px: B.x - 60, py: B.floor }); log.push('near ' + (await until(() => B.near)));
  await sleep(500); log.push('sign ' + document.getElementById('sign').className + ':' + document.getElementById('sign').textContent.trim()); await key('Space'); log.push('phase ' + B.phase + ' reading ' + !!G.reading); log.push('open ' + (await until(() => G.reading?.open))); await sleep(900); window.__shot = 1; await key('Enter'); log.push('shown ' + G.reading?.n + '/' + G.reading?.lines.length); return log; })()
