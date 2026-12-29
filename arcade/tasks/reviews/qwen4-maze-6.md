Sectors 2 and 3 are a real step: a brick forge in an octagon with golden embers, and a green cross-shaped garden. They now
look like places. Two things went backwards or stayed behind, so start there:

- **The curve became too steep.** I reran `node test/bot.js 12 novice`: 100 / 100 / 67 / 50 / 17 %. Sector 5 at 17 % is a
  wall for a beginner, and the step from 100 to 67 is abrupt. Aim for roughly 100 / 90 / 80 / 65 / 50 %, and run at least
  30 games per sector so noise does not mislead you (you found that yourself last time).
- **Sector 1 is still the plainest**, and it is the first thing a player sees. It is still a rectangle with dark teal walls
  and thin cyan rims; the metal panels are barely visible. Give it a silhouette that is not a rectangle and a material with
  as much contrast and character as sectors 2 and 3.
- **The side panels are the same in every sector**: a flat dark box. Let them take the sector's colour and a little of its
  material (a tinted frame, a subtle texture), so the whole screen changes with the sector.
- **Juice, check and finish:** particles when collecting and eating, floating score numbers, a short shake and slow motion on
  death, a "ready... go" intro, and a staged sector clear (the maze flashes, the bonus counts up, then a transition). Make sure
  each one is visible in a screenshot sequence.
- **Steering:** confirm with a test that an early turn is taken at the next junction, a turn pressed just past the centre
  still counts, and that the player never turns by itself.
