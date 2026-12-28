#!/usr/bin/env node
// Extended tester (check.mjs is the simple reference one). Same steps as check.mjs, plus:
//   axis:I,V        set gamepad axis I to V          down:CODE / up:CODE   hold / release a key
//   js:FILE         evaluate a script file (path)    fps:MS                measure frame times over MS milliseconds
//   With TOUCH=1 the page is a phone or tablet (SIZE = its screen in CSS pixels, DPR = pixels per CSS pixel, default 2):
//   tap:X,Y[,MS]    one finger down and up           swipe:X,Y,X2,Y2[,MS]  one finger drags from the first to the second point
//   tdown:ID,X,Y / tmove:ID,X,Y[,MS] / tup:ID        separate fingers, any number at once
//   shot:NAME       saved in $SHOTS (default: a new temp folder)
// Env: GPU=1 real graphics card, else software WebGL; NOGL=1 no WebGL at all (tests the fallback); SIZE=1920x1080; LIMIT=seconds;
//      PLAIN=1 opens the page as http://game.test, which the browser trusts as little as an address on the home network;
//      INIT=file.js runs that script in the page before anything else;
//      FILE=1 opens the page through file:// (how a player double-clicks it); Q="?a=b" query string
import { spawn } from "node:child_process";
import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path"; import { pathToFileURL } from "node:url";
const [target, ...steps] = process.argv.slice(2), env = process.env;
try { os.setPriority(19); } catch {} // lowest CPU priority, inherited by the browser: the user's own work goes first
// GPU lock: while tools/GPU_BUSY exists the graphics card belongs to someone else; GPU=1 then falls back to software WebGL.
if (env.GPU && fs.existsSync(new URL("./GPU_BUSY", import.meta.url))) { console.log("GPU_BUSY: the graphics card is in use by the user, running on software WebGL instead (fps numbers mean nothing)"); delete env.GPU; }
if (!target) { console.error("usage: play.mjs <file.html> [steps...]"); process.exit(2); }
const bin = ["/usr/bin/brave-browser", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "browser-play-"));
const shots = env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "shots-")); fs.mkdirSync(shots, { recursive: true });
let server, browser;
const finish = async (code) => { server?.close(); try { process.kill(-browser.pid, "SIGKILL"); } catch {} await sleep(150); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch {} process.exit(code); };
setTimeout(() => { console.log("TIMEOUT"); finish(1); }, (+env.LIMIT || 120) * 1000);
const file = path.resolve(target), root = path.dirname(file); let url;
if (env.FILE) url = pathToFileURL(file).href + (env.Q ?? "");
else {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
  server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(r); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); url = `http://${env.PLAIN ? "game.test" : "127.0.0.1"}:${server.address().port}/${encodeURIComponent(path.basename(file))}${env.Q ?? ""}`;
}
const gl = env.NOGL ? ["--disable-gpu"] : env.GPU ? ["--use-gl=angle", "--use-angle=default", "--ignore-gpu-blocklist"] : ["--disable-gpu", "--enable-unsafe-swiftshader"];
browser = spawn(bin, ["--headless=new", ...gl, "--mute-audio", "--no-first-run", ...(env.PLAIN ? ["--host-resolver-rules=MAP game.test 127.0.0.1"] : []), `--window-size=${(env.SIZE ?? "1920x1080").replace("x", ",")}`, `--user-data-dir=${tmp}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore", detached: true });
let port; for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(tmp, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
if (!port) { console.error("Browser did not start"); await finish(2); }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = {}, problems = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data), p = d.params; if (d.id) return pending[d.id]?.(d.result ?? { error: d.error });
  if (d.method === "Runtime.exceptionThrown") { const e = p.exceptionDetails; problems.push(`JS ERROR ${e.exception?.description?.split("\n").slice(0, 3).join(" ") ?? e.text} (${(e.url ?? "").split("/").pop()}:${e.lineNumber + 1})`); }
  if (d.method === "Runtime.consoleAPICalled") { const t = p.args.map((a) => a.value ?? a.description).join(" "); if (p.type === "error") problems.push("CONSOLE ERROR " + t); else if (env.VERBOSE) console.log(`[${p.type}]`, t); }
  if (d.method === "Log.entryAdded" && p.entry.level === "error" && !/favicon/.test(p.entry.url ?? "")) problems.push("LOG " + p.entry.text + " " + (p.entry.url ?? ""));
  if (d.method === "Network.responseReceived" && p.response.status >= 400 && !p.response.url.endsWith("/favicon.ico")) problems.push(`HTTP ${p.response.status} ${p.response.url}`); };
const cdp = (method, params = {}) => new Promise((r) => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EVAL ERROR " + (r.exceptionDetails.exception?.description ?? "") : r.result?.value; };
for (const d of ["Runtime", "Page", "Network", "Log"]) await cdp(d + ".enable");
const [vw, vh] = (env.SIZE ?? "1920x1080").split("x").map(Number); await cdp("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: 1, mobile: false });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const pad={index:0,id:"Simulated Controller",connected:true,mapping:"standard",axes:[0,0,0,0],timestamp:0,buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};let on=false;const wake=()=>{if(!on){on=true;const e=new Event("gamepadconnected");e.gamepad=pad;window.dispatchEvent(e)}pad.timestamp=performance.now()};navigator.getGamepads=()=>on?[pad,null,null,null]:[null,null,null,null];window.__pad=(i,v)=>{wake();pad.buttons[i]={pressed:v,touched:v,value:+v}};window.__axis=(i,v)=>{wake();pad.axes[i]=v}})()` });
if (env.TOUCH) { const [width, height] = (env.SIZE ?? "844x390").split("x").map(Number); await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: +(env.DPR ?? 2), mobile: true, screenOrientation: width > height ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } }); await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); if (env.SLOW) await cdp("Emulation.setCPUThrottlingRate", { rate: +env.SLOW }); }
if (env.INIT) await cdp("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync(env.INIT, "utf8") });
await cdp("Page.navigate", { url }); await sleep(1200);
const ko = (what) => { const key = what.replace(/^(Key|Digit)/, "").replace(/^Space$/, " "); return { code: what, key: /^Key/.test(what) ? key.toLowerCase() : key }; };
const fingers = new Map(), pts = () => [...fingers].map(([id, [x, y]]) => ({ id, x, y, radiusX: 12, radiusY: 12, force: 0.5 }));
const touch = async (id, x, y) => { const type = fingers.has(id) ? "touchMove" : "touchStart"; fingers.set(id, [x, y]); await cdp("Input.dispatchTouchEvent", { type, touchPoints: pts() }); };
const glide = async (id, x, y, ms = 0) => { const [x0, y0] = fingers.get(id), n = Math.max(1, Math.round(ms / 16)); for (let i = 1; i <= n; i++) { await touch(id, x0 + ((x - x0) * i) / n, y0 + ((y - y0) * i) / n); if (ms) await sleep(12); } };
const lift = async (id) => { const p = pts().filter((q) => q.id === id); fingers.delete(id); await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: fingers.size ? p : [] }); };
for (const step of steps) {
  const [, kind, arg = ""] = step.match(/^(\w+):?([\s\S]*)$/) ?? [];
  if (kind === "wait") await sleep(+arg);
  else if (kind === "eval") console.log(`eval ${arg.slice(0, 80)} =>`, JSON.stringify(await evaluate(arg)));
  else if (kind === "js") console.log(`js ${arg} =>`, JSON.stringify(await evaluate(fs.readFileSync(arg, "utf8"))));
  else if (kind === "down") await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...ko(arg) });
  else if (kind === "up") await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...ko(arg) });
  else if (kind === "axis") { const [i, v] = arg.split(","); await evaluate(`__axis(${+i},${+v})`); await sleep(50); }
  else if (kind === "key" || kind === "pad") { const [what, hold = "100"] = arg.split(":"); if (kind === "key") await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...ko(what) }); else await evaluate(`__pad(${+what},true)`); await sleep(+hold); if (kind === "key") await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...ko(what) }); else await evaluate(`__pad(${+what},false)`); await sleep(80); }
  else if (kind === "click") { const [x, y] = arg.split(",").map(Number); for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); await sleep(80); }
  else if (kind === "tap") { const [x, y, ms = 60] = arg.split(",").map(Number); await touch(90, x, y); await sleep(ms); await lift(90); await sleep(80); }
  else if (kind === "swipe") { const [x, y, x2, y2, ms = 120] = arg.split(",").map(Number); await touch(91, x, y); await glide(91, x2, y2, ms); await lift(91); await sleep(30); }
  else if (kind === "tdown" || kind === "tmove") { const [id, x, y, ms] = arg.split(",").map(Number); if (kind === "tdown") await touch(id, x, y); else await glide(id, x, y, ms); }
  else if (kind === "tup") await lift(+arg);
  else if (kind === "fps") console.log("fps", JSON.stringify(await evaluate(`new Promise(r=>{const t=[];let l=performance.now(),e=l+${+arg || 2000};(function f(){requestAnimationFrame(n=>{const w=performance.now();t.push(w-l);l=w;w<e?f():(t.sort((a,b)=>a-b),r({fps:+(1000*t.length/t.reduce((a,b)=>a+b,0)).toFixed(1),median:+t[t.length>>1].toFixed(1),p95:+t[Math.floor(t.length*.95)].toFixed(1),max:+t.at(-1).toFixed(1)}))})})()})`)));
  else if (kind === "shot") { const f = path.join(shots, (arg || "shot").replace(/[^\w-]/g, "_") + ".png"); fs.writeFileSync(f, Buffer.from((await cdp("Page.captureScreenshot")).data, "base64")); console.log("screenshot " + f); }
  else { console.log("Unknown step: " + step); problems.push("bad step " + step); }
}
console.log("visible text:", JSON.stringify(String((await evaluate("document.body.innerText")) ?? "").replace(/\s+/g, " ").slice(0, 400)));
console.log(problems.length ? `${problems.length} PROBLEM(S)\n` + [...new Set(problems)].slice(0, 20).join("\n") : "no errors, no missing files");
await finish(problems.length ? 1 : 0);
