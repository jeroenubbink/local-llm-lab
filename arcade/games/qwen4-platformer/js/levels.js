/* ============================================================
 * levels.js — level data for Ember & the Clockwork King.
 * Pure data + tiny generators (no DOM), so it can be validated
 * with plain node as well.
 *
 * Tile legend used in the generated grid:
 *   '#' solid   '=' one-way platform   '^' spikes   '.' empty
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
   * Rolling grass over old machine ruins. Gentle introduction:
   * walk, jump gaps, stomp the rust-bugs. */
  function level1() {
    const W = 76, H = 17;
    const g = blank(W, H);
    const hs = heightsFrom(W, 3, [
      [10, 13, 4], [23, 24, 4], [38, 41, 5], [61, 64, 4],
      [20, 22, 0], [33, 35, 0], [50, 52, 0],           // pits
    ]);
    ground(g, hs);

    // one-way platforms
    row(g, 11, 15, "=", 4);
    row(g, 11, 26, "=", 4);
    row(g, 8, 27, "=", 3);
    row(g, 10, 40, "=", 3);
    row(g, 11, 45, "=", 3);
    row(g, 10, 55, "=", 4);
    row(g, 11, 66, "=", 4);
    row(g, 8, 68, "=", 3);

    // spikes on the ground
    row(g, 13, 25, "^", 2);
    row(g, 13, 46, "^", 2);
    row(g, 12, 62, "^", 2);

    const sparks = [];
    const sparkAt = (x, y) => sparks.push({ x, y });
    [[3,13],[7,13],[11,10],[16,10],[17,10],[21,11],[27,7],[28,7],[29,7],
     [34,11],[39,10],[40,9],[41,9],[46,10],[51,11],[56,9],[57,9],
     [62,9],[67,10],[69,7],[70,7],[73,13]].forEach(([x,y]) => sparkAt(x,y));

    return {
      name: "1 · RUSTVALE MEADOWS",
      sub: "the old machines sleep beneath the grass",
      music: "meadow",
      dark: false,
      theme: "meadow",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 2, y: 12 },
      checkpoints: [{ x: 39, y: 11 }],
      goal: { x: 73, y: 14 },
      enemies: [
        { type: "walker", x: 6, y: 12 }, { type: "walker", x: 16, y: 10 },
        { type: "hopper", x: 28, y: 12 }, { type: "walker", x: 31, y: 12 },
        { type: "bat", x: 34, y: 9 }, { type: "walker", x: 43, y: 12 },
        { type: "hopper", x: 48, y: 12 }, { type: "bat", x: 53, y: 8 },
        { type: "walker", x: 57, y: 12 }, { type: "walker", x: 63, y: 11 },
        { type: "hopper", x: 70, y: 12 },
      ],
      platforms: [],
    };
  }

  /* ---------------- LEVEL 2: Gloam Deep ----------------
   * A cave with almost no light: you carry a small glow.
   * Bats, spike floors, and narrow passages. */
  function level2() {
    const W = 62, H = 20;
    const g = blank(W, H);
    rect(g, 0, 0, W, 3, "#");                       // ceiling
    const hs = heightsFrom(W, 3, [
      [18, 20, 4], [30, 33, 5], [44, 46, 4],
      [12, 14, 0], [25, 27, 0], [40, 42, 0],        // pits
    ]);
    ground(g, hs);

    // hanging rock blocks
    rect(g, 8, 3, 3, 3, "#");
    rect(g, 20, 3, 4, 2, "#");
    rect(g, 35, 3, 4, 4, "#");
    rect(g, 48, 3, 3, 2, "#");
    rect(g, 54, 3, 3, 3, "#");

    // platforms
    row(g, 15, 12, "=", 3);
    row(g, 14, 16, "=", 3);
    row(g, 12, 21, "=", 3);
    row(g, 15, 25, "=", 2);
    row(g, 12, 26, "=", 3);
    row(g, 9, 30, "=", 4);
    row(g, 13, 37, "=", 3);
    row(g, 10, 43, "=", 3);
    row(g, 15, 47, "=", 3);
    row(g, 12, 52, "=", 3);

    // floor spikes
    row(g, 16, 16, "^", 2);
    row(g, 16, 22, "^", 2);
    row(g, 14, 30, "^", 3);
    row(g, 16, 37, "^", 3);
    row(g, 16, 48, "^", 2);
    row(g, 15, 55, "^", 3);

    const sparks = [];
    [[5,15],[9,14],[13,14],[17,13],[22,11],[26,11],[31,8],[32,8],[37,12],
     [38,12],[41,13],[44,9],[48,14],[50,15],[53,11],[57,14],[59,14]]
      .forEach(([x,y]) => sparks.push({ x, y }));

    return {
      name: "2 · GLOAM DEEP",
      sub: "bring your own light — the dark eats the rest",
      music: "caves",
      dark: true,
      theme: "cave",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 2, y: 15 },
      checkpoints: [{ x: 31, y: 14 }],
      goal: { x: 59, y: 17 },
      enemies: [
        { type: "walker", x: 7, y: 15 }, { type: "bat", x: 10, y: 10 },
        { type: "walker", x: 19, y: 15 }, { type: "bat", x: 23, y: 9 },
        { type: "hopper", x: 29, y: 15 }, { type: "bat", x: 33, y: 7 },
        { type: "walker", x: 38, y: 15 }, { type: "bat", x: 41, y: 10 },
        { type: "hopper", x: 45, y: 15 }, { type: "bat", x: 50, y: 9 },
        { type: "walker", x: 44, y: 15 },
      ],
      platforms: [],
    };
  }

  /* ---------------- LEVEL 3: The Sky Screamer ----------------
   * A vertical climb up a broken sky-machine. Moving platforms,
   * patrol drones, thin air. Goal at the very top. */
  function level3() {
    const W = 26, H = 46;
    const g = blank(W, H);
    rect(g, 0, 0, 1, H, "#");                 // side walls
    rect(g, W - 1, 0, 1, H, "#");
    rect(g, 0, H - 1, W, 1, "#");              // floor (bottom)

    // starting island
    rect(g, 2, 42, 5, 3, "#");
    // climb, alternating sides. jumps of <=3 tiles up.
    row(g, 39, 8, "=", 3);
    rect(g, 13, 37, 3, 2, "#");
    row(g, 34, 18, "=", 3);
    row(g, 31, 14, "=", 2);
    rect(g, 19, 28, 3, 2, "#");
    row(g, 25, 14, "=", 3);
    row(g, 22, 9, "=", 3);
    rect(g, 3, 18, 4, 2, "#");
    row(g, 15, 9, "=", 3);
    row(g, 12, 14, "=", 3);
    rect(g, 19, 9, 3, 2, "#");
    row(g, 7, 16, "=", 3);
    rect(g, 4, 4, 5, 2, "#");                  // summit island
    row(g, 5, 12, "=", 2);                      // stepping stone to summit

    const sparks = [];
    [[3,41],[4,41],[9,38],[14,36],[19,33],[14,30],[20,27],[15,24],[10,21],
     [4,17],[10,14],[15,11],[20,8],[12,4],[5,3],[6,3],[7,3]]
      .forEach(([x,y]) => sparks.push({ x, y }));

    return {
      name: "3 · THE SKY SCREAMER",
      sub: "climb until the sky hurts",
      music: "sky",
      dark: false,
      theme: "sky",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 3, y: 41 },
      checkpoints: [{ x: 4, y: 17 }, { x: 20, y: 8 }],
      goal: { x: 6, y: 4 },
      enemies: [
        { type: "drone", x: 10, y: 36 }, { type: "drone", x: 18, y: 24 },
        { type: "drone", x: 8, y: 12 }, { type: "bat", x: 16, y: 30 },
        { type: "bat", x: 12, y: 19 }, { type: "drone", x: 16, y: 7 },
      ],
      platforms: [
        { x: 8, y: 28, w: 2, x2: 16, y2: 28, speed: 60 },   // horizontal ferry
        { x: 7, y: 24, w: 2, x2: 7, y2: 15, speed: 55 },    // vertical lift
      ],
    };
  }

  /* ---------------- LEVEL 4: The Hall of the Clockwork King -----
   * A sealed arena. No door out — only through him. */
  function level4() {
    const W = 26, H = 17;
    const g = blank(W, H);
    rect(g, 0, 0, W, 2, "#");                  // ceiling
    rect(g, 0, 2, 2, H - 2, "#");              // left wall
    rect(g, W - 2, 2, 2, H - 2, "#");           // right wall
    rect(g, 0, H - 3, W, 3, "#");               // floor
    // two small refuge steps
    rect(g, 5, H - 5, 3, 2, "#");
    rect(g, W - 8, H - 5, 3, 2, "#");

    const sparks = [];
    [[7, 11], [18, 11]].forEach(([x, y]) => sparks.push({ x, y }));

    return {
      name: "4 · HALL OF THE CLOCKWORK KING",
      sub: "he winds the world too tight",
      music: "boss",
      dark: false,
      theme: "hall",
      grid: g.map(r => r.join("")),
      sparks,
      spawn: { x: 4, y: 12 },
      checkpoints: [{ x: 12, y: 13 }],
      goal: null,                              // boss instead
      enemies: [],
      platforms: [],
      boss: true,
    };
  }

  return { all: [level1, level2, level3, level4] };
})();

if (typeof module !== "undefined") module.exports = Levels;