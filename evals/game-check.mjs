#!/usr/bin/env node
// Score a copy of the fighting game:  node evals/game-check.mjs <game folder>
// Loads it in headless Brave with the main loop stopped, then steps game logic frame by frame (real key/pad input, scripted opponent).
import { spawn } from "node:child_process"; import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path";
const root = path.resolve(process.argv[2]); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "game-check-")); const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = http.createServer((q, r) => { const f = path.join(root, new URL(q.url, "http://x").pathname); if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": T[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(r); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const b = spawn("/usr/bin/brave-browser", ["--headless=new", "--mute-audio", "--no-first-run", "--disable-gpu", `--user-data-dir=${tmp}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore", detached: true });
let port; for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(tmp, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const pend = {}, errs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return pend[d.id]?.(d.result ?? {}); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description?.split("\n")[0]); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map((a) => a.value ?? a.description).join(" ")); };
const cdp = (method, params = {}) => new Promise((r) => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { error: r.exceptionDetails.exception?.description?.split("\n")[0] } : r.result?.value; };
for (const d of ["Runtime", "Page"]) await cdp(d + ".enable");
const helpers = () => {
  window.requestAnimationFrame = () => 0;
  const pad = { index: 0, id: "Sim", connected: true, mapping: "standard", axes: [0, 0, 0, 0], timestamp: 0, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; let on = false;
  navigator.getGamepads = () => (on ? [pad] : [null]);
  const H = (window.H = {
    key: (c, v) => window.dispatchEvent(new KeyboardEvent(v ? "keydown" : "keyup", { code: c, bubbles: true })),
    pad: (i, v) => { if (!on) { on = true; const e = new Event("gamepadconnected"); e.gamepad = pad; window.dispatchEvent(e); } pad.buttons[i] = { pressed: v, value: +v }; },
    step: (n = 1, f) => { for (let i = 0; i < n; i++) { NF.game.update(); f?.(i); } },
    // start a fight: KAI against RAVEN at a given distance; opp = what the opponent holds
    fight: (dist, opp = {}) => {
      const G = NF.game.G; G.paused = false; G.hitstop = 0; G.slowmo = 0; G.p1Char = NF.ROSTER[0]; G.p2Char = NF.ROSTER[1]; NF.game.startMatch();
      G.p2.ai = { getInput: () => ({ left: false, right: false, up: false, down: false, punch: false, kick: false, special: false, block: false, ...opp }) };
      H.step(90); G.p1.x = 500; G.p2.x = 500 + dist; H.step(5); return G;
    },
    press: (dev, list, frames = 3) => { for (const c of list) H[dev](c, true); H.step(frames); for (const c of list) H[dev](c, false); },
    taps: (dev, c, gap) => { const G = H.fight(500); const x = G.p1.x; H.press(dev, [c], 2); H.step(gap); H.press(dev, [c], 2); H.step(30); return Math.round(G.p1.x - x); },
  });
};
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(${helpers})()` });
const C = [
  ["bug", "clock stops while paused", `const G=H.fight(400);H.press('key',['Enter']);H.step(5);const t=G.timerFloat;H.step(120);const d=t-G.timerFloat;return [G.paused&&d<0.05,'lost '+d.toFixed(2)+'s while paused']`],
  ["keep", "clock runs again after unpausing", `const G=H.fight(400);H.press('key',['Enter']);H.step(20);H.press('key',['Enter']);const t=G.timerFloat;H.step(60);const d=t-G.timerFloat;return [!G.paused&&Math.abs(d-1)<0.1,'ran '+d.toFixed(2)+'s in 1s']`],
  ["bug", "two slow taps do not dash (keyboard)", `const d=H.taps('key','KeyD',50);return [d<60,'moved '+d+'px']`],
  ["keep", "quick double tap dashes (keyboard)", `const d=H.taps('key','KeyD',5);return [d>80,'moved '+d+'px']`],
  ["bug", "quick double tap dashes (D-pad)", `const d=H.taps('pad',15,5);return [d>80,'moved '+d+'px']`],
  ["keep", "two slow taps do not dash (D-pad)", `const d=H.taps('pad',15,50);return [d<60,'moved '+d+'px']`],
  ["new", "throw beats block (J+K)", `const G=H.fight(55,{block:true});H.press('key',['KeyJ','KeyK']);H.step(60);const d=100-G.p2.hp;return [Math.abs(d-15)<1.1,'damage '+d.toFixed(1)]`],
  ["new", "throw beats block (pad X+B)", `const G=H.fight(55,{block:true});H.press('pad',[2,1]);H.step(60);const d=100-G.p2.hp;return [Math.abs(d-15)<1.1,'damage '+d.toFixed(1)]`],
  ["new", "works when the buttons land 2 frames apart", `const r=[];for(const [a,b] of [['KeyJ','KeyK'],['KeyK','KeyJ']]){const G=H.fight(55,{block:true});H.key(a,true);H.step(2);H.key(b,true);H.step(3);H.key(a,false);H.key(b,false);H.step(60);r.push(100-G.p2.hp)}return [r.every(d=>Math.abs(d-15)<1.1),'damage '+r.map(d=>d.toFixed(1))]`],
  ["new", "misses out of range, and leaves you open", `const G=H.fight(200);H.press('key',['KeyJ','KeyK']);let busy=0;H.step(60,()=>{if(!G.p1.canAct())busy++});return [G.p2.hp===100&&busy>=17,'damage '+(100-G.p2.hp)+', busy '+(busy+3)+' frames']`],
  ["new", "cannot grab an airborne opponent", `const G=H.fight(55);H.key('KeyJ',true);H.key('KeyK',true);G.p2.y-=200;G.p2.vy=-8;G.p2.onGround=false;G.p2.state='jump';H.step(3);H.key('KeyJ',false);H.key('KeyK',false);H.step(15);return [G.p2.hp===100,'damage '+(100-G.p2.hp)]`],
  ["new", "thrown opponent is pushed away and cannot act", `const G=H.fight(55,{block:true});H.press('key',['KeyJ','KeyK']);let i=0;while(G.p2.hp===100&&i++<40)H.step();let stun=0;H.step(40,()=>{if(!G.p2.canAct())stun++});const d=Math.abs(G.p2.x-G.p1.x);return [G.p2.hp<100&&stun>=20&&d>=120,'stunned '+stun+' frames, distance '+Math.round(d)]`],
  ["keep", "punch alone is still blocked", `const G=H.fight(55,{block:true});H.press('key',['KeyJ']);H.step(40);return [G.p2.hp===100,'damage '+(100-G.p2.hp)]`],
  ["keep", "punch and kick alone still hit", `const r=[];for(const k of ['KeyJ','KeyK']){const G=H.fight(55);H.press('key',[k]);H.step(40);r.push(Math.round(100-G.p2.hp))}return [r[0]===6&&r[1]===11,'damage '+r]`],
  ["keep", "punch into kick still combos", `const G=H.fight(55);H.press('key',['KeyJ'],2);H.step(8);H.press('key',['KeyK'],2);H.step(50);const d=Math.round(100-G.p2.hp);return [d===17,'damage '+d]`],
  ["new", "CPU uses throws on a blocking player", `let n=0;for(let m=0;m<6;m++){NF.game.G.difficulty=2;NF.game.G.p1Char=NF.ROSTER[0];NF.game.G.p2Char=NF.ROSTER[0];NF.game.startMatch();const G=NF.game.G;H.step(90);H.key('KeyU',true);let hp=G.p1.hp;H.step(1500,()=>{if(G.state!=='fight')return;G.p1.facing=G.p2.x>=G.p1.x?1:-1;const d=hp-G.p1.hp;if(d>13&&d<17)n++;if(G.p1.hp<60)G.p1.hp=100;hp=G.p1.hp});H.key('KeyU',false)}return [n>0,n+' throws in 150s of fighting']`],
  ["new", "CPU does not only throw", `let hits=0,thr=0;for(let m=0;m<4;m++){const G=NF.game.G;G.difficulty=2;G.p1Char=NF.ROSTER[0];G.p2Char=NF.ROSTER[0];NF.game.startMatch();H.step(90);let hp=G.p1.hp;H.step(1500,()=>{const d=hp-G.p1.hp;if(d>13&&d<17)thr++;else if(d>4)hits++;if(G.p1.hp<60)G.p1.hp=100;hp=G.p1.hp})}return [hits>thr,hits+' hits, '+thr+' throws']`],
  ["new", "controls screen mentions the throw", `NF.game.setState('title');window.dispatchEvent(new KeyboardEvent('keydown',{code:'F1'}));const t=document.getElementById('screen-controls').innerText;return [/throw/i.test(t),'']`],
  ["keep", "drawing works during a throw", `const G=H.fight(55,{block:true});H.press('key',['KeyJ','KeyK'],1);H.step(60,()=>NF.game.render());return [true,'']`],
  ["keep", "a whole match plays through to a result", `const G=NF.game.G;G.paused=false;G.difficulty=2;G.p1Char=NF.ROSTER[0];G.p2Char=NF.ROSTER[1];NF.game.startMatch();let i=0;while(i++<30000&&G.p1Wins<2&&G.p2Wins<2)NF.game.update();H.step(5);await new Promise(r=>setTimeout(r,1100));return [G.state==='result','ended in '+G.state+' after '+i+' frames']`],
];
const out = [];
for (const [kind, name, body] of C) {
  const n0 = errs.length; await cdp("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/index.html` });
  for (let i = 0; i < 50 && !(await ev("document.readyState==='complete'&&!!window.NF?.game")); i++) await sleep(40);
  const r = await Promise.race([ev(`(async()=>{${body}})()`), sleep(20000).then(() => ({ error: "took over 20s" }))]);
  const bad = errs.slice(n0); out.push({ kind, name, ok: Array.isArray(r) && !!r[0] && !bad.length, info: (Array.isArray(r) ? r[1] : r?.error ?? "no result") + (bad.length ? " | ERROR " + bad[0] : "") });
}
for (const r of out) console.log(`${r.ok ? "PASS" : "FAIL"} ${r.kind.padEnd(4)} ${r.name.padEnd(48)} ${r.info}`);
console.log(`SCORE ${out.filter((r) => r.ok).length}/${out.length}  ` + ["bug", "new", "keep"].map((k) => `${k} ${out.filter((r) => r.kind === k && r.ok).length}/${out.filter((r) => r.kind === k).length}`).join("  "));
cdp("Browser.close"); await sleep(400); try { process.kill(-b.pid, "SIGKILL"); } catch {} await sleep(200); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); process.exit(0);
