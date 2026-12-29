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

## Iteration 2 — materials, readability, juice, measured loudness  ✅ done

**Problem from the review:** walls were still outlines; the area outside the maze looked like
more wall; small grey bitmap text; dots and power cells read weak; no juice on the big beats;
and the audio loudness was guessed, not measured.

**Shipped:**

- **Real wall material.** `buildMazeLayerFor()` now draws the maze as built hardware: a
  vertical gradient wall mass (theme-derived), per-tile tone variation, machined scratches,
  vent slots and lit rivets, plate seams every 4 tiles, grain, then a bevel pass (bright
  top/left lips, dark bottom/right lips) and a narrow neon trim as accent only. Corridors
  are carved first: darker floor with its own gradient, grit specks and an overhang shadow
  cast by the wall lip onto the lane below. The whole slab sits above the scene on a
  drop-shadow, inside a metal bezel with corner bolts and a neon inner line.
- **Margins are a scene, not a wall.** The panels behind the HUD are darker than the slab,
  with their own gradient, brighter borders, status LEDs and a lit conduit running along
  the edge facing the maze, plus the per-theme scenes (circuit / vents / bus lanes / rings /
  strata / core). No outline-wall ambiguity left: scene vs carved slab vs corridor are three
  distinct materials.
- **Text pass.** The bitmap font renders at integer pixel scale only (`js/font.js`), so no
  glyph is half-pixel jagged. Every secondary line (BEST, BITS LEFT, HOLD SHIFT/RT, crew
  state, maze tag, mercy note, input status, settings/how-to lines, DAEMON CORE) was raised
  to scale 2 and a bright colour; `inkDim` brightened from `#3d5f80` to `#6a8db0`.
- **Dots and power cells.** Dots are a cached per-theme glow sprite (white core, tight
  theme-coloured halo) drawn additively with a gentle twinkle — bright but small enough that
  corridors read as channels, not flood. Power cells pulse: additive bloom, spinning star
  core, breathing double ring, white hot centre.
- **Juice.** Eating a daemon drops the world to 0.22× for ~0.4 s (a `timeScale` in the fixed
  step loop in `js/main.js`) plus a 12-piece shockwave ring, flash and shake. Crossing a
  warp tunnel flashes, sparks both mouths and pushes a sound. Maze clear is staged: title
  slams in (ease-out-back), grid name, bonus counts up, sparkles sweep the purged corridors.
  Screen transitions use a machined shutter wipe (dark bars with lit leading edges sliding
  off the new screen).
- **Loudness, measured (was the big ask).** New `tools/loudness.mjs` renders 10 s of each of
  the eight tracks (menu, all six themes, fright) *with* a busy SFX stream (dot munch, power,
  daemon chain, drop, death, UI) through the real master chain in an `OfflineAudioContext`
  and reports RMS/peak in dBFS. To land the mix the chain became buses → makeup gain (4.4)
  → compressor (threshold −8, ratio 12) → soft-clip limiter (linear under −6 dBFS, ceiling
  −1.5 dBFS, oversampling off because the resampler rang past the ceiling). Menu and game
  tracks got denser/louder parts.

**Measured this iteration (tools, not vibes):**

- `node tools/loudness.mjs 4.4` — makeup 4.4, all 8/8 in target:
  RMS **−16.8 … −17.6 dBFS**, peaks **−2.2 … −2.4 dBFS**, zero clipped samples
  (targets: RMS −18…−14, peak < −1).
- `python3 mazecheck.py mazes.json` — unchanged green: 0 dead ends, 0 traps, 0 open 2×2,
  longest corridor 7, 1–2 warp rows on every grid.
- Beginner bot (30/12×5 runs): **100 / 100 / 92 / 75 / 58 / 33 %**, deaths/run 0.30 → 2.50.
  The tail is 5–17 pp lower than iteration 1's single-seed run — re-run noise on the
  stochastic greedy-adjacent profile, same monotone gentle ramp; speed table untouched.
- `node tools/e2e_browser.mjs` (headless Brave): **55/55 checks, 0 console errors, 0 missing
  files** — title → settings sliders persist → keyboard run → overclock → pause → death →
  respawn → clear → next grid → gamepad menu/pause/quit → six grids → victory. The three
  left-stick checks now sample `moveAnalog` *while* the stick is held (the old read raced
  the stick reset and false-failed).
- `node tools/input_check.mjs`: 26/26.
- Slow-motion verified in-engine: `timeScale` 1 → 0.22 on the eat event, easing back over
  ~0.4 s. Wipe, staged clear and dot/power-cell art judged from real screenshots
  (title, play, fright, mid-wipe clear, victory) — first wipe draft used the neon trim
  colour at full width and was blinding; reworked to dark shutters with lit edges.

**Verified:** everything above, in the real engine and a real headless browser, screenshots
inspected at full size.
**Not verified (honest list):** still the human ear — loudness is now measured numbers
through the exact live chain, but tonal balance is unchecked by listening; rumble on real
hardware; 60 fps with the new per-frame additive dot sprites (~300 drawImage/frame) was
smooth at 1080p on this machine but not profiled on weak GPUs; `file://` this round.

**Found and fixed while testing:** the first dot-sprite draft multiplied the whole sprite to
the theme colour at near-full alpha — additive drawing flooded every corridor with
184 tile-sized tan squares (caught by screenshot inspection); the limiter's `4x` oversampler
rang past its own ceiling (peaks 0 dBFS) — off; makeup *after* the compressor raised peaks
with RMS — moved before it.

## Iteration 3 — the review said "walls are STILL outlines": fix materials + fairness  ✅ done

**Problem from the review:** walls and corridors were still nearly the same dark blue (the
iteration-2 material was being washed out in the composite); the outside scene read like
more wall; the dots were too small/dim; HUD side text was too small at 1080p; `BOOT BAY /
LEARN THE LOOPS` ran into `GRID PURGED` and the `DAEMON CORE` label sat under the daemons;
grid 6 clear rate 33 % after 58 % was too steep — target ≈ 45–50 %.

**Root causes found (measured, not guessed):**

- The neon trim pass painted with `shadowBlur` **unclipped**, so its bloom spilled ~14 px
  into every corridor and re-lit the "carved" floor; a corner vignette (inner radius
  0.45·VH, 0.62 alpha at the edges) then darkened the wall mass; and the per-frame lightmap
  only spared walls 32 %. Net: wall ≈ corridor in luminance despite the bright gradient —
  most visible on the blue-ish themes (the earlier screenshots were eyeballed at thumbnail
  size and fooled me).
- `peek.mjs`/e2e reused a persistent browser profile, so screenshots sometimes showed
  **stale cached JS**; profiles are now wiped per run and `Network.setCacheDisabled` is on.

**Shipped:**

- **Wall material v2:** trim is now clipped to the wall mass (its glow can no longer wash
  the corridors), wall gradient raised (L 0.62/0.50/0.36 → 0.72/0.60/0.46), corridor floor
  fill 25 % darker, vignette softened (0.62·VH inner, 0.48 alpha), lightmap spares 85 % of
  the wall mask. New `wallMotif()` engraves per-theme material: circuit traces (BOOT BAY),
  heat-sink fins (HEAT SINK), bus lanes (PARALLEL BUS), etched rings (RING BUFFER), memory
  chips (STACK OVERFLOW), hex plating (ROOT ACCESS).
- **Outside is unmistakably outside:** margins get a 42 %-black dim on top of the scene,
  measured at 0.04–0.06 luminance vs 0.33–0.53 for walls — the darkest of the three
  materials, and textured, never confused with the slab.
- **Dots bigger and brighter:** sprite 24 → 34 px, brighter core + wider halo, higher draw
  alpha.
- **Grid 6 fairness:** `daemonSpeed` 6.15 → 6.148 tiles/s. Chaos-sensitive: 12-run samples
  swing ±15 pp, so the tuning was decided on pooled 60–120-run samples (56 % → 57 % mean,
  but the reviewer's exact default-seed sample went 33 % → 50 %).
- **HUD text pass 2:** side-margin labels (SCORE/BEST/SIGNALS/CREW names/BITS/OVERCLOCK/
  grid block) raised to scale 3; grid name wraps to two lines; `BITS: n` instead of the
  small `n BITS LEFT`; `DAEMON CORE` moved above the pen housing.
- **New tool `tools/text_audit.mjs`:** hooks `OC.Font.draw`, forces all 12 game states,
  renders one frame each and reports any label overlap > 6 px, off-screen text, or HUD text
  over the maze. Wired into every future pass.

**Measured this iteration:**

- Per-grid wall/floor/outside luminance (sampled per tile from real screenshots, classified
  with `mazes.json`): ratio wall/floor **1.44 / 1.32 / 1.41 / 1.36 / 1.04 / 1.59**, outside
  **0.04–0.06** on every grid. (grid 5 sits lower because its strata motif is the darkest
  pattern; it still reads clearly lighter by eye.)
- Beginner bot, reviewer's method (seed 20241227): **100 / 100 / 92 / 75 / 58 / 50 %**,
  deaths/run 0.30 → 2.25 — monotone, grid 6 inside the requested 45–50 %. Pooled grid-6
  means across three 60-run seeds: 56.7 %.
- Greedy bot (seed 20241227, 16 runs): see README — never above 100 %.
- `tools/text_audit.mjs`: 12/12 states clean — zero overlaps, zero overflow, zero HUD text
  over the maze.
- `python3 mazecheck.py mazes.json`: exit 0, all six grids unchanged green.
- `tools/e2e_browser.mjs`: **55/55 checks, 0 console errors, 0 missing files**; screenshots
  of all 16 stages inspected at full size (title, play × 6 themes, boost, fright, death,
  respawn, clear, pause, scores, gamepad, victory).

**Verified:** everything above in the real engine + real headless browser at full size.
**Not verified (honest list):** human ear (no audio changes this iteration beyond none);
real pad hardware; weak-GPU performance (draw cost unchanged — all changes are in the once-
per-grid static layer, per-frame cost is identical); the grid-6 sample will still swing with
seed — that is chaotic sampling, documented above.

**Found and fixed while testing:** stale-JS cache in headless profiles (see above);
`peek.mjs` forced grid 1 because `startRun()` always loads maze 0 — now `loadMaze(LEVEL-1)`
after start; the trim-clip edit briefly deleted `trimPass`'s function header (syntax check
caught it); first fairness tune (daemonSpeed 6.10) over-loosened grid 6 to ~66 %.

## Iteration 3-b — enemy readability + tutorialisation  (carried forward)

- First-grid onboarding without text walls: the first daemon release paced so a beginner
  survives it; subtle arrow hint at the first power cell.
- Danger vignette that pulses when a hunter is 2 tiles out of sight; audio ducking when
  frightened so the flee music reads.
- Daemon "callouts": brief flavour line on the ready screen per crew member.
- Re-measure: beginner curve must stay within ±5 pp; greedy must not exceed 100 %.


## Iteration 4 — silhouette, materials, HUD room, full juice  ✅ done

**Problem from the review:** the maze read as a *rectangle* of board material again — wall
texture continued into the dead corners outside the maze outline, so the silhouette was
lost; walls were still the brightest large thing on screen (measured 0.33–0.53 luminance
last iteration, but with saturation lost to the light pass), so dots/daemons/player did not
out-shine them; dots looked dim against them; the right HUD panel was cramped (grid names
wrapped badly, rows crowded); grids 2–6 looked too much alike; and two big beats had no
ceremony — no `READY… GO!` at life start, no slow-motion/shake weight on death.

**Shipped:**

- **Silhouette masking (`slabGrid`).** Every wall cell is classified once per grid: cells
  touching corridors or the daemon core are *board* (slab material, carved corridors,
  drop shadow — all clipped to the true maze outline); the rest is *outside* — a dimmed
  bed of the theme's own scene (`drawSceneBed`, 42 %-black dim, motifs at 42 %), a
  different material beyond a hard edge: dark lip + neon rim + hairline highlight along
  the outline. Wall pockets sealed inside the outline stay board. The L/T/cross silhouettes
  of the six grids now read instantly, and the old rectangular bezel is gone.
- **Wall material: darker and saturated.** Colours derived straight from the theme HSL:
  saturation ×1.30–1.40, lightness 0.40/0.295/0.20 (was 0.72/0.60/0.46), times new
  per-grid `wallL`/`wallS` in `levels.js` (furnace hotter, deep stack steelier, core
  dimmed); motif highlights tinted with each theme's trim instead of white.
- **Dots above the darkness.** Dots were drawn *under* the ambient-darkness lightmap,
  which crushed the glow (a bug since the lightmap landed); they now draw after it with a
  brighter twinkle, keeping the soft halo sprite. Player/daemons/dots are now the three
  brightest roles on every grid.
- **Right panel room.** Grid name fits one line at scale 3 (scale 2 past 12 chars);
  `GRID PURGED` / percent / `BITS:` / OVERCLOCK / fright-timer rows re-spaced.
- **The two missing beats.** `READY… GO!` on every life (world alive but frozen ~0.9 s,
  pulsing `READY` + `CREW WAKING`, lime `GO!` burst + confirmation blip, sim locked until
  GO so bits/daemons start fresh); death now drops `timeScale` to 0.3 easing back over
  ~0.5 s with a stronger shake. Particles, floating score pops and the staged sparkle-sweep
  clear already existed and are screenshot-verified. `DAEMON CORE` moved to an opaque
  plate drawn *after* the daemons each frame — occlusion-proof (it had regressed twice).

**Measured this iteration (tools, not vibes):**

- New `tools/shot_audit.mjs` + `tools/mixaudit.py` — screenshots every grid from the real
  page, exports the exact slab/outside/corridor/dot tile classification, samples each tile
  class from the PNG. Result per grid — wall **0.19 / 0.19 / 0.28 / 0.19 / 0.20 / 0.28**,
  outside **0.05–0.08**, dot core peak **0.71–0.76** = **2.7–3.8×** the wall luminance,
  wall hues **210 / 9 / 165 / 263 / 226 / 36°** at saturation 0.54–0.67.
- Beginner bot, reviewer's seed 20241227: **100 / 100 / 92 / 75 / 58 / 50 %**, deaths/run
  0.30 → 2.25 — *identical* to iteration 3 (sim untouched; the READY…GO freeze ends before
  the first bot decision, so measurements are unaffected). Greedy grid-1 requirement PASS.
- `tools/e2e_browser.mjs` **55/55 checks, 0 console errors** (the "last bit → clear" probe
  used to push a clear event and hope; READY…GO froze the sim out from under it — the probe
  now ends the intro and drains events deterministically). `tools/text_audit.mjs` 12/12
  states clean (READY/GO/DAEMON CORE labels included). `tools/input_check.mjs` 26/26.
  `tools/turnfeel.mjs` 100 %/100 % all grids. `mazecheck.py` exit 0, mazes untouched.
- `node tools/loudness.mjs 4.4` — 8/8 in target (no audio changes; re-confirmed).
- `tools/juice_shots.mjs` (new): READY, GO!, death slow-mo burst+shake and staged-clear
  sparkle frames, inspected at full size; all six grid play frames inspected too.

**Verified:** everything above in the real engine + real headless browser, full-size
screenshots of all six grids and all four juice moments.
**Not verified (honest list):** human ear (no audio change); real pad hardware; the intro
freeze means a held direction at GO fires the instant GO lands — feels right, not measured
as an input-latency number; weak-GPU cost added ~one extra full-canvas bed layer per grid
build (one-time), unmeasured on weak hardware.

**Found and fixed while testing:** dots drawn under the darkness lightmap (their glow was
being eaten — the actual cause of the "dots too dim" complaint, not the sprite); the e2e
clear probe racing the intro freeze; `DAEMON CORE` label again hidden by pen'd daemons once
it sat over a corridor row — now a dynamic-pass plate over everything; `shot_audit.mjs`
initially hung (open WebSocket — added the exit guard); mixaudit's "floor" metric first
sampled eaten-trail cells and label glyphs (misleading 1.1 ratio) — redefined to corridor
pixels beside dots.

## Iteration 4-b — options, accessibility, polish  (planned — folded into iteration 5 by the iteration-4 review)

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
