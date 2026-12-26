#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path";
const [target, ...steps] = process.argv.slice(2);
if (!target) { console.error("usage: check.mjs <file.html|url> [steps...]"); process.exit(2); }
const bin = ["/usr/bin/brave-browser", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
if (!bin) { console.error("No Chromium-based browser found"); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "browser-check-"));
const shots = fs.mkdtempSync(path.join(os.tmpdir(), "shots-"));
let url = target, server, browser, closeBrowser;
const finish = async (code) => {
  server?.close(); closeBrowser?.(); await sleep(400);
  try { process.kill(-browser.pid, "SIGKILL"); } catch {}
  await sleep(200); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  process.exit(code);
};
setTimeout(() => { console.log("TIMEOUT after 60s"); finish(1); }, 60000);
if (!/^https?:/.test(target)) {
  const file = path.resolve(target), root = path.dirname(file);
  if (!fs.existsSync(file)) { console.error("No such file: " + file); await finish(2); }
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm" };
  server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(path.basename(file))}`;
}
browser = spawn(bin, ["--headless=new", ...(process.env.BROWSER_CHECK_ARGS?.split(" ") ?? []), "--mute-audio", "--no-first-run", "--disable-gpu", "--window-size=1280,800", `--user-data-dir=${tmp}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore", detached: true });
let port; for (let i = 0; i < 80 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(tmp, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
if (!port) { console.error("Browser did not start"); await finish(2); }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = {}, problems = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) return pending[d.id]?.(d.result ?? {});
  if (d.method === "Runtime.exceptionThrown") { const e = p.exceptionDetails; problems.push(`JS ERROR ${e.exception?.description?.split("\n").slice(0, 2).join(" ") ?? e.text} (${(e.url ?? "").split("/").pop()}:${e.lineNumber + 1})`); }
  if (d.method === "Runtime.consoleAPICalled" && p.type === "error") problems.push("CONSOLE ERROR " + p.args.map((a) => a.value ?? a.description).join(" "));
  if (d.method === "Network.responseReceived" && p.response.status >= 400 && !p.response.url.endsWith("/favicon.ico")) problems.push(`HTTP ${p.response.status} ${p.response.url}`);
};
const cdp = (method, params = {}) => new Promise((r) => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EVAL ERROR " + (r.exceptionDetails.exception?.description ?? "") : r.result?.value; };
closeBrowser = () => cdp("Browser.close");
for (const d of ["Runtime", "Page", "Network"]) await cdp(d + ".enable");
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const pad={index:0,id:"Simulated Controller",connected:true,mapping:"standard",axes:[0,0,0,0],timestamp:0,buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};let on=false;navigator.getGamepads=()=>on?[pad,null,null,null]:[null,null,null,null];window.__pad=(i,v)=>{if(!on){on=true;const e=new Event("gamepadconnected");e.gamepad=pad;window.dispatchEvent(e)}pad.buttons[i]={pressed:v,touched:v,value:+v};pad.timestamp=performance.now()}})()` });
await cdp("Page.navigate", { url }); await sleep(1200);
for (const step of steps) {
  const [, kind, arg = ""] = step.match(/^(\w+):?([\s\S]*)$/) ?? [];
  if (kind === "wait") await sleep(+arg);
  else if (kind === "eval") console.log(`eval ${arg} =>`, JSON.stringify(await evaluate(arg)));
  else if (kind === "key" || kind === "pad") {
    const [what, hold = "100"] = arg.split(":");
    const key = what.replace(/^(Key|Digit)/, "").replace(/^Space$/, " "), k = { code: what, key: /^Key/.test(what) ? key.toLowerCase() : key };
    if (kind === "key") await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...k }); else await evaluate(`__pad(${+what},true)`);
    await sleep(+hold);
    if (kind === "key") await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...k }); else await evaluate(`__pad(${+what},false)`);
    await sleep(100);
  } else if (kind === "click") {
    const [x, y] = arg.split(",").map(Number);
    for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await sleep(100);
  } else if (kind === "shot") {
    const f = path.join(shots, (arg || "shot").replace(/[^\w-]/g, "_") + ".png");
    fs.writeFileSync(f, Buffer.from((await cdp("Page.captureScreenshot")).data, "base64")); console.log("screenshot " + f);
  } else { console.log("Unknown step: " + step); problems.push("bad step " + step); }
}
console.log("visible text:", JSON.stringify(String((await evaluate("document.body.innerText")) ?? "").replace(/\s+/g, " ").slice(0, 600)));
console.log(problems.length ? `${problems.length} PROBLEM(S)\n` + [...new Set(problems)].slice(0, 20).join("\n") : "no errors, no missing files");
await finish(problems.length ? 1 : 0);
