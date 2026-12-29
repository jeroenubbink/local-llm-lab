A big step: the shield outline now reads, the walls are solid masses with readable corridors, the sparks are bright, the
backdrop is a coast at night, the characters have eyes and shapes, and there is a proper "press any key or click" screen.
The beginner curve holds (I reran it: 12 / 11 / 9 / 7 of 12). Keep all of it. What is left, biggest first:

- **The walls are flat.** One even teal with a thin rim. Per sector, paint the wall masses once with a material that fits
  the sector (shield: hammered metal or stone; house: brick or plaster; ring: glass and brass; crescent: moss and bark):
  a gradient, a pattern, noise, a lit top edge, a darker lower edge that suggests height, and a soft shadow onto the floor.
  Give the floor its own subtle texture too.
- **Too many 1x1 posts.** Sector 1 still has about twenty single-tile wall squares; they make it look like a grid again.
  Merge most of them into longer L, T and U pieces (and keep mazecheck green).
- **The backdrop collides with the HUD.** The big orange sun sits right behind "ESCAPE DASH 61%", and the dark sail
  triangles run through "WANDER" / "FOLLOW THE CURRENT" and the hunter list. Keep scene objects out of the HUD areas, or put
  a dark translucent panel behind the HUD text.
- **The maze is small on the screen.** It uses about half the width; scale it up a little so the corridors and characters are
  bigger (the HUD margins can be narrower).
- **The empty top bar** ("SOUND ON", "PAD STANDBY") looks like a debug line. Make it part of the design or move it to the
  pause screen.
- **Juice:** particles when collecting, floating score numbers, a short shake and slow motion on death, a "ready... go"
  intro, a staged sector clear. Check which of these you have; add the missing ones.
