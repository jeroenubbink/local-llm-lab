# A LETTER FOR THE STORM: design

*One last letter. No address. Just: "To whoever keeps the storm."*

## Concept and story
**Pim** is the smallest courier of the Harbour Post: round, big-eyed, in an oversized yellow raincoat with a mailbag and a **red
umbrella** taller than Pim is. A storm has hung over the lighthouse for a hundred days. In the undeliverable pile lies one letter,
addressed to whoever keeps the storm. Everybody laughs. Pim goes. Four places, four times of day, one letter. At the top of the
lighthouse sits **Bront**, a mountain-sized, frightened storm-beast who stole the lamp because it was dark and nobody ever
wrote. The last "blow" of the boss fight is delivering the letter. Ending: the storm becomes summer rain; Bront gets a mailbox.
Told in short illustrated cards (4 to 6 lines in total between levels, any button continues, hold B / Esc skips) and wordless scenery.

## Hero abilities (all available from the start; levels teach them one by one)
- **Run**, **jump** (variable height), **umbrella glide**: press jump again in the air and hold. Falls slowly, rides wind and updrafts.
- **Swat** (X / J / K): the umbrella swings: 1.5 tiles in front, 0.14 s active, 0.28 s cooldown. Hits enemies, bells, levers, thrown things (sends them back).
- **Bounce**: landing on an enemy, an awning or a jellyfish bounces; holding jump bounces higher. In water: **swim** (below).

### Numbers (1 tile = 64 px; step 1/120 s; tuned values live in `sim/hero.js`, keep this table in sync)
| run max 512 px/s | ground accel 4600, decel 6000, turn 8000 | air accel 3600, air decel 1800 |
|---|---|---|
| jump v0 1150, gravity 3000 rising, 4600 falling | apex: \|vy\|<130 and held: gravity x0.5 | release: vy x0.45 |
| max fall 1120 | coyote 0.10 s, buffer 0.13 s | corner correction 14 px head, 12 px feet (ledge step-up) |
| glide: max fall 135 px/s, max speed 450 px/s, opens in 0.08 s; opens by itself when jump stays held while Pim falls 80 px below the take-off height (0.1 s in an updraft), never on a normal hop or an awning | awning bounce 1350, with jump held 1620 | swim max 340 px/s, stroke impulse |

Jump: 3.4 tiles high, ~6 tiles far flat. **Main route: gaps <= 4 tiles, steps <= 2.5 tiles.** Optional routes: gaps <= 5.5, steps <= 3, or glide.
Hurtbox 34x62 (sprite ~70x96), feet-centre origin.

## Health, checkpoints, "game over"
- **4 hearts.** Hit: -1, knock-back, 1.4 s invulnerable. Hazards and pits cost 1 heart and put you back on the last safe ground (0.5 s fade).
- 0 hearts: Pim is blown back to the last **postbox** (checkpoint) with full hearts, in under a second. **No lives, no fake game over.** What it costs: the
  *Unruffled* stamp of this level. Each level is rated with stamps: *Delivered* (finish), *Lost post* (3 hidden letters), *Swift* (par time), *Unruffled* (never
  out of hearts). 16 stamps in total; they fill the album in level select and change the last card of the ending.
- Pickups: **buttons** (small brass buttons, the "coins"; 50 = one extra max heart for this level), **tea** (+1 heart), **lost letters** (3 per level, secrets).
- Checkpoint at most every ~35 s of play. Touching a postbox restores 1 heart. Assist: 8 hearts / no pit damage / slower game 80 % / longer glide.

## Levels
1. **Tin Roof Morning** (harbour rooftops, golden morning, gulls and laundry). *Mechanic: awnings that bounce; chimney updrafts for the glide.* Taught: run, jump, swat a crab
   behind a fence, first awning with no danger, first glide over a deep but safe gap (landing pad below), then combinations. High roof route with secrets over the main street route.
   Enemies: **Nipper** (crab, paces, raises its claws 0.5 s before a short lunge), **Sootling** (pops out of a chimney on a clear rhythm).
2. **The Kite Farms** (terraced hills with windmills, late afternoon to sunset). *Mechanic: rivers of wind (visible streamers) that carry an open umbrella.* **Non-linear:** a hub
   with a great gate; three windmills (up the cliff, through the caves, over the kites) can be restarted in any order by swatting their levers; each opens a shortcut back to the hub.
   Enemies: **Burr** (rolls down after a shake; bounce or swat), **Gustling** (small cloud: inhales 0.7 s, then puffs you away; no damage by itself).
3. **The Drowned Arcade** (sunken shopping arcade with a glass roof, teal light shafts, lamps still burning). *Mechanic: swimming, with currents and bouncing bell-jellies.*
   Rules obvious: the first pool is shallow with an exit everywhere; arrows of light point down; **air is a ring of bubbles around Pim** that only shows under water, lasts
   22 s, refills at the surface and in big glowing **air bells**; out of air = a heart per 3 s with a loud warning, never sudden death. Controls: move freely in all directions, A = a stroke
   (short dash). Enemies: **Snapdragon eel** (looks out of its hole, glows 0.8 s, darts out on a fixed line), **Pufferlamp** (inflates when near, deflates; keep a distance).
4. **The Long Stair** (inside and outside the lighthouse, night, storm; **vertical**). *Mechanic: bells. Swat a bell: brass platforms and blue platforms swap (outlined when absent).*
   Lightning strikes metal rods, always telegraphed for 1 s by crackle and a light column. Halfway: a warm lighthouse keeper's room as breather. Top: **Bront**.
- **Boss Bront**, arena with awnings left and right and a bell in the middle, checkpoint right before, no run-back; each phase is its own checkpoint. *1 Seeds:* spits slow glowing thunder-seeds in arcs, swat
  them back into the open mouth (3x). *2 Paws:* a paw rises, shadow on the ground 0.9 s, slams and is stuck for 1.6 s: bounce off it/an awning onto the crown (3x). *3 Dark:* the light goes out, Bront
  inhales: glide in the wind, ring the bell to light the lamp when it glows (3x), then he sits down, sad. Walk up, "A: deliver the letter". He never dies.

Difficulty rises gently: a calm stretch after each hard part, every new thing first without danger. Pits before level 2 have a safe floor or a visible net.

## Look
Painterly storybook: gouache and ink on paper grain, soft light, rich surfaces. WebGL2, 1920x1080, 30 x 16.9 tiles visible. Terrain is pre-rendered in chunks with per-theme materials (tin, brick, planks,
moss, limestone, mosaic, iron), edges with overhanging detail (grass, gutters, barnacles), 4+ variants, big-scale colour variation, contact shadows, and a normal map for lights. 5 to 7 parallax layers with
atmosphere, moving clouds, light shafts, foreground silhouettes out of focus. Level palettes: 1 peach, teal roofs, cream; 2 honey, olive, dusk violet; 3 deep teal, amber lamps; 4 indigo, brass, lightning
white. **Playable surfaces always read brighter/edged against the background; hazards always have the same thorny silhouette and a red-violet tint; interactive things have a warm gold trim.**
Characters: ink outline, soft shading, squash and stretch, blinking; the umbrella and the coat tails have simple spring physics. Without WebGL2: the same textures in Canvas2D without dynamic light.

## Sound
Chamber folk: accordion, plucked strings, clarinet, glockenspiel, upright bass, brushes. One theme ("the letter", 8 bars) returns in every level in another guise: 1 bright waltz, 2 travelling jig, 3 slow
underwater vibraphone (low-pass when submerged), 4 tense 7/8 or driving 4/4 that gains layers with height; boss: the theme in minor with drums, phase layers; ending: the theme, whole, warm.

## Architecture (classic scripts, no modules, works from file://)
Global namespace `LS`. Load order: `platform.js, touch.js, sim/level.js, levels/*.js, sim/physics.js, sim/hero.js, sim/ents.js, sim/boss.js, sim/camera.js, sim/sim.js, render/*.js (r0, r1, r2, r3, painter, r4, r5, render), actors/*.js, audio.js, ui.js, main.js`.
`sim/*` and `levels/*` are pure (no DOM; run in node). Units: world px, y down, 64 px per tile. Fixed step 1/120 s; everything that moves has `px,py` for interpolation (cam too).

**Level** `LS.Levels[i] = { id, name, theme:'harbour|farms|arcade|tower', par: seconds, map:[strings], ents:[{type, x, y, ...}] (tile units, x,y = cell; things stand on the bottom of that cell), regions:[{type,x,y,w,h,...}] tiles, signs, story }`.
Map chars: `#` solid, `%` solid second material (interior/brick), `=` one-way platform, `^ v < >` hazard on floor / ceiling / right wall / left wall (points away from the wall), `~` water, `S` start, `C` postbox, `E` exit, `o` button, `+` tea,
`L` lost letter, `A` awning (runs of 2 to 4), `n` Nipper, `s` Sootling, `b` Burr, `g` Gustling, `j` bell-jelly, `u` Pufferlamp, `B` brass platform, `U` blue platform (solid when their colour is on), `!` bell, ` ` or `.` empty.
Regions: `wind{ax,ay}` (target velocity in tiles/s for an open umbrella; weak without), `water`, `current{ax,ay}`, `dark`, `camera{zoom,dy,lock}`, `music{layer}`, `safe`, `text{id}`, `indoor`.
Ents with parameters: `mill{id}`, `lever{opens}`, `gate{id}`, `mover{path:[[x,y]..],speed,w}`, `crumble{w}`, `eel{dir,len,period}`, `airbell`, `rod{period,offset,h}`, `sign{text,icon}`, `net{w}`, `npc{who}`, `prop{kind}` (decor, no collision), `boss`.

**Sim** `LS.Sim.create(levelIndex, {assist:{hearts8,nopit,slow,longglide}, checkpoint, seed}) -> S`; `S.step(input)` with `input = Platform.Input.tick()` shape.
```
S.level S.tiles(cx,cy) S.time S.phase 'play|respawn|dead|exit|cutscene'  S.hero{x,y feet centre,px,py,vx,vy,face,onGround,state:'idle|run|skid|jump|fall|glide|land|swat|hurt|swim|stroke|bounce|talk',stT,hearts,maxHearts,inv,air 0..1,inWater,umb 0..1 open,swatT,squash}
S.ents[{id,type,x,y(feet centre),px,py,w,h,vx,vy,face,state,t,dead,...}]  S.boss|null  S.cam{x,y centre,px,py,zoom,shake}  S.swap 0|1 (0 brass solid)  S.buttons S.letters[3] S.deaths S.checkpoint
S.events[]: {t:'jump|land|bounce|glideOpen|glideClose|swat|swatHit|step|skid|hurt|death|respawn|checkpoint|button|tea|letter|splash|surface|stroke|airLow|airFull|bell|lever|gate|mill|crumble|enemyDown|lightningWarn|lightning|wind|exit|text|maxHeart|boss*', x,y, ...}
```
### Sim conventions (exact names, written by the core agent)
- **Entity types:** `postbox exit button tea letter awning nipper sootling burr gustling jelly puffer bell mill lever gate mover crumble eel airbell rod sign net npc prop boss seed` (`seed` only during the boss).
  `x` = centre, `y` = feet (bottom of its cell), px. **Exceptions:** surfaces (`awning net mover crumble`): `y` = the top surface you stand on, `x` = centre, `w` = full width px. Floating things
  (`button tea letter bell airbell jelly puffer gustling seed`): `y` = centre, with radius `r`. Dead / collected: `dead:true` (skip drawing, the event did the effect).
- **`S.tiles(cx,cy)`** returns the terrain char: `# % = ^ v < > ~ B U` or `' '` (entity chars are taken out; awnings are entities, not tiles). `S.level` = the parsed level: `{id,name,theme,par,w,h,rows[terrain only],ents,regions,start,checkpoints[]}`; the source is `LS.Levels[i]`.
  `S.isWater(px,py)`, `S.solidAt(px,py)` in world px. A thing drawn in the map next to `~` counts as standing in water.
- **States** (`e.state`, seconds in it `e.t`): nipper `walk warn(0.5) lunge tired`; sootling `hidden peek(0.5) up down` + `rise 0..1`; burr `idle shake(0.6) roll dizzy`; gustling `idle inhale(0.7) puff rest gone`; jelly `idle squish`; puffer + `inflate 0..1`;
  eel `hidden peek glow(0.8) dart hold retreat` + `ext` px out of the hole, `dx,dy` direction, `len` px; rod `idle warn(1.0) strike` + `top` y px of the column; crumble `idle shake(0.6) gone back`; gate `closed opening open` + `open 0..1`; mill `still turning` + `spin` rad;
  lever `off on`; bell `swing` (decays); awning/net/jelly `squish` 1..0; mover has `vx,vy`; postbox `active`; airbell `refill`.
- **Flags:** `lever{opens:'id' | ['id',..]}` sets `S.flags[id]`. `mill{id}` turns when its flag is set; `gate{id, needs:['a','b','c'], h:3}` opens when its own flag or all `needs` are set (x,y = bottom cell, `h` cells tall). Any ent or region may have `when:'id'` (only active once the flag is set) or `unless:'id'`.
- **mover** `path` in absolute cells (platform top = top of that cell, starting at the left cell), ping-pong unless `loop:true`; `wait` s at the ends (0.4). Movers, crumble, nets and awnings are one-way: never crush. **net/awning** bounce. **wind** `ay` left out = normal glide fall; `ay:0` = holds height, stick up/down drifts.
- **rod** `h` = height of the danger column in tiles above its base (default 8), `period` 4 s. **eel** `dir:'left|right|up|down'`, `len` tiles, `period` s.
- **`S.fade`** 0..1 black (respawns; draw it on top), `S.env{dark,indoor,wind,layer}` smoothed 0..1, `S.sign` = sign/text ent or region close to Pim (`{text,icon}`) or null, `S.timeScale` (0.8 with assist slow: set `Platform.Loop.scale`), `S.flags`, `S.result` on exit `{time,buttons,buttonsTotal,letters,deaths,stamps:{delivered,lost,swift,unruffled}}`.
- **Boss arena:** ent `{type:'boss',x,y}` = the centre cell just above the floor. Needs a flat floor from x-13 to x+13 and 14 free rows above it; awnings `AAA` at x-10..x-8 and x+8..x+10, 3 rows above the floor; bell `!` at x, 7 rows above the floor. A postbox just outside the arena. Pim is kept inside while it lasts. No exit needed: the letter ends the level.
  `S.boss{x,y,floor,left,right,phase 0 intro|1 seeds|2 paws|3 dark|4 calm|5 letter|6 rain,state,t,hits 0..3,headX,headY,crownY,mouth{x,y,open 0..1},paws[{side,x,y,state:'rest|lift|aim|slam|stuck|back',t,shadow 0..1,w,h}],glow 0..1 (bell/lamp),inhale 0..1,hurtT,look,bolts[{x,warn 0..1,strike}]}`.
  Events: `bossStart bossPhase{phase} bossSpit bossHit{phase,n} bossPaw{side} bossSlam bossStuck bossInhale bossExhale bossGlow bossLamp bossCalm bossLetter bossEnd`. On `bossLetter` the phase is `cutscene`: call `S.deliver()` (or press A) to go on; `bossEnd` then `exit` follow.

- **`LS.Sim.create` options:** `checkpoint` = 0-based postbox index (-1 or left out = level start; postboxes are numbered in walking order, in a tower by height), `resume:{cp,letters,buttons,time,deaths}`, `bossPhase:1..4` (test). `LS.TestLevel` may be passed instead of an index.
  The sim does its own hit-stop (`S.hitstop`; switch off with `S.noHitstop`), do not add a second one. `hurt` events carry `free:true` when no heart was lost (knocked into a pit right after a hit).
- More events: `nipperWarn nipperLunge sootPeek sootUp burrShake burrRoll burrBump gustInhale gustPuff{face} gustBack pufferUp pufferSwat eelGlow eelDart drop bonk seedLand seedPop seedBack bossPawAim bellDull bossDone`. `hero.squash` = extra height (scaleY 1+s, scaleX 1-0.8s).
  The boss's bell has `bossBell:true`. In phase 4, `S.boss.near` = Pim can deliver; `S.sign` then holds `{text,icon:'letter',boss:true}`. The paw is a trampoline while `stuck` (`p.press` 1..0 = pressed in); the head leans to `S.boss.leanX`.

**World renderer** (`render/`): `LS.Render.init(canvas)->'webgl2'|'2d'`, `.resize(w,h)`, `.loadLevel(S)`, `.event(e,S)`, `.draw(S|null, alpha, dt, now, {scene:'title|play|map|story', card, reduced})`. It owns GL, terrain, parallax, water, wind, weather, light, post, tile objects
  Terrain chunks: `render.js` paints them on the page while that is quick; where one takes more than 4 ms (Firefox) `painter.js` paints them in a background thread that runs r0, r1 and r3 from `LS.parts` (`?painter=page|thread` forces one). Those three files may therefore not touch the page: no `document`, web fonts only through `LS.Terrain.signs`.
  Drawing rules that keep Firefox fast (measure with `tools/firefox.mjs`): no `new Path2D()` per frame (use `K.Shape` with `K.fill/stroke/clip`), no clip inside a clip, things that repeat are one picture (`F.button`, bubbles), and `steady()` in render.js stays.
(platforms, awnings, hazards, gates, mills, bells, rods). Per frame it asks the actors for one Canvas2D overlay drawn in world units: `LS.Actors.draw(ctx, S, alpha, now, view{x,y,w,h world rect,zoom})`, `LS.Actors.lights(S, alpha, now) -> [{x,y,r,color:[r,g,b],i}]`.
**Actors** (`actors/`): hero, enemies, boss, pickups, postbox, npcs, signs, particles; `LS.Actors.init()`, `.event(e,S)`, `.update(dt,S)`, `.portrait(ctx, who, mood, t)` for menus/cards. `LS.Actors.card(ctx, cardId, t, w, h)` paints the story illustrations.
**Audio** `LS.Audio.init(ctx,musicBus,sfxBus)`, `.music(id)` id = `title|level1..4|boss|ending|none`, `.param({water01, intensity01, height01, bossPhase, danger01})`, `.event(e,S)`, `.ui('move|ok|back|error|stamp|page|start')`. Never throws before init.
**UI** `LS.UI` + `main.js`: DOM/CSS in `#ui`, state machine `gate > title > map(level select, album)/settings/howto > story > play <> pause > results > story > ending`. `window.state` = small debug summary. URL params: `?skipgate=1&level=2&cp=1&bot=1&mute=1`.

Actors, additions: `LS.Actors.drawBehind(ctx, S, alpha, now, view)` paints Bront behind the arena objects (without that call he is drawn in `draw`); `.loadLevel(S)` clears particles and poses;
entity types in the Set `LS.Render.owns` are left to the renderer. Portraits stand on 0,0 and are about 100 units tall; an optional last argument `key` keeps several of one character apart. Pim's moods: `idle happy cheer sad
brave talk give sit run glide swim hurt rain look think`; `who` can also be `bront` (`sleep idle menacing puff straining dizzy afraid sad astonished happy reading`), any npc or enemy. `LS.Bront.figure / face / lamp` draw him large.
Cards (`LS.Actors.cards` lists them): `intro1 intro2 intro3 l2 l3 l4 letter end1 end2 end3 end4`; aliases `after1..3` = `l2 l3 l4`, `ending1..3` = `end2..end4`, `boss` = `l4`. The action stays above y = 760, the text strip lies below.
Contact sheets: `tests/actors.html?sheet=pim|run|creatures|folk|fx|bront|cards|portraits` (`&card=end3`, `&mood=sad&fig=1`).

## Level data conventions (levels agent; sim, art and UI follow these)
- Cells: `x,y` = tile column,row. Row r occupies y = r*64..(r+1)*64; "stands on the bottom of the cell" = feet at (r+1)*64. `A` awnings: the bounce surface is the **top** of the cell. A run of `A` is one awning.
- **Links by id.** `lever{opens:'m1'}` starts/open what has that id (mill or gate). `mill{id}` turns once its lever was hit. `gate{id, needs:['m1','m2','m3'], h}` opens when all ids in `needs` are done (without `needs`: when a lever opens its own
  id). Gates are `h` tiles tall, standing on their cell, 1 tile wide. Regions may carry `when:'m1'` = only active once that id is done (wind that a mill switches on).
- `sign{text, icon}`: very short text with tokens the UI/actors replace by the glyph of the active device: `{key:move} {key:jump} {key:swat} {key:down}`. Icons: `run jump swat bounce glide wind lever swim dive air bell bolt mail boat`.
- `prop{kind, flip}` kinds: laundry crates barrels lamp flowerpot weathervane kite haybale fence scarecrow shop_sign chandelier statue bench seaweed coral clock books rug stove rope window banner door arrow_light boat cat tree bush crane mailsack telescope painting.
- `mover{path:[[x,y]..], speed (tiles/s), w}`: path points = left cell of the platform; ping-pong. Style per theme (harbour: hoist, farms: kite, arcade: turtle/raft, tower: gear lift).
- `net{w}`: x,y = left cell; soft safe floor (no damage, small bounce) stretched at the top of the cell. `crumble{w}`: breaks 0.6 s after stepping on, returns after 3 s.
- `eel{dir:'left|right|up|down', len (tiles), period (s)}`: x,y = the open water cell in front of its hole (the hole is in the wall behind that cell); it darts along dir. `airbell{r}` centre x,y. `rod{period, offset, h}`: lightning column of h tiles above and including the cell; 1 s warning.
- Swap tiles: `B` solid when `S.swap===0` (start), `U` solid when `S.swap===1`. A `!` bell toggles.
- `boss` ent: x,y = floor cell in the middle of the arena; `arena:{x,y,w,h}` in tiles; awnings and the bell come from the map (`A`, `!`).
- `story:{intro:[cardId..], outro:[cardId..]}` card ids: `intro1 intro2 intro3 l2 l3 l4 boss end1 end2 end3 end4`.
