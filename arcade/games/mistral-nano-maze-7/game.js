(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const announcer = document.getElementById("announcer");
  const W = 1920, H = 1080;
  const TILE = 40, COLS = 31, ROWS = 23;
  const MAZE_X = 340, MAZE_Y = 86;
  const MAZE_W = COLS * TILE, MAZE_H = ROWS * TILE;
  const HUNTERS = LumenCore.HUNTERS;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const C = {
    white: "#f7fbff", muted: "#a9b8d4", line: "#35445f",
    cyan: "#67f7e8", pink: "#ff5cae", violet: "#a58cff",
    blue: "#78a9ff", yellow: "#ffd166", green: "#8bf0b0"
  };
  const THEMES = [
    { bg1: "#020b18", bg2: "#0b3040", floor: "#040e19", floor2: "#081b28", wall: "#17495a", wall2: "#347f88", wallBody: "#0b2530", wallDetail: "#17414b", wallSide: "#071a27", edge: "#b4fff1", accent: "#72ffe8", accent2: "#ffad66", scene: "coast", material: "metal" },
    { bg1: "#160711", bg2: "#3a1420", floor: "#130a10", floor2: "#251018", wall: "#6b3030", wall2: "#b05a3d", wallBody: "#321820", wallDetail: "#59302d", wallSide: "#2a1018", edge: "#ffd09a", accent: "#ffd166", accent2: "#ff6f61", scene: "foundry", material: "brick" },
    { bg1: "#080519", bg2: "#261044", floor: "#0b081c", floor2: "#17102e", wall: "#3b2c68", wall2: "#7655a0", wallBody: "#1d1735", wallDetail: "#3d2d5c", wallSide: "#160e2d", edge: "#e4c8ff", accent: "#b38cff", accent2: "#67d5ff", scene: "ring", material: "glass" },
    { bg1: "#03120e", bg2: "#123b2a", floor: "#06150f", floor2: "#0d2418", wall: "#28583b", wall2: "#5c8750", wallBody: "#12301f", wallDetail: "#2b4b32", wallSide: "#0b2518", edge: "#d0f5ae", accent: "#8bf0b0", accent2: "#ffcf70", scene: "forest", material: "bark" }
  ];

  function storageGet(key, fallback) {
    try { const value = localStorage.getItem(key); return value === null ? fallback : value; }
    catch (_) { return fallback; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (_) { /* private mode */ }
  }
  function announce(message) {
    announcer.textContent = message;
    canvas.setAttribute("aria-label", `LUMEN//RUN. ${message}`);
  }
  function rgba(hex, alpha) {
    const value = hex.replace("#", "");
    const n = parseInt(value.length === 3 ? value.split("").map((x) => x + x).join("") : value, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  function hash(x, y, salt = 0) {
    let n = (x * 374761393 + y * 668265263 + salt * 69069) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  const sound = new LumenAudio();
  const game = {
    state: "gesture", menuIndex: 0, settingsIndex: 0, settingsReturn: "title", levelIndex: 0, run: null,
    score: 0, highScore: Number(storageGet("lumen-run-high", "0")) || 0,
    lives: 3, dotsLeft: 0, totalDots: 0, powerTimer: 0, combo: 0,
    invulnerable: 0, dashCharge: 45, deathsThisMaze: 0,
    time: 0, map: LUMEN_DATA.levels[0], grid: [], theme: THEMES[0],
    player: null, enemies: [], phase: "ready", phaseTimer: 0,
    particles: [], floaters: [], wallLayer: null, shake: 0, flash: 0,
    victory: false, goFlash: 0, playerTrail: [], transition: 0,
    slowMo: 0, clearStage: -1, clearBonus: 0, clearBonusTarget: 0
  };
  const input = {
    keys: new Set(), movementStack: [], pad: null, padPrev: [], padActiveDirections: new Set(),
    padNavDir: null, padNextNav: 0, pointer: { x: 0, y: 0 }
  };
  const stars = Array.from({ length: 150 }, (_, i) => ({
    x: (i * 197 + 43) % W, y: (i * 83 + 29) % H,
    size: 0.7 + (i % 4) * 0.45, phase: i * 0.71
  }));

  function roundedPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath(); context.moveTo(x + r, y);
    context.lineTo(x + width - r, y); context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r); context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height); context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r); context.quadraticCurveTo(x, y, x + r, y); context.closePath();
  }
  function fillRound(x, y, width, height, radius, fill, stroke = null, lineWidth = 1) {
    roundedPath(ctx, x, y, width, height, radius); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }
  function text(value, x, y, size = 18, color = C.white, align = "left", weight = 700) {
    ctx.fillStyle = color; ctx.font = `${weight} ${size}px Lato, sans-serif`;
    ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(value, x, y);
  }
  function label(value, x, y, color = C.muted, align = "left", size = 14) {
    text(String(value).toUpperCase(), x, y, size, color, align, 700);
  }
  function panel(x, y, width, height, accent = C.cyan, alpha = 0.92) {
    fillRound(x, y, width, height, 18, `rgba(8,14,27,${alpha})`, rgba(accent, 0.55), 1.5);
    ctx.fillStyle = rgba(accent, 0.8); ctx.fillRect(x + 22, y, 62, 3);
  }

  // Paint a union, not a collection of stroked tiles. A small expansion lets
  // diagonal wall contacts join visually without covering any corridor centre.
  function paintWallUnion(context, grid, mask, pad, radius, fill) {
    context.fillStyle = fill;
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      if (mask[r][c] !== "1" || grid[r][c] !== 0) continue;
      roundedPath(context, c * TILE - pad, r * TILE - pad, TILE + pad * 2, TILE + pad * 2, radius);
      context.fill();
    }
  }

  function buildWallLayer(grid, theme, mask) {
    const layer = document.createElement("canvas");
    layer.width = MAZE_W; layer.height = MAZE_H;
    const g = layer.getContext("2d");

    // Floor: a quiet gradient with deterministic grain and tiny worn seams.
    // It is cached with the walls, so none of this texture work repeats per frame.
    const floorGradient = g.createLinearGradient(0, 0, MAZE_W, MAZE_H);
    floorGradient.addColorStop(0, theme.floor2); floorGradient.addColorStop(1, theme.floor);
    g.fillStyle = floorGradient;
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      if (mask[r][c] === "1") g.fillRect(c * TILE, r * TILE, TILE + 0.5, TILE + 0.5);
    }
    for (let i = 0; i < 1900; i += 1) {
      const x = hash(i, 21) * MAZE_W, y = hash(i, 22) * MAZE_H;
      const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
      if (mask[r]?.[c] !== "1") continue;
      g.fillStyle = rgba(hash(i, 23) > 0.5 ? theme.edge : theme.bg1, 0.025 + hash(i, 24) * 0.035);
      g.fillRect(x, y, 1 + hash(i, 25) * 2.5, 1 + hash(i, 26) * 1.5);
    }
    // Spark and Prism corridors are lit paths. Empty floor is a visibly
    // recessed, darker tile rather than an apparently missing collectible.
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      if (mask[r][c] !== "1" || grid[r][c] === 0) continue;
      const lit = grid[r][c] === 1 || grid[r][c] === 2;
      g.fillStyle = lit ? rgba(theme.floor2, 0.85) : rgba(theme.bg1, 0.58);
      g.fillRect(c * TILE + 3, r * TILE + 3, TILE - 6, TILE - 6);
      g.strokeStyle = lit ? rgba(theme.accent, 0.13) : rgba(theme.edge, 0.07);
      g.lineWidth = 1;
      roundedPath(g, c * TILE + 3, r * TILE + 3, TILE - 6, TILE - 6, 4); g.stroke();
      if (!lit) { g.fillStyle = rgba(theme.edge, 0.09); g.fillRect(c * TILE + 16, r * TILE + 19, 8, 2); }
    }
    g.lineWidth = 1;
    for (let i = 0; i < 80; i += 1) {
      const x = hash(i, 31) * MAZE_W, y = hash(i, 32) * MAZE_H;
      const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
      if (mask[r]?.[c] !== "1") continue;
      g.strokeStyle = rgba(theme.edge, 0.045); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 + hash(i, 33) * 22, y + hash(i, 34) * 3); g.stroke();
    }

    // Every sector gets its own material, painted once into the union mask.
    const mass = document.createElement("canvas");
    mass.width = MAZE_W; mass.height = MAZE_H;
    const m = mass.getContext("2d");
    paintWallUnion(m, grid, mask, 5, 7, theme.wallBody);
    m.globalCompositeOperation = "source-atop";
    const wallGradient = m.createLinearGradient(0, 0, MAZE_W, MAZE_H);
    wallGradient.addColorStop(0, rgba(theme.wallDetail, 0.42)); wallGradient.addColorStop(0.48, rgba(theme.wallBody, 0.08)); wallGradient.addColorStop(1, rgba(theme.wallDetail, 0.24));
    m.fillStyle = wallGradient; m.fillRect(0, 0, MAZE_W, MAZE_H);

    if (theme.material === "metal") {
      // Hammered steel: irregular dimples, brushed highlights and rivets.
      for (let i = 0; i < 430; i += 1) {
        const x = hash(i, 41) * MAZE_W, y = hash(i, 42) * MAZE_H, radius = 2 + hash(i, 43) * 7;
        m.strokeStyle = rgba(i % 3 ? theme.edge : theme.bg1, 0.05 + hash(i, 44) * 0.07);
        m.lineWidth = 1 + hash(i, 45) * 1.8; m.beginPath(); m.arc(x, y, radius, 0, Math.PI * 2); m.stroke();
      }
      for (let i = 0; i < 120; i += 1) {
        const x = hash(i, 48) * MAZE_W, y = hash(i, 49) * MAZE_H, length = 18 + hash(i, 50) * 65;
        m.strokeStyle = rgba(i % 2 ? theme.edge : theme.bg1, 0.04 + hash(i, 51) * 0.06); m.lineWidth = 1;
        m.beginPath(); m.moveTo(x, y); m.lineTo(x + length, y - length * 0.22); m.stroke();
      }
      for (let i = 0; i < 36; i += 1) {
        const x = hash(i, 46) * MAZE_W, y = hash(i, 47) * MAZE_H;
        m.fillStyle = rgba(theme.edge, 0.28); m.beginPath(); m.arc(x, y, 2.5, 0, Math.PI * 2); m.fill();
        m.fillStyle = rgba("#ffffff", 0.32); m.beginPath(); m.arc(x - 0.6, y - 0.7, 0.9, 0, Math.PI * 2); m.fill();
      }
    } else if (theme.material === "brick") {
      // Hand-laid brick with staggered mortar and a little plaster grain.
      for (let y = 0, row = 0; y < MAZE_H; y += 24, row += 1) {
        for (let x = row % 2 ? -24 : 0; x < MAZE_W; x += 48) {
          m.fillStyle = rgba(row % 3 ? theme.wallDetail : theme.wallBody, 0.08 + hash(row, x + 90) * 0.07);
          m.fillRect(x + 2, y + 2, 44, 20);
        }
      }
      m.lineWidth = 2; m.strokeStyle = rgba(theme.bg1, 0.38);
      for (let y = 12, row = 0; y < MAZE_H; y += 24, row += 1) {
        m.beginPath(); m.moveTo(0, y); m.lineTo(MAZE_W, y); m.stroke();
        for (let x = row % 2 ? 24 : 0; x < MAZE_W; x += 48) { m.beginPath(); m.moveTo(x, y - 24); m.lineTo(x, y); m.stroke(); }
      }
      for (let i = 0; i < 520; i += 1) {
        m.fillStyle = rgba(i % 2 ? theme.edge : theme.bg1, 0.02 + hash(i, 51) * 0.03);
        m.fillRect(hash(i, 52) * MAZE_W, hash(i, 53) * MAZE_H, 1 + hash(i, 54) * 3, 1 + hash(i, 55) * 2);
      }
    } else if (theme.material === "glass") {
      // Violet glass with long reflections and sparse brass inlays.
      for (let i = 0; i < 115; i += 1) {
        const x = hash(i, 61) * MAZE_W, y = hash(i, 62) * MAZE_H, length = 35 + hash(i, 63) * 150;
        m.strokeStyle = rgba(i % 4 ? theme.edge : "#ffffff", 0.06 + hash(i, 64) * 0.08); m.lineWidth = 1 + hash(i, 65) * 3;
        m.beginPath(); m.moveTo(x, y); m.lineTo(x + length * 0.55, y - length); m.stroke();
      }
      m.strokeStyle = rgba("#e7c77e", 0.28); m.lineWidth = 2;
      for (let y = 34; y < MAZE_H; y += 92) { m.beginPath(); m.moveTo(0, y); m.lineTo(MAZE_W, y + 18); m.stroke(); }
      for (let i = 0; i < 70; i += 1) { m.fillStyle = rgba("#f5d58a", 0.18); m.beginPath(); m.arc(hash(i, 66) * MAZE_W, hash(i, 67) * MAZE_H, 1.8, 0, Math.PI * 2); m.fill(); }
    } else {
      // Moss and bark: wandering grain, dark fissures and soft green patches.
      for (let i = 0; i < 180; i += 1) {
        const x = hash(i, 71) * MAZE_W, y = hash(i, 72) * MAZE_H, length = 18 + hash(i, 73) * 70;
        m.strokeStyle = rgba(i % 3 ? theme.bg1 : theme.edge, 0.08 + hash(i, 74) * 0.08); m.lineWidth = 1 + hash(i, 75) * 2;
        m.beginPath(); m.moveTo(x, y); m.bezierCurveTo(x + 5, y + length * 0.3, x - 5, y + length * 0.7, x + 2, y + length); m.stroke();
      }
      for (let i = 0; i < 260; i += 1) { m.fillStyle = rgba(theme.edge, 0.04 + hash(i, 76) * 0.06); m.beginPath(); m.arc(hash(i, 77) * MAZE_W, hash(i, 78) * MAZE_H, 2 + hash(i, 79) * 5, 0, Math.PI * 2); m.fill(); }
    }
    m.globalCompositeOperation = "source-over";

    // A larger rounded union behind the material forms the rim.  No internal
    // tile strokes are used, so connected walls read as one solid object.
    const rim = document.createElement("canvas");
    rim.width = MAZE_W; rim.height = MAZE_H;
    const o = rim.getContext("2d");
    const rimGradient = o.createLinearGradient(0, 0, MAZE_W, MAZE_H);
    rimGradient.addColorStop(0, rgba("#ffffff", 1)); rimGradient.addColorStop(0.42, rgba(theme.edge, 1)); rimGradient.addColorStop(1, rgba(theme.edge, 1));
    paintWallUnion(o, grid, mask, 7, 9, rimGradient);

    // Extrude a dark lower face beneath the lit cap. The side is drawn before
    // the cap, leaving a few pixels visible along downward-facing edges; this
    // is geometry, not another outline around every tile.
    const side = document.createElement("canvas");
    side.width = MAZE_W; side.height = MAZE_H;
    const s = side.getContext("2d");
    const sideGradient = s.createLinearGradient(0, 0, 0, MAZE_H);
    sideGradient.addColorStop(0, theme.wallSide); sideGradient.addColorStop(1, theme.bg1);
    paintWallUnion(s, grid, mask, 5, 7, sideGradient);

    // A separate soft floor shadow sits below both the side and the cap.
    g.save(); g.shadowColor = rgba(theme.bg1, 0.9); g.shadowBlur = 26; g.shadowOffsetY = 14;
    g.globalAlpha = 0.72; g.drawImage(mass, 0, 0); g.restore();
    g.drawImage(side, 0, 11);
    g.globalAlpha = 0.9; g.drawImage(rim, 0, 0); g.globalAlpha = 1; g.drawImage(mass, 0, 0);

    // Continuous lit top runs and dark lower lips suggest real height.
    const aboveOpen = (r, c) => r === 0 || mask[r - 1][c] !== "1" || grid[r - 1][c] !== 0;
    const belowOpen = (r, c) => r === ROWS - 1 || mask[r + 1][c] !== "1" || grid[r + 1][c] !== 0;
    g.save(); g.lineCap = "round";
    for (let r = 0; r < ROWS; r += 1) {
      let c = 0;
      while (c < COLS) {
        const openAbove = aboveOpen(r, c);
        if (mask[r][c] !== "1" || grid[r][c] !== 0 || !openAbove) { c += 1; continue; }
        const start = c;
        while (c < COLS && mask[r][c] === "1" && grid[r][c] === 0 && aboveOpen(r, c)) c += 1;
        const x = start * TILE + 4, width = (c - start) * TILE - 8, y = r * TILE - 5;
        g.strokeStyle = rgba(theme.edge, 0.9); g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + width, y); g.stroke();
        g.strokeStyle = rgba("#ffffff", 0.42); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 3, y - 1); g.lineTo(x + width - 3, y - 1); g.stroke();
        g.strokeStyle = rgba(theme.edge, 0.12); g.lineWidth = 7; g.beginPath(); g.moveTo(x, y + 5); g.lineTo(x + width, y + 5); g.stroke();
      }
      c = 0;
      while (c < COLS) {
        const openBelow = belowOpen(r, c);
        if (mask[r][c] !== "1" || grid[r][c] !== 0 || !openBelow) { c += 1; continue; }
        const start = c;
        while (c < COLS && mask[r][c] === "1" && grid[r][c] === 0 && belowOpen(r, c)) c += 1;
        const x = start * TILE + 5, width = (c - start) * TILE - 10, y = (r + 1) * TILE + 5;
        g.strokeStyle = rgba(theme.bg1, 0.95); g.lineWidth = 7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + width, y); g.stroke();
        g.strokeStyle = rgba(theme.wallDetail, 0.32); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + width, y - 7); g.stroke();
      }
    }
    g.restore();
    return layer;
  }

  function prepareLevel(index, options = {}) {
    game.levelIndex = index;
    game.map = LUMEN_DATA.levels[index];
    game.theme = THEMES[index] || THEMES[0];
    game.run = new LumenCore.Run(index, options);
    game.grid = game.run.grid;
    game.player = game.run.player;
    game.enemies = game.run.enemies;
    game.wallLayer = buildWallLayer(game.grid, game.theme, game.map.silhouette);
    game.particles = []; game.floaters = []; game.playerTrail = [];
    game.shake = 0; game.flash = 0; game.goFlash = 0;
    game.slowMo = 0; game.clearStage = -1; game.clearBonus = 0; game.clearBonusTarget = 0;
    syncRun();
  }
  function syncRun() {
    if (!game.run) return;
    const r = game.run;
    game.levelIndex = r.levelIndex; game.map = r.level; game.grid = r.grid;
    game.player = r.player; game.enemies = r.enemies; game.score = r.score;
    game.lives = r.lives; game.dotsLeft = r.dotsLeft; game.totalDots = r.totalDots;
    game.powerTimer = r.powerTimer; game.combo = r.combo; game.invulnerable = r.invulnerable;
    game.dashCharge = r.dashCharge; game.deathsThisMaze = r.deathsThisMaze;
    game.phase = r.state; game.phaseTimer = r.phaseTimer;
  }
  function startRun() {
    game.score = 0; game.lives = 3; game.victory = false; game.menuIndex = 0;
    prepareLevel(0, { seed: (Date.now() & 0xffffffff) >>> 0 });
    game.state = "playing"; game.transition = 1;
    sound.sfx("start");
    announce(`Run started. Sector 1, ${game.map.name}. Collect every spark.`);
  }
  function quitToTitle() {
    game.state = "title"; game.menuIndex = 0; game.settingsReturn = "title"; game.transition = 0.7;
    sound.sfx("menu"); announce("Title screen. Choose Start Run, How to Play, or Settings.");
  }
  function pauseGame() {
    if (game.state !== "playing") return;
    game.state = "paused"; game.menuIndex = 0; sound.sfx("pause");
    announce("Paused. Resume, restart run, settings, or quit to title.");
  }
  function resumeGame() {
    if (game.state !== "paused") return;
    game.state = "playing"; game.menuIndex = 0; sound.sfx("menu"); announce("Resumed.");
  }
  function endRun(victory) {
    game.state = "gameover"; game.victory = victory; game.menuIndex = 0; game.transition = 1;
    game.highScore = Math.max(game.highScore, game.score); storageSet("lumen-run-high", game.highScore);
    sound.sfx(victory ? "ending" : "over");
    announce(victory ? `All four sectors clear. Final score ${game.score}.` : `Run over. Final score ${game.score}.`);
  }
  function useDash() {
    if (game.state !== "playing" || !game.run) return;
    if (game.run.useDash()) sound.sfx("dash");
    else if (game.run.dashCharge < 100) announce(`Dash charging: ${Math.floor(game.run.dashCharge)} percent.`);
  }
  function handleConfirm() {
    if (game.state === "gesture") {
      sound.unlock();
      announce("Press any key or click to enable sound, then use the controller.");
      return;
    }
    if (game.state === "title") {
      if (game.menuIndex === 0) startRun();
      else if (game.menuIndex === 1) { game.state = "howto"; sound.sfx("menu"); announce("Field manual. Press B or Escape to return."); }
      else { game.state = "settings"; game.settingsIndex = 0; game.settingsReturn = "title"; sound.sfx("menu"); }
    } else if (game.state === "howto") quitToTitle();
    else if (game.state === "settings") {
      if (game.settingsIndex === 0) sound.adjustMusic(0.1);
      else if (game.settingsIndex === 1) sound.adjustEffects(0.1);
      else if (game.settingsIndex === 2) sound.toggle();
      else closeSettings();
    } else if (game.state === "paused") {
      if (game.menuIndex === 0) resumeGame();
      else if (game.menuIndex === 1) startRun();
      else if (game.menuIndex === 2) { game.state = "settings"; game.settingsIndex = 0; game.settingsReturn = "paused"; }
      else quitToTitle();
    } else if (game.state === "gameover") {
      if (game.menuIndex === 0) startRun(); else quitToTitle();
    } else if (game.state === "playing" && game.run && (game.run.state === "ready" || game.run.state === "clear")) {
      game.run.phaseTimer = Math.min(game.run.phaseTimer, 0.12);
    }
  }
  function closeSettings() {
    if (game.settingsReturn === "paused" && game.run) {
      game.state = "paused"; game.menuIndex = 2; game.transition = 0.3;
      sound.sfx("menu"); announce("Paused. Resume, restart run, settings, or quit to title.");
    } else quitToTitle();
  }
  function handleBack() {
    if (game.state === "howto" || game.state === "gameover") quitToTitle();
    else if (game.state === "settings") closeSettings();
    else if (game.state === "paused") resumeGame();
  }
  function handlePause() {
    if (game.state === "playing") pauseGame();
    else if (game.state === "paused") resumeGame();
  }
  function menuDirection(direction) {
    if (game.state === "title") {
      if (direction === "up" || direction === "down") {
        game.menuIndex = (game.menuIndex + (direction === "down" ? 1 : 2)) % 3; sound.sfx("menu");
      }
    } else if (game.state === "settings") {
      if (direction === "up" || direction === "down") {
        game.settingsIndex = (game.settingsIndex + (direction === "down" ? 1 : 3)) % 4; sound.sfx("menu");
      } else if (game.settingsIndex === 0) sound.adjustMusic(direction === "right" ? 0.1 : -0.1);
      else if (game.settingsIndex === 1) sound.adjustEffects(direction === "right" ? 0.1 : -0.1);
      else if (game.settingsIndex === 2 && direction === "left") sound.toggle();
    } else if (game.state === "paused" || game.state === "gameover") {
      if (direction === "up" || direction === "down") {
        const count = game.state === "paused" ? 4 : 2;
        game.menuIndex = (game.menuIndex + (direction === "down" ? 1 : count - 1)) % count; sound.sfx("menu");
      }
    }
  }

  function keyDirection(code) {
    if (["ArrowUp", "KeyW"].includes(code)) return "up";
    if (["ArrowDown", "KeyS"].includes(code)) return "down";
    if (["ArrowLeft", "KeyA"].includes(code)) return "left";
    if (["ArrowRight", "KeyD"].includes(code)) return "right";
    return null;
  }
  function keyboardDirection() {
    for (let i = input.movementStack.length - 1; i >= 0; i -= 1) {
      const code = input.movementStack[i];
      if (input.keys.has(code)) return keyDirection(code);
    }
    return null;
  }
  function padDirection(pad) {
    if (!pad) return null;
    const button = (index) => !!pad.buttons[index]?.pressed;
    if (button(12)) return "up";
    if (button(13)) return "down";
    if (button(14)) return "left";
    if (button(15)) return "right";
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    if (Math.hypot(x, y) < 0.45) return null;
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "up" : "down");
  }
  function padActiveDirections(pad) {
    const active = new Set();
    const button = (index) => !!pad.buttons[index]?.pressed;
    if (button(12)) active.add("up");
    if (button(13)) active.add("down");
    if (button(14)) active.add("left");
    if (button(15)) active.add("right");
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    if (Math.hypot(x, y) >= 0.45) {
      if (Math.abs(x) > Math.abs(y)) active.add(x < 0 ? "left" : "right");
      else active.add(y < 0 ? "up" : "down");
    }
    return active;
  }
  function moveDirection() { return keyboardDirection() || padDirection(input.pad); }
  function pollGamepad() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) { pads = []; }
    const pad = Array.from(pads || []).find((candidate) => candidate && candidate.connected !== false) || null;
    input.pad = pad;
    if (!pad) { input.padPrev = []; input.padNavDir = null; input.padActiveDirections = new Set(); return; }
    const pressed = (index) => !!pad.buttons[index]?.pressed;
    if (game.state !== "gesture") {
      [[0, handleConfirm], [1, handleBack], [9, handlePause]].forEach(([index, action]) => {
        if (pressed(index) && !input.padPrev[index]) action();
      });
      if (pressed(2) && !input.padPrev[2] && game.state === "playing") useDash();
    } else if (pressed(0) && !input.padPrev[0]) {
      // Polling is not an audio user gesture.  Stay on the explicit gesture
      // screen until a real keyboard or pointer event unlocks the context.
      announce("Controller connected. Press Enter or click once to enable audio.");
    }
    const now = performance.now() / 1000, direction = padDirection(pad);
    const activeDirections = padActiveDirections(pad);
    const directionPressed = !!direction && !input.padActiveDirections.has(direction);
    if (direction !== input.padNavDir) {
      input.padNavDir = direction; input.padNextNav = now + 0.42;
      if (directionPressed && game.state === "playing" && game.run) game.run.tapDirection(direction);
      if (direction && game.state !== "playing" && game.state !== "gesture") menuDirection(direction);
    } else if (direction && game.state !== "playing" && game.state !== "gesture" && now >= input.padNextNav) {
      menuDirection(direction); input.padNextNav = now + 0.16;
    }
    input.padActiveDirections = activeDirections;
    input.padPrev = Array.from({ length: pad.buttons.length }, (_, index) => pressed(index));
  }

  function screenPosition(entity, xOffset = 0) {
    if (!game.run) return { x: MAZE_X, y: MAZE_Y };
    const alpha = game.run.accumulator / LumenCore.FIXED_STEP;
    const p = game.run.renderPosition(entity, alpha);
    return { x: MAZE_X + (p.x + 0.5 + xOffset) * TILE, y: MAZE_Y + (p.y + 0.5) * TILE };
  }
  function addParticles(x, y, color, count = 12, force = 90) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2, speed = force * (0.35 + Math.random() * 0.65);
      game.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.45, maxLife: 0.9, color, size: 2 + Math.random() * 4 });
    }
  }
  function addFloater(value, x, y, color = C.cyan, life = 1.1) { game.floaters.push({ value, x, y, life, color }); }

  function handleRunEvents(events) {
    for (const event of events) {
      if (event.type === "dot") {
        sound.sfx("dot");
        const p = screenPosition(game.run.player); addParticles(p.x, p.y, game.theme.accent, 3, 45);
        addFloater("+10", p.x, p.y - 20, game.theme.accent, 0.72);
      } else if (event.type === "power") {
        sound.sfx("power"); game.flash = 0.35;
        const p = screenPosition(game.run.player); addParticles(p.x, p.y, game.theme.accent, 28, 150);
        addFloater("PRISM // HUNTERS FLEE", p.x, p.y - 28, game.theme.accent);
        announce(`Prism active for ${game.run.powerDuration.toFixed(1)} seconds.`);
      } else if (event.type === "powerEnd") announce("Prism faded. Hunters are recovering; keep moving.");
      else if (event.type === "eat") {
        sound.sfx("eat", { combo: event.combo }); game.shake = 8;
        const enemy = game.run.enemies.find((e) => e.index === HUNTERS.findIndex((h) => h.name === event.hunter));
        if (enemy) { const p = screenPosition(enemy); addParticles(p.x, p.y, C.blue, 24, 160); addFloater(`+${event.points}  x${event.combo}`, p.x, p.y - 24, C.blue); }
        announce(`${event.hunter} absorbed. Combo ${event.combo}.`);
      } else if (event.type === "hit") {
        sound.sfx("hit"); game.shake = 22; game.slowMo = 0.55;
        const p = screenPosition(game.run.player); addParticles(p.x, p.y, C.pink, 36, 190);
        announce(`Signal lost. ${event.lives} lives remaining. Mercy slows hunters.`);
      } else if (event.type === "life") { sound.sfx("life"); announce(`Extra life earned. ${event.lives} lives.`); }
      else if (event.type === "dash") {
        const p = screenPosition(game.run.player); addParticles(p.x, p.y, C.white, 18, 130); game.shake = 4;
      } else if (event.type === "release") sound.sfx("release");
      else if (event.type === "clear") {
        sound.sfx("clear"); game.shake = 6; game.flash = 0.5; game.clearStage = -1;
        game.clearBonusTarget = event.bonus; game.clearBonus = 0;
        const p = screenPosition(game.run.player); addParticles(p.x, p.y, game.theme.accent, 42, 190);
        addFloater(`SECTOR BONUS +${event.bonus}`, p.x, p.y - 32, C.yellow);
        announce(`Sector ${event.level} clear. Bonus ${event.bonus}.`);
      } else if (event.type === "levelClear") {
        const carry = { score: event.score, lives: event.lives, nextLifeScore: event.nextLifeScore, seed: (Date.now() & 0xffffffff) >>> 0 };
        prepareLevel(game.run.levelIndex + 1, carry); game.state = "playing"; game.transition = 1;
        sound.sfx("start"); announce(`Sector ${game.run.levelIndex + 1}, ${game.map.name}. Go.`);
      } else if (event.type === "victory") endRun(true);
      else if (event.type === "gameover") endRun(false);
      else if (event.type === "go") { game.goFlash = 1; sound.sfx("start"); }
      else if (event.type === "reset") announce("Back in the circuit. Grace active; hunters are returning home.");
    }
  }
  function dangerLevel() {
    if (!game.run) return 0;
    const pp = game.run.position(game.run.player);
    let nearest = Infinity;
    for (const enemy of game.run.enemies) {
      if (enemy.state !== "active") continue;
      nearest = Math.min(nearest, LumenCore.distanceBetween(game.run.position(enemy), pp, game.run.cols));
    }
    return clamp(1 - nearest / 8, 0, 1);
  }
  function updateGame(dt) {
    if (!game.run || game.state !== "playing") return;
    const timeScale = game.slowMo > 0 ? 0.32 : 1;
    game.slowMo = Math.max(0, game.slowMo - dt);
    game.run.update(dt * timeScale, moveDirection());
    syncRun();
    const p = screenPosition(game.run.player);
    game.playerTrail.unshift({ x: p.x, y: p.y, life: 0.42 });
    if (game.playerTrail.length > 14) game.playerTrail.pop();
    handleRunEvents(game.run.drainEvents()); syncRun();
  }
  function updateEffects(dt) {
    game.particles.forEach((particle) => {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.vx *= 0.985; particle.vy *= 0.985; particle.life -= dt;
    });
    game.particles = game.particles.filter((particle) => particle.life > 0);
    game.floaters.forEach((floater) => { floater.y -= 32 * dt; floater.life -= dt; });
    game.floaters = game.floaters.filter((floater) => floater.life > 0);
    game.playerTrail.forEach((p) => { p.life -= dt; });
    game.playerTrail = game.playerTrail.filter((p) => p.life > 0);
    game.shake = Math.max(0, game.shake - dt * 30); game.flash = Math.max(0, game.flash - dt);
    game.goFlash = Math.max(0, game.goFlash - dt * 1.8); game.transition = Math.max(0, game.transition - dt * 1.8);
    if (game.phase === "clear" && game.run) {
      const bonusTarget = game.clearBonusTarget || 500 * (game.levelIndex + 1);
      game.clearBonus = Math.min(bonusTarget, Math.floor(bonusTarget * clamp((2.2 - game.phaseTimer) / 0.9, 0, 1)));
      const stage = game.phaseTimer > 1.45 ? 0 : game.phaseTimer > 0.7 ? 1 : 2;
      if (stage !== game.clearStage) {
        game.clearStage = stage;
        const p = screenPosition(game.run.player);
        addParticles(p.x, p.y, stage === 2 ? C.yellow : game.theme.accent, 18 + stage * 8, 120 + stage * 30);
      }
    }
  }

  function drawBackdrop(theme = game.theme) {
    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, theme.bg1); gradient.addColorStop(0.55, theme.bg2); gradient.addColorStop(1, theme.bg1);
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (theme.scene === "coast") {
      // A solar coast: a low sun, cloud bands, layered surf and tiny sails.
      const sun = ctx.createRadialGradient(1450, 180, 10, 1450, 180, 210);
      sun.addColorStop(0, rgba(theme.accent2, 0.48)); sun.addColorStop(1, rgba(theme.accent2, 0));
      ctx.fillStyle = sun; ctx.fillRect(1390, -40, 480, 480);
      ctx.fillStyle = rgba(theme.accent2, 0.55); ctx.beginPath(); ctx.arc(1450, 180,  60, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(theme.accent2, 0.22); ctx.lineWidth = 3;
      for (let i = 0; i < 12; i += 1) {
        const a = i * Math.PI / 6 + game.time * 0.015;
        ctx.beginPath(); ctx.moveTo(1450 + Math.cos(a) * 82, 180 + Math.sin(a) * 82); ctx.lineTo(1450 + Math.cos(a) * 112, 180 + Math.sin(a) * 112); ctx.stroke();
      }
      ctx.fillStyle = rgba(theme.edge, 0.12);
      for (let i = 0; i < 7; i += 1) { ctx.beginPath(); ctx.ellipse(120 + i * 285, 130 + (i % 3) * 65, 105, 15, -0.08, 0, Math.PI * 2); ctx.fill(); }
      for (let i = 0; i < 5; i += 1) {
        const y = 790 + i *  60, drift = Math.sin(game.time * 0.35 + i) * 18;
        ctx.strokeStyle = rgba(i % 2 ? theme.accent : theme.edge, 0.2 + i * 0.035); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-40, y); ctx.bezierCurveTo(350, y - 55 + drift, 670, y + 55, 1040, y); ctx.bezierCurveTo(1370, y - 45, 1630, y + 40, 1970, y - 10); ctx.stroke();
      }
      [270, 1650].forEach((x, i) => {
        ctx.fillStyle = rgba(theme.accent2, 0.24); ctx.beginPath(); ctx.moveTo(x, 760); ctx.lineTo(x, 675); ctx.lineTo(x + (i ? -42 : 42), 760); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(theme.edge, 0.3); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 662); ctx.lineTo(x, 780); ctx.stroke();
      });
    } else if (theme.scene === "foundry") {
      // Ember foundry: furnace light, chimney stacks and rising sparks make
      // the house sector unmistakably warmer than the violet observatory.
      const furnace = ctx.createRadialGradient(960, 920, 20, 960, 920, 720);
      furnace.addColorStop(0, rgba(theme.accent2, 0.38)); furnace.addColorStop(0.45, rgba(theme.accent, 0.12)); furnace.addColorStop(1, rgba(theme.accent2, 0));
      ctx.fillStyle = furnace; ctx.fillRect(160, 250, 1600, 830);
      for (let layer = 0; layer < 2; layer += 1) for (let i = 0; i < 15; i += 1) {
        const h = 120 + hash(i, layer + 12) * (layer ? 300 : 190), x = i * 142 - 60 + layer * 35, y = H - h;
        ctx.fillStyle = rgba(layer ? theme.wall2 : theme.wall, layer ? 0.62 : 0.42); ctx.fillRect(x, y, 104, h);
        ctx.fillStyle = rgba(theme.bg1, 0.65); ctx.fillRect(x + 14, y - 28, 22, 30); ctx.fillRect(x + 68, y - 42, 18, 44);
        for (let wy = y + 24; wy < H - 20; wy += 34) for (let wx = x + 17; wx < x + 92; wx += 27) {
          if (hash(wx, wy, 17) > 0.42) { ctx.fillStyle = rgba(theme.accent, 0.42); ctx.fillRect(wx, wy, 9, 12); }
        }
      }
      [70, 1660].forEach((x) => {
        ctx.fillStyle = rgba(theme.wallSide, 0.95); ctx.fillRect(x, 650, 190, 360);
        ctx.fillStyle = rgba(theme.accent2, 0.3); ctx.fillRect(x + 28, 730, 134, 280);
        ctx.fillStyle = rgba(theme.bg1, 0.9); roundedPath(ctx, x + 42, 770, 106, 240, 48); ctx.fill();
        ctx.fillStyle = rgba(theme.accent, 0.25); ctx.fillRect(x + 58, 930, 74, 80);
      });
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 42; i += 1) {
        const x = hash(i, 91) * W, y = H - ((hash(i, 92) * H + game.time * (18 + hash(i, 93) * 32)) % H);
        ctx.fillStyle = rgba(i % 3 ? theme.accent : theme.accent2, 0.22 + hash(i, 94) * 0.35);
        ctx.beginPath(); ctx.arc(x, y, 1.5 + hash(i, 95) * 2.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    } else if (theme.scene === "ring") {
      // An eventide observatory: an eclipse and slowly orbiting moons.
      const eclipse = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 560);
      eclipse.addColorStop(0, rgba(theme.accent2, 0.16)); eclipse.addColorStop(0.45, rgba(theme.accent, 0.07)); eclipse.addColorStop(1, rgba(theme.accent, 0));
      ctx.fillStyle = eclipse; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(game.time * 0.025);
      for (let i = 0; i < 6; i += 1) {
        ctx.strokeStyle = rgba(i % 2 ? theme.accent2 : theme.accent, 0.2 + i * 0.025); ctx.lineWidth = i === 2 ? 5 : 2;
        ctx.beginPath(); ctx.ellipse(0, 0, 270 + i * 125, 150 + i *  70, i * 0.17, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = rgba(theme.bg1, 0.88); ctx.beginPath(); ctx.arc(W / 2, H / 2, 142, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(theme.accent2, 0.7); ctx.lineWidth = 4; ctx.shadowColor = theme.accent2; ctx.shadowBlur = 28;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 148, Math.PI * 0.15, Math.PI * 1.35); ctx.stroke(); ctx.shadowBlur = 0;
      for (let i = 0; i < 5; i += 1) { const a = game.time * (0.08 + i * 0.01) + i * 1.3; ctx.fillStyle = rgba(theme.accent2, 0.7); ctx.beginPath(); ctx.arc(W / 2 + Math.cos(a) * (300 + i * 100), H / 2 + Math.sin(a) * (170 + i * 55), 4 + i, 0, Math.PI * 2); ctx.fill(); }
    } else {
      // Crescent forest: aurora ribbons, a crescent moon and fireflies.
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 4; i += 1) {
        ctx.strokeStyle = rgba(i % 2 ? theme.accent2 : theme.accent, 0.12 + i * 0.025); ctx.lineWidth = 24 - i * 4;
        ctx.beginPath(); ctx.moveTo(-100, 220 + i * 75); ctx.bezierCurveTo(450, 40 + i * 80 + Math.sin(game.time * 0.2 + i) * 35, 1250, 420 - i * 50, 2020, 150 + i * 90); ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = rgba(theme.accent2, 0.65); ctx.beginPath(); ctx.arc(1650, 180,  70, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = theme.bg1; ctx.beginPath(); ctx.arc(1680, 155, 62, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 30; i += 1) {
        const x = i * 71 - 30, h = 100 + hash(i, 4) * 240;
        ctx.fillStyle = rgba(i % 3 ? theme.wall : theme.wall2, 0.7); ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x +  40, H - h); ctx.lineTo(x + 80, H); ctx.closePath(); ctx.fill();
      }
      for (let i = 0; i < 22; i += 1) { const x = 50 + hash(i, 8) * 1820, y = 260 + hash(i, 9) * 650; ctx.fillStyle = rgba(theme.accent2, 0.25 + Math.sin(game.time * 2 + i) * 0.12); ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    stars.forEach((star) => {
      const alpha = 0.16 + (Math.sin(game.time * 1.4 + star.phase) + 1) * 0.13;
      ctx.fillStyle = rgba(theme.edge, alpha); ctx.beginPath(); ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2); ctx.fill();
    });
    const vignette = ctx.createRadialGradient(W / 2, H / 2, 250, W / 2, H / 2, 1100);
    vignette.addColorStop(0, "rgba(0,0,0,0)"); vignette.addColorStop(1, "rgba(0,0,0,.55)");
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  }

  function drawLumen(x, y, scale = 1, alpha = 1, direction = null) {
    const theme = game.theme;
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.globalAlpha = alpha;
    const bob = Math.sin(game.time * 6) * 0.045;
    const turn = game.run && game.run.player && game.run.player.turning ? 0.09 : 0;
    ctx.scale(1 + bob + turn, 1 - bob - turn * 0.6);
    const aura = ctx.createRadialGradient(0, 0, 3, 0, 0, 34);
    aura.addColorStop(0, rgba(theme.accent, 0.34)); aura.addColorStop(1, rgba(theme.accent, 0));
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = theme.accent; ctx.shadowBlur = 30;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const angle = -Math.PI / 2 + i * Math.PI / 4, radius = i % 2 === 0 ? 23 : 8;
      const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const body = ctx.createRadialGradient(-6, -8, 2, 0, 0, 25);
    body.addColorStop(0, "#ffffff"); body.addColorStop(0.25, theme.accent); body.addColorStop(1, rgba(theme.accent, 0.72));
    ctx.fillStyle = body; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,.72)"; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = "#f8ffff"; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    const dx = direction ? direction.x * 3 : 1.5, dy = direction ? direction.y * 3 : -1;
    ctx.fillStyle = "#10202a";
    [-5, 5].forEach((ex) => { ctx.beginPath(); ctx.arc(ex + dx, -3 + dy, 2.4, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = "#ffffff";
    [-5, 5].forEach((ex) => { ctx.beginPath(); ctx.arc(ex + dx - 0.6, -3.7 + dy, 0.7, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  function hunterPath(index) {
    ctx.beginPath();
    if (index === 0) {
      // RHO: a broad, forward-pointing ram with two clear horns.
      ctx.moveTo(0, -25); ctx.lineTo(9, -15); ctx.lineTo(23, -9); ctx.lineTo(17, 15); ctx.lineTo(0, 10); ctx.lineTo(-17, 15); ctx.lineTo(-23, -9); ctx.lineTo(-9, -15); ctx.closePath();
    } else if (index === 1) {
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
    } else if (index === 2) {
      // KITE: swept wings beat independently of the body.
      ctx.moveTo(0, -22); ctx.lineTo(27, -5); ctx.lineTo(17, 17); ctx.lineTo(0, 9); ctx.lineTo(-17, 17); ctx.lineTo(-27, -5); ctx.closePath();
    } else {
      // WILD: an asymmetric, many-pointed roaming spark.
      for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 24; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.closePath();
    }
  }
  function drawHunter(x, y, index, scale = 1, vulnerable = false, alpha = 1, direction = null) {
    const color = vulnerable ? C.blue : HUNTERS[index].color;
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
    if (direction) ctx.rotate(Math.atan2(direction.y, direction.x) + Math.PI / 2);
    const beat = index === 2 ? 1 + Math.sin(game.time * 12) * 0.16 : 1 + Math.sin(game.time * 4 + index) * 0.045;
    ctx.scale(beat, 2 - beat); ctx.globalAlpha = alpha;
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
    aura.addColorStop(0, rgba(color, 0.25)); aura.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = color; ctx.shadowBlur = vulnerable ? 32 : 23;
    hunterPath(index);
    const body = ctx.createRadialGradient(-6, -8, 2, 0, 0, 27);
    body.addColorStop(0, "#ffffff"); body.addColorStop(0.18, color); body.addColorStop(1, rgba(color, 0.72));
    ctx.fillStyle = body; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba("#ffffff", 0.45); ctx.lineWidth = 1.5; ctx.stroke();
    if (index === 0) {
      ctx.strokeStyle = rgba(color, 0.9); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18, -10); ctx.lineTo(-28, -20); ctx.moveTo(18, -10); ctx.lineTo(28, -20); ctx.stroke();
    } else if (index === 1) {
      ctx.strokeStyle = rgba(color, 0.85); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(0, 0, 28, 10, game.time * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(25 * Math.cos(game.time * 2), 9 * Math.sin(game.time * 2), 3, 0, Math.PI * 2); ctx.fill();
    } else if (index === 2) {
      ctx.strokeStyle = rgba("#ffffff", 0.5); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-23, -5); ctx.lineTo(0, 4); ctx.lineTo(23, -5); ctx.stroke();
    } else {
      ctx.strokeStyle = rgba(color, 0.8); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -29); ctx.stroke(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, -30, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    // The whole hunter is rotated to its heading, so these eyes look ahead.
    const lookY = direction ? -3 : -1;
    ctx.fillStyle = "#10162a";
    [-7, 7].forEach((ex) => { ctx.beginPath(); ctx.arc(ex, -5 + lookY, 3.4, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = "#ffffff";
    [-7, 7].forEach((ex) => { ctx.beginPath(); ctx.arc(ex - 0.8, -6 + lookY, 1.1, 0, Math.PI * 2); ctx.fill(); });
    if (vulnerable) { ctx.strokeStyle = "#d5e6ff"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 8, 7, 0.2, Math.PI * 1.7); ctx.stroke(); }
    ctx.restore();
  }

  function drawHeader() {
    text("LUMEN", 48, 42, 32, C.white, "left", 900); text("//RUN", 166, 42, 32, game.theme.accent2, "left", 900);
    label(`SECTOR 0${game.levelIndex + 1}  /  ${game.map.name}`, W / 2, 42, game.theme.edge, "center", 17);
    label("NIGHT CIRCUIT  //  LIVE", 1872, 42, game.theme.accent, "right", 14);
    ctx.strokeStyle = rgba(game.theme.edge, 0.35); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(48, 70); ctx.lineTo(1872, 70); ctx.stroke();
    ctx.strokeStyle = rgba(game.theme.accent2, 0.8); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(48, 70); ctx.lineTo(154, 70); ctx.stroke();
  }
  function drawHudMargins() {
    const theme = game.theme;
    // The scene remains visible around the maze, while these quiet docks keep
    // every HUD readout clear of sails, suns, moons and other scenery.
    fillRound(20, 92, 292, 900, 18, "rgba(3,8,17,.76)", rgba(theme.edge, 0.16), 1);
    fillRound(1600, 92, 300, 900, 18, "rgba(3,8,17,.76)", rgba(theme.edge, 0.16), 1);
    ctx.fillStyle = rgba(theme.accent, 0.65); ctx.fillRect(42, 92, 54, 3); ctx.fillRect(1622, 92, 54, 3);
  }
  function drawSidePanels() {
    const left = 36, right = 1624, theme = game.theme, meterWidth = 248;
    label("SCORE", left, 126, theme.edge, "left", 15); text(String(game.score).padStart(6, "0"), left, 172, 43, C.white, "left", 900);
    label(`BEST ${String(game.highScore).padStart(6, "0")}`, left, 216, C.muted, "left", 14);
    label("LIVES", left, 274, theme.edge, "left", 15);
    for (let i = 0; i < Math.max(3, game.lives); i += 1) drawLumen(left + 18 + i * 38, 316, 0.58, i < game.lives ? 1 : 0.2);
    label(`NEXT LIFE ${game.run ? game.run.nextLifeScore : 1500}`, left, 360, C.muted, "left", 13);
    label("MAZE PROGRESS", left, 424, theme.edge, "left", 15);
    const progress = game.totalDots ? 1 - game.dotsLeft / game.totalDots : 0;
    fillRound(left, 454, meterWidth, 16, 8, "rgba(255,255,255,.12)");
    if (progress > 0) fillRound(left, 454, meterWidth * progress, 16, 8, theme.accent);
    text(`${Math.floor(progress * 100)}%`, left, 502, 28, theme.accent, "left", 900);
    label(`${game.dotsLeft} SPARKS REMAIN`, left, 542, C.white, "left", 14);
    label("HUNTER WAVE", left, 612, theme.accent2, "left", 15);
    text(game.run ? game.run.mode.toUpperCase() : "WANDER", left, 654, 29, game.run && game.run.mode === "hunt" ? C.pink : C.green, "left", 900);
    if (game.deathsThisMaze > 0) label(`MERCY  -${Math.min(9, game.deathsThisMaze * 3)}% SPEED`, left, 704, C.yellow, "left", 13);
    label(game.map.tag, left, 756, C.muted, "left", 13);

    label("ESCAPE DASH", right, 126, theme.edge, "left", 15);
    text(game.dashCharge >= 100 ? "READY" : `${Math.floor(game.dashCharge)}%`, right, 172, 34, game.dashCharge >= 100 ? C.white : theme.accent, "left", 900);
    fillRound(right, 208, meterWidth, 16, 8, "rgba(255,255,255,.12)");
    if (game.dashCharge > 0) fillRound(right, 208, meterWidth * game.dashCharge / 100, 16, 8, game.dashCharge >= 100 ? C.white : theme.accent);
    label("SHIFT / X / PAD X", right, 248, C.muted, "left", 13);
    label("PRISM LINK", right, 310, theme.edge, "left", 15);
    const duration = game.run ? game.run.powerDuration : 9;
    // Explain the pickup even before the first prism is touched.
    text(game.powerTimer > 0 ? `${game.powerTimer.toFixed(1)}s  x${Math.max(1, game.combo)}` : "MAKE HUNTERS FLEE", right, 350, game.powerTimer > 0 ? 25 : 20, game.powerTimer > 0 ? C.blue : C.white, "left", 900);
    label("ABSORB BLUE FOR COMBO", right, 378, C.muted, "left", 12);
    fillRound(right, 398, meterWidth, 12, 6, "rgba(255,255,255,.12)");
    if (game.powerTimer > 0) fillRound(right, 398, meterWidth * clamp(game.powerTimer / duration, 0, 1), 12, 6, C.blue);
    if (game.powerTimer > 0 && game.powerTimer < Math.min(2.2, duration * 0.3)) label("FLASHING // RECOVERING", right, 430, C.yellow, "left", 13);
    label("HUNTER SIGNALS", right, 486, theme.edge, "left", 15);
    HUNTERS.forEach((hunter, index) => {
      const y = 536 + index * 78, enemy = game.enemies[index];
      drawHunter(right + 18, y, index, 0.65, game.powerTimer > 0, 1);
      label(hunter.name, right + 52, y - 10, hunter.color, "left", 16); label(hunter.role, right + 52, y + 13, C.muted, "left", 12);
      label(enemy ? enemy.state.toUpperCase() : "HOME", 1872, y, C.muted, "right", 12);
    });
  }

  function drawMaze() {
    const theme = game.theme;
    // The backdrop remains visible through the silhouette's outside cells.
    // Only the generated mask owns floor and wall pixels.
    ctx.save(); ctx.translate(MAZE_X, MAZE_Y);
    if (game.wallLayer) ctx.drawImage(game.wallLayer, 0, 0);
    // Tunnel portals are explicit, and only the exported 1-2 rows appear.
    for (let r = 0; r < ROWS; r += 1) if (game.grid[r][0] !== 0 && game.grid[r][COLS - 1] !== 0) {
      ctx.fillStyle = rgba(C.blue, 0.28); ctx.fillRect(0, r * TILE + 4, 7, TILE - 8); ctx.fillRect(MAZE_W - 7, r * TILE + 4, 7, TILE - 8);
      ctx.fillStyle = C.blue;
      ctx.beginPath(); ctx.moveTo(3, r * TILE + TILE / 2 - 6); ctx.lineTo(11, r * TILE + TILE / 2); ctx.lineTo(3, r * TILE + TILE / 2 + 6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(MAZE_W - 3, r * TILE + TILE / 2 - 6); ctx.lineTo(MAZE_W - 11, r * TILE + TILE / 2); ctx.lineTo(MAZE_W - 3, r * TILE + TILE / 2 + 6); ctx.fill();
    }
    // Local light pools are additive and follow the interpolated actors.
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const light = (x, y, radius, color, alpha) => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, rgba(color, alpha)); gradient.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = gradient; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    if (game.player) { const p = game.run.renderPosition(game.player, game.run.accumulator / LumenCore.FIXED_STEP); light((p.x + 0.5) * TILE, (p.y + 0.5) * TILE, 150, theme.accent, 0.16); }
    game.enemies.forEach((enemy) => { if (enemy.state === "active" || enemy.state === "releasing") { const p = game.run.renderPosition(enemy, game.run.accumulator / LumenCore.FIXED_STEP); light((p.x + 0.5) * TILE, (p.y + 0.5) * TILE, 95, game.powerTimer > 0 ? C.blue : HUNTERS[enemy.index].color, 0.1); } });
    ctx.restore();
    // Collectibles twinkle independently.
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      const cell = game.grid[r][c];
      if (cell === 1) {
        const pulse = 1 + Math.sin(game.time * 4 + c * 0.7 + r) * 0.2, x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
        ctx.save(); ctx.shadowColor = theme.accent; ctx.shadowBlur = 13;
        ctx.fillStyle = rgba(theme.accent, 0.32); ctx.beginPath(); ctx.arc(x, y, 8 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(x, y, 3.8 * pulse, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      } else if (cell === 2) {
        const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
        ctx.save(); ctx.translate(x, y); ctx.rotate(game.time * 1.8); ctx.shadowColor = theme.accent; ctx.shadowBlur = 24;
        ctx.fillStyle = theme.accent; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(12, 0); ctx.lineTo(0, 12); ctx.lineTo(-12, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.restore();
      }
    }
    ctx.beginPath(); ctx.rect(0, 0, MAZE_W, MAZE_H); ctx.clip();
    if (game.player) {
      game.playerTrail.forEach((position, index) => {
        ctx.globalAlpha = clamp(position.life / 0.42, 0, 1) * (1 - index / 18) * 0.22; ctx.fillStyle = theme.accent;
        ctx.beginPath(); ctx.arc(position.x - MAZE_X, position.y - MAZE_Y, 10 - index * 0.45, 0, Math.PI * 2); ctx.fill();
      }); ctx.globalAlpha = 1;
      const blink = game.invulnerable > 0 && Math.floor(game.time * 10) % 2 === 0;
      [-COLS, 0, COLS].forEach((offset) => {
        const p = screenPosition(game.player, offset);
        if (p.x > MAZE_X - TILE && p.x < MAZE_X + MAZE_W + TILE) drawLumen(p.x - MAZE_X, p.y - MAZE_Y, game.run.dashTimer > 0 ? 1.35 : 1.15, blink ? 0.35 : 1, game.player.dir);
      });
    }
    game.enemies.forEach((enemy) => {
      if (enemy.state === "eaten") {
        const p = screenPosition(enemy); ctx.strokeStyle = C.blue; ctx.globalAlpha = 0.45; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x - MAZE_X, p.y - MAZE_Y, 12 + Math.sin(game.time * 5) * 3, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; return;
      }
      const warning = game.powerTimer > 0 && game.powerTimer < Math.min(2.2, game.run.powerDuration * 0.3);
      const blink = warning && Math.floor(game.time * 12) % 2 === 0;
      [-COLS, 0, COLS].forEach((offset) => {
        const p = screenPosition(enemy, offset);
        if (p.x < MAZE_X - TILE || p.x > MAZE_X + MAZE_W + TILE) return;
        if (enemy.state === "active" && enemy.dir && !blink) {
          for (let i = 1; i <= 4; i += 1) {
            ctx.globalAlpha = 0.26 - i * 0.045; ctx.fillStyle = game.powerTimer > 0 ? C.blue : HUNTERS[enemy.index].color;
            ctx.beginPath(); ctx.arc(p.x - MAZE_X + enemy.dir.x * i * 9, p.y - MAZE_Y + enemy.dir.y * i * 9, 4 - i * 0.55, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        drawHunter(p.x - MAZE_X, p.y - MAZE_Y, enemy.index, 1.12, game.powerTimer > 0, enemy.state === "home" ? 0.3 : enemy.state === "releasing" ? 0.65 : blink ? 0.35 : 1, enemy.dir);
      });
    });
    ctx.restore();
  }
  function drawEffects() {
    game.particles.forEach((particle) => {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1); ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }); ctx.globalAlpha = 1;
    game.floaters.forEach((floater) => { ctx.globalAlpha = clamp(floater.life, 0, 1); text(floater.value, floater.x, floater.y, 20, floater.color, "center", 900); }); ctx.globalAlpha = 1;
  }
  function drawPhaseBanner() {
    if (game.phase === "run" && game.goFlash <= 0) return;
    if (game.phase === "victory" || game.phase === "gameover") return;
    const isClear = game.phase === "clear", isHit = game.phase === "hit", isReady = game.phase === "ready";
    let title = "GO!", subtitle = `${game.map.name}  //  ${game.map.tag}`;
    if (isClear) {
      const stage = game.phaseTimer > 1.45 ? 0 : game.phaseTimer > 0.7 ? 1 : 2;
      title = ["SECTOR CLEAR", "CIRCUIT RESTORED", "NEXT CIRCUIT"][stage];
      subtitle = stage === 0 ? `BONUS +${game.clearBonus || 0}  //  ALL SPARKS LIT` : stage === 1 ? `BONUS +${game.clearBonus || 0}  //  CIRCUIT RESTORED` : `${game.map.name}  //  NEXT SECTOR`;
    } else if (isHit) {
      title = "SIGNAL LOST";
      subtitle = `SLOW MOTION  //  MERCY -${Math.min(9, game.deathsThisMaze * 3)}% HUNTER SPEED`;
    } else if (isReady && game.goFlash <= 0) {
      title = game.phaseTimer > 1.15 ? "READY..." : game.phaseTimer > 0.45 ? "SET..." : "GO!";
      subtitle = title === "GO!" ? "FOLLOW THE CURRENT" : `${game.map.name}  //  ${game.map.tag}`;
    }
    const bannerY = MAZE_Y + MAZE_H / 2 - 75;
    ctx.fillStyle = "rgba(3,7,17,.62)"; ctx.fillRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
    fillRound(MAZE_X + 190, bannerY, MAZE_W - 380, 150, 18, "rgba(8,14,27,.96)", isHit ? C.pink : game.theme.accent, 2);
    text(title, W / 2, bannerY + 52, 44, isHit ? C.pink : game.theme.accent, "center", 900);
    label(subtitle, W / 2, bannerY + 108, C.white, "center", 15);
    if (isClear || isReady) {
      const active = isClear ? game.clearStage : game.phaseTimer > 1.15 ? 0 : game.phaseTimer > 0.45 ? 1 : 2;
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = i <= active ? game.theme.accent : rgba(game.theme.edge, 0.2);
        ctx.beginPath(); ctx.arc(W / 2 - 18 + i * 18, bannerY + 135, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (isReady && game.goFlash <= 0) label("PRESS A / ENTER TO SKIP", W / 2, bannerY + 174, C.muted, "center", 13);
  }
  function drawMenu(items, x, y, width, selected, accent = C.cyan, spacing = 74) {
    items.forEach((item, index) => {
      const itemY = y + index * spacing, active = index === selected;
      fillRound(x, itemY, width, 58, 10, active ? rgba(accent, 0.18) : "rgba(8,14,27,.9)", active ? accent : C.line, active ? 2 : 1);
      text(item, x + 24, itemY + 29, 21, active ? C.white : C.muted, "left", active ? 900 : 700);
      if (active) text("›", x + width - 28, itemY + 28, 32, accent, "center", 900);
    });
  }
  function drawModal(titleValue, subtitle, items, selected, accent = C.cyan) {
    ctx.fillStyle = "rgba(2,5,14,.78)"; ctx.fillRect(0, 0, W, H);
    panel(570, 202, 780, 650, accent);
    label(subtitle, W / 2, 254, accent, "center", 16); text(titleValue, W / 2, 314, 48, C.white, "center", 900);
    drawMenu(items, 710, 394, 500, selected, accent);
    label("↑↓ / D-PAD  SELECT     A / ENTER  CONFIRM     B / ESC  BACK", W / 2, 790, C.muted, "center", 14);
  }
  function drawGame() {
    drawBackdrop(); ctx.save();
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    drawHudMargins(); drawHeader(); drawSidePanels(); drawMaze(); drawEffects(); ctx.restore(); drawPhaseBanner();
    if (game.flash > 0) { ctx.fillStyle = rgba(game.theme.accent, game.flash * 0.22); ctx.fillRect(0, 0, W, H); }
    label("ARROWS / WASD  MOVE     SHIFT / X  DASH     P / START  PAUSE     M  SOUND", W / 2, 1032, C.white, "center", 15);
    if (sound.needsGesture) label("SOUND NEEDS A KEYBOARD OR POINTER GESTURE", W / 2, 1000, C.yellow, "center", 14);
    if (game.state === "paused") {
      drawModal("PAUSED", "SIGNAL SUSPENDED", ["RESUME", "RESTART RUN", "SETTINGS", "QUIT TO TITLE"], game.menuIndex);
      label(`SOUND ${sound.enabled ? "ON" : "OFF"}  //  MUSIC ${Math.round(sound.musicVolume * 100)}%  //  EFFECTS ${Math.round(sound.effectsVolume * 100)}%`, W / 2, 724, game.theme.accent, "center", 14);
      label(input.pad ? `CONTROLLER LINKED  //  ${input.pad.id.slice(0, 42)}` : "CONTROLLER STANDBY  //  KEYBOARD ACTIVE", W / 2, 754, input.pad ? C.green : C.muted, "center", 13);
    } else if (game.state === "gameover") {
      const titleValue = game.victory ? "RUN COMPLETE" : "SIGNAL LOST";
      const subtitle = game.victory ? "ALL FOUR SECTORS LIT" : "THE CIRCUIT WENT DARK";
      ctx.fillStyle = "rgba(2,5,14,.8)"; ctx.fillRect(0, 0, W, H);
      panel(570, 166, 780, 748, game.victory ? game.theme.accent : C.pink);
      label(subtitle, W / 2, 220, game.victory ? game.theme.accent : C.pink, "center", 16); text(titleValue, W / 2, 280, 48, C.white, "center", 900);
      label("FINAL SCORE", W / 2, 344, C.muted, "center", 15); text(String(game.score).padStart(6, "0"), W / 2, 394, 46, C.yellow, "center", 900);
      drawMenu(game.victory ? ["RUN AGAIN", "TITLE SCREEN"] : ["RETRY RUN", "TITLE SCREEN"], 710, 484, 500, game.menuIndex, game.victory ? game.theme.accent : C.pink);
      label("A / ENTER  CONFIRM     B / ESC  TITLE", W / 2, 824, C.muted, "center", 14);
    }
  }
  function drawTitle() {
    drawBackdrop(THEMES[0]); label("AN ORIGINAL NEON MAZE CHASE", 100, 140, C.cyan, "left", 17);
    text("LUMEN", 92, 254, 104, C.white, "left", 900); text("//RUN", 92, 366, 104, C.pink, "left", 900);
    text("OUTRUN THE STATIC. LIGHT UP THE MAZE.", 104, 448, 20, C.white, "left", 700);
    label(`BEST  ${String(game.highScore).padStart(6, "0")}`, 1820, 92, C.yellow, "right", 17);
    ctx.save(); ctx.globalAlpha = 0.62; if (game.wallLayer) ctx.drawImage(game.wallLayer, 1030, 192, 650, 482); ctx.restore();
    label("LIVE CIRCUIT  //  04 DISTINCT SECTORS", 1050, 164, C.muted, "left", 15);
    const orbitX = 1350 + Math.sin(game.time * 0.8) * 170, orbitY = 430 + Math.cos(game.time * 0.8) * 120;
    drawLumen(orbitX, orbitY, 1.35, 1);
    HUNTERS.forEach((_, index) => {
      const angle = game.time * (0.35 + index * 0.05) + index * Math.PI / 2;
      drawHunter(1350 + Math.cos(angle) * 230, 430 + Math.sin(angle) * 155, index, 0.9, false, 0.95);
    });
    label("COLLECT  /  DASH  /  ABSORB", 1350, 736, C.cyan, "center", 16);
    drawMenu(["START RUN", "HOW TO PLAY", "SETTINGS"], 100, 548, 500, game.menuIndex, C.cyan, 82);
    label("ENTER / A  SELECT     ↑↓ / D-PAD  NAVIGATE", 100, 884, C.muted, "left", 15);
    label("KEYBOARD + 8BITDO / STANDARD GAMEPAD", 100, 944, C.muted, "left", 15);
    label(`MUSIC ${Math.round(sound.musicVolume * 100)}%   EFFECTS ${Math.round(sound.effectsVolume * 100)}%`, 1820, 944, C.muted, "right", 15);
    label(input.pad ? "CONTROLLER LINKED" : "CONTROLLER STANDBY", 1820, 884, input.pad ? C.green : C.muted, "right", 15);
    if (sound.needsGesture) label("SOUND NEEDS A KEYBOARD OR POINTER GESTURE", W / 2, 1000, C.yellow, "center", 14);
  }
  function drawHowTo() {
    drawBackdrop(THEMES[2]); label("LUMEN//RUN  /  FIELD MANUAL", 100, 82, C.cyan, "left", 17); text("HOW TO PLAY", 100, 148, 52, C.white, "left", 900);
    panel(100, 208, 1720, 650, C.violet);
    label("CONTROLS", 144, 254, C.cyan, "left", 17);
    const controls = [["MOVE", "ARROWS / WASD", "D-PAD / LEFT STICK"], ["CONFIRM", "ENTER / SPACE", "A"], ["BACK", "ESC", "B"], ["PAUSE", "P / ESC", "START"], ["DASH", "SHIFT / X", "X"]];
    controls.forEach((row, index) => {
      const y = 314 + index * 62;
      label(row[0], 144, y, C.muted, "left", 15); text(row[1], 300, y, 19, C.white, "left", 700); text(row[2], 610, y, 19, C.cyan, "left", 700);
    });
    ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(900, 250); ctx.lineTo(900, 796); ctx.stroke(); label("THE CIRCUIT", 960, 254, C.pink, "left", 17);
    const rules = [
      "Collect every spark to fill the maze progress meter.",
      "Prisms make hunters flee and flash before recovery.",
      "Absorb fleeing hunters for doubling combo points.",
      "Dash through a pincer when the charge meter is full.",
      "Each death slows hunters by 3%, up to three times.",
      "Only 1-2 edge tunnels per maze; they slow hunters."
    ];
    rules.forEach((rule, index) => {
      const y = 314 + index * 62; ctx.fillStyle = index % 3 === 0 ? C.cyan : index % 3 === 1 ? C.blue : C.pink;
      ctx.beginPath(); ctx.arc(970, y, 5, 0, Math.PI * 2); ctx.fill(); text(rule, 994, y, 18, C.white, "left", 700);
    });
    drawLumen(1010, 794, 0.8, 1); label("LUMEN", 1040, 794, C.cyan, "left", 14);
    ctx.fillStyle = C.cyan; ctx.save(); ctx.translate(1210, 794); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore(); label("PRISM", 1240, 794, C.cyan, "left", 14);
    drawHunter(1450, 794, 0, 0.65, true, 1); label("VULNERABLE", 1480, 794, C.blue, "left", 14);
    label("A / ENTER / B / ESC  RETURN TO TITLE", W / 2, 930, C.muted, "center", 16);
    label("HEADPHONES RECOMMENDED  //  ALL AUDIO IS GENERATED LOCALLY", W / 2, 990, C.muted, "center", 14);
  }
  function drawSettings() {
    drawBackdrop(THEMES[1]); label("LUMEN//RUN  /  SETTINGS", 100, 90, C.yellow, "left", 17); text("TUNE THE SIGNAL", 100, 158, 52, C.white, "left", 900);
    panel(300, 236, 1320, 610, C.yellow);
    const items = [`MUSIC  ${Math.round(sound.musicVolume * 100)}%`, `EFFECTS  ${Math.round(sound.effectsVolume * 100)}%`, `SOUND  ${sound.enabled ? "ON" : "OFF"}`, "BACK"];
    drawMenu(items, 420, 320, 1080, game.settingsIndex, C.yellow, 92);
    [sound.musicVolume, sound.effectsVolume].forEach((value, index) => {
      const y = 382 + index * 92;
      fillRound(500, y, 920, 12, 6, "rgba(255,255,255,.14)"); fillRound(500, y, 920 * value, 12, 6, C.yellow);
    });
    label("← → / D-PAD  ADJUST     A / ENTER  CONFIRM     B / ESC  BACK", W / 2, 794, C.muted, "center", 15);
  }
  function drawGesture() {
    ctx.fillStyle = "rgba(2,5,14,.76)"; ctx.fillRect(0, 0, W, H);
    panel(510, 330, 900, 360, C.cyan);
    label("AUDIO STARTS WITH YOU", W / 2, 402, C.cyan, "center", 17);
    text("PRESS ANY KEY OR CLICK", W / 2, 486, 42, C.white, "center", 900);
    label("Then use keyboard or your 8BitDo controller.", W / 2, 558, C.muted, "center", 19);
    label("No sound is played before this gesture.", W / 2, 610, C.muted, "center", 16);
  }
  function render() {
    if (game.state === "title" || game.state === "gesture") { drawTitle(); if (game.state === "gesture") drawGesture(); }
    else if (game.state === "howto") drawHowTo();
    else if (game.state === "settings") drawSettings();
    else drawGame();
    if (game.transition > 0) { ctx.fillStyle = `rgba(3,7,17,${game.transition * 0.55})`; ctx.fillRect(0, 0, W, H); }
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }
  canvas.addEventListener("pointermove", (event) => {
    input.pointer = pointerPosition(event);
    const inMenu = ["title", "paused", "gameover", "howto", "settings"].includes(game.state);
    canvas.style.cursor = inMenu ? "pointer" : "default";
  });
  canvas.addEventListener("pointerdown", (event) => {
    canvas.focus();
    if (game.state === "gesture") { sound.unlock(); game.state = "title"; sound.sfx("menu"); return; }
    sound.unlock(); const position = pointerPosition(event);
    if (game.state === "title") {
      const index = Math.floor((position.y - 548) / 82);
      if (position.x >= 100 && position.x <= 600 && index >= 0 && index < 3) { game.menuIndex = index; handleConfirm(); }
    } else if (game.state === "howto") handleBack();
    else if (game.state === "settings") {
      const index = Math.floor((position.y - 320) / 92);
      if (position.x >= 420 && position.x <= 1500 && index >= 0 && index < 4) {
        game.settingsIndex = index;
        if (index < 2 && position.x >= 500 && position.x <= 1420) {
          const value = clamp((position.x - 500) / 920, 0, 1);
          if (index === 0) { sound.musicVolume = Math.round(value * 10) / 10; storageSet("lumen-run-music", sound.musicVolume); sound.applyVolumes(); }
          else { sound.effectsVolume = Math.round(value * 10) / 10; storageSet("lumen-run-effects", sound.effectsVolume); sound.applyVolumes(); }
          sound.sfx("menu");
        } else handleConfirm();
      }
    } else if (game.state === "paused") {
      const index = Math.floor((position.y - 394) / 74);
      if (position.x >= 710 && position.x <= 1210 && index >= 0 && index < 4) { game.menuIndex = index; handleConfirm(); }
    } else if (game.state === "gameover") {
      const index = Math.floor((position.y - 484) / 74);
      if (position.x >= 710 && position.x <= 1210 && index >= 0 && index < 2) { game.menuIndex = index; handleConfirm(); }
    }
  });
  window.addEventListener("keydown", (event) => {
    const gameKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter", "Escape", "KeyW", "KeyA", "KeyS", "KeyD", "KeyP", "KeyM", "KeyX", "ShiftLeft", "ShiftRight"];
    if (gameKeys.includes(event.code)) event.preventDefault();
    if (game.state === "gesture") { sound.unlock(); game.state = "title"; sound.sfx("menu"); return; }
    sound.unlock();
    if (event.code === "KeyM" && !event.repeat) { sound.toggle(); return; }
    if ((event.code === "ShiftLeft" || event.code === "ShiftRight" || event.code === "KeyX") && !event.repeat) { useDash(); return; }
    if (event.code === "Space" && game.state === "playing" && game.run && game.run.state === "run") { useDash(); return; }
    const direction = keyDirection(event.code);
    if (direction) {
      if (!input.keys.has(event.code)) input.movementStack.push(event.code); input.keys.add(event.code);
      if (game.state === "playing" && game.run) game.run.tapDirection(direction);
      else if (!event.repeat) menuDirection(direction);
      return;
    }
    if (event.repeat) return;
    if (event.code === "Enter" || event.code === "Space") handleConfirm();
    else if (event.code === "Escape") {
      if (game.state === "playing" || game.state === "paused") handlePause(); else handleBack();
    } else if (event.code === "KeyP") handlePause();
  });
  window.addEventListener("keyup", (event) => {
    input.keys.delete(event.code); input.movementStack = input.movementStack.filter((code) => code !== event.code);
  });
  window.addEventListener("blur", () => {
    input.keys.clear(); input.movementStack = []; if (game.state === "playing") pauseGame();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && game.state === "playing") pauseGame(); });
  window.addEventListener("gamepadconnected", (event) => announce(`Controller connected: ${event.gamepad.id}.`));
  window.addEventListener("gamepaddisconnected", () => { input.pad = null; announce("Controller disconnected. Keyboard controls remain active."); });

  window.__LUMEN__ = {
    snapshot: () => ({ ui: game.state, menu: game.menuIndex, settings: game.settingsIndex,
      sound: sound.enabled, musicVolume: sound.musicVolume, effectsVolume: sound.effectsVolume,
      audio: sound.context ? sound.context.state : "none", needsGesture: sound.needsGesture,
      pad: input.pad ? input.pad.id : null, run: game.run ? game.run.snapshot() : null,
      level: game.levelIndex, dotsLeft: game.dotsLeft, deathsThisMaze: game.deathsThisMaze,
      slowMo: game.slowMo, clearStage: game.clearStage }),
    start: startRun, pause: pauseGame, resume: resumeGame, dash: useDash,
    previewLevel: (index) => { prepareLevel(clamp(index, 0, 3)); game.state = "playing"; game.transition = 0; }
  };

  prepareLevel(0, { seed: 0x4c554d45 }); game.state = "gesture";
  let previousTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - previousTime) / 1000)); previousTime = now;
    game.time += dt; pollGamepad(); if (game.state === "playing") updateGame(dt);
    const scene = game.state === "playing" ? "playing" : game.state === "gameover" ? "ending" : "title";
    sound.updateMusic(scene, game.levelIndex, dangerLevel(), game.powerTimer > 0, game.state === "paused");
    updateEffects(dt); render(); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
