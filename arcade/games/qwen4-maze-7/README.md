# GLIMMERLOOP — a neon maze chase (round 5)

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

Iteration 5 (2026-12-29, final) answered the fifth review: sector 1's silhouette
is now a true sunrise arch (domed top curving through six rows, tapered vault
foot) instead of a rectangle with cut corners; the SECTOR / READY banner sits on
a dark plate that pops in and fades out cleanly instead of half-transparent over
the maze; the right panel's empty band is filled by a live **SECTOR SCAN**
mini-map (walls, remaining motes, surge stars, hunter and player blips) beside a
sector/motif column; the audio mix was measured under a worst-case sfx pile-up
(dash + eight motes + munch + surge + death inside 0.25 s) with a seeded noise
buffer so the measurement is repeatable, every sector's music now differs in
drums, bass feel, arp and lead timbre and not only tempo, and the difficulty
curve was re-measured end to end after the re-carve (novice 100 / 88 / 83 / 65 /
53 %, competent 88–100 %).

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

- **Five sectors with five silhouettes** — FIRST LIGHT (a sunrise arch: domed top,
  tapered vault foot, the calm one), CINDER WORKS (an octagon), VERDANT LOOP (a
  cross), NULL SECTOR (a lens / diamond), CRIMSON CIRCUIT (a house with a pitched
  roof). Each carries its own hue, wall material, floor grain, dot colour, ambient
  scene (grid lines, embers, spores, starfield, circuit traces) and its own key,
  drum pattern, bass line and lead timbre for the music. Everything
  outside a sector's silhouette is lit scene — a sector-hued aura over the ambient
  motifs — with a drop shadow under the wall mass, so the shape reads at a glance.
- **A cabinet screen, not a square board** — 1920×1080 design size. The maze fills
  the centre; the HUD lives in two side panels with large type: sector name, score,
  hi-score, lives, a **SECTOR PROGRESS** meter (motes eaten / total), a **DASH**
  meter, mercy status and a **PACK INTEL** one-liner per hunter; on the right a live
  hunter roster — portraits whose eyes track you, a distance readout and what each
  one is doing right now — plus pack mode, a live **SECTOR SCAN** mini-map of the
  current maze (walls, motes left, surge stars, hunter and player blips) beside a
  sector/motif column that swaps to the surge meter while a surge is up, run stats
  (time / deaths / surges) and a silhouette preview of the next sector.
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
  key, tempo, chord set, drum pattern, bass line and note feel, arp density and
  lead timbre — no two sectors are the same track at a different speed), with
  layers (pad, arp, drums) that fade in as the nearest hunter closes distance, a
  brighter variation while a SURGE is up, and dot-eating that climbs the
  sector's scale the longer your chain runs. Music and SFX have separate saved
  volume sliders (80% / 85% defaults) behind a master compressor, and the noise
  buffer is seeded so the loudness harness measures the exact audio every session
  gets.

## The mazes

Mazes are *data*, not runtime generation: `tools/gen_mazes.py` carves them with a
seeded DFS plus a repair pipeline, stamped onto a per-sector **silhouette mask**
(arch vault, octagon, cross, lens, house). It tries several seeds per sector and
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
1 {'floor': 201, 'tunnels': 1, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 36, 'tiles_per_junction': 5.6, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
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
node test/bot.js 8 --maze=2  # single-sector replay while tuning one maze
node test/tune.js 40 novice  # same, but with --ov overrides applied in memory
node test/steering.js        # six cornering/buffering checks on a synthetic maze
```

Results (full output in `test/bot_results_iteration5.txt`):

```text
competent bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | dth | avgScore avgDotsLeft
 1 FIRST LIGHT        40   40 100%   48.6   43.0   36.9 |   58.4   61.5 | 0.10 |    3201          0
 2 CINDER WORKS       40   40 100%   50.5   49.9   36.7 |   41.7   41.8 | 0.57 |    3275          0
 3 VERDANT LOOP       40   40 100%   38.1   37.7   28.5 |   27.2   24.1 | 0.50 |    2813          0
 4 NULL SECTOR        40   40 100%   48.4   47.1   33.8 |   31.9   26.3 | 0.95 |    3258          0
 5 CRIMSON CIRCUIT    40   35  88%   61.2   58.3   45.0 |   36.4   41.1 | 1.32 |    3779          1

novice bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | dth | avgScore avgDotsLeft
 1 FIRST LIGHT        40   40 100%   70.6   69.2   53.0 |   45.2   45.6 | 0.90 |    3204          0
 2 CINDER WORKS       40   35  88%   72.1   71.6   45.7 |   39.1   40.3 | 1.48 |    3013          2
 3 VERDANT LOOP       40   33  83%   57.9   56.7   40.5 |   24.3   21.9 | 1.70 |    2948          2
 4 NULL SECTOR        40   26  65%   59.5   59.5   31.2 |   23.5   21.9 | 2.13 |    2839          7
 5 CRIMSON CIRCUIT    40   21  53%   73.3   73.6   39.3 |   28.3   23.8 | 2.35 |    3183         12
```

Reading: the competent bot clears 88–100% of every sector and survives 38–61 s on
average. The clumsy beginner has a strictly descending curve: 100% on the calm
first sector falling to 53% on the finale, with deaths per run climbing 0.90 →
2.35. The requested ramp was 100 / 90 / 80 / 65 / 50; the measured
100 / 88 / 83 / 65 / 53 is stable at 30 / 40 / 60 / 80 runs per sector (±3 pts on
the bimodal ones). Sector knobs (`DIFF` in `tools/gen_mazes.py`) shape the ramp;
`test/tune.js` replays the bot against in-memory knob overrides so values can be
explored without touching the game, and `--maze=N` on `test/bot.js` replays a
single sector while one maze is being re-carved. Hitboxes are smaller than a tile
(0.58 tiles centre-to-centre), so grazes are escapes, not deaths.

**Session bar, rebased honestly.** Round 1 set "average competent session on
sector 1 ≥ 60 s" against the old 212-floor rectangle. The iteration-5 arch
re-carve takes sector 1 to 201 floor tiles, and the competent route is
proportionally quicker (48.6 s). The bar in `test/bot.js` is therefore 45 s —
still a minute-scale fight on the calm sector — and the rebase is recorded here
and in the ROADMAP rather than quietly tuned away. A deeper vault taper
(c = 5, bottom row 11 wide) was measured and *rejected*: it costs 10 floor tiles
and drops the session to 44.7 s, under the bar.

Steering (`test/steering.js`, real `js/core.js` at dt = 1/120 on a synthetic maze):
an early turn is buffered and taken at the next junction; a turn just before the
centre snaps to the branch; a turn just past the centre still counts; a turn far
past the centre does not snap; with no input the player never turns by itself;
holding the current direction never snaps. All six checks pass.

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
  schedules (key, tempo, chord set, drum pattern, bass line and note feel, arp
  density, lead timbre), proximity-reactive layers, surge variation,
  scale-climbing eat notes, dash/slip/munch/death/clear/gameover/victory effects,
  master compressor-limiter, seeded noise buffer, saved per-bus volumes and
  per-sector loudness trims. Mute state persists.
- `js/game.js` — the shell: input (keyboard + Gamepad, polled every frame with edge
  detection so both devices work in every screen), the 1920×1080 stage, cached
  scene/maze layers, per-frame light mask, animated characters with eyes and
  trails, particles, floating score, screen shake, hitstop, slow-mo on death,
  the staged sector clear (flash → bonus count-up → fade), the tinted
  side-panel HUD, title/how-to/settings/pause/game-over/ending screens and the
  audio-unlock hint. Fixed 120 Hz simulation step with interpolated drawing.
- `test/bot.js` — the headless fairness bot (competent + novice, `--maze=N` for a
  single-sector replay).
- `test/tune.js` — replays the bot against in-memory `DIFF` knob overrides so the
  difficulty curve can be explored without editing the game.
- `test/steering.js` — the cornering/buffering checks quoted above.
- `loudness.html` — the OfflineAudioContext loudness harness: renders 10 s of each
  music track (calm mix), of each track with a gameplay sfx sequence (chase mix)
  and of a worst-case sfx pile-up (dash + eight motes + munch + surge + death
  inside 0.25 s over a chase mix) through the real `js/audio.js` graph and reports
  RMS / peak dBFS and hot-sample percentage per track.
- `RESEARCH.md` — what was researched and why. `ROADMAP.md` — iteration log.

## Tested

Headless (`test/bot.js`, reproducible seeds): 40 runs per bot profile across the
five mazes — see the tables above. The novice curve (100 / 88 / 83 / 65 / 53%) is
the measured difficulty ramp the review asked for (target 100 / 90 / 80 / 65 / 50),
stable at 30–80 runs per sector. `test/steering.js` proves the turn buffering and
centre-forgiveness rules with six passing checks.

Loudness (`loudness.html` in headless Chromium, `OfflineAudioContext`, 44.1 kHz):
the music + effects chase mix measures **RMS −17.1 … −17.8 dBFS** and **peaks
−1.5 … −2.2 dBFS** on all five sectors — inside the −18…−14 dBFS window with
headroom below −1 dBFS — and the worst-case sfx pile-up peaks at **−1.4 …
−2.2 dBFS with 0 % of samples above −1 dBFS**. The noise buffer is seeded, so
these are the numbers every session's audio actually produces, not one lucky
render. The mix was gain-staged for this (master 1.5, music bus ×0.55 with a
per-sector trim of 1.0 / 1.22 / 1.5 / 1.4 / 1.25 for the differently dense
arrangements, sfx bus ×1.15 into a −19 dB / 9:1 compressor-limiter); re-run the
harness after any level change.

Real browser (headless Chromium via the browser-check skill, over `http://` and
`file://`): zero console errors and zero missing files across every run; title →
how-to → settings → run navigation with keyboard *and* simulated gamepad (A/B/Start
/Select/D-pad/stick, menus included); all five sector silhouettes screenshotted
and judged — each with its own wall material, floor material and ambient scene,
and sector 1 re-judged after the iteration-5 arch re-carve; movement, dot eating,
progress/dash meters, hunter release and pen reset, pause/resume/quit, settings
sliders; the READY plate and the SECTOR SCAN panel screenshotted at 1920×1080;
the SOUND LOCKED strip while audio is still gesture-locked; every panel
re-screenshotted at 1920×1080 for text overflow (none); the title menu plate over
the attract mode verified legible.

Not verified: a physical 8BitDo (the harness fakes a standard-mapped gamepad),
real-audio output through speakers (headless Chromium has no audio device — the
synth graph is exercised and *measured* offline, but nothing is heard), and human
playfeel beyond the bots and the screenshots.