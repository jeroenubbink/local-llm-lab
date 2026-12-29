# OVERCLOCK — improvement roadmap

Goal: get from "plays well, looks small" to a **finished modern maze-chase** in five
review-driven iterations, without touching the identity: the name `OVERCLOCK`, the machine
theme, the five daemon personalities, forgiving-but-earnest enemies, the L-shape maze rules
(`mazecheck.py` stays green) and fully synthesized 8-bit chiptune. Everything must keep
running locally with no internet, on a desktop browser, with keyboard **and** an
8BitDo/Gamepad-API pad, and the audio-unlock rule documented.

Each iteration: change, measure with the real tools (`mazecheck.py`, `tools/bot.mjs`,
headless-browser play with screenshots), then write down what was verified and what was not.

---

## Iteration 1 — screen, look, HUD, sound bed, measured difficulty  ✅ done

**Problem from the review:** a 960×720 maze floating in a black window, flat thin neon
outlines, a pen hanging outside the grid, tiny HUD, flat soundtrack, and a difficulty curve
that cliffed from 100 % to 58 % between grids 4 and 5.

**Shipped:**

- **1920×1080, one machine.** Canvas and CSS frame are 16:9; the grid is now 28×21 tiles of
  50 px filling the screen between two HUD margins (`OC.VW/VH/T/MAZE_X/MAZE_Y` in utils.js).
- **Themed world per grid.** `OC.THEMES` in `js/levels.js` drives slab/floor/trim/dot/mood
  colours, margin scene (`circuit`, `vents`, `buslanes`, `rings`, `strata`, `core`) and music
  key/tempo/lead per grid.
- **Textured depth, built once per grid.** Static offscreen layer: slab with gradient,
  per-tile mottling, panel seams + screws, grain, carved corridors with inner shadows and
  highlight edges, neon trim with bloom, slab drop-shadow, warp-mouth chevrons, vignette.
- **DAEMON CORE integrated.** The pen is an armoured housing inside the wall mass with
  conduits through the slab, brackets, hatch, and its gates facing the corridors — it no
  longer floats outside the maze.
- **Lighting.** Ambient darkness over the maze pierced by radial light from the player
  (3.6 tiles), daemons, power cells and drops (destination-out lightmap), plus additive
  coloured glow around every mover and a per-grid mood tint.
- **Bigger, animated characters.** Player wedge ~1.7× size with bob, squash-and-stretch on
  turns, boost sparks and a spin-out death; each daemon has a personality silhouette and
  animation (spearhead, skirted ghost, hex + scan ring, orb + moons, pentagon + radar),
  heading-aware eyes, fright jitter — intent rings and trail dots kept.
- **Big side-margin HUD.** Score, BEST, lives as wedges, CREW board (portrait, name,
  HUNTING/ROAMING/IN CORE), grid name + theme + tag, segmented GRID PURGED bar with
  percentage and bits left, large OVERCLOCK meter with charge threshold and cooldown,
  fright timer, input status, mercy note. All screens (title, menu, ready, pause, settings,
  clear, game over, victory) rescaled to 1080 with the theme behind them.
- **Audio bed.** Per-grid key/tempo/lead via `S.setMusicTheme()`; dots walk a pentatonic
  scale in the grid key; `S.setTension()` drives a reactive layer from the nearest hunter
  every frame; compressor on master and default volume up to 0.8; separate saved MUSIC and
  EFFECTS buses with a SETTINGS screen (keyboard and pad).
- **Difficulty, measured.** 3 lives + respawn in the bot; new **beginner** skill (0.30 s
  reactions, no overclock, weak threat reading); quiet **mercy** in the sim (daemon speed
  −3 % per death this grid, max −9 %, noted in small print). Table re-tuned so the speed gap
  now runs 1.20 → 0.85 tiles/s instead of 1.20 → 0.95 with angrier mid grids.

**Measured this iteration (tools, not vibes):**

- `python3 mazecheck.py mazes.json`: all six grids 0 dead ends, 0 trap cells, 0 open 2×2,
  longest corridor 7, 1–2 warp rows. Unchanged, still green.
- Beginner bot (24 runs, seed 20241227, 3 lives): cleared
  **100 / 100 / 92 / 79 / 67 / 50 %** with deaths/run 0.29 → 2.25 — a gentle ramp.
- Greedy bot (16 runs): 100 % through grid 5, 94 % on grid 6, deaths 0.19 → 0.94.
- Survive bot (12 runs, seed 3131): 170 s cap-hugging on grid 1 → 42–65 s on grids 4–6.
- Headless Chromium: zero console errors; keyboard and emulated standard gamepad driven
  through title → menu → settings (sliders persist) → ready → play → overclock (RT drains
  the meter) → pause → death → respawn (mercy=1, daemonSlow=0.970, lives 2) → game over →
  victory; screenshots inspected for all six themes, HUD, pen, pause and settings.

**Verified:** everything above, in the real engine and a real headless browser.
**Not verified (honest list):** the human ear — the audio mix, tension layer and per-key
leads were checked for errors and for responding state, not by listening; gamepad rumble on
real hardware; performance on weak GPUs (static layers + one lightmap should be fine, but
only 60 fps on this machine was measured); `file://` mode this round (same script layout as
round 2, where it passed).

**Found and fixed while testing:** settings panel clipped its BACK row; daemon-core label
under the gate bars; `·` glyph missing from the bitmap font; menu backdrop had no scene
before the first maze; a "beginner" that was far too clever made grids 1–4 free — the clumsy
profile plus the re-tuned table are what made the curve.

---

## Iteration 2 — game feel and juice  (planned)

- Feel pass on the death→ready→play rhythm: "READY" beat with the crew retreating visibly,
  maze-clear fanfare staged (popups cascade, bonus counted up).
- More particles: dot-eat sparkle trails, pen gate whoosh when a daemon leaves, tunnel warp
  flash, overclock afterimage ribbons; screen shake tuned per event.
- Camera micro-zoom on power pellet and daemon eat; brief slow-mo on each daemon eaten.
- Hover/idle animation on menus, animated transitions (wipe in theme colours) between screens.
- Re-measure: nothing difficulty-affecting, so bot curve must not move (assert with bot run).

## Iteration 3 — enemy readability + tutorialisation  (planned)

- First-grid onboarding without text walls: the first daemon release paced so a beginner
  survives it; subtle arrow hint at the first power cell.
- Danger vignette that pulses when a hunter is 2 tiles out of sight; audio ducking when
  frightened so the flee music reads.
- Daemon "callouts": brief flavour line on the ready screen per crew member.
- Re-measure: beginner curve must stay within ±5 pp; greedy must not exceed 100 %.

## Iteration 4 — options, accessibility, polish  (planned)

- Speed-assist option (±10 % daemon speed) clearly separate from mercy; colour-blind-safe
  crew palette check; remappable keys; pad dead-zone slider; per-theme contrast audit.
- Stats screen (per-grid best time, daemons eaten, deaths) persisted.
- Re-measure: mazecheck + bot unchanged with default options; verify options persist.

## Iteration 5 — final review pass  (planned)

- Full playthrough by a human on the 8BitDo pad (rumble, dead zones, audio wake flow).
- Audio mix pass on real speakers; reverb/ducking sanity; loudness A-weighting check.
- Performance profile at 1080p and after 10 minutes (GC, particle pools, lightmap reuse).
- Docs: README + ROADMAP final numbers, RESEARCH.md additions; tag "finished".

---

*Written during iteration 1; update the status lines after every pass.*
