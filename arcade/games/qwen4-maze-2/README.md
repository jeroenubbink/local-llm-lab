# GLIMMERLOOP — a neon maze chase (round 2)

An original arcade maze-chase in the spirit of the classics, dressed as a synthwave
cabinet: you are **GLIM**, a loose spark in the grid. Eat every mote in a sector to
open the gate to the next one while four hunters try to unplug you. Grab a **SURGE**
star and the hunt reverses — for a few glorious seconds, *you* are the monster.
Clear all five sectors and the loop closes: you get an ending, not just a high score.

Everything is generated at runtime: the mazes, the glow, the particles, the music.
No images, no audio files, no fonts, no network calls, no dependencies. Fully
offline — it also works from a plain `file://` open.

Round 2 reworked the maze design, the hunter AI and the movement feel after playtest
feedback: round 1's hunters were unblockably smart and its mazes were dead-end
cornfields. What changed is listed at the bottom; the reasoning (with sources) is in
[`RESEARCH.md`](RESEARCH.md).

## Start it

```sh
python3 -m http.server 8000
```

then open <http://localhost:8000>. The server is optional — the game has no external
requests at all, so double-clicking `index.html` works too.

Audio starts on your first key press, click or button press, because browsers require
a user gesture before sound is allowed. **Note:** Chrome and Firefox do *not* count
gamepad presses as the required gesture, so a controller-only player sees a
persistent "SOUND LOCKED — press ENTER or click once" strip until they do. The hint
is part of the design, not a bug.

## Controls

Both input methods work everywhere, including the menus. The 8BitDo Ultimate 2
(pairs or USB receiver) is read as a standard gamepad through the Gamepad API; a
"CONTROLLER LINKED" toast confirms the handshake.

| Action          | Keyboard              | Gamepad (standard mapping)   |
| --------------- | --------------------- | ---------------------------- |
| Move            | Arrows / WASD         | D-pad or left stick          |
| Confirm         | Enter / Space         | A                            |
| Back            | Backspace             | B                            |
| Pause           | Esc / P               | Start                        |
| Sound on/off    | M                     | Select                       |

Movement is grid-based but forgiving: input is buffered before a junction, turns
work a little before *and* after a tile centre, reversal is instant anywhere, and
speed is frame-rate independent. You (6.7 tiles/s, 7.3 while a SURGE is up) are
slightly faster than every hunter — the challenge is the maze, not your legs.

## The game

- **Five hand-tuned sectors** — FIRST LIGHT, CINDER WORKS, VERDANT LOOP, NULL
  SECTOR, CRIMSON CIRCUIT. Each is a 21×21 maze with wrap-around side tunnels, its
  own neon palette and its own difficulty knobs (hunter speed, release timing,
  scatter/chase wave schedule, surge length, BRUTE's charge radius).
- **The hunters** — four pen-dwelling shapes with different hunting styles, all
  steering on BFS flow fields and alternating scatter/chase waves:
  - **VEX** (pink diamond) beelines for you.
  - **KIP** (green blob) aims four tiles ahead of you and cuts you off.
  - **BRUTE** (orange hex) wanders between random waypoints, then charges when close.
  - **NOX** (purple triangle) hovers four tiles off your shoulder and herds you.
  Hunters leave the pen one by one, choose a direction only at tile centres (they
  never reverse mid-corridor except when the wave phase flips — and you *see* that
  flip), slow down in tunnels and while cornering, and flee with panicked eyes
  during a SURGE. Eyes and motion trails show what each one is thinking.
- **Surges** — the four corner stars flip hunters into panicked blue; devour them for
  200 → 400 → 800 → 1600 points per chain. Eaten hunters race home to the pen and
  come back out. Surges get shorter in later sectors.
- **Tunnels** — wrap-around side rows: the maze loops horizontally, and hunters move
  at 55% speed inside them. Free escapes if you know where they are.
- **Lives & records** — three lives, extra lives at score thresholds, hi-score kept
  in `localStorage` when available (silently skipped on `file://` if the browser
  blocks it). Death gives a short freeze and sends every hunter home before the
  respawn, so you never respawn into a face.
- **An ending** — clear sector five and the LOOP CLOSED screen tells you what happened
  to GLIM, with your run stats and a "RUN IT BACK?" prompt.

## The mazes

Mazes are *data*, not runtime generation: `tools/gen_mazes.py` carves them with a
seeded recursive backtracker, adds the tunnel rows and a sealed pen, then repairs
until every constraint holds. It writes both `mazes.json` (plain grid strings for
the checker) and `js/mazes.js` (what the game loads, including the difficulty
knobs). Rerun it any time; it is deterministic.

Design rules enforced (round-2 playtest requirements):

- one-tile-wide corridors, no dead ends, no trap corridors, no open 2×2 blocks;
- a choice (junction) at least every ~6 tiles, no corridor longer than 8 tiles;
- wrap-around side tunnels, which also slow hunters down.

`python3 mazecheck.py mazes.json` on the shipped mazes:

```text
1 {'floor': 221, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 38, 'tiles_per_junction': 5.8, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
2 {'floor': 228, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 45, 'tiles_per_junction': 5.1, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
3 {'floor': 228, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 45, 'tiles_per_junction': 5.1, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
4 {'floor': 227, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 45, 'tiles_per_junction': 5.0, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
5 {'floor': 228, 'open_2x2': 0, 'dead_ends': 0, 'junctions': 45, 'tiles_per_junction': 5.1, 'longest_corridor': 7, 'trap_cells': 0, 'trap_share': '0%'}
```

(Round 1 compared: 3–10 dead ends each, 21–75% of corridors were trap corridors,
corridors up to 25 tiles without a choice, a junction only every 8–10 tiles.)

## Fairness testing

`test/bot.js` plays the real game headless against the real `js/core.js` with a
simple rule-based bot: eat the nearest dot, flee any hunter within 4 tiles, use the
flow field to route. A "novice" variant flees at 2.5 tiles with no route planning —
it exists to show the difficulty ramp, not to judge fairness. Every run is seeded,
so the numbers below reproduce exactly:

```sh
node test/bot.js 25          # competent bot, 25 runs per maze
node test/bot.js 25 novice   # novice variant
```

Results (full output in `test/bot_results.txt`):

```text
competent bot
maze                  runs clr  clr%  avgSess medSess minSess | avgDeath medDeath | avgScore
 1 FIRST LIGHT        25   25 100%   62.1   61.5   44.5 |   54.5   54.5 |    3428
 2 CINDER WORKS       25   25 100%   64.2   63.5   45.0 |   47.3   47.1 |    3282
 3 VERDANT LOOP       25   25 100%   62.6   63.5   44.4 |   49.4   54.1 |    3298
 4 NULL SECTOR        25   25 100%   62.7   61.3   45.1 |   47.6   52.6 |    3262
 5 CRIMSON CIRCUIT    25   25 100%   63.3   63.6   50.4 |   48.6   54.1 |    3250
verdict maze 1: avg session 62.1s (requirement >= 60s) PASS · clears 25/25 PASS

novice bot
 1 FIRST LIGHT        25   25 100%   51.8   50.5   43.1 |   39.2   38.7 |    3302
 5 CRIMSON CIRCUIT    25   25 100%   50.8   50.2   44.3 |   29.7   30.9 |    3184
```

Reading: a competent player survives ~62 s on the first maze and clears it every
time; a sloppy player still clears it but dies ~15 s earlier; first death drifts
from 54 s on maze 1 to ~47–49 s on mazes 2–5 (novice: 39 s → 30 s), so the ramp is
visible in the numbers instead of asserted. Hitboxes are smaller than a tile
(0.58 tiles centre-to-centre), so grazes are escapes, not deaths.

## What was made (and how)

- `index.html` — page shell, inline SVG favicon, CRT scanline + vignette overlays.
- `style.css` — cabinet look: dark radial backdrop, glowing bezel, scaled stage.
- `tools/gen_mazes.py` — the maze authoring tool (see above). `mazes.json` /
  `js/mazes.js` — the five sectors as data.
- `mazecheck.py` — the constraint checker quoted above.
- `js/core.js` — the whole simulation: movement + cornering forgiveness, the four
  hunter brains, scatter/chase waves, surges, chains, deaths, extra lives, scoring.
  Pure and DOM-free with a seeded RNG, so the browser and the headless bot run the
  exact same code.
- `js/audio.js` — everything synthesised with WebAudio: a 122 BPM lookahead-scheduled
  synthwave loop (bass, arpeggio with echo, kick, hats, snare) that gains layers
  during a surge, plus 11 sound effects including the victory jingle. Mute state
  persists in `localStorage`.
- `js/game.js` — a thin shell around the core: input (keyboard + Gamepad, polled
  every frame with edge detection so both devices work in every screen), rendering,
  particles, HUD, menus, the victory ending and the audio-unlock hint.
- `test/bot.js` — the headless fairness bot. `RESEARCH.md` — what was researched
  and why the rules above are the rules.

Rendered at 672×748 logical pixels (21×21 tiles of 32 px plus a HUD strip), scaled
to fit the window with device-pixel-ratio awareness.

## Tested

Headless (`test/bot.js`, reproducible seeds): 125 runs per bot profile across the
five mazes — see the tables above.

Real browser (headless Chromium via the browser-check skill, over `http://`): zero
console errors and zero missing files across every run; title → how-to → run
navigation with keyboard *and* simulated gamepad (A/Start/B/D-pad, menus included);
sector card, READY, pause, death, game over and both endings; movement speed and
dot eating; hunter release order and pen reset after death; wrap-around tunnels in
both directions; the SOUND LOCKED strip while audio is still gesture-locked.

Not verified: a physical 8BitDo (the harness fakes a standard-mapped gamepad),
real-audio output (headless Chromium has no audio device — the synth graph is
exercised but silent), and human playfeel beyond the bots and the screenshots.