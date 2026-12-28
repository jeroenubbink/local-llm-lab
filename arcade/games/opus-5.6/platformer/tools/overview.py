#!/usr/bin/env python3
"""overview.py levelN.js out.png [scale] [x0 x1 y0 y1]: colour overview of a level map with entities and regions."""
import sys, json, subprocess
from PIL import Image, ImageDraw
f, out = sys.argv[1], sys.argv[2]; s = int(sys.argv[3]) if len(sys.argv) > 3 else 7
js = "globalThis.LS={};require('fs');(0,eval)(require('fs').readFileSync(process.argv[1],'utf8'));console.log(JSON.stringify(LS.Levels.filter(Boolean)[0]))"
L = json.loads(subprocess.check_output(["node", "-e", js, f])); M = L["map"]; H = len(M); W = max(map(len, M))
x0, x1, y0, y1 = (list(map(int, sys.argv[4:8])) if len(sys.argv) > 7 else [0, W, 0, H])
C = {"#": (92, 74, 60), "%": (150, 96, 70), "=": (190, 150, 90), "^": (220, 40, 90), "v": (220, 40, 90), "<": (220, 40, 90), ">": (220, 40, 90), "~": (60, 140, 190), "S": (0, 255, 0), "C": (255, 60, 60), "E": (0, 255, 160), "o": (255, 210, 60), "+": (255, 140, 200), "L": (255, 255, 255), "A": (255, 120, 40), "n": (255, 0, 0), "s": (40, 40, 40), "b": (140, 200, 30), "g": (200, 200, 255), "j": (255, 150, 255), "u": (255, 255, 120), "B": (210, 170, 40), "U": (60, 90, 255), "!": (255, 255, 0)}
im = Image.new("RGB", ((x1 - x0) * s, (y1 - y0) * s), (205, 222, 232)); d = ImageDraw.Draw(im, "RGBA")
RC = {"wind": (120, 220, 255, 70), "water": (40, 120, 190, 110), "current": (0, 255, 220, 80), "dark": (0, 0, 0, 70), "indoor": (120, 80, 40, 50), "camera": (255, 0, 255, 20), "safe": (0, 255, 0, 30)}
for r in L["regions"]:
    b = [(r["x"] - x0) * s, (r["y"] - y0) * s, (r["x"] + r["w"] - x0) * s, (r["y"] + r["h"] - y0) * s]; d.rectangle(b, fill=RC.get(r["type"], (0, 0, 0, 20)), outline=(0, 0, 0, 90))
for y in range(y0, y1):
    for x in range(x0, min(x1, len(M[y]))):
        c = M[y][x]
        if c in C:
            X, Y = (x - x0) * s, (y - y0) * s
            if c in "ongsbju+LSCE!": d.ellipse([X, Y, X + s - 1, Y + s - 1], fill=C[c], outline=(0, 0, 0))
            elif c in "^v<>": d.polygon({"^": [(X, Y + s), (X + s, Y + s), (X + s / 2, Y)], "v": [(X, Y), (X + s, Y), (X + s / 2, Y + s)], "<": [(X + s, Y), (X + s, Y + s), (X, Y + s / 2)], ">": [(X, Y), (X, Y + s), (X + s, Y + s / 2)]}[c], fill=C[c])
            elif c == "=": d.rectangle([X, Y, X + s - 1, Y + s // 3], fill=C[c])
            else: d.rectangle([X, Y, X + s - 1, Y + s - 1], fill=C[c])
for e in L["ents"]:
    X, Y = (e["x"] - x0) * s, (e["y"] - y0) * s
    t = e["type"]; col = {"prop": (70, 120, 90), "sign": (0, 60, 200), "lever": (255, 0, 160), "mill": (120, 0, 160), "gate": (90, 0, 0), "mover": (0, 140, 0)}.get(t, (0, 0, 0))
    if t == "gate": d.rectangle([X, Y - (e.get("h", 3) - 1) * s, X + s, Y + s], fill=col)
    elif t in ("net", "crumble"): d.rectangle([X, Y, X + e["w"] * s, Y + s // 3], fill=(20, 160, 60) if t == "net" else (160, 60, 20))
    elif t == "mover":
        p = [((a - x0) * s + e["w"] * s / 2, (b - y0) * s) for a, b in e["path"]]; d.line(p, fill=(0, 140, 0), width=2); d.rectangle([p[0][0] - e["w"] * s / 2, p[0][1], p[0][0] + e["w"] * s / 2, p[0][1] + s // 2], fill=col)
    elif t == "rod": d.rectangle([X + s * .3, Y - (e.get("h", 6) - 1) * s, X + s * .7, Y + s], fill=(255, 255, 255, 150))
    elif t == "eel":
        dx, dy = {"left": (-1, 0), "right": (1, 0), "up": (0, -1), "down": (0, 1)}[e["dir"]]; d.line([X + s / 2, Y + s / 2, X + s / 2 + dx * e["len"] * s, Y + s / 2 + dy * e["len"] * s], fill=(200, 0, 60), width=3)
    elif t == "airbell": d.ellipse([X - s, Y - s, X + 2 * s, Y + 2 * s], fill=(200, 255, 255, 160), outline=(255, 255, 255))
    else: d.rectangle([X + 1, Y + 1, X + s - 2, Y + s - 2], outline=col, width=2)
    if s >= 10 and t in ("sign", "lever", "mill", "gate", "prop", "boss", "npc"): d.text((X, Y - 9), (e.get("kind") or e.get("id") or e.get("opens") or t)[:9], fill=col)
for x in range((x0 + 9) // 10 * 10, x1, 10): d.line([(x - x0) * s, 0, (x - x0) * s, 4], fill=(0, 0, 0)); d.text(((x - x0) * s + 1, 2), str(x), fill=(0, 0, 0))
for y in range((y0 + 9) // 10 * 10, y1, 10): d.text((1, (y - y0) * s), str(y), fill=(0, 0, 0))
im.save(out); print(out, im.size)
