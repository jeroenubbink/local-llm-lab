/* OVERCLOCK loudness meter.
   Renders 10 seconds of every music track (all six game themes + menu +
   fright) WITH a representative stream of effects through the real master
   chain — buses, compressor and makeup gain — in an OfflineAudioContext,
   then reports peak and RMS in dBFS.

   Targets (from the review): RMS about -18 .. -14 dBFS, peaks below -1 dBFS.

   usage:  node tools/loudness.mjs [makeupGain]     (default 1.0)
           prints one line per track, exits 0 only when all lines pass.
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9466);
const HTTP = Number(process.env.HTTP_PORT || 8404);
const ROOT = process.cwd();
const MAKEUP = Number(process.argv[2] || 1.0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/loud-profile', '--window-size=640,480',
  'about:blank'], { stdio: 'ignore' });

let page = null;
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
  };
  const send = (method, params = {}) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Runtime.enable'); await send('Page.enable');
  return { send };
}
async function ev(expr) {
  const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (m.error) return 'CDP ERROR ' + m.error.message;
  const res = m.result || {};
  if (res.exceptionDetails) return 'THREW ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text || '');
  return (res.result || {}).value;
}

try {
  await sleep(2500);
  if (!await connect()) throw new Error('cannot reach the browser');
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await sleep(1800);

  const out = await ev(`(async function () {
    var S = OC.Sound, SR = 44100, DUR = 10, MAKEUP = ${MAKEUP};
    function db(x) { return 20 * Math.log10(Math.max(x, 1e-9)); }

    async function render(label, theme, track, events) {
      var off = new OfflineAudioContext(1, SR * DUR, SR);
      S.resetForRender(off);
      S._musMakeup = MAKEUP; S.out.gain.value = MAKEUP;
      S.enabled = true;
      S.setMusicVol(0.8); S.setSfxVol(0.8);
      var fake = 0;
      S._clock = function () { return fake; };
      if (theme) S.setMusicTheme(theme);
      S.setTrack(track);
      S.setTension(0.7);              // keep the reactive layer live (loud case)
      var evs = events.slice().sort(function (a, b) { return a.t - b.t; }), ei = 0;
      for (var ms = 0; ms < DUR * 1000; ms += 10) {
        fake = ms / 1000;
        while (ei < evs.length && evs[ei].t <= fake) { evs[ei].fn(); ei++; }
        S.update();
      }
      var buf = await off.startRendering();
      var d = buf.getChannelData(0), sum = 0, peak = 0, clip = 0;
      for (var i = 0; i < d.length; i++) {
        var v = d[i]; sum += v * v;
        var a = Math.abs(v); if (a > peak) peak = a;
        if (a >= 0.999) clip++;
      }
      return { label: label, rmsDb: +db(Math.sqrt(sum / d.length)).toFixed(1),
               peakDb: +db(peak).toFixed(1), clipped: clip };
    }

    // a busy 10 seconds: dot munching, a power chain, a drop, a menu blip, a death
    function playEvents() {
      var e = [];
      for (var t = 0.15; t < 9.6; t += 0.15) e.push({ t: t, fn: function () { S.sfx.dot(); } });
      [0.5, 6.2].forEach(function (t) { e.push({ t: t, fn: function () { S.sfx.uiMove(); } }); });
      e.push({ t: 3.0, fn: function () { S.sfx.power(); } });
      [3.3, 3.55, 3.8].forEach(function (t, k) { e.push({ t: t, fn: function () { S.sfx.daemon(k); } }); });
      e.push({ t: 6.0, fn: function () { S.sfx.drop(); } });
      e.push({ t: 8.0, fn: function () { S.sfx.death(); } });
      return e;
    }

    var res = [];
    res.push(await render('menu', null, 'menu', [
      { t: 1, fn: function () { S.sfx.uiConfirm(); } },
      { t: 5, fn: function () { S.sfx.uiBack(); } }
    ]));
    for (var i = 0; i < OC.THEMES.length; i++) {
      res.push(await render('game ' + OC.THEMES[i].label, OC.THEMES[i], 'game', playEvents()));
    }
    res.push(await render('fright', OC.THEMES[5], 'fright', playEvents()));
    return JSON.stringify(res);
  })()`);

  const rows = JSON.parse(String(out));
  let bad = 0;
  console.log(`makeup gain ${MAKEUP}  |  target: RMS -18..-14 dBFS, peak < -1 dBFS\n`);
  for (const r of rows) {
    const okRms = r.rmsDb >= -18 && r.rmsDb <= -14;
    const okPeak = r.peakDb < -1 && r.clipped === 0;
    if (!okRms || !okPeak) bad++;
    console.log(`  ${okRms && okPeak ? 'OK  ' : 'FAIL'}  ${r.label.padEnd(22)} RMS ${String(r.rmsDb).padStart(6)} dBFS   peak ${String(r.peakDb).padStart(6)} dBFS   clipped ${r.clipped}`);
  }
  console.log(`\n${rows.length - bad}/${rows.length} tracks within targets`);
  process.exit(bad ? 1 : 0);
} finally {
  proc.kill('SIGTERM'); srv.kill('SIGTERM');
}
