# Mothwane

*The moon fell into the garden. Bring it home before dawn.*

A maze chase through six moonlit gardens. You are Luna, a small silver moth. Gather every drop of moondew and the moon above the
garden is whole again. Four Gloams, shadows that grew in the dark, hunt whatever glows.

## Start
Open `index.html` in Firefox or a Chromium-based browser (Chrome, Chromium, Brave, Edge). No server, build step or internet needed.

The game asks for **one key press or mouse click** first. Browsers only switch sound on after that, and a controller button does
not count as one. After that you can play with the controller alone.

## Controls
| | Keyboard | Controller |
|---|---|---|
| Steer, move in menus | arrow keys or WASD | D-pad or left stick |
| Flit, confirm | Space, Enter or Z | A |
| Back | Esc or Backspace | B |
| Pause | Esc or P | Start |
| Fullscreen | F | in Settings |
| Sound on or off | M | volumes in Settings |

Controllers can be connected at any moment. If one drops out, the game pauses.

**On a touch screen:** swipe anywhere to steer. The swipe counts after a few millimetres, so do it early and leave the finger down if you like.
Tap anywhere, or on the feather, to Flit. A small arrow beside Luna shows a turn that is still waiting for its opening. *Steer by: Arrows* in Settings
gives four arrows instead. How to open the game on a tablet is in the [README one folder up](../README.md#on-a-tablet-or-phone).

## How it plays
- **Press early.** Luna remembers a direction and takes it at the next opening. A press just after a crossing still counts. She
  never stops by herself and can always turn around.
- **Flit** is a short burst straight through any Gloam. Forty drops of dew charge one, and you can save two.
- **Moonflowers** bring Full Bloom: for a few seconds the Gloams wilt and flee. Touch them one after another; each is worth double.
- **Every Gloam hunts in its own way.** Bramble follows the dust you leave behind, Hush glides to the crossing you are heading for,
  Loom guards the thickest dew, Fidget is brave for five seconds and then a nervous wreck. A streak of light shows where each goes next.
- **Night gifts** appear twice in every garden and help you for a moment.
- After the sixth garden comes the ending, and then **Second Night**: the same gardens, faster.
- **Gentle night** in Settings gives slower Gloams and five moths. High scores, settings and reached gardens are saved.

## What is inside
- Everything is made in code: the hedges, water, brass and stone are painted by shaders and lit with moving light and soft
  shadows; music and effects are synthesised while you play, one piece per garden, with layers for danger and the last dew.
- Without WebGL2 the game shows pictures of the same gardens and plays the same.
- The rules run without graphics (`js/sim.js`), so bots can play hundreds of games. That is how the mazes were chosen and the
  difficulty was tuned. All six mazes have no dead ends and no trap corridors.

`DESIGN.md` has the design, the numbers and the code structure. The fonts are Cormorant Upright and Josefin Sans (SIL Open Font
License, in `assets/`).

## Tests
```
node maze/tests/movement.mjs            # turning, buffering, tunnels
node maze/tests/export.mjs              # runs tools/mazecheck.py on all mazes
node maze/tests/bots.mjs 500 novice     # clear rates per garden (novice, greedy, careful)
node maze/tests/fairness.mjs            # could each death have been avoided?
TOUCH=1 GPU=1 Q="?garden=1&skipgate=1" node tools/play.mjs maze/index.html js:maze/tests/touch-page.js "eval:W.swipes()" "eval:W.play()"   # sloppy swipes; a garden played by swiping
```
After changing a maze or a material, run `node maze/tests/bake.mjs` to renew the pictures for browsers without WebGL2.
