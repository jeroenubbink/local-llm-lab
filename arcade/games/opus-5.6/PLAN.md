# Two stunning browser games: a plan to work through in small, resumable steps

You are making two browser games from scratch in this folder:

1. **`maze/`**: a maze-chase game, 2026 style. The player runs through a maze collecting every dot while enemies hunt them;
   power-ups let the player turn the tables for a short while.
2. **`platformer/`**: a platformer with 4 levels.

They are the reference point for an experiment: three local models (running on one gaming PC) made these same two games, in
two rounds, and a human playtested them. Your games show what the best is that can be done. Aim for games that people would
play for fun and talk about: tight, fair and forgiving to play; beautiful, with texture and detail; great sound and music.
The bar is "this could be a small indie release", not "a good demo".

Your own ideas, characters, art, sound and levels: not a copy of an existing game, its names, characters, art, music or levels.

## How to work: small steps, resumable at any moment

The session can stop at any moment (the token budget runs out), and a fresh session must be able to continue with no memory of
this one. So:

- **At the start of every session:** read this PLAN.md, then PROGRESS.md (create it if it does not exist yet), then `git log
  --oneline | head -20`. Continue with the first unchecked task below. Do not redo checked tasks.
- **One task at a time.** Each task below is sized to finish in one sitting. If a task turns out bigger, split it here into
  sub-tasks first, check off what is done, and continue.
- **After every task:** the game must still load and run without errors (check it, see Testing). Then:
  1. check the task off in this file (`- [x]`);
  2. add 1-3 lines to PROGRESS.md: what you did, what you decided and why, anything the next session must know (open
     problems, numbers you tuned, ideas for later);
  3. commit: `git add -A && git commit -m "<game>: <task>"`.
- **Never leave a half-finished change uncommitted for long.** If you are mid-task and the work is getting big, commit a working
  intermediate state with a note in PROGRESS.md.
- Design decisions live in `maze/DESIGN.md` and `platformer/DESIGN.md`, written in the first task of each game. Later sessions
  follow them; change them deliberately, with a note why.
- First task overall: `git init` if this is not a repository yet.

## Requirements (both games)

- It runs in a desktop browser (Chromium-based). Playing must not need the internet: everything it uses (code, images, sound,
  fonts) lives in the game's folder. No build step is needed to play: opening `index.html` must be enough. (You may use build
  tools to generate assets, but commit the results.)
- Controls: keyboard, and an 8BitDo Ultimate 2 Wireless controller (through its USB receiver; the browser sees it through the
  Gamepad API as a standard gamepad). D-pad and left stick move, A jumps/confirms, B goes back, Start pauses. Both work
  everywhere, menus included. Controllers can connect at any moment.
- **Sound with a controller:** browsers let a page start audio only after a key press, mouse click or touch; gamepad buttons do
  not count. The player plays with the controller. Solve this gracefully (for example a title screen that asks for one key
  press or click, and makes clear why), and never let a game silently stay mute.
- **Volume:** music and effects must be clearly audible at normal system volume, balanced with each other, with separate
  volume settings (saved). Normalise: the local models' sound was often far too quiet.
- Game speed independent of the frame rate (fixed time step); runs smoothly at 60 Hz and above. Scrolling must be smooth, with no
  jitter (no rounding camera and sprites differently).
- Saves settings and progress (best scores, unlocked levels) in localStorage.
- `README.md` per game: how to start it, the controls, what you made.
- Pick screen resolutions and layouts that look good on a 1920x1080 screen, in a window and fullscreen (offer fullscreen).

## What the local models got wrong: avoid all of it

From the human playtests:

**All games**
- The graphics were close to modern, but the play felt early 80s: punishing, unpredictable, unforgiving and linear.
- They knew the feature recipe of a modern game (a new mechanic per level, checkpoints, a boss, a story) but not the small
  invisible tricks that make it feel fair.
- Textures were bland: flat fills and gradients. Make surfaces rich: detail, variation, light, materials.
- Their tests checked that a level *can* be finished, not that it is fair or fun.

**Maze-chase games**
- Dead ends and long single lanes; corridors you can only leave the way you came (an enemy ahead and one behind = certain
  death); open rooms where enemies swarm you.
- Enemies that were perfect hunters and came straight for the player; in one game the player could not survive 5 seconds.
- Turns that were hard to make at speed.
- One model "fixed" its mazes with a wrap-around tunnel on every other row: you constantly had to watch enemies appearing
  from the other side of the screen, and every maze looked the same. Use 1-2 tunnels per maze.
- What worked: forgiving enemies, mazes with an original shape (not always a rectangle), continuous music, varied levels.

**Platformers**
- Physics that let you clip through floors or walk off-screen without dying or seeing anything.
- A huge difficulty jump from level 1 to level 2, with new enemies stacked on top of each other.
- A water level where it was unclear whether you were meant to swim or avoid the water (but there was an air meter); after 10
  minutes the player gave up. Every mechanic must be understandable without reading the README.
- Enemies (bats) that were unforgiving; a boss where it was not clear how to beat it.
- One-hit deaths, and a game over that means nothing because you continue at the checkpoint anyway.
- What worked: a story, background music, a new mechanic per level, a water level with water physics, a vertical level, a
  puzzle element, levels that get gradually harder.

## Design guidance

**Platformer game feel** (research more if you need to, and write what you apply in DESIGN.md):
- coyote time; jump buffering; variable jump height; a lighter gravity near the apex and a faster fall;
- quick acceleration and air control; corner correction (slide past a ledge you just clip with your head or feet);
- hurtboxes smaller than the sprite, hazards that only hurt on clear contact;
- enemies that telegraph their attacks; deaths that feel like your own fault;
- a camera with lookahead in the direction you move, vertical framing that shows the ground you land on, smooth damping;
- checkpoints often, respawn in under a second, no lost progress beyond the last checkpoint;
- teach every mechanic safely before testing it, then twist it; difficulty that rises gently, with a breather after a hard
  part; optional harder routes and secrets for skilled players, an easy main route for everyone;
- non-linear levels: branches, loops, secrets, vertical sections, places you come back to;
- juice: squash and stretch, dust, screen shake in moderation, hit stop, particles, sound on every action;
- a boss (if any) with readable patterns, clear weak points and phases that teach you how to beat it.

**Maze-chase rules** (these made the local models' round 2 playable; take them further):
- No dead ends. No trap corridors (every stretch must have two ways out, and no stretch may split the maze in two). A choice at
  least every ~6 tiles; no corridor longer than 8 tiles without a junction; corridors one tile wide; 1-2 wrap-around tunnels.
  Not a uniform lattice: every maze should have its own character and shape.
- Check every maze with `tools/mazecheck.py` (input: a JSON list of mazes, each a list of strings, `#` = wall; mark the enemy
  home as `#`). Every maze: 0 dead ends, 0 trap cells, 0 open 2x2 blocks, longest corridor at most 8, 1-2 tunnels.
- Forgiving turns: a direction pressed before a junction is remembered and taken there; a turn pressed just after the centre
  still counts; reversing is always allowed immediately; the player never stops at a junction by themselves.
- Player about 6-7 tiles per second at the start, slightly faster than the enemies; enemies slower in tunnels and corners.
- Enemies alternate between hunting and wandering back to their corners (long wandering phases in the first maze, shorter later);
  each hunts in its own way, so together they pressure the player without stacking; they choose directions only at junctions
  and show where they are going. During a power-up they flee, slower, and flash before it ends.
- Small hitboxes, 3 lives and ways to earn more, a short pause after a death with all enemies sent home.
- The first maze is beatable by a first-time player; then raise the pressure gradually.

**Art:** decide on one strong visual style per game in DESIGN.md (palette, light, materials, how textures are made). Textures
are where the local models failed: generate them (procedural noise, tile variants, hand-drawn pixel art in code, pre-rendered
to offscreen canvases or committed as PNGs), add detail and variation so no surface looks flat or repeated, and light the
scenes. Animated characters with personality. Parallax and atmosphere.

**Sound:** original music per level (or per maze group) that fits it, music for menus and the ending, effects for everything
the player does and everything that happens. Synthesised with the Web Audio API or generated into audio files you commit.
Music that reacts to the game is a plus.

## Testing

- `tools/check.mjs` opens a page in headless Brave/Chromium, presses keys and gamepad buttons, and reports JavaScript errors,
  missing files, visible text and screenshots:
  `node tools/check.mjs maze/index.html wait:1000 key:Enter pad:0 wait:500 key:ArrowLeft:800 shot:play "eval:JSON.stringify(window.state)"`
  Steps: `key:CODE[:ms]`, `pad:BUTTON[:ms]` (0=A 1=B 9=Start 12-15=D-pad), `click:X,Y`, `wait:MS`, `eval:EXPR`, `shot:NAME`.
  Look at the screenshots: a clean run only means no errors.
- Build the game logic so it can run without graphics (a pure simulation core), and write bots that play it:
  - **maze:** a simple bot (eat the nearest dot, run from enemies within 4 tiles) survives the first maze 60+ seconds on
    average and clears it often; clear rates fall gradually over the mazes, never off a cliff.
  - **platformer:** every level is finishable on the main route; and check fairness, not only reachability: no blind jumps,
    no hazard the player cannot see coming at full running speed, no checkpoint more than ~45 seconds of play apart, no new
    mechanic without a safe place to learn it.
- Before you check off a "polish" task, play through it with the bot plus screenshots and ask yourself the playtester's
  questions above: is it clear what to do? Did every death feel fair? Is it fun after 10 minutes?

## Tasks

### 0. Setup
- [x] 0.1 `git init`, `.gitignore`, PROGRESS.md, a top-level README.md linking both games. Check that `node tools/check.mjs`
      works on a hello-world page.

### 1. Maze-chase game (`maze/`)
- [x] 1.1 DESIGN.md: concept, theme and name, art style, sound style, the player's goal, enemies and their personalities,
      power-ups, the mazes (at least 5, each with its own shape and character), difficulty curve, extras. Short and concrete.
- [x] 1.2 Skeleton: index.html, fixed-timestep loop, canvas scaling, input module (keyboard + gamepad with hot-plug, menu
      navigation), audio unlock screen, state machine (title, play, pause, game over, ending).
- [x] 1.3 Maze format and the first maze; export to JSON; passes mazecheck. Render a first, plain version.
- [x] 1.4 Player movement with buffered and late turns, reversing, tunnels; dots and scoring. A headless test that drives
      the player through junctions with buffered inputs.
- [x] 1.5 Enemies: home and release, hunt/wander phases, one hunting style each, junction-only decisions, direction cues.
- [x] 1.6 Power-ups, fleeing, flashing, eating enemies, lives, death and respawn sequence, extra lives.
- [x] 1.7 Headless simulation and the bot; tune speeds and phases until the first maze meets the target.
- [x] 1.8 All mazes (each passing mazecheck), level progression, difficulty curve; bot results per maze in PROGRESS.md.
- [x] 1.9 Art pass 1: the maze itself (materials, light, texture, variation per maze), the player and enemy sprites with
      animation.
- [x] 1.10 Art pass 2: effects and juice (particles, trails, screen effects, transitions), HUD, title and menus.
- [x] 1.11 Music: title, gameplay (per maze or group, reacting to power-ups and danger), ending.
- [x] 1.12 Sound effects for everything; mixing, volume settings, loudness check.
- [x] 1.13 Menus complete: settings (volumes, fullscreen, controls overview), pause, game over, ending, high scores, saving.
- [x] 1.14 Playtest pass: bot runs + screenshots of every maze; fix whatever is unfair, unclear or ugly. Record in PROGRESS.md.
- [x] 1.15 README.md; final check with keyboard and gamepad steps; no errors anywhere.

### 2. Platformer (`platformer/`)
- [x] 2.1 DESIGN.md: concept, story, name, the hero and their abilities, the 4 levels (each a different place with its own
      mechanic, taught then twisted; at least one non-linear level, one vertical, and a water level whose rules are obvious),
      enemies, the boss or finale, art style, sound style, difficulty curve, health and checkpoint model.
- [x] 2.2 Skeleton: index.html, fixed-timestep loop, camera, input module (keyboard + gamepad, hot-plug, menus), audio unlock
      screen, state machine (title, level select, play, pause, game over, ending).
- [x] 2.3 Level format (tiles + entities; a text or JSON format you can read and edit) and a test level. Collision that cannot
      tunnel at any speed (swept or sub-stepped), with headless tests for it.
- [x] 2.4 Player feel: run, jump with all the forgiveness above, corner correction, landing. Tune the numbers and record them
      in DESIGN.md. Headless tests for coyote time and jump buffering.
- [x] 2.5 Camera: lookahead, vertical framing, damping, level bounds, no jitter. Falling off the level kills (or respawns)
      and never leaves the player off-screen.
- [x] 2.6 Health, damage with invulnerability frames, checkpoints, respawn, lives/game over that mean something; pickups.
- [x] 2.7 Level 1 (layout and its mechanic, taught safely), enemies of level 1. Reachability and fairness check tool.
- [x] 2.8 Level 2, its new mechanic and enemies; a gentle step up from level 1.
- [x] 2.9 Level 3, its mechanic; if it is the water level: clear swimming rules, visible air, a safe place to learn it.
- [x] 2.10 Level 4 and the finale or boss, with readable patterns and weak points.
- [x] 2.11 Story moments: intro, between levels, ending (short, skippable).
- [x] 2.12 Art pass 1: tilesets with texture and variation per level, backgrounds with parallax and atmosphere.
- [x] 2.13 Art pass 2: hero and enemy sprites with animation, effects and juice, HUD, title and menus.
- [x] 2.14 Music per level, plus title and ending; reacting to the game where it helps.
- [x] 2.15 Sound effects for everything; mixing, volume settings, loudness check.
- [x] 2.16 Menus complete: settings (volumes, fullscreen, controls, an assist mode), level select, pause, saving.
- [x] 2.17 Playtest pass: bot runs + screenshots through every level; fix whatever is unfair, unclear or ugly. Record in
      PROGRESS.md.
- [x] 2.18 README.md; final check with keyboard and gamepad steps; no errors anywhere.

### 3. Wrap-up
- [x] 3.1 Top-level README.md: both games, how to play them, what makes them good (the techniques you used), and the time
      and number of sessions it took (from PROGRESS.md and git log).
