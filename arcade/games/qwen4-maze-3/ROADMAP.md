# ROADMAP — GLIMMERLOOP

Plan of record: five iterations of ~60 minutes each, working the playtest review
gaps top-down and keeping the game runnable at every step. This file is the log:
what each iteration did, what was measured, and what is still open.

---

## Iteration 1 of 5 — DONE (2025-12-28)

Review gaps addressed, in the order they were listed:

1. **"The five mazes look alike."** — Fixed at the generator. `tools/gen_mazes.py`
   now stamps every sector onto its own silhouette mask (rectangle, octagon, cross,
   lens, house), tries multiple seeds per sector and keeps the first candidate that
   passes every constraint, and gives each sector its own tunnel rows, surge-star
   layout, start tile, hue, ambient scene and music key. The old output had four of
   five sectors with byte-identical stats; the new five differ in floor area
   (146–224), junction density (4.2–5.3 tiles/junction), tunnel count (1–2) and
   silhouette. `mazecheck.py`: 0 dead ends, 0 traps, 0 open 2×2, longest corridor
   ≤ 7 everywhere.
2. **"Too many 1×1 posts."** — Fixed by the same rewrite: the DFS carve plus
   2×2-aware repair pass produces long wall runs and real shapes (L/T/U masses,
   multi-tile blocks) instead of single-tile pillars; the renderer draws walls as
   rounded solid masses, not wires.
3. **"Flat look."** — Fixed in a full `js/game.js` rewrite: 1920×1080 cabinet
   layout with the maze centred and large-type HUD panels in the side margins;
   per-sector palette + wall/floor texture (grain, per-tile tint, top-edge
   highlight, contact shadows, triple neon rim); per-sector ambient scene outside
   the maze (grid, embers, spores, starfield, circuit traces); per-frame light
   mask punched around player, hunters and surge stars; vignette and mood per
   sector. Static maze + scene rasterised once per sector to offscreen canvases.
4. **"Characters are simple shapes."** — Fixed: eyes that look where each character
   goes, blinks, run bob, idle breathe, squash while dashing, per-hunter silhouettes
   (wobble diamond, squashing blob, rotating hex with armour plate, smoothed-rotation
   triangle), motion trails, panic/eaten body language.
5. **"Sound is continuous but inert."** — Fixed in `js/audio.js`: per-sector key /
   tempo / lead, proximity-reactive layers, brighter variation during a surge,
   dot-eating that climbs a scale per chain, dash/slip/munch/death/clear/gameover/
   victory effects, master compressor-limiter, separate saved music (80%) and SFX
   (85%) sliders. Public API kept compatible with the shell.
6. **"Gameplay has no visible progress or skills."** — Fixed in `js/core.js`
   (simulation stays pure/DOM-free): SECTOR PROGRESS meter (motes/total), PHASE DASH
   charged by motes and stars (1.75× burst that phases through hunters), MERCY
   PROTOCOL (−3% pack speed per death, max 3), per-maze difficulty ramp kept and
   re-measured with a clumsy-beginner bot mode.

Also done in this iteration: pause → B quits to title (with a 0.3 s guard so one
keypress cannot do both), `visibilitychange`/`blur` auto-pause, GO!/READY/SECTOR
CLEAR/pause/game-over/ending overlays, floating score popups, particles, screen
shake, hitstop and death slow-mo, `#sector=N` debug hook for screenshots.

### Measured

- `python3 mazecheck.py mazes.json` — all five sectors pass every constraint
  (table in README).
- `node test/bot.js 25` — competent bot: 25/25 clears on every sector, avg session
  63–71 s (requirement ≥ 60 s).
- `node test/bot.js 25 novice` — clumsy beginner: 25/25 clears, avg session
  53–55 s, first death ~15 s earlier than competent: the ramp is in the numbers.
  Full tables in `test/bot_results.txt`.
- Browser (headless Chromium, browser-check skill): zero console errors / missing
  files across boot→title→how-to→settings→run; keyboard and simulated gamepad
  paths both exercised end-to-end (menus, movement, pause, back); all five sectors
  screenshotted and judged as a player; dash correctly refuses below full charge.

### Verified by eye (screenshots)

Distinct silhouettes and palettes per sector; textured walls read as masses; HUD
meters move with real gameplay; hunter roster updates (IN THE PEN / PATROLLING);
settings sliders adjust and persist within the session; pause overlay and how-to
are legible at cabinet scale.

### Not verified / open for later iterations

- **Real audio**: headless Chromium has no audio device; the synth graph runs but
  nothing is heard. Needs one human listen on real speakers/headphones (levels,
  proximity layers, scale climbing).
- **Physical 8BitDo**: harness fakes a standard-mapped pad; the real pad's deadzone
  and button order are untested.
- **Human playfeel**: bot curves measure fairness, not fun. Dash charge rate
  (1 mote = 1/15) and mercy (3%/death) are first guesses.
- Scanline/vignette opacity is a CSS constant; may want a toggle if it reads too
  dark on some panels.
- Dash meter's "not ready" colour is the sector accent (red on FIRST LIGHT);
  may read as "danger" — consider a neutral grey-until-ready treatment.

### Decisions kept for future iterations

- `js/core.js` stays pure and DOM-free; the browser and `test/bot.js` must keep
  running identical simulation code.
- `js/audio.js` public surface (`ensure, isMuted, isReady, setDuck, setIntense,
  setProximity, setMaze, setMusicVol, setSfxVol, getMusicVol, getSfxVol, isDucked,
  sfx, toggleMute`) is the contract between audio and shell.
- Debug hooks are hash-gated (`#noscene`, `#nolight`, `#nohud`, `#sector=N`) and
  cost nothing when unused; keep them cheap rather than deleting.
- `hsl()`/`hsla()` in canvas gradients must use modern space syntax with `/` for
  alpha — comma alpha with space syntax throws.

---

## Iterations 2–5 — candidates (not committed)

Pick from here top-down each iteration; re-validate with mazecheck + bot tables +
browser-check after every change.

- Audio pass with a human ear: mix levels, proximity layer thresholds, surge
  variation loudness; add a simple in-game "music test" blip if needed.
- Accessibility: colour-blind-safe palette option (hunters also differ by shape
  and trail pattern), reduced-motion mode (no shake/hitstop), bigger HUD option.
- Per-sector hunter composition instead of the same four every sector (e.g. sector
  3 runs three hunters with faster release).
- One mechanic per sector beyond tunnels (e.g. NULL SECTOR's lens has a silent
  centre ring; CRIMSON CIRCUIT's roof row is one-way) — only if mazecheck stays
  green and the bot curves stay fair.
- Performance floor test on a low-end machine / software renderer.
- Polish: title-screen attract mode, sector-select practice mode after a first
  clear, end-screen stats cards.