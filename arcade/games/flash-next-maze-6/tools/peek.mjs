/* quick visual probe: start a run, idle a moment, screenshot the play scene.
   usage: node tools/peek.mjs /tmp/peek.png [ms] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9477), HTTP = Number(process.env.HTTP_PORT || 8415);
const OUT = process.argv[2] || '/tmp/peek.png', IDLE = Number(process.argv[3] || 2500);
const LEVEL = Number(process.env.LEVEL || 1);
const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'], { cwd: process.cwd(), stdio: 'ignore' });
try { fs.rmSync('/tmp/peek-profile', { recursive: true, force: true }); } catch {}
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/peek-profile', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let page = null;
async function connect() { for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const t = l.find(x => x.type === 'page'); if (t) { page = await cws(t.webSocketDebuggerUrl); return true; } } catch {} await sleep(500); } return false; }
async function cws(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } }; return { send: (method, params = {}) => new Promise(res => { const i = ++id; p.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }) }; }
async function ev(expr) { const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); const r = m.result || {}; if (r.exceptionDetails) return 'THREW ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return (r.result || {}).value; }
try {
  await sleep(2500); if (!await connect()) throw new Error('no browser');
  await page.send('Network.enable'); await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await sleep(1600);
  await ev(`(function(){ var g=OC.Game; if(g.state==='title')g.setState('menu'); if(g.state==='menu'){g.startRun();g.loadMaze(${LEVEL - 1});} g.setState('play'); return g.state; })()`);
  await sleep(IDLE);
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
  console.log('shot', OUT, String(await ev('OC.Game.state')));
} finally { proc.kill('SIGTERM'); srv.kill('SIGTERM'); }

setTimeout(function(){ process.exit(0); }, 300);
