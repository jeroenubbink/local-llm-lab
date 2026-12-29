# RESEARCH — what makes a maze-chase game fun and fair (round 2)

Researched before reworking GLIMMERLOOP. Sources at the bottom of each section;
decisions I applied are listed per section and summarised at the end.

## 1. Enemy behaviour must be *readable*, not optimal

- "Legibility beats optimality": a perfect pursuer (A* straight at the player)
  is unfair and illegible — the player cannot learn it or play around it.
  Greedy targeting with *different* goals per enemy is predictable enough to
  read and asymmetric enough to keep tension.
  — Prikhodko, "Arcade AI: state machines and greedy ghosts"
- The Pac-Man ghosts are dumb on purpose, but each has a distinct, learnable
  target rule: Blinky beelines at Pac-Man's tile; Pinky targets 4 tiles ahead
  of Pac-Man (cut-off); Inky pivots off Blinky's position (pincer); Clyde
  wanders off and only closes in when near — he "does his own thing and stays
  out of the way".
  — Jamey Pittman, "The Pac-Man Dossier" (gamasutra/gamedeveloper.com)
- Frame Advance's breakdown of the same targeting rules confirms: the
  *target tile* is the whole personality; the ghosts have no real pathfinding
  and happily take the long way round, and that is fine.
  — frameadvance.net, "Enemy targeting"
- Code Like It's 198x: ghosts decide once per tile, skip the direction they
  came from, and never reverse by choice. "The behaviour players read as
  cunning comes entirely from where each ghost puts its target."
  — code198x.com, "Ghost AI"

**Applied:** four hunters with four distinct greedy target rules (VEX =
direct chase; KIP = 4 tiles ahead of the player's heading; BRUTE = wanders,
only charges within a few tiles; NOX = keeps its distance and herds). All
decisions are BFS-flow-field greedy, never perfect pathfinding. The how-to
screen tells the player each hunter's rule so they can learn it.

## 2. Scatter/chase phases are the pacing engine

- Pac-Man alternates scatter (ghosts retreat to their home corners) and chase
  waves on fixed timers; scatter is "a welcome but brief rest" that lets the
  player clear dangerous areas. The scatter/chase timer resets on death and
  on level start, and ghosts emerge already in the first scatter.
  — The Pac-Man Dossier
- Without scatter waves, four pursuers clump into one lethal blob.
  — Prikhodko, Module 1
- Mode changes force a reversal, which is a *visual indicator* the player can
  read ("the system can override… it's a visual indicator of their behavior
  changing").
  — The Pac-Man Dossier

**Applied:** every maze runs scatter/hunt waves on per-maze timers. Maze 1
starts with long scatter waves (14 s) and short hunt waves (5 s); scatter
shortens and hunt lengthens maze by maze (final maze: 4 s scatter / 14 s
hunt). On every phase change all active hunters visibly reverse — the tell
that a hunt is starting. After a death or a new maze the wave timer resets.

## 3. Ghosts must not reverse mid-corridor; turns happen at junctions

- "In all three modes of behavior, the ghosts are prohibited from reversing
  their direction of travel… they can only choose between continuing on their
  current course or turning off to one side or the other at the next
  intersection." Reversal only happens as a system-forced mode change.
  — The Pac-Man Dossier
- Ghosts skip the direction they came from when choosing at a junction.
  — code198x.com

**Applied:** hunters choose a direction only when they land on a tile centre
(a junction or corridor tile), never mid-corridor, and never reverse except
when their phase/mode changes (then they reverse immediately, with the
classic flash of eyes). Tie-breaks are a fixed priority order so identical
situations resolve identically — learnable.

## 4. The player's edge: cornering, buffering, instant reversal

- Pac-Man's core skill is *cornering*: pre-turns and post-turns let the
  player start a turn a few pixels before/after the tile centre, gaining
  distance on ghosts every time. The player never waits for a junction.
  — The Pac-Man Dossier; "Pro tip: taking corners faster in Pac-Man"
- "You don't even have to hold a particular direction since Pac-Man
  continues to move in the direction he's going until stopped by a wall."
  The game is about *where* to move and *when*.
  — KirbyKid, "Pac-Man Design"
- Turn buffers / "hot spot" checks just past a junction are the standard fix
  for players missing tight turns.
  — gamedev.stackexchange 72790; Pittman's dossier (input is sampled per
  frame and remembered until the next tile)

**Applied:** the player moves 6.7 tiles/s and keeps going until they turn or
hit a wall. A direction pressed anywhere is buffered and taken at the next
junction; a turn pressed up to ~0.4 tile *after* passing a junction centre
snaps back and still counts (post-turn window); reversing is instant
anywhere. Hunters get none of this: they turn only at centres and lose speed
while turning, so a clean cornering line genuinely gains distance.

## 5. Speeds, tunnels, and the tunnel-as-escape-route

- Pac-Man is ~10% faster than ghosts at level 1; ghosts' tunnel speed is cut
  "nearly in half" (40–50% vs 75–95% normal), which is what makes side
  tunnels a real escape tool. Eating a dot costs Pac-Man a frame of speed —
  the tension of "one more dot".
  — The Pac-Man Dossier (speed table)

**Applied:** player 6.7 tiles/s from maze 1 (7.3 during a SURGE). Hunters
start at 4.7 tiles/s in maze 1 and rise ~0.22 per maze to 5.6 — always
slower than the player. Hunters drop to ~60% speed inside wrap-around
tunnels and also lose ~30% while making a turn. Tunnels are full-width
corridor rows that wrap left↔right, so they are guaranteed escape routes.

## 6. Maze topology: loops, no dead ends, no trap corridors

- Perfect (tree) mazes have dead ends and bridges; in a chase game a dead
  end is a death sentence and a bridge corridor ("you can only leave the way
  you came") lets two hunters pin you with no counterplay.
  — spelunker docs ("braiding… removes dead ends to create loops, allowing
  multiple paths"); educative.io "Braiding Mazes to Create Loops"
- Braiding (knocking extra walls after tree generation) is the standard
  technique; catlikecoding notes braid loops can shrink walls to pillars, so
  keep corridors one tile wide and avoid 2×2 open blocks.
  — catlikecoding.com "Maze 2"; spicyyoghurt.com (algorithm trade-offs: DFS
  = long winding corridors, Prim = short bushy paths — a mix suits a chase)
- Design-centric maze generation (Kim et al., DigiTra 2019) formalises
  designer constraints like "no stretch longer than k without a choice" —
  exactly what mazecheck.py measures.
  — dl.acm.org/10.1145/3337722.3341854

**Applied:** mazes are generated once, offline, by `tools/gen_mazes.py`
(DFS tree on a cell grid, minus the hunter pen, then braided) and *repaired
until `mazecheck.py` reports* 0 dead ends, 0 trap (bridge) cells, 0 open 2×2
blocks, longest corridor ≤ 8 tiles. Five fixed mazes ship in `js/mazes.js`
(exported to `mazes.json` for checking). Each has 1–2 wrap-around tunnel
rows. Corridors are strictly one tile wide; the hunter pen is a sealed 3×2
block with a door tile above it (marked '#' in the exported grids).

## 7. Difficulty curves and the first maze

- Flow: challenge should start slightly above skill and climb; arcade curves
  use quantity/speed/pattern-complexity/margin levers, and a "multi-peaks"
  model alternates tense and relaxed states.
  — gamedeveloper.com "Difficulty curves: how to get the right balance";
  reigncreativellc.com "Difficulty Curves in Arcade Games"; iaria.org
  "Heuristics about Arcade Game Design"
- Pac-Man itself ramps gently: ghost frightened-time shrinks level by level,
  ghost speed only overtakes the player at level 21, and the first levels are
  deliberately beatable by a new player.
  — The Pac-Man Dossier

**Applied:** maze 1 is tuned so a first-timer (and the test bot) survives:
slowest hunters, longest scatter waves, first hunter leaves after 3 s, 9 s
power-ups. Each maze raises one or two levers (hunter speed, shorter
scatter, faster releases, shorter SURGE, wider BRUTE charge radius) and the
final maze is the peak. 3 lives + extra life at score thresholds; after a
death all hunters return home and the wave timer resets (a fresh breather).

## 8. Gamepad + audio unlocking

- Chrome and Firefox do **not** count gamepad button presses as user
  activation, so WebAudio stays suspended for a controller-only player
  (Mozilla bug 1679817; w3c/gamepad issue #124 is still open on this).
  WebKit *does* grant user activation on `gamepadconnected` (WebKit commit
  642206b, Jan 2025), so Safari unlocks sound as soon as the pad links.
  — bugzilla.mozilla.org/show_bug.cgi?id=1679817; github.com/WebKit/WebKit
  commit 642206b; lists.w3.org Archives/Public/public-webapps-github 2026Jul

**Applied:** best-effort unlock — the audio context is created/resumed on
every key, pointer and gamepad event, and `gamepadconnected` retries
(works in WebKit). Where the browser still blocks it (Chrome/Firefox with a
pad only), the game shows a persistent, unobtrusive hint: "SOUND LOCKED —
press ENTER or click once to unlock". One key press or click unlocks audio
permanently (sticky activation). Documented in README.

## Source list

1. The Pac-Man Dossier — https://www.gamedeveloper.com/design/the-pac-man-dossier
2. Arcade AI: state machines and greedy ghosts — https://gamedev-canon.alekseiprikhodko.com/m01-arcade-ai.html
3. Enemy targeting · Frame Advance — https://frameadvance.net/mechanics/enemy-targeting/
4. Ghost AI · Code Like It's 198x — https://code198x.com/vault/techniques/ghost-ai/
5. Maze Ghost AI Behaviors · Pac-Man Wiki — https://pacman.fandom.com/wiki/Maze_Ghost_AI_Behaviors
6. Naming algorithms and the ghosts in Pac-Man — https://interconnected.org/home/2020/09/07/algorithms
7. Pac-Man Design: Arcade. Doodle. Map. Mechanics — https://designoriented.net/blog/2015/05/18/2015518pac-man-design-arcade-doodle-map-mechanics/
8. Pro tip: taking corners faster in Pac-Man — https://protipoftheday.com/node/178.html
9. Navigating narrow grid junctions (turn assists) — https://gamedev.stackexchange.com/questions/72790/
10. Maze Generation in JavaScript: 8 Algorithms Compared — https://spicyyoghurt.com/tutorials/javascript/maze-generation-algorithms
11. Braiding Mazes to Create Loops — https://www.educative.io/courses/mazes-for-programmers/braiding-mazes
12. Maze 2 (catlike coding, braid/pillar caveat) — https://catlikecoding.com/unity/tutorials/prototypes/maze-2/
13. Design-Centric Maze Generation — https://dl.acm.org/doi/pdf/10.1145/3337722.3341854
14. Difficulty curves: how to get the right balance — https://www.gamedeveloper.com/design/difficulty-curves-how-to-get-the-right-balance-
15. Difficulty Curves in Arcade Games — https://reigncreativellc.com/blog/difficulty-curves-explained/
16. Heuristics about Arcade Game Design — http://www.iaria.org/conferences2021/filesDIGITAL21/DIGITAL_28006.pdf
17. Mozilla bug 1679817: gamepad not counted as user activation — https://bugzilla.mozilla.org/show_bug.cgi?id=1679817
18. WebKit: user activation for gamepadconnected — https://github.com/WebKit/WebKit/commit/642206b4fe41ffa4b671f18ccae0d828a97405ec
19. w3c/gamepad issue #124 discussion — https://lists.w3.org/Archives/Public/public-webapps-github/2026Jul/0272.html