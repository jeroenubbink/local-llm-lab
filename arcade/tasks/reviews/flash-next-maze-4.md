A big step forward: the maze fills the screen, the daemon core is built into the maze, the HUD and crew board are large and
clear, and the beginner curve is exactly right (100 / 100 / 92 / 79 / 67 / 50 %; I reran it: maze 1 30/30). Keep all of
that and keep the mazes. What is left, biggest first:

- **Walls are still outlines only.** Inside a wall block you see the same grid backdrop as outside the maze, so the walls
  look like wireframes. Give the wall masses a solid material per grid (a fill with texture, a lit top edge, a shadow onto the
  corridor), so the corridors read as carved channels.
- **Outside the maze** looks the same as inside the wall blocks. Make the area outside the outline a scene in the grid's
  theme, clearly different from the walls.
- **Small and low-contrast text:** the bitmap font looks jagged at some sizes, and secondary lines ("BEST 0", "155 BITS LEFT",
  "LEARN THE LOOPS") are small and grey. Raise their size and contrast; keep the bitmap font only where it renders crisply.
- **Dots and power cells:** the dots are small, and the power cells are flat pink squares in a circle. Make the dots
  brighter with a soft glow, and the power cells pulse and glow so they read as the special thing.
- Then your own plan for iteration 2 (juice: particles, transitions, slow-motion on eating a daemon, a staged maze clear).
- **Loudness, measured:** nobody can hear the game in a headless browser, so measure it: render 10 seconds of each music
  track plus effects with an OfflineAudioContext, and check that the RMS level is about -18 to -14 dBFS and peaks stay below
  -1 dBFS. Write the numbers to ROADMAP.md.
