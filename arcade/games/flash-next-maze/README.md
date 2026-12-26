# OVERCLOCK — a neon maze-chase

An original arcade maze-chase game in the spirit of the 1980 classics, rebuilt with a 2026
neon identity: you are a lone process eating **data bits** out of six machine grids while
five or six **daemons** hunt you through them. Everything — art, sound, fonts, mazes — is
generated in code. No images, no audio files, no fonts, no libraries, no network.

## How to start

There is **no server needed**. Open the game by double-clicking `index.html` (or
dragging it into any modern desktop browser: Chrome, Chromium, Brave, Edge, Firefox).

If you prefer serving it over http (some locked-down browsers restrict `file://`
localStorage), run one of:

```sh
python3 -m http.server 8000        # then open http://localhost:8000
```

The game runs entirely offline either way.

## Controls

Works with **keyboard** and any **standard-mapping gamepad** — tested layout targets the
8BitDo Ultimate 2 Wireless. Gamepad works everywhere, menus included, and you can hot-plug
it at any time (a `PAD` indicator appears bottom-right when connected).

| Action          | Keyboard                  | 8BitDo Ultimate 2 (standard mapping) |
|-----------------|---------------------------|--------------------------------------|
| Move            | Arrows or WASD            | D-pad **or** left stick              |
| Confirm / start | Enter or Space            | **A**                                |
| Back            | Esc or Backspace          | **B**                                |
| Pause           | P                         | **Start**                            |
| Boost           | Hold Shift                | Hold **RB** or **RT**                |
| Toggle sound    | M                         | (menu item **SOUND**)                |

Movement is sticky like the classic arcade: you keep sliding until you turn or hit a wall.
Daemons rumble the pad when you get bitten, die, or eat them.

## The game

- **6 original grids** — CACHE ALLEY, REGISTER ROWS, PIPE ORGAN, THE LATTICE, DEADLOCK
  DEPOT, CORE VAULT — each a mirrored 28×24 layout, machine-validated (see `tools/`).
- Eat every data bit (10 pts) to purge the grid. Big **pulse cells** (60 pts)
  *overclock* you: the daemons turn blue, flee, and are worth 200/400/800/1600 if eaten.
- **Boost**: hold Shift/RB/RT to burn the boost meter for ~30 % extra speed. It refills as
  you eat and from data drops.
- **Data drops** boot up on the grid periodically (CACHE CHIP → MEGA BYTE, 50–5000 pts).
- **Warp tunnels** (yellow chevrons) wrap the arena horizontally.
- Touching a sober daemon costs a life. The last 16 % of bits trigger **AGGRO**: every
  daemon releases instantly and speeds up.
- Each daemon hunts differently: SENTINEL chases you directly, PHANTOM cuts 4 tiles ahead,
  SHADOW mirrors your position, CAPTAIN crowds you up close and lodges far away, DRONE
  roams erratically, WARDEN (level 6) always pushes your latest tile.
- Clear all 6 grids once, and the run enters **loops** (faster daemons, shorter overclocks)
  — survive three loops for the victory screen.
- Scoring: extra lives at 10 000 and 40 000; hi-score and the six best runs are stored in
  your browser (localStorage, with an in-memory fallback).

## What's in here

```
index.html        boots the game
style.css         CRT-style letterboxed frame, scanlines, vignette
js/utils.js       shared constants (grid math, storage, screen shake)
js/font.js        hand-coded 5×7 pixel bitmap font — all in-canvas text
js/audio.js       WebAudio synth: chiptune SFX + 3 sequenced music tracks (menu/game/fright)
js/input.js       keyboard + Gamepad API (d-pad/stick, A/B/Start/RB/RT, rumble, hot-plug)
js/maze.js        six level layouts + runtime maze (BFS pathfinding fields)
js/entities.js    tile-accurate movement, player, six daemon AI personalities, drops
js/particles.js   sparks, trails, explosions
js/game.js        state machine (title→menu→run), rendering, HUD, scoring, screens
js/main.js        fixed-timestep game loop
tools/validate_mazes.mjs   maze integrity checker (node tools/validate_mazes.mjs)
```

## Notes on how it was made

- **Mazes** are authored as 14-column left halves mirrored to 28×24. `tools/validate_mazes.mjs`
  refuses a layout unless: dimensions are exact, daemon gates sit only in the pen wall with
  exactly one open side each, the pen is sealed from the player, every pellet is reachable
  without gate-walking, every floor cell is reachable by daemons, and there is exactly one
  tunnel row. All six grids pass.
- **Pathfinding** is plain BFS distance fields recomputed per player tile (and per daemon
  target), so hunting/fleeing/eyes-return-home all ride exact shortest paths.
- **Sound** is synthesized live (square/saw/triangle oscillators + noise) — the sequencer
  plays three 16-step tracks and swaps between them with the game state.
- **Presentation** is a single 960×720 canvas scaled by CSS; the pixel font, glow walls,
  scanlines and CRT vignette keep the arcade feel at any window size.
