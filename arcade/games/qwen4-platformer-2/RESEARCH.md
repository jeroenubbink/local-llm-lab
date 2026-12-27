# Research — what makes a modern platformer feel good

Round 2 research for *Ember & the Clockwork King*. For each topic: the techniques players
respond to, why they like them, the sources, and what I decided to apply to this game.
Round-1 playtest findings that drive priorities:

- **Clipped through a floor quickly.** Reproduced: the landing code snaps the player to the
  tile row their feet *ended* in after moving, so a fast fall (or a slow frame) can put the
  feet inside/below a thick floor, or skip a 1-tile platform entirely.
- **Walked off-screen, never died.** Reproduced: `tileAt()` returns solid outside the map,
  so falling into a pit lands you on an *invisible floor below the level*; you stand there
  out of sight, stuck, and the fall-death check can never fire. The camera clamp hides it.
- **Could not finish any level.** The first 1-tile step silently blocks walking (must jump,
  never taught), enemies sit next to the spawn and chip 3 hearts away, knockback throws you
  into whatever is next, and pits are unmarked traps. Punishing + unpredictable = quitting.

---

## 1. Game feel — responsive and forgiving hands

**Techniques**

- *Coyote time*: you can still jump for ~0.1 s after running off a ledge. Players like it
  because late jumps "just work" instead of feeling like the game betrayed them.
- *Jump buffering*: pressing jump a few frames before landing still jumps on the landing
  frame. Removes the "I pressed it, why nothing" frustration on stair/plank sequences.
- *Variable jump height*: tapping hops, holding jumps high; often with a velocity cut on
  release. Gives players control over precision without extra buttons.
- *Gravity shaping*: stronger gravity on the way down, reduced ("halved") gravity near the
  jump peak while jump is held. Cuts floatiness without lowering the peak; makes landings
  decisive and gives a moment to aim.
- *Corner correction*: when you head-bonk or side-clip a corner by a few pixels, the game
  wiggles you around it instead of stopping you dead.
- *Squash & stretch, dust, particles, hit-stop* ("juice"): tiny freeze frames and scale
  pulses on stomps/hits make impacts land in the hands and body.
- *Frame-rate-independent physics*: fixed-timestep substeps so behaviour never changes with
  frame rate — and no tunnelling through thin geometry.

**Why players like it:** every trick widens a timing/positioning window a little in the
player's favour, so the character does what the hands asked. Maddy Thorson's summary of
Celeste: the game "wants you to succeed" even when it is hard.

**Sources**

- https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html (Celeste & Forgiveness — 10 fudge tricks)
- https://playgamedesign.com/lessons/the-jump/ (coyote, buffer, variable height, fall gravity, gravity-from-height-and-time)
- https://gmtk.itch.io/platformer-toolkit/devlog/395523/behind-the-code (buffering/coyote implementation)
- https://www.gamemakerkitchen.com/tutorials/jordan-guillou/10-levels-of-platformer-jumps/
- https://nomicon.app/gameplay/running-and-jumping/ (deriving jump physics from height + time-to-peak)
- https://blog.ssokolow.com/archives/2020/11/27/platformer-design-trends-then-and-now/ (why 80s platforms feel stiff next to modern ones)

**Applied to this game**

- Keep coyote (0.12 s) and buffer (0.15 s); keep variable jump with a release cut.
- New gravity shaping: rise 1800, fall 2500, apex-hang 900 while jump held near peak.
  Jump tuned from height/time: ~4-tile hold jump, ~6-tile horizontal reach at run speed.
- Fixed-timestep substeps (1/120 s) for all player physics + swept row-scan landing so
  floors can never be clipped or tunnelled, at any frame rate.
- Head-corner correction: a few-pixel bonk on a corner nudges you around it.
- Juice already present (squash/stretch, particles, shake) gets hit-stop freezes on
  stomps/boss hits, landing dust, and run dust.
- Snappier run: higher accel/friction, top speed 280 px/s.

## 2. Fairness — hitboxes, telegraphs, deaths that feel like your fault

**Techniques**

- *Forgiving hitboxes*: hazard colliders smaller than the sprite; spikes hurt a smaller box
  than they draw; near-misses count as misses. Players like grazing past danger.
- *Telegraphs*: a fixed-length warning (pose, marker, sound) before an attack lands, so the
  hit is readable and answerable — "the player blames themselves, not the level".
- *Mercy i-frames*: invulnerability window after a hit, with knockback that does not chain
  into the next hazard.
- *Consistent, learnable enemy behaviour*: patterns repeat; enemies don't ambush off-screen.
- *Downside of one-hit death* is mitigated by checkpoints/respawn placement (see §3).

**Why players like it:** death feels authored by their own mistakes, which is exactly what
makes hard games "fair fun" instead of random punishment.

**Sources**

- https://platformeratlas.dev/mechanics/forgiving-hitboxes
- https://platformeratlas.dev/mechanics/attack-telegraph
- https://valdemird.com/blog/telegraphing-attacks.md (fixed-length warnings, e.g. 0.55 s charge tell)
- https://bullethero.space/docs/editor/craft/readability-and-fairness ("does the player blame themselves?")
- https://gamedev.stackexchange.com/questions/167673/how-to-make-a-one-hit-and-dead-platformer-feel-fair

**Applied to this game**

- Player hurtbox inset (~5 px) for enemy/hazard contact; enemy hitboxes inset 3 px; spike
  hurtbox = bottom ~60% of the spike tile; stomp check made generous.
- Bats now pose + chirp 0.35 s before diving; drones show a growing ground marker 0.5 s
  before dropping a bomb; the boss shows a floor marker for slam targets and gear drops.
- I-frames raised to 1.6 s; knockback is away from the hazard's centre and modest
  (vy −300, vx ±180) so it can't fling you into the next pit.
- No enemy spawns in the first screens of a level; enemies only act when near the player
  (bats already dive on proximity; drones only bomb when the player is under them).
- Pits are now honest: fall = lose one heart + respawn at the last checkpoint (visible
  fall, quick fade), never a silent trap.

## 3. Checkpoints, respawn and difficulty — keeping players playing

**Techniques**

- *Frequent, well-placed checkpoints*: at rest points and before the hard part; respawn
  should be near the mistake, not a full level rewind. Research on respawn locations shows
  poor placement (too far / straight into action) directly harms player experience.
- *Fast, low-friction retry*: instant respawn keeps momentum; retry friction is the enemy
  of flow.
- *Difficulty curve*: teach in safety, test with mild consequence, then combine; escalate
  one mechanic at a time (the Super Mario Bros. 1-1 pattern).
- *Assist/forgiveness levers*: refills at checkpoints, extra lives/pickups, optional
  easier modes — progress without compromising skill growth.

**Why players like it:** they keep attempting after mistakes; deaths stay cheap enough that
tension never tips into exhaustion.

**Sources**

- https://dl.acm.org/doi/fullHtml/10.1145/3334480.3382863 ("I'll Be Back": taxonomy of death & rebirth in platformers)
- https://dl.acm.org/doi/pdf/10.1145/3611033 (checkpoints + breaks help players progress)
- https://hayao.dev/docs/codex/genre-precision-platformer (instant respawn at room mouth; deaths never rewind more than the current room)
- https://pixelpoppers.com/2018/08/punishment-learning-and-tension/ (tension curve; too much punishment is exhausting)
- https://web.archive.org/web/20170314102722/http:/www.1up.com/features/learning-level-design-mario (SMB teaching by repetition/escalation)
- https://www.gamedeveloper.com/design/super-mario-bros-3-level-design-lessons-part-1 (safe traversal teaching, reward for misses)

**Applied to this game**

- 2–3 checkpoints per level at natural rests, each refilling hearts (already) and snapping
  the camera + a short fade on respawn.
- Level 1 rebuilt as a teaching curve: step-up → stomp on flat safe ground → spike hop →
  shallow dip → first real pit (checkpoint right before) → combine. Level 4 checkpoint in
  the arena; game-over "Try Again" restarts the level with full hearts.
- Heart pickups (secret alcoves + occasional enemy drops) give a comeback lever.
- Boss telegraphs lengthen as the King loses HP? No — opposite: his tells stay fixed length
  (fair), his *recovery* windows shrink slightly (pressure without unfairness).

## 4. Camera — seeing what is coming

**Techniques**

- *Look-ahead*: bias the camera toward where you're going so the front half of the screen
  shows upcoming terrain; old Sonic/SMB cameras that centre the player make you run into
  hazards you couldn't see.
- *Dead zone / platform snapping*: the camera shouldn't chase every hop or jump; keep a
  vertical window around the grounded position so jumps don't scroll the level.
- *Smooth, frame-rate-independent easing*, with clamps to the map and a snap on respawn.
- *Never lose the player*: clamp so the player is always on screen; if geometry would put
  them off-screen, the geometry (or the level) is wrong.

**Why players like it:** planning jumps becomes possible; the view feels calm instead of
jittery; you never die to something you couldn't see.

**Sources**

- https://gmtk.substack.com/p/how-to-make-a-good-2d-camera (Mark Brown — look-ahead rationale)
- https://valdemird.com/blog/platformer-camera/ (look-ahead ~110 px, vertical window 170/50, smoothing)
- https://www.gamedeveloper.com/design/camera-logic-in-a-2d-platformer (borders/focus area, max speed, smoothing)
- https://spicyyoghurt.com/tutorials/html5-javascript-game-development/2d-game-camera (dead zones, easing)
- https://rozgames.com/article/camera-framing-2d-platformers-dead-zones-lookaheads

**Applied to this game**

- Horizontal look-ahead scaled by run speed (60→130 px) with exponential smoothing.
- Vertical dead-zone band (~150 px around the player's grounded height) so hopping on
  ground doesn't scroll; follows real climbs/drops smoothly; clamped to the map; narrow
  maps (arena) centred; camera snaps on respawn and level load.
- The round-1 "off-screen" bug is fixed at the source (kill plane + honest pits), and the
  camera clamps can no longer strand the player.

## 5. Level design — beyond one long corridor

**Techniques**

- *Teach → test → twist*: introduce a mechanic in safety, test it with mild stakes, then
  combine or subvert it (SMB 1-1's jump blocks, pipes, then gaps+enemies together).
- *Branching routes*: a safe-but-longer path and a fast-but-riskier path; both reward
  differently (secrets/sparks vs speed).
- *Secrets & loops*: alcoves and optional climbs with pickups; loops that let you return
  to checkpoints or shortcut back.
- *Ratchet-free exploration*: backtracking should be possible and rewarded, not punished
  by one-way scroll.
- *Landmarks & readability*: hazards visible before they matter; danger stands out from
  decoration.

**Why players like it:** choice and mastery expression; the level feels authored for both
novice and expert players; misses get a consolation reward instead of a dead end.

**Sources**

- https://game-wisdom.com/critical/examining-elements-of-level-design (basic path for novices, shortcuts/secrets for experts)
- https://web.archive.org/web/20170314102722/http:/www.1up.com/features/learning-level-design-mario
- https://www.gamedeveloper.com/design/super-mario-bros-3-level-design-lessons-part-1
- https://www.quaddicted.com/files/webarchive/www.anatomyofgames.com_20170315/index.html%3Fp=8477.html
- https://www.youtube.com/watch?v=e0c5Le1vGp4 (Analysing Mario to Master Super Mario Maker — safe-zone spacing, interceptors)

**Applied to this game**

- Level 1: teaching curve above + an upper plank route (sparks, safe) branching over the
  lower spike/pit route, plus a hidden heart alcove.
- Level 2: cave with an upper dark plank lane (sparks, drones above) vs lower lane
  (walkers/hoppers), spike gauntlets jumpable, secret heart alcove.
- Level 3: vertical climb with two lanes (left one-way chain, right blocks) merging at a
  checkpoint balcony, a sky ferry and a lift, cloud-sea kill plane at the bottom (honest
  fall = heart loss, not a trap).
- Level 4: arena widened to full screen with refuge steps + a centre platform so shockwave
  dodging is a choice, not a coin flip.
- All levels: checkpoints before every hard section; secrets marked by sparkle particles.

## 6. Sound and music — what they add

**Techniques**

- *Audio feedback for every action*: distinct jump/land/stomp/hit sounds; varies with
  material/intensity; "the most cost-effective thing you can add to make a game juicier"
  (Purho).
- *Information via sound*: telegraph chirps, pickup chimes, low-health heartbeat — sound
  tells the player what the screen can't.
- *Music as state*: per-area themes, intensity shifts (boss), silence at key moments;
  dynamic layers adapt to game state.
- *Variation to avoid fatigue*: several alternating clips for frequent events.

**Why players like it:** sound confirms actions (feel), warns (fairness), and carries
emotion (place). Missing feedback reads as "the game didn't register my input".

**Sources**

- https://dl.acm.org/doi/10.1145/3677084 (Juicy Audio: designers' concepts of juicy sound)
- https://reducer.xgoose.org/items/6831 (Juice it or lose it — sound as cheapest juice)
- https://arxiv.org/pdf/2208.06155 (impact feedback features: distinguish miss/hit, material variation)
- https://game-designers.net/complete-platformer-game-design-guide-2025-physics-level-design (per-action SFX, dynamic music)
- https://urn.kb.se/resolve?urn=urn%3Anbn%3Ase%3Ahis%3Adiva-22426 (game-feel techniques in 2D platformers, incl. audio)

**Applied to this game**

- Keep the zero-asset WebAudio synth (all SFX + 6 tracks) — it was the good part.
- Add: heart-pickup chime, secret-discovery chime, bat telegraph chirp, bomb-marker beep,
  low-heart heartbeat loop, checkpoint/respawn whoosh.
- Browsers only allow audio after a key press/click/touch — gamepad buttons don't count.
  The title screen now shows a persistent "press any key or click to enable sound" line
  until the AudioContext is actually running, and any click/keypress unlocks it; controller
  players see the prompt and know exactly what to do.
- Gamepad hot-plug: poll `navigator.getGamepads()` every frame (events alone miss pads
  connected before load); add rumble pulses on hurt/stomp/boss-hit when the pad supports it.