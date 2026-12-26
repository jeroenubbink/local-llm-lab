(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const announcer = document.getElementById("announcer");
  const W = 1280;
  const H = 720;
  const TILE = 28;
  const COLS = 29;
  const ROWS = 21;
  const MAZE_X = 234;
  const MAZE_Y = 88;
  const MAZE_W = COLS * TILE;
  const MAZE_H = ROWS * TILE;

  const C = {
    bg: "#080a18",
    panel: "#101326",
    line: "#293157",
    white: "#f4f6ff",
    muted: "#8c96ba",
    cyan: "#67f7e8",
    pink: "#ff5cae",
    violet: "#a58cff",
    blue: "#78a9ff",
    yellow: "#ffd166",
    green: "#8bf0b0"
  };

  // These are original circuit layouts, not reproductions of a commercial maze.
  const MAPS = [
    {
      name: "CIRCUIT",
      tag: "FOLLOW THE CURRENT",
      rows: [
        "#############################",
        "#.*.............#.....#...#.#",
        "#.#.#.#####.###.###.#.#.#*#.#",
        "#.#.#...#.....#...#.#.#.#...#",
        "#.#.#.#.#.#.#####.#.#.#.###.#",
        "#.....#1#.#.....#...#2#.#...#",
        "#.#.#.#.#.#.#.#.#####.#.#.#.#",
        "#.#...#.#...#.#...#...#.#.#.#",
        "#.#.###.#.#.#.#.#.#.#.#.#.#.#",
        "#.#.....#.#...#...#.#.......#",
        "#.#######.#.#####.#.###.#.###",
        "#.....#.#.#.#.....#.#.....#.#",
        "#.###.#.#.#.#.#.#.#.#.###.#.#",
        "#...#...#.#.#.........#.#.#.#",
        "#.#.###.#.#.#######.#.#.#.#.#",
        "#.#...#3#.........#..4#.#...#",
        "#.###.###.###.###.###.#.#.#.#",
        "#.#.#.#.......P.#.....#...#.#",
        "#*#.#.#.###.###.#.###.#.###*#",
        "#...........#.......#.......#",
        "#############################"
      ]
    },
    {
      name: "SWITCHBACK",
      tag: "MIND THE TURN",
      rows: [
        "#############################",
        "#.*.............#.........*.#",
        "#######.#.#####.#.#####.###.#",
        "#.......#.....#.#...........#",
        "#.###.#######.#.#####.#.###.#",
        "#.#....1#...#.#.....#2....#.#",
        "#.#.#.#.#.#.#.#.###.#.###.###",
        "#...#.....#.....#...#...#...#",
        "###.#.#.###.#####.#.###.###.#",
        "#.#...#...#...#...#.........#",
        "#.###.#.#.#.#.#.#.#.#####.###",
        "#...........#...#.#.#...#...#",
        "#.###.###.###.#.#.#.#.#####.#",
        "#...#.....#...#.....#.......#",
        "#.#.#######.#####.#.###.#.###",
        "#.#.#..3..#.#........4..#...#",
        "#.#.#.###.#.#.###.#########.#",
        "#.#.#...#.#.#.P.#.#...#...*.#",
        "#*#.###.#.#.#.#.#.#.#.#.###.#",
        "#.......#...........#...#...#",
        "#############################"
      ]
    },
    {
      name: "EVENTIDE",
      tag: "CHASE THE LAST LIGHT",
      rows: [
        "#############################",
        "#.#.........#.............*.#",
        "#*#.#.###.#.#.###.#.#.#####.#",
        "#.........#...#...#.......#.#",
        "#.#.###.#.#.###.#######.###.#",
        "#......1#.......#...#2..#...#",
        "#.#####.#.#.#.###.#.#.###.###",
        "#.....#.#...#.....#.#.#.#...#",
        "#.###.#.###.#.#.###.#.#.###.#",
        "#.#...#...#...#...#.#.......#",
        "#.#.#####.#######.#.#.#.###.#",
        "#...#.........#...#...#.#...#",
        "#.###.#####.#.#.###.#.#.#.#.#",
        "#.....#.....#.#.#.....#.#.#.#",
        "#.#####.#####.#.###.#.#.#.#.#",
        "#......3#...#.#.....#4#.....#",
        "#########.#.#.#.#.#.#.#.###.#",
        "#.*...#.....#.P.#...#.#...#.#",
        "#.#.#.#.#.#####.#.###.###*#.#",
        "#...#...#.........#.......#.#",
        "#############################"
      ]
    }
  ];

  const HUNTERS = [
    { name: "RHO", role: "DIRECT", color: C.pink },
    { name: "VEGA", role: "PREDICT", color: C.violet },
    { name: "KITE", role: "FLANK", color: C.yellow },
    { name: "WILD", role: "ROAM", color: C.green }
  ];

  const DIRECTIONS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const opposite = (a, b) => !!a && !!b && a.x === -b.x && a.y === -b.y;

  function storageGet(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (_) { /* private mode */ }
  }

  function announce(message) {
    announcer.textContent = message;
    canvas.setAttribute("aria-label", `LUMEN//RUN. ${message}`);
  }

  class SoundEngine {
    constructor() {
      this.context = null;
      this.master = null;
      this.enabled = storageGet("lumen-run-sound", "on") !== "off";
      this.nextBeat = 0;
      this.beat = 0;
      this.lastDot = 0;
    }

    unlock() {
      if (!this.enabled) return;
      try {
        if (!this.context) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) return;
          this.context = new AudioContext();
          this.master = this.context.createGain();
          this.master.gain.value = 0.22;
          this.master.connect(this.context.destination);
        }
        if (this.context.state === "suspended") this.context.resume().catch(() => {});
      } catch (_) { /* audio is optional */ }
    }

    toggle() {
      this.enabled = !this.enabled;
      storageSet("lumen-run-sound", this.enabled ? "on" : "off");
      if (this.enabled) this.unlock();
      if (this.master && this.context) {
        this.master.gain.setTargetAtTime(this.enabled ? 0.22 : 0, this.context.currentTime, 0.02);
      }
      this.sfx("menu");
      announce(`Sound ${this.enabled ? "on" : "off"}`);
    }

    tone(frequency, duration, type = "sine", volume = 0.08, delay = 0, endFrequency = null) {
      if (!this.enabled || !this.context || !this.master || this.context.state !== "running") return;
      const now = this.context.currentTime + delay;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.02);
    }

    sfx(name) {
      this.unlock();
      if (!this.enabled || !this.context || this.context.state !== "running") return;
      const now = this.context.currentTime;
      if (name === "dot") {
        if (now - this.lastDot < 0.045) return;
        this.lastDot = now;
        this.tone(680, 0.045, "sine", 0.035, 0, 880);
      } else if (name === "menu") {
        this.tone(420, 0.055, "square", 0.045, 0, 570);
      } else if (name === "start") {
        this.tone(220, 0.12, "triangle", 0.09, 0, 440);
        this.tone(440, 0.16, "triangle", 0.07, 0.1, 660);
      } else if (name === "prism") {
        [523, 659, 784, 1047].forEach((note, i) => {
          this.tone(note, 0.16, "sine", 0.08, i * 0.065);
        });
      } else if (name === "eat") {
        this.tone(760, 0.18, "square", 0.075, 0, 180);
        this.tone(380, 0.12, "triangle", 0.06, 0.08, 920);
      } else if (name === "hit") {
        this.tone(180, 0.35, "sawtooth", 0.12, 0, 55);
        this.tone(90, 0.4, "square", 0.07, 0.04, 42);
      } else if (name === "clear") {
        [392, 523, 659, 784, 1047].forEach((note, i) => {
          this.tone(note, 0.22, "triangle", 0.08, i * 0.1);
        });
      } else if (name === "over") {
        [330, 277, 220, 165].forEach((note, i) => {
          this.tone(note, 0.28, "sawtooth", 0.065, i * 0.14);
        });
      } else if (name === "pause") {
        this.tone(330, 0.08, "sine", 0.05, 0, 220);
      }
    }

    music(active) {
      if (!active || !this.enabled || !this.context || this.context.state !== "running") return;
      const now = this.context.currentTime;
      if (this.nextBeat < now) this.nextBeat = now;
      const notes = [110, 110, 165, 110, 196, 165, 130.81, 196];
      while (this.nextBeat < now + 0.09) {
        const note = notes[this.beat % notes.length];
        this.tone(note, 0.18, "triangle", 0.018, this.nextBeat - now);
        if (this.beat % 4 === 2) this.tone(note * 4, 0.07, "sine", 0.012, this.nextBeat - now);
        this.nextBeat += 0.26;
        this.beat += 1;
      }
    }
  }

  const sound = new SoundEngine();

  const game = {
    state: "title",
    phase: "ready",
    phaseTimer: 0,
    menuIndex: 0,
    levelIndex: 0,
    score: 0,
    highScore: Number(storageGet("lumen-run-high", "0")) || 0,
    lives: 3,
    dotsLeft: 0,
    totalDots: 0,
    powerTimer: 0,
    combo: 0,
    invulnerable: 0,
    time: 0,
    runTime: 0,
    map: MAPS[0],
    grid: [],
    spawns: null,
    player: null,
    enemies: [],
    particles: [],
    floaters: [],
    wallLayer: null,
    shake: 0,
    flash: 0,
    victory: false
  };

  const input = {
    keys: new Set(),
    movementStack: [],
    pad: null,
    padPrev: [],
    padNavDir: null,
    padNextNav: 0,
    pointer: { x: 0, y: 0 }
  };

  const stars = Array.from({ length: 74 }, (_, i) => ({
    x: (i * 197 + 43) % W,
    y: (i * 83 + 29) % H,
    size: 0.6 + (i % 4) * 0.35,
    phase: i * 0.71
  }));

  function isOpen(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && game.grid[r][c] !== 0;
  }

  function parseMap(index) {
    const grid = [];
    const spawns = { player: null, enemies: [] };
    for (let r = 0; r < ROWS; r += 1) {
      const row = [];
      for (let c = 0; c < COLS; c += 1) {
        const cell = MAPS[index].rows[r][c];
        if (cell === "#") row.push(0);
        else if (cell === ".") row.push(1);
        else if (cell === "*") row.push(2);
        else {
          // Spawn tiles are open floor, but do not contain a collectible dot.
          row.push(3);
          if (cell === "P") spawns.player = { x: c, y: r };
          if (/[1-4]/.test(cell)) spawns.enemies[Number(cell) - 1] = { x: c, y: r };
        }
      }
      grid.push(row);
    }
    return { grid, spawns };
  }

  function roundedPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function fillRound(x, y, width, height, radius, fill, stroke = null, lineWidth = 1) {
    roundedPath(ctx, x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function text(value, x, y, size = 16, color = C.white, align = "left", weight = 700) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Lato, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(value, x, y);
  }

  function label(value, x, y, color = C.muted, align = "left", size = 12) {
    text(value.toUpperCase(), x, y, size, color, align, 700);
  }

  function buildWallLayer(grid) {
    const layer = document.createElement("canvas");
    layer.width = MAZE_W;
    layer.height = MAZE_H;
    const layerCtx = layer.getContext("2d");
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        if (grid[r][c] !== 0) continue;
        const x = c * TILE + 1;
        const y = r * TILE + 1;
        layerCtx.beginPath();
        layerCtx.roundRect(x, y, TILE - 2, TILE - 2, 5);
        layerCtx.fillStyle = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 ? "#151b35" : "#11182d";
        layerCtx.fill();
        layerCtx.strokeStyle = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 ? "#3a4b7b" : "#293a68";
        layerCtx.lineWidth = 1.25;
        layerCtx.stroke();
        layerCtx.beginPath();
        layerCtx.moveTo(x + 5, y + 4);
        layerCtx.lineTo(x + TILE - 7, y + 4);
        layerCtx.strokeStyle = "rgba(103,247,232,.10)";
        layerCtx.lineWidth = 1;
        layerCtx.stroke();
      }
    }
    return layer;
  }

  function makeEntity(spawn, index, isPlayer = false) {
    const entity = {
      c: spawn.x,
      r: spawn.y,
      nc: spawn.x,
      nr: spawn.y,
      dir: { x: 0, y: 0 },
      desired: { x: 0, y: 0 },
      progress: 0,
      baseSpeed: isPlayer ? 4.0 : 3.25 + game.levelIndex * 0.18 + index * 0.04,
      speed: isPlayer ? 4.0 : 3.25 + game.levelIndex * 0.18 + index * 0.04,
      index,
      state: "active",
      respawn: 0,
      trail: [],
      roamTarget: null,
      roamClock: 0
    };
    const first = openDirections(entity, true)[0];
    if (first) {
      entity.dir = first;
      entity.desired = first;
      entity.nc = entity.c + first.x;
      entity.nr = entity.r + first.y;
    }
    return entity;
  }

  function resetEntities(withGrace = false) {
    game.player = makeEntity(game.spawns.player, 0, true);
    game.enemies = HUNTERS.map((_, index) => makeEntity(game.spawns.enemies[index], index));
    game.invulnerable = withGrace ? 2.2 : 0;
  }

  function loadLevel(index) {
    game.levelIndex = index;
    game.map = MAPS[index];
    const parsed = parseMap(index);
    game.grid = parsed.grid;
    game.spawns = parsed.spawns;
    game.totalDots = game.grid.flat().filter((cell) => cell === 1).length;
    game.dotsLeft = game.totalDots;
    game.wallLayer = buildWallLayer(game.grid);
    game.powerTimer = 0;
    game.combo = 0;
    game.particles = [];
    game.floaters = [];
    game.phase = "ready";
    game.phaseTimer = 2.1;
    game.runTime = 0;
    resetEntities(false);
  }

  function startRun() {
    game.score = 0;
    game.lives = 3;
    game.victory = false;
    game.menuIndex = 0;
    loadLevel(0);
    game.state = "playing";
    sound.sfx("start");
    announce(`Run started. Sector 1, ${game.map.name}. Collect every spark.`);
  }

  function quitToTitle() {
    game.state = "title";
    game.menuIndex = 0;
    game.phase = "ready";
    sound.sfx("menu");
    announce("Title screen. Choose Start Run, How to Play, or Sound.");
  }

  function pauseGame() {
    if (game.state !== "playing") return;
    game.state = "paused";
    game.menuIndex = 0;
    sound.sfx("pause");
    announce("Paused. Resume, restart run, or quit to title.");
  }

  function resumeGame() {
    if (game.state !== "paused") return;
    game.state = "playing";
    game.menuIndex = 0;
    sound.unlock();
    announce("Resumed.");
  }

  function endRun(victory) {
    game.state = "gameover";
    game.victory = victory;
    game.menuIndex = 0;
    game.highScore = Math.max(game.highScore, game.score);
    storageSet("lumen-run-high", game.highScore);
    sound.sfx(victory ? "clear" : "over");
    announce(victory ? `All sectors clear. Final score ${game.score}.` : `Run over. Final score ${game.score}.`);
  }

  function handleConfirm() {
    sound.unlock();
    if (game.state === "title") {
      if (game.menuIndex === 0) startRun();
      else if (game.menuIndex === 1) {
        game.state = "howto";
        sound.sfx("menu");
        announce("Field manual. Press A, Enter, B, or Escape to return.");
      } else sound.toggle();
    } else if (game.state === "howto") {
      quitToTitle();
    } else if (game.state === "paused") {
      if (game.menuIndex === 0) resumeGame();
      else if (game.menuIndex === 1) startRun();
      else quitToTitle();
    } else if (game.state === "gameover") {
      if (game.menuIndex === 0) startRun();
      else quitToTitle();
    } else if (game.state === "playing" && (game.phase === "ready" || game.phase === "clear")) {
      game.phaseTimer = Math.min(game.phaseTimer, 0.12);
    }
  }

  function handleBack() {
    if (game.state === "howto" || game.state === "gameover") quitToTitle();
    else if (game.state === "paused") resumeGame();
  }

  function handlePause() {
    if (game.state === "playing") pauseGame();
    else if (game.state === "paused") resumeGame();
  }

  function menuDirection(direction) {
    if (game.state === "title") {
      if (direction === "up" || direction === "down") {
        game.menuIndex = (game.menuIndex + (direction === "down" ? 1 : 2)) % 3;
        sound.sfx("menu");
      } else if (game.menuIndex === 2) sound.toggle();
    } else if (game.state === "paused" || game.state === "gameover") {
      if (direction === "up" || direction === "down") {
        const count = game.state === "paused" ? 3 : 2;
        game.menuIndex = (game.menuIndex + (direction === "down" ? 1 : count - 1)) % count;
        sound.sfx("menu");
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
    const x = pad.axes[0] || 0;
    const y = pad.axes[1] || 0;
    if (Math.hypot(x, y) < 0.45) return null;
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "up" : "down");
  }

  function moveDirection() {
    const keyboard = keyboardDirection();
    if (keyboard) return DIRECTIONS[keyboard];
    const pad = input.pad;
    if (!pad) return null;
    const direction = padDirection(pad);
    return direction ? DIRECTIONS[direction] : null;
  }

  function pollGamepad() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) { pads = []; }
    const pad = Array.from(pads || []).find((candidate) => candidate && candidate.connected !== false) || null;
    input.pad = pad;
    if (!pad) {
      input.padPrev = [];
      input.padNavDir = null;
      return;
    }
    const pressed = (index) => !!pad.buttons[index]?.pressed;
    [[0, handleConfirm], [1, handleBack], [9, handlePause]].forEach(([index, action]) => {
      if (pressed(index) && !input.padPrev[index]) action();
    });
    const now = performance.now() / 1000;
    const direction = padDirection(pad);
    if (direction !== input.padNavDir) {
      input.padNavDir = direction;
      input.padNextNav = now + 0.42;
      if (direction && game.state !== "playing") menuDirection(direction);
    } else if (direction && game.state !== "playing" && now >= input.padNextNav) {
      menuDirection(direction);
      input.padNextNav = now + 0.16;
    }
    input.padPrev = Array.from({ length: pad.buttons.length }, (_, index) => pressed(index));
  }

  function openDirections(entity, includeReverse = false) {
    const result = [];
    Object.values(DIRECTIONS).forEach((direction) => {
      if (!includeReverse && opposite(direction, entity.dir)) return;
      if (isOpen(entity.c + direction.x, entity.r + direction.y)) result.push(direction);
    });
    return result;
  }

  function entityPosition(entity) {
    return {
      x: lerp(entity.c, entity.nc, entity.progress),
      y: lerp(entity.r, entity.nr, entity.progress)
    };
  }

  function screenPosition(entity) {
    const position = entityPosition(entity);
    return {
      x: MAZE_X + (position.x + 0.5) * TILE,
      y: MAZE_Y + (position.y + 0.5) * TILE
    };
  }

  function chooseEnemyDirection(entity) {
    let options = openDirections(entity, true);
    const forward = options.filter((direction) => !opposite(direction, entity.dir));
    if (forward.length) options = forward;
    if (!options.length) return null;
    const playerPosition = entityPosition(game.player);
    if (game.powerTimer > 0) {
      return options.slice().sort((a, b) => {
        const distanceA = Math.hypot(entity.c + a.x - playerPosition.x, entity.r + a.y - playerPosition.y);
        const distanceB = Math.hypot(entity.c + b.x - playerPosition.x, entity.r + b.y - playerPosition.y);
        return distanceB - distanceA;
      })[0];
    }
    let target = playerPosition;
    if (entity.index === 1) {
      target = { x: playerPosition.x + game.player.dir.x * 4, y: playerPosition.y + game.player.dir.y * 4 };
    } else if (entity.index === 2) {
      const current = entityPosition(entity);
      target = { x: playerPosition.x * 2 - current.x, y: playerPosition.y * 2 - current.y };
    } else if (entity.index === 3 && entity.roamTarget) {
      target = entity.roamTarget;
    }
    return options.slice().sort((a, b) => {
      const da = Math.hypot(entity.c + a.x - target.x, entity.r + a.y - target.y);
      const db = Math.hypot(entity.c + b.x - target.x, entity.r + b.y - target.y);
      const tieA = ((entity.c * 17 + entity.r * 31 + entity.index * 13) % 7) * 0.001;
      const tieB = ((entity.c * 13 + entity.r * 19 + entity.index * 7) % 7) * 0.001;
      return da + tieA - db - tieB;
    })[0];
  }

  function moveEntity(entity, dt, chooser = null) {
    if (opposite(entity.dir, entity.desired)) {
      if (entity.progress > 0) {
        const oldC = entity.c;
        const oldR = entity.r;
        entity.c = entity.nc;
        entity.r = entity.nr;
        entity.nc = oldC;
        entity.nr = oldR;
        entity.progress = 1 - entity.progress;
      } else if (entity.nc !== entity.c || entity.nr !== entity.r) {
        // At the start of a committed tile, reverse without jumping ahead.
        entity.dir = entity.desired;
        entity.nc = entity.c + entity.desired.x;
        entity.nr = entity.r + entity.desired.y;
        entity.progress = 0;
      }
      if (entity.progress > 0) entity.dir = entity.desired;
    }
    if (entity.progress === 0 && entity.nc === entity.c && entity.nr === entity.r) {
      const choice = chooser ? chooser(entity) : entity.desired;
      if (choice && isOpen(entity.c + choice.x, entity.r + choice.y)) {
        entity.dir = choice;
        if (chooser) entity.desired = choice;
        entity.nc = entity.c + choice.x;
        entity.nr = entity.r + choice.y;
      } else if (entity.dir && isOpen(entity.c + entity.dir.x, entity.r + entity.dir.y)) {
        if (chooser) entity.desired = entity.dir;
        entity.nc = entity.c + entity.dir.x;
        entity.nr = entity.r + entity.dir.y;
      } else {
        entity.dir = { x: 0, y: 0 };
        entity.nc = entity.c;
        entity.nr = entity.r;
      }
    }
    if (entity.nc === entity.c && entity.nr === entity.r) return;
    entity.progress += entity.speed * dt;
    if (entity.progress >= 1) {
      entity.c = entity.nc;
      entity.r = entity.nr;
      entity.progress = 0;
      entity.nc = entity.c;
      entity.nr = entity.r;
    }
  }

  function addParticles(x, y, color, count = 12, force = 90) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = force * (0.35 + Math.random() * 0.65);
      game.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
        color,
        size: 1.5 + Math.random() * 3
      });
    }
  }

  function addFloater(value, x, y, color = C.cyan) {
    game.floaters.push({ value, x, y, life: 1.1, color });
  }

  function consumePlayerTile() {
    const player = game.player;
    const cell = game.grid[player.r][player.c];
    if (cell === 1) {
      // 0 is a wall; 4 is an open, collected floor tile.
      game.grid[player.r][player.c] = 4;
      game.dotsLeft -= 1;
      game.score += 10;
      sound.sfx("dot");
      if (game.dotsLeft === 0) clearSector();
    } else if (cell === 2) {
      game.grid[player.r][player.c] = 4;
      game.powerTimer = 8;
      game.combo = 0;
      game.score += 200;
      game.flash = 0.32;
      const position = screenPosition(player);
      addParticles(position.x, position.y, C.cyan, 24, 130);
      addFloater("PRISM // 8 SEC", position.x, position.y - 24, C.cyan);
      sound.sfx("prism");
      game.enemies.forEach((enemy) => {
        if (enemy.state === "eaten") enemy.respawn = Math.min(enemy.respawn, 0.8);
      });
      announce("Prism active. Hunters are vulnerable for eight seconds.");
    }
  }

  function clearSector() {
    if (game.phase !== "run") return;
    game.phase = "clear";
    game.phaseTimer = 2.7;
    const bonus = 500 * (game.levelIndex + 1);
    game.score += bonus;
    game.shake = 5;
    const position = screenPosition(game.player);
    addParticles(position.x, position.y, C.cyan, 36, 180);
    addFloater(`SECTOR BONUS +${bonus}`, position.x, position.y - 30, C.yellow);
    sound.sfx("clear");
    announce(`Sector ${game.levelIndex + 1} clear. Bonus ${bonus}.`);
  }

  function eatHunter(enemy) {
    enemy.state = "eaten";
    enemy.respawn = 3;
    game.combo += 1;
    const points = 200 * game.combo;
    game.score += points;
    game.shake = 7;
    const position = screenPosition(enemy);
    addParticles(position.x, position.y, C.blue, 22, 150);
    addFloater(`+${points}  x${game.combo}`, position.x, position.y - 22, C.blue);
    sound.sfx("eat");
    announce(`${HUNTERS[enemy.index].name} absorbed. Combo ${game.combo}.`);
  }

  function hitPlayer() {
    if (game.invulnerable > 0 || game.phase !== "run") return;
    game.lives -= 1;
    game.phase = "hit";
    game.phaseTimer = 1.25;
    game.powerTimer = 0;
    game.combo = 0;
    game.shake = 15;
    const position = screenPosition(game.player);
    addParticles(position.x, position.y, C.pink, 30, 180);
    sound.sfx("hit");
    announce(`Signal lost. ${game.lives} lives remaining.`);
  }

  function resetHunter(enemy) {
    const spawn = game.spawns.enemies[enemy.index];
    enemy.c = spawn.x;
    enemy.r = spawn.y;
    enemy.nc = spawn.x;
    enemy.nr = spawn.y;
    enemy.dir = { x: 0, y: 0 };
    enemy.desired = { x: 0, y: 0 };
    enemy.progress = 0;
    enemy.state = "active";
    enemy.roamTarget = null;
    enemy.roamClock = 0;
  }

  function updateGame(dt) {
    game.shake = Math.max(0, game.shake - dt * 28);
    game.flash = Math.max(0, game.flash - dt);
    if (game.phase === "ready") {
      game.phaseTimer -= dt;
      if (game.phaseTimer <= 0) {
        game.phase = "run";
        announce(`Sector ${game.levelIndex + 1}, ${game.map.name}. Go.`);
      }
      return;
    }
    if (game.phase === "hit") {
      game.phaseTimer -= dt;
      if (game.phaseTimer <= 0) {
        if (game.lives <= 0) endRun(false);
        else {
          resetEntities(true);
          game.phase = "run";
          announce("Back in the circuit. Two seconds of grace.");
        }
      }
      return;
    }
    if (game.phase === "clear") {
      game.phaseTimer -= dt;
      if (game.phaseTimer <= 0) {
        if (game.levelIndex >= MAPS.length - 1) endRun(true);
        else loadLevel(game.levelIndex + 1);
      }
      return;
    }
    if (game.phase !== "run") return;

    game.runTime += dt;
    game.invulnerable = Math.max(0, game.invulnerable - dt);
    if (game.powerTimer > 0) {
      game.powerTimer = Math.max(0, game.powerTimer - dt);
      if (game.powerTimer === 0) announce("Prism faded. Avoid the colored hunters.");
    }

    const direction = moveDirection();
    if (direction) game.player.desired = direction;
    moveEntity(game.player, dt);
    consumePlayerTile();
    if (game.phase !== "run") return;

    game.enemies.forEach((enemy) => {
      if (enemy.state === "eaten") {
        enemy.respawn -= dt;
        if (enemy.respawn <= 0) resetHunter(enemy);
        return;
      }
      if (enemy.index === 3) {
        enemy.roamClock -= dt;
        if (!enemy.roamTarget || enemy.roamClock <= 0) {
          const open = [];
          for (let r = 1; r < ROWS - 1; r += 1) {
            for (let c = 1; c < COLS - 1; c += 1) if (isOpen(c, r)) open.push({ x: c, y: r });
          }
          enemy.roamTarget = open[Math.floor(Math.random() * open.length)] || entityPosition(game.player);
          enemy.roamClock = 1.7 + Math.random() * 1.4;
        }
      }
      enemy.speed = enemy.baseSpeed * (game.powerTimer > 0 ? 0.62 : 1);
      moveEntity(enemy, dt, chooseEnemyDirection);
    });

    const playerPosition = screenPosition(game.player);
    for (const enemy of game.enemies) {
      if (enemy.state !== "active") continue;
      const position = screenPosition(enemy);
      if (Math.hypot(position.x - playerPosition.x, position.y - playerPosition.y) < 23) {
        if (game.powerTimer > 0) eatHunter(enemy);
        else {
          hitPlayer();
          break;
        }
      }
    }

    const trailPosition = screenPosition(game.player);
    game.player.trail.unshift(trailPosition);
    if (game.player.trail.length > 10) game.player.trail.pop();
    sound.music(true);
  }

  function updateEffects(dt) {
    game.particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.985;
      particle.vy *= 0.985;
      particle.life -= dt;
    });
    game.particles = game.particles.filter((particle) => particle.life > 0);
    game.floaters.forEach((floater) => {
      floater.y -= 28 * dt;
      floater.life -= dt;
    });
    game.floaters = game.floaters.filter((floater) => floater.life > 0);
  }

  function drawBackdrop() {
    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, "#070915");
    gradient.addColorStop(0.52, "#0d1025");
    gradient.addColorStop(1, "#080a18");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(103,247,232,.025)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    stars.forEach((star) => {
      const alpha = 0.12 + (Math.sin(game.time * 1.4 + star.phase) + 1) * 0.09;
      ctx.fillStyle = `rgba(170,190,255,${alpha})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    });
  }

  function drawLumen(x, y, scale = 1, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.rotate(game.time * 1.7);
    ctx.globalAlpha = alpha;
    ctx.shadowColor = C.cyan;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const angle = -Math.PI / 2 + i * Math.PI / 4;
      const radius = i % 2 === 0 ? 14 : 5.5;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = C.cyan;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  function hunterPath(index) {
    ctx.beginPath();
    if (index === 0) {
      ctx.moveTo(0, -13); ctx.lineTo(13, 11); ctx.lineTo(-13, 11); ctx.closePath();
    } else if (index === 1) {
      roundedPath(ctx, -12, -12, 24, 24, 5);
    } else if (index === 2) {
      for (let i = 0; i < 6; i += 1) {
        const angle = -Math.PI / 2 + i * Math.PI / 3;
        const x = Math.cos(angle) * 14;
        const y = Math.sin(angle) * 14;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else {
      ctx.moveTo(0, -14); ctx.lineTo(13, 0); ctx.lineTo(0, 14); ctx.lineTo(-13, 0); ctx.closePath();
    }
  }

  function drawHunter(x, y, index, scale = 1, vulnerable = false, alpha = 1) {
    const color = vulnerable ? C.blue : HUNTERS[index].color;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = vulnerable ? 22 : 13;
    hunterPath(index);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#11162a";
    ctx.beginPath(); ctx.arc(-4, -2, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -2, 2.2, 0, Math.PI * 2); ctx.fill();
    if (vulnerable) {
      ctx.strokeStyle = "#d5e6ff";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 5, 4, 0.2, Math.PI * 1.7); ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeader() {
    text("LUMEN", 28, 36, 25, C.white, "left", 900);
    text("//RUN", 112, 36, 25, C.pink, "left", 900);
    label(`SECTOR 0${game.levelIndex + 1}  /  ${game.map.name}`, W / 2, 36, C.muted, "center", 13);
    label(`SOUND ${sound.enabled ? "ON" : "OFF"}`, 1080, 36, sound.enabled ? C.cyan : C.muted, "right", 11);
    label(input.pad ? "PAD LINKED" : "PAD STANDBY", 1252, 36, input.pad ? C.green : C.muted, "right", 11);
    ctx.strokeStyle = C.line;
    ctx.beginPath(); ctx.moveTo(28, 58); ctx.lineTo(1252, 58); ctx.stroke();
  }

  function drawSidePanels() {
    label("SCORE", 30, 102);
    text(String(game.score).padStart(6, "0"), 30, 137, 32, C.white, "left", 900);
    label(`BEST ${String(game.highScore).padStart(6, "0")}`, 30, 174, C.muted, "left", 11);
    label("LIVES", 30, 224);
    for (let i = 0; i < 3; i += 1) {
      drawLumen(40 + i * 30, 254, 0.55, i < game.lives ? 1 : 0.18);
    }
    label("SPARKS LEFT", 30, 314);
    text(String(game.dotsLeft).padStart(3, "0"), 30, 348, 30, C.cyan, "left", 900);
    const progress = game.totalDots ? 1 - game.dotsLeft / game.totalDots : 0;
    fillRound(30, 378, 174, 7, 3, "#1b2140");
    fillRound(30, 378, 174 * progress, 7, 3, C.cyan);
    label(game.map.tag, 30, 414, C.muted, "left", 10);

    label("PRISM LINK", 1070, 102);
    if (game.powerTimer > 0) {
      text(`${game.powerTimer.toFixed(1)}s`, 1070, 137, 28, C.blue, "left", 900);
      label(`COMBO x${Math.max(1, game.combo)}`, 1070, 174, C.blue, "left", 11);
    } else {
      text("FIND A PRISM", 1070, 137, 17, C.muted, "left", 700);
      label("TURN THE TABLE", 1070, 174, C.muted, "left", 11);
    }
    fillRound(1070, 194, 182, 7, 3, "#1b2140");
    fillRound(1070, 194, 182 * (game.powerTimer / 8), 7, 3, C.blue);
    label("HUNTER SIGNALS", 1070, 242);
    HUNTERS.forEach((hunter, index) => {
      const y = 278 + index * 60;
      drawHunter(1084, y, index, 0.48, game.powerTimer > 0, 1);
      label(hunter.name, 1110, y - 7, hunter.color, "left", 12);
      label(hunter.role, 1110, y + 10, C.muted, "left", 9);
    });
  }

  function drawMaze() {
    ctx.fillStyle = "#070b17";
    ctx.fillRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
    ctx.save();
    ctx.translate(MAZE_X, MAZE_Y);
    if (game.wallLayer) ctx.drawImage(game.wallLayer, 0, 0);
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = game.grid[r][c];
        if (cell === 1) {
          const pulse = 1 + Math.sin(game.time * 4 + c * 0.7 + r) * 0.18;
          ctx.fillStyle = "rgba(103,247,232,.16)";
          ctx.beginPath(); ctx.arc((c + 0.5) * TILE, (r + 0.5) * TILE, 5 * pulse, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#b9fff5";
          ctx.beginPath(); ctx.arc((c + 0.5) * TILE, (r + 0.5) * TILE, 2.1 * pulse, 0, Math.PI * 2); ctx.fill();
        } else if (cell === 2) {
          const x = (c + 0.5) * TILE;
          const y = (r + 0.5) * TILE;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(game.time * 1.8);
          ctx.shadowColor = C.cyan;
          ctx.shadowBlur = 16;
          ctx.fillStyle = C.cyan;
          ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(9, 0); ctx.lineTo(0, 9); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "#ffffff";
          ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(4, 0); ctx.lineTo(0, 4); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#3a4b7b";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MAZE_X - 1, MAZE_Y - 1, MAZE_W + 2, MAZE_H + 2);

    if (game.player) {
      game.player.trail.forEach((position, index) => {
        ctx.globalAlpha = (1 - index / game.player.trail.length) * 0.16;
        ctx.fillStyle = C.cyan;
        ctx.beginPath(); ctx.arc(position.x, position.y, 7 - index * 0.45, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
      const playerPosition = screenPosition(game.player);
      const blink = game.invulnerable > 0 && Math.floor(game.time * 10) % 2 === 0;
      drawLumen(playerPosition.x, playerPosition.y, 1, blink ? 0.35 : 1);
    }
    game.enemies.forEach((enemy) => {
      if (enemy.state === "eaten") {
        const spawn = game.spawns.enemies[enemy.index];
        const x = MAZE_X + (spawn.x + 0.5) * TILE;
        const y = MAZE_Y + (spawn.y + 0.5) * TILE;
        ctx.strokeStyle = C.blue;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 8 + Math.sin(game.time * 5) * 2, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
      const position = screenPosition(enemy);
      drawHunter(position.x, position.y, enemy.index, 1, game.powerTimer > 0, 1);
    });
  }

  function drawEffects() {
    game.particles.forEach((particle) => {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    });
    ctx.globalAlpha = 1;
    game.floaters.forEach((floater) => {
      ctx.globalAlpha = clamp(floater.life, 0, 1);
      text(floater.value, floater.x, floater.y, 14, floater.color, "center", 900);
    });
    ctx.globalAlpha = 1;
  }

  function drawPhaseBanner() {
    if (game.phase === "run") return;
    const isClear = game.phase === "clear";
    const isHit = game.phase === "hit";
    const title = isClear ? "SECTOR CLEAR" : isHit ? "SIGNAL LOST" : `SECTOR 0${game.levelIndex + 1}`;
    const subtitle = isClear ? `+${500 * (game.levelIndex + 1)} BONUS  //  NEXT CIRCUIT` : isHit ? "REWINDING YOUR LIGHT" : `${game.map.name}  //  ${game.map.tag}`;
    ctx.fillStyle = "rgba(5,7,18,.64)";
    ctx.fillRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
    fillRound(MAZE_X + 190, MAZE_Y + 220, MAZE_W - 380, 116, 14, "rgba(16,19,38,.96)", isHit ? C.pink : C.cyan, 1.5);
    text(title, W / 2, MAZE_Y + 258, 30, isHit ? C.pink : C.cyan, "center", 900);
    label(subtitle, W / 2, MAZE_Y + 302, C.muted, "center", 12);
    if (!isClear && !isHit) label("PRESS A / ENTER TO SKIP", W / 2, MAZE_Y + 326, C.muted, "center", 10);
  }

  function drawMenu(items, x, y, width, selected, accent = C.cyan) {
    items.forEach((item, index) => {
      const itemY = y + index * 64;
      const active = index === selected;
      fillRound(x, itemY, width, 52, 8, active ? "rgba(103,247,232,.12)" : "rgba(16,19,38,.88)", active ? accent : C.line, active ? 1.5 : 1);
      text(item, x + 20, itemY + 26, 16, active ? C.white : C.muted, "left", active ? 900 : 700);
      if (active) text("›", x + width - 24, itemY + 25, 26, accent, "center", 900);
    });
  }

  function drawModal(titleValue, subtitle, items, selected, accent = C.cyan) {
    ctx.fillStyle = "rgba(3,5,15,.78)";
    ctx.fillRect(0, 0, W, H);
    fillRound(360, 164, 560, 400, 18, "rgba(16,19,38,.98)", accent, 1.5);
    label(subtitle, W / 2, 204, accent, "center", 11);
    text(titleValue, W / 2, 250, 38, C.white, "center", 900);
    drawMenu(items, 460, 304, 360, selected, accent);
    label("↑↓ / D-PAD  SELECT     A / ENTER  CONFIRM     B / ESC  BACK", W / 2, 530, C.muted, "center", 10);
  }

  function drawGame() {
    drawBackdrop();
    ctx.save();
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    drawHeader();
    drawSidePanels();
    drawMaze();
    drawEffects();
    ctx.restore();
    drawPhaseBanner();
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(103,247,232,${game.flash * 0.22})`;
      ctx.fillRect(0, 0, W, H);
    }
    label("ARROWS / WASD  MOVE     P / START  PAUSE     M  SOUND", W / 2, 704, C.muted, "center", 11);
    if (game.state === "paused") {
      drawModal("PAUSED", "SIGNAL SUSPENDED", ["RESUME", "RESTART RUN", "QUIT TO TITLE"], game.menuIndex);
    } else if (game.state === "gameover") {
      const titleValue = game.victory ? "RUN COMPLETE" : "SIGNAL LOST";
      const subtitle = game.victory ? "ALL THREE SECTORS LIT" : "THE CIRCUIT WENT DARK";
      ctx.fillStyle = "rgba(3,5,15,.78)";
      ctx.fillRect(0, 0, W, H);
      fillRound(360, 144, 560, 440, 18, "rgba(16,19,38,.98)", game.victory ? C.cyan : C.pink, 1.5);
      label(subtitle, W / 2, 184, game.victory ? C.cyan : C.pink, "center", 11);
      text(titleValue, W / 2, 228, 38, C.white, "center", 900);
      label("FINAL SCORE", W / 2, 274, C.muted, "center", 11);
      text(String(game.score).padStart(6, "0"), W / 2, 310, 36, C.yellow, "center", 900);
      drawMenu(game.victory ? ["RUN AGAIN", "TITLE SCREEN"] : ["RETRY RUN", "TITLE SCREEN"], 460, 354, 360, game.menuIndex, game.victory ? C.cyan : C.pink);
      label("A / ENTER  CONFIRM     B / ESC  TITLE", W / 2, 548, C.muted, "center", 10);
    }
  }

  function drawTitle() {
    drawBackdrop();
    label("AN ORIGINAL NEON MAZE CHASE", 80, 104, C.cyan, "left", 12);
    text("LUMEN", 74, 188, 88, C.white, "left", 900);
    text("//RUN", 74, 274, 88, C.pink, "left", 900);
    text("OUTRUN THE STATIC. LIGHT UP THE MAZE.", 82, 338, 16, C.muted, "left", 700);
    label(`BEST  ${String(game.highScore).padStart(6, "0")}`, 1248, 70, C.yellow, "right", 13);

    ctx.save();
    ctx.globalAlpha = 0.52;
    if (game.wallLayer) ctx.drawImage(game.wallLayer, 780, 174, 420, 304);
    ctx.restore();
    ctx.strokeStyle = C.line;
    ctx.strokeRect(780, 174, 420, 304);
    label("LIVE CIRCUIT  //  03 SECTORS", 800, 148, C.muted, "left", 11);
    const orbitX = 990 + Math.sin(game.time * 0.8) * 120;
    const orbitY = 326 + Math.cos(game.time * 0.8) * 82;
    drawLumen(orbitX, orbitY, 1.15, 1);
    HUNTERS.forEach((_, index) => {
      const angle = game.time * (0.35 + index * 0.05) + index * Math.PI / 2;
      drawHunter(990 + Math.cos(angle) * 158, 326 + Math.sin(angle) * 112, index, 0.72, false, 0.9);
    });
    label("COLLECT  /  DODGE  /  ABSORB", 990, 510, C.cyan, "center", 11);

    const items = ["START RUN", "HOW TO PLAY", `SOUND: ${sound.enabled ? "ON" : "OFF"}`];
    drawMenu(items, 80, 400, 400, game.menuIndex);
    label("ENTER / A  SELECT     ↑↓ / D-PAD  NAVIGATE", 80, 614, C.muted, "left", 11);
    label("KEYBOARD + 8BITDO / STANDARD GAMEPAD", 80, 680, C.muted, "left", 11);
    label(input.pad ? "CONTROLLER LINKED" : "CONTROLLER STANDBY", 1248, 680, input.pad ? C.green : C.muted, "right", 11);
  }

  function drawHowTo() {
    drawBackdrop();
    label("LUMEN//RUN  /  FIELD MANUAL", 80, 60, C.cyan, "left", 12);
    text("HOW TO PLAY", 80, 116, 40, C.white, "left", 900);
    fillRound(80, 154, 1120, 422, 16, "rgba(16,19,38,.92)", C.line, 1);
    label("CONTROLS", 116, 190, C.cyan, "left", 12);
    const controls = [
      ["MOVE", "ARROWS / WASD", "D-PAD / LEFT STICK"],
      ["CONFIRM", "ENTER / SPACE", "A"],
      ["BACK", "ESC", "B"],
      ["PAUSE", "P / ESC", "START"]
    ];
    controls.forEach((row, index) => {
      const y = 232 + index * 50;
      label(row[0], 116, y, C.muted, "left", 11);
      text(row[1], 250, y, 15, C.white, "left", 700);
      text(row[2], 500, y, 15, C.cyan, "left", 700);
    });
    ctx.strokeStyle = C.line;
    ctx.beginPath(); ctx.moveTo(650, 188); ctx.lineTo(650, 536); ctx.stroke();
    label("THE CIRCUIT", 690, 190, C.pink, "left", 12);
    const rules = [
      "Collect every small spark to clear a sector.",
      "Prisms turn hunters blue for 8 seconds.",
      "Absorb blue hunters to build a combo.",
      "Clear three sectors to complete the run."
    ];
    rules.forEach((rule, index) => {
      const y = 232 + index * 50;
      ctx.fillStyle = index === 1 ? C.cyan : index === 2 ? C.blue : C.pink;
      ctx.beginPath(); ctx.arc(700, y, 4, 0, Math.PI * 2); ctx.fill();
      text(rule, 718, y, 15, C.white, "left", 700);
    });
    drawLumen(730, 488, 0.8, 1);
    label("LUMEN", 758, 488, C.cyan, "left", 11);
    ctx.fillStyle = C.cyan;
    ctx.save(); ctx.translate(890, 488); ctx.rotate(Math.PI / 4); ctx.fillRect(-7, -7, 14, 14); ctx.restore();
    label("PRISM", 918, 488, C.cyan, "left", 11);
    drawHunter(1050, 488, 0, 0.65, true, 1);
    label("VULNERABLE", 1080, 488, C.blue, "left", 11);
    fillRound(80, 602, 1120, 60, 10, "rgba(16,19,38,.92)", C.line, 1);
    label("A / ENTER / B / ESC  RETURN TO TITLE", W / 2, 632, C.muted, "center", 12);
    label("HEADPHONES RECOMMENDED  //  ALL AUDIO IS GENERATED LOCALLY", W / 2, 686, C.muted, "center", 10);
  }

  function render() {
    if (game.state === "title") drawTitle();
    else if (game.state === "howto") drawHowTo();
    else drawGame();
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * W / rect.width,
      y: (event.clientY - rect.top) * H / rect.height
    };
  }

  function pointerMenuIndex(position, startY, count) {
    if (position.x < 80 || position.x > 480 && game.state === "title") return -1;
    const index = Math.floor((position.y - startY) / 64);
    return index >= 0 && index < count ? index : -1;
  }

  canvas.addEventListener("pointermove", (event) => {
    input.pointer = pointerPosition(event);
    const inMenu = game.state === "title" || game.state === "paused" || game.state === "gameover" || game.state === "howto";
    canvas.style.cursor = inMenu ? "pointer" : "default";
  });

  canvas.addEventListener("pointerdown", (event) => {
    canvas.focus();
    sound.unlock();
    const position = pointerPosition(event);
    if (game.state === "title") {
      const index = pointerMenuIndex(position, 400, 3);
      if (index >= 0) { game.menuIndex = index; handleConfirm(); }
    } else if (game.state === "howto") {
      handleBack();
    } else if (game.state === "paused") {
      const index = Math.floor((position.y - 304) / 64);
      if (position.x >= 460 && position.x <= 820 && index >= 0 && index < 3) {
        game.menuIndex = index;
        handleConfirm();
      }
    } else if (game.state === "gameover") {
      const index = Math.floor((position.y - 354) / 64);
      if (position.x >= 460 && position.x <= 820 && index >= 0 && index < 2) {
        game.menuIndex = index;
        handleConfirm();
      }
    }
  });

  window.addEventListener("keydown", (event) => {
    const gameKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter", "Escape", "KeyW", "KeyA", "KeyS", "KeyD", "KeyP", "KeyM"];
    if (gameKeys.includes(event.code)) event.preventDefault();
    sound.unlock();
    if (event.code === "KeyM" && !event.repeat) {
      sound.toggle();
      return;
    }
    const direction = keyDirection(event.code);
    if (direction) {
      if (!input.keys.has(event.code)) input.movementStack.push(event.code);
      input.keys.add(event.code);
      if (!event.repeat && game.state !== "playing") menuDirection(direction);
      return;
    }
    if (event.repeat) return;
    if (event.code === "Enter" || event.code === "Space") handleConfirm();
    else if (event.code === "Escape") {
      if (game.state === "playing" || game.state === "paused") handlePause();
      else handleBack();
    } else if (event.code === "KeyP") handlePause();
  });

  window.addEventListener("keyup", (event) => {
    input.keys.delete(event.code);
    input.movementStack = input.movementStack.filter((code) => code !== event.code);
  });

  window.addEventListener("blur", () => {
    input.keys.clear();
    input.movementStack = [];
    if (game.state === "playing") pauseGame();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game.state === "playing") pauseGame();
  });

  window.addEventListener("gamepadconnected", (event) => {
    announce(`Controller connected: ${event.gamepad.id}.`);
  });
  window.addEventListener("gamepaddisconnected", () => {
    input.pad = null;
    announce("Controller disconnected. Keyboard controls remain active.");
  });

  // Prepare a real maze behind the title, then start the animation loop.
  loadLevel(0);
  game.state = "title";
  let previousTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;
    game.time += dt;
    pollGamepad();
    if (game.state === "playing") updateGame(dt);
    if (game.state !== "paused") updateEffects(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
