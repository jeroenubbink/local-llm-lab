#!/usr/bin/env python3
"""mixaudit.py — sample the real rendered frames (tools/shot_audit.mjs) and
report, per grid: luminance of slab walls vs carved corridors vs outside
scene vs dots, dot brightness (max pixel in the tile), and the wall palette
(mean RGB + hue) so all six grids' palettes can be compared.
usage: python3 tools/mixaudit.py /tmp/audit"""
import json, sys, math
from PIL import Image

d = sys.argv[1] if len(sys.argv) > 1 else '/tmp/audit'

def st(a): return sum(a) / len(a) if a else float('nan')

def lum(r, g, b):
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def rgb_hsv(r, g, b):
    mx, mn = max(r, g, b), min(r, g, b)
    v = mx / 255.0
    s = 0 if mx == 0 else (mx - mn) / mx
    if mx == mn: h = 0
    elif mx == r: h = 60 * (((g - b) / (mx - mn)) % 6)
    elif mx == g: h = 60 * ((b - r) / (mx - mn) + 2)
    else: h = 60 * ((r - g) / (mx - mn) + 4)
    return h, s, v

for L in range(1, 7):
    im = Image.open(f'{d}/grid{L}.png').convert('RGB')
    px = im.load()
    m = json.load(open(f'{d}/grid{L}.json'))
    C, R, T, MX, MY = m['cols'], m['rows'], m['T'], m['MX'], m['MY']
    pw, ph = im.size
    cv = m.get('cv')  # canvas rect in viewport px: left, top, width, height
    if cv:
        ox, oy, sx, sy = cv[0], cv[1], cv[2] / 1920.0, cv[3] / 1080.0
    else:
        ox = oy = 0.0
        sx, sy = pw / 1920.0, ph / 1080.0
    pen = m.get('pen')  # c0, c1, r0 — the DAEMON CORE plate sits above the pen
    def near_pen(c, r):
        return pen and abs(r - (pen[2] - 1)) <= 0 and abs(c - (pen[0] + pen[1]) / 2) <= 2.5
    px_, py_ = m['player']
    walls, floor, out, dots, dotmax, rgbw = [], [], [], [], [], []

    def peak(cx, cy, rad):
        return max(lum(*px[max(0, min(pw - 1, cx + dx)), max(0, min(ph - 1, cy + dy))])
                   for dx in range(-rad, rad + 1, 4) for dy in range(-rad, rad + 1, 4)) / 255.0

    # the movers must be the brightest things on screen
    plx = int(ox + (MX + m['player'][0] * T + T / 2) * sx)
    ply = int(oy + (MY + m['player'][1] * T + T / 2) * sy)
    player_peak = peak(plx, ply, 20)
    dpeaks = [peak(int(ox + (MX + d[0] * T + T / 2) * sx), int(oy + (MY + d[1] * T + T / 2) * sy), 16)
              for d in m.get('daemons', []) if d[2] != 'dying']
    daemon_peak = st(dpeaks)
    for r in range(R):
        for c in range(C):
            i = r * C + c
            cx = int(ox + (MX + c * T + T / 2) * sx)
            cy = int(oy + (MY + r * T + T / 2) * sy)
            near = abs(c - px_) < 4.5 and abs(r - py_) < 4.5   # skip player light pool
            if m['grid'][i] == 1:
                if m['slab'][i] == 1:
                    if not near:
                        vals = [lum(*px[cx + dx, cy + dy]) for dx in (-12, 0, 12) for dy in (-12, 0, 12)]
                        walls.append(sum(vals) / len(vals) / 255.0)
                        rgbw.append(px[cx, cy])
                elif not near:
                    vals = [lum(*px[cx + dx, cy + dy]) for dx in (-12, 0, 12) for dy in (-12, 0, 12)]
                    out.append(sum(vals) / len(vals) / 255.0)
            else:
                if near or near_pen(c, r): continue
                if m['pellet'][i] == 1:
                    vals = [lum(*px[cx + dx, cy + dy]) for dx in range(-6, 7, 3) for dy in range(-6, 7, 3)]
                    dots.append(sum(vals) / len(vals) / 255.0)
                    mx2 = max(lum(*px[cx + dx, cy + dy]) for dx in range(-16, 17, 4) for dy in range(-16, 17, 4))
                    dotmax.append(mx2 / 255.0)
                    # corridor floor beside the dot (outside the dot's glow radius)
                    fv = [lum(*px[cx + dx, cy + dy]) for dx in (-21, 21) for dy in (-21, 21)]
                    floor.append(sum(fv) / len(fv) / 255.0)
    meanw = (sum(x[0] for x in rgbw) / len(rgbw), sum(x[1] for x in rgbw) / len(rgbw), sum(x[2] for x in rgbw) / len(rgbw))
    h, s, v = rgb_hsv(*[int(x) for x in meanw])
    print(f'grid {L}: wall {st(walls):.3f}  floor(corner) {st(floor):.3f}  outside {st(out):.3f}  '
          f'dot {st(dots):.3f} (peak {st(dotmax):.3f})  player {player_peak:.3f}  daemon {daemon_peak:.3f}  '
          f'dot_peak/wall {st(dotmax)/st(walls):.2f}  '
          f'wall hue {h:5.0f} sat {s:.2f} val {v:.2f}')
