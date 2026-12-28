#!/usr/bin/env node
// Frame pacing in Firefox (through geckodriver). node tools/firefox.mjs <file.html> [steps...]
//   steps: wait:MS  eval:EXPR  js:FILE  shot:NAME  pace:MS (frame times over MS, plus how evenly the platformer's camera moves)
//          hitch:MS (platformer with &bot=1: every late frame until the level ends, where and why)
// Env: Q="?a=b" query string, SIZE=1920x1080, SHOTS=dir, SHOW=1 a real window (default headless), FILE=1 open through file:// like a double click,
//      RFP=1 like LibreWolf / "resist fingerprinting" (coarse clock), NOWEBGL=1 no WebGL, PREFS='{"name":value}'
import { spawn } from "node:child_process"; import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import os from "node:os";
const [target, ...steps] = process.argv.slice(2), env = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = path.resolve(target), root = path.dirname(file), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(r); });
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const url = env.FILE ? `file://${file}${env.Q ?? ""}` : `http://127.0.0.1:${server.address().port}/${path.basename(file)}${env.Q ?? ""}`;
const port = 4500 + (process.pid % 900), drv = spawn("geckodriver", ["--port", String(port), "--log", "fatal"], { stdio: ["ignore", "ignore", "inherit"], detached: true }); let sid = null;
const wd = async (method, p, body) => { const r = await (await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).json(); if (r.value?.error) throw new Error(r.value.error + ": " + r.value.message.slice(0, 300)); return r.value; };
const finish = async (c) => { try { if (sid) await wd("DELETE", `/session/${sid}`); } catch {} try { process.kill(-drv.pid, "SIGTERM"); } catch {} server.close(); process.exit(c); };
setTimeout(() => { console.log("TIMEOUT"); finish(1); }, (+env.LIMIT || 180) * 1000);
for (let i = 0; i < 80; i++) { try { await wd("GET", "/status"); break; } catch { await sleep(100); } }
const [w, h] = (env.SIZE ?? "1920x1080").split("x").map(Number);
const prefs = { "media.volume_scale": "0.0", "datareporting.policy.dataSubmissionEnabled": false, "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, ...(env.RFP ? { "privacy.resistFingerprinting": true, "privacy.resistFingerprinting.letterboxing": false } : {}), ...(env.NOWEBGL ? { "webgl.disabled": true } : {}), ...JSON.parse(env.PREFS ?? "{}") };
try {
  const s = await wd("POST", "/session", { capabilities: { alwaysMatch: { "moz:firefoxOptions": { args: [...(env.SHOW ? [] : ["-headless"]), `--width=${w}`, `--height=${h + 85}`], prefs } } } }); sid = s.sessionId; const B = `/session/${sid}`;
  await wd("POST", `${B}/timeouts`, { script: 600000, pageLoad: 60000 });
  const run = async (code) => wd("POST", `${B}/execute/async`, { script: `const done=arguments[0];Promise.resolve().then(async()=>{return (${code})}).then(done,e=>done("ERROR "+e+" "+(e&&e.stack||"")));`, args: [] });
  await wd("POST", `${B}/url`, { url }); await sleep(800);
  await run(`(window.__err=[],addEventListener("error",e=>__err.push(e.message+" "+e.lineno)),1)`);
  for (const step of steps) {
    const [, kind, arg = ""] = step.match(/^(\w+):?([\s\S]*)$/);
    if (kind === "wait") await sleep(+arg);
    else if (kind === "eval") console.log(`eval ${arg.slice(0, 70)} =>`, JSON.stringify(await run(arg)));
    else if (kind === "js") console.log(`js ${path.basename(arg)} =>`, JSON.stringify(await run(fs.readFileSync(arg, "utf8").trim().replace(/^\/\*[\s\S]*?\*\/\s*/, "").replace(/;\s*$/, ""))));
    else if (kind === "shot") { const f = path.join(env.SHOTS || os.tmpdir(), arg + ".png"); fs.writeFileSync(f, Buffer.from(await wd("GET", `${B}/screenshot`), "base64")); console.log("screenshot " + f); }
    else if (kind === "pace") console.log("pace", JSON.stringify(await run(`(${fs.readFileSync(new URL("./pace.js", import.meta.url), "utf8")})(${+arg || 4000})`)));
    else if (kind === "hitch") { const r = await run(`(${fs.readFileSync(new URL("./hitch.js", import.meta.url), "utf8").replace(/^\/\*[\s\S]*?\*\/\s*/, "")})(${+arg || 240000})`); console.log("hitch", r.list ? `${r.seconds} s, ${r.frames} frames, late ${r.late}, over 34 ms ${r.over34}\n   ${r.list.join("\n   ")}` : r); }
    else console.log("unknown step " + step);
  }
  const e = await run("window.__err"); console.log(e?.length ? "JS ERRORS " + [...new Set(e)].slice(0, 5).join(" | ") : "no errors"); await finish(e?.length ? 1 : 0);
} catch (e) { console.log("FAILED " + e.message); await finish(1); }
