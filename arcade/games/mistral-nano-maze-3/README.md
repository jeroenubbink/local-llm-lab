# LUMEN//RUN

**LUMEN//RUN** is an original offline neon maze-chase game for desktop browsers. Steer the star-like **Lumen** through four distinct looped circuit mazes, collect every spark, and avoid four geometric hunters. Grab a **Prism** to make active hunters vulnerable for a short combo run, or spend a full charge on an invulnerable escape dash.

Everything runs locally: Canvas, bundled Lato fonts, and procedural Web Audio. There are no downloads, accounts, external assets, or runtime packages.

## Start

Open **`index.html`** directly in a desktop browser. No server or network connection is required.

If your browser restricts local files, run this command from this folder and open the shown address:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

| Action | Keyboard / pointer | 8BitDo Ultimate 2 / standard gamepad |
| --- | --- | --- |
| Move | Arrow keys or WASD | D-pad or left stick |
| Confirm / start / select | Enter or Space; click menu items | A (bottom button) |
| Back / resume from pause | Escape | B (right button) |
| Pause / resume | P or Escape | Start |
| Navigate menus | Arrow keys or WASD | D-pad or left stick |
| Escape dash | Shift, X, or Space during play | X |
| Toggle sound | M | Title → Settings → Sound |

The game uses the standard Gamepad API, so an 8BitDo controller works through its USB receiver. Menus, pause, retries, and the field manual support both input methods. A mouse can also select menu items and adjust volume sliders.

Browsers may not treat a gamepad button as an audio user gesture. Pad A can navigate from the initial screen and start a run, but it does **not** unlock audio. If **SOUND NEEDS A KEYBOARD OR POINTER GESTURE** appears, press Enter or click the game once; audio then unlocks without losing the run. Music and effects volumes default to 80% and are saved locally.

## How to play

- Collect every small **spark** in a sector to clear it. The four sectors are **SHIELD CIRCUIT**, **HOUSE OF ECHOES**, **EVENTIDE RING**, and **CRESCENT AFTERGLOW**.
- Four large **Prisms** turn active hunters blue for **9.0 / 5.8 / 5.0 / 4.0 seconds** by sector. Blue hunters slow down, flee, flash before recovering, and can be absorbed for escalating combo points.
- Colored hunters have different styles: **RHO** direct pursuit, **VEGA** prediction, **KITE** flanking, and **WILD** roaming/keeping distance. Their eyes and trails telegraph their headings.
- Hunters have staggered releases and alternate between wandering and hunting. The HUD names the current wave and each hunter's state.
- Each maze has exactly **1–2 edge wrap tunnels**. They provide escape routes and slow hunters; turning also slows hunters down.
- Sparks charge the **escape dash**. At 100%, dash for 0.34 seconds with increased speed and collision immunity, including through a pincer.
- You have three lives. A hit resets your position and returns hunters to their homes while keeping collected sparks. Each death slows hunters by 3%, up to three times (9% total mercy). Score thresholds award extra lives; the first is at 1500 points.
- Clear all four sectors to finish the run. Losing all lives produces a game-over screen with retry and title options. Your best score is saved locally when the browser allows it.

## Iteration 1 improvements

- Replaced repetitive layouts with deterministic **shield, house, ring, and crescent** silhouettes. The generator uses one-tile corridors and preserves connectivity, no dead ends, no trap cells, no open 2×2 rooms, and exactly 1–2 wrap tunnels.
- Added a shared deterministic simulation in `core.js`: fixed 120 Hz updates, renderer interpolation, latest-input buffering, open reversals, and junction/corner turns. Presentation does not change the simulation rules.
- Added collectible-charged dash, post-death mercy, distinct hunter behaviors, staggered releases, power-up recovery warnings, and four-sector progression.
- Added reactive procedural music and event-specific effects with compression, danger/power layers, per-sector scales and tempos, and saved music/effects controls.
- Reworked the 1920×1080 presentation with per-sector palettes and scenes, textured walls, lighting, animated characters, particles, transitions, HUD, and title/how-to/settings/pause/game-over screens.

## Included files

- `index.html`, `style.css`, `game.js` — offline page, arcade frame, rendering, menus, input, and sound integration
- `core.js` — shared browser/headless movement, AI, collision, scoring, and state transitions
- `audio.js` — procedural Web Audio music and effects
- `maze-data.js`, `mazes.json` — generated runtime data and checker-ready lists of strings
- `tools/generate_mazes.py` — deterministic standard-library maze generator
- `mazecheck.py` — geometry checker
- `bot.js`, `bot-results.json`, `bot-beginner-results.json` — deterministic expert/beginner bots and final measurements
- `test-core.js` — core regression assertions
- `assets/fonts/` — bundled Lato fonts and their SIL Open Font License
- `ROADMAP.md` — iteration status, measurements, and remaining validation
- `RESEARCH.md` — earlier design research and decisions

All character art, maze layouts, particles, and sound are generated locally by the game itself.

## Verification

### Maze geometry

Run:

```sh
python3 mazecheck.py mazes.json
```

Final results:

| Sector | Floor | Tunnels | Dead ends | Trap cells | Open 2×2 | Junctions | Tiles/junction | Longest corridor |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SHIELD CIRCUIT | 349 | 1 | 0 | 0 | 0 | 69 | 5.1 | 7 |
| HOUSE OF ECHOES | 340 | 2 | 0 | 0 | 0 | 63 | 5.4 | 7 |
| EVENTIDE RING | 318 | 1 | 0 | 0 | 0 | 62 | 5.1 | 7 |
| CRESCENT AFTERGLOW | 307 | 2 | 0 | 0 | 0 | 60 | 5.1 | 7 |

All four floor graphs were checked for connectivity, including wrap tunnels. The generator was run again and reproduced `mazes.json` and `maze-data.js` byte-for-byte.

### Core and routing tests

```sh
node test-core.js
node --check core.js
node --check audio.js
node --check game.js
node --check bot.js
```

`node test-core.js` reports `core assertions: OK`. The tests cover geometry/spawn metadata, connectivity, tunnel counts, frame-rate independence, wrapping, buffered reversal/turning, sub-tile collisions, dash immunity, power-ups, clearing, mercy resets, game over, and deterministic replay.

A separate no-enemy routing diagnostic reached zero dots on every layout: `levelClear` for sectors 1–3 and `victory` for sector 4.

### Difficulty matrices

Both profiles use 12 deterministic seeds per sector and a 240-second cap:

```sh
node bot.js --style expert --runs 12 --max-time 240 --output bot-results.json
node bot.js --style beginner --runs 12 --max-time 240 --output bot-beginner-results.json
```

The expert uses BFS nearest-spark routing and escape routing for nearby active hunters. The beginner has delayed reactions, occasional wrong turns and hesitations, close-hunter escapes, and occasional dash use.

**Expert (12 runs/sector):**

| Sector | Average seconds to clear/end | Median | Clears | Average deaths | Endings |
| --- | ---: | ---: | ---: | ---: | --- |
| SHIELD CIRCUIT | 106.004 | 99.417 | 12/12 | 0.92 | 12 level clears |
| HOUSE OF ECHOES | 104.779 | 104.296 | 12/12 | 1.42 | 12 level clears |
| EVENTIDE RING | 105.086 | 101.688 | 12/12 | 1.00 | 12 level clears |
| CRESCENT AFTERGLOW | 127.739 | 130.005 | 11/12 | 2.08 | 11 victories, 1 game over |

**Clumsy beginner (12 runs/sector):**

| Sector | Average seconds to clear/end | Median | Clears | Average deaths | Endings |
| --- | ---: | ---: | ---: | ---: | --- |
| SHIELD CIRCUIT | 113.769 | 110.963 | 12/12 | 0.42 | 12 level clears |
| HOUSE OF ECHOES | 135.733 | 130.813 | 11/12 | 2.00 | 11 level clears, 1 game over |
| EVENTIDE RING | 118.658 | 123.412 | 9/12 | 2.50 | 9 level clears, 3 game overs |
| CRESCENT AFTERGLOW | 97.581 | 115.909 | 7/12 | 2.67 | 7 victories, 5 game overs |

These are measurements of the deterministic bots, not claims about every human player. The later sectors have faster hunters, shorter wander windows, and shorter Prism windows; the beginner clear rate falls from 100% to 58.3% across the four sectors.

### Browser and offline checks

The current page was opened in Chromium through both the browser-check local server and a direct `file://` URL. Title, field manual, gameplay, active hunters, death/mercy, pause, settings, and controller-warning screens were checked without JavaScript errors or missing files.

- Keyboard checks covered audio unlock, starting, movement, spark collection, pause/resume, settings, sound toggling, and Pause → Settings → Pause → Resume. A live 25-second run produced an active hunter wave, a death, two remaining lives, and the mercy banner.
- Pointer checks covered How to Play, Settings, both volume sliders (30% music and 70% effects), Sound off, and persistence after reload.
- Simulated standard-Gamepad API checks covered D-pad movement/navigation, A confirm, B back/resume, Start pause, and controller-only start. With sound enabled, pad-only play kept audio `none` with the visible warning; a subsequent keyboard Enter changed it to `running` and cleared the warning. With sound intentionally off, controller-only play stayed muted without a false warning; enabling sound later still required a keyboard/pointer gesture.
- Screenshots were inspected at the browser's 16:9 viewport.

The controller tests use a **simulated** standard Gamepad API device, not a physical 8BitDo Ultimate 2. Power-up, dash, clearing, victory, and game-over rules are covered by deterministic core/bot tests; a full manual four-sector playthrough and physical-controller test remain unperformed. Browser checks were run muted, so this is not a substitute for a listening test on speakers/headphones. Direct `file://` behavior was verified in Chromium; other local-file browsers were not tested.

### Static checks

The following commands pass:

```sh
ruff check mazecheck.py tools/generate_mazes.py
ruff format --check mazecheck.py tools/generate_mazes.py
pyright mazecheck.py tools/generate_mazes.py
mypy mazecheck.py tools/generate_mazes.py
biome check --formatter-enabled=false core.js audio.js game.js bot.js test-core.js
```

Biome exits successfully with non-blocking UMD/style notices. Its default JavaScript formatter was not applied, avoiding a large formatting-only rewrite.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for the iteration 1 checklist and remaining verification tasks.
