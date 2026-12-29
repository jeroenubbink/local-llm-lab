The player did not like the last version: worse than the one before. This is the biggest job of the three games, so start
with the mazes and the music.

- **The mazes are a uniform lattice.** Every other row is a corridor running the whole width, with an identical row of
  rounded squares between them; every maze looks the same and it is repetitive to play.
- **11 wrap-around tunnels per maze.** The player always has to watch enemies on the other side of the screen. The maze
  checker only passed because it counted every tunnel as an escape route. Now: 1 or 2 tunnels per maze, and mazecheck counts
  them. Rebuild every maze with its own outline and varied wall pieces (see "Its mazes are built").
- **No music, and the sound is very quiet.** Add music for the title, play (different per maze, reacting to danger and
  power-ups) and the ending, sounds for every event, and make it clearly audible: a compressor, balanced levels, volume
  sliders.
- **Look:** the HUD in the side margins and the dark palette are a good start. The board is a grid of identical squares on
  dark blue: give each maze its own palette, textured walls with depth, light around the player and the enemies, and a scene
  around the maze.
- **Characters** are flat triangles and squares; animate them and give each enemy a look that matches its hunting style
  (the HUD already names them: direct, predict, flank, roam: good).
- **Gameplay:** a progress meter, an escape skill (a short dash charged by collecting), quiet mercy after deaths, and a
  difficulty curve measured with a clumsy beginner bot.
