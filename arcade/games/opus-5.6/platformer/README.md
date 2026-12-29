# A Letter for the Storm

*One last letter. No address. Just: "To whoever keeps the storm."*

A platformer in four levels. Pim, the smallest courier of the Harbour Post, carries a letter nobody else wants to deliver: over
the rooftops, through the kite farms and a drowned arcade, up to the lighthouse where the storm lives.

## Start
Open `index.html` in Firefox or a Chromium-based browser (Chrome, Chromium, Brave, Edge). No server, build step or internet needed.

The game asks for **one key press or mouse click** first. Browsers only switch sound on after that, and a controller button does
not count as one. After that you can play with the controller alone.

## Controls
| | Keyboard | Controller |
|---|---|---|
| Run, swim, move in menus | arrow keys or WASD | D-pad or left stick |
| Jump, confirm | Space, Enter or Z | A |
| Glide | jump again in the air and hold | A again, hold |
| Swat with the umbrella | X, J or K | X |
| Back | Esc or Backspace | B |
| Pause | Esc or P | Start |
| Fullscreen | F | in Settings |
| Sound on or off | M | volumes in Settings |

Controllers can be connected at any moment. If one drops out, the game pauses.

**On a touch screen:** the left thumb walks (a small slide back turns round, under water it is a stick). The whole
right side is the jump button: again in the air and hold to glide. The umbrella button swats, and the thumb can roll onto it in mid-jump.
On thin planks a yellow button with an arrow down appears above the jump button: tap it to drop through. Jumps are
forgiven a little more than with keys. How to open the game on a tablet is in the [README one folder up](../README.md#on-a-tablet-or-phone).

## How it plays
- Hold jump longer to jump higher. Land on awnings, jellyfish and most enemies to bounce; hold jump to bounce higher.
- The open umbrella rides the wind. Under water, the ring of bubbles around Pim is the air that is left; big glowing bells refill it.
- **Four hearts, no lives, no game over.** A pit or thorns cost one heart and put you back on the last safe ground. Without hearts
  you wake up at the last postbox, in under a second.
- Every level has four stamps to earn: reach the end, find the three lost letters, be swift, never run out of hearts.
- **A little help** (title and Settings) offers eight hearts, free falls, slower weather and a bigger umbrella. Stamps count all the same.
- Progress, stamps and settings are saved, and so is the last postbox.

## The four levels
1. **Tin Roof Morning:** awnings and warm chimney air over the harbour.
2. **The Kite Farms:** three windmills to restart, in any order, with rivers of wind between them.
3. **The Drowned Arcade:** swimming, currents and curious eels.
4. **The Long Stair:** straight up the lighthouse with bells that swap the platforms, and at the top, the storm.

## What is inside
- Everything is made in code: stone, plaster, tiles, grass and water, the painted skies, the characters and the story cards. Music
  and effects are synthesised while you play. One theme returns in every level and changes with height, danger and water.
- Without WebGL2 the game falls back to a plainer picture and plays the same.
- The rules run without graphics (`js/sim/`), so a planner can play every level and check that the exit, every postbox and every
  letter can be reached, that no danger comes into view too late, and that no landing is blind.

`DESIGN.md` has the design, the numbers and the code structure. The fonts are Fraunces, Nunito and Caveat (SIL Open Font License, in
`assets/`).

## Tests
```
node platformer/tests/sim.test.mjs            # collision, jump forgiveness, enemies, boss, random play
node platformer/tests/levelcheck.mjs          # routes, postboxes, letters, fairness (--write renews the demo bot's routes)
node platformer/tests/stuck.mjs 1 2 3 4       # is there a way out of every place? (level 2 takes about 7 minutes)
node platformer/tests/bot.mjs                 # the demo bot plays every level from every postbox
node platformer/tests/tour.mjs 2              # pictures of a level along the bot's route
TOUCH=1 GPU=1 LIMIT=300 Q="?level=1&skipgate=1&nostory=1" node tools/play.mjs platformer/index.html js:platformer/tests/touch-page.js "eval:F.run()"   # a level played with fingers
```
Add `?skipgate=1&level=2&bot=1` to the address to watch the bot play a level.
