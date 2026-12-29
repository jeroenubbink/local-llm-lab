This folder holds a maze-chase game, LUMEN//RUN, in its second version. I played both versions. Your job: make it a game
people enjoy playing. You may rework anything (code, mazes, art, sound); keep its name, its theme and what was good. It must
have at least 4 mazes, a way to win, a way to lose, and an ending.

## What I found when I played it

The first version:
- By far the best of the maze games I tried: the hunters were fair, not overly punishing.
- Too few intersections, and a few short dead ends.

The second version (this one) is worse:
- The map layout is very repetitive: every maze is the same kind of lattice.
- Way too many screen wraps: 11 wrap-around tunnels per maze. Whenever I go around the left or right side of the screen I have
  to watch the enemies on the opposite side.
- No music, and the sound is very low in volume.

mazecheck.py on its 4 mazes: 0 dead ends and 0 trap corridors, but 11 tunnels each and a junction every 3.5-4.4 tiles: it
passes the loop rules only by opening up every other row.

What makes a chase game fun is that the player is always one good decision away from escaping. The rules below are what that
takes; follow them, and research more yourself (step 1).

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
- 1 or 2 wrap-around tunnels per maze, no more: they are escape routes and enemies slow down in them, but with more you are
  always watching both sides of the screen.
- Every maze has its own character and shape: no uniform lattice, not the same pattern in every maze.
- `mazecheck.py` in this folder measures all of this. Store each maze as a list of strings ('#' wall, anything else floor; mark
  the enemy home as '#' for the check), export them as JSON, and run `python3 mazecheck.py mazes.json`. Every maze must show 1-2
  tunnels, 0 dead ends, 0 trap cells, 0 open 2x2 blocks and a longest corridor of at most 8.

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
- Music during play (and for the menus and the ending) and sound effects, clearly audible at normal volume, with volume
  settings.
- Browsers let a page start sound only after a key press, mouse click or touch; gamepad buttons do not count. I play with the
  controller, so make sure sound still works then.
- README.md says how to start it, the controls, what you made, the mazecheck and bot results, and what you changed.

Test it in a real browser before you finish: play it, and check that it feels fair, not only that it works.
