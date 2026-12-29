A huge improvement: real mazes with their own layouts, 1-2 tunnels, music and sound, an escape dash, mercy, a large HUD in
the margins, and a measured curve (the beginner clears 12/11/9/7 of 12: good). Keep all of it. What is left, biggest first:

- **The maze is hard to read.** Walls and floor are almost the same teal, and the maze is drawn as a patchwork of square
  tiles with a checkered tint, so it is hard to see where the corridors run. Draw the walls as solid masses: merge
  neighbouring wall tiles into one shape with a rounded outline along its edges (not an outline per tile), give them a lit top
  edge and a shadow, make the floor clearly darker, and the sparks brighter.
- **The silhouettes do not read.** "Shield circuit" looks like a rectangle, because the cells outside the outline are drawn
  as wall. Draw everything outside the outline as the scene, so the shield, house, ring and crescent are visible.
- **The background** is a few flat semicircles; it looks unfinished. Make a scene per sector that fits its name.
- **Sound with a controller:** the README says a controller-only start runs without sound. Every start must go through a
  first "press any key or click" screen, so the music always plays when the player then uses the controller.
- **Characters** are small flat icons. Make them bigger, animated (eyes that look ahead, squash, glow), each hunter shaped
  after its style.
- The HUD shows "MERCY -0% SPEED" from the start: show the mercy line only once it applies.
- **Loudness, measured:** nobody can hear the game in a headless browser, so measure it: render 10 seconds of each music
  track plus effects with an OfflineAudioContext, and check that the RMS level is about -18 to -14 dBFS and peaks stay below
  -1 dBFS. Write the numbers to ROADMAP.md.
