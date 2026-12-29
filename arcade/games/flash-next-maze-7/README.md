# OVERCLOCK — a neon maze-chase

An original arcade maze-chase in the spirit of the 1980 classics, with a 2026 neon identity:
you are a lone process eating **data bits** out of six machine grids while a crew of
**daemons** hunts you through them. Everything — art, sound, font, mazes — is generated in
code. No images, no audio files, no font files, no libraries, no network.

**Round 2 rebuilt the mazes, the enemy brains, the movement and the pacing from scratch.**
**Round 3 grew the game to a full 1920×1080 16:9 arcade scene**: themed per-maze worlds with
real depth, a big readable HUD in the side margins, characters you can read at a glance,
louder reactive chiptune with saved volume sliders, and a measured difficulty curve that a
beginner bot says clears gently from 100 % down to 50 %.
**Round 5 made the material survive the composite**: the neon trim is clipped to the wall
mass so its glow no longer washes the corridors, the wall gradient is lighter and engraved
with a per-theme pattern (circuit traces, heat-sink fins, bus lanes, etched rings, memory
chips, hex plating), the outside scene is dimmed darkest of all, dots are 34 px and bright,
HUD side text got a size pass, and a `tools/text_audit.mjs` sweep proves no label overlaps
anywhere on any of the 12 screens. Wall:corridor luminance is now 1.3–1.6:1 per grid.

**Round 4 made it look and feel like a machine**: walls are solid machined material with
bevels and shadows instead of outlines, the margins are a scene you never confuse with the
grid, every HUD word is crisp and bright, bits and pulse cells actually glow, catching a
daemon slows time, screens change behind a shutter wipe — and the whole soundtrack now
measures **RMS −16.8 … −17.6 dBFS, peaks −2.2 dBFS**, run through an `OfflineAudioContext`
tester (`tools/loudness.mjs`).

**Round 6 cut the maze out as a silhouette and finished the juice**: board material exists
only *inside* the maze outline — beyond that edge is a dimmer, different scene with a lit
neon rim — walls dropped to 0.19–0.28 luminance (saturated, theme-derived) so bits, daemons
and the player are the brightest things on screen (dot cores measure 2.7–3.8× the wall),
every grid has its own wall lightness/saturation so grids 1–6 read apart at a glance, the
right HUD panel got room (grid names fit on one line), and every life now opens with
`READY… GO!`, dying slows the world to 0.3× with a heavier shake, and the `DAEMON CORE`
plate can never be hidden by the daemons again. New `tools/shot_audit.mjs` +
`tools/mixaudit.py` measure those luminances from real screenshots.
See [What changed in round 6](#what-changed-in-round-6),
[round 5](#what-changed-in-round-5), [round 4](#what-changed-in-round-4),
[round 3](#what-changed-in-round-3) and [round 2](#what-changed-in-round-2)
at the bottom, `ROADMAP.md` for the five-iteration plan, and `RESEARCH.md`
for the design notes and sources behind it.

## How to start

No server needed. **Double-click `index.html`** (or drag it into a desktop browser: Chrome,
Chromium, Brave, Edge, Firefox). Everything is plain local `<script>` tags, so `file://`
works — verified below.

If you prefer http:

```sh
python3 -m http.server 8000        # then open http://localhost:8000
```

Sound needs **one key press, click or touch** before it can start — that is a browser rule,
not a choice (see [Sound and the gamepad](#sound-and-the-gamepad)).

## Controls

Keyboard, and any **standard-mapping gamepad** — the target pad is the 8BitDo Ultimate 2
Wireless on its USB receiver. The gamepad works everywhere, menus included, and can be
plugged in at any moment (`PAD` lights up bottom-right).

| Action          | Keyboard                  | 8BitDo Ultimate 2 (standard mapping) |
|-----------------|---------------------------|--------------------------------------|
| Move            | Arrows or WASD            | D-pad **or** left stick              |
| Confirm / start | Enter or Space            | **A**                                |
| Back            | Esc or Backspace          | **B**                                |
| Pause           | P                         | **Start**                            |
| Overclock       | Hold Shift                | Hold **RB** or **RT**                |
| Toggle sound    | M                         | menu item **SOUND**                  |
| Volumes         | menu → SETTINGS (sliders) | menu → SETTINGS (stick)              |

You keep sliding until you turn or hit a wall, like the arcade original. The pad rumbles
when you are bitten, when you eat a daemon, and when you die.

## The goal

- **Win:** purge all six grids — eat every data bit in each one. Clearing `ROOT ACCESS`
  ends the run with the `ROOT ACCESS GRANTED` screen.
- **Lose:** three lives. A sober daemon touching you costs one. When they are gone the run
  ends on `SYSTEM HALT`, and the score is stored.
- Extra life every 15 000 points, and **one free life for clearing a maze without dying**
  (`CLEAN SWEEP +1 LIFE`). Lives cap at 5.

## The grids

All six are generated by `tools/gen_mazes.py` (and `--fixposts` repairs post-merge them) and
validated by `mazecheck.py`. No dead ends, no trap corridors, no rooms, no corridor longer
than 7 tiles, and at most a handful of loose 1×1 wall posts — the bars you see are long
slabs, not pegs (see the maze-rules table below for the post count).

| # | Grid            | Pitch                                             | Bits | Tunnels | Crew |
|---|-----------------|---------------------------------------------------|------|---------|------|
| 1 | `BOOT LOOP`     | learn the loops, two warp rows                    | 164  | 2       | 4    |
| 2 | `HEAT SINK`     | long straight runs, two warp rows                 | 170  | 2       | 4    |
| 3 | `PARALLEL BUS`  | parallel buses, few turns, two warp rows          | 167  | 2       | 4    |
| 4 | `RING BUFFER`   | one ring road, one warp row, the Warden joins     | 169  | 1       | 5    |
| 5 | `STACK OVERFLOW`| tight and twisty, worst sight lines               | 172  | 1       | 5    |
| 6 | `ROOT ACCESS`   | the biggest grid, fastest crew                    | 180  | 1       | 5    |

**The crew** (each has its own eyes, colour, shape and bad habit):

| Daemon            | Habit                                      |
|-------------------|--------------------------------------------|
| `SENTINEL` (red)  | walks straight at the last place it saw you |
| `PHANTOM` (blue)  | cuts you off a few tiles ahead of you       |
| `STALKER` (violet)| hangs back, pounces from range              |
| `DRIFTER` (amber) | roams, half-commits, unpredictable          |
| `WARDEN` (green)  | shadows the tile behind you, joins from grid 4 |

Every daemon alternates **wander ↔ hunt** phases and you can read which one it is:
a **blue ring** means it is on its own round, a **red ring** means it is coming for you, and
a white shockwave ring marks the moment it flips. Its eyes and a short line of dots ahead of
it show where it is heading. They see you only within a few tiles and forget where you were
a moment later, they sometimes take the second-best route, and they refuse to pile up on each
other. They leave the pen one at a time (the first a few seconds in), they slow down in warp
tunnels, and they slow down at every corner they turn.

**Pulse cells** (pink squares) frighten the crew: they turn blue, run away at 62 % speed, and
are worth 200/400/800/1600… if you eat them. The effect is long in grid 1 (8 s) and short in
grid 6 (3.8 s), and the last two seconds flash. **Data drops** (amber chips) appear
periodically for 400 points.

**Overclock** (`SHIFT` / `RB` / `RT`): 1.45× speed for as long as the meter lasts. It is
earned, not free — it charges from the bits you eat (+0.011 each) and slowly refills
(0.13/s), drains at 0.42/s while held, needs 22 % charge to start, and locks out for 1.2 s
after it runs dry. You are already 1.1–1.25 tiles/s faster than any daemon; overclock is the
escape button, not the cruise control.

## Why it should feel fair

- The simulation runs at a fixed 120 Hz step, so speed is identical at 30, 60 or 144 fps.
- **Turn buffering + corner assist.** A direction pressed up to 0.42 tiles *after* passing a
  junction centre is still executed, and a direction pressed before the junction is held for
  0.55 s so it fires the moment you arrive. Reversing is always available instantly.
- **Small hitboxes:** player radius 0.30, daemon radius 0.27, they only collide at 0.50 tiles,
  so hugging a corner genuinely misses.
- After a death: a short slow-motion pause, the crew walks back to its pen, the grid keeps the
  bits you already ate, and the next life starts after a beat (`ENTER` skips the wait).
- **Quiet mercy:** every death in a grid teaches the crew to walk 3 % slower (up to three
  times, so at worst 9 %). It is never announced with a popup — the crew board notes it in
  small print, and the bot measures with it.
- Grid 1 is deliberately gentle: 4 daemons, 10–15 s wander phases, 2.5 s hunts, weak eyes
  (5 tiles of sight, 2 s of memory), and two warp rows.
- Difficulty then rises on every axis at once: daemon speed, hunt/wander ratio, release times,
  sight, memory, the fifth daemon, and shorter power pellets.

## Tools and measured results

```sh
python3 mazecheck.py mazes.json                      # maze rules
node tools/bot.mjs 1 30 --seed 909                   # bot, one grid
node tools/bot.mjs --seed 909 --runs 20              # bot, all grids, clumsy beginner
node tools/bot.mjs --skill greedy --runs 16          # bot, all grids, skilled play
node tools/bot.mjs --seed 3131 --runs 12 --survive    # bot, raw dodging room
node tools/turnfeel.mjs                              # does the maze take your turns?
node tools/loudness.mjs 4.4                          # measure mix loudness in the browser
node tools/e2e_browser.mjs                           # full keyboard+pad playthrough, screenshots
node tools/text_audit.mjs                            # label overlap/overflow sweep of all screens
node tools/shot_audit.mjs /tmp/audit && python3 tools/mixaudit.py /tmp/audit  # wall/floor/dot luminance
node tools/juice_shots.mjs /tmp/juice                # READY / GO / death slow-mo / clear screenshots
python3 tools/gen_mazes.py --report --art --budget 40  # regenerate the grids
```

The bot (`tools/bot.mjs`) loads the **exact** engine files the browser loads — `js/utils.js`,
`js/mazes.js`, `js/levels.js`, `js/maze.js`, `js/entities.js` — through `vm`, so there is one
set of rules. It plays with **3 lives and respawns**, so its clear rate measures a whole run
of a grid like a player gets. Two skills:

- **beginner** (default): thinks every 0.30 s instead of 0.05 s, never touches the Overclock,
  underestimates wandering daemons and keeps eating dots even while the crew flees;
- **greedy**: fast reactions, flees well, hunts fleeing daemons, spends Overclock to break chases.

### Maze rules — `python3 mazecheck.py mazes.json`

| Grid | floor | dead ends | trap cells | open 2×2 | longest corridor | tiles per junction | 1×1 wall posts |
|------|-------|-----------|------------|----------|------------------|--------------------|----------------|
| 1 BOOT LOOP      | 165 | 0 | 0 | 0 | 7 | 5.9 | 4 |
| 2 HEAT SINK      | 171 | 0 | 0 | 0 | 7 | 5.0 | 2 |
| 3 PARALLEL BUS   | 168 | 0 | 0 | 0 | 7 | 5.2 | 5 |
| 4 RING BUFFER    | 170 | 0 | 0 | 0 | 7 | 6.1 | 2 |
| 5 STACK OVERFLOW | 172 | 0 | 0 | 0 | 7 | 6.4 | 5 |
| 6 ROOT ACCESS    | 181 | 0 | 0 | 0 | 7 | 6.2 | 3 |

Every grid passes: zero dead ends, zero cells that are cut off if one corridor is closed
(= no trap corridors), no open 2×2 blocks (corridors are one tile wide), nothing longer than
7 tiles without a junction, and a choice every 5–7 tiles. The last column is new: the old
grids had 14–22 loose 1×1 wall posts each; `tools/gen_mazes.py --fixposts` merged them into
bars and corners (now 2–5 per grid, average 3.5) by closing a corridor tile next to each
post — only where a re-check confirms the maze still passes every rule above and closes each
post into real wall material.

### Turning — `node tools/turnfeel.mjs`

1 500 random turns per grid, with the direction pressed anywhere from 0.1 tiles before the
tile centre up to 0.45 tiles past the junction centre, plus 1 500 random mid-corridor
reversals:

| Grid | turns taken | reversals |
|------|-------------|-----------|
| 1–6, all | **1500/1500 = 100 %** | **1500/1500 = 100 %** |

No turn is ever eaten, which was the main complaint about round 1.

### Bot — beginner skill (default), 3 lives per grid, seed 20241227, 30 runs each (re-run after round 7)

| Grid | cleared | died out | avg deaths/run |
|------|---------|----------|----------------|
| 1 BOOT LOOP      | 30/30 (100 %) |  0/30 | 0.30 |
| 2 HEAT SINK      | 29/30 ( 97 %) |  1/30 | 0.40 |
| 3 PARALLEL BUS   | 28/30 ( 93 %) |  2/30 | 1.03 |
| 4 RING BUFFER    | 28/30 ( 93 %) |  2/30 | 0.97 |
| 5 STACK OVERFLOW | 24/30 ( 80 %) |  6/30 | 1.53 |
| 6 ROOT ACCESS    | 21/30 ( 70 %) |  9/30 | 1.77 |

This is the tuning target: a clumsy player nearly always clears grid 1, and the clear rate
steps down gently — 100 → 97 → 93 → 93 → 80 → 70 — with no cliff, while deaths per run climb
smoothly (0.30 → 1.77 of 3 lives). Round 7 rebuilt every grid's wall layout (see the post
merge above), and a post-free maze is measurably kinder to a beginner — fewer panicked
micro-decisions at pegs. So the daemon speeds were re-tuned on the new grids: grid 5
6.05 → 6.10 and grid 6 6.148 → 6.44 tiles/s (the player stays faster at 6.95 / 7.0, and the
mercy slowdown still applies). The sim is chaotic at this sample size: the same seed moved
grid 6 from 73 % to 80 % with one 0.1 tile/s step, so treat each number as ±10 points.

### Bot — greedy skill, 3 lives per grid, seed 20241227, 12 runs each (re-run after round 7)

| Grid | cleared | died out | avg deaths/run |
|------|---------|----------|----------------|
| 1 BOOT LOOP      | 12/12 (100 %) | 0/12 | 0.08 |
| 2 HEAT SINK      | 12/12 (100 %) | 0/12 | 0.17 |
| 3 PARALLEL BUS   | 11/12 ( 92 %) | 1/12 | 0.50 |
| 4 RING BUFFER    | 12/12 (100 %) | 0/12 | 0.67 |
| 5 STACK OVERFLOW | 12/12 (100 %) | 0/12 | 0.75 |
| 6 ROOT ACCESS    | 12/12 (100 %) | 0/12 | 0.58 |

A practiced player clears the whole run and still loses lives on the back half (0.6–0.8
deaths/run). Requirement — *grid 1 cleared, and never a guaranteed death* — **PASS**.

### Bot — survive mode, pellets topped up so the maze is never finished

This measures raw dodging room: how long a decent player can stay alive when the grid never
empties and the crew never gets a break. 12 runs per grid, seed 3131, 180 s cap.

| Grid | survived (avg) | min | hit the cap | crowded (avg / worst) |
|------|----------------|-----|-------------|-----------------------|
| 1 BOOT LOOP      | 147.3 s |  34.3 s | 8/12 | 0.01 / 2 |
| 2 HEAT SINK      | 135.8 s |  30.9 s | 5/12 | 0.00 / 2 |
| 3 PARALLEL BUS   | 115.9 s |  18.4 s | 5/12 | 0.01 / 2 |
| 4 RING BUFFER    |  57.9 s |  21.3 s | 0/12 | 0.01 / 2 |
| 5 STACK OVERFLOW |  69.0 s |  14.0 s | 0/12 | 0.01 / 2 |
| 6 ROOT ACCESS    |  56.9 s |   6.3 s | 0/12 | 0.02 / 2 |

The trend falls from a grid that barely threatens a competent player (147 s, most runs hit
the cap) to grids that kill one inside a minute. It is not perfectly monotone — each grid's
shape has a personality (long straights favour the Sentinel, twists favour the Stalker) —
and that is fine: the *clear-rate* curve above is the pacing metric, this one is the
fairness floor. Requirement — *grid 1 average ≥ 60 s* — **PASS**.

### Browser and gamepad

Tested headlessly with a real Chromium (Brave) build, both from `file://` and over http.

- `file://` (double-click): all six grids load, localStorage available, **zero console
  errors, zero failed requests** through title → menu → play → death → respawn.
- Keyboard: boot, menu navigation, `ENTER` to start, arrows to move and eat, `P` pause
  (RESUME / RESTART MAZE / QUIT RUN), `ESC` back, `M` sound, `SHIFT` overclock (meter drained
  0.42/s and recharged after it emptied), `ENTER` through death, level clear, game over and
  the victory screen; scores persist to the HIGH SCORES list.
- Every life opens with `READY… GO!`: the world is drawn alive but frozen, `READY` pulses
  for ~0.9 s, `GO!` flashes with a confirmation blip, and only then do you and the crew
  move. Caught daemons slow the world to 0.3× (easing back over ~0.5 s) with a heavier
  shake — captured in screenshots by `tools/juice_shots.mjs`.
- Gamepad (emulated standard pad): `A` starts, D-pad moves the player and eats bits,
  `Start` pauses and resumes, menus navigate with the D-pad. Confirmed by reading game state
  after each button, not just by screenshots.
- Screens checked as screenshots, not just exit codes: boot, attract-mode title, main menu,
  settings (volume sliders move and persist), how-to-play, high scores, ready screen, play
  in all six themes, frightened chase, pause, death slow-motion, respawn with mercy, game
  over, victory.
- The simulation costs ~5 µs per 120 Hz step; the browser holds 60 fps at the full 1920×1080
  canvas with glow, lightmap, particles and the sequenced soundtrack running.

## Sound and the gamepad

Browsers only allow audio after *sticky user activation*, and **a gamepad button is not user
activation** — that is a platform rule, not a bug in this game. So OVERCLOCK boots into the
attract mode regardless, and shows `SOUND NEEDS ONE KEY PRESS OR CLICK FIRST (A GAMEPAD
BUTTON CANNOT WAKE THE AUDIO DRIVER)` until you press any key, click or tap once. After that
single activation the audio stays unlocked and you can play the whole game on the pad alone.

All sound is synthesized live with WebAudio: square/saw/triangle oscillators plus noise for
the SFX, and a three-track 16-step sequencer (`menu`, `game`, `fright`) that swaps with the
game state. `M` or the menu toggles it; the tab suspends and resumes the context.

Since round 3 the soundtrack is **per-grid and reactive**: every grid transposes and re-voices
the play track (key, tempo, lead waveform), dots play notes up a pentatonic scale in the
current key, and a tension layer (extra bass octave + hats) fades in as the nearest hunter
closes in. `M` or the menu toggles it; the tab suspends and resumes the context.

Since round 4 the loudness is **measured, not guessed**. `node tools/loudness.mjs 4.4` renders
10 seconds of every track (menu, all six grid themes, fright) with a busy stream of effects
through the exact live master chain — buses → makeup gain → compressor → soft-clip limiter —
in an `OfflineAudioContext`. Result: **RMS −16.8 … −17.6 dBFS, peaks −2.2 … −2.4 dBFS, zero
clipped samples on 8/8 tracks** (targets: RMS −18…−14, peak below −1). The chain itself does
this: a compressor (threshold −8 dB, ratio 12) squashes the loud peaks, a 4.4× makeup gain
lifts the whole mix into it, and a waveshaper soft-clips anything above −6 dBFS at a −1.5 dBFS
ceiling so it can never bite. MUSIC and EFFECTS keep separate saved sliders in SETTINGS.

## What's in here

```
index.html        boots the game (plain local scripts, no build step)
style.css         CRT-style letterboxed frame, scanlines, vignette
RESEARCH.md       round-2 design notes with sources: maze topology, control feel,
                  enemy readability, pacing, audio/gamepad constraints
ROADMAP.md        the five-iteration improvement plan and what each pass actually measured
mazecheck.py      maze-rule checker (dead ends, traps, corridor length, open blocks)
mazes.json        the six grids as text, for mazecheck.py
js/utils.js       grid constants, storage with in-memory fallback, screen shake, RNG hook
js/font.js        hand-coded 5×7 pixel bitmap font — every glyph drawn in canvas
js/audio.js       WebAudio synth: chiptune SFX + 3 sequenced music tracks, per-grid key/voice,
                  reactive tension layer, compressor, saved music/SFX buses
js/input.js       keyboard + Gamepad API (d-pad/stick, A/B/Start/RB/RT, rumble, hot-plug)
js/mazes.js       generated grid data: rows, pen, gates, berths, spawn, powers, drops, tunnels
js/levels.js      the pacing table: speeds, phases, release times, sight, memory, crew,
                  boost meter, hitboxes, and the per-grid visual+music themes —
                  the single source of truth for browser and bot
js/maze.js        runtime grid: pellets, gates, warp rows, pen reachability, BFS distance fields
js/entities.js    the simulation: walker movement with buffering + corner assist, player,
                  daemon personalities, sight/memory/noise/crowd-avoidance, drops, events
js/particles.js   sparks, trails, explosions
js/game.js        the shell: state machine, attract mode, menus, settings, the 16:9 scene
                  renderer (slab, light, characters), big side-margin HUD, scoring
js/main.js        audio unlock + fixed-timestep loop (with the daemon-eat slow-motion scale)
tools/gen_mazes.py     loop-maze generator (union of cycles → no dead ends by construction)
tools/bot.mjs          headless bot: greedy clears and survive measurements
tools/turnfeel.mjs     turn/reverse fairness probe on the real engine
tools/loudness.mjs     renders each track + SFX in an OfflineAudioContext, reports RMS/peak dBFS
tools/e2e_browser.mjs  full headless-browser playthrough, keyboard + emulated pad, screenshots
tools/text_audit.mjs   label overlap/overflow sweep across all 12 screens
tools/shot_audit.mjs   screenshots all six grids + exports the exact tile classification
tools/mixaudit.py      samples those screenshots per tile: wall/floor/outside/dot luminance
tools/juice_shots.mjs  screenshots of READY, GO!, death slow-motion and the staged clear
tools/peek.mjs         quick one-shot play-scene screenshot for visual review
tools/validate_mazes.mjs  round-1 checker for the old mirrored layouts (kept for reference,
                          no longer used — mazecheck.py is the round-2 gate)
```

## What changed in round 7

Round 6 passed the review; round 7 is pure polish plus the one structural fix the reviewer
kept asking for. Nothing about the rules, brains or themes moved.

1. **Wall posts are bars now.** The old grids carried 14–22 loose 1×1 wall pegs each. The
   generator gained a `--fixposts` pass: for every post it looks for a corridor tile that,
   once closed, welds the post into a bar, a diagonal join or an L (and as a last resort a
   two-tile bridge), then re-checks every maze rule and the daemon pen before accepting.
   The six grids went 17/20/15/16/22/14 → 4/2/5/2/5/3 posts with mazecheck still fully
   green. Full regrowth from scratch was tried first and rejected: it churned for minutes
   per grid to rebuild layouts the bots had already been tuned on, while the in-place
   merge keeps each grid *recognisably the same maze* (≤12 tiles closed).
2. **Bits got smaller.** The data-bit sprite shrank from 46 px to 26 px — roughly a third
   of the corridor width — with a tighter glow, so long corridors read as lines instead of
   string lights. Power pellets and data drops were left untouched and are now clearly the
   bigger objects. `mixaudit` on fresh screenshots: dots peak at 2.97–5.28× the wall
   luminance, walls 0.17–0.31, floor corners 0.09–0.11, outside ≤ 0.06.
3. **Walls got depth.** Each slab cell knows how far it sits from the nearest corridor, and
   the renderer uses it: corridor-facing faces get a lit top/left edge and a shaded
   bottom/right face, so slabs read as solid bars with thickness instead of one flat blue
   field, and the circuit motif fades out two or more tiles deep inside big slabs so the
   interiors go quiet.
4. **`DAEMON CORE` stopped floating.** The label was a dynamic plate that could hang over a
   corridor. It is now engraved into the wall material itself on the side of the pen away
   from the gates (static layer — it costs nothing per frame, and the label sweep over all
   twelve screens reports zero text over the maze).
5. **The side panels became panels.** Both flanks got matching machined frames — double
   border, inner accent line, corner bolts — and the HUD was rebuilt from one shared
   section helper so left and right share label size, divider style and rhythm: SCORE /
   BEST / SIGNALS / CREW on the left, MAZE / GRID PURGED (with a progress meter) /
   OVERCLOCK / status on the right. The CREW list is inset and can no longer run to the
   frame edge.
6. **Speeds re-tuned for the new walls.** A post-free maze is kinder to a panicking
   beginner, so grid 5 runs 6.10 tiles/s (was 6.05) and grid 6 6.44 (was 6.148), keeping the
   beginner curve monotone at 100 → 97 → 93 → 93 → 80 → 70 % over 30 runs per grid.

Everything was re-measured afterwards: mazecheck 6/6 with 0 dead ends / 0 traps / 0 open
2×2 / longest corridor 7, turnfeel 1 500/1 500 turns and reversals on all six grids, the
full keyboard+gamepad browser playthrough 55/55 checks with zero console errors, the 26
input checks, the twelve-screen label sweep clean, and the three bot tables above.

Still open: four grids keep 3–5 wall posts where the target was 0–2 (the merge stops when
the next closure would break a maze rule or close over 12 tiles), and the tail of the
beginner curve is gentler than round 6's (70 % on grid 6 against 50 %) — the post-free
grids are simply calmer to stumble through, and chasing the old numbers meant daemon speeds
the 12-run greedy table says are mean on a good day.

## What changed in round 6

Round 5's material survived the composite, but the review saw the maze as a rectangle of
texture again: wall material continued past the maze outline into the dead corners, the wall
was still the brightest large thing on screen (0.33–0.53 luminance) so dots and crew read
dim, grids 2–6 looked alike, the right HUD panel was cramped, and the two biggest beats —
life start and death — had no ceremony. Round 6 kept every rule, maze, brain and theme and
fixed exactly that:

1. **The maze is a silhouette now.** A new `slabGrid()` pass classifies every wall cell:
   material adjacent to corridors and the daemon core is *board* — the textured slab, carved
   corridors, drop shadow and all of it, clipped to the true maze outline. Everything beyond
   is *outside*: a darker, dimmed version of the theme's own scene (`drawSceneBed`), a
   different material with a hard edge — a dark lip, a neon rim and a hairline highlight
   trace the outline, so the L/T/cross silhouettes of the six grids read instantly. Sealed
   pockets inside the outline stay board, so nothing floats.
2. **Walls dark, saturated, per grid.** Wall colour is derived from each theme's own hue
   with saturation ×1.3–1.4 and lightness 0.40/0.30/0.20 (was 0.72/0.60/0.46), times a
   per-grid lightness/saturation pair in `levels.js` — the furnace runs redder, the deep
   stack desaturates to steel. Measured wall luminance is now **0.19–0.28** on every grid
   (was 0.33–0.53), outside stays **0.05–0.08**, and the wall hues land at
   210/9/165/263/226/36° with saturation 0.54–0.67 — grids 1–6 tell each other apart at a
   glance, shapes *and* palettes.
3. **Bits are the brightest small things.** Dots were being drawn *under* the ambient
   darkness pass, which crushed their glow; they now draw above it, with a brighter
   twinkle alpha. Dot cores measure **0.71–0.76** luminance — **2.7–3.8×** the wall —
   with the soft halo kept. Player, daemons and power cells stay the three brightest
   objects by role.
4. **Room to breathe on the right.** The grid name fits one line at scale 3 (falls back to
   scale 2 past 12 characters), and GRID PURGED / BITS / OVERCLOCK / fright timer rows were
   re-spaced; the text audit still reports zero overlaps on all 12 screens.
5. **The missing juice.** Every life now opens `READY… GO!` — the world is drawn alive but
   frozen (nothing moves, no bit is eaten, daemons idle in the core), `READY` pulses for
   ~0.9 s with `CREW WAKING`, then `GO!` flashes in lime with a confirmation blip. Death
   drops the world to **0.3× speed** easing back over ~0.5 s with a heavier shake, so the
   spin-out reads. The particle bursts, floating score pops and the staged sparkle-sweep
   clear were already in and are now screenshot-verified (`tools/juice_shots.mjs`).
6. **DAEMON CORE, occlusion-proof.** The label sits on an opaque dark plate with a neon
   edge *above* the housing and is drawn after the daemons each frame — a daemon parked at
   the top gate can never cover it again (this had regressed twice).
7. **New measurement tools.** `tools/shot_audit.mjs` screenshots all six grids from the real
   page and exports the exact per-tile classification (slab / outside / corridor / dot);
   `tools/mixaudit.py` samples those frames per tile class and prints wall / floor / outside
   / dot luminance plus wall hue/saturation — the numbers quoted above are from it, not from
   eyeballed thumbnails.

## What changed in round 5

Round 4's walls still read as dark-blue outlines with dark-blue corridors next to them:
measured per tile, wall and floor were nearly the same luminance (the screenshots had been
eyeballed at thumbnail size). Root causes found and fixed: the neon trim bloom was painted
*unclipped* and re-lit the "carved" corridors by ~14 px, a strong corner vignette darkened
the wall mass, and the lightmap only spared 32 % of the wall. The trim is now clipped to the
wall mass, the wall gradient was raised (L 0.72/0.60/0.46), the corridor floor darkened 25 %,
the vignette softened, and the lightmap spares 85 % of the wall. `wallMotif()` engraves a
per-theme material (circuit traces, heat-sink fins, bus lanes, etched rings, memory chips,
hex plating), the outside scene was dimmed to darkest-of-all (0.04–0.06), dots grew to 34 px,
`text_audit.mjs` was added (12/12 states clean), the e2e profile cache bug was fixed, and
grid 6 fairness came down to daemon speed 6.148 so the beginner curve lands
100/100/92/75/58/50 with grid 6 inside the requested 45–50 %. Full write-up in `ROADMAP.md`
(iteration 3).

## What changed in round 4

Round 3 grew the canvas but the pixels were still lying: walls were neon outlines with a flat
fill, the margins looked like more wall, half the HUD text was small and grey, bits and pulse
cells barely glowed, nothing *happened* when you caught a daemon, and the "loudness" of the
soundtrack was a guess. Round 4 kept every rule, maze, brain and theme and rebuilt the
presentation and feel:

1. **Walls are material now.** The maze renders once per grid as built hardware: a gradient
   wall mass with per-tile tone, scratches, vent slots, lit rivets and plate seams, bevelled
   lips (light top/left, dark bottom/right) and neon only as a thin inlaid trim. Corridors
   are carved *under* the walls — darker floor, its own gradient, grit, and a shadow the wall
   lip throws onto the lane. The slab floats above the scene on a drop-shadow inside a metal
   bezel with corner bolts. Three materials, unmistakably three: scene, wall, corridor.
2. **Margins are a scene.** Darker panels with their own gradient, border, status LEDs and a
   lit conduit facing the maze, plus the six themed backdrops — nothing outside the grid can
   be mistaken for a wall block any more.
3. **Every word is crisp and bright.** The bitmap font now renders at integer pixel scale
   only (no half-pixel jagged glyphs), and every secondary line — BEST, BITS LEFT,
   HOLD SHIFT/RT, crew state, grid tag, settings and how-to — was enlarged and brightened.
4. **Bits glow, pulse cells are special.** Dots are small additive glow sprites (white core,
   theme-coloured halo) with a gentle twinkle — bright lights, not floodlights. Pulse cells
   bloom, spin a star core, and breathe a double ring so you cannot miss them.
5. **Juice where the beats are.** Eating a frightened daemon drops the world to 0.22× speed
   for about half a second with a shockwave ring, flash and shake. Warping through a tunnel
   flashes and throws sparks out of both mouths. Clearing a grid is staged — the title slams
   in, the bonus counts up, and sparkles sweep the purged corridors. Every screen change
   slides in behind a machined shutter wipe.
6. **The mix was measured and re-tuned.** New `tools/loudness.mjs` renders 10 s of each track
   plus effects through the live master chain in an `OfflineAudioContext` and prints RMS and
   peak in dBFS. The chain gained a proper makeup gain before the compressor and a soft-clip
   limiter after it; all 8 tracks measure **RMS −16.8 … −17.6 dBFS, peaks ≤ −2.2 dBFS, zero
   clipped samples** — inside the −18…−14 RMS / < −1 dBFS peak target.
7. **The test suite got honest.** The three gamepad left-stick checks now sample the stick
   while it is held (they used to race the reset and false-fail); full e2e passes 55/55 with
   zero console errors, and `mazecheck.py` plus the beginner curve stay green — round 4
   changed no simulation code at all.

## What changed in round 3

Round 2 played well but looked small: a 960×720 window with a maze floating in black, tiny
thin neon outlines, characters like 16-pixel dots, a mute-ish soundtrack, and a difficulty
curve that fell off a cliff between grids 4 and 5. Round 3 kept every rule, maze and brain
from round 2 and changed how the game presents and paces itself:

1. **The screen is now one machine.** 1920×1080 (16:9), and the maze fills it: a 28×21 grid of
   50 px tiles raised as a textured slab — per-tile mottling, panel seams with screws, grain,
   inner shadows and highlighted edges — with the corridors carved out of it. The daemon pen
   no longer hangs outside the grid: the **DAEMON CORE** is armoured housing built into the
   wall mass, with conduits running through the slab to it and its gates facing the maze.
2. **Six worlds, not one palette.** Every grid has its own theme in `js/levels.js`: boot-bay
   circuitry, furnace heat-sinks, data-bus lanes, ring-buffer chambers, deep strata and the
   golden core — each with its own slab colours, trim glow, floor, dots, mood light, margin
   scene and music key/voice.
3. **Light is a mechanic you can see.** The process lights its own corridors through an
   ambient darkness layer; daemons carry their own coloured glow; power cells and drops shine
   through the dark; every grid adds a mood tint and vignette. Static art is rendered once per
   grid into an offscreen canvas, so all of this costs one `drawImage` per frame.
4. **Characters with bodies.** The player is a chunky animated wedge that bobs, squashes on
   every turn, sparks while overclocking and spins out on death. Each daemon is shaped and
   animated like its personality — a charging spearhead, a skirted ghost, an armoured hexagon
   with a scan ring, an orb with orbiting moons, a pentagon with a radar sweep — with big
   eyes that read the heading, on top of the old intent rings and trail dots.
5. **A HUD you can read from a couch.** Big score, lives as glowing wedges, a **CREW board**
   showing each daemon's portrait and what it is doing (`HUNTING` / `ROAMING` / `IN CORE`),
   the grid name and theme, a segmented **GRID PURGED** progress bar, a large **OVERCLOCK**
   meter with threshold and cooldown, fright timer — all in the side margins over the scene.
6. **Sound that reacts.** Per-grid transposition, tempo and lead voice; dots play a pentatonic
   scale in the current key; a tension layer rises as the nearest hunter closes in; a master
   compressor makes it all ~2× louder without clipping; separate MUSIC and EFFECTS sliders in
   a new SETTINGS screen, saved between sessions.
7. **Difficulty, measured and bent into a curve.** A clumsy **beginner bot** (slow reactions,
   no overclock, bad threat reading) with 3 lives per grid now clears grids 1–6 at
   **100 / 100 / 92 / 79 / 67 / 50 %** — the gentle ramp the review asked for, after the old
   table cliffed 100 → 58 between grids 4 and 5. A **quiet mercy** adds up to 9 % daemon
   slowdown after deaths in a grid (noted in small print, never nagged about), and the skilled
   greedy bot still clears 100 % through grid 5.

## What changed in round 2

Round 1 was playable but not fun: the pace was too high, the mazes were mirrored Pac-Man
copies full of dead ends and one-way traps, the daemons were perfect hunters that stacked on
top of the player, and turns got eaten so you could not make most junctions. Round 2:

1. **Mazes: replaced, not tuned.** `tools/gen_mazes.py` builds each grid as a *union of
   cycles* on a node lattice, which makes dead ends and trap corridors structurally
   impossible, and rejects any cell that would open a 2×2 block. Then it repairs long
   corridors, adds warp rows, and only afterwards places the pen, the powers and the drops.
   All six pass `mazecheck.py`: **0 dead ends, 0 trap cells, 0 open 2×2 blocks, longest
   corridor 7**. The old mirrored 28×24 layouts are gone.
2. **Movement: the turn you press is the turn you get.** A 120 Hz fixed step, an input buffer
   (0.55 s), corner assist (0.42 tiles), instant reverse, and a speed that no longer depends
   on frame rate. Measured: 100 % of 9 000 random turns and reversals executed.
3. **Enemies: from perfect hunters to readable crew.** Sight range + memory instead of
   wall-hacks, hunt/wander phases instead of permanent chase, per-personality noise, a crowd
   penalty so they spread out, staggered release from the pen, slowdown in tunnels and at
   corners, and visible intent (ring colour, eye direction, trail dots, flip shockwave).
   Average number of daemons within two tiles of you during bot runs: **0.04**, worst 2.
4. **Pacing: a real curve.** Every grid's speed, phase lengths, release times, sight, memory
   and crew live in one table in `js/levels.js` that the browser and the bot both read.
   Player 6.4→7.0 tiles/s, daemons 5.2→6.05 tiles/s (you are always faster), power pellets
   8 s→3.8 s, survive-mode survival 170 s→52 s.
5. **Overclock is now a mechanic, not a button.** Charges from bits, minimum charge, drain,
   slow refill, cooldown after empty, HUD gauge, rumble, and the bot uses it too so the
   balance numbers include it.
6. **A real shell.** Attract-mode title with a live demo chase, main menu, how-to-play,
   high-score list, ready screen with the grid briefing, pause menu, grid-purged screen with a
   clean-sweep bonus, `SYSTEM HALT` game over and the `ROOT ACCESS GRANTED` ending. Loops
   were dropped: six grids, then the ending.
7. **Tests that check the thing itself.** `mazecheck.py` for the maze rules, `tools/bot.mjs`
   for clears/survival/crowding on the same engine the browser runs, `tools/turnfeel.mjs` for
   turn fairness, and a real headless browser for both keyboard and gamepad with screenshots
   and console-error checks.
8. **Sound honesty.** The game now says out loud that one key press is required to wake the
   audio driver, instead of failing silently for pad-only players.
