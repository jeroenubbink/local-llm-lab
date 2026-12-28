# MOTHWANE: design

*The moon fell into the garden. Bring it home before dawn.*

## Concept
The moon has shattered into thousands of drops of **moondew** over an old night garden. You are **Luna**, a small, round, furry
silver moth. Gather every drop in a garden and the moon above it is whole again. Four **Gloams**, shadows that grew out of the
garden in the dark, hunt whatever glows; and the more dew you carry, the brighter you glow.

- **Goal, always visible:** the big moon in the HUD waxes from new to full as you collect dew. Full moon = garden restored.
- **Verb set:** steer; **Flit** (A / Space): a burst of 0.55 s at double speed in which Luna is untouchable and passes through Gloams.
  Flit is charged by dew (40 drops = 1 charge, hold up to 2; start each life with 1). This is the forgiving answer to a pincer.
- **Moonflowers** (4 per garden): **Full Bloom**. Luna flares up, light pours through the corridors, Gloams shrink into
  startled wisps that flee (slower) and flash for the last 2 s. Touch = unravel: 200, 400, 800, 1600. The eyes drift home.
- **Night gifts** (one at a time, appears twice per garden at 1/3 and 2/3 of the dew, stays 10 s): *Honeybell* (points),
  *Silk Veil* (6 s unseen: Gloams lose you and wander), *Hoarfrost* (Gloams at 45 % speed for 6 s), *Wild Honey* (extra life, rare).
- 3 lives, extra life at 10 000 and then every 30 000. On death: 1.2 s of a soft fall, everybody home, ready pause 1.5 s; dew stays taken.
- After the 6th garden: the ending; then **Second Night** (endless loop of all gardens, faster) unlocks. High scores: top 8, saved.
- Garden select: any garden you have reached can be started from the menu (score starts at 0).

## The Gloams (each hunts in its own way; together they press without stacking)
| id | creature | colour | hunts by | hangs around in |
|---|---|---|---|---|
| `bramble` | hedgehog of thorns | rose `#ff5d7a` | scent: walks the trail of dust you left ~3 s ago; joins straight pursuit only within 5 tiles | top right |
| `hush` | owl | amber `#ffb347` | glides to the junction you are heading for (4 to 6 tiles ahead) | top left |
| `loom` | spider | teal `#3fe0c5` | guards what you still need: the thickest dew near you, then ambushes | bottom right |
| `fidget` | bat | violet `#a98bff` | bursts: 5 s of keen pursuit, then loses its nerve and flutters off for 4 s | bottom left |

- Decide only at junctions (never reverse, except when the phase changes); a penalty for a direction another Gloam in the same corridor
  just took keeps them apart. **Direction cue:** the eyes look, and a faint streak of their own colour points, where they go next (`nextDir`).
- Phases, wander / hunt in seconds: garden 1: 9/12, 8/15, 7/18, 6/20...; garden 6: 5/24, 4/28, 3/35... Release from the nest one by one.
- Never faster than Luna. In tunnels 55 % speed. After a corner 85 % for 0.15 s.

## Gardens (each its own silhouette, material, light, music colour)
| # | name | silhouette | walls | floor | light |
|---|---|---|---|---|---|
| 1 | Hedge Court | rounded shield | clipped yew hedge, leaves, white blossom | raked gravel, moss | cool moonlight |
| 2 | The Glasshouse | house with pitched roof / wide arch | iron and glass panes, ferns behind | terracotta & encaustic tile | green, humid |
| 3 | Koi Mirror | ring / oval pond with an island | dark water with lily pads, stone rims (koi swim in the walls!) | wet stepping slabs | teal, caustics |
| 4 | Rootcellar | lumpy organic blob | earth, roots, glowing mushrooms | packed soil, fallen leaves | warm fungi glow |
| 5 | The Orrery | cog / hexagon | brass, verdigris, engraved rings | dark marble with inlay | gold vs. night blue |
| 6 | Moonwell | crescent hugging a full circle | white marble, frost, starlight veins | night sky glass with stars below | silver, aurora |

## Difficulty (Luna t/s, Gloams t/s, Bloom s, Gloams active)
1: 6.4 / 5.0 / 8.5 / 3 (4th joins after half the dew) · 2: 6.6 / 5.4 / 8 / 4 · 3: 6.7 / 5.7 / 7.5 · 4: 6.8 / 6.0 / 7 · 5: 6.9 / 6.25 / 6 · 6: 7.0 / 6.5 / 5.5.
Second Night: +4 % for both per loop, bloom -0.5 s. Bot target: garden 1 survives 60+ s per life on average and clears often; clear rate falls gradually.
Assist setting "Gentle night": Gloams 80 %, 5 lives.

## Look
Top-down with a hint of depth, 1920x1080, WebGL2. Every garden is pre-rendered once into textures: albedo, normal + height,
emissive. The shader lights it: cool ambient moon, Luna's lantern glow with **soft shadows** (ray-march in a distance field of
the walls), coloured glow of each Gloam, moonflowers, dew twinkle; then bloom, vignette, faint grain, colour grade per
garden. Corridors are drawn wider than 1 tile (walls inset 15 to 20 %, rounded corners). Outside the garden's silhouette: night
landscape in the theme (never flat black). Without WebGL2: the same textures with baked light, Canvas2D (no shadows/bloom).
Palette: ink blue `#0a0f24`, moon silver `#e9efff`, dew `#bfe3ff`, warm accents per garden. HUD in the margins left and right of the maze, never over it.

## Sound
Nocturne: harp/celesta plucks, soft pads, upright-bass pulse, brushed percussion; around 92 to 112 bpm, a different key/mode and lead
instrument per garden. Layers: *calm* always; *pulse* grows with danger (0..1); *bloom* swaps to a shimmering major variation.
Collecting dew plays the next note of a scale in the current chord, so eating a row is a melody.

## Architecture (classic scripts, no modules, works from file://)
Global namespace `MW`. Load order: `platform.js, touch.js, mazes.js, sim.js, bot.js, render/*.js, audio.js, ui.js, main.js`. `mazes.js` and `sim.js` are
pure (no DOM; run in node through `vm`/`require`). Fixed step 1/120 s, rendering interpolates.

**Maze source** `MW.Mazes[i] = { id, name, theme:'hedge|glass|koi|root|orrery|moonwell', rows:[...] }`. Chars: `#` wall (also outside), `.` dew,
`o` moonflower, ` ` floor without dew, `P` start, `H` nest cell (exported as `#`), `G` gift spot (floor), `x` outside the silhouette (exported as `#`).
Max 31x21. `tests/export.mjs` writes `tests/mazes.json` for `tools/mazecheck.py`.

**Sim** `MW.Sim.create({garden:0..5, loop:0, gentle:false, seed, score, lives}) -> S`; `S.step(input)` with `input = {dir:-1|0..3 last wished direction, flit:bool pressed edge}`.
Directions: 0 right, 1 down, 2 left, 3 up. Positions in tiles; the centre of cell (c,r) is x=c, y=r. Each mover has `px,py` (previous step) for interpolation; when
crossing a tunnel |x-px| > 2: do not interpolate.
```
S.maze{w,h,rows,theme}  S.wall(c,r)  S.dew Uint8Array[w*h] 0|1 dew|2 moonflower  S.dewLeft S.dewTotal
S.player{x,y,px,py,dir,wish,moving,speed,flitT(0..1 left),flitCharges,flitMeter 0..1,bloomT s left,bloomDur,veilT,alive}
S.gloams[{id,x,y,px,py,dir,nextDir,mode:'nest|leave|wander|hunt|flee|eyes',flash:bool,speed,frozen}]
S.gift{type:'honeybell|veil|frost|honey',x,y,t}|null   S.nest{x,y,door:{x,y}}   S.phase 'ready|play|dying|clear|over'   S.phaseT  S.time
S.score S.lives S.chain S.danger 0..1 (smoothed: how close hunting Gloams are)
S.events[] drained by main every frame: {t:'dew',x,y,n} {t:'flower',x,y} {t:'bloomEnd'} {t:'unravel',x,y,id,points,chain} {t:'flit',x,y,dir} {t:'flitReady'} {t:'turn'}
 {t:'gift',type,x,y,points} {t:'giftSpawn',type,x,y} {t:'extraLife'} {t:'death',x,y,by} {t:'ready'} {t:'go'} {t:'clear'} {t:'over'} {t:'phase',mode} {t:'release',id} {t:'home',id} {t:'near',id} (escaped within 0.6 tile)
```
*Sim notes (additions to the contract):* `input.held` (optional bool): the direction is physically held right now; then it stays the wish after an automatic bend. Without it, `input.dir` counts when it *changes*, so
passing "last pressed direction" or "-1 when nothing is held" both work. Luna never stops: at a plain bend she follows it, at a T without a wish she takes the side with fewer Gloams. Turn window: 0.40 tile before
to 0.46 after a junction centre (she cuts the corner smoothly, so `x`/`y` may be off the corridor middle for a moment). Extra mode `enter` = eyes gliding from the door into the nest (draw as `eyes`). Extra fields: `S.m` (compiled maze: `next, deg, dist, tunnel, corners`),
`S.dist(x1,y1,x2,y2)` path length, `S.start`, `S.garden`, `S.loop`, `S.frostT`, `S.mode 'wander|hunt'`, `S.stats`, `gloam.nextAt{x,y}` = the junction where `nextDir` will be taken (final once `gloam.nextIn` <= 2 = corridor tiles from the last passed cell to it), `gloam.stunT`. `S.phase` starts at `ready` (event `ready`, then `go`).
`bot.js` (after sim.js): `MW.Bot.create('careful'|'greedy', seed).think(S)` returns an input.
**Renderer** `MW.Render.init(canvas) -> 'webgl2'|'2d'`, `.resize(w,h)`, `.loadGarden(S)` (may take up to ~1.5 s, called behind a transition), `.event(e,S)`,
`.draw(S|null, alpha, dt, now, {scene:'title|play|ending', reduced:bool})`. With `S=null` it draws the living title backdrop. `MW.Render.layout(S) -> {x,y,tile}` in 1920x1080 units.
**Audio** `MW.Audio.init(ctx, musicBus, sfxBus)`, `.music(id)` id = `title|garden1..6|ending|none` (crossfades, beat-synced), `.intensity(danger, bloom01, dewLeft01)`, `.event(e,S)`, `.ui('move|ok|back|error|start|gameover|score')`. No calls may throw before init.
**UI** `MW.UI` + `main.js`: DOM/CSS in `#ui` (1920x1080 layer), HUD, menus, state machine `gate > title > select/settings/scores/howto > play <> pause > clear > gameover/ending`. `window.state` exposes a small debug summary.
URL params for testing: `?skipgate=1&garden=3&bot=1&seed=5&mute=1`.
