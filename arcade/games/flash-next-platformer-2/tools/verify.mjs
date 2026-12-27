#!/usr/bin/env node
/* tools/verify.mjs — dev harness for EMBERLING (not part of the game).
   Same idea as the browser-check skill, but it screenshots the CANVAS ITSELF
   (exact pixels), injects a virtual 8BitDo pad, and can run a play bot that
   drives the real input layer so levels get actually walked through.

   usage:
     node tools/verify.mjs <url|file.html> [steps...]
   steps:
     wait:<ms>  key:<Code>[:<hold>]  pad:<button>[:<hold>]  padaxis:<x>,<y>
     eval:<expr>  shot:<name>  bot:<frames>[:<god>]  botstop
   Everything else behaves like browser-check (collects JS errors / 404s).
*/
import { spawn } from "node:child_process";
import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path";

const argv = process.argv.slice(2);
const target = argv.shift();
if (!target) { console.error("usage: verify.mjs <file.html|url> [steps...]"); process.exit(2); }
const OUT = process.env.SHOTS || path.join("tools", "shots");
fs.mkdirSync(OUT, { recursive: true });
const bin = ["/usr/bin/brave-browser", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
if (!bin) { console.error("No Chromium-based browser found"); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ember-verify-"));
let url = target, server;
const finish = async (code) => {
  server?.close(); closeBrowser?.(); await sleep(300);
  try { process.kill(-browser.pid, "SIGKILL"); } catch { }
  await sleep(150); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch { }
  process.exit(code);
};
const TIMEOUT = +(process.env.VERIFY_TIMEOUT || 240);
setTimeout(() => { console.log("TIMEOUT after " + TIMEOUT + "s"); finish(1); }, TIMEOUT * 1000);

if (/^https?:/.test(target) || /^file:/.test(target)) url = target;
else {
  const file = path.resolve(target), root = path.dirname(file);
  if (!fs.existsSync(file)) { console.error("No such file: " + file); process.exit(2); }
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
  server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(path.basename(file))}`;
}

const browser = spawn(bin, ["--headless=new", "--no-sandbox", "--mute-audio", "--no-first-run", "--disable-gpu",
  "--window-size=1100,700", `--user-data-dir=${tmp}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore", detached: true });
let port; for (let i = 0; i < 90 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(tmp, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch { } }
if (!port) { console.error("Browser did not start"); process.exit(2); }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = {}, problems = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) return pending[d.id]?.(d.result ?? {});
  if (d.method === "Runtime.exceptionThrown") { const e = p.exceptionDetails; problems.push(`JS ERROR ${e.exception?.description?.split("\n").slice(0, 3).join(" | ") ?? e.text}`); }
  if (d.method === "Runtime.consoleAPICalled" && p.type === "error") problems.push("CONSOLE ERROR " + p.args.map((a) => a.value ?? a.description).join(" "));
  if (d.method === "Network.responseReceived" && p.response.status >= 400 && !p.response.url.endsWith("/favicon.ico")) problems.push(`HTTP ${p.response.status} ${p.response.url}`);
};
const cdp = (method, params = {}) => new Promise((r) => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, timeout: 600000 });
  if (r.exceptionDetails) return "EVAL ERROR " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
const closeBrowser = () => cdp("Browser.close");
for (const d of ["Runtime", "Page", "Network"]) await cdp(d + ".enable");

/* virtual standard-mapping gamepad + the in-page play bot */
await cdp("Page.addScriptToEvaluateOnNewDocument", {
  source: `(()=>{
  const pad={index:0,id:"8BitDo Ultimate 2 Wireless (XInput)","mapping":"standard",connected:true,axes:[0,0,0,0],timestamp:0,
    buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};
  let on=false;
  navigator.getGamepads=()=>on?[pad,null,null,null]:[null,null,null,null];
  window.__pad=(i,v)=>{ if(!on){on=true; const e=new Event("gamepadconnected"); e.gamepad=pad; window.dispatchEvent(e);}
    pad.buttons[i]={pressed:!!v,touched:!!v,value:v?1:0}; pad.timestamp=performance.now(); };
  window.__padaxis=(x,y)=>{ if(!on){on=true;const e=new Event("gamepadconnected");e.gamepad=pad;window.dispatchEvent(e);}
    pad.axes[0]=x; pad.axes[1]=y; pad.timestamp=performance.now(); };
  window.__unpad=()=>{on=false; pad.connected=false;};

  /* --- play bot: drives PL.input.keys exactly like a human pressing keys --- */
  const K={};
  function set(k,v){ K[k]=v; Object.assign(window.EMBERLING.input.keys,K); }
  function clr(){ Object.keys(K).forEach(k=>K[k]=false); Object.keys(window.EMBERLING.input.keys).forEach(k=>window.EMBERLING.input.keys[k]=false); }
  const rf=()=>new Promise(r=>requestAnimationFrame(()=>r()));
  window.__bot=async function(frames,opts){
    opts=opts||{};
    const g=window.EMBERLING.game;
    if(opts.god) g.lives=999;
    const log=[]; let lastState=g.state, stuck=0, best=0, jumpT=0, dir=1, t=0, lastX=0, lastDeaths=g.levelDeaths|0;
    clr();
    for(let f=0; f<frames; f++){
      await rf(); t++;
      const p=g.player, W=g.W;
      if(g.state!==lastState){ log.push(t+':'+g.state); lastState=g.state; }
      if(!p||!W||g.state!=="play"){
        if(t%14===0){ clr(); set("Space",true); } else if(t%14===3) set("Space",false);
        continue;
      }
      if(p.dead){ clr(); continue; }
      const cx=p.centerX();
      const tx=Math.floor(cx/16), ty=Math.floor((p.y+6)/16), fy=Math.floor((p.y+p.h-1)/16);
      const dyn=W.dyn();
      const sol=(x,y)=> W.isSolid(x,y) || W.tile(x,y)==='=' || dyn.some(s=> x*16+8>s.x && x*16+8<s.x+s.w && y*16+8>s.y && y*16+8<s.y+s.h);
      const sup=(x,y)=> sol(x,y) && !W.isHazard(x,y);
      const water=W.inWater(p.x+1,p.y+6)||W.inWater(p.x+p.w-1,p.y+p.h-1);
      const want={l:false,r:false,j:false,d:false};
      want[dir>0?"r":"l"]=true;

      /* boss: chase it, hop at it, dash through it, dodge the dive */
      const boss=W.boss && W.boss.hp>0 && !W.boss.dead ? W.boss : null;
      if(boss && g.bossActive){
        const bcx=boss.x+boss.w/2, bcy=boss.y+boss.h/2;
        const dx=bcx-cx, dy=bcy-(p.y+p.h/2), adx=Math.abs(dx), ady=Math.abs(dy);
        want.r=dx>10; want.l=dx<-10;
        if(adx<40){ want.r=want.l=false; }
        if(adx<140 && ady<180){
          if(boss.y<p.y-14) want.j=true;
          if(!p.onGround && p.can(2) && p.jumps<2 && boss.y<p.y+12) want.j=true;
          if(adx<150 && ady<84 && p.dashCd<=0 && p.dashT<=0) want.d=true;
        }
        if(boss.state==='dive' && adx<170 && dy>4){ want.r=want.l=false; want[dx>0?'l':'r']=true; }
        if(!p.onGround && p.vy>1.2 && adx<48 && boss.y>p.y+6 && boss.y-p.y<70) want.j=false;
      }

      /* water: bob up and paddle sideways */
      if(water){ want.j=(t%3)!==2; if((p.breath|0)<70) want.j=true; }

      /* read the ground ahead */
      const ahead=d=>dir>0?tx+d:tx-d;
      let wall=false, ceil=sol(ahead(1),ty-2);
      for(let dy=0;dy<=1;dy++) if(sol(ahead(1),ty-dy)) wall=true;
      let pitD=0, landD=0;
      for(let d=1; d<=7; d++){ const c=ahead(d); let found=-1;
        for(let dy=0; dy<=7; dy++){ if(sup(c,fy+dy)){ found=dy; break; } }
        if(found<0){ if(!pitD) pitD=d; }
        else if(pitD && !landD) landD=d;
      }
      let hazD=0;
      for(let d=1; d<=4; d++){ const c=ahead(d);
        for(let dy=-1; dy<=2; dy++) if(W.isHazard(c,fy+dy)){ if(!hazD) hazD=d; } }
      let mob=null, mobD=99;
      for(const e of W.ents){ if(!e||e.got||e.dead) continue;
        if(e.kind!=="rind"&&e.kind!=="bat"&&e.kind!=="burr"&&e.kind!=="drone"&&e.kind!=="bell") continue;
        const dx=(e.x+(e.w||16)/2)-cx;
        if(dx>6&&dx<56&&Math.abs((e.y+(e.h||16)/2)-(p.y+6))<26&&dx<mobD){ mob=e; mobD=dx; } }

      if(!water){
        if(pitD){
          const lipX=ahead(pitD)*16;
          const slack=dir>0?(lipX-(p.x+p.w)):(p.x-(lipX+16));
          const far=landD?(landD-pitD):99;
          if(slack<20 && (p.onGround||p.coyote>0)) want.j=true;
          if(!p.onGround && p.vy>0.4 && far>=3 && p.can(2) && p.jumps<2) want.j=true;
          if(!p.onGround && far>=3 && p.can(3) && p.dashCd<=0 && p.dashT<=0) want.d=true;
        }
        if(wall && p.onGround && !ceil) want.j=true;
        if(wall && !p.onGround && p.can(2) && p.jumps<2 && p.vy>-1) want.j=true;
        if(hazD && hazD<=2 && p.onGround) want.j=true;
        if(mob && p.onGround && mobD<46) want.j=true;
        if(!p.onGround && p.vy>2.2 && wall && p.can(2) && p.jumps<2) want.j=true;
      }

      /* stuck: wait for a lift, then shuffle, then turn around */
      if(Math.abs(p.x-lastX)<0.3) stuck++; else stuck=0;
      lastX=p.x;
      if(stuck>40 && p.onGround && !wall && !mob) want.r=want.l=false;
      if(stuck>95){ want.j=true; if(p.can(3)) want.d=true; }
      if(stuck>200){ if(opts.fr){ dir=1; stuck=60; } else { dir=-dir; stuck=0; } }
      if(p.x>best) best=p.x;

      clr();
      set("ArrowRight",want.r); set("ArrowLeft",want.l); set("ArrowDown",opts.drop===true);
      if(want.j){ set("Space",true); jumpT=16; } else if(jumpT>0){ set("Space",true); jumpT--; }
      if(want.d) set("KeyX",true);
      if(f%600===0) log.push("f"+f+" x"+Math.round(p.x)+" y"+Math.round(p.y)+" lv"+g.lives+" d"+g.levelDeaths);
      if(opts.stopAt&&p.x>opts.stopAt){ log.push("reached "+Math.round(p.x)); break; }
    }
    clr();
    return {frames:t, bestX:Math.round(best), state:g.state, level:(g.levelIndex|0)+1, lives:g.lives, deaths:g.levelDeaths, motes:g.W?g.W.motes:-1, log:log.slice(0,44)};
  };
})()`
});
await cdp("Page.navigate", { url }); await sleep(1400);

async function shot(name) {
  const data = await evaluate(`(function(){var c=document.getElementById('game');var s=3;var o=document.createElement('canvas');o.width=c.width*s;o.height=c.height*s;var x=o.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(c,0,0,c.width*s,c.height*s);return o.toDataURL('image/png');})()`);
  if (typeof data !== "string" || !data.startsWith("data:image/png")) { console.log("shot failed: " + data); return; }
  const f = path.join(OUT, String(name).replace(/[^\w.-]/g, "_") + ".png");
  fs.writeFileSync(f, Buffer.from(data.split(",")[1], "base64"));
  console.log("shot " + f);
}

for (const step of argv) {
  const [, kind, arg = ""] = step.match(/^(\w+):?([\s\S]*)$/) ?? [];
  if (kind === "wait") await sleep(+arg);
  else if (kind === "eval") console.log(`eval ${arg.slice(0, 60)} =>`, JSON.stringify(await evaluate(arg)));
  else if (kind === "shot") await shot(arg || "shot");
  else if (kind === "key" || kind === "pad") {
    const [what, hold = "100"] = arg.split(":");
    if (kind === "key") {
      const key = what.replace(/^(Key|Digit)/, "").replace(/^Space$/, " "), k = { code: what, key: /^Key/.test(what) ? key.toLowerCase() : key };
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...k }); await sleep(+hold);
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...k });
    } else {
      await evaluate(`__pad(${+what},true)`); await sleep(+hold); await evaluate(`__pad(${+what},false)`);
    }
    await sleep(80);
  } else if (kind === "padaxis") {
    const [x, y] = arg.split(",").map(Number);
    await evaluate(`__padaxis(${x},${y})`);
  } else if (kind === "goto") {
    // goto:N  — jump straight to level N (1-based) with the abilities it should have
    const n = (+arg || 1) - 1;
    const r = await evaluate(`(()=>{const g=EMBERLING.game;
      g.abi=${n}; for(let i=0;i<4;i++) g.got[i]=i<${n};
      g.lives=Math.max(g.lives,3); g.beginLevel(${n});
      return 'level '+(g.levelIndex+1)+' state '+g.state+' ability '+g.player.ability;})()`);
    console.log("goto =>", r);
    await sleep(200);
  } else if (kind === "warp") {
    // warp:x,y  — drop the player on top of the tile at column x, row y (dev test aid)
    const [wx, wy] = arg.split(",").map(Number);
    const r = await evaluate(`(()=>{const g=EMBERLING.game,p=g.player;
      if(!p) return 'no player';
      p.reset(${wx} * 16 + 3, ${wy} * 16 + 4, 60);
      g.cam.follow(p.centerX(), p.centerY(), p.w, p.h, true);
      return 'warp ' + Math.round(p.x) + ',' + Math.round(p.y) + ' state ' + g.state;})()`);
    console.log("warp =>", r);
    await sleep(120);
  } else if (kind === "bot") {
    const parts = arg.split(":");
    const frames = +parts[0] || 3000, flags = parts.slice(1).join(",");
    const r = await evaluate(`__bot(${frames}, {god:${/god/.test(flags)}, dj:${!/nodj/.test(flags)}, fr:${/fr/.test(flags)}, drop:${/drop/.test(flags)}})`);
    console.log("BOT " + JSON.stringify(r));
  } else console.log("Unknown step: " + step);
}
console.log("state:", JSON.stringify(await evaluate("({s:EMBERLING.game.state,lvl:EMBERLING.game.levelIndex,abi:EMBERLING.game.abi,score:EMBERLING.game.score,fps:Math.round(EMBERLING.fps)})")));
console.log(problems.length ? `${problems.length} PROBLEM(S)\n` + [...new Set(problems)].slice(0, 25).join("\n") : "no errors, no missing files");
await finish(problems.length ? 1 : 0);
