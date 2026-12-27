# EMBERLING — Round 2 research: why modern platformers feel good

Notes gathered before changing anything, for making the game *fun and fair* rather
than merely completable. For each area: the technique, **why players like it**, the
sources, and **what we decided to apply** to EMBERLING.

The playtest feedback that framed all of this: the story, music, four-level structure
and one-ability-per-level design all work. What did *not* work: it feels **glitchy,
hard, punishing and unpredictable**, the run feels **too linear**, and the whole thing
reads like an **early-80s** platformer even though the art looks modern. That points at
*feel and fairness*, not content, so the research is concentrated there.

---

## 0. Diagnosis of the current build (what the sources explain)

Read from the code and confirmed in a headless browser (`tools/verify.mjs`, bot run):

- **Every single hit sends you back to the last lantern.** `hurt()` immediately calls
  `die()`. You also lose a heart, so 5 hearts = 5 total mistakes for the *whole* game
  across 4 levels, and each mistake teleports you backwards. This is the single biggest
  cause of "punishing" and "early-80s". Classic arcade lives logic.
- **Checkpoints are far apart** and there is no partial credit, so a mistake costs a
  long re-run. "Quit risk" in the research lit.
- **The camera follows the player like a drone**, vertically centred, no look-ahead.
  Every hop nudges the screen and you never see what is coming — reads "unpredictable".
- **No forgiveness windows beyond coyote/buffer.** No corner correction, no landing
  assist, spikes use full-tile hitboxes, contact damage is instant.
- **Enemies hit with little or no telegraph** (the drone fires the frame its cooldown
  ends; the burr snaps at its turn point; the boss dive is readable but fast).
- **Feedback is thin for damage**: no squash & stretch, no hitstop on hits, i-frames
  are set but then you die anyway so they never matter.
- **Levels are one corridor.** `reach.mjs` shows every shard is reachable, but almost
  nothing is *optional* or a *branch*, so it feels like a straight line.
- **The tips lie about tools you do not have yet** ("DASH CARRIES YOU ACROSS" in a
  level you enter before earning dash).
- README promises lanterns top you up to 3 hearts; the code never does it.

Each of these maps to a well-documented fix below.

---

## 1. Game feel — making the jump itself feel good

**Techniques**

- *Variable jump height*: cut upward velocity when the button is released early.
- *Apex gravity reduction*: hold-jump near the top of the arc falls slower, giving
  "hang time" to line up a landing, and it just looks nice.
- *Coyote time*: still allow a jump a few frames after walking off a ledge.
- *Jump buffering*: a jump pressed shortly before landing fires on the landing frame.
- *Air control*: let the player change direction quickly in mid-air.
- *Responsive run/stop*: snappy ground acceleration and a fast fall make motion feel
  deliberate rather than floaty.
- *Corner correction*: if a jump clips a ceiling corner, nudge the body sideways (and
  pop up) instead of bonking and dropping.

**Why players like it**: the game "reads their mind" and widens every timing and
positioning window a hair, so input never feels dropped and near-misses still count.
The Celeste creators call this fudging "in the player's favour ... it wants you to
succeed". A jump that obeys you is the foundation the rest of the feel sits on.

**Sources**
- Maddy Thorson, *Celeste & Forgiveness* — coyote, buffering, halved-gravity apex,
  jump/dash corner correction. <https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html>
- *What Makes a Jump Feel Right in a Platformer* — variable height, coyote, buffer.
  <https://customarcade.co.uk/what-makes-a-jump-feel-right-in-a-platformer/>
- *Coyote Time and Input Buffering for Platformers* — concrete frame budgets.
  <https://phaser.io/tutorials/made-with-phaser/2025/forkers/forkers-coyote-time-and-input-buffering/index>
- *Game Feel and Juice* — forgiveness + responsiveness as the two pillars of feel.
  <https://wefav.com/articles/20-best-game-feel-and-juice-effects/>
- *Don't let your game drop inputs* — a dropped input makes the *player* feel bad.
  <https://wrywerytwreywery.github.io/gamedev/2025/07/04/dont-drop-input.html>

**Apply to EMBERLING**
- Keep coyote/buffer but widen slightly (coyote ~0.13 s, buffer ~0.16 s).
- Add **apex hang time** (lower gravity within a small vertical band near the top of a
  held jump) and a **snappier fall** (fall gravity > rise gravity, terminal clamp).
- Add **air control ramp** so turning around mid-jump is quick.
- Add **corner correction**: when moving up and blocked, if a sideways nudge frees the
  body, snap over the ledge.
- Tighten ground stop/run accel a touch for a crisper "on-rails" run.

---

## 2. Fairness — hitboxes, telegraphs, and never "unfair" hits

**Techniques**

- *Forgiving hurtbox*: the player's damage box is **smaller than the sprite**, so
  grazing the art doesn't kill you. "Pity" hitboxes on both sides.
- *No hitbox/hurtbox overlap when the art barely touches*: give pixels of grace.
- *Telegraphed attacks*: warn **before** an attack can hurt, for the **same fixed
  duration every time**, decide its direction up-front and never re-aim, and add a
  **sound cue** so off-screen attacks are readable.
- *Post-hit invulnerability + knockback*, not instant death.
- *Hazards that can be grazed*: a spike you touch with a toe shouldn't necessarily be
  a hit; the hitbox sits inside the visual.

**Why players like it**: a hit you could see coming and chose to take is fair; a hit
that appeared from nowhere is "unfair" and makes people stop trusting the game. Maddy:
if a warning was useless because the enemy re-aims, "you'd move in time and get hit
anyway". The telegraph "doesn't make the enemy slower, it gives you the information you
need to answer." Forgiving hitboxes mean the player rarely wonders "why did that hit me?"

**Sources**
- Celia Wagar, *Why shouldn't hitboxes match perfectly?* — non-matching, forgiving
  boxes; player hurtbox smaller than art. <https://critpoints.net/2017/07/05/why-shouldnt-hitboxes-match-perfectly/>
- Valdemir, *Telegraphing attacks* — fixed-length windup, pose + ring + chirp, no
  re-aim, 0.45–0.65 s warnings, sound for off-screen reads.
  <https://valdemird.com/blog/telegraphing-attacks/>
- Mike Stout, *Enemy Attacks and Telegraphing* — warning phases before damage.
  <https://gamedeveloper.com/design/enemy-attacks-and-telegraphing>
- *Attack Telegraphing — the time between tell and attack* — human reaction ~0.3 s+,
  so warnings must clear that bar.
  <https://note.com/pausing_point/n/n1577a44104646?hl=en>

**Apply to EMBERLING**
- Shrink the **player hurtbox** (already smaller than the fox art; make it a hair
  smaller and centred on the body, not the tail).
- Make **spike / hazard hitboxes shorter than the tile** (bottom-centre only) so the
  edges of a spike bed can be stood near safely.
- Add a real **wind-up state** to the burr and drone (short "lock/lean" for ~0.4 s
  with a tell flash + rising chirp, then a committed, non-re-aiming shot/lunge), and
  make enemy projectiles slow and dodgeable.
- Every hit → knockback + **1.2 s i-frames with a flash**, and, crucially, **stay where
  you are** (see §3). Death (pit/fall) is the only thing that repositions you.

---

## 3. Death, respawn and difficulty — stop punishing so hard

**Techniques**

- *Separate "took a hit" from "died".* Touching an enemy/hazard costs health; only a
  pit/crush/drown repositions you.
- *Cheap, fast death → restart in place from a checkpoint*, not from a real
  section start, and near-instantly. "Death is a fine teacher only when it is cheap:
  the room is short and the cause is obvious."
- *Quick respawn keeps flow*; the modern standard is to lose progress but not time.
- *Difficulty is not death count alone*: McMillen's framing is difficulty ≈
  (% attempts × punishment), so cutting the *punishment* per death lets you keep
  challenge without the grind.
- *Player-led difficulty / assist*: let struggling players skip or ease without shame.

**Why players like it**: they get many fast attempts and feel the game is demanding but
kind. The reason people abandoned "restart the whole level" is that losing minutes per
mistake turns frustration into quitting. Celeste's 25 000-death "screen one" players
are the poster child for cheap death producing mastery, not rage.

**Sources**
- Maddy Thorson, Celeste forgiveness + quick respawn framing.
  <https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html>
- *Modern Platformers Ditched This Classic Feature and Are So Much Better Without It* —
  checkpoint density + instant respawn as the anti-quit design.
  <https://comicbook.com/gaming/feature/modern-platformers-ditched-this-classic-feature-and-are-so-much-better-without-it/>
- Edmund McMillen, *Why So Hard?* — difficulty = death% × punishment.
  <https://www.gamedeveloper.com/design/edmund-mcmillans-why-so-hard-247->
- *“I'll Be Back”: A Taxonomy of Death and Rebirth in Platformer Video Games* —
  respawn-location cost types; poor respawn points hurt experience.
  <https://dl.acm.org/doi/fullHtml/10.1145/3334480.3382863>
- Polygon on Celeste's Assist Mode — player-led difficulty. <https://www.polygon.com/features/20739318/celeste-assist-mode-maddy-thorson-audience/>
- *Platformer Design Trends: Then and Now* — lives/restart as coin-op legacy.
  <https://blog.ssokolow.com/archives/2020/11/27/platformer-design-trends-then-and-now/>

**Apply to EMBERLING**
- **Rework `hurt()`**: a hit now costs 1 heart + knockback + i-frames and keeps you in
  the level. Only falling out of the world / drowning / getting crushed counts as
  death and respawns at the last checkpoint. Running out of hearts is still game over.
- **Denser checkpoints** and **lanterns top you up to at least 3 hearts** (as the
  README already promised) so reaching one feels like genuine safety.
- Keep the cinder-core +1 life pickup and add a few more.
- Add a lightweight **Assist dial** (invulnerability, extra hearts, skip-level) that is
  off by default but discoverable from the pause menu — Celeste-style player-led
  difficulty, no score shame. (Accessibility requirement already wants a gentler path.)

---

## 4. Camera — show what is coming, never wobble on a hop

**Techniques**

- *Do not follow jumps vertically.* Anchor the height to the last floor you stood on
  ("platform snapping"); only move when the player leaves a tall-up/small-down window.
  A full jump sits inside the window so hops never scroll the screen.
- *Look-ahead*: aim the camera ~2.5–3 tiles in front of the run, flip sides only above
  a real speed threshold, and ease look-ahead slower than the follow so turning in
  place doesn't swing the view.
- *Frame-rate-independent smoothing* (`1 − e^(−k·dt)`, i.e. Celeste's
  `1 − 0.01^dt`), so it feels identical at any refresh rate.
- *Snap on respawn*, never pan across half a level after a death.
- Look *further/sooner when falling* — what matters is the ground you can't see yet.

**Why players like it**: "a camera you never think about". It shows where you're going
and stays calm, which directly kills the "unpredictable" complaint and makes precision
jumps readable. Attributed to Super Mario World's camera by Itay Keren's *Scroll Back*.

**Sources**
- Valdemir, *Platformer camera: look-ahead, platform snapping, smoothing* — concrete
  numbers (170 px up / 50 px down window, ~110 px / 2.75-tile look-ahead, 0.08 s follow,
  exponential damp). <https://valdemird.com/blog/platformer-camera/>
- Itay Keren, *Scroll Back* — theory/practice of side-scroller cameras.
  <https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers>
- Mark Brown (GMTK), *How to Make a Good 2D Camera (Part 1)* — look-ahead, snapping.
  <https://gmtk.substack.com/p/how-to-make-a-good-2d-camera-part>
- *Camera Logic in a 2D Platformer* — damp/limits.
  <https://www.gamedeveloper.com/design/camera-logic-in-a-2d-platformer>

**Apply to EMBERLING**
- Add **horizontal look-ahead** (~44 px, flips only above a speed threshold, eased
  slowly) so hazards appear before you reach them.
- Add **vertical platform snapping**: anchor to last-ground Y; window tall above
  (~150 px, bigger than a full jump) and short below so falls pull the camera down to
  reveal the landing; faster follow while falling.
- Keep the exponential damp (already frame-rate independent) and the respawn snap.
- Bias the vertical anchor **downward while airborne and falling**.

---

## 5. Level design — teach, then twist, and stop being a straight line

**Techniques**

- *Four-step teaching per mechanic*: **Show** it safely (failure costs nothing, over
  solid floor, not spikes) → **Use** it to progress with mild risk → **Combine** it
  with a prior mechanic → **Test** it with less safety.
- *Introduce one thing at a time*; never require a move before its safe "show" room.
- *Introduce → develop → twist → payoff* pacing across the level.
- *Branches, secrets and optional rooms*: side areas that reward the curious with
  motes/lives break the single-corridor feeling and give the player authorship.
- *Safer teaching corridors*, harder optional challenge, so weak players can pass and
  strong players can opt into risk.

**Why players like it**: they understand the rules without text, feel clever for
combining moves, and feel ownership over the route. Secrets reward curiosity instead of
just punishing failure. Rayman's "fun first, difficulty later" rooms are the classic.

**Sources**
- *Teaching without text* — Show/Use/Combine/Test, cheap death, optional easy side
  rooms. <https://aigamedev.ai/skills/platformer-levels/references/teaching.md>
- *2D Level Design* — introduce mechanics where failure is cheap first.
  <https://tadeasjun.com/level-design/>
- *Rational Design — The Rooms of Rayman Origins* — safe introduction rooms.
  <https://www.gamedeveloper.com/design/rational-design-the-rooms-of-origins>
- *Level Design — Introduce, Develop, Twist, Payoff* (Egmatic); *Teach, Test, Twist*
  (Embercode). <https://www.egmatic.com/blog/level-design> ·
  <https://embercode.me/articles/teach-test-twist-level-design>

**Apply to EMBERLING**
- Reorder/retune so **each level's tips match the tools you actually hold**, and add a
  small **safe teaching ledge** at the start of each new-mechanic level (a practice
  pit over solid floor, not spikes).
- **Add at least one branch/secret room per level** (a hidden alcove with a cinder core
  + mote stash behind an obvious-but-optional double-jump/dash route) to break the
  corridor and reward curiosity.
- Add **more lanterns** and place them right before genuinely hard set-pieces.
- Soften the worst gauntlets (spike corridors, dense steam) and widen the hardest
  single jumps to be forgiving rather than pixel-perfect.

---

## 6. Sound & music — feedback you hear, and adaptive pressure

**Techniques**

- *Landing and jump sounds are feel instruments*: a distinct landing "thud" (louder for
  longer falls) and a jump chirp make the act itself feel physical and confirm input.
- *Audio punctuation on the impact frame* (impact sfx + shake + hit-flash together) is
  what sells weight and response.
- *Adaptive / interactive music* shifts layer or intensity with state (danger, boss,
  low health) to raise engagement without the player noticing.

**Why players like it**: sound closes the feedback loop the visuals open — it makes
actions feel confirmed and powerful, and adaptive music makes moments feel earned.
"Music is the soul of the game" and adaptive layering measurably raises immersion.

**Sources**
- *Jump Sound vs. Landing Sound* — distinct cues; landing feedback scales with the
  fall; jump/land are a pair. <https://sfxmaker.org/en/blog/jump-sound-vs-landing-sound>
- *Game Feel and Juice* — impact-frame audio + shake + flash.
  <https://wefav.com/articles/20-best-game-feel-and-juice-effects/>
- *Procedural Music Generation Systems in Games* (arXiv 2512.12834) — rules-driven music
  that adapts to game state in real time. <https://arxiv.org/abs/2512.12834>
- *A Study about Adaptive Music through Analysis and Design* — vertical re-orchestration:
  fade intensity layers in/out with game state. (diva-portal FULLTEXT01, diva2:708038)
- *An adaptive music generation architecture for games* (arXiv 2207.01698) — intensity =
  number of active layers; tempo as a global tension modifier.
  <https://arxiv.org/abs/2207.01698>

**Apply to EMBERLING**
- Keep the procedural score (players loved it) but add **intensity layering**: a tension
  stem when enemies are close / during the boss, and a low-health pulse.
- Confirm **every** player action has a cue: jump, land (volume by fall speed — add a
  dedicated land sfx), dash, glide, hurt, checkpoint, collect, shard, boss phases.
- Fire impact sfx and screen-shake/hit-flash on the **same frame** as the event.
- Keep the audio-gesture unlock for controller players (already handled via
  `Audio.unlock` + first-button resume); add a subtle "press any button" so the first
  input is always the unlock.

---

## 7. Juice & feedback — the polish layer

**Techniques**: squash & stretch on jump/land, **hitstop** (freeze both the hit enemy
and the player for a few frames on a meaningful contact), particles, screen shake,
hit-flash, and small camera punch. "Screen shake is like salt — the right amount makes
it sing, too much ruins it." Feedback that confirms every action is a large fraction of
what players describe as "game feel".

**Why players like it**: each action gets an immediate, satisfying response, so the
world feels alive and powerful, and important moments (a stomp, a hit) get weight.

**Sources**
- *Game Feel and Juice — 20 effects* — hitstop, squash/stretch, particles.
  <https://wefav.com/articles/20-best-game-feel-and-juice-effects/>
- *Game Feel: Hitstop* — freeze timing for weight.
  <https://www.roncyo.com/articles/game-feel-hitstop/>

**Apply to EMBERLING**
- Add **squash & stretch** to the fox (vertical squash on land, stretch on jump/dash,
  ease back to 1) and to stomped enemies.
- Add **short hitstop on hits and stomps** (the existing `g.slow` hook, used sparingly).
- Add a **damage screen flash** + red vignette pulse during i-frames.
- Keep particles/shake but fire them **on the same frame** as the triggering event.

---

## Summary of what we will change (decision list)

1. **Death model**: hits cost a heart and keep you in place; only pits/falls/drown/
   crush respawn you; lanterns top up to ≥3 hearts; denser checkpoints. (Biggest fix.)
2. **Jump feel**: apex hang time, snappier fall, better air control, corner correction,
   slightly wider coyote/buffer, squash & stretch.
3. **Camera**: horizontal look-ahead + vertical platform snapping + fall bias.
4. **Fairness**: smaller player hurtbox, spike hitboxes inside the tile, wind-up
   telegraphs (burr, drone) with sound, dodgeable shots, real i-frames.
5. **Levels**: truthful tips, safe teaching ledges, ≥1 branch/secret per level, softened
   gauntlets, lanterns before set-pieces.
6. **Sound**: dedicated landing sfx (volume by fall), a dedicated hurt cue already
   present, adaptive tension/low-health layers, impact-frame co-firing.
7. **Juice**: squash/stretch, hitstop on hits/stomps, damage flash.
8. **Assist** dial (off by default): invuln, extra hearts, skip-level — Celeste-style
   player-led difficulty, kept out of the normal loop.
9. **Fix the lying README/tips** and re-verify everything in a real browser, including a
   gamepad-driven pass and a full four-level playthrough with screenshots.

Everything stays offline, procedural, 60 Hz, keyboard + Gamepad API, one file openable
from `index.html`.

---

## 8. What actually shipped, and what it measured like

Written after the changes, in the same order as the decisions above.

1. **Death model** — `Player.hurt()` now spends a heart, shoves Pip away
   (`KNOCK 3.4`, `KNOCK_UP 4.0`), grants 92 i-frames and keeps the ground. `die(cause)`
   is reserved for pit / crush / drown / the last heart, with its own banner
   (`BACK TO THE LANTERN`, `CRUSHED`, `UP FOR AIR`). Lanterns refill to max hearts
   (`LANTERN LIT - HEARTS BACK UP`) and the HUD draws the whole heart row. Nine lanterns
   were added (L1 3→4, L2 4→7, L3 5→6, L4 4→8), one of them at the arena door.
   *Measured:* a hit on level‑1 silver went 4→3 hearts with Pip still standing at the same
   x, no respawn; a pit put her back at the lantern with 3 hearts.
2. **Jump** — `GRAV 0.55 / GRAV_FALL 0.76 / GRAV_APEX 0.30` with a ±1.45 px/s apex band,
   `MAXFALL 12.4`, `COYOTE 8`, `BUFFER 10`, separate `AIR_ACCEL 0.46` / `AIR_TURN 0.86`,
   corner correction of 7 px on the way down and a sideways slide on a head‑butt, glide
   easing in over 12 frames instead of clamping. Squash and stretch are driven by landing
   speed, jump and dash, and are anchored at the feet so the sprite never sinks into the floor.
3. **Camera** — up to 48 px of smoothed look‑ahead, a platform‑height anchor so the frame
   no longer bobs with the jump arc, a falling mode at bias 0.60 / rate 13 against 0.54 / 8.5
   normally, and `cam.vy` feeding the parallax layers.
4. **Fairness** — hurtbox inset 2 px x / 1 px y, spike killbox inset inside its tile
   (`x+5, y+7, w-10, h-7`), burr and drone wind‑ups of 26 and 24 frames with a glow, a red
   eye, a line at Pip and a shared `telegraph` chirp, projectile speeds 1.95 / 2.2 (boss orb 2.3),
   boss dive and boltline chirping before they commit.
5. **Levels** — both tips that advertised abilities not yet earned are truthful now (level 2
   now says *JUMP AGAIN IN MID‑AIR TO CLEAR THE WIDE GAPS*), level 3's intro no longer teaches
   a glide you get from that level's shard, escape ledges were added under the drowned hall so
   the miss is 3 tiles instead of 6, and three optional branches with motes and cores were added
   (level 1 roof ledge, level 3 dry pocket above the long swim, level 4 wind‑reach core).
   `tools/reach.mjs` still reports 100 % of standable tiles and the shard reachable in all four
   levels with only the abilities held at that point.
6. **Sound** — `land` scales with impact speed, `telegraph` and `pulse` are new, motes climb a
   pitch scale with the combo (the old call passed an object where a number was expected, so the
   pitch had been NaN and the pickup effectively silent), and a detuned low saw drone rises under
   the score when the moth is awake, one heart is left, or a lung is running out.
7. **Juice** — 7‑frame hitstop on a hit, 5 on death, 4 on a stomp, 12 on the moth falling; a red
   screen‑edge pulse after damage; a permanent red vignette at one heart; the HUD heart row
   flashing behind a single heart.
8. **Assist** — four switches in the pause menu (never lose a heart / eight hearts / slow motion /
   climb any wall), off by default, saved in the same `localStorage` blob as the record, shown as
   `ASSIST` in the HUD. Slow motion scales the frame accumulator in `src/main.js` rather than the
   physics step, so 60 Hz logic keeps its exact feel and only the clock slows.
   *Measured:* toggles flip, survive a page reload, eight hearts raises the max to 8, slow motion
   reaches `timeScale 0.6`.
9. **Quit risk (not in the original list, added because the sources kept circling it)** — game
   over now offers CONTINUE AT THE LANTERN (full hearts, 25 % score dock) before RESTART THE
   LEVEL, so one hard screen is never the end of a run.

**Before / after, same bot, same script.** Level 1 used to end at `bestX 1144` with 6 deaths; the
bot now clears it (`bestX 2788`, 0 deaths) and walks into level 2. Level 1+2 combined went from 10
deaths to 2.

**Not measured:** a human's subjective read of the new feel, a physical 8BitDo pad, Firefox.
