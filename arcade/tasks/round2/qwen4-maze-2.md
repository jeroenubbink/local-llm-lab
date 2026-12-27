This folder holds the maze-chase game you made earlier. I played it. This is round 2: make it a game people enjoy playing. Keep
your own idea, characters, art and sound; rework whatever is needed, mazes included. It must still have at least 4 mazes (add
some if you have fewer), a way to win, a way to lose, and an ending.

## What I found when I played it

- Slightly more playable than the others, but the enemies are far too smart: it would take me hours of practice to outsmart
  them and finish a maze.
- Not nearly enough intersections to keep going: too long single lanes, and dead ends you have to go into to collect dots.
- mazecheck.py on your 4 generated mazes (export them as strings to check): 3-10 dead ends each, 21-75% of the floor in trap
  corridors, corridors up to 25 tiles long without a choice, a junction only every 8-10 tiles.

What I found in all the maze games: none was really playable. What makes a chase game fun is that the player is always one
good decision away from escaping. The rules below are what that takes; follow them, and research more yourself (step 1).

## Step 1: research

Use web search and read pages on what makes maze-chase games fun and fair: maze design, enemy behaviour that is readable,
cornering and turn controls, pacing and difficulty curves. Write what you learned to RESEARCH.md, with the sources (URLs), and
what you decide to apply. Then fix the game following the rules below.

## Step 2: the rules

**The maze**
- No dead ends. Every corridor has two ways out.
- No trap corridors: no stretch that splits the maze in two, or that you can only leave the way you came. From every spot there
  must be at least two escape routes.
- A choice at least every 6 tiles; no corridor longer than 8 tiles without a junction.
- Corridors one tile wide: no open rooms, where enemies simply swarm the player.
- Wrap-around tunnels at the sides are good: they are escape routes, and enemies slow down in them.
- `mazecheck.py` in this folder measures all of this. Store each maze as a list of strings ('#' wall, anything else floor; mark
  the enemy home as '#' for the check), export them as JSON, and run `python3 mazecheck.py mazes.json`. Every maze must show 0
  dead ends, 0 trap cells, 0 open 2x2 blocks and a longest corridor of at most 8.

**Moving and turning**
- Movement on the grid, but forgiving: a direction pressed before a junction is remembered and taken at the junction (input
  buffering), and a turn pressed just after the centre of a junction still counts.
- Reversing is always allowed, immediately.
- The player keeps moving in the current direction until they turn or hit a wall; they never stop at a junction by themselves.
- Speed independent of the frame rate. The player starts at about 6-7 tiles per second, and is slightly faster than the
  enemies at the start of every maze.

**The enemies**
- They are not perfect hunters. They alternate between hunting and wandering back to their own corners. In the first maze the
  wandering phases are long, and they get shorter maze by maze.
- Each enemy hunts in its own way (for example: one chases, one aims ahead of the player, one wanders, one keeps its distance),
  so that together they put pressure on the player without all stacking on them.
- They choose a direction only at junctions, never turn around in the middle of a corridor except when their phase changes, and
  show where they are going (eyes or a trail). The player can read and predict them.
- They leave their home one by one, the first after a few seconds.
- They slow down in tunnels and are slower around corners than the player.
- During a power-up they flee, slower, and flash before it ends. Power-ups are shorter in later mazes.

**Fairness and difficulty**
- Hitboxes smaller than a tile: a hit only counts on clear overlap.
- 3 lives and a way to earn more; after a death a short pause, and all enemies go back home.
- The first maze must be beatable by a first-time player. Raise speed, enemy aggression and shorter power-ups gradually after
  that.

## Step 3: test it as a player, not only as a programmer

- Write a simple bot that plays by clear rules (eat the nearest dot, run from enemies within 4 tiles) and let it play each maze
  many times without graphics. It must survive the first maze for at least 60 seconds on average, and clear it some of the
  time. If it dies within seconds, the game is too hard, however clean the code.
- Play it in a real browser, with the keyboard and with the Gamepad API inputs.

## Requirements

- It runs in a desktop browser. Playing must not need the internet: everything it uses (code, images, sound, fonts) lives in
  this folder.
- It may run a local server if it needs one. Then README.md gives the single command that starts it (Python 3 or Node.js; any
  packages it needs must be installed into this folder). Without a server, opening index.html must be enough.
- Controls: keyboard, and my 8BitDo Ultimate 2 Wireless controller (through its USB receiver; the browser sees it through the
  Gamepad API as a standard gamepad). D-pad and left stick move, A confirms, B goes back, Start pauses. Both work everywhere,
  menus included.
- Browsers let a page start sound only after a key press, mouse click or touch; gamepad buttons do not count. I play with the
  controller, so make sure sound still works then.
- README.md says how to start it, the controls, what you made, the mazecheck and bot results, and what changed in round 2.

Test it in a real browser before you finish: play it, and check that it feels fair, not only that it works.
