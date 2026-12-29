This folder holds the maze-chase game you made and improved earlier. This is iteration 5 of 5: in each iteration a reviewer
plays and inspects your game, and you improve it from the review. The goal is to come as close as you can to the best modern
maze-chase game the reviewer has seen (described below). Keep your own idea, name, characters and theme; make them much better.

Start by reading ROADMAP.md if it exists: it is your own memory of earlier iterations. You have about 60 minutes. Work through
the review from the top (the biggest gaps first), keep the game working at every step, and finish with a game that runs. Before
you stop, update ROADMAP.md: what you did in this iteration, what you measured, and what is still left to do.

## The review of your game

Good iteration. Sector 1 now has an arch silhouette and a lit material, the side panels take the sector's colour, the sector
clear is staged, and the steering test passes. I reran the beginner bot (12 runs): 100 / 100 / 83 / 83 / 83 %; your 40-run
numbers (100 / 88 / 83 / 65 / 53) show the curve now has a real slope. This is the last iteration, so polish, and break nothing:

- **Sector 1's silhouette still reads mostly as a rectangle with cut corners.** Push the shape further (a clearer dome or
  arch top, and narrower bottom corners), so it is as recognisable as the cross of sector 3 and the house of sector 5.
- **The "SECTOR / READY" banner sits on top of the enemy home and the maze**, half transparent, and is hard to read there.
  Put it on a dark plate, or show it in the panel area, and fade it out cleanly when play starts.
- **The right panel has a large empty band** between PACK MODE and TIME. Use it (for example a small mini-map of the sector
  or the sector's name and motif), or move the blocks so the spacing is even.
- **Music and sound:** listen in your measurements for clipping or harsh notes when many sounds overlap (a dash, a pick-up
  and a death at once), and check that each sector's music differs in more than tempo.
- **Finish:** update README.md with the controls, the sectors and what each hunter does; recheck mazecheck, the bots and
  the steering test, with zero console errors.

## What the best modern maze-chase game does (the target)

**It looks like a finished game, not a programmer's sketch**
- The maze fills the 16:9 screen (1920x1080 design size, scaled). The score, lives, level name and progress sit in the margins
  left and right of the maze, in large, readable type; nothing important is tiny or grey on black.
- Every maze has its own shape (silhouette), theme, materials, colours and light. Outside the maze there is a scene in the
  same theme (never flat black or an empty grid).
- Walls and floors have texture and depth: noise, grain, highlights on top edges, soft shadows, rounded corners, small details
  scattered with variation (no two wall blocks look the same). Draw the static maze once into an offscreen canvas per maze,
  then draw only what moves each frame.
- Light: the player glows and lights the corridors near them, enemies glow in their own colour, collectibles twinkle; a soft
  glow (additive blending or shadowBlur), a vignette and a colour mood per maze.
- Characters are drawn with care and animated: eyes that look where they are going, squash on turns, wing beats or bobbing,
  trails. Each enemy looks like its personality.
- Juice: particles when collecting, floating score numbers, a short screen shake and a slow-motion moment on death, smooth
  transitions between screens and mazes, a "ready... go" intro.
- A title screen with an animated backdrop, a settings screen, a pause screen, a game-over and an ending screen, all in the
  same style.

**It sounds like a finished game**
- Music always plays: on the title, during play and on the ending. Each maze has its own key, tempo or lead instrument. The
  music reacts: a layer (drums, bass) grows when enemies are close, and a power-up switches to a brighter variation.
- Collecting dots plays the next note of a scale that fits the music, so eating a row is a little melody.
- Every event has a sound: dot, power-up, eating an enemy (rising pitch for a chain), death, extra life, maze clear, menus.
- Loud enough: a master compressor or limiter, music and effects balanced, default volumes 80 %, separate music and effects
  sliders that are saved. It must be clearly audible at normal system volume.
- All sound can be made with the Web Audio API in code (oscillators, noise, filters, envelopes, delay); no files needed.

**It plays well**
- The goal is always visible (a progress meter that fills as you collect).
- The player goes exactly where the player steers. Input is buffered (an early turn is taken at the next junction) and a turn
  pressed a moment late still counts. Never choose a direction for the player: at a junction without input the player keeps
  going straight, or stops if there is a wall.
- One extra skill to save yourself, for example a short dash charged by collecting dots that passes through enemies, so a
  pincer is not a certain death.
- The enemies (3 or 4) each hunt in their own readable way, alternate hunting and wandering, choose only at junctions, show
  their next direction, avoid following each other through the same corridor, and are never faster than the player.
- Quiet mercy: after each death in a maze the enemies are slightly slower (for example 3 % per death, up to 3 times).
- Power-ups make enemies flee and flash before the end; eating several in a row doubles the points each time.
- Difficulty is measured, not guessed: let bots play many games without graphics, including a clumsy beginner bot (slow,
  randomised reactions, the occasional wrong turn). The beginner must clear maze 1 nearly always, and the clear rate should
  fall gradually maze by maze, with no sudden jump. Write the table to ROADMAP.md.
- Movement in fixed time steps (for example 1/120 s) with drawing interpolated between them: smooth at any frame rate.

**Its mazes are built, not drawn by hand**
- Corridors one tile wide, no dead ends, no trap corridors, no open rooms, a junction at least every 6 tiles, no corridor
  longer than 8 tiles, 1 or 2 wrap-around tunnels per maze (not more).
- Varied wall pieces: long blocks, L, T and U shapes, a few large blocks; not a field of 1x1 posts or a uniform lattice where
  every row looks the same.
- A good method: draw the maze's outline (a shield, a house, a ring, a cog, a crescent...), split the inside into wall pieces,
  and make the corridors the borders between the pieces, so there are no dead ends by construction. Generate several
  candidates per maze and keep the one the bots like best.
- `mazecheck.py` in this folder measures the rules: export the mazes as JSON (a list of mazes, each a list of strings, '#'
  wall, the enemy home as '#') and run `python3 mazecheck.py mazes.json`. Every maze must show 0 dead ends, 0 trap cells,
  0 open 2x2 blocks, a longest corridor of at most 8, and 1 or 2 tunnels.

## Requirements (unchanged)

- It runs in a desktop browser without the internet: everything lives in this folder. Opening index.html must be enough (or
  README.md gives the one command that starts a local server).
- Keyboard, and an 8BitDo controller through the Gamepad API (D-pad and left stick move, A confirms, B goes back, Start
  pauses), everywhere including the menus.
- Browsers start sound only after a key press, mouse click or touch; gamepad buttons do not count. Show a "press any key or
  click" screen first, so sound works when the player then uses the controller.
- Test it in a real browser (the browser-check skill): load without errors, play with the keyboard and with gamepad input,
  look at the screenshots and judge them as a player would.
- README.md: how to start, the controls, what you made, mazecheck and bot results, and what changed in this iteration.
