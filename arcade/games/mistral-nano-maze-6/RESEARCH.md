# Round 2 research: making a maze chase readable and fair

## What I read

- **Jamey Pittman, “The Pac-Man Dossier”**  
  https://www.gamedeveloper.com/design/the-pac-man-dossier  
  The important pattern is not simply “make enemies fast.” Chase and scatter waves give the player a recurring breathing window. Each hunter has a different target, while all hunters use short-sighted decisions at intersections. A mode change is also a readable reversal cue. The dossier describes pre-turns and post-turns around a tile centre, faster player cornering, tunnel slowdown, and frightened hunters flashing before recovery.
- **KirbyKid, “Pac-Man Design: Hallways and Turns Level Analysis”**  
  https://www.designoriented.net/blog/2015/06/01/201561pac-man-design-hallways-and-turns-level-analysis/  
  Turns are where player agency lives. Long straightaways and one-way corridors reduce meaningful choices; frequent three- and four-way turns make escape decisions frequent. This directly supports the round-two limits on dead ends, trap corridors, and corridor length.
- **Pancelor, “input buffering for grid games”**  
  https://pancelor.bearblog.dev/input-buffering-for-grid-games/  
  A small input buffer makes early grid-game presses useful instead of discarded. The latest intended direction should win, while holding a direction and tapping another direction should remain distinct.
- **Phaser, “Grid Movement” and “Grid Movement With Turn Points”**  
  https://phaser.io/tutorials/guides/grid-movement  
  https://phaser.io/oss/examples/v4.3.0/tilemap/collision/view/grid-movement-with-turn-points  
  Turning is tied to tile centres, with a small tolerance around the centre. A direction can be queued before the centre and a late press can still be accepted. Reversal does not need a turn point. The turn tolerance must account for distance travelled between updates so high frame rates or slow frames do not skip it.
- **Game Internals, “Understanding Pac-Man Ghost Behavior”**  
  https://gameinternals.com/post/2072558330  
  This is a useful secondary explanation of target tiles, no ordinary reversal, intersection-only decisions, distinct personalities, scatter targets, and the ghost-house release. It also describes why a deterministic, limited view of the player is more readable than an omniscient hunter.
- **Mike Stout, “Enemy Attacks and Telegraphing”**  
  https://www.gamedeveloper.com/design/enemy-attacks-and-telegraphing  
  A fair enemy communicates what it is about to do. For this game that means visible heading/eyes, a short intent trail, and a HUD phase label rather than silent target changes.

## Decisions applied in round 2

1. **Loops before long hallways.** Every playable floor cell has at least two exits and the floor graph has no bridge edges. The supplied `mazecheck.py` is the authority, including its horizontal wrap-around tunnels. Corridors are one tile wide, with no open 2x2 blocks and no more than eight degree-two tiles between choices.
2. **Frequent, meaningful decisions.** The layouts are rebuilt around loops and regularly spaced junctions, with wrap tunnels as additional escape routes. There are no open rooms or enemy swarm arenas.
3. **Forgiving grid movement.** The shared movement core uses fixed-size simulation steps, a latest-direction input buffer, immediate reversal, a centre turn window, and continuous movement. The player starts at 6.5 tiles/s and enemies start slower in every sector. Enemy corner and tunnel speeds are reduced.
4. **Readable hunter waves.** Hunters alternate hunt and wander-to-corner phases. Sector 1 has long wander windows; later sectors shorten them and increase speed/aggression gradually. Each hunter keeps its own target rule (direct, predictive, flanking, or roaming/keeping distance). Ordinary target-based movement choices happen only at junctions, not in the middle of a straight corridor; release gates use a deterministic inward heading. Phase changes are visibly signalled and may reverse.
5. **Telegraphing.** Directional eyes and a short trail/intent marker show where a hunter is going. The HUD names the current phase and each hunter's personality. Frightened hunters flee slowly, turn blue, and flash during the final warning interval.
6. **Fair contact and recovery.** Contact uses small circular hitboxes and fixed-step checks rather than sprite-sized overlap. There are three lives, score-threshold extra lives, a short death pause, and a reset of all hunters to their homes after a hit.
7. **Progression with an ending.** There are four sectors, with shorter power-ups and gradually less forgiving enemy phases. Clearing the final sector produces a victory ending; losing all lives produces a game-over ending and a retry path.
8. **Player-like testing.** A separate deterministic bot uses only nearest-dot seeking and escape from hunters within four tiles. It runs 12 headless simulations per maze with a 240-second limit. The first maze averages more than 60 seconds of survival and is cleared in the final matrix. The real page is also exercised in Chromium with keyboard and simulated standard-gamepad input, with screenshots inspected.

## Sources consulted for local implementation details

The sources above informed the design; no external code, images, fonts, or audio are loaded by the finished game. The original Lumen, Rho, Vega, Kite, and Wild characters, neon rendering, bundled Lato fonts, and procedural Web Audio sounds are retained.

## Round-2 validation record

- `python3 mazecheck.py mazes.json`: all four mazes report 0 dead ends, 0 trap cells, 0 open 2x2 blocks, and longest corridors of 8, 8, 7, and 8 tiles respectively.
- `node test-core.js`: `core assertions: OK`.
- `node bot.js --runs 12 --max-time 240 --output bot-results.json`: CIRCUIT averages 164.243 seconds and clears 12/12; the other sectors clear 12/12, with AFTERGLOW producing 12 victory endings.
- Chromium checks covered direct `file://` startup, local HTTP startup, keyboard and simulated standard-gamepad menus/movement/pause, screenshot inspection, missing-asset/error monitoring, and the keyboard/pointer audio-unlock fallback. The controller was simulated; a physical Ultimate 2 was not tested.
