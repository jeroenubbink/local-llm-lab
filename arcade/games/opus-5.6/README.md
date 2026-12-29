# Two browser games

| | |
|---|---|
| **[Mothwane](maze/)** | A maze chase through six moonlit gardens. Open `maze/index.html`. |
| **[A Letter for the Storm](platformer/)** | A platformer in four levels, with a storm that needs a letter. Open `platformer/index.html`. |

`index.html` in this folder is a small start page with both games.

## Play
Open the `index.html` of a game in Firefox or a Chromium-based browser (Chrome, Chromium, Brave, Edge). No server, build step or internet
needed. Press one key or click once so the browser allows sound; after that, play with the keyboard or a controller.

- **Mothwane:** steer with the arrow keys, WASD, D-pad or stick. Space or A is Flit, a burst through danger.
- **A Letter for the Storm:** Space or A jumps, again in the air and hold to glide. X swats with the umbrella.
- **Both:** Esc or Start pauses, F is fullscreen.

## On a tablet or phone
A tablet cannot open the files directly, so this computer has to hand them out over your own Wi-Fi:

1. In this folder: `python3 -m http.server 8000`. Leave it running while the children play; Ctrl+C stops it.
2. On the tablet, on the same Wi-Fi, open `http://<address of this computer>:8000`. `hostname -I` shows the address (the first one).
3. If the page does not load, the firewall is in the way. With `ufw`, allow your own network only, for example
   `sudo ufw allow from 192.168.1.0/24 to any port 8000 proto tcp` (and `sudo ufw delete allow from ...` with the same words to undo it).

Touch controls appear by themselves. Good to know:
- **Android:** the first tap switches to fullscreen and holds the screen sideways.
- **iPhone and iPad:** Share, then *Add to Home Screen*. Started from that icon there are no browser bars. An iPhone has no other way to get rid of them.
  The silent switch also silences the games.
- **Upright phone or locked rotation:** the picture turns by itself, just hold the phone sideways.
- **Small children:** *Guided Access* (iPad, iPhone) or *app pinning* (Android) keeps them inside the game.
- **Settings** has button size and left-handed; *Mothwane* also has arrows instead of swiping. *Gentle night* and *A little help* make the games easier.
- `?touch=1` behind the address shows the touch controls on a computer, with the mouse as a finger.

| | Mothwane | A Letter for the Storm |
|---|---|---|
| Move | swipe anywhere; the finger may stay down | left thumb: two arrows that follow the thumb; under water a stick |
| Main button | tap anywhere, or the feather: Flit | the whole right side: jump, again in the air and hold to glide |
| Second button | | umbrella: swat. The thumb can roll onto it in mid-jump |
| Down | | on thin planks a yellow button with an arrow down appears above the jump button: tap it to drop through |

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

The next day came the touch controls, after reading up on which touch games are praised for their controls and why (see `PROGRESS.md`).

Tested so far: bots, automatic checks and screenshots, and on a real graphics card (1080p, 60 Hz) in Firefox and Brave: both games hold
60 frames per second, with 0.1-0.3 % of the frames one beat late in Firefox. Touch was tested with
simulated fingers in Brave, Firefox and WebKitGTK (a relative of Safari). Still to be done by a person: a real tablet and phone, a real
controller, real fullscreen and listening to the sound.

`PLAN.md` is the plan, `PROGRESS.md` the log with decisions and open points, and each game's `DESIGN.md` describes the design and the
code. `shared/` holds the page code both games use (`platform.js`, `touch.js`); each game has a copy. `tools/` holds the testers: `check.mjs` and `play.mjs` (run a page, press keys, take pictures), `firefox.mjs` (the same in Firefox, with
frame times), `mazecheck.py` and `loudness.mjs`.
