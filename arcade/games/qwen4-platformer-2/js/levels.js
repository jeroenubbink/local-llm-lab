/* ============================================================
 * levels.js — level data for Ember & the Clockwork King.
 * Pure data + tiny generators (no DOM), so it can be validated
 * with plain node as well.
 *
 * Tile legend used in the generated grid:
 *   '#' solid   '=' one-way platform   '^' spikes   '.' empty
 *
 * Round 2 redesign (see RESEARCH.md):
 *  - every level teaches a mechanic in safety, tests it, then
 *    combines it (teach → test → twist);
 *  - branching routes: a safe upper lane with sparks vs a
 *    lower lane with hazards;
 *  - secret alcoves with a heart + spark cache, marked by
 *    sparkle particles (lv.sparkles);
 *  - 2-3 checkpoints per level, each placed before a hard part;
 *  - no enemy near the spawn; pits are honest (fall = one heart,
 *    respawn at checkpoint), never silent traps.
 * ============================================================ */
"use strict";

const Levels = (() => {

  function blank(w, h) {
    const g = [];
    for (let y = 0; y < h; y++) g.push(new Array(w).fill("."));
    return g;
  }
  function rect(g, x, y, w, h, ch) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++)
        if (j >= 0 && j < g.length && i >= 0 && i < g[0].length) g[j][i] = ch;
  }
  function row(g, y, x, ch, len) { rect(g, x, y, len, 1, ch); }
  // ground column heights: solid tiles from the bottom up
  function ground(g, heights) {
    const h = g.length;
    for (let x = 0; x < heights.length; x++) {
      const hh = heights[x];
      if (hh > 0) rect(g, x, h - hh, 1, hh, "#");
    }
  }
  // expand a compact spec "10x3,4x5" style list of [startX,endX,height]
  function heightsFrom(w, base, segments) {
    const hs = new Array(w).fill(base);
    for (const [x0, x1, h] of segments)
      for (let x = x0; x <= x1; x++) hs[x] = h;
    return hs;
  }

  /* ---------------- LEVEL 1: Rustvale Meadows ----------------
   * Teaching curve: step up → stomp on flat safe ground →
   * spike hop → shallow dip → first real pit (checkpoint before)
   * → upper plank bridge branch vs lower pit jump → secret
   * alcove → plateau combo → goal. */
  function level1() {
    const W = 80, H = 17;
    const g = blank(W, H);
    const hs = heightsFrom(W, 3, [
      [10, 16, 4], [17, 18, 2],                 // step-up plateau + dip
      [25, 27, 0], [37, 39, 0], [56, 58, 0],    // pits
      [44, 49, 4], [62, 70, 4],                 // hill + plateau
      [71, 72, 2],                              // dip before goal
    ]);
    ground(g, hs);

    // spikes sit one row above their ground (top row - 1)
    row(g, 13, 21, "^", 2);   // base ground
    row(g, 12, 45, "^", 2);   // hill
    row(g, 12, 63, "^", 2);   // plateau

    // one-way platforms: teaching steps, bridges, upper lane, secret
    row(g, 11, 31, "=", 3);   // spark perch after checkpoint 1
    row(g, 12, 34, "=", 2);   // step up to the bridge
    row(g, 10, 36, "=", 5);   // bridge over pit 37-39 (upper route)
    row(g, 7, 37, "=", 3);    // secret alcove above the bridge
    row(g, 12, 52, "=", 2);   // step to bridge 2
    row(g, 10, 55, "=", 5);   // bridge over pit 56-58 (upper route)
    row(g, 11, 74, "=", 3);   // spark perch near the goal

    const sparks = [];
    const sparkAt = (x, y) => sparks.push({ x, y });
    [[4,13],[8,13],[12,12],[14,12],[16,12],            // meadow + plateau
     [21,12],[22,12],                                   // over the spikes
     [26,12],[32,10],[35,11],                           // pit 1 + perch
     [37,9],[38,9],[39,9],                              // bridge 1 lane
     [46,12],[48,12],                                   // hill
     [53,11],[56,9],[57,9],[58,9],                      // bridge 2 lane
     [64,12],[66,12],[68,12],                           // plateau
     [75,10],[76,10]].forEach(([x, y]) => sparkAt(x, y));

    return {
      name: "1 · RUSTVALE MEADOWS",
      sub: "the old machines sleep beneath the grass",
      music: "meadow",
      dark: false,
      theme: "meadow",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 2, y: 14 },
      checkpoints: [{ x: 30, y: 14 }, { x: 51, y: 14 }, { x: 61, y: 14 }],
      goal: { x: 76, y: 14 },
      hearts: [{ x: 38, y: 6 }],          // secret alcove
      sparkles: [{ x: 38, y: 8 }],        // marks the secret
      enemies: [
        { type: "walker", x: 13, y: 12 },              // stomp lesson, flat ground
        { type: "hopper", x: 33, y: 13 },
        { type: "bat", x: 42, y: 9 },
        { type: "walker", x: 47, y: 12 },
        { type: "bat", x: 54, y: 8 },
        { type: "hopper", x: 65, y: 12 },
        { type: "walker", x: 68, y: 12 },
      ],
      platforms: [],
    };
  }

  /* ---------------- LEVEL 2: Gloam Deep ----------------
   * Cave with your own small light. Teaches: plank bridges over
   * pits, jumping spike gauntlets, drone bombs (marked), bat
   * dives (telegraphed). Upper dark lane = sparks, lower lane =
   * ground enemies. Secret alcove above the first upper lane. */
  function level2() {
    const W = 66, H = 20;
    const g = blank(W, H);
    rect(g, 0, 0, W, 3, "#");                       // ceiling
    const hs = heightsFrom(W, 3, [
      [19, 24, 4], [30, 33, 5], [36, 38, 2], [44, 49, 4],
      [9, 11, 0], [26, 28, 0], [41, 43, 0], [56, 58, 0],   // pits
    ]);
    ground(g, hs);

    // hanging rock blocks (silhouette, no gameplay overlap)
    rect(g, 8, 3, 3, 3, "#");
    rect(g, 20, 3, 4, 2, "#");
    rect(g, 35, 3, 4, 4, "#");
    rect(g, 48, 3, 3, 2, "#");
    rect(g, 54, 3, 3, 3, "#");

    // plank bridges over the pits
    row(g, 14, 9, "=", 3);
    row(g, 13, 26, "=", 3);
    row(g, 14, 41, "=", 3);
    row(g, 14, 56, "=", 3);
    // upper spark lane + secret steps
    row(g, 13, 20, "=", 4);
    row(g, 11, 24, "=", 2);
    row(g, 10, 21, "=", 3);    // secret alcove
    row(g, 12, 31, "=", 3);
    row(g, 13, 45, "=", 3);

    // floor spikes
    row(g, 16, 15, "^", 2);
    row(g, 15, 21, "^", 2);
    row(g, 14, 31, "^", 3);
    row(g, 15, 46, "^", 2);
    row(g, 16, 61, "^", 2);

    const sparks = [];
    [[5,16],[10,13],[11,13],
     [15,15],[16,15],
     [21,12],[22,12],[23,12],[25,10],
     [27,12],[28,12],
     [31,11],[32,11],[33,11],
     [37,17],
     [42,13],[43,13],
     [46,12],[47,12],
     [50,16],
     [57,13],[58,13],
     [61,15],[62,15]].forEach(([x, y]) => sparks.push({ x, y }));

    return {
      name: "2 · GLOAM DEEP",
      sub: "bring your own light — the dark eats the rest",
      music: "caves",
      dark: true,
      theme: "cave",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 2, y: 17 },
      checkpoints: [{ x: 13, y: 17 }, { x: 35, y: 17 }, { x: 52, y: 17 }],
      goal: { x: 63, y: 17 },
      hearts: [{ x: 22, y: 9 }],
      sparkles: [{ x: 22, y: 10 }],
      enemies: [
        { type: "bat", x: 7, y: 10 },
        { type: "walker", x: 20, y: 15 },
        { type: "bat", x: 24, y: 9 },
        { type: "hopper", x: 38, y: 17 },
        { type: "bat", x: 40, y: 10 },
        { type: "walker", x: 46, y: 15 },
        { type: "hopper", x: 53, y: 16 },
        { type: "drone", x: 22, y: 9 },
        { type: "drone", x: 47, y: 10 },
        { type: "drone", x: 60, y: 12 },
      ],
      platforms: [],
    };
  }

  /* ---------------- LEVEL 3: The Sky Screamer ----------------
   * Vertical climb. Two lanes (left one-way chain, right blocks +
   * sky ferry) merge at a checkpoint balcony; a second ferry
   * carries you to the summit. Bottom is a cloud sea: falling
   * costs one heart and returns you to the last checkpoint. */
  function level3() {
    const W = 30, H = 46;
    const g = blank(W, H);
    rect(g, 0, 0, 1, H, "#");                 // side walls
    rect(g, W - 1, 0, 1, H, "#");
    rect(g, 2, 42, 7, 3, "#");                // starting island

    // main climb (right-handed start)
    row(g, 39, 10, "=", 3);
    rect(g, 15, 36, 3, 2, "#");
    row(g, 33, 19, "=", 3);                   // checkpoint 1 perch

    // left lane
    row(g, 30, 8, "=", 3);
    row(g, 27, 5, "=", 3);
    row(g, 24, 7, "=", 3);
    row(g, 21, 4, "=", 3);
    row(g, 18, 7, "=", 3);

    // merge balcony
    row(g, 15, 12, "=", 6);                   // checkpoint 2

    // right lane
    row(g, 27, 18, "=", 3);
    rect(g, 22, 24, 3, 2, "#");
    row(g, 21, 18, "=", 3);
    row(g, 18, 20, "=", 3);

    // summit approach
    row(g, 9, 22, "=", 3);
    row(g, 6, 18, "=", 3);
    rect(g, 8, 4, 9, 2, "#");                 // summit island

    // secret perch above the start island
    row(g, 39, 4, "=", 3);
    row(g, 36, 2, "=", 3);

    const sparks = [];
    [[4,41],[6,41],
     [11,38],[5,38],[3,35],
     [16,35],[20,32],
     [8,29],[6,26],[8,23],[5,20],[8,17],
     [19,26],[23,23],[19,20],[21,17],
     [14,14],[16,14],
     [9,8],[17,5],
     [12,3],[13,3],[14,3]].forEach(([x, y]) => sparks.push({ x, y }));

    return {
      name: "3 · THE SKY SCREAMER",
      sub: "climb until the sky hurts",
      music: "sky",
      dark: false,
      theme: "sky",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 3, y: 42 },
      checkpoints: [{ x: 20, y: 33 }, { x: 14, y: 15 }],
      goal: { x: 12, y: 4 },
      hearts: [{ x: 3, y: 35 }],
      sparkles: [{ x: 5, y: 38 }],
      vertical: true,
      killY: 45,                              // cloud sea: fall = heart + checkpoint
      enemies: [
        { type: "drone", x: 20, y: 30 },
        { type: "drone", x: 24, y: 18 },
        { type: "drone", x: 12, y: 9 },
        { type: "bat", x: 19, y: 26 },
        { type: "bat", x: 10, y: 17 },
        { type: "bat", x: 20, y: 10 },
      ],
      platforms: [
        { x: 6, y: 30, w: 2, x2: 16, y2: 30, speed: 60 },   // sky ferry
        { x: 8, y: 12, w: 2, x2: 20, y2: 12, speed: 70 },   // upper ferry
      ],
    };
  }

  /* ---------------- LEVEL 4: The Hall of the Clockwork King -----
   * A sealed arena, wide enough to fill the screen. Refuge steps
   * and a centre platform make shockwave dodging a choice. */
  function level4() {
    const W = 30, H = 17;
    const g = blank(W, H);
    rect(g, 0, 0, W, 2, "#");                  // ceiling
    rect(g, 0, 2, 2, H - 2, "#");              // left wall
    rect(g, W - 2, 2, 2, H - 2, "#");          // right wall
    rect(g, 0, H - 3, W, 3, "#");              // floor
    // refuge steps
    rect(g, 5, H - 5, 3, 2, "#");
    rect(g, W - 8, H - 5, 3, 2, "#");
    // centre platform for dodging and core chases
    row(g, 10, 13, "=", 4);

    const sparks = [];
    [[7, 11], [18, 11], [24, 11]].forEach(([x, y]) => sparks.push({ x, y }));

    return {
      name: "4 · HALL OF THE CLOCKWORK KING",
      sub: "he winds the world too tight",
      music: "boss",
      dark: false,
      theme: "hall",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 4, y: 14 },
      checkpoints: [{ x: 14, y: 14 }],
      goal: null,                              // boss instead
      enemies: [],
      platforms: [],
      boss: true,
    };
  }

  return { all: [level1, level2, level3, level4] };
})();

if (typeof module !== "undefined") module.exports = Levels;