#!/usr/bin/env python3
"""mkiter.py ROUND: tasks/maze-iter.md + tasks/reviews/MODEL-maze-ROUND.md -> tasks/roundROUND/MODEL-maze-ROUND.md (iteration ROUND-2 of 5)."""
import pathlib, sys
A = pathlib.Path(__file__).resolve().parent.parent; n = int(sys.argv[1]); t = (A / "tasks/maze-iter.md").read_text()
out = A / f"tasks/round{n}"; out.mkdir(exist_ok=True)
for m in ("qwen4", "mistral-nano", "flash-next"):
    rv = (A / f"tasks/reviews/{m}-maze-{n}.md").read_text().strip()
    (out / f"{m}-maze-{n}.md").write_text(t.replace("{N}", str(n - 2)).replace("{REVIEW}", rv)); print(out / f"{m}-maze-{n}.md")
