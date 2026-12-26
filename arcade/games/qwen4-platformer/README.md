# EMBER & the Clockwork King

A small desktop-browser platformer about the last ember of a dying clockwork world,
trying to escape upward before the final dark. Four hand-built levels, a boss, and an
ending — everything (art, music, sound effects) is generated in code at runtime, so the
whole game is a handful of plain files with **zero external assets and zero dependencies**.

## How to start

**No server needed.** Just open the game:

- Double-click `index.html`, or
- in a terminal: `xdg-open index.html` (Linux) / `open index.html` (macOS) / start-menu run (Windows)

It works straight from the filesystem (`file://`). If your browser is ever strict about
`file://`, any static file server works too, e.g. from this folder:

```
python3 -m http.server 8123
```

then open <http://localhost:8123/>. No packages to install.

## Controls

Everything is reachable with **keyboard** or **gamepad**, including all menus.
Plug the **8BitDo Ultimate 2 Wireless** into its USB receiver; the browser picks it up
via the standard Gamepad API (a hint line under the canvas confirms the controller name).

| Action            | Keyboard                          | Gamepad (8BitDo Ultimate 2)      |
| ----------------- | --------------------------------- | -------------------------------- |
| Move / navigate   | Arrow keys or WASD                | D-pad or left stick              |
| Jump / confirm    | `Z` / `Space` / `K` / `Enter`     | **A**                            |
| Back / cancel     | `X` / `Backspace`                 | **B**                            |
| Pause             | `Esc` / `P`                       | **Start**                        |
| Mute              | `M`                               | (pause menu → Sound)             |

Holding jump jumps higher; tapping it hops. In menus, D-pad/stick moves the selector,
A confirms, B goes back.

## What was made

- **Level 1 — Rustvale Meadows**: gentle grassland over buried machine ruins. Teaches
  running, jumping, stomping (land on enemies to squash them; touching them from the
  side hurts) and spark collecting.
- **Level 2 — Gloam Deep**: a pitch-black cave where you carry your own small light.
  One-way plank bridges, spike pits, hoppers and drones.
- **Level 3 — The Sky Screamer**: a vertical climb through sunset clouds with two moving
  platforms (a sky ferry and a lift) and bats that dive at you.
- **Level 4 — Hall of the Clockwork King**: a boss arena. The King hovers, drops gear
  bombs, slams the floor (shockwaves travel both ways — jump them) and leaves his core
  open when stunned. Stomp the core three times.
- **Win path**: reach the door at the end of each level; beat the King for the ending.
  **Lose path**: three flame hearts, lost to enemies, spikes, pits or shockwaves;
  game-over screen with Try Again / Quit to Title.
- Extras: spark counter per level, checkpoints (flag), squash-and-stretch animation,
  particles, parallax backgrounds per theme, synthesized chiptune music per level and
  title/ending, full sound effects, stats on the ending screen.

## Code layout

```
index.html      page shell + canvas
style.css       page styling
js/audio.js     WebAudio synth: all SFX + 6 music tracks (no audio files)
js/input.js     keyboard + Gamepad API mapping, edge detection, controller hint
js/levels.js    the four level generators (tile maps, enemy/spark placement)
js/game.js      engine: physics, states/menus, enemies, boss, rendering
```

Tile legend used by `js/levels.js`: `#` solid, `=` one-way platform, `^` spikes, `.` empty.

## Verified

Tested in headless Chromium (via the browser-check skill) over both `http://` and
`file://`: title → menus → all four levels → pause → game over → boss fight (slam,
stun, stomp, death) → ending, using both simulated keyboard and a simulated standard
gamepad (D-pad, A, B, Start). No console errors, no missing files.