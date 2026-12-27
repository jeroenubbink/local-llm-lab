# EMBER & the Clockwork King

A small desktop-browser platformer about the last ember of a dying clockwork world,
trying to escape upward before the final dark. Four hand-built levels, a boss, and an
ending — everything (art, music, sound effects) is generated in code at runtime, so the
whole game is a handful of plain files with **zero external assets and zero dependencies**.

## How to start

Fastest: open `index.html` directly (double-click it, or `xdg-open index.html`).
The game runs from `file://` with no server.

If your browser is strict about `file://`, serve the folder instead — one command from
this directory:

```
python3 -m http.server 8123
```

then open <http://localhost:8123/>. (Node.js works too: `npx serve -l 8123 .` — nothing
needs to be installed into this folder either way.)

**Sound note:** browsers only allow audio after a real key press or click. The title
screen shows "press any key or click once to enable sound" until that happens; a
controller-only player can press any keyboard key once, or click the canvas.

## Controls

Everything is reachable with **keyboard** or **gamepad**, including all menus.
Plug the **8BitDo Ultimate 2 Wireless** into its USB receiver; the browser picks it up
via the standard Gamepad API (the hint line under the canvas confirms the controller
name, and controllers are polled every frame, so hot-plugging works mid-game).

| Action            | Keyboard                          | Gamepad (8BitDo Ultimate 2)      |
| ----------------- | --------------------------------- | -------------------------------- |
| Move / navigate   | Arrow keys or WASD                | D-pad or left stick              |
| Jump / confirm    | `Z` / `Space` / `K` / `Enter`     | **A**                            |
| Back / cancel     | `X` / `Backspace`                 | **B**                            |
| Pause             | `Esc` / `P`                       | **Start**                        |
| Mute              | `M` (any state)                   | pause menu → Sound               |
| Drop through plank| `Down` + `Jump`                   | **Down** + **A**                  |

Holding jump jumps higher; tapping it hops. In menus, D-pad/stick moves the selector,
A confirms, B goes back.

## What was made

- **Level 1 — Rustvale Meadows**: gentle grassland over buried machine ruins. Teaches
  running, jumping, stomping (land on enemies to squash them; touching them from the
  side hurts), and offers two lanes over every hazard (the safe low road or the spark
  bridge above).
- **Level 2 — Gloam Deep**: a pitch-black cave where you carry your own small light.
  One-way plank bridges, spike pits, hoppers, bats and drones that mark the ground
  before they strike.
- **Level 3 — The Sky Screamer**: a vertical climb through sunset clouds with two moving
  sky ferries that carry you, bats, drones, and a cloud sea below — falling into it
  costs one heart and returns you to the last checkpoint, not the start.
- **Level 4 — Hall of the Clockwork King**: a boss arena. The King hovers, drops arcing
  gear bombs (you hear them coming), slams the floor after a blinking floor marker and
  a wind-up sound (shockwaves travel both ways — jump them), and leaves his core open
  for 2.4 s when stunned. Stomp the core three times.
- **Win path**: reach the door at the end of each level; beat the King for the ending.
  **Lose path**: three flame hearts, lost to enemies, spikes, pits or shockwaves;
  game-over screen with Try Again / Quit to Title.
- Extras: spark counter per level, secret alcoves with a heart pickup, checkpoints
  (flag), squash-and-stretch animation, particles, parallax backgrounds per theme,
  synthesized chiptune music per level and title/ending, full sound effects, screen
  shake + hit-stop on impacts, controller rumble on hits, stats on the ending screen.

## Round 2 — what changed and why

Round 1 playtest said: *physics broken (clipped through floors, walked off-screen
without dying), couldn't finish any level, plays like the early 80s — punishing,
unpredictable, unforgiving*. Research notes live in `RESEARCH.md`; the fixes:

- **Physics that can't tunnel.** Fixed-step substeps (1/120 s) with a swept row-scan
  for landing, so fast falls and thick floors can never be skipped. Corner correction
  stops head-snags on platform edges.
- **Every fall is honest and cheap.** Tiles outside the map are no longer solid, and
  each level has a visible kill plane (cloud sea in level 3). Falling costs one heart
  and respawns you at the last checkpoint — you never lose progress, only time.
- **Camera that shows you the threat.** Look-ahead in the direction you move, vertical
  dead-zone so small hops don't scroll the screen, instant snap on respawn.
- **Forgiveness built into the jumps.** Coyote time (120 ms after leaving a ledge),
  jump buffering (150 ms before landing), variable jump height with an apex hang,
  1.6 s of invulnerability + knockback after a hit, and a generous stomp window
  (falling onto the top 75 % of an enemy squashes it; contact is ignored while rising
  so a bounce never turns into a hit).
- **Telegraphed enemies.** Drones paint a ground marker before the dive, bats flash
  before the swoop, the boss's slam is announced by sound + blinking floor marker,
  gears are arcing and audible. Nothing hits you from off-screen or without warning.
- **Levels redesigned as teach → test → twist curves** with branching upper/lower
  lanes, secret alcoves, 2–3 checkpoints each, and no enemies near spawns. Every jump
  was audited against the engine's real jump arc (max rise 136 px vs. designed gaps of
  ≤96 px), so all four levels are provably finishable.
- **Input hardening.** Gamepads polled every frame (hot-plug safe), rumble on impacts,
  `M` mutes in every state (it previously only worked in menus), and the sound-unlock
  prompt stays visible for controller-only players.
- **Audio**: eleven new synth SFX (checkpoint, secret, heartbeat on the last heart,
  slam wind-up, boss death…), six music tracks, all still generated in code.

## Code layout

```
index.html      page shell + canvas
style.css       page styling
js/audio.js     WebAudio synth: all SFX + 6 music tracks (no audio files)
js/input.js     keyboard + Gamepad API mapping, edge detection, controller hint
js/levels.js    the four level generators (tile maps, enemy/spark placement)
js/game.js      engine: physics, states/menus, enemies, boss, rendering
validate.js     dev-only: node sanity checks on the level data (node validate.js)
RESEARCH.md     round-2 research notes, sources, and decisions
```

Tile legend used by `js/levels.js`: `#` solid, `=` one-way platform, `^` spikes, `.` empty.

## Verified

Tested in headless Chromium (browser-check skill) over `http://` and `file://`:
title → menus → all four levels → checkpoints → pause → game over → boss fight
(slam telegraph, stun, core stomp, death) → ending, with both simulated keyboard and a
simulated standard gamepad (D-pad, stick, A, B, Start). Specifically re-verified this
round: fast-fall landing, one-way platforms, drop-through, stomp squash, sky-ferry
riding, cloud-sea respawn, mute toggle, level-clear → next-level chain, and the
controller path end to end. `node validate.js` passes (bounds, spawn/checkpoint/goal
surfaces, jump-reach margins). No console errors, no missing files.