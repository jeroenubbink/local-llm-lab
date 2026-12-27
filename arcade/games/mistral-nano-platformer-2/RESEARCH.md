# Moonward round 2 research

Research was gathered from public design articles, GDC talks/case studies, and player-experience research before implementation. The goal is not to copy another game's difficulty; it is to keep Moonward's story, four realms, water physics, and vertical climb while removing accidental friction and making every action readable and audible.

## Game feel: jumping, running, landing

**Techniques found**

- Use short acceleration/braking times and strong air control so direction changes respond immediately; keep any deliberate momentum instead of letting it make the controller feel vague.
- Add a short **coyote time** after leaving a ledge and a short **jump buffer** before landing. These accept reasonable inputs instead of requiring frame-perfect timing.
- Let jump height depend on how long jump is held, use somewhat stronger gravity while falling, and avoid long landing animations that delay the next input.
- Acknowledge actions immediately with animation, particles, and sound; landing and running should have feedback without slowing play.

**Why players like them**

The sources describe responsiveness as the controller respecting the player's intention rather than punishing one-frame timing errors. Quick acceleration and visible/audible acknowledgment make actions feel connected to input. Variable height gives players fine control for small hops and full control for traversal.

**Sources**

- [Platformer Game Design — responsiveness, acceleration, coyote time, and buffering](https://gamedesignskills.com/game-design/platformer/)
- [Phaser coyote-time and jump-buffer example](https://phaser.io/oss/examples/v4.3.0/physics/arcade/view/coyote-time-and-jump-buffer)

**Decision for Moonward**

Keep the existing coyote/buffer idea but verify and tune it in the real loop: the implemented values are **120 ms coyote time** and **140 ms jump buffer**. Use fast acceleration, full air steering, a higher fall-gravity multiplier, and jump-release gravity. Add landing squash/dust and distinct jump/land sounds. Keep swimming buoyant but make held-jump steering and ascent predictable.

## Fairness: hitboxes, hazards, enemies, and death

**Techniques found**

- Use dependable, visually matched collision shapes; do not make a hitbox secretly larger than the thing the player sees.
- Use deterministic patterns and readable telegraphs. Give hazards a clear idle/warning/active cycle and enough reaction time.
- Teach a safe encounter before combining it with another danger. Make deaths attributable to a visible mistake rather than an off-screen event or random timing.
- Use a small player collision box inside the visible character, brief spawn protection, and forgiving enemy stomps.

**Why players like them**

Players can learn predictable patterns and improve at them. Telegraphs support reaction rather than guessing, and consistent collision feedback makes a loss feel caused by the player's action. Spawn protection prevents an immediate second loss after a retry.

**Sources**

- [Game Design Stack Exchange: making a one-hit-death platformer fair](https://gamedev.stackexchange.com/questions/167673/how-to-make-a-one-hit-and-dead-platformer-feel-fair) — deterministic patterns, readable telegraphs, short retries, and no random punishment.
- [“I’ll Be Back”: A Taxonomy of Death and Rebirth in Platformer Video Games](https://dl.acm.org/doi/fullHtml/10.1145/3334480.3382863) — death conditions, progress loss, and respawn location all affect player experience.

**Decision for Moonward**

Keep three hearts as a forgiving buffer, but make each hit a quick, automatic return to the last lantern with a short invulnerability window instead of a long knockback that can cause another hit. Replace the game-over full-chapter reset with **retry from checkpoint**. Shrink enemy/hazard hurt shapes slightly, keep spikes visually aligned, and slow or space enemies so they can be read. Steam gets a clear warning glow and hiss before eruption. Add a manual **Retry from checkpoint** option in pause and after defeat; collected lights and activated checkpoints remain earned progress.

## Checkpoints, respawn, and difficulty

**Techniques found**

- Automatic checkpoints divide a level into manageable challenges and preserve progress.
- Respawn close to the current challenge, never directly inside a hazard, with a short delay and protection.
- Retry should be fast and have few or no additional penalties; difficulty should come from learnable execution, not lost inventory or a long replay.

**Why players like them**

The CHI taxonomy notes that checkpoints were common in its platformer sample and segmented difficulty. Keeping the retry near the failed room preserves flow and lets the player focus on learning rather than repeating solved platforming.

**Sources**

- [“I’ll Be Back”: A Taxonomy of Death and Rebirth in Platformer Video Games](https://dl.acm.org/doi/fullHtml/10.1145/3334480.3382863)
- [Die-r Consequences: Player Experience and the Design of Failure through Respawning Mechanics](https://doi.org/10.1109/COG52621.2021.9618894)

**Decision for Moonward**

Place lanterns before substantial challenges, including on vertical level ledges. Activate them by touch with a strong visual and musical confirmation. Respawn at a safe point above the lantern; restore hearts; do not reset collected lights. After all hearts are lost, offer an immediate checkpoint retry rather than sending the player to the chapter start. Keep chapter select for unlocked chapters. Check every lantern against the full patrol envelope of nearby enemies and all hazard rectangles, not just their starting positions.

## Camera

**Techniques found**

- Use a focus/dead zone instead of following every small movement.
- Bias the view in the direction of travel, with enough look-ahead to see upcoming obstacles.
- Do not scroll vertically on every jump. Use a taller focus zone and a faster catch-up only when the player approaches an edge or needs to see a drop.
- Smooth movement and avoid unnecessary camera bumps, especially in vertical levels.

**Why players like them**

A stable view is easier to read and less tiring. Lookahead gives more time to react; restrained vertical motion keeps jumps from making the whole world move.

**Sources**

- [Camera Logic in a 2D Platformer](https://www.gamedeveloper.com/design/camera-logic-in-a-2d-platformer)
- [Scroll Back: The Theory and Practice of Cameras in Side-Scrollers](https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers)

**Decision for Moonward**

Replace the always-centered camera with horizontal and vertical focus zones. Add velocity-based horizontal look-ahead with hysteresis so turning does not swing the camera. Keep vertical tracking steady while grounded, allow faster catch-up near the top/bottom, and snap only on respawn/chapter start. On the lighthouse, retain enough view above the keeper to read the next platforms without following every bounce.

## Level design: routes, secrets, loops, and safe teaching

**Techniques found**

- Introduce a mechanic in a simple, safe context, then test it in combination with previously learned skills.
- Use branching routes: a readable safer route and an optional harder route with a reward.
- Use deliberate visual language for secrets and alternate exits; avoid ambiguous dead ends and unexplained one-way traps.
- Keep rooms compact and routing clear so players do not have to memorize one long corridor.

**Why players like them**

Safe teaching separates learning from execution. Branching creates agency and replay value without forcing every player through the hardest route. Clear visual routing reduces confusion and backtracking.

**Sources**

- [Rational Design: The Core of Rayman Origins](https://www.gamedeveloper.com/design/rational-design-the-core-of-i-rayman-origins-i-) — orderly mechanic introduction and macro flow.
- [Level Design Workshop: Designing Celeste (GDC)](https://www.gdcvault.com/play/1024307/Level-Design-Workshop-Designing-Celeste)
- [Specter of Torment Level Design Deep Dive, part 5](https://www.yachtclubgames.com/blog/specter-of-torment-level-design-deep-dive-5-of-5/) — clear routing and intentional secret-route language.

**Decision for Moonward**

Retain all four realms and their signature mechanics, but rework layouts into short teaching rooms followed by combined challenges. Add upper/lower route choices and optional light alcoves with safe re-entry loops. Make every required light reachable on the main route; optional routes provide shortcuts or cosmetic bonus lights rather than mandatory precision. Teach moving platforms, steam, currents, wind, and crumbling stone separately before combining them. Add in-world signposts and a level-intro mechanic tip.

## Sound and music

**Techniques found**

- Sound effects provide immediate confirmation and make movement, impacts, pickups, and UI actions legible even before their visual result is noticed.
- Distinct ambience supports each location; underwater filtering and pitch/space changes can communicate a new physical space.
- Adaptive music can add rhythmic or atmospheric layers as danger increases. Smooth layer changes avoid jarring transitions.
- Suspense works through atmosphere and controlled cues, not constant loud noise. User volume/mute controls are important so sound never becomes obtrusive.

**Why players like them**

Players report clearer feedback and stronger immersion when audio confirms actions and environmental changes. Reacting music can communicate danger and progress; a composed score gives each realm identity. Separate music/effects volume lets players choose a comfortable mix.

**Sources**

- [Interactivity in Game Audio: when listening improves gameplay](https://hdl.handle.net/11299/194540)
- [Winifred Phillips: Composing video game music to build suspense, part 2](https://www.gamedeveloper.com/audio/composing-video-game-music-to-build-suspense-part-2-jarring-jolts)
- [MDN: Web Audio API best practices — autoplay and user control](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)

**Decision for Moonward**

Build an original procedural Web Audio score with no external files. Create title, four realm, and ending scores, with filtered/sparser pause and defeat arrangements and a completion cue. Use realm-specific instrumentation: woodland plucks, foundry percussion, low-pass underwater pads and bubbles, and a lighthouse score whose layers build with climb height. Add danger and goal-proximity layers that fade rather than abruptly restarting. Cover jump, land, pickup, checkpoint, splash/swim, stomp, enemy warning, steam warning/eruption, wind, crumble, hurt, death/respawn, beacon, menu navigation/confirm/back, and volume changes. Add separate music and effects sliders plus mute, persisted locally. Unlock audio only from keyboard/mouse/touch gestures; a clear title prompt will make controller-only players press a key or click once before continuing. Keep music quiet and duck it under important effects.
