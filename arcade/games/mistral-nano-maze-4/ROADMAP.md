# LUMEN//RUN roadmap

## Iteration 2 of 5 — current

**Status: implemented and locally validated.** The game remains offline and preserves the LUMEN//RUN identity, Lumen/hunter characters, neon theme, deterministic mazes, and measured difficulty curve. This iteration addresses the review's visual, silhouette, gesture, character/HUD, and loudness gaps.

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

| Sector | Floor | Tunnels | Junctions | Tiles/junction |
| --- | ---: | ---: | ---: | ---: |
| SHIELD CIRCUIT | 349 | 1 | 69 | 5.1 |
| HOUSE OF ECHOES | 340 | 2 | 63 | 5.4 |
| EVENTIDE RING | 318 | 1 | 62 | 5.1 |
| CRESCENT AFTERGLOW | 307 | 2 | 60 | 5.1 |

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
| SHIELD CIRCUIT | 12/12 | 106.004 | 12/12 | 113.769 |
| HOUSE OF ECHOES | 12/12 | 104.779 | 11/12 | 135.733 |
| EVENTIDE RING | 12/12 | 105.086 | 9/12 | 118.658 |
| CRESCENT AFTERGLOW | 11/12 | 127.739 | 7/12 | 97.581 |

The expert's only sector-4 failure in this matrix was seed 1334 with one dot left. The beginner's sector-2 failure was seed 1151 with ten dots left. Full per-run scores, deaths, endings, medians, and timings are in the two JSON reports.

Current sector tuning (`core.js`) is:

| Sector | Wander | Hunt | Hunter speed | Prism seconds | Release times (seconds) |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 15.0 | 11.0 | 3.35 | 9.0 | 5.0 / 8.0 / 11.0 / 15.0 |
| 2 | 8.0 | 8.5 | 5.15 | 5.8 | 2.2 / 4.0 / 5.8 / 7.6 |
| 3 | 5.5 | 7.5 | 5.65 | 5.0 | 1.8 / 3.2 / 4.6 / 6.0 |
| 4 | 3.5 | 6.5 | 6.25 | 4.0 | 1.4 / 2.6 / 3.8 / 5.0 |

### Verified checks

- [x] `node test-core.js` → `core assertions: OK`.
- [x] JavaScript syntax checks for `core.js`, `audio.js`, `game.js`, and `bot.js`.
- [x] `python3 mazecheck.py mazes.json` and generator reproducibility check.
- [x] No-enemy routing: sectors 1–3 `levelClear`, sector 4 `victory`, zero dots on every layout.
- [x] Chromium title/gesture/four-sector/gameplay/death/mercy screenshots and console/network checks; no errors or missing game files. Union wall masses and silhouette cutouts were visually inspected.
- [x] Chromium HTTP and direct `file://` loading, audio unlock, movement, spark collection, and Pause → Settings → Pause → Resume.
- [x] Keyboard audio unlock, movement, pause/resume, settings, and sound toggle.
- [x] Pointer menu navigation, volume sliders, sound toggle, and localStorage persistence after reload.
- [x] Simulated standard Gamepad API movement/navigation/buttons and the iteration-2 gesture policy: Pad A alone remains on the gesture screen with audio `none`; keyboard unlock then permits Pad A start/play with audio `running`.
- [x] OfflineAudioContext measurements for title, all four sector tracks, and ending, with music-only and music-plus-effects RMS/peak results recorded above.
- [x] Python `ruff check`, `ruff format --check`, `pyright`, and `mypy`; Biome has no errors (non-blocking style notices remain).

### Remaining tasks / later iterations

- [ ] Test a physical 8BitDo Ultimate 2/standard controller, including left-stick navigation and USB receiver behavior. Only a simulated Gamepad API device has been tested here.
- [ ] Perform a full manual four-sector playthrough, including collecting Prisms, absorbing hunters, spending a full dash, clearing a sector, victory, and game-over/retry with real input timing.
- [ ] Perform an audible listening/balance check on speakers or headphones. Chromium checks were muted; offline RMS/peak measurements and context/event wiring were verified, not perceived loudness.
- [ ] Use iterations 2–5 for playtest feedback, further difficulty tuning, accessibility/performance polish, and any new content; do not treat the bot matrices as a substitute for human playtesting.
