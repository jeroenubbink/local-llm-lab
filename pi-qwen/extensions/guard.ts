/** Catches broken files right after they are written, and asks once for verification before finishing. */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const PROFILE = path.resolve(import.meta.dirname, "..");
const run = promisify(execFile);
const MARKER = /(…|\.{3})\s*\+?\d+\s*(more\s+)?(chars|characters|lines|bytes)\b|\b\d+\s+(chars|characters|lines)\s+(truncated|omitted)/i;
const CODE = /\.(html?|css|[cm]?[jt]sx?|py|sh|json|go|rs|php|rb|c|cpp|h|java|ya?ml|tf)$/i;
const CHECKS: Record<string, (f: string) => [string, string[]]> = {
	".js": (f) => ["node", ["--check", f]],
	".mjs": (f) => ["node", ["--check", f]],
	".cjs": (f) => ["node", ["--check", f]],
	".sh": (f) => ["bash", ["-n", f]],
	".py": (f) => ["python3", ["-I", "-c", "import ast,sys; ast.parse(open(sys.argv[1]).read(), sys.argv[1])", f]],
};

async function inspect(file: string): Promise<string[]> {
	const out: string[] = [];
	const text = await fs.promises.readFile(file, "utf8");
	const bad = text.split("\n").findIndex((l) => MARKER.test(l));
	if (bad >= 0) out.push(`line ${bad + 1} looks like a truncation placeholder instead of real content: ${text.split("\n")[bad].trim().slice(0, 100)}`);
	const ext = path.extname(file).toLowerCase();
	if (ext === ".json") {
		try { JSON.parse(text); } catch (e) { out.push(`invalid JSON: ${(e as Error).message}`); }
	}
	if (ext === ".html" || ext === ".htm") {
		for (const m of text.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)=["']([^"'#?]+)/gi)) {
			if (/^([a-z]+:|\/)/i.test(m[1])) continue;
			if (!fs.existsSync(path.join(path.dirname(file), m[1]))) out.push(`refers to ${m[1]}, which does not exist yet`);
		}
	}
	const check = CHECKS[ext]?.(file);
	if (check) {
		try { await run(check[0], check[1], { timeout: 10000 }); }
		catch (e) { out.push(`syntax check failed: ${String((e as { stderr?: string }).stderr || e).slice(0, 600)}`); }
	}
	return out;
}

export default function (pi: ExtensionAPI) {
	const unverified = new Set<string>();
	let reminded = false;

	// The model once overwrote its own AGENTS.md by mistake, so its profile is read-only to write/edit.
	pi.on("tool_call", async (event, ctx) => {
		if (event.toolName !== "write" && event.toolName !== "edit") return;
		const given = (event.input as { path?: string }).path;
		if (given && path.resolve(ctx.cwd, given).startsWith(PROFILE + path.sep)) {
			return { block: true, reason: `${given} is part of the agent's own configuration and is protected. Did you mean a file in ${ctx.cwd}?` };
		}
	});

	pi.on("input", async () => { reminded = false; });

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName === "bash") { if (!event.isError) unverified.clear(); return; }
		if ((event.toolName !== "write" && event.toolName !== "edit") || event.isError) return;
		const given = (event.input as { path?: string }).path;
		if (!given) return;
		const file = path.resolve(ctx.cwd, given);
		if (CODE.test(file)) unverified.add(given);
		const problems = await inspect(file).catch(() => []);
		if (problems.length) return { content: [...event.content, { type: "text", text: `\nGUARD: problems in ${given}:\n- ${problems.join("\n- ")}` }] };
	});

	pi.on("agent_before_settle", async (event, ctx) => {
		if (reminded) return;
		const branch = ctx.sessionManager.getBranch();
		const last = branch.findLast((e) => e.type === "message" && e.message.role === "assistant");
		if (last?.type !== "message" || last.message.role !== "assistant" || last.message.stopReason !== "stop") return;
		const asks: string[] = [];
		if (unverified.size) asks.push(`You changed ${[...unverified].join(", ")} but ran nothing afterwards. Run it or its tests; for web pages use the browser-check skill. If the user asked you not to run anything, do not: just state that it is untested.`);
		const todo = branch.findLast((e) => e.type === "message" && e.message.role === "toolResult" && e.message.toolName === "todo");
		const open = todo?.type === "message" && todo.message.role === "toolResult"
			? ((todo.message.details as { todos?: { id: number; text: string; done: boolean }[] })?.todos ?? []).filter((t) => !t.done) : [];
		if (open.length) asks.push(`Open todos: ${open.map((t) => `#${t.id} ${t.text}`).join("; ")}. Finish them, or say why they are not needed. If you are waiting for the user, just say so.`);
		if (!asks.length) return;
		reminded = true;
		return { entries: [...event.entries, { type: "custom_message", customType: "guard", content: asks.join("\n"), display: true }], continue: true };
	});
}
