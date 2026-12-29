# LUMEN//RUN roadmap

## Iteration 5 of 5 — current

**Status: implemented and locally validated.** The game remains offline and preserves the LUMEN//RUN identity, Lumen/hunter characters, neon theme, deterministic mazes, and measured difficulty curve. This iteration addresses the review's wall-body brightness/busyness, isolated-post, empty-corridor spark, and HUD-meter overflow priorities.

### Completed — iteration 5

- [x] Darkened the wall bodies with separate body/detail palettes for all four themes, reduced material-texture contrast/density, and retained rim light, side faces, and extruded lower edges.
- [x] Added deterministic candidate-pool selection and applied connectivity-safe post merging to every candidate. Selected seeds are 1184 / 2062 / 3111 / 4090; isolated posts are now 0 / 1 / 1 / 2, with no dead ends, trap cells, open 2×2 blocks, or corridors longer than seven tiles.
- [x] Made spark/Prism corridors visibly lit and empty corridor tiles darker and recessed with a small seam mark, so empty floor no longer looks like missing collectibles.
- [x] Aligned the left progress meter and right dash/Prism meters to 248 px with 28 px panel margins; zero-ratio fills are guarded.
- [x] Retuned hunter speed and Prism duration for the regenerated geometry: speeds 3.35 / 5.3 / 5.6 / 5.75 and Prism durations 9.0 / 5.8 / 5.0 / 4.2 seconds.
- [x] Re-ran both 12-seed bot matrices: beginner clears 12/11/9/7 and expert clears 12/12/12/12. Core steering assertions, maze checks, Python static checks, JavaScript syntax checks, and Chromium HTTP/direct-file/input/browser-console checks passed.

## Iteration 4 of 5 — completed

**Status: completed and retained.** This iteration established the sector scenes, wall depth, Eventide Ring post reduction, prism guidance, clear-banner juice, and buffered steering foundations used by iteration 5.

### Completed — iteration 4

- [x] Strengthened distinct sector scenes and materials: solar coast, Ember Foundry, Eventide Observatory, and Crescent Forest. Added per-theme dark wall sides, an 11 px extruded lower face, and soft floor shadows.
- [x] Applied connectivity-safe wall-post merging to every sector, including Eventide Ring. At that iteration, isolated posts were 7 / 8 / 5 / 4; the ring's previous 11 isolated posts were reduced to 5.
- [x] Replaced the generic foundry backdrop with furnace light, chimneys, windows, and rising sparks while retaining the copper/city identity. Clarified prism guidance to **MAKE HUNTERS FLEE** and **ABSORB BLUE FOR COMBO**.
- [x] Added a clear-screen flash and counted-up sector bonus across the existing staged clear banners/particles.
- [x] Added core regressions for early turns, slightly late perpendicular taps, no-input junctions, and blocked centres. Kept one-shot taps separate from held input so a quick perpendicular tap survives release while the previous key is held; gamepad direction changes use the same path without automatic turns.
- [x] Re-measured both bot profiles after the ring geometry change. Set sector-3 hunter speed to 5.45 to restore the beginner curve of 12/12, 11/12, 9/12, 7/12; expert clears remain 12/12 in every sector.
- [x] Cleaned the maze-check validation utility and verified Ruff, formatting, Pyright, mypy, JavaScript syntax, core tests, generation reproducibility, and direct `file://` loading.

### Completed — iteration 3

- [x] Enlarged the playfield from 36 px to 40 px tiles, positioned at `(340, 86)` with a 1240×920 playfield, while retaining the 1920×1080 presentation.
- [x] Added cached per-sector materials: hammered/brushed shield metal, staggered house brick, glass reflections with brass lines, and moss/bark fissures. Strengthened continuous top highlights and lower-edge shadows instead of restoring tile-by-tile outlines.
- [x] Added deterministic, connectivity-safe `merge_wall_posts()` generation. At that iteration isolated wall posts were 7 / 8 / 11 / 4 by sector; iteration 4 subsequently reduced the Eventide Ring count to 5.
- [x] Moved coast scenery away from HUD text, added translucent HUD margin panels, replaced the debug-looking sound/pad top-bar line with a themed status label, and moved sound/controller details to the pause screen.
- [x] Added per-spark `+10` floaters, stronger death shake, a 0.55-second slow-motion window at 0.32 timescale, staged sector-clear banners/particles, and READY/SET/GO presentation.
- [x] Re-measured both bot profiles after the geometry changes. The beginner clear curve is 12/12, 11/12, 9/12, 7/12; the expert matrix is 12/12 in every sector.

### Completed — iteration 2

- [x] Replaced per-tile wall outlines with cached union-mask wall masses, expanded rounded rims, continuous lighting, shadows, darker floors, and brighter sparks. Shield, house, ring opening, and crescent bite now read as scene cutouts with themed scenery outside them.
- [x] Added finished coast, copper-city, observatory/ring, and crescent-forest backdrops; enlarged and animated Lumen and RHO/VEGA/KITE/WILD with directional eyes, squash/bobbing, glow, and distinct silhouettes.
- [x] Added the explicit **PRESS ANY KEY OR CLICK** gesture screen. Gamepad polling no longer bypasses it; after a keyboard/pointer unlock, controller-only navigation and play work with audio.
- [x] Hid the mercy HUD until mercy applies and verified the post-death −3% HUD state. Added compressor/limiter gain staging and a seeded-noise OfflineAudioContext measurement harness (`audio-measure.html`).

### Completed — iteration 1 foundation retained

- [x] Replaced the old layouts with deterministic shield, house, ring, and crescent graphs. Generated `mazes.json` and `maze-data.js`; repeated generation is byte-for-byte reproducible.
- [x] Enforced one-tile corridors, connectivity, no dead ends, no trap cells, no open 2×2 rooms, corridors of at most eight tiles, approximately six-tile junction spacing, and exactly 1–2 wrap tunnels per maze.
- [x] Added fixed 120 Hz simulation with renderer interpolation and buffered steering. Open reversals work between centres; perpendicular turns still require a decision cell. Removed the obsolete late-turn snapping path.
- [x] Added collectible-charged 0.34-second escape dash with collision immunity, four distinct hunter behaviors, staggered releases, hunt/wander waves, and deterministic per-sector tuning.
- [x] Added post-death resets and mercy: 3% hunter slowdown per death, capped at 9%; collected sparks persist through a hit.
- [x] Added reactive procedural Web Audio music and effects, compression, per-sector scales/tempos, danger/power layers, and saved music/effects volumes (80% defaults).
- [x] Added the 1920×1080 neon presentation, per-sector scenes/palettes, animated characters, lighting, particles, transitions, HUD, and title/how-to/settings/pause/game-over screens.
- [x] Added keyboard, pointer, and standard Gamepad API menu/gameplay paths. The iteration-1 controller/audio policy was superseded by the explicit gesture-only flow above.
- [x] Repaired and measured both deterministic bots. The no-enemy diagnostic clears all four layouts with zero dots.

### Final geometry snapshot

`python3 mazecheck.py mazes.json` passes. All sectors have zero dead ends, trap cells, and open 2×2 blocks; longest corridor is seven tiles.

| Sector | Floor | Tunnels | Junctions | Tiles/junction | Isolated wall posts |
| --- | ---: | ---: | ---: | ---: | ---: |
| SHIELD CIRCUIT | 339 | 1 | 58 | 5.8 | 0 |
| HOUSE OF ECHOES | 333 | 2 | 59 | 5.6 | 1 |
| EVENTIDE RING | 313 | 1 | 60 | 5.2 | 1 |
| CRESCENT AFTERGLOW | 300 | 2 | 55 | 5.5 | 2 |

### Offline audio snapshot

`audio-measure.html` renders each scene for 10 seconds at 48 kHz stereo through the actual scheduler, music/effects buses, compressor, and soft limiter. Values are dBFS; “mix” includes the harness's effects sequence.

| Scene | Music RMS | Music peak | Mix RMS | Mix peak |
| --- | ---: | ---: | ---: | ---: |
| Title | −17.76 | −1.50 | −14.83 | −1.31 |
| SHIELD CIRCUIT | −16.55 | −1.31 | −14.17 | −1.31 |
| HOUSE OF ECHOES | −16.58 | −1.31 | −14.23 | −1.31 |
| EVENTIDE RING | −16.34 | −1.31 | −14.10 | −1.31 |
| CRESCENT AFTERGLOW | −16.64 | −1.31 | −14.24 | −1.31 |
| Ending | −17.68 | −1.48 | −14.71 | −1.31 |

The full mixes are within the approximately −18 to −14 dBFS RMS target and all peaks are below −1 dBFS. The harness uses a virtual clock only to queue the normal scheduler over a 10-second offline render; it does not normalize or replace the game's audio graph. Seeded noise reduces variation, but Chromium offline rendering still showed about 0.01 dBFS last-decimal differences between repeat runs; the table records the final run and the last decimal is approximate.

### Final difficulty snapshot

Commands: `node bot.js --style expert --runs 12 --max-time 240 --output bot-results.json` and the same command with `--style beginner --output bot-beginner-results.json`. Each cell is clears out of 12 deterministic seeds; averages include the ending/hit phases and the 240-second cap.

| Sector | Expert clears | Expert avg seconds | Beginner clears | Beginner avg seconds |
| --- | ---: | ---: | ---: | ---: |
| SHIELD CIRCUIT | 12/12 | 111.771 | 12/12 | 137.385 |
| HOUSE OF ECHOES | 12/12 | 92.742 | 11/12 | 108.044 |
| EVENTIDE RING | 12/12 | 102.263 | 9/12 | 135.128 |
| CRESCENT AFTERGLOW | 12/12 | 117.845 | 7/12 | 101.142 |

All 48 expert runs cleared their sectors. The beginner clear rate falls gradually from 100% to 91.7%, 75%, and 58.3%. Full per-run scores, deaths, endings, medians, and timings are in the two JSON reports.

Current sector tuning (`core.js`) is:

| Sector | Wander | Hunt | Hunter speed | Prism seconds | Release times (seconds) |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 15.0 | 11.0 | 3.35 | 9.0 | 5.0 / 8.0 / 11.0 / 15.0 |
| 2 | 8.0 | 8.5 | 5.3 | 5.8 | 2.2 / 4.0 / 5.8 / 7.6 |
| 3 | 5.5 | 7.5 | 5.6 | 5.0 | 1.8 / 3.2 / 4.6 / 6.0 |
| 4 | 3.5 | 6.5 | 5.75 | 4.2 | 1.4 / 2.6 / 3.8 / 5.0 |

### Verified checks

- [x] `node test-core.js` → `core assertions: OK`, including the buffered steering, wrapping, collision, dash, power-up, clearing, mercy, game-over, and deterministic replay regressions.
- [x] `python3 mazecheck.py mazes.json`; rerunning `python3 tools/generate_mazes.py` reproduced `mazes.json` and `maze-data.js` byte-for-byte with matching SHA-256 hashes. Final geometry has zero dead ends, trap cells, and open 2×2 blocks in every sector.
- [x] Both final 12-seed bot matrices were regenerated into `bot-results.json` and `bot-beginner-results.json`: expert 12/12 in every sector; beginner 12/11/9/7 by sector.
- [x] JavaScript syntax checks passed for `core.js`, `audio.js`, `game.js`, `bot.js`, and `test-core.js`; Biome exits successfully with its existing non-blocking style notices.
- [x] Python `ruff check`, `ruff format --check`, `pyright`, and `mypy` pass for `mazecheck.py` and `tools/generate_mazes.py`.
- [x] Chromium HTTP and direct `file://` loading passed with a running audio context after the explicit keyboard gesture and no console errors or missing files.
- [x] Final clean screenshots of all four sector scenes were visually inspected. Dark wall bodies, rim/side depth, distinct empty-floor tiles, and contained progress/dash/Prism meters were checked in the real browser.
- [x] Iteration-5 keyboard checks covered audio unlock, start, movement/spark collection, P pause/resume, and M mute. A pointer click on the initial gesture screen also reached the title with audio `running`. Simulated standard-Gamepad checks covered Pad A on the gesture screen, keyboard unlock, A start, D-pad movement/spark collection, Start pause, and B resume. Pad A alone remained on the gesture screen with audio `none`.
- [x] Earlier pointer/settings, prism-power, staged-clear, death/mercy, and victory fixtures remain supplemental coverage; the shared simulation and bot matrices cover the rules without replacing natural playtesting.
- [x] OfflineAudioContext measurements for title, all four sector tracks, and ending remain recorded above with music-only and music-plus-effects RMS/peak results.

### Remaining tasks / later iterations

- [ ] Test a physical 8BitDo Ultimate 2/standard controller, including left-stick navigation and USB receiver behavior. Only a simulated Gamepad API device has been tested here.
- [ ] Perform a full manual four-sector playthrough, including collecting Prisms, absorbing hunters, spending a full dash, clearing a sector, victory, and game-over/retry with real input timing.
- [ ] Perform an audible listening/balance check on speakers or headphones. Chromium checks were muted; offline RMS/peak measurements and context/event wiring were verified, not perceived loudness.
- [ ] Use playtest feedback for further difficulty tuning, accessibility/performance polish, and any new content; do not treat the bot matrices as a substitute for human playtesting.
