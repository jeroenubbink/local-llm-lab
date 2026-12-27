/* EMBERLING — src/levels.js
   Four hand-laid levels, built with a small tile-authoring API so the geometry
   is exact and machine-checkable (see tools/checklevels.mjs) instead of being
   300-character ASCII rows that nobody can trust.

   Tile characters the engine understands:
     .  air                 #  solid            =  one-way platform
     x  crumbling ledge     ^  spikes           >  conveyor right
     <  conveyor left       *  background deco (no collision)
     S  spawn               X  sun shard (exit)  P  checkpoint lantern
     m  ember mote          $  cinder core (+1 life)
     g  rindback            b  sootwing         n  cinderburr
     d  foundry drone       j  glowbell         c  thumpcap (bounce pad)
     K  boss gate

   Anything with parameters (moving platforms, pistons, steam, gears, bolts,
   wind zones, water, air pockets, currents, signs) lives in level.props,
   mostly in tile units.
*/
(function (PL) {
  'use strict';

  /* ---------- authoring helpers ---------- */
  function mkLevel(w, h, meta) {
    var g = [];
    for (var y = 0; y < h; y++) { var row = []; for (var x = 0; x < w; x++) row.push('.'); g.push(row); }
    return { w: w, h: h, g: g, props: [], meta: meta };
  }
  function set(L, x, y, ch) {
    if (x >= 0 && x < L.w && y >= 0 && y < L.h) L.g[y | 0][x | 0] = ch;
    return L;
  }
  function rect(L, x, y, w, h, ch) {
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(L, x + i, y + j, ch);
    return L;
  }
  /** Solid from row `top` down to the bottom of the map. */
  function seg(L, x0, x1, top, ch) {
    for (var x = x0; x <= x1; x++) for (var y = top; y < L.h; y++) set(L, x, y, ch || '#');
    return L;
  }
  /** A slab of solid `thick` tiles starting at row `top` (leaves a pit below). */
  function slab(L, x0, x1, top, thick) { return rect(L, x0, top, x1 - x0 + 1, thick || 3, '#'); }
  function ledge(L, x, y, len) { for (var i = 0; i < len; i++) set(L, x + i, y, '='); return L; }
  function crumble(L, x, y, len) { for (var i = 0; i < len; i++) set(L, x + i, y, 'x'); return L; }
  function spikes(L, x, y, len) { for (var i = 0; i < len; i++) set(L, x + i, y, '^'); return L; }
  function conv(L, x, y, len, dir) { for (var i = 0; i < len; i++) set(L, x + i, y, dir > 0 ? '>' : '<'); return L; }
  function mote(L, x, y, n, dx, dy) {
    n = n || 1; dx = dx == null ? 1 : dx; dy = dy == null ? 0 : dy;
    for (var i = 0; i < n; i++) set(L, x + i * dx, y + i * dy, 'm');
    return L;
  }
  function arc(L, x, y, n, up) {   // a mote arc over a gap
    up = up || 2;
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0 : i / (n - 1);
      set(L, x + i, y - Math.round(Math.sin(t * Math.PI) * up), 'm');
    }
    return L;
  }
  function deco(L, x, y, n) { for (var i = 0; i < n; i++) set(L, x + i, y, '*'); return L; }
  function put(L, ch, x, y) { return set(L, x, y, ch); }
  function P(L, o) { L.props.push(o); return L; }
  /** Gear resting with its teeth just above the floor of row `floorRow`. */
  function gearOn(L, xTile, floorRow, r, spd, lift) {
    return P(L, { t: 'gear', x: xTile, cy: floorRow - (r + (lift == null ? 0 : lift)) / 16, r: r, spd: spd });
  }
  /** Gear floating with its centre at tile row yTile (hazard in the jump arc). */
  function gearAt(L, xTile, yTile, r, spd) {
    return P(L, { t: 'gear', x: xTile, cy: yTile, r: r, spd: spd });
  }

  var SIGNS = [];

  /* =====================================================================
     LEVEL 1 — MOSSGRAVE HOLLOW
     The green grave of the first forest. Teaches only run + jump (the jump
     is held for height). Two lifts, some beetles, a bed of silver.
     Prize: the Verdant Ember -> Double Jump.
     ===================================================================== */
  function level1() {
    var L = mkLevel(180, 18, {
      id: 1, name: 'MOSSGRAVE HOLLOW', theme: 'moss', song: 'l1', amb: 'pollen',
      verse: 'THE FIRST EMBER FELL INTO THE TREES',
      sub: 'THE TREES ARE STILL HOLDING IT',
      tip: 'HOLD JUMP TO GO HIGHER',
      hint: 'RUN, JUMP, AND STAY OFF THE SILVER',
      ember: { name: 'VERDANT EMBER', ability: 'DOUBLE JUMP', line: 'PIP SPLIT THE AIR IN TWO' }
    });

    // --- opening meadow: soft ground, one beetle, room to learn
    seg(L, 0, 15, 15);
    put(L, 'S', 3, 14);
    deco(L, 6, 11, 3);
    mote(L, 6, 13, 4);
    put(L, 'g', 23, 14);
    P(L, { t: 'sign', x: 8, y: 14, lines: ['THE SUNFORGE WENT DARK', 'AND BROKE INTO FOUR EMBERS.', 'TAKE YOUR SPARK AND FOLLOW THEM DOWN.'] });

    // --- first gap (3 wide), then a soft landing
    seg(L, 19, 32, 15);
    arc(L, 16, 13, 3, 2);
    mote(L, 22, 13, 3);
    put(L, 'g', 30, 14);

    // --- stepping ledges up to a lookout with a core
    ledge(L, 35, 14, 3);
    ledge(L, 40, 12, 3);
    ledge(L, 45, 10, 4);
    mote(L, 35, 12, 3);
    mote(L, 40, 10, 3);
    put(L, '$', 47, 8);
    mote(L, 45, 8, 2);

    // --- drop onto a beetle run
    seg(L, 49, 64, 15);
    put(L, 'P', 50, 14);
    deco(L, 56, 11, 4);
    put(L, 'b', 56, 10);
    mote(L, 57, 13, 4);
    put(L, 'g', 61, 14);

    // --- the silver: the floor is a bad idea, the ledges are the road
    seg(L, 67, 86, 15);
    put(L, 'P', 63, 14);            // lantern at the edge of the silver
    spikes(L, 69, 14, 12);
    ledge(L, 67, 12, 3);
    ledge(L, 73, 10, 5);
    ledge(L, 79, 12, 4);
    arc(L, 69, 13, 3, 1);
    mote(L, 74, 8, 3);
    P(L, { t: 'sign', x: 67, y: 14, lines: ['SILVER GROWS WHERE THE SUN DIED.', 'DO NOT TOUCH IT.'] });

    // --- checkpoint, then a shallow descent
    seg(L, 88, 102, 15);
    put(L, 'P', 91, 14);
    mote(L, 93, 13, 3);
    seg(L, 106, 116, 13);
    put(L, 'b', 110, 12);
    ledge(L, 102, 11, 3);
    mote(L, 103, 9, 3);

    // --- lifts over the deep green: a shuttle, two ledges, one hop each
    ledge(L, 120, 13, 2);
    P(L, { t: 'plat', x: 124, y: 13, dx: 4, dy: 0, speed: 0.017 });
    ledge(L, 131, 14, 2);
    mote(L, 119, 11, 2);
    mote(L, 125, 11, 3);
    mote(L, 131, 12, 2);
    seg(L, 133, 146, 15);
    put(L, 'P', 135, 14);
    spikes(L, 139, 14, 3);
    put(L, 'g', 144, 14);
    deco(L, 136, 11, 3);

    // --- the hollow climb: crumbling stone and a hidden core
    ledge(L, 149, 13, 3);
    crumble(L, 153, 11, 3);
    ledge(L, 157, 9, 3);
    mote(L, 153, 9, 4);
    put(L, '$', 158, 7);

    // --- the last clearing, an optional roof ledge, and the shard
    seg(L, 161, 179, 15);
    deco(L, 164, 11, 5);
    put(L, 'b', 166, 10);
    mote(L, 168, 13, 4);
    put(L, 'c', 172, 14);
    mote(L, 171, 9, 3);
    // nobody needs this one: a double jump and a look upwards is the whole
    // price, and the motes up here pay for the detour
    ledge(L, 163, 9, 4);
    mote(L, 163, 7, 4);
    put(L, '$', 166, 7);
    put(L, 'X', 175, 13);
    return L;
  }

  /* =====================================================================
     LEVEL 2 — THE COPPER FOUNDRY
     A machine city still running on memory. Conveyors, timed pistons, steam
     jets that speak first, and gears that eat the jump arc.
     Prize: the Cinder Ember -> Dash.
     ===================================================================== */
  function level2() {
    var L = mkLevel(200, 18, {
      id: 2, name: 'THE COPPER FOUNDRY', theme: 'brass', song: 'l2', amb: 'ember',
      verse: 'THE FOUNDRY STILL TURNS ON MEMORY',
      sub: 'NOBODY IS FEEDING IT ANY MORE',
      tip: 'JUMP AGAIN IN MID-AIR TO CLEAR THE WIDE GAPS',
      hint: 'EVERY MACHINE HERE KEEPS TIME. LEARN IT',
      ember: { name: 'CINDER EMBER', ability: 'DASH', line: 'PIP LEARNED TO FALL SIDEWAYS' }
    });

    // --- arrival dock and the first conveyor
    seg(L, 0, 12, 15);
    put(L, 'S', 2, 14);
    put(L, 'P', 10, 14);            // the first lantern: touch it, learn what it is
    mote(L, 5, 13, 4);
    P(L, { t: 'sign', x: 8, y: 14, lines: ['THE FOUNDRY STILL TURNS ON MEMORY.', 'STEAM SPEAKS FIRST.', 'LISTEN, THEN GO.'] });
    seg(L, 15, 24, 16);
    conv(L, 15, 15, 9, 1);
    mote(L, 16, 13, 7);
    put(L, 'd', 21, 13);

    // --- piston alley: the floor pushes you down on a beat
    seg(L, 27, 44, 15);
    conv(L, 29, 15, 6, -1);
    P(L, { t: 'piston', x: 32, y: 9, dir: 'down', dist: 5, speed: 0.075, period: 108, ph: 0, hold: 16 });
    P(L, { t: 'piston', x: 37, y: 9, dir: 'down', dist: 5, speed: 0.075, period: 108, ph: 54, hold: 16 });
    mote(L, 28, 13, 3);
    mote(L, 34, 13, 4);
    put(L, 'd', 42, 14);

    // --- steam alley: three jets, one slow cycle, wide enough to wait out
    seg(L, 47, 62, 15);
    P(L, { t: 'steam', x: 50, y: 14, dir: 'up', period: 132, on: 54, ph: 0, len: 5 });
    P(L, { t: 'steam', x: 55, y: 14, dir: 'up', period: 132, on: 54, ph: 44, len: 5 });
    P(L, { t: 'steam', x: 60, y: 14, dir: 'up', period: 132, on: 54, ph: 88, len: 5 });
    mote(L, 51, 12, 3);
    mote(L, 56, 12, 3);
    put(L, 'n', 48, 14);
    ledge(L, 52, 9, 4);
    put(L, '$', 54, 7);
    put(L, 'P', 62, 14);
    put(L, 'P', 93, 14);

    // --- gear hall: three sizes of toothed wheel to clear
    seg(L, 65, 84, 15);
    gearOn(L, 70, 15, 18, 0.016);
    gearOn(L, 76, 15, 26, -0.012);
    gearOn(L, 81, 15, 14, 0.028);
    mote(L, 66, 13, 3);
    ledge(L, 68, 12, 3);
    ledge(L, 73, 8, 4);
    mote(L, 74, 6, 3);
    P(L, { t: 'sign', x: 66, y: 14, lines: ['SOMETHING IN HERE IS', 'STILL COUNTING.'] });
    put(L, 'P', 65, 14);            // lantern before the gear hall

    // --- the lift: ride the piston up to the upper works
    slab(L, 87, 100, 15, 3);
    P(L, { t: 'piston', x: 90, y: 10, dir: 'down', dist: 5, speed: 0.055, period: 130, ph: 0, hold: 26 });
    ledge(L, 94, 11, 4);
    gearAt(L, 99, 12.2, 20, -0.016);
    mote(L, 95, 9, 4);
    put(L, 'b', 97, 8);

    // --- upper works: conveyor rafters over an open melt shaft
    slab(L, 104, 126, 11, 3);
    put(L, 'P', 106, 10);           // lantern at the top of the lift
    conv(L, 106, 11, 10, -1);
    conv(L, 118, 11, 8, 1);
    put(L, 'd', 112, 10);
    put(L, 'n', 122, 10);
    mote(L, 107, 9, 8);
    gearAt(L, 115, 8.2, 18, 0.02);

    // --- crossed steam and a moving floor
    slab(L, 130, 148, 11, 3);
    conv(L, 131, 11, 6, 1);
    P(L, { t: 'steam', x: 137, y: 10, dir: 'down', period: 150, on: 60, ph: 0, len: 5 });
    P(L, { t: 'steam', x: 142, y: 10, dir: 'up', period: 150, on: 60, ph: 75, len: 5 });
    ledge(L, 133, 6, 4);
    put(L, '$', 134, 4);
    mote(L, 138, 9, 4);
    P(L, { t: 'plat', x: 151, y: 11, dx: 6, dy: 0, dist: 6, speed: 0.022, mode: 'sine' });

    // --- final sprint to the anvil
    seg(L, 160, 182, 15);
    conv(L, 162, 15, 8, 1);
    gearOn(L, 166, 15, 22, 0.018);
    gearOn(L, 173, 15, 16, -0.03);
    put(L, 'd', 177, 14);
    mote(L, 163, 13, 6);
    put(L, 'P', 145, 10);
    put(L, 'P', 181, 14);
    P(L, { t: 'plat', x: 185, y: 13, dx: 0, dy: -3, dist: 3, speed: 0.03, mode: 'sine' });
    ledge(L, 190, 11, 5);
    put(L, 'X', 193, 10);
    mote(L, 190, 9, 4);
    return L;
  }

  /* =====================================================================
     LEVEL 3 — TIDEGlass CAVERNS
     An underground sea that breathes. Pools fill and drain with a slow tide,
     so one road is only walkable at low water and the other only at high.
     You can swim, but your breath is a clock and the glowbells are not shy.
     Prize: the Tide Ember -> Wind Step (dash refresh + glide).
     ===================================================================== */
  function level3() {
    var L = mkLevel(204, 24, {
      id: 3, name: 'TIDEGLASS CAVERNS', theme: 'tide', song: 'l3', amb: 'bubble',
      verse: 'THE SEA DOWN HERE STILL BREATHES',
      sub: 'SO YOU MUST TOO',
      tip: 'HOLD JUMP TO SWIM. FIND AIR POCKETS',
      hint: 'THE TIDE OPENS AND CLOSES THE ROAD',
      tide: { amp: 5.2, midY: 16.5, period: 1080 },
      ember: { name: 'TIDE EMBER', ability: 'WIND STEP', line: 'PIP STAYED A LITTLE LONGER IN THE AIR' }
    });

    // --- shore shelf
    seg(L, 0, 16, 15);
    put(L, 'S', 3, 14);
    mote(L, 6, 13, 4);
    P(L, { t: 'sign', x: 9, y: 14, lines: ['THE SEA HERE BREATHES.', 'SO CAN YOU.', 'AIR POCKETS ARE THE ONLY LUNGS.'] });

    // --- shallow pool, first glowbell, and a ledge above the high water line
    seg(L, 20, 36, 19);
    P(L, { t: 'pool', x: 19, y: 12, w: 18, h: 12 });
    put(L, 'j', 27, 15);
    mote(L, 22, 18, 4);
    mote(L, 29, 18, 4);
    ledge(L, 24, 12, 4);
    put(L, '$', 26, 10);

    // --- low-tide causeway: hop the silver teeth when the sea is out
    seg(L, 40, 66, 20);
    spikes(L, 44, 19, 4);
    spikes(L, 54, 19, 5);
    P(L, { t: 'pool', x: 38, y: 11, w: 30, h: 13 });
    P(L, { t: 'air', x: 47, y: 13 });
    P(L, { t: 'air', x: 59, y: 12 });
    mote(L, 41, 18, 3);
    mote(L, 49, 17, 4);
    mote(L, 61, 18, 3);
    put(L, 'j', 56, 16);
    ledge(L, 42, 14, 3);
    ledge(L, 49, 11, 4);
    ledge(L, 56, 14, 3);
    put(L, 'P', 51, 19);
    put(L, 'P', 64, 19);
    put(L, 'P', 78, 19);

    // --- the breathing shaft: a drowned stairwell you climb half-full
    seg(L, 70, 86, 20);
    P(L, { t: 'pool', x: 68, y: 8, w: 20, h: 16 });
    ledge(L, 70, 17, 3);
    ledge(L, 75, 14, 3);
    ledge(L, 80, 11, 3);
    ledge(L, 73, 8, 3);
    crumble(L, 78, 6, 3);
    mote(L, 71, 15, 3);
    mote(L, 76, 12, 3);
    mote(L, 81, 9, 3);
    put(L, '$', 84, 17);
    put(L, 'j', 78, 10);
    P(L, { t: 'air', x: 83, y: 12 });
    P(L, { t: 'current', x: 68, y: 8, w: 3, h: 12, fx: 0, fy: -0.085 });

    // --- glass bridge: thin ledges over a drowned hall. The shelves below the
    // ledges are the escape: if you miss, you land on stone, not on silver.
    slab(L, 90, 112, 22, 2);
    spikes(L, 91, 21, 21);
    ledge(L, 94, 18, 3);
    ledge(L, 99, 17, 3);
    ledge(L, 105, 18, 3);
    put(L, 'P', 88, 19);            // lantern at the bridge head
    P(L, { t: 'pool', x: 88, y: 13, w: 26, h: 11 });
    ledge(L, 92, 15, 3);
    ledge(L, 98, 13, 3);
    ledge(L, 104, 15, 3);
    mote(L, 93, 13, 3);
    mote(L, 99, 11, 3);
    put(L, 'j', 101, 17);
    P(L, { t: 'air', x: 95, y: 17 });
    P(L, { t: 'plat', x: 110, y: 14, dx: 0, dy: 5, dist: 5, speed: 0.018, mode: 'sine' });

    // --- a dry island, then the long swim
    seg(L, 118, 134, 18);
    put(L, 'P', 121, 17);
    put(L, 'P', 155, 17);
    P(L, { t: 'pool', x: 116, y: 9, w: 32, h: 15 });
    put(L, 'c', 128, 17);
    ledge(L, 130, 12, 3);
    mote(L, 122, 16, 4);
    put(L, 'j', 138, 12);
    put(L, 'j', 143, 16);
    mote(L, 138, 14, 5);
    P(L, { t: 'air', x: 136, y: 13 });
    P(L, { t: 'air', x: 145, y: 10 });
    P(L, { t: 'air', x: 140, y: 11 });
    // --- an optional dry pocket above the long swim, for anyone who surfaces
    // and looks up instead of forwards
    ledge(L, 141, 8, 3);
    mote(L, 141, 6, 3);
    put(L, '$', 143, 6);
    P(L, { t: 'current', x: 141, y: 9, w: 6, h: 15, fx: 0.10, fy: -0.02 });

    // --- the rising gallery: cracked stone, and the sea always behind you
    slab(L, 150, 170, 18, 6);
    P(L, { t: 'pool', x: 148, y: 12, w: 24, h: 12 });
    crumble(L, 152, 15, 4);
    ledge(L, 157, 13, 3);
    crumble(L, 161, 15, 4);
    mote(L, 153, 13, 4);
    mote(L, 162, 13, 4);
    put(L, 'j', 166, 14);
    put(L, '$', 168, 16);
    P(L, { t: 'air', x: 165, y: 11 });

    // --- the last pool, and the shard on its island
    seg(L, 174, 203, 18);
    P(L, { t: 'pool', x: 174, y: 14, w: 12, h: 10 });
    P(L, { t: 'plat', x: 186, y: 14, dx: 0, dy: 4, dist: 4, speed: 0.024, mode: 'sine' });
    mote(L, 176, 16, 4);
    ledge(L, 191, 13, 5);
    put(L, 'X', 195, 12);
    P(L, { t: 'air', x: 181, y: 13 });
    deco(L, 178, 12, 3);
    return L;
  }

  /* =====================================================================
     LEVEL 4 — STORMSPIRE SUMMIT
     A stair of broken slate up a storm with opinions: gust zones, a global
     crosswind, cracked stone that gives out, marked lightning columns.
     At the top of the map the arena opens, and VOLTRAX the Storm Moth is
     sitting on three of your four embers.
     ===================================================================== */
  function level4() {
    var L = mkLevel(152, 46, {
      id: 4, name: 'STORMSPIRE SUMMIT', theme: 'storm', song: 'l4', amb: 'rain',
      verse: 'SOMETHING LARGE NESTS IN THE LIGHTNING',
      sub: 'IT IS SITTING ON THREE OF YOUR FOUR EMBERS',
      tip: 'GUSTS ARRIVE IN WAVES. RIDE THEM UP',
      hint: 'TAKE THE LANTERN BEFORE THE NEST',
      wind: { amp: 0.05, period: 420 },
      ember: { name: 'STORM EMBER', ability: 'THE SUNFORGE', line: 'THE LAST EMBER WAS NEVER THE MOTH\u2019S' }
    });

    // --- foot of the spire
    seg(L, 0, 20, 43);
    put(L, 'S', 3, 42);
    mote(L, 6, 41, 4);
    put(L, 'g', 15, 42);
    P(L, { t: 'sign', x: 9, y: 42, lines: ['WIND TAKES THE CAREFUL', 'AND THE CARELESS ALIKE.'] });

    // --- first climb, with a gust that lifts you across
    ledge(L, 24, 41, 3);
    ledge(L, 29, 38, 3);
    ledge(L, 34, 35, 3);
    mote(L, 25, 39, 3);
    mote(L, 30, 36, 3);
    mote(L, 35, 33, 3);
    P(L, { t: 'wind', x: 22, y: 30, w: 16, h: 14, fx: 0.10, fy: -0.022 });

    // --- a shelf of slate, silver in the middle, checkpoint at the end
    seg(L, 38, 52, 35);
    put(L, 'b', 41, 32);
    spikes(L, 44, 34, 5);
    mote(L, 39, 33, 4);
    put(L, 'P', 18, 42);
    put(L, 'P', 50, 34);

    // --- the cracked staircase
    crumble(L, 55, 33, 3);
    ledge(L, 59, 31, 2);
    crumble(L, 62, 29, 3);
    ledge(L, 66, 27, 2);
    crumble(L, 69, 25, 3);
    mote(L, 56, 31, 3);
    mote(L, 63, 27, 3);
    mote(L, 70, 23, 3);
    put(L, '$', 66, 24);

    // --- the lightning gallery: three marked columns, rolling
    seg(L, 73, 84, 25);
    put(L, 'P', 74, 24);            // lantern before the lightning
    put(L, 'd', 76, 24);
    put(L, 'n', 81, 24);
    spikes(L, 78, 24, 3);
    P(L, { t: 'bolt', x: 88, y: 10, h: 18, period: 200, ph: 0 });
    P(L, { t: 'bolt', x: 93, y: 10, h: 18, period: 200, ph: 66 });
    P(L, { t: 'bolt', x: 98, y: 10, h: 18, period: 200, ph: 133 });
    ledge(L, 86, 25, 2);
    ledge(L, 89, 22, 3);
    ledge(L, 95, 19, 3);
    put(L, '$', 96, 16);            // only the wind and a double jump reach this
    ledge(L, 100, 22, 3);
    put(L, 'P', 101, 21);           // lantern at the top of the gallery
    mote(L, 89, 20, 3);
    mote(L, 95, 17, 3);
    mote(L, 100, 20, 2);
    P(L, { t: 'wind', x: 85, y: 12, w: 20, h: 13, fx: -0.09, fy: 0 });

    // --- the switchback: a lift, a swing, then the drop into the nest
    seg(L, 104, 114, 22);
    put(L, 'P', 106, 21);
    put(L, 'P', 109, 21);
    put(L, '$', 112, 20);
    P(L, { t: 'plat', x: 116, y: 24, dx: 0, dy: -6, dist: 6, speed: 0.021, mode: 'sine' });
    mote(L, 116, 21, 3);
    ledge(L, 120, 17, 3);
    put(L, 'P', 120, 16);           // lantern on the last ledge before the nest
    P(L, { t: 'plat', x: 124, y: 14, dx: 5, dy: 0, dist: 5, speed: 0.026, mode: 'sine' });
    mote(L, 124, 12, 4);
    put(L, 'b', 121, 15);

    // --- the nest: a wide stone floor under an open sky
    seg(L, 128, 151, 22);
    put(L, 'P', 128, 21);           // the last lantern before the moth
    ledge(L, 131, 17, 4);
    ledge(L, 137, 13, 5);
    ledge(L, 145, 17, 4);
    P(L, { t: 'boss', x: 139, y: 11, arena: { x: 128, y: 1, w: 24, h: 21 } });
    P(L, { t: 'sign', x: 125, y: 21, lines: ['SOMETHING LARGE NESTS ABOVE.', '- P'] });
    return L;
  }

  PL.levels = {
    build: [level1, level2, level3, level4],
    count: 4,
    SIGNS: SIGNS
  };
})(window.EMBERLING = window.EMBERLING || {});
