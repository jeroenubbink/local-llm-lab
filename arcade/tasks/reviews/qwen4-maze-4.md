A big step forward: the HUD in the side panels, walls as rounded masses, hunters with eyes, a roster that shows what each
hunter does, a dash, mercy and a progress meter. Keep all of it. What is still missing, biggest first:

- **No difficulty curve at all.** I reran `node test/bot.js 10 novice`: the beginner clears all five sectors 10/10, each in
  about 52 seconds. Sector 5 plays exactly as easily as sector 1. Check that the novice really is clumsy (reaction delay,
  the occasional wrong turn, no dash), then tune the later sectors (speed, release times, wander/hunt phases, power-up
  length) until the beginner clears sector 1 nearly always and the rate falls gently to about 50 % in sector 5.
- **The silhouettes do not read.** Sector 1 looks like a plain rectangle: cells outside the outline are drawn like the inside,
  as dark wall panel. Draw everything outside the outline as the scene (not as walls), so each sector's shape is visible.
- **Walls and floor look almost the same:** a thin cyan line around a dark fill on a dark floor. Give the wall masses a real
  material per sector (a gradient, texture, a lit top edge, a shadow on the floor), and make the floor clearly different.
- **The dots are small and dim.** Make them brighter and a little larger, with a soft glow, so the route ahead reads at a
  glance. Power stars should pulse.
- **The margins are empty black**, and the right panel is half empty. Put the sector's scene behind everything, and use the
  space (for example a live hunter portrait, the next sector preview, or the run stats).
- **The title screen** is text on a starfield. Make it alive: an attract mode with the maze and hunters moving behind the menu.
- A few 1x1 posts remain in sector 1 (the middle rows): merge them into bigger pieces.
- **Loudness, measured:** nobody can hear the game in a headless browser, so measure it: render 10 seconds of each music
  track plus effects with an OfflineAudioContext, and check that the RMS level is about -18 to -14 dBFS and peaks stay below
  -1 dBFS. Write the numbers to ROADMAP.md.
