/* capture the juice moments: READY, GO, death slow-motion, staged clear.
   usage: node tools/juice_shots.mjs /tmp/juice */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9493), HTTP = Number(process.env.HTTP_PORT || 8418);
const OUTDIR = process.argv[2] || '/tmp/juice';
fs.mkdirSync(OUTDIR, { recursive: true });
const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'], { cwd: process.cwd(), stdio: 'ignore' });
try { fs.rmSync('/tmp/juice-profile', { recursive: true, force: true }); } catch {}
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/juice-profile', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let page = null;
async function connect() { for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const t = l.find(x => x.type === 'page'); if (t) { page = await cws(t.webSocketDebuggerUrl); return true; } } catch {} await sleep(500); } return false; }
async function cws(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } }; return { send: (method, params = {}) => new Promise(res => { const i = ++id; p.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }) }; }
async function ev(expr) { const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); const r = m.result || {}; if (r.exceptionDetails) throw new Error('THREW ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return (r.result || {}).value; }
async function shot(name) { const s = await page.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${OUTDIR}/${name}.png`, Buffer.from(s.result.data, 'base64')); console.log(name); }
try {
  await sleep(2500); if (!await connect()) throw new Error('no browser');
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await sleep(1500);
  await ev(`(function(){var g=OC.Game;if(g.state==='title')g.setState('menu');g.startRun();g.loadMaze(2);return 1;})()`);
  await ev(`(function(){OC.Game.setState('play');return 1;})()`);
  await sleep(800); await shot('a_ready');
  await sleep(350);
  await ev('OC.Game.playIntro=0.5;window.__pi=OC.Game.playIntro'); await shot('b_go');
  console.log('  playIntro at shot:', await ev('window.__pi'));
  await sleep(1200);
  await ev(`(function(){var s=OC.Game.sim,d=s.daemons.find(function(x){return x.state==='out';})||s.daemons[0];
    d.state='out';d.releaseAt=-1;d.x=s.player.x;d.y=s.player.y;return 1;})()`);
  await sleep(350); await shot('c_death_slowmo');
  await sleep(2200);
  await ev(`(function(){var g=OC.Game;g.playIntro=0;var s=g.sim;s.maze.remaining=0;s.done=false;s.update(1/120);g.handleEvents();return 1;})()`);
  await sleep(700); await shot('d_clear_sparkle');
} catch (e) {
  console.error('JUICE FAIL:', e && e.message);
  proc.kill('SIGTERM'); srv.kill('SIGTERM'); process.exit(1);
} finally { proc.kill('SIGTERM'); srv.kill('SIGTERM'); setTimeout(function () { process.exit(0); }, 300); }
