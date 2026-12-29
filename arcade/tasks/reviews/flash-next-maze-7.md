The shape is back: the outside of the maze is dark, and the L-shape of grid 1 reads at once. READY... GO, slow motion on death
and the measured contrast are good work. I reran the beginner bot: 100 / 100 / 92 / 75 / 58 / 50 %, still very good. This is
the last iteration, so polish, and break nothing:

- **The dots are now too big and too bright.** They are larger than the walls between corridors and glow into each other, so
  the maze looks like rows of lights. Make them smaller (about a third of the corridor width), with a small glow, and keep
  the power-ups clearly larger.
- **The wall slab is one large flat blue area.** Give the slab more depth: a lighter top edge, a darker side face or shadow
  along the corridors, and a pattern that is quieter in the middle of large slabs.
- **Single-tile wall posts are still 14-22 per maze** (Mothwane: 0-2). This is the main maze-design gap that is left.
  Merge posts into neighbouring wall pieces or into longer bars, then rerun mazecheck and the bots, and keep the curve.
- **The DAEMON CORE label is a plate that covers part of a corridor.** Draw the name inside the core, or leave it out after
  the first seconds.
- **The left panel's text is crowded and the panel looks unfinished** (no frame, the CREW list runs into the edge). Give both
  side panels the same frame, spacing and type sizes.
- **Finish:** update README.md with the controls and the grids; recheck mazecheck, the bots and the browser checks.
