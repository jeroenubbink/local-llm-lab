# LUMEN//RUN

**LUMEN//RUN** is an original offline neon maze-chase game for desktop browsers. Steer the star-like **Lumen** through four distinct looped circuit mazes, collect every spark, and avoid four geometric hunters. Grab a **Prism** to make active hunters vulnerable for a short combo run, or spend a full charge on an invulnerable escape dash.

Everything runs locally: Canvas, bundled Lato fonts, and procedural Web Audio. There are no downloads, accounts, external assets, or runtime packages.

## Start

Open **`index.html`** directly in a desktop browser. No server or network connection is required. The first screen requires a keyboard or pointer gesture (**PRESS ANY KEY OR CLICK**) before any audio can start; after that gesture, keyboard or an 8BitDo/standard controller can be used for the whole game.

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

Browsers may not treat a gamepad button as an audio user gesture. The initial controller buttons therefore do not bypass the gesture screen: Pad A alone leaves the game there with audio `none`. Press any keyboard key or click once to unlock audio; then Pad A can navigate menus and start a run. If a browser suspends the context later, the same explicit keyboard/pointer gesture is required. Music and effects volumes default to 80% and are saved locally.

## How to play

- Collect every small **spark** in a sector to clear it. The four sectors are **SHIELD CIRCUIT**, **HOUSE OF ECHOES**, **EVENTIDE RING**, and **CRESCENT AFTERGLOW**.
- Four large **Prisms** turn active hunters blue for **9.0 / 5.8 / 5.0 / 4.0 seconds** by sector. Blue hunters slow down, flee, flash before recovering, and can be absorbed for escalating combo points.
- Colored hunters have different styles: **RHO** direct pursuit, **VEGA** prediction, **KITE** flanking, and **WILD** roaming/keeping distance. Their eyes and trails telegraph their headings.
- Hunters have staggered releases and alternate between wandering and hunting. The HUD names the current wave and each hunter's state.
- Each maze has exactly **1–2 edge wrap tunnels**. They provide escape routes and slow hunters; turning also slows hunters down.
- Sparks charge the **escape dash**. At 100%, dash for 0.34 seconds with increased speed and collision immunity, including through a pincer.
- You have three lives. A hit resets your position and returns hunters to their homes while keeping collected sparks. Each death slows hunters by 3%, up to three times (9% total mercy). Score thresholds award extra lives; the first is at 1500 points.
- Clear all four sectors to finish the run. Losing all lives produces a game-over screen with retry and title options. Your best score is saved locally when the browser allows it.

## Iteration 4 improvements

- Strengthened the four scene identities: teal solar coast, copper Ember Foundry, violet Eventide Observatory, and green Crescent Forest. Each sector now has its own material treatment and dark extruded wall-side colour, an 11 px lower wall face, and a soft floor shadow.
- Enabled the connectivity-safe wall-post merge for Eventide Ring as well as the other sectors. Isolated-post counts are now **7 / 8 / 5 / 4**; the ring dropped from 11 posts to 5 without introducing dead ends, trap cells, open 2×2 rooms, or long corridors.
- Clarified idle prism guidance with **MAKE HUNTERS FLEE** and **ABSORB BLUE FOR COMBO**. Added a clear-screen flash and a counted-up sector bonus across the staged clear banners.
- Added steering regressions for early turns, slightly late perpendicular taps, no-input junctions, and blocked centres. One-shot taps now survive release while the previous direction remains held, and gamepad direction changes use the same buffered path without inventing turns.
- Re-measured the changed ring layout and set its hunter speed to **5.45** to restore the gradual beginner curve: **12/12, 11/12, 9/12, 7/12**. Expert bots still clear **12/12** in every sector.

## Iteration 3 improvements

- Enlarged the maze to 40 px tiles in a 1240×920 playfield and added cached sector-specific materials: hammered/brushed metal, staggered brick, glass/brass reflections, and moss/bark. Continuous bevel highlights and lower-edge shadows preserve the union-wall silhouette.
- Added deterministic safe wall-post merging without changing connectivity, bridges, corridor limits, or tunnel rules. At that iteration the isolated-post counts were 7 / 8 / 11 / 4; iteration 4 subsequently reduced the Eventide Ring count to 5.
- Reworked the HUD with translucent margin panels, moved scenery away from text, replaced the debug-like top bar with a themed status label, and moved sound/controller details to the pause screen.
- Added spark score floaters, death shake and mercy slow motion, staged sector-clear banners/particles, and READY/SET/GO transitions. The final browser checks covered keyboard and simulated Gamepad API navigation, pause/settings, a real hit, clear banners, and victory.

## Iteration 2 improvements

- Replaced tile-by-tile wall strokes with cached union-mask wall masses, expanded rounded rims, broad material shading, shadows, and brighter sparks. The shield, house, ring opening, and crescent bite are rendered as scene cutouts rather than a rectangular board.
- Added finished coast, copper-city, observatory/ring, and crescent-forest backdrops, plus darker sector floors and larger animated Lumen/hunter silhouettes with directional eyes, squash/bobbing, and glow.
- Added the explicit **PRESS ANY KEY OR CLICK** audio gesture screen. Controller polling never pretends to be an audio gesture; after unlock, controller-only navigation and play remain supported.
- Hid the mercy HUD until a death actually applies mercy. Added a post-master compressor/limiter and measured the real procedural audio graph with `OfflineAudioContext`.
- Added `audio-measure.html`, a repeatable 48 kHz stereo, 10-second-per-track offline audio measurement page. Final full-mix RMS is −14.10 to −14.83 dBFS and every measured peak is −1.31 dBFS or lower; see the table below.

## Iteration 1 improvements

- Replaced repetitive layouts with deterministic **shield, house, ring, and crescent** silhouettes. The generator uses one-tile corridors and preserves connectivity, no dead ends, no trap cells, no open 2×2 rooms, and exactly 1–2 wrap tunnels.
- Added a shared deterministic simulation in `core.js`: fixed 120 Hz updates, renderer interpolation, latest-input buffering, open reversals, and junction/corner turns. Presentation does not change the simulation rules.
- Added collectible-charged dash, post-death mercy, distinct hunter behaviors, staggered releases, power-up recovery warnings, and four-sector progression.
- Added reactive procedural music and event-specific effects with compression, danger/power layers, per-sector scales and tempos, and saved music/effects controls.
- Reworked the 1920×1080 presentation with per-sector palettes and scenes, textured walls, lighting, animated characters, particles, transitions, HUD, and title/how-to/settings/pause/game-over screens.

## Included files

- `index.html`, `style.css`, `game.js` — offline page, arcade frame, rendering, menus, input, and sound integration
- `core.js` — shared browser/headless movement, AI, collision, scoring, and state transitions
- `audio.js` — procedural Web Audio music and effects, compressor, and soft limiter
- `audio-measure.html` — offline RMS/peak measurement harness for all music scenes and effects
- `maze-data.js`, `mazes.json` — generated runtime data, silhouette masks, and checker-ready lists of strings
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

| Sector | Floor | Tunnels | Dead ends | Trap cells | Open 2×2 | Junctions | Tiles/junction | Longest corridor | Isolated posts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SHIELD CIRCUIT | 340 | 1 | 0 | 0 | 0 | 59 | 5.8 | 7 | 7 |
| HOUSE OF ECHOES | 332 | 2 | 0 | 0 | 0 | 51 | 6.5 | 7 | 8 |
| EVENTIDE RING | 313 | 1 | 0 | 0 | 0 | 56 | 5.6 | 7 | 5 |
| CRESCENT AFTERGLOW | 298 | 2 | 0 | 0 | 0 | 49 | 6.1 | 7 | 4 |

All four floor graphs were checked for connectivity, including wrap tunnels. Running `python3 tools/generate_mazes.py` again reproduced `mazes.json` and `maze-data.js` byte-for-byte; before/after SHA-256 hashes matched for both files.

### Core and routing tests

```sh
node test-core.js
node --check core.js
node --check audio.js
node --check game.js
node --check bot.js
```

`node test-core.js` reports `core assertions: OK`. The tests cover geometry/spawn metadata, connectivity, tunnel counts, frame-rate independence, wrapping, early and late buffered turning, no-input/blocked-centre behaviour, sub-tile collisions, dash immunity, power-ups, clearing, mercy resets, game over, and deterministic replay.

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
| SHIELD CIRCUIT | 127.073 | 120.604 | 12/12 | 1.25 | 12 level clears |
| HOUSE OF ECHOES | 113.382 | 108.770 | 12/12 | 0.50 | 12 level clears |
| EVENTIDE RING | 80.569 | 72.146 | 12/12 | 1.25 | 12 level clears |
| CRESCENT AFTERGLOW | 102.751 | 100.633 | 12/12 | 2.17 | 12 victories |

**Clumsy beginner (12 runs/sector):**

| Sector | Average seconds to clear/end | Median | Clears | Average deaths | Endings |
| --- | ---: | ---: | ---: | ---: | --- |
| SHIELD CIRCUIT | 123.683 | 122.816 | 12/12 | 0.67 | 12 level clears |
| HOUSE OF ECHOES | 148.311 | 147.104 | 11/12 | 1.50 | 11 level clears, 1 game over |
| EVENTIDE RING | 127.600 | 121.692 | 9/12 | 2.42 | 9 level clears, 3 game overs |
| CRESCENT AFTERGLOW | 108.861 | 119.233 | 7/12 | 3.08 | 7 victories, 5 game overs |

These are measurements of the deterministic bots, not claims about every human player. The later sectors have faster hunters, shorter wander windows, and shorter Prism windows; the beginner clear rate falls gradually from 100% to 91.7%, 75%, and 58.3% across the four sectors. All 48 expert runs cleared their sectors in this matrix.

### Browser and offline checks

The iteration-4 page was opened in Chromium through the browser-check local server and a direct `file://` URL. Title, gesture, all four sector scenes, gameplay, pause/resume, prism power, staged clear banners, and controller screens were inspected without JavaScript errors or missing game files. Earlier death/mercy and victory checks remain covered by the shared simulation and bot tests.

- Iteration-4 keyboard checks covered the explicit audio gesture, starting, movement, spark collection, pause/resume, and a quick perpendicular tap released while the previous key remained held. Earlier iteration-3 checks also covered settings, volume changes, mute, return to play, and a live later-sector death/mercy HUD.
- Iteration-4 simulated standard-Gamepad API checks covered Pad A on the initial screen, keyboard unlock, A start, D-pad movement, a one-frame perpendicular tap/release while Right remained held, Start pause, and B resume. Earlier pointer checks covered the initial click gesture, How to Play, Settings, music/effects sliders, Sound off, and Back. Pad A alone stayed on **PRESS ANY KEY OR CLICK** with audio `none`; after Enter, audio became `running` and controller play worked.
- Clean screenshots of SHIELD CIRCUIT, HOUSE OF ECHOES, EVENTIDE RING, and CRESCENT AFTERGLOW were inspected at the browser's 16:9 viewport, including the silhouette cutouts, distinct scene palettes, extruded walls, larger maze, and HUD margins. Browser-only one-spark fixtures exercised the real clear event and all three clear stages; a one-prism fixture verified the active power HUD and flee guidance. Full natural-input clears remain a manual-playtest task.

The controller tests use a **simulated** standard Gamepad API device, not a physical 8BitDo Ultimate 2. Power-up, dash, clearing, victory, and game-over rules are covered by deterministic core/bot tests; a full manual four-sector playthrough and physical-controller test remain unperformed. Browser checks were run muted, so offline measurements are not a substitute for a listening test on speakers/headphones. Direct `file://` behavior was verified in Chromium; other local-file browsers were not tested.

### Offline audio measurements

Open `audio-measure.html` in a browser to rerun the harness. It renders 10 seconds per scene at 48 kHz stereo through the actual `LumenAudio` scheduler and gain graph, using a virtual clock while queuing music and a sequence of effects. RMS is calculated across both channels; peaks are sample peaks after the compressor and soft limiter.

| Scene | Music RMS | Music peak | Music + effects RMS | Music + effects peak |
| --- | ---: | ---: | ---: | ---: |
| Title | −17.76 | −1.50 | −14.83 | −1.31 |
| SHIELD CIRCUIT | −16.55 | −1.31 | −14.17 | −1.31 |
| HOUSE OF ECHOES | −16.58 | −1.31 | −14.23 | −1.31 |
| EVENTIDE RING | −16.34 | −1.31 | −14.10 | −1.31 |
| CRESCENT AFTERGLOW | −16.64 | −1.31 | −14.24 | −1.31 |
| Ending | −17.68 | −1.48 | −14.71 | −1.31 |

All values are dBFS. The full mixes meet the approximately −18 to −14 dBFS RMS target and remain below the −1 dBFS peak ceiling. The harness seeds its noise buffer, but Chromium offline rendering still showed small last-decimal variations (about 0.01 dBFS in repeat checks); the table records the final measured run, so the last decimal is approximate. These are numerical offline checks, not a perceived-loudness listening test.

### Static checks

The following commands pass:

```sh
ruff check mazecheck.py tools/generate_mazes.py
ruff format --check mazecheck.py tools/generate_mazes.py
pyright mazecheck.py tools/generate_mazes.py
mypy mazecheck.py tools/generate_mazes.py
biome check --formatter-enabled=false core.js audio.js game.js bot.js test-core.js
```

Biome exits successfully with non-blocking existing style notices. Its default JavaScript formatter was not applied, avoiding a large formatting-only rewrite.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for the iteration 4 checklist and remaining verification tasks.
