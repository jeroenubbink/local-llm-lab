/* OVERCLOCK end-to-end browser check.
   Drives a real Chromium/Brave over DevTools: serves the folder over http, loads
   index.html, plays the whole game with synthetic keyboard events AND an emulated
   standard gamepad, reads the game state after every input, screenshots every
   screen, and fails on any console error, page exception or missing file.

   usage:  node tools/e2e_browser.mjs           (needs brave-browser or chrome on PATH)
           SHOTS=/tmp/shots node tools/e2e_browser.mjs
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9461);
const HTTP = Number(process.env.HTTP_PORT || 8399);
const ROOT = process.cwd();
const SHOTS = process.env.SHOTS || '/tmp/e2e';
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
try { fs.rmSync('/tmp/e2e-profile', { recursive: true, force: true }); } catch {}
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/e2e-profile', '--window-size=1100,850',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });

let page = null;
const msgs = [];

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const t = list.find((x) => x.type === 'page');
      if (t) { page = await connectWS(t.webSocketDebuggerUrl); return true; }
    } catch {}
    await sleep(500);
  }
  return false;
}
async function connectWS(url) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      msgs.push('console.' + m.params.type + ': ' + (m.params.args[0]?.value ?? m.params.args[0]?.description ?? ''));
    }
    if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level)) {
      msgs.push(m.params.entry.level + ': ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    }
    if (m.method === 'Network.loadingFailed') msgs.push('net failed: ' + m.params.errorText);
    if (m.method === 'Runtime.exceptionThrown') {
      msgs.push('page exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  return { send };
}
async function ev(expr) {
  const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (m.error) return 'CDP ERROR ' + m.error.message;
  const res = m.result || {};
  if (res.exceptionDetails) return 'THREW ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text || '');
  const r = res.result || {};
  return r.value !== undefined ? r.value : (r.description ?? r.type);
}
async function shot(name) {
  const m = await page.send('Page.captureScreenshot', { format: 'png' });
  if (m.result?.data) {
    fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(m.result.data, 'base64'));
    console.log(`        shot ${SHOTS}/${name}.png`);
  } else console.log('        (screenshot failed)');
}
async function keyDown(code, key) { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key }); }
async function keyUp(code, key) { await page.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key }); }
async function key(code, k) { await keyDown(code, k); await sleep(50); await keyUp(code, k); }

/* --- emulated standard gamepad --- */
const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, SELECT: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const padSrc = (btn, axes = [0, 0]) => `window.__gp=[{id:'e2e pad',index:0,mapping:'standard',connected:true,timestamp:performance.now(),` +
  `axes:[${axes[0]||0},${axes[1]||0},0,0],buttons:[${Array.from({ length: 16 }, (_, i) =>
    `{pressed:${i === btn},touched:${i === btn},value:${i === btn ? 1 : 0}}`).join(',')}]}];navigator.getGamepads=()=>window.__gp;`;
const padOff = `window.__gp=null;navigator.getGamepads=()=>[null,null,null,null];`;
async function press(btn, ms = 130) { await ev(padSrc(btn)); await sleep(ms); await ev(padSrc(-1)); await sleep(70); }
async function hold(btn, ms) { await ev(padSrc(btn)); await sleep(ms); await ev(padSrc(-1)); await sleep(70); }
async function stick(x, y, ms) { await ev(padSrc(-1, [x, y])); await sleep(ms); await ev(padSrc(-1)); await sleep(70); }

/* In headless mode rAF can stall, so a single key press can land in a dead
   frame. Press, poll, and press again if the state did not move. */
async function keyUntil(code, k, expr, want, tries = 4) {
  for (let i = 0; i < tries; i++) {
    await key(code, k);
    const v = await waitFor(expr, want, 2500);
    if (String(v).includes(want)) return v;
  }
  return await ev(expr);
}
async function padUntil(btn, expr, want, tries = 4) {
  for (let i = 0; i < tries; i++) {
    await press(btn);
    const v = await waitFor(expr, want, 2500);
    if (String(v).includes(want)) return v;
  }
  return await ev(expr);
}

/* --- assertions --- */
let pass = 0, fail = 0;
function check(label, got, okFn, wantText) {
  if (typeof okFn === 'string') okFn = is(okFn);            // check(..., 'text') means "contains"
  else if (typeof okFn === 'boolean') okFn = (v) => v === okFn;
  const ok = okFn(got);
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label.padEnd(46)} → ${JSON.stringify(got)}`);
  if (ok) pass++;
  else { fail++; console.log(`        expected: ${wantText}`); }
}
const is = (s) => (v) => String(v).includes(s);
const yes = () => (v) => v === true;
async function waitFor(expr, want, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await ev(expr);
    if (String(v).includes(want)) return v;
    await sleep(120);
  }
  return await ev(expr);
}

try {
  await sleep(2500);
  if (!await connect()) throw new Error('cannot reach the browser over DevTools');
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await waitFor('typeof OC !== "undefined" && !!OC.Game && !!OC.Game.state', 'true');

  /* ================= engine probes (same code the browser runs) ============ */
  console.log('\n== engine probes ==');
  const probe = await ev(`(function () {
    /* Put the player on a tile next to a junction, a daemon ON that junction,
       facing the player, then watch the distance for one second. */
    var DX = { left: -1, right: 1, up: 0, down: 0 }, DY = { up: -1, down: 1, left: 0, right: 0 };
    function spread(fright) {
      var sim = new OC.Sim(0, { trail: false });
      var maze = sim.maze, p = sim.player, d = sim.daemons[0];
      var spot = null;
      for (var r = 1; r < OC.ROWS - 1 && !spot; r++) {
        for (var c = 1; c < OC.COLS - 1 && !spot; c++) {
          if (maze.grid[r * OC.COLS + c] !== 0) continue;
          var n = maze.neighbors(c, r, 'player');
          if (n.length < 3) continue;
          var away = n.filter(function (o) { return o.dir !== 'up'; });
          for (var k = 0; k < away.length; k++) {
            var ac = c + DX[away[k].dir], ar = r + DY[away[k].dir];
            var an = maze.neighbors(ac, ar, 'player');
            if (an.length === 2) { spot = { J: { c: c, r: r }, A: { c: ac, r: ar }, from: away[k].dir }; break; }
          }
        }
      }
      if (!spot) return null;
      d.state = 'out'; d.phase = 'hunt'; d.phaseT = 99; d.releaseAt = -1;
      d.setTile(spot.J.c, spot.J.r, spot.from);
      p.setTile(spot.A.c, spot.A.r, OC.opposite[spot.from]);
      p.want = null; p.blocked = false;
      if (fright) sim.frightT = 30;
      var before = OC.dist(p.x, p.y, d.x, d.y, true);
      for (var i = 0; i < 120; i++) { sim.update(1 / 120); if (sim.done) break; }
      return { before: +before.toFixed(2), after: +OC.dist(p.x, p.y, d.x, d.y, true).toFixed(2) };
    }
    var flee = spread(true), hunt = spread(false);
    return JSON.stringify({ flee: flee, hunt: hunt,
      hitDistance: OC.LEVELS[0].hitDistance, playerRadius: OC.LEVELS[0].playerRadius,
      daemonRadius: OC.LEVELS[0].daemonRadius });
    })()`);
  const P = JSON.parse(String(probe));
  check('hitboxes are smaller than a tile', P,
    () => P.hitDistance < 1 && P.playerRadius < 0.5 && P.daemonRadius < 0.5,
    `radii ${P.playerRadius}/${P.daemonRadius}, hit ${P.hitDistance}`);
  check('fright makes a daemon move away', P.flee.after >= P.flee.before, yes(),
    JSON.stringify(P.flee));
  check('hunt pulls a daemon closer', P.hunt.after <= P.hunt.before, yes(), JSON.stringify(P.hunt));
  check('speed table: player faster than crew on all 6', await ev(
    `OC.LEVELS.every(function (l) { return l.playerSpeed > l.daemonSpeed; })`), yes(), 'true');
  check('difficulty rises over the six grids', await ev(
    `(function(){var ok=true;for(var i=1;i<OC.LEVELS.length;i++){var a=OC.LEVELS[i-1],b=OC.LEVELS[i];` +
    `if(!(b.daemonSpeed>a.daemonSpeed&&b.fright<a.fright&&b.hunt[0]>=a.hunt[0]))ok=false;}return ok;})()`), yes(), 'true');

  /* ================================ keyboard ============================== */
  console.log('\n== keyboard ==');
  await sleep(1500);
  check('boot → attract title', await ev('OC.Game.state'), is('title'), 'title');
  await shot('01_title');
  check('ENTER → main menu', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'menu'), 'menu', 'menu');
  await shot('02_menu');
  await key('ArrowDown'); await sleep(150);
  check('DOWN browses the menu', await ev('OC.Game.menuIndex'), is('1'), '1');
  await key('ArrowUp'); await sleep(150);
  check('ENTER → ready', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'ready'), 'ready', 'ready');
  await shot('03_ready');
  check('ENTER → play', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'play'), 'play', 'play');
  const r0 = Number(await ev('OC.Game.sim.maze.remaining'));
  await key('ArrowRight'); await sleep(420);
  await key('ArrowDown'); await sleep(520);
  await key('ArrowLeft'); await sleep(520);
  await key('ArrowUp'); await sleep(520);
  const r1 = Number(await ev('OC.Game.sim.maze.remaining'));
  check(`arrows move and eat bits (${r0} → ${r1} left)`, r1 < r0, yes(), 'bits eaten');
  await shot('04_play');
  const b0 = Number(await ev('OC.Game.sim.player.boost'));
  await keyDown('ShiftLeft', 'Shift'); await sleep(1100);
  const b1 = Number(await ev('OC.Game.sim.player.boost'));
  const boosting = await ev('OC.Game.sim.player.boosting');
  await keyUp('ShiftLeft', 'Shift'); await sleep(1500);
  const b2 = Number(await ev('OC.Game.sim.player.boost'));
  check(`SHIFT drains the meter (${b0.toFixed(2)} → ${b1.toFixed(2)})`, b1 < b0 - 0.08, yes(), 'meter drained');
  check('overclock engages while held', boosting, yes(), 'true');
  check(`meter refills after release (${b1.toFixed(2)} → ${b2.toFixed(2)})`, b2 > b1, yes(), 'meter refilled');
  await shot('05_boost');
  await key('KeyP', 'p'); await sleep(300);
  check('P → paused', await ev('OC.Game.state'), is('paused'), 'paused');
  await shot('06_pause');
  await key('KeyP', 'p'); await sleep(250);
  check('P again → play', await ev('OC.Game.state'), is('play'), 'play');
  await ev('var s=OC.Game.sim;s.frightT=8;s.combo=0;1'); await sleep(1500);
  check('power pellet state is live', Number(await ev('OC.Game.sim.frightT')) > 3, yes(), 'frightT > 3');
  await shot('07_fright');
  await ev('var s=OC.Game.sim;s.frightT=0;var d=s.daemons.find(function(x){return x.state!=="home";})||s.daemons[0];' +
    'd.state="out";d.releaseAt=-1;d.x=s.player.x;d.y=s.player.y;d.allowRev=true;1');
  check('daemon overlap → dying', await waitFor('OC.Game.state', 'dying', 3000), 'dying', 'dying');
  await shot('08_death');
  await sleep(900);
  check('death pause is short and automatic', await waitFor('OC.Game.state', 'ready', 4000), 'ready', 'ready');
  check('a life was spent', await ev('OC.Game.lives'), is('2'), '2 lives left');
  await shot('09_respawn');
  // done=true makes sim.update a no-op afterwards, and READY…GO freezes the
  // sim for 1.5 s, so put the sim in play with the intro finished, then let
  // one real update push the clear event and drain it the way the game does
  await ev('var g=OC.Game; g.setState("play"); g.playIntro=0; 1'); await sleep(150);
  await ev('var s=OC.Game.sim; s.maze.remaining=0; s.done=false; s.update(1/120); OC.Game.handleEvents(); 1');
  check('last bit → clear', await waitFor('OC.Game.state', 'clear', 3000), 'clear', 'clear');
  await shot('10_grid_purged');
  check('clear screen waits for the player', await ev('OC.Game.state'), is('clear'), 'clear');
  await sleep(2000);
  check('ENTER → next grid', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'ready'), 'ready', 'ready');
  check('and it really is grid 2', await ev('OC.Game.sim.cfg.name'), 'HEAT SINK', 'HEAT SINK');
  await ev('while(OC.Game.lives>0){var s=OC.Game.sim,d=s.daemons[0];d.state="out";d.x=s.player.x;d.y=s.player.y;' +
    'OC.Game.update(1/60);if(OC.Game.state==="dying"){OC.Game.stateT=99;OC.Game.update(1/60);}' +
    'if(OC.Game.state==="ready"){OC.Game.stateT=99;OC.Game.update(1/60);}}1');
  check('lives gone → game over', await waitFor('OC.Game.state', 'gameover', 6000), 'gameover', 'gameover');
  await shot('11_gameover');
  await sleep(1200);
  check('ENTER → title', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'title'), 'title', 'title');
  await sleep(900);
  check('and the title loop re-enters the menu', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'menu'), 'menu', 'menu');
  await ev('OC.Game.menuIndex=2'); await sleep(60);
  check('HIGH SCORES screen opens', await keyUntil('Enter', 'Enter', 'OC.Game.state', 'scores'), 'scores', 'scores');
  const runs = await ev('JSON.stringify(OC.Game.loadRuns())');
  check('the finished run is stored', String(runs).includes('"lv"') && String(runs).includes('"s"'), yes(), `stored: ${runs}`);
  await shot('12_scores');
  check('ESC leaves the scores screen', await keyUntil('Escape', 'Escape', 'OC.Game.state', 'title'), 'title', 'title');

  /* ================================ gamepad =============================== */
  console.log('\n== gamepad (standard mapping: A/B/Start/LB/RB/RT/d-pad/stick) ==');
  await ev('OC.Game.setState("menu");OC.Game.menuIndex=0;1'); await sleep(300);
  check('no pad connected → indicator is KB', await ev('OC.Input.padConnected'), is('false'), 'false');
  check('A → ready', await padUntil(BTN.A, 'OC.Game.state', 'ready'), 'ready', 'ready');
  check('A → play', await padUntil(BTN.A, 'OC.Game.state', 'play'), 'play', 'play');
  await sleep(1800);
  check('pad hot-plug detected → indicator is PAD', await ev('OC.Input.padConnected'), is('true'), 'true');
  const g0 = Number(await ev('OC.Game.sim.maze.remaining'));
  await press(BTN.RIGHT, 600); await press(BTN.DOWN, 600); await press(BTN.LEFT, 600);
  const g1 = Number(await ev('OC.Game.sim.maze.remaining'));
  check(`d-pad moves and eats bits (${g0} → ${g1} left)`, g1 < g0, yes(), 'bits eaten');
  await shot('13_pad_play');
  // what matters is that the stick is read as a direction command; whether the
  // maze lets the player turn on that spot is a separate question.
  // Read the value *while* the stick is held: it resets the moment it returns.
  const stickCheck = async (x, y, expr, want) => {
    await ev(padSrc(-1, [x, y]));
    await sleep(320);
    const v = await ev(expr);
    await ev(padSrc(-1));
    await sleep(70);
    return v;
  };
  check('left stick down is read as down', await stickCheck(0, 1, 'OC.Input.moveDir + "/" + OC.Input.moveAnalog.y', 'down/1'), 'down/1', 'down/1');
  check('left stick right is read as right', await stickCheck(1, 0, 'OC.Input.moveDir + "/" + OC.Input.moveAnalog.x', 'right/1'), 'right/1', 'right/1');
  check('left stick left is read as left', await stickCheck(-1, 0, 'OC.Input.moveDir + "/" + OC.Input.moveAnalog.x', 'left/-1'), 'left/-1', 'left/-1');
  const x0 = Number(await ev('OC.Game.sim.player.boost'));
  await hold(BTN.RT, 1200);
  const x1 = Number(await ev('OC.Game.sim.player.boost'));
  check(`RT drains the meter (${x0.toFixed(2)} → ${x1.toFixed(2)})`, x1 < x0 - 0.08, yes(), 'RT drains');
  await sleep(1300);
  await hold(BTN.RB, 900);
  const x2 = Number(await ev('OC.Game.sim.player.boost'));
  check(`LB/RB drains the meter too (${x1.toFixed(2)} → ${x2.toFixed(2)})`, x2 < x1 - 0.02, yes(), 'RB drains');
  await press(BTN.START); await sleep(350);
  check('START → paused', await ev('OC.Game.state'), is('paused'), 'paused');
  await shot('14_pad_pause');
  check('pause menu works with the pad (3 items)', Number(await ev('OC.Game.menuItems.length')), (v) => v === 3, '3');
  await press(BTN.DOWN); await sleep(200);
  check('d-pad browses the pause menu', await ev('OC.Game.menuIndex'), is('1'), '1');
  await press(BTN.UP); await sleep(200);
  check('d-pad up returns to RESUME', await ev('OC.Game.menuIndex'), is('0'), '0');
  check('A on RESUME → play', await padUntil(BTN.A, 'OC.Game.state', 'play'), 'play', 'play');
  const s0 = await ev('OC.Sound.enabled');
  await press(BTN.X); await sleep(300);
  const s1 = await ev('OC.Sound.enabled');
  await press(BTN.X); await sleep(250);
  const s2 = await ev('OC.Sound.enabled');
  check(`X toggles sound (${s0} → ${s1} → ${s2})`, s0 !== s1 && s1 !== s2, yes(), 'toggled twice');
  await press(BTN.SELECT); await sleep(300);
  const s3 = await ev('OC.Sound.enabled');
  check(`Back/Select also toggles (${s2} → ${s3})`, s2 !== s3, yes(), 'toggled');
  await press(BTN.START); await sleep(350);
  check('Start pauses again', await ev('OC.Game.state'), 'paused', 'paused');
  await press(BTN.DOWN); await sleep(250);
  await press(BTN.DOWN); await sleep(250);
  check('d-pad reaches QUIT RUN', await ev('OC.Game.menuIndex'), '2', '2');
  check('QUIT RUN from the pause menu ends the run', await padUntil(BTN.A, 'OC.Game.state', 'gameover'), 'gameover', 'gameover');
  await sleep(900);
  check('A on game over → title', await padUntil(BTN.A, 'OC.Game.state', 'title'), 'title', 'title');

  /* ============================== the ending ============================== */
  console.log('\n== ending ==');
  await ev('OC.Game.setState("play");OC.Game.levelIdx=5;OC.Game.loadMaze(5);OC.Game.score=99000;OC.Game.setState("play");1');
  await sleep(1000);
  await ev('OC.Game.sim.maze.remaining=0;OC.Game.sim.done=false;OC.Game.sim.update(1/120);1');
  check('grid 6 purged → clear screen', await waitFor('OC.Game.state', 'clear', 3000), 'clear', 'clear');
  await shot('15_last_grid_purged');
  await sleep(2200);
  check('confirming the last grid → VICTORY', await padUntil(BTN.A, 'OC.Game.state', 'victory'), 'victory', 'victory');
  await shot('16_victory');
  const winRun = await ev('(OC.Game.loadRuns()[0]||{}).w');
  check('the winning run is recorded as a win', winRun, is('true'), 'true');
  await sleep(2400);
  check('A on victory → title', await padUntil(BTN.A, 'OC.Game.state', 'title'), 'title', 'title');
} catch (e) {
  fail++; console.log('DRIVER ERROR: ' + e.stack);
} finally {
  console.log(`\nconsole errors / page exceptions / missing files: ${msgs.length}`);
  msgs.slice(0, 12).forEach((m) => console.log('  ' + m));
  console.log(`\n${pass} checks passed, ${fail} failed`);
  proc.kill('SIGTERM'); srv.kill('SIGTERM');
  process.exit(fail || msgs.length ? 1 : 0);
}
