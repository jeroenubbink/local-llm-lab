#!/usr/bin/env python3
"""Run the task set:  evals/run.py [--set 2] [--model ID] [--tasks a,b] [--repeat N]   Check the checks:  evals/run.py [--set 2] --selftest"""
import argparse, concurrent.futures, datetime, json, os, pathlib, shutil, signal, subprocess, sys, tempfile, time
sys.dont_write_bytecode = True
HERE = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
from tasks import TASKS  # set 1; __main__ switches to set 2 with --set 2
def setup(t, extra=None):
    d = pathlib.Path(tempfile.mkdtemp(prefix="eval-"))
    def write(files):
        for f, c in files.items(): (d / f).parent.mkdir(parents=True, exist_ok=True); (d / f).write_text(c)
    write(t["files"])
    if t.get("init"): t["init"](d)  # e.g. a git history or a database, built before any answer is written
    write(extra or {})
    return d
def verdict(t, d):
    try: t["check"](d); return True, ""
    except Exception as e: return False, f"{type(e).__name__}: {e}"[:200]
def selftest(n):
    t = TASKS[n]; out = []
    for extra in (None, t["ref"]):
        d = setup(t, extra); out.append(verdict(t, d)); shutil.rmtree(d)
    return n, out
def attempt(n, model, limit):
    t = TASKS[n]; d = setup(t); t0 = time.time(); tokens = calls = 0; note = ""
    try:
        # own process group, so whatever the model started (a test server, a slow script) is killed with it
        p = subprocess.Popen([str(HERE.parent / "qwen"), "-p", "--mode", "json", "--no-session", "--model", model, t["prompt"]], cwd=d, stdin=subprocess.DEVNULL,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True)
        try: out, err = p.communicate(timeout=limit)
        finally:
            try: os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError: pass
        p.stdout, p.stderr = out, err
        for line in p.stdout.splitlines():
            try: e = json.loads(line)
            except ValueError: continue
            m = e.get("message", {})
            if e.get("type") == "message_end" and m.get("role") == "assistant": calls += 1; tokens += m.get("usage", {}).get("output", 0)
        if not calls: note = "no answer: " + p.stderr[-150:]
    except subprocess.TimeoutExpired: note = f"timed out after {limit}s"; p.communicate()
    secs = time.time() - t0; ok, why = verdict(t, d)
    return dict(task=n, kind=t["kind"], model=model, ok=ok and not note, why=note or why, seconds=round(secs, 1), output_tokens=tokens, turns=calls, dir=str(d))
if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--model", default="basalt/qwen4"); a.add_argument("--tasks"); a.add_argument("--repeat", type=int, default=1); a.add_argument("--limit", type=int, default=600); a.add_argument("--selftest", action="store_true"); a.add_argument("--set", choices=["1", "2"], default="1"); o = a.parse_args()
    if o.set == "2": from tasks2 import TASKS
    names = o.tasks.split(",") if o.tasks else list(TASKS)
    if o.selftest:
        bad = 0
        with concurrent.futures.ThreadPoolExecutor(4) as ex:
            for n, (start, ref) in ex.map(selftest, names):
                good = not start[0] and ref[0]; bad += not good
                print(f"{'ok ' if good else 'BAD'} {n:15} start: {'PASSES' if start[0] else 'fails (' + start[1][:70] + ')'} | reference: {'passes' if ref[0] else 'FAILS ' + ref[1]}")
        sys.exit(bool(bad))
    (HERE / "results").mkdir(exist_ok=True); log = HERE / "results" / f"{datetime.datetime.now():%Y%m%d-%H%M%S}{'-set2' if o.set == '2' else ''}.jsonl"; rs = []
    for _ in range(o.repeat):
        for n in names:  # one at a time: the server has one slot
            r = attempt(n, o.model, o.limit); rs.append(r)
            with log.open("a") as f: f.write(json.dumps(r) + "\n")
            print(f"{'PASS' if r['ok'] else 'FAIL'} {n:15} {r['seconds']:6.1f}s {r['output_tokens']:6} tokens {r['turns']:3} turns  {r['why']}", flush=True)
    print(f"\n{sum(r['ok'] for r in rs)}/{len(rs)} passed, {sum(r['seconds'] for r in rs):.0f}s. Saved to {log}")
