# LUMEN//RUN

**LUMEN//RUN** is an original neon maze-chase arcade game for desktop browsers. Steer the little star-like **Lumen** through four looped circuit mazes, collect every spark, and avoid four geometric hunters. Grab a **Prism** to make the hunters vulnerable for a short combo run.

Everything is local: the game uses Canvas, bundled Lato fonts, and procedural Web Audio sound. There are no downloads, accounts, external assets, or runtime packages.

## Start

Open **`index.html`** directly in a desktop browser. No server or network connection is required.

If your browser restricts local files, run this single command from this folder and open the shown address:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

| Action | Keyboard | 8BitDo Ultimate 2 / standard gamepad |
| --- | --- | --- |
| Move | Arrow keys or WASD | D-pad or left stick |
| Confirm / start / select | Enter or Space | A (bottom button) |
| Back / resume from pause | Escape | B (right button) |
| Pause / resume | P or Escape | Start |
| Navigate menus | Arrow keys or WASD | D-pad or left stick |
| Toggle sound | M | Title menu → Sound |

The game uses the standard Gamepad API, so the Ultimate 2 works through its USB receiver. Connect the receiver and press a controller button before starting. Menus, pause, retries, and the field manual all support both input methods. A mouse can also select menu items.

Browsers may not treat a gamepad button as an audio user gesture. If the sound indicator shows an asterisk and the warning **SOUND NEEDS A KEYBOARD OR POINTER GESTURE** appears, press Enter or click the game once; audio then unlocks without losing the run.

## How to play

- Collect every small **spark** in a sector to clear it. The four sectors are **CIRCUIT**, **SWITCHBACK**, **EVENTIDE**, and **AFTERGLOW**.
- Four large **Prisms** turn all active hunters blue for **9 / 7.5 / 6 / 5 seconds** by sector. Blue hunters slow down, flee, and can be absorbed for escalating combo points. They flash before recovering.
- Colored hunters have different hunting styles: **RHO** direct pursuit, **VEGA** prediction, **KITE** flanking, and **WILD** roaming/keeping distance.
- Hunters alternate between wandering back to their corners and hunting. Their eyes and trails telegraph their headings, and the HUD names the current wave.
- Edge tunnels wrap around the maze. They provide escape routes and slow hunters; turning also slows hunters down.
- You have three lives. A hit resets your position and returns hunters to their homes while keeping the sparks you already collected. Score thresholds award extra lives (the first is at 1500 points).
- Clear all four sectors to finish the run. Losing all lives produces a game-over screen with retry and title options. Your best score is saved locally when the browser allows it.

## Round-2 changes

- Replaced the dead-end-heavy layouts with deterministic, one-tile-wide looped mazes and visible horizontal wrap tunnels. The generator and both maze exports are reproducible with `python3 tools/generate_mazes.py`.
- Added a shared deterministic simulation in `core.js`: fixed 120 Hz updates, 6.5 tiles/s player movement, latest-input buffering, immediate reversal, and a late-turn window around junction centres.
- Made ordinary hunter target decisions junction-only. Release gates use a deterministic inward heading; phase changes can reverse hunters anywhere.
- Added staggered hunter releases, alternating hunt/wander waves, per-hunter targeting, tunnel/corner slowdown, frightened fleeing, recovery warnings, and readable intent trails.
- Added sub-tile collision distances, a short death pause, hunter reset-after-hit, score-based extra lives, four-sector progression, victory, and game-over states.
- Retained the original Lumen and hunter shapes, neon art, local fonts, and procedural sound while adding the four-sector presentation and input fallbacks.

## Included files

- `index.html`, `style.css`, `game.js` — offline page, arcade frame, rendering, menus, input, and sound
- `core.js` — shared browser/headless movement, AI, collision, scoring, and state transitions
- `maze-data.js`, `mazes.json` — generated runtime data and checker-ready lists of strings
- `tools/generate_mazes.py` — deterministic standard-library maze generator
- `mazecheck.py` — geometry checker
- `bot.js`, `bot-results.json` — nearest-spark/escape bot and its final deterministic results
- `test-core.js` — core regression assertions
- `assets/fonts/` — bundled Lato fonts and their SIL Open Font License
- `RESEARCH.md` — design research and the decisions applied in round 2

All character art, maze layouts, particles, and sound effects are generated locally by the game itself.

## Verification

### Maze geometry

Run:

```sh
python3 mazecheck.py mazes.json
```

Final results:

| Sector | Floor | Dead ends | Trap cells | Open 2×2 blocks | Junctions | Tiles/junction | Longest corridor |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CIRCUIT | 401 | 0 | 0 | 0 | 92 | 4.4 | 8 |
| SWITCHBACK | 401 | 0 | 0 | 0 | 99 | 4.1 | 8 |
| EVENTIDE | 411 | 0 | 0 | 0 | 113 | 3.6 | 7 |
| AFTERGLOW | 421 | 0 | 0 | 0 | 119 | 3.5 | 8 |

All four floor graphs were also checked for connectivity, including wrap tunnels.

### Core and bot tests

```sh
node test-core.js
node bot.js --runs 12 --max-time 240 --output bot-results.json
```

`node test-core.js` reports `core assertions: OK`. The tests cover geometry/spawn metadata, frame-rate independence, wrapping, reversal, late turns, sub-tile collisions, power-ups, clearing, and game over.

The bot uses BFS to seek the nearest spark and escapes active hunters within four tiles. These are the final 12-run-per-sector results with the final shared rules:

| Sector | Average seconds to clear/end | Median | Clears | Average deaths | Endings |
| --- | ---: | ---: | ---: | ---: | --- |
| CIRCUIT | 164.243 | 167.700 | 12/12 | 0.33 | 12 level clears |
| SWITCHBACK | 162.096 | 162.117 | 12/12 | 0.42 | 12 level clears |
| EVENTIDE | 165.119 | 161.483 | 12/12 | 0.67 | 12 level clears |
| AFTERGLOW | 166.453 | 164.242 | 12/12 | 0.58 | 12 victories |

Maze 1 therefore exceeds the 60-second average survival target and is sometimes—and in this matrix always—cleared by the bot. Later sectors have faster hunters, shorter wander windows, and shorter Prisms.

### Browser and offline checks

The page was opened in Chromium both through the browser-check local server and directly with a `file://` URL. The title screen, canvas, and read-only `window.__LUMEN__` snapshot initialized without JavaScript errors or missing assets. Screenshots of the title, field manual, gameplay, pause screen, and gamepad sound warning were inspected.

Keyboard testing covered menu navigation, the field manual, starting, movement, pause/resume, and sound toggle. Simulated standard-Gamepad API testing covered D-pad navigation, A confirm, B back/resume, Start pause, and left-stick movement. A pad-only start left audio suspended with the visible keyboard/pointer warning; a subsequent keyboard Enter changed the audio context to `running` and cleared the warning.

The controller tests use a simulated standard Gamepad API device, not a physical 8BitDo Ultimate 2. Full four-sector victory and game-over transitions are covered by the deterministic core/bot tests; no full manual playthrough was performed.

### Static checks

`ruff check`, `ruff format --check`, `pyright`, and `mypy` pass for the Python checker and generator. `node --check` passes for the JavaScript files, and `biome check --formatter-enabled=false core.js game.js bot.js test-core.js` exits successfully. Biome still reports non-blocking UMD/style notices, and its default formatter would rewrite the existing space-indented JavaScript; no large formatting-only rewrite was applied.
