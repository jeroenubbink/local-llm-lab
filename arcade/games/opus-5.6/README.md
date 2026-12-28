# Two browser games

| | |
|---|---|
| **[Mothwane](maze/)** | A maze chase through six moonlit gardens. Open `maze/index.html`. |
| **[A Letter for the Storm](platformer/)** | A platformer in four levels, with a storm that needs a letter. Open `platformer/index.html`. |

## Play
Open the `index.html` of a game in a Chromium-based browser (Chrome, Chromium, Brave, Edge). No server, build step or internet
needed. Press one key or click once so the browser allows sound; after that, play with the keyboard or a controller.

- **Mothwane:** steer with the arrow keys, WASD, D-pad or stick. Space or A is Flit, a burst through danger.
- **A Letter for the Storm:** Space or A jumps, again in the air and hold to glide. X swats with the umbrella.
- **Both:** Esc or Start pauses, F is fullscreen.

## What makes them feel good
**Forgiving in ways you do not notice**
- *Mothwane* remembers a turn pressed too early and still accepts one pressed a little late, cutting the corner smoothly. Enemies
  choose only at crossings and show where they are going. After each death in a garden they are quietly a little slower.
- *The Letter* still lets you jump just after leaving an edge, remembers a jump pressed just before landing, slides you round corners
  you bump your head on, and hangs a moment longer at the top of a jump. After a mistake you are playing again within about half a
  second, and there are no lives to lose.
- Danger is announced before it hurts, hitboxes are smaller than the drawings, and nothing dangerous blends into the background.

**Measured, not guessed**
- The rules of both games run without graphics, so bots play hundreds of games in seconds. In *Mothwane* a clumsy beginner bot, a
  simple one and a careful one set the difficulty, so it rises gently with no sudden jump.
- In *The Letter* a planner plays the real simulation and checks every route, postbox and hidden letter, and also what a player can
  see in time. Another bot has to beat the boss in several different runs with hardly a scratch.

**Rich surfaces, made in code**
- There are no image files behind the worlds, except pictures of the gardens for browsers without WebGL2. Leaves, water, stone,
  plaster and tiles are generated with variation, then lit by moving light, with shadow, weather, glow and depth on top.

**Sound that listens**
- All music and effects are synthesised while you play. Layers come in with danger, height or progress. Both games are levelled to
  the same loudness (about -17 LUFS) and effects are balanced against the music.

**Smooth at any speed**
- The rules run in fixed steps of 1/120 second and drawing is interpolated between them, so speed does not depend on the frame rate.

## How it was made
Both games were made by Claude (Opus 5.6, in Claude Code) on the evening of 27 December 2026, in **one session**: from 17:12 to about
19:00, with a pause of 50 minutes in it, so roughly an hour of work on the clock. Eight subagents worked side by side on separate
files (rules, mazes and levels, drawing, sound, menus); the main session made the designs, joined the parts, tested and tuned. The
git log has one commit per step.

After a first round of play a second one followed the same evening: three pits without a way out were found and fixed, and the stutter
in Firefox was measured and solved.

Tested so far: bots, automatic checks and screenshots, and on a real graphics card (1080p, 60 Hz) in Firefox and Brave: both games hold
60 frames per second, with 0.1-0.3 % of the frames one beat late in Firefox. Still to be done by a person: a real controller, real
fullscreen and listening to the sound.

`PLAN.md` is the plan, `PROGRESS.md` the log with decisions and open points, and each game's `DESIGN.md` describes the design and the
code. `tools/` holds the testers: `check.mjs` and `play.mjs` (run a page, press keys, take pictures), `firefox.mjs` (the same in Firefox, with
frame times), `mazecheck.py` and `loudness.mjs`.
