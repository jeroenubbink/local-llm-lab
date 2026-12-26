#!/usr/bin/env python3
"""Speed test that works for any OpenAI-compatible server (Basalt, llama.cpp, ...): evals/speed2.py setup [setup...]
Starts each setup's server on its own, streams the same prompts, and measures from the client side:
read speed = prompt tokens / time to first token, write speed = tokens after the first / time after the first.
Results go to evals/results/speed2.txt (one line per setup) and the server log to evals/results/speed2-NAME.log."""
import glob, json, os, pathlib, signal, subprocess, sys, threading, time, urllib.request

R = pathlib.Path(__file__).resolve().parent.parent
P = 9942
M = pathlib.Path.home() / "ai/llm/models"
B = R / "basalt/src"
BASALT_Q4 = [str(B / "bin/basalt"), "serve", str(M / "Qwen4-35B-A3B-NVFP4.basalt"), "--kv", "int8",
             "--max-context", "131072", "--ple-io", "ram", "--vision", "dynamic", "--host", "127.0.0.1", "--port", str(P)]
def basalt(pack, ctx="131072", *extra):
    return ([str(B / "bin/basalt"), "serve", str(M / pack), "--kv", "int8", "--max-context", ctx, "--vision", "dynamic",
             "--ram-reserve-mib", "16384", "--host", "127.0.0.1", "--port", str(P), *extra], {}, "")
SETUPS = {
    "basalt-mistral-nano": basalt("Mistral-5-Nano-Preview-MXFP4.basalt"),
    "basalt-gemma4-26b": basalt("Gemma-4-26B-A4B-it-NVFP4-F8.basalt", "131072", "--kv", "fp8"),  # int8 not offered for this pack
    "basalt-inkling2": basalt("Inkling-2-Mini-NVFP4-MX8.basalt"),
    "basalt-qwen4": (BASALT_Q4, {}, "qwen4"),
    "basalt-flash": ([str(B / "bin/basalt"), "serve", str(M / "Qwen3.8-FN-UD-IQ4_XS.basalt"), "--kv", "int8", "--max-context",
                      "131072", "--vision", "dynamic", "--ram-reserve-mib", "16384", "--host", "127.0.0.1", "--port", str(P)], {}, ""),
    "basalt-glimmer": ([str(B / "bin/basalt"), "serve", str(M / "Muse-Glimmer-1.5-30B-STQ-3.00bpw-Attn3.50.basalt"), "--kv", "int8",
                        "--max-context", "32768", "--vram-reserve-mib", "192", "--vision", "dynamic", "--host", "127.0.0.1", "--port", str(P)], {}, ""),
    "basalt-qwen4-kv16": (BASALT_Q4[:3] + ["--kv", "fp16"] + BASALT_Q4[5:], {}, "qwen4"),
}
SAMPLING = dict(temperature=1.0, top_p=0.95, top_k=20, min_p=0.0)  # the Qwen4 model card's, sent to every server


def gpu_mib():
    out = subprocess.run(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], capture_output=True, text=True).stdout
    return int(out.split()[0])


def ask(model, msg, n):
    body = dict(model=model, messages=[dict(role="user", content=msg)], max_tokens=n, stream=True, seed=1,
                stream_options=dict(include_usage=True), cache_prompt=False, **SAMPLING)
    req = urllib.request.Request(f"http://127.0.0.1:{P}/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    t0 = time.monotonic(); first = last = None; usage = None; chunks = 0
    with urllib.request.urlopen(req, timeout=1800) as r:
        for line in r:
            line = line.strip()
            if not line.startswith(b"data:") or line == b"data: [DONE]":
                continue
            d = json.loads(line[5:])
            usage = d.get("usage") or usage
            for c in d.get("choices") or []:
                delta = c.get("delta") or {}
                if delta.get("content") or delta.get("reasoning_content") or delta.get("reasoning"):
                    last = time.monotonic(); first = first or last; chunks += 1
    if not usage or first is None:
        raise RuntimeError(f"no usage or no text in the reply (chunks={chunks})")
    gen = usage["completion_tokens"]
    return dict(prompt=usage["prompt_tokens"], gen=gen, read=usage["prompt_tokens"] / (first - t0),
                write=(gen - 1) / (last - first) if last > first else 0.0)


def main():
    code = "\n".join(pathlib.Path(f).read_text(errors="replace") for f in sorted(glob.glob("/usr/lib/python3*/[a-h]*.py")))[:75000]
    for name in sys.argv[1:]:
        cmd, env, model = SETUPS[name]
        log = open(R / f"evals/results/speed2-{name}.log", "w"); t0 = time.monotonic(); peak = [0]; stop = threading.Event()
        p = subprocess.Popen(cmd, stdout=log, stderr=log, env=dict(os.environ, **env), start_new_session=True, cwd=cmd[0].rsplit("/", 2)[0])
        def watch():
            while not stop.wait(0.5):
                peak[0] = max(peak[0], gpu_mib())
        threading.Thread(target=watch, daemon=True).start()
        try:
            while True:
                if p.poll() is not None: raise RuntimeError(f"server exited {p.returncode}")
                if time.monotonic() - t0 > 900: raise RuntimeError("not ready in 900s")
                try:
                    urllib.request.urlopen(f"http://127.0.0.1:{P}/health", timeout=2); break  # any 200: the server answers
                except OSError: pass
                time.sleep(1)
            model = json.load(urllib.request.urlopen(f"http://127.0.0.1:{P}/v1/models", timeout=10))["data"][0]["id"]
            ask(model, "Say hi.", 30)  # warm-up (Basalt may load the model on the first request)
            load = time.monotonic() - t0
            g = [ask(model, q, 500) for q in ("Write a Python class for an LRU cache with TTL, with tests.",
                                              "Explain step by step how to harden sshd on Ubuntu, with the config.")]
            big = ask(model, code + "\n\nList the three riskiest functions above and why.", 200)
            rss = sum(int(next(l for l in open(f"/proc/{pid}/status") if l.startswith("VmRSS")).split()[1])
                      for pid in [int(x) for x in subprocess.run(["pgrep", "-g", str(p.pid)], capture_output=True, text=True).stdout.split()]
                      if os.path.exists(f"/proc/{pid}")) / 1e6
            line = (f"{name:20} ready {load:4.0f}s | write {g[0]['write']:5.1f} {g[1]['write']:5.1f} t/s | read {big['prompt']} tok at "
                    f"{big['read']:6.0f} t/s, then write {big['write']:5.1f} | GPU peak {peak[0]} MiB, RAM {rss:.0f} GB")
        except Exception as e:
            line = f"{name:20} FAILED {type(e).__name__}: {e}"
        finally:
            stop.set()
            if p.poll() is None: os.killpg(p.pid, signal.SIGTERM)
            try: p.wait(60)
            except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); p.wait()
        print(line, flush=True)
        with open(R / "evals/results/speed2.txt", "a") as f: f.write(time.strftime("%F %T ") + line + "\n")


if __name__ == "__main__":
    main()
