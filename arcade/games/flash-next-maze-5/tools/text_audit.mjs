/* OVERCLOCK — text overlap / overflow audit at the 1920x1080 design size.
   Hooks OC.Font.draw, forces every game state, renders one frame each and
   reports any two labels whose boxes collide, any text outside the screen,
   and (for in-maze HUD) text spilling under the maze bezel.
   usage: node tools/text_audit.mjs            */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const BIN = process.env.BROWSER || (fs.existsSync('/usr/bin/brave-browser') ? 'brave-browser' : 'google-chrome');
const PORT = Number(process.env.PORT || 9483);
const HTTP = Number(process.env.HTTP_PORT || 8421);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', '127.0.0.1'],
  { cwd: process.cwd(), stdio: 'ignore' });
try { fs.rmSync('/tmp/audit-profile', { recursive: true, force: true }); } catch {}
const proc = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/audit-profile', '--window-size=1920,1080',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });

let page = null;
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const t = list.find((x) => x.type === 'page');
      if (t) { page = await cws(t.webSocketDebuggerUrl); return true; }
    } catch {}
    await sleep(500);
  }
  return false;
}
async function cws(url) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  return { send: (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }) };
}
async function ev(expr) {
  const m = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  const r = m.result || {};
  if (r.exceptionDetails) return 'THREW ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return (r.result || {}).value;
}

try {
  await sleep(2500); if (!await connect()) throw new Error('no browser');
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/index.html` });
  await sleep(2500);

  await ev(`(function(){
    window.__audit=[];
    var F=OC.Font, od=F.draw;
    F.draw=function(ctx,text,x,y,o){
      o=o||{}; var s=Math.max(1,Math.round(o.scale||2));
      var T=String(text).toUpperCase(), w=OC.Font.width(T,s);
      var x0=x; if(o.align==='center')x0=x-w/2; else if(o.align==='right')x0=x-w;
      window.__audit.push({t:T,x0:Math.round(x0),y:Math.round(y),x1:Math.round(x0+w),y1:Math.round(y+7*s)});
      return od.apply(this,arguments);
    };
    var g=OC.Game; if(g.state==='title')g.setState('menu'); g.startRun();
    return 'hooked';
  })()`);
  await sleep(1200);

  const states = ['title', 'menu', 'settings', 'howto', 'scores', 'ready', 'play', 'paused', 'clear', 'dying', 'gameover', 'victory'];
  let bad = 0;
  for (const st of states) {
    await ev(`(function(){ OC.Game.setState('${st}'); OC.Game.stateT=99; return 1; })()`);
    await sleep(600);
    await ev('window.__audit.length=0; 1');
    await ev('OC.Game.render(); 1');
    await sleep(120);
    const boxes = await ev('JSON.stringify(window.__audit)');
    const list = JSON.parse(boxes);
    const problems = [];
    // pairwise overlap (>6px both axes, ignore identical strings re-drawn for glow)
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.t === b.t) continue;
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ox > 6 && oy > 6) problems.push(`OVERLAP "${a.t}" (${a.x0},${a.y0}) x "${b.t}" (${b.x0},${b.y0}) by ${ox}x${oy}px`);
    }
    for (const b of list) {
      if (b.x0 < 2 || b.x1 > 1918 || b.y0 < 2 || b.y1 > 1078)
        problems.push(`OFFSCREEN "${b.t}" (${b.x0},${b.y0})-(${b.x1},${b.y1})`);
      if (st === 'play' || st === 'paused') {
        const isWarn = /SOUND NEEDS|GAMEPAD/.test(b.t);
        if (!isWarn && b.x1 > 247 && b.x0 < 1673 && b.y1 > 2 && b.y0 < 1063)
          problems.push(`OVER-MAZE "${b.t}" (${b.x0},${b.y0})-(${b.x1},${b.y1})`);
      }
    }
    const uniq = [...new Set(problems)];
    console.log(`${st.padEnd(9)} ${String(list.length).padStart(3)} labels${uniq.length ? ': ' + uniq.join('\n          ') : ' — clean'}`);
    bad += uniq.length;
  }
  console.log(bad ? `\n${bad} problem group(s)` : '\nno overlaps, no overflow');
  process.exitCode = bad ? 1 : 0;
} finally {
  proc.kill('SIGTERM'); srv.kill('SIGTERM');
}
