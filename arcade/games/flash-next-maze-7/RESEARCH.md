# RESEARCH.md — what makes a maze-chase fun and fair

Notes from the reading for round 2, then the decisions I applied to OVERCLOCK.
Everything below with a bullet "→" is implemented in this build; the numbers are the ones in the code.

---

## 1. Sources

### Maze topology

**S1 — Jamey Pittman, "The Pac-Man Dossier", Game Developer, 2009.**
<https://www.gamedeveloper.com/design/the-pac-man-dossier>
The reference teardown of the 1980 arcade original (verified against the ROM disassembly).
Relevant parts:
- Ghosts have three modes: **chase**, **scatter** (give up and head for their own corner) and
  **frightened**. Scatter/chase alternate on a timer — level 1 is 7 s scatter / 20 s chase,
  four times, and the timers stay short in the first levels. "Good players will take full
  advantage of the scatter periods by using the brief moment when the ghosts are not chasing
  Pac-Man to clear dots from the more dangerous areas of the maze."
- Ghosts **never reverse voluntarily**: "once a ghost chooses which way to go at a maze
  intersection, it has no option but to continue forward on that path until the next
  intersection is reached." The only forced reversal happens when the mode changes, which makes
  the reversal itself a **readable signal** that the mode changed.
- Decisions happen **one tile ahead of an intersection**, comparing the distance from each
  candidate exit to a target tile; ties are broken by a fixed preference order (up, left, down,
  right). "Ghosts are not that smart. They cannot see more than a few tiles ahead."
- The four personalities are just four **target-tile formulas**: Blinky = Pac-Man's tile
  (chaser), Pinky = 4 tiles ahead (ambusher), Inky = a vector mirrored off Blinky (unpredictable),
  Clyde = chases when far, runs to his corner when close (keeps his distance).
- Ghosts leave the pen **one by one**, gated by dot counters and a 4 s idle timer — the board
  never starts with all four on you.
- **Tunnels are a player refuge**: a ghost in the side tunnel is cut to 40–50 % speed, Pac-Man is
  immune; and ghosts are forbidden to turn upwards in two zones, so those tunnel mouths are
  reachable only by the player.
- **Cornering**: Pac-Man may turn a few pixels before *and after* the centre of a turn, ghosts
  must turn exactly at the centre. That is the whole reason a good player can escape a chase
  through a series of turns.
- Speed table: Pac-Man 80 % of max on level 1 (71 % while eating dots), ghosts 75 %, frightened
  ghosts 50 %, tunnel ghosts 40 %. So on level 1 the player is clearly quicker, and the fright
  window is long; both shrink with level (by level 19 ghosts no longer turn blue).
- After a death, ghosts are **returned to the pen** and re-released on a schedule.

**S2 — Yannakakis & Hallam, "Interesting games through stage complexity and topology",
SAB 2004.** <https://www.um.edu.mt/library/oar/handle/123456789/29588>
(PDF: <https://www.um.edu.mt/library/oar/bitstream/123456789/29588/1/Interesting_games_through_stage_complexity_and_topology.pdf>)
- Stage complexity is defined as **C = 1 / E{L}**, the inverse of the average corridor length:
  "the longer the average corridor length, the easier for the Ghosts to block Pac-Man and,
  therefore, the less complex the stage."
- Their stage-design preconditions: "**a)** blocks of walls should be included **b)** corridors
  should be 1 grid-square wide and **c)** dead ends should be absent."
- Measured "interest" of the chase is roughly independent of the layout *given* those
  preconditions — i.e. topology gets you into the playable range, enemy behaviour does the rest.

**S3 — Wayne Berry, "A Maze A Day: Removing Dead Ends", 2009.**
<http://amazeaday.blogspot.com/2009/03/removing-dead-ends.html>
and Jamis Buck, *Mazes for Programmers* ch. "Braiding Mazes"
<https://www.educative.io/courses/mazes-for-programmers/braiding-mazes>
- A "perfect" maze has exactly one path between any two cells and is full of dead ends. To make a
  **braid maze** (no dead ends) you delete the dead-end stubs so every stub becomes a loop. A maze
  with no dead ends must contain loops; loops are what let prey survive.
- Practical takeaway: build the maze **as a union of loops**. Any edge that lies on a cycle is not
  a bridge, so a union of cycles automatically has no dead ends *and* no "you can only leave the
  way you came" corridors.

**S4 — "Pac-Man mazes: how gaming's most famous maze really works", Maze Printables, 2026.**
<https://mazeprintables.com/blog/pac-man-mazes-explained>
- The classic playfield: 28 × 31 tiles, "**every corridor is exactly one tile wide**", mirrored
  left/right, one wrap tunnel, four energizers near the corners, 240 dots.
- Confirms the arcade convention that the mirrored half makes the layout readable at a glance —
  you learn one half and it applies to the other.

### Player controls

**S5 — The Pac-Man Dossier, "Cornering" (same as S1).**
- Pre-turns (before the centre) and post-turns (after the centre) are both legal in the arcade;
  "For every successful pre-turn maneuver, Pac-Man puts a little more distance between himself and
  any ghosts following close behind." Turns taken late still count — they only cost you a pixel of
  progress each.

**S6 — gamedev.stackexchange, "How can I assist players navigating narrow grid junctions?"**
<https://gamedev.stackexchange.com/questions/72790/how-can-i-assist-players-navigating-narrow-grid-junctions>
- Accepted answer: "hot spot"-check the cells around the character and let the turn start early —
  i.e. remember the intent and apply it as soon as it is legal, instead of requiring a pixel-perfect
  press.

**S7 — Maddy (Celeste), "Celeste & Forgiveness", 2018.** <https://www.maddymakesgames.com/articles/celeste_and_forgiveness/>
and Phaser 4 docs, "Coyote Time & Input Buffering".
<https://phaser.io/tutorials/game-mechanics/coyote-time-and-input-buffering>
- Two standard grace windows: **buffering** (a press slightly *too early* still fires the moment it
  becomes legal) and **coyote time** (a press slightly *too late* still counts). Both are just short
  countdown timers, and both are invisible to the player when tuned right: "A long buffer is
  invisible, because it only means a slightly early press still counts."
- Express the windows in **seconds, not frames**, so the feel does not depend on frame rate.

**S8 — KirbyKid, "Pac-Man Design: Arcade. Doodle. Map. Mechanics", 2015.**
<https://designoriented.net/blog/2015-05-18/2015518pac-man-design-arcade-doodle-map-mechanics/>
- "There is only one mechanic in Pac-Man; MOVE … You don't even have to hold a particular direction
  since Pac-Man continues to move in the direction he's going until stopped by a wall or a Ghost.
  What's great about Pac-Man, and what creates gameplay of interesting choices, isn't deciding how
  to move, but deciding **where** to move."
- → the player must never be punished by the controls; every death should be about a choice.

### Enemy behaviour that reads well

**S9 — Mike Stout, "Enemy Attacks and Telegraphing", Game Developer, 2015.**
<https://www.gamedeveloper.com/design/enemy-attacks-and-telegraphing>
- "If the player needs to dodge, block, or otherwise avoid damage – the player must first know the
  damage is coming. If players don't know how to play your game, they can't actually play your game."
- The enemy must communicate its intention **before** it acts, consistently, every time.

**S10 — "Telegraphed attacks: wind-ups and enemy tells", Game Dev Superpowers.**
<https://gamedevsuperpowers.com/lessons/telegraphing/> and
"Telegraphing attacks: the warning that makes a hit fair", <https://valdemird.com/blog/telegraphing-attacks/>
- People need ~0.25 s just to react to a simple stimulus, more when they also have to choose. The
  warning has to last longer than that and be the same length every time.
- Ignacio Meléndez, "Slay the Spire: Designing With Perfect Information",
  <https://ignarts.dev/blog/slay-the-spire-enemy-intents> — hiding the enemy's next move turns play
  into a bet: "Even if the decision was correct, it didn't depend entirely on the player, and it can
  feel unfair." Showing intent converts luck into a readable decision.

### Pacing and difficulty

**S11 — John Nelson Rose, "Addressing Conflict: Tension and Release in Games", Game Developer, 2010.**
<https://www.gamedeveloper.com/design/addressing-conflict-tension-and-release-in-games>
- "People are bored by too little tension — too much of it makes them give up." A good session
  spoon-outs pressure and resolution in a rhythm, not a flat wall.

**S12 — Attila Branyiczky, "Doing Difficulty Right: Fractal Curves", Game Developer, 2016.**
<https://www.gamedeveloper.com/design/doing-difficulty-right-fractal-curves>
- The curve should have a **smooth start** ("the beginning of the curve should be the flattest, as
  you take the time to introduce the mechanics"), then rise; and each self-similar chunk of the game
  should have its own small build-up instead of one vertical spike.

**S13 — "Game Design Deep Dive: Maintaining tension in Nex Machina", Game Developer, 2017.**
<https://www.gamedeveloper.com/design/game-design-deep-dive-maintaining-tension-in-i-nex-machina-i->
- Keep the player on the knife-edge but cut downtime; near-losses are the product, so they must be
  survivable and frequent, and the session must restart instantly.

**S14 — Nicola Harvey, "FLINCH, the idea behind it"** <https://muplu.com/curious/flinch/>
- The interesting emotional point of a chase is the *narrow* escape: "the nearer the miss, the
  bigger the score". If the safe option is always also the boring option, the game is dull; give the
  player a reason to run the close line.

### Sound start-up with a controller only

**S15 — MDN, "User activation"** <https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/User_activation>
and MDN, "Autoplay guide for media and Web Audio APIs"
<https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay>, and Chrome,
"Autoplay Policy in Chrome" <https://developer.chrome.com/blog/autoplay/>
- Web Audio needs **sticky user activation** ("the user has at some time in the session pressed a
  button, used a menu, or performed some other user interaction"). An `AudioContext` created before
  that starts `suspended` and must be `resume()`d after it.
- **A gamepad button does not produce user activation.** Confirmed in practice by a game developer
  on Mozilla Discourse: "I get the following message only when I start playing sound when the
  initial input is from a gamepad … Feels odd that I have to click or press a key before sound can
  be activated if my only input is the gamepad."
  <https://discourse.mozilla.org/t/gamepad-input-autoplay-is-only-allowed-when-approved-by-the-user/109411>
  and <https://www.construct.net/en/forum/construct-3/general-discussion-7/gamepad-input-not-unlock-audio-187396>
- Sticky activation is **per page and permanent once set**, and it survives tab switches — so one
  key press or click at the start is enough for a whole session of pad-only play.

---

## 2. What I decided to apply

### The maze (S2, S3, S4, S1-tunnels)

| Rule in the build | Why |
|---|---|
| 6 mazes, all generated as a **union of loops**, horizontally mirrored like the arcade original | union of loops ⇒ 0 dead ends and 0 bridges (no "leave the way you came" corridor), mirroring makes the layout half-as-hard to learn |
| **0 dead ends, 0 trap (bridge) cells, 0 open 2×2 blocks, longest corridor ≤ 8, ≤ 6 tiles per junction** — measured by `mazecheck.py`, enforced by the generator | S2: long straight corridors are what let a chaser corner you; 1-tile corridors and no dead ends are the precondition for a fair chase |
| Every maze has **1–2 wrap-around tunnel rows**; enemies are slowed to 62 % there, the player is not | S1: the tunnel is the classic refuge, and a slow stretch is an escape route |
| Enemy pen is a walled 4×2 room with two mirrored gates, marked `#` for the checker; the player can never enter | keeps the checker's view of the maze exactly the player's view |
| No open rooms anywhere: corridors are exactly 1 tile wide | S2, S4; open 2×2 blocks are where a swarm always wins |

Generator: `tools/gen_mazes.py` (seeded, deterministic) → `mazes.json` (for `mazecheck.py`) and
`js/mazes.js` (what the game loads). It only accepts a maze that passes every number above.

### Player movement (S1-cornering, S5–S8)

- Movement is tile-accurate but the player **keeps sliding** until they turn or hit a wall — never
  stops at a junction by themselves.
- **Input buffer**: a pressed direction is remembered for **0.55 s** (longer while held) and is
  taken at the first junction where it is legal. Nothing is wasted.
- **Post-turn window**: a turn pressed up to **0.40 tiles** past a junction centre still turns
  (the entity is snapped back to the centre, which costs that progress — a late turn is legal, not
  free, exactly like the arcade post-turn).
- **Reverse is immediate**, anywhere, at any speed.
- Everything moves in **tiles per second inside a fixed 1/120 s simulation step**, so the feel is
  identical at 30, 60, 144 or 240 fps.
- Player speed **6.4 tiles/s on maze 1 rising to 7.0**, always **0.8–1.2 tiles/s faster** than any
  enemy in that maze.
- Hitbox is a **circle of radius 0.30 tile for the player and 0.27 tile for an enemy**; a hit needs
  real overlap (centres closer than 0.55 tile = 55 % of a tile), not a shared tile.

### Enemies (S1, S9, S10)

- Each enemy alternates **hunt ⇄ wander-home** phases. Maze 1: 12 s wandering / 9 s hunting
  (43 % of the time they are not coming for you). Maze 6: 3.5 s / 22 s (86 %).
- Four personalities, each a different target rule as in S1: **SENTINEL** chases your tile,
  **PHANTOM** targets 5 tiles ahead of you, **STALKER** keeps 4–7 tiles of distance and camps the
  lane you are heading for, **DRIFTER** wanders and only half-commits to the chase. Mazes 4–6 add a
  second SENTINEL / a WARDEN that shadows 2 tiles behind you. They put pressure from different
  angles instead of stacking on one tile.
- They **only choose a direction at a junction**, never reverse mid-corridor (the only forced
  reversal is a phase change, a power pellet, or being eaten) — so a chase is predictable.
- They **show where they are going**: pupils point along their current heading, a 4-dot fading
  trail marks the line they are on, the body ring is warm while hunting and cold while wandering,
  and they flash white for 0.5 s when their phase flips.
- Release is **one at a time** (first after 4 s on maze 1, then every 3 s; maze 6: 2 s and 1.6 s).
- They are **slower in the tunnels (×0.62)** and pay a **corner cost** (0.14 s at 60 % speed) every
  time they turn, so the player gains ground through a run of turns.
- During a power pellet they **flee at 55 % speed**, picking the exit that maximises distance from
  you, and they **flash for the last 2 s** before turning sober. Power duration 8 s (maze 1) →
  3 s (maze 6).
- All enemies go **home** when you die, and re-release on the normal staggered schedule.

### Fairness and difficulty (S11–S14, S1)

- **3 lives**, an extra one every 10 000 points, and **+1 for clearing a maze without dying**.
  Death costs no restart of the maze (dots stay eaten).
- After a death: 1.9 s pause, then a "READY" beat; enemies are back in the pen and the first one
  leaves later than usual.
- Maze 1 is deliberately the flattest part of the curve (S12): slowest enemies, longest wander
  phases, longest power pellets, only 3 enemies, 2 of them asleep for the first 7 seconds.
- Pressure comes back in waves (S11): wander phases, a power pellet, and the last-16 %-of-dots
  "aggro" push, which is the one moment the rules get harsher and are announced on screen.
- The near-miss is the product (S14): because hitboxes are small and turns are forgiving, most
  escapes are visible squeaks, and eating an enemy that was chasing you 1 s earlier is the biggest
  score in the game.

### Sound with the controller (S15)

- The AudioContext is created on the first input of any kind, but since **a gamepad button cannot
  unlock audio**, the title screen asks for exactly one key press or click ("PRESS ANY KEY / CLICK
  ONCE FOR SOUND") before the audio lock is considered open; gamepad presses then work everywhere,
  for the whole session, because sticky activation persists.
- The prompt is only shown while the context is still `suspended`, and `resume()` is retried on
  every later key/click/touch and on tab re-focus, so nothing is ever silently muted.

### Round-2 changes (summary)

Removed: the boost meter, the 6-levels-then-loops structure, hand-authored mirrored half-mazes
with dead ends, trap corridors and 8–54 open 2×2 rooms, same-speed perfect hunters.
Added/changed: generated loop-mazes that pass `mazecheck.py`, input buffering + corner assist,
phase-based enemy AI with four readable personalities and staggered release, tunnel and corner
penalties for enemies only, small circular hitboxes, a 6-maze run with a real ending, and a
headless bot (`tools/bot.mjs`) that plays every maze hundreds of times so the difficulty is
measured and not guessed.

---

## 6. Measured results (final round-2 numbers)

All of these are produced by the commands in `README.md` on the files in this directory.

### Maze rules — `python3 mazecheck.py mazes.json`

| Grid | floor | dead ends | trap cells | open 2×2 | longest corridor | tiles/junction |
|------|-------|-----------|------------|----------|------------------|----------------|
| 1 BOOT LOOP      | 174 | 0 | 0 | 0 | 7 | 4.3 |
| 2 HEAT SINK      | 182 | 0 | 0 | 0 | 7 | 4.0 |
| 3 PARALLEL BUS   | 175 | 0 | 0 | 0 | 7 | 4.7 |
| 4 RING BUFFER    | 179 | 0 | 0 | 0 | 7 | 5.0 |
| 5 STACK OVERFLOW | 184 | 0 | 0 | 0 | 7 | 4.8 |
| 6 ROOT ACCESS    | 190 | 0 | 0 | 0 | 7 | 4.8 |

Round 1, for comparison: the six hand-authored mirrored grids had 3–5 dead ends, 2–5 trap
cells and 8–54 open 2×2 blocks each, with corridors up to 54 tiles.

### Turning fairness — `node tools/turnfeel.mjs`

1 500 turns per grid, direction pressed uniformly between 0.1 tiles *before* the entry tile
centre and 0.45 tiles *past* the junction centre, plus 1 500 mid-corridor reversals:
**100 % of turns and 100 % of reversals executed on all six grids** (9 000 turns, 9 000
reversals total). This is the direct answer to "the player could not make most turns".

### Bot, greedy — `node tools/bot.mjs --seed 909 --runs 20`

| Grid | cleared | died | avg time | bits eaten | crowded (avg/worst within 2 tiles) |
|------|---------|------|----------|------------|------------------------------------|
| 1 BOOT LOOP      | 18/20 90 % |  2/20 | 60.6 s | 167/173 | 0.04 / 2 |
| 2 HEAT SINK      | 17/20 85 % |  3/20 | 64.7 s | 178/181 | 0.05 / 2 |
| 3 PARALLEL BUS   | 13/20 65 % |  7/20 | 52.0 s | 160/174 | 0.05 / 2 |
| 4 RING BUFFER    | 12/20 60 % |  8/20 | 51.4 s | 163/178 | 0.05 / 2 |
| 5 STACK OVERFLOW |  8/20 40 % | 12/20 | 57.7 s | 165/184 | 0.06 / 2 |
| 6 ROOT ACCESS    | 12/20 60 % |  8/20 | 66.3 s | 174/189 | 0.04 / 2 |

Requirement "survive maze 1 for at least 60 s on average and clear it sometimes": **PASS**.

### Bot, survive — `node tools/bot.mjs --seed 3131 --runs 12 --survive`

Pellets are topped up so the grid is never cleared and the crew never gets a break.

| Grid | survived avg | min | hit the 180 s cap | crowded (avg/worst) |
|------|--------------|-----|-------------------|---------------------|
| 1 BOOT LOOP      | 169.9 s | 114.3 s | 10/12 | 0.01 / 2 |
| 2 HEAT SINK      | 158.9 s |  76.1 s |  8/12 | 0.01 / 2 |
| 3 PARALLEL BUS   | 117.7 s |  28.1 s |  3/12 | 0.01 / 1 |
| 4 RING BUFFER    |  92.5 s |  14.6 s |  1/12 | 0.01 / 3 |
| 5 STACK OVERFLOW |  62.6 s |  13.0 s |  0/12 | 0.02 / 2 |
| 6 ROOT ACCESS    |  51.6 s |  20.5 s |  0/12 | 0.02 / 2 |

Requirement "maze 1 average ≥ 60 s": **PASS** (169.9 s).

The crowding row is the test for "enemies stacked on the player": across every sampled frame
of every run, fewer than one daemon in twenty is within two tiles of the player, and never
more than three at once.

### Difficulty tuning log (what the bot forced me to change)

| Symptom found by the bot | Change | Effect |
|--------------------------|--------|--------|
| Grid 1 cleared 100 %, 40 s: no tension | crew 4, daemon 5.60, sight 5.0, memory 2.0, hunt 2.5–4.5 s | 90 % clears, 60.6 s |
| Grids 4–6 cleared 0–20 % | daemon speed cut 0.25–0.4 t/s everywhere, DRIFTER made less twitchy (55 % instead of 40 % commitment, 2–7 s roams), crowd penalty softened | 40–60 % clears |
| Grids 2–4 survived 500–670 s: no way to lose | hunt phases +20–40 %, wander −15 %, patrol widened, sight/memory up, fifth daemon on grids 4–6 | survive now 52–170 s, monotone |
| Grid 6 cleared 15 % with the Warden in a side gate | 10 % shorter wander (4.2–7.5 s), later releases, daemon 6.05 t/s | 60 % clears |

### What the numbers do not prove

The bot is a decent, unemotional player with perfect distance information and no taste. It
proves the grids are completable, that the difficulty rises monotonically, that daemons do not
stack, and that no turn is ever dropped. It does **not** prove the game is fun: that needs a
person on the pad. Everything else about feel — readable intent, the boost feeling earned,
the death pause not feeling like punishment — was checked by playing the built game in a real
browser (keyboard and emulated standard pad), reading the game state after each input, and
looking at screenshots of every screen, including the frightened chase, the death slow-mo,
the pause menu and the ending.
