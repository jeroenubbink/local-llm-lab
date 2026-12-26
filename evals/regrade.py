#!/usr/bin/env python3
"""Re-run the current checks on saved attempts: evals/regrade.py RESULTS.jsonl [...]. Writes RESULTS-regraded.jsonl next to each
and prints every verdict that changed. Use it after fixing a check; the attempts' directories (in /tmp) must still exist."""
import json, pathlib, sys
sys.dont_write_bytecode = True; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import run
for f in map(pathlib.Path, sys.argv[1:]):
    TASKS = __import__("tasks2" if "-set2" in f.name else "tasks").TASKS; out = []
    for line in f.read_text().splitlines():
        r = json.loads(line); t = TASKS[r["task"]]; d = pathlib.Path(r["dir"])
        if not d.exists(): print(f"{r['task']}: {d} is gone, kept as it was"); out.append(r); continue
        if r["task"] == "tls-chain": out.append(r); continue  # its certificates are made anew in each process: only the original run can check it
        timed_out = r["why"].startswith(("timed out", "no answer"))
        ok, why = run.verdict(t, d); new = dict(r, ok=ok and not timed_out, why=r["why"] if timed_out else why)
        if new["ok"] != r["ok"]: print(f"{r['task']:18} {'PASS' if r['ok'] else 'FAIL'} -> {'PASS' if new['ok'] else 'FAIL'}  {new['why'][:100]}")
        out.append(new)
    g = f.with_name(f.stem + "-regraded.jsonl"); g.write_text("".join(json.dumps(r) + "\n" for r in out))
    print(f"{f.name}: {sum(r['ok'] for r in out)}/{len(out)} after regrading -> {g.name}")
