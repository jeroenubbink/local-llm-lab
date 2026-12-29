/* screenshot + tile-grid exporter for the mix audit (tools/mixaudit.py).
   For each of the six grids: start the run, load the maze, sit in play for
   a moment, then dump a screenshot AND the exact tile classification
   (slab / outside / corridor / dot) so the python pass can sample pixels
   from the real rendered frame.  usage: node tools/shot_audit.mjs /tmp/audit */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9487), HTTP = Number(process.env.HTTP_PORT || 8416);
const OUTDIR = process.argv[2] || '/tmp/audit';
fs.mkdirSync(OUTDIR, { recursive: true });
const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'], { cwd: process.cwd(), stdio: 'ignore' });
try { fs.rmSync('/tmp/audit-profile', { recursive: true, force: true }); } catch {}
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/audit-profile', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let page = null;
async function connect() { for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const t = l.find(x => x.type === 'page'); if (t) { page = await cws(t.webSocketDebuggerUrl); return true; } } catch {} await sleep(500); } return false; }
async function cws(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } }; return { send: (method, params = {}) => new Promise(res => { const i = ++id; p.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }) }; }
async function ev(expr) { const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); const r = m.result || {}; if (r.exceptionDetails) throw new Error('THREW ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return (r.result || {}).value; }
const errors = [];
try {
  await sleep(2500); if (!await connect()) throw new Error('no browser');
  await page.send('Network.enable'); await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await sleep(1600);
  await ev(`(function(){ window.__err=[]; var oe=window.onerror; window.onerror=function(m,s,l,c,e){window.__err.push(m+' @'+s+':'+l); if(oe)oe(m,s,l,c,e);};
    var g=OC.Game; if(g.state==='title')g.setState('menu'); return 1; })()`);
  for (let L = 1; L <= 6; L++) {
    await ev(`(function(){ var g=OC.Game; g.startRun(); g.loadMaze(${L - 1}); g.setState('play'); return 1; })()`);
    await sleep(2200);   // READY...GO finishes, sim frozen until GO: dots untouched
    const shot = await page.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUTDIR}/grid${L}.png`, Buffer.from(shot.result.data, 'base64'));
    const data = await ev(`(function(){ var g=OC.Game, s=g.sim, sh=g.slabGrid(s.maze), pb=g.penBox(s.maze);
      return JSON.stringify({ cols: OC.COLS, rows: OC.ROWS, T: OC.T, MX: OC.MAZE_X, MY: OC.MAZE_Y,
        slab: Array.from(sh.slab), outside: Array.from(sh.outside),
        grid: Array.from(s.maze.grid), pellet: Array.from(s.maze.pellet),
        pen: [pb.c0, pb.c1, pb.r0],
        cv: (function(){ var r = document.getElementById('game').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })(),
        player: [s.player.x, s.player.y],
        daemons: s.daemons.map(function(d){ return [d.x, d.y, d.state]; }) }); })()`);
    fs.writeFileSync(`${OUTDIR}/grid${L}.json`, data);
    console.log('grid', L, 'shot+data');
  }
  errors.push(...(await ev('window.__err.join(" | ")') || '').split(' | ').filter(Boolean));
} finally {
  proc.kill('SIGTERM'); srv.kill('SIGTERM');
}
if (errors.length) { console.error('page errors:', errors); process.exit(1); }
console.log('OK');
setTimeout(function () { process.exit(0); }, 300);
