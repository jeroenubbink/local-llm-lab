Solid iteration: walls now have depth and a side face, each sector has its own scene, the prism panel says what it does, the
clear has a flash and a count-up, and the steering tests pass. I reran the beginner bot: 12 / 11 / 9 / 7 clears of 12, the curve
holds. This is the last iteration, so polish, and break nothing:

- **The walls are now the biggest and brightest area on screen.** In sector 1 the teal wall slab, with its bubble texture,
  is lighter than the corridors and busy, so the corridors, sparks and characters do not stand out. Make the wall body
  darker and calmer (keep the rim light and the side face), so the corridors read as the bright paths.
- **Many corridors have no sparks**, so the maze looks half empty from the start. Either put sparks in every corridor, as
  Mothwane does, or make the empty ones clearly different (for example darker), and keep the bot curve.
- **Single-tile wall posts remain: 7 / 8 / 5 / 4.** Mothwane has 0-2 per maze. Merge them into neighbouring wall pieces
  where it keeps the mazecheck rules.
- **The progress bar in the left panel and the dash bar in the right panel run past the panel's edge.** Keep every bar inside
  its panel, with the same margins as the text.
- **Finish:** update README.md with the controls, the sectors and what each hunter does; recheck mazecheck, both bots and
  the steering tests, with zero console errors.
