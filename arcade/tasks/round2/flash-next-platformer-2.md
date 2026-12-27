This folder holds the platformer you made earlier: a browser game with 4 levels. I played it. This is round 2: make it a game
people enjoy playing.

## What I found when I played it

- The story and the background music were great: yours was the only game with music.
- I reached level 2, and each level brings a new mechanic, as modern platformers do. You clearly know what a modern platformer
  should have.
- The execution is the problem: there are a lot of glitches, items are glitchy, and it is very hard and punishing.

What I found in all the platformers: the graphics are close to modern games, but the play feels like the early 80s. It is
punishing, unpredictable, unforgiving and too linear. Modern platformers are known for feeling fair and good in the hands.

## Step 1: research

Before you change code, use web search and read pages to find out what players enjoy in modern platformers, and why. Look at
least at these topics, and add any you find yourself:
- game feel: how jumping, running and landing are made to feel responsive and forgiving;
- fairness: hitboxes, hazards, telegraphed enemies, deaths that feel like your own fault;
- checkpoints, respawn and difficulty: how games keep you playing instead of quitting;
- camera: how the player sees what is coming;
- level design: alternatives to one long corridor, such as branching routes, secrets, loops and teaching a mechanic safely
  before testing it;
- sound and music: what they add to the feel of a game.

Write what you learned to RESEARCH.md: per topic the techniques, why players like them, the sources (URLs), and what you decide
to apply to this game.

## Step 2: apply it

Apply as much of your research as you can. Fix the problems I found first. Keep what was good. You may rework anything,
levels included. The game must still have 4 levels, a way to win, a way to lose, and an ending.

Every game needs sound: if any sound effects or music are missing or broken, add them, made by you (for example with the Web Audio API).

## Requirements (unchanged)

- It runs in a desktop browser. Playing must not need the internet: everything it uses (code, images, sound, fonts) lives in
  this folder.
- It may run a local server if it needs one. Then README.md gives the single command that starts it (Python 3 or Node.js; any
  packages it needs must be installed into this folder). Without a server, opening index.html must be enough.
- Controls: keyboard, and my 8BitDo Ultimate 2 Wireless controller (through its USB receiver; the browser sees it through the
  Gamepad API as a standard gamepad). D-pad and left stick move, A jumps and confirms, B goes back, Start pauses. Both work
  everywhere, menus included.
- Browsers let a page start sound only after a key press, mouse click or touch; gamepad buttons do not count. I play with the
  controller, so make sure sound still works then (for example a "press any key or click to start" screen, or a clear way to
  turn sound on).
- README.md says how to start it, the controls, and what you made. Add a section on what changed in round 2.

Test it in a real browser before you finish: play it, and check that it feels fair, not only that it can be finished.
