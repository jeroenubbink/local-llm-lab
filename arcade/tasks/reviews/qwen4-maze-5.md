Good progress again. The difficulty curve now exists: I reran `node test/bot.js 12 novice` and got 100 / 83 / 92 / 67 / 67 %
clears. The side panels are rich (pack intel, next-sector preview, timings), the walls are rounded masses, and the music is
measured at a sensible level. What is left, biggest first:

- **It still looks like a neon diagram, not a place.** Walls are a dark teal fill with a thin cyan outline on an almost
  identical dark floor. This is the largest gap to the target. Per sector, give the walls a real material you paint once into
  the offscreen canvas: a vertical gradient, a pattern (bricks, circuit plates, leaves, metal panels...), noise, a lit top
  edge, a darker side face that suggests height, and a soft shadow cast onto the floor. Make the floor a different material
  (tiles, grating, sand...) with its own subtle pattern. Sector 2, CINDER WORKS, should look nothing like sector 1.
- **The margins and the space outside the maze are empty black.** Paint a scene in the sector's theme behind everything
  (behind the panels too), with slow motion (drifting embers, spores, stars).
- **The dots are small, and the light is weak.** Larger, brighter dots with a glow; let the player cast a clearly visible
  pool of light, and each hunter a coloured one.
- **Sector 3 is easier than sector 2** (92 % vs 83 %): swap them or tune, so the curve only goes down.
- **Text overflow:** "KEEPS ITS DISTANCE, HERDS YOU" runs into the panel edge. Check every panel at 1920x1080.
- **Title screen:** the attract-mode maze behind the menu is a good idea, but the menu text sits on top of the maze lines and
  is hard to read. Put a dark panel behind the menu, or move the maze to the side.
