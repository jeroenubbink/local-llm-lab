# GLIMMERLOOP — a neon maze chase

A original arcade maze-chase in the spirit of the classics, dressed as a synthwave
cabinet: you are **GLIM**, a loose spark in the grid. Eat every mote in a sector to
open the gate to the next one while four hunters try to unplug you. Grab a **SURGE**
star and the hunt reverses — for a few glorious seconds, *you* are the monster.

Everything is generated at runtime: the mazes, the glow, the particles, the music.
No images, no audio files, no fonts, no network calls, no dependencies.

## Start it

**Just open `index.html` in a desktop browser.** Double-click it, or drag it into a
window. That is the whole install procedure — the game is fully offline and needs no
server, no packages and no build step.

(If you prefer serving it anyway, any static server works, e.g.
`python3 -m http.server 8000` and open <http://localhost:8000>. It is optional.)

Audio starts on your first key press or button press, because browsers require a
user gesture before sound is allowed.

## Controls

Both input methods work everywhere, including the menus. Plug in the 8BitDo Ultimate
2's USB receiver (or pair it); the game sees it as a standard gamepad through the
Gamepad API. A "CONTROLLER LINKED" toast confirms the handshake.

| Action          | Keyboard              | Gamepad (standard mapping)   |
| --------------- | --------------------- | ---------------------------- |
| Move            | Arrows / WASD         | D-pad or left stick          |
| Confirm         | Enter / Space         | A                            |
| Back            | Backspace             | B                            |
| Pause           | Esc / P               | Start                        |
| Sound on/off    | M                     | Select                       |

Moving is grid-locked arcade style: you slide along corridors, turns happen at
tile centres, and there is a small cornering assist so buffered turns feel fair.
Reversing is instant anywhere.

## The game

- **Sectors** — every sector is a freshly generated, always-solvable maze (seeded
  recursive backtracker, then braided with extra loops so there is always a way
  around a hunter). Each sector gets its own name and neon palette.
- **The hunters** — four pen-dwelling shapes with different brains, all steering on
  BFS flow fields and alternating scatter/chase waves:
  - **VEX** (pink diamond) beelines for you.
  - **KIP** (green blob) aims four tiles ahead of you and cuts you off.
  - **BRUTE** (orange hex) wanders between random waypoints, then charges when close.
  - **NOX** (purple triangle) mirrors your position from across the maze.
- **Surges** — the four corner stars flip hunters into panicked blue; devour them for
  200 → 400 → 800 → 1600 points per chain. Eaten hunters race home to the pen and
  come back out.
- **Blackout sectors** — every 4th sector runs with heavy fog-of-war.
- **Lives & records** — three lives, extra lives at score thresholds, hi-score kept
  in `localStorage` when available (silently skipped on `file://` if the browser
  blocks it).

## What was made (and how)

- `index.html` — page shell, inline SVG favicon, CRT scanline + vignette overlays.
- `style.css` — cabinet look: dark radial backdrop, glowing bezel, scaled stage.
- `js/maze.js` — seeded maze generator: cell maze on a 19×19 tile grid, braiding for
  loops, sealed hunter pen with a single gap, corner surge stars, dot layout.
  Verified with a Node BFS test: every dot, star, spawn and the pen gap reachable,
  borders solid, on levels 1–24.
- `js/audio.js` — everything synthesised with WebAudio: a 122 BPM lookahead-scheduled
  synthwave loop (bass, arpeggio with echo, kick, hats, snare) that gains layers
  during a surge, plus ~14 sound effects. Mute state persists in `localStorage`.
- `js/game.js` — the game: fixed-tile movement engine, enemy AI, surge/chain/death/
  clear state machine, menus, HUD, particles, screen shake, hit-stop, death glitch,
  fog, and the keyboard + Gamepad input layer (polled every frame with edge
  detection, so both devices work in every screen).

Rendered at 608×684 logical pixels (19×19 tiles of 32 px plus a HUD strip), scaled
to fit the window with device-pixel-ratio awareness.

## Tested

Verified in headless Chromium over both `http://` and a direct `file://` open:
title/menu/how-to navigation with keyboard *and* simulated gamepad, movement and
dot eating, surge + chain devour, deaths, game over, sector clear and the next
sector's palette, blackout fog, pause/resume, mute toggle — with zero console
errors or missing files.