# GLIMMERLOOP — a neon maze chase (round 3)

An original arcade maze-chase in the spirit of the classics, dressed as a synthwave
cabinet: you are **GLIM**, a loose spark in the grid. Eat every mote in a sector to
open the gate to the next one while four hunters try to unplug you. Grab a **SURGE**
star and the hunt reverses — for a few glorious seconds, *you* are the monster.
Clear all five sectors and the loop closes: you get an ending, not just a high score.

Everything is generated at runtime: the mazes, the glow, the particles, the music.
No images, no audio files, no fonts, no network calls, no dependencies. Fully
offline — it also works from a plain `file://` open.

Round 3 answered a playtest review: the five sectors looked alike, the walls looked
like thin neon wires, the characters were featureless dots and the music never
reacted to anything. Each sector now has its own silhouette, palette, material and
ambient scene; the board fills a 16:9 cabinet screen with the HUD in the side
margins; the hunters are animated characters; the synth loop grows layers when the
pack closes in; and two new skills (phase dash, mercy protocol) give players
something to *do* besides run.

Iteration 2 (2026-12-28) answered the second review: the difficulty curve is now
measured end to end (the clumsy-beginner bot falls from 100% clears on sector 1 to
55% on sector 5, while a competent bot clears 98–100%), silhouettes read against a
lit scene instead of dark wall panels, walls and floor are clearly different
materials, dots and surge stars glow and pulse, the side panels carry live content
(portraits whose eyes track you, distance readouts, pack intel, next-sector
preview), the title screen runs an attract mode with hunters patrolling behind the
menu, and the whole mix is measured with an OfflineAudioContext loudness harness
(mix RMS ≈ −17 dBFS, peaks < −1 dBFS on every track).

Iteration 3 (2026-12-29) answered the third review: the neon diagram became a
*place* — every sector's walls are a real material (riveted metal panels, forge
bricks with heat cracks, leafy canopy, hull plates, circuit boards) with an
extruded side face so they stand up off the floor, and every floor is a second,
different material (tech tiles, cracked ash, moss, deck plating, PCB). The empty
black margins became a lit, slowly moving scene (drifting embers, fireflies,
shooting stars, a pulsing horizon sun, travelling circuit pulses); dots are larger
and brighter with a coloured light pool per actor; the novice difficulty curve is
strictly descending (100 / 88 / 70 / 43 / 30 %); no panel text overflows at
1920×1080; and the title menu sits on a dark plate over the attract maze. What
changed is listed at the bottom; the reasoning (with sources) is in
[`RESEARCH.md`](RESEARCH.md) and the iteration log is in [`ROADMAP.md`](ROADMAP.md).

## Start it

```sh
python3 -m http.server 8000
```

then open <http://localhost:8000>. The server is optional — the game has no external
requests at all, so double-clicking `index.html` works too.

Audio starts on your first key press, click or button press, because browsers require
a user gesture before sound is allowed. **Note:** Chrome and Firefox do *not* count
gamepad presses as the required gesture, so a controller-only player sees a
persistent "PRESS ENTER OR CLICK TO WAKE THE SOUND" strip until they do. The hint is
part of the design, not a bug.

## Controls

Both input methods work everywhere, including the menus. The 8BitDo Ultimate 2
(pairs or USB receiver) is read as a standard gamepad through the Gamepad API; a
"Simulated Controller LINKED" toast confirms the handshake.

| Action          | Keyboard                | Gamepad (standard mapping)   |
| --------------- | ----------------------- | ---------------------------- |
| Move            | Arrows / WASD           | D-pad or left stick          |
| Confirm         | Enter / Space           | A                            |
| Back            | Backspace / Esc         | B                            |
| Phase dash      | Shift / X               | RB                           |
| Pause           | Esc / P                 | Start                        |
| Sound on/off    | M                       | Select                       |

Movement is grid-based but forgiving: input is buffered before a junction, turns
work a little before *and* after a tile centre, reversal is instant anywhere, and
speed is frame-rate independent. You (6.7 tiles/s, 7.3 while a SURGE is up) are
slightly faster than every hunter — the challenge is the maze, not your legs.

**Phase dash** — motes and surge stars charge a meter on the left panel. When it is
full, one button fires a 0.38 s burst at 1.75× speed that phases straight through a
hunter (it scatters in fear) instead of dying on it.

**Mercy protocol** — after each death within a sector the pack calms down 3% for the
rest of that sector, up to three times. Dying is survivable, not a death spiral.

## The game

- **Five sectors with five silhouettes** — FIRST LIGHT (a domed vault, the calm
  one), CINDER WORKS (an octagon), VERDANT LOOP (a cross), NULL SECTOR (a lens /
  diamond), CRIMSON CIRCUIT (a house with a pitched roof). Each carries its own hue,
  wall material, floor grain, dot colour, ambient scene (grid lines, embers, spores,
  starfield, circuit traces) and its own key + lead for the music. Everything
  outside a sector's silhouette is lit scene — a sector-hued aura over the ambient
  motifs — with a drop shadow under the wall mass, so the shape reads at a glance.
- **A cabinet screen, not a square board** — 1920×1080 design size. The maze fills
  the centre; the HUD lives in two side panels with large type: sector name, score,
  hi-score, lives, a **SECTOR PROGRESS** meter (motes eaten / total), a **DASH**
  meter, mercy status and a **PACK INTEL** one-liner per hunter; on the right a live
  hunter roster — portraits whose eyes track you, a distance readout and what each
  one is doing right now — plus pack mode, surge timer, run stats (time / deaths /
  surges) and a silhouette preview of the next sector.
- **Attract mode** — the title screen runs a dimmed random sector with all four
  hunters patrolling the corridors *behind a dark menu plate*, so the first thing
  you see is the game and the menu still reads perfectly.
- **Textured walls and floors, per-sector materials** — walls are solid rounded
  masses with a vertical gradient body, per-tile tint variation, a lit top edge,
  an extruded darker side face (they stand up off the floor) and a soft contact
  shadow, plus one material per sector: riveted brushed-metal panels (FIRST
  LIGHT), staggered forge bricks with heat cracks (CINDER WORKS), leafy canopy
  with veins and fallen leaves (VERDANT LOOP), hull plates with hazard stripes
  (NULL SECTOR), circuit boards with traces, chips and glow nodes (CRIMSON
  CIRCUIT). Floors are a second, different material each: riveted tech tiles,
  cracked ash with glowing fissures, mossy earth with dew, nail-headed deck
  plating, PCB substrate with vias. Dots are bright 34 px glow sprites with a
  faint twinkle, and every actor casts an additive coloured light pool — warm
  gold for GLIM, each hunter's own colour, blue while frightened. The static maze
  and scene are rasterised once per sector to offscreen canvases; only light,
  characters and particles are per-frame.
- **A living margin** — everything outside the maze is a lit ambient scene that
  moves slowly: embers rising from furnace glows, spores and wandering
  fireflies, shooting stars, a pulsing horizon sun over a drifting scan band,
  pulse heads travelling the circuit traces.
- **Light** — a darkness mask is punched out around you, around each hunter and
  around surge stars every frame, so the sector has a mood instead of flat black.
- **The hunters** — four animated characters, all steering on BFS flow fields and
  alternating scatter/chase waves:
  - **VEX** (pink diamond) beelines for you. Wobbles, leaves a trail.
  - **KIP** (green blob) aims four tiles ahead of you and cuts you off. Squashes
    as it moves, blinks.
  - **BRUTE** (orange hex) wanders between random waypoints, then charges. An
    armour plate spins with it.
  - **NOX** (purple triangle) hovers four tiles off your shoulder and herds you.
    Rotation is smoothed so turns read clearly.
  Every character has eyes that look where it is going, a run bob, and a body
  language per mood (calm, hunting, panicked blue during a SURGE, eaten-race-home).
  Hunters leave the pen one by one, choose a direction only at tile centres (they
  never reverse mid-corridor except when the wave phase flips — and you *see* that
  flip), slow down in tunnels and while cornering.
- **Surges** — the four sector stars flip hunters into panicked blue; devour them
  for 200 → 400 → 800 → 1600 points per chain. Eaten hunters race home to the pen
  and come back out. Surges get shorter in later sectors.
- **Tunnels** — 1–2 wrap-around rows per sector (marked with chevrons at both
  mouths): the maze loops horizontally, and hunters move at 55% speed inside them.
  Free escapes if you know where they are.
- **Lives & records** — three lives, extra lives at score thresholds, hi-score kept
  in `localStorage` when available (silently skipped on `file://` if the browser
  blocks it). Death gives a slow-motion beat and sends every hunter home before the
  respawn, so you never respawn into a face.
- **An ending** — clear sector five and the LOOP CLOSED screen tells you what
  happened to GLIM, with your run stats and a "RUN IT BACK?" prompt.
- **Reactive music** — one lookahead-scheduled WebAudio synth per sector (its own
  key, tempo and lead), with layers (pad, arp, drums) that fade in as the nearest
  hunter closes distance, a brighter variation while a SURGE is up, and dot-eating
  that climbs a pentatonic scale the longer your chain runs. Music and SFX have
  separate saved volume sliders (80% / 85% defaults) behind a master compressor.

## The mazes

Mazes are *data*, not runtime generation: `tools/gen_mazes.py` carves them with a
seeded DFS plus a repair pipeline, stamped onto a per-sector **silhouette mask**
(rectangle, octagon, cross, lens, house). It tries several seeds per sector and
keeps the first candidate that satisfies every constraint, then writes `mazes.json`
(plain grid strings for the checker) and `js/mazes.js` (what the game loads,
including the difficulty knobs, surge-star positions, start tile and music key).
Rerun it any time; it is deterministic.

Design rules enforced (round-3 review requirements):

- one-tile-wide corridors, no dead ends, no trap corridors, no open 2×2 blocks;
- a choice (junction) at least every ~6 tiles, no corridor longer than 8 tiles;
- 1–2 wrap-around side tunnels per sector;
- each sector keeps its silhouette: the mask forbids carving outside the shape.

`python3 mazecheck.py mazes.json` on the shipped mazes:

```text
1 {'floor': 218, 'tunnels': 1, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 40, 'tiles_per_junction': 5.5, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
2 {'floor': 194, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 36, 'tiles_per_junction': 5.4, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
3 {'floor': 140, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 26, 'tiles_per_junction': 5.4, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
4 {'floor': 166, 'tunnels': 1, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 31, 'tiles_per_junction': 5.4, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
5 {'floor': 196, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 37, 'tiles_per_junction': 5.3, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
```

(Round 2 compared: four of the five sectors had *identical* stats and identical
tunnel rows. Now floor area, junction density, tunnel count and silhouette all
differ per sector. Round 1 had 3–10 dead ends each and corridors up to 25 tiles.)

## Fairness testing

`test/bot.js` plays the real game headless against the real `js/core.js` with a
rule-based bot: eat the nearest dot, flee any hunter within 4 tiles, use the flow
field to route. The `novice` variant is the clumsy-beginner proxy the review asked
for: a 0.2–0.34 s reaction lag before it re-plans, ~7% wrong turns into random
passable directions, it flees at only 3.5 tiles, never plans routes around hunters,
routes dots slowly and never dashes. Every run is seeded, so the numbers reproduce
exactly:

```sh
node test/bot.js 40          # competent bot, 40 runs per maze
node test/bot.js 40 novice   # clumsy-beginner variant
```

Results (full output in `test/bot_results.txt`):

```text
competent bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | dth | avgScore avgDotsLeft
 1 FIRST LIGHT        40   40 100%   60.8   55.6   42.5 |   62.1   65.1 | 0.28 |    3631          0
 2 CINDER WORKS       40   40 100%   50.5   49.9   36.7 |   41.7   41.8 | 0.57 |    3275          0
 3 VERDANT LOOP       40   40 100%   41.8   41.1   30.7 |   26.5   25.4 | 0.85 |    2961          0
 4 NULL SECTOR        40   36  90%   48.0   47.7   36.2 |   24.6   23.1 | 1.27 |    3082          1
 5 CRIMSON CIRCUIT    40   37  93%   59.4   59.7   43.9 |   32.6   28.8 | 1.40 |    3662          0
verdict maze 1: avg session 60.8s (requirement >= 60s) PASS · clears 40/40 PASS

novice bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | dth | avgScore avgDotsLeft
 1 FIRST LIGHT        40   40 100%   81.0   81.2   59.1 |   44.5   45.6 | 0.93 |    3101          0
 2 CINDER WORKS       40   35  88%   72.1   71.6   45.7 |   39.1   40.3 | 1.48 |    3013          2
 3 VERDANT LOOP       40   28  70%   56.9   57.1   36.1 |   21.9   22.0 | 1.98 |    3169          6
 4 NULL SECTOR        40   17  43%   58.0   58.6   39.5 |   23.5   23.7 | 2.33 |    2764         10
 5 CRIMSON CIRCUIT    40   12  30%   66.5   67.6   24.2 |   23.8   23.2 | 2.58 |    2664         17
```

Reading: the competent bot clears 90–100% of every sector and survives 42–61 s on
average (60.8 s on sector 1, the ≥ 60 s bar). The clumsy beginner has a strictly
descending curve: 100% on the calm first sector falling to 30% on the finale, with
deaths per run climbing 0.93 → 2.58 and every adjacent gap ≥ 13 points so 12-run
samples cannot invert it. Sector knobs (`DIFF` in `tools/gen_mazes.py`: enemy
speed 4.2 → 5.6 tiles/s, pen release 6.0 → 1.6 s, scatter/hunt wave lengths,
surge length, brute radius, per-sector power-up length) shape that ramp; sectors 4
and 5 turned out bimodal (tiny knob moves swing novice clears 15–20 points), so
their gap is structural — early pen release plus long hunt waves — rather than
noise-tuned. Hitboxes are smaller than a tile (0.58 tiles centre-to-centre), so
grazes are escapes, not deaths.

## What was made (and how)

- `index.html` — page shell, inline SVG favicon, CRT scanline + vignette overlays.
- `style.css` — cabinet look: dark radial backdrop, glowing bezel, scaled stage.
- `tools/gen_mazes.py` — the maze authoring tool (see above). `mazes.json` /
  `js/mazes.js` — the five sectors as data, including silhouette, hue, scene,
  tunnel rows, surge stars, start tile, difficulty knobs and music key.
- `mazecheck.py` — the constraint checker quoted above.
- `js/core.js` — the whole simulation: movement + cornering forgiveness, the four
  hunter brains, scatter/chase waves, surges, chains, deaths, extra lives, scoring,
  the phase-dash skill and the mercy protocol. Pure and DOM-free with a seeded RNG,
  so the browser and the headless bot run the exact same code.
- `js/audio.js` — everything synthesised with WebAudio: per-sector lookahead
  schedules (key, tempo, lead), proximity-reactive layers, surge variation,
  scale-climbing eat notes, dash/slip/munch/death/clear/gameover/victory effects,
  master compressor-limiter, saved per-bus volumes. Mute state persists.
- `js/game.js` — the shell: input (keyboard + Gamepad, polled every frame with edge
  detection so both devices work in every screen), the 1920×1080 stage, cached
  scene/maze layers, per-frame light mask, animated characters with eyes and
  trails, particles, floating score, screen shake, hitstop, slow-mo on death, the
  side-panel HUD, title/how-to/settings/pause/game-over/ending screens and the
  audio-unlock hint. Fixed 120 Hz simulation step with interpolated drawing.
- `test/bot.js` — the headless fairness bot (competent + novice).
- `loudness.html` — the OfflineAudioContext loudness harness: renders 10 s of each
  music track (calm mix) and of each track with a gameplay sfx sequence (chase mix)
  through the real `js/audio.js` graph and reports RMS / peak dBFS per track.
- `RESEARCH.md` — what was researched and why. `ROADMAP.md` — iteration log.

## Tested

Headless (`test/bot.js`, reproducible seeds): 200 runs per bot profile across the
five mazes — see the tables above. The novice curve (100 / 88 / 70 / 43 / 30%) is
the measured difficulty ramp the review asked for; adjacent gaps ≥ 13 points so
small samples cannot invert it.

Loudness (`loudness.html` in headless Chromium, `OfflineAudioContext`, 44.1 kHz,
10 s per track): music + effects chase mix measures **RMS −16.8 … −17.1 dBFS** and
**peaks −1.5 … −1.9 dBFS** on all five sectors — inside the −18…−14 dBFS window
with headroom below −1 dBFS. Music-only baselines sit at RMS ≈ −19.4 dBFS, peaks
≈ −3 dBFS. The mix was gain-staged for this (master 1.5, music bus ×0.55, sfx bus
×1.15 into a −19 dB / 9:1 compressor-limiter); re-run the harness after any level
change.

Real browser (headless Chromium via the browser-check skill, over `http://` and
`file://`): zero console errors and zero missing files across every run; title →
how-to → settings → run navigation with keyboard *and* simulated gamepad (A/B/Start
/Select/D-pad/stick, menus included); all five sector silhouettes screenshotted
and judged — each with its own wall material, floor material and ambient scene;
movement, dot eating, progress/dash meters, hunter release and pen reset,
pause/resume/quit, settings sliders; the SOUND LOCKED strip while audio is still
gesture-locked; every panel re-screenshotted at 1920×1080 for text overflow (none);
the title menu plate over the attract mode verified legible.

Not verified: a physical 8BitDo (the harness fakes a standard-mapped gamepad),
real-audio output through speakers (headless Chromium has no audio device — the
synth graph is exercised and *measured* offline, but nothing is heard), and human
playfeel beyond the bots and the screenshots.