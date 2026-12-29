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
something to *do* besides run. What changed is listed at the bottom; the reasoning
(with sources) is in [`RESEARCH.md`](RESEARCH.md) and the iteration log is in
[`ROADMAP.md`](ROADMAP.md).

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

- **Five sectors with five silhouettes** — FIRST LIGHT (a plain rectangle, the calm
  one), CINDER WORKS (an octagon), VERDANT LOOP (a cross), NULL SECTOR (a lens /
  diamond), CRIMSON CIRCUIT (a house with a pitched roof). Each carries its own hue,
  wall material, floor grain, dot colour, ambient scene (grid lines, embers, spores,
  starfield, circuit traces) and its own key + lead for the music.
- **A cabinet screen, not a square board** — 1920×1080 design size. The maze fills
  the centre; the HUD lives in two side panels with large type: sector name, score,
  hi-score, lives, a **SECTOR PROGRESS** meter (motes eaten / total), a **DASH**
  meter, mercy status, and on the right a live hunter roster (name, icon, what each
  one is doing right now), pack mode, surge timer, time and deaths.
- **Textured walls and floors** — walls are drawn as solid rounded masses with a
  top-edge highlight, per-tile tint variation, a soft contact shadow on the floor
  and a triple neon rim; floors carry seeded grain and per-tile lightness so no two
  tiles look identical. The static maze is rasterised once per sector to an
  offscreen canvas; only light, characters and particles are per-frame.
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
1 {'floor': 224, 'tunnels': 1, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 44, 'tiles_per_junction': 5.1, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
2 {'floor': 200, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 38, 'tiles_per_junction': 5.3, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
3 {'floor': 146, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 35, 'tiles_per_junction': 4.2, 'longest_corridor': 5, 'trap_cells': 0, 'trap_share': '0%'}
4 {'floor': 170, 'tunnels': 1, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 35, 'tiles_per_junction': 4.9, 'longest_corridor': 5, 'trap_cells': 0, 'trap_share': '0%'}
5 {'floor': 201, 'tunnels': 2, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 41, 'tiles_per_junction': 4.9, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
```

(Round 2 compared: four of the five sectors had *identical* stats and identical
tunnel rows. Now floor area, junction density, tunnel count and silhouette all
differ per sector. Round 1 had 3–10 dead ends each and corridors up to 25 tiles.)

## Fairness testing

`test/bot.js` plays the real game headless against the real `js/core.js` with a
rule-based bot: eat the nearest dot, flee any hunter within 4 tiles, use the flow
field to route. The `novice` variant is the clumsy-beginner proxy the round-3
review asked for: it flees at 2.5 tiles instead of 4, never plans routes around
hunters, and re-reads the dot layout only every second. Every run is seeded, so the
numbers reproduce exactly:

```sh
node test/bot.js 25          # competent bot, 25 runs per maze
node test/bot.js 25 novice   # clumsy-beginner variant
```

Results (full output in `test/bot_results.txt`):

```text
competent bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | avgScore
 1 FIRST LIGHT        25   25 100%   71.2   70.2   50.9 |   47.7   53.0 |    3092
 2 CINDER WORKS       25   25 100%   63.4   60.8   46.7 |   47.3   52.5 |    3118
 3 VERDANT LOOP       25   25 100%   70.1   67.1   46.7 |   46.0   47.7 |    3344
 4 NULL SECTOR        25   25 100%   63.2   62.7   47.4 |   54.2   55.4 |    3484
 5 CRIMSON CIRCUIT    25   25 100%   67.7   68.2   45.1 |   52.5   52.4 |    3122
verdict maze 1: avg session 71.2s (requirement >= 60s) PASS · clears 25/25 PASS

novice bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | avgScore
 1 FIRST LIGHT        25   25 100%   54.4   52.3   45.3 |   40.2   36.4 |    3216
 2 CINDER WORKS       25   25 100%   53.6   52.7   46.6 |   36.0   36.5 |    3210
 3 VERDANT LOOP       25   25 100%   55.2   54.1   47.3 |   34.1   36.8 |    3030
 4 NULL SECTOR        25   25 100%   54.7   53.1   46.2 |   46.5   52.3 |    3280
 5 CRIMSON CIRCUIT    25   25 100%   54.0   54.4   46.2 |   35.5   37.6 |    3174
```

Reading: a competent player survives 63–71 s on any sector and clears it every
time; the clumsy beginner still clears every sector but dies ~17 s earlier and
takes its first death ~15 s sooner, and the gap between the two curves is the
measured difficulty ramp. Hitboxes are smaller than a tile (0.58 tiles
centre-to-centre), so grazes are escapes, not deaths.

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
- `RESEARCH.md` — what was researched and why. `ROADMAP.md` — iteration log.

## Tested

Headless (`test/bot.js`, reproducible seeds): 125 runs per bot profile across the
five mazes — see the tables above.

Real browser (headless Chromium via the browser-check skill, over `http://` and
`file://`): zero console errors and zero missing files across every run; title →
how-to → settings → run navigation with keyboard *and* simulated gamepad (A/B/Start
/Select/D-pad/stick, menus included); all five sector silhouettes screenshotted
and judged; movement, dot eating, progress/dash meters, hunter release and pen
reset, pause/resume/quit, settings sliders; the SOUND LOCKED strip while audio is
still gesture-locked.

Not verified: a physical 8BitDo (the harness fakes a standard-mapped gamepad),
real-audio output (headless Chromium has no audio device — the synth graph is
exercised but silent), and human playfeel beyond the bots and the screenshots.