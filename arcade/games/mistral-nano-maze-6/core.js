/* LUMEN//RUN shared deterministic simulation. No DOM or audio dependencies. */
(function (root, factory) {
  const data = typeof module === "object" && module.exports
    ? require("./maze-data.js")
    : root.LUMEN_DATA;
  const api = factory(data);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LumenCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (data) {
  "use strict";

  const DIRECTIONS = {
    up: { name: "up", x: 0, y: -1 },
    down: { name: "down", x: 0, y: 1 },
    left: { name: "left", x: -1, y: 0 },
    right: { name: "right", x: 1, y: 0 }
  };
  const DIR_LIST = Object.values(DIRECTIONS);
  const FIXED_STEP = 1 / 120;
  const INPUT_BUFFER = 1.4;
  const PLAYER_SPEED = 6.5;
  const HIT_DISTANCE = 0.34; // Sum of two sub-tile circular hitbox radii.
  const CORNERS = [
    { x: 1, y: 1 }, { x: 29, y: 1 },
    { x: 1, y: 21 }, { x: 29, y: 21 }
  ];
  const TUNING = [
    { wander: 15, hunt: 11, enemySpeed: 3.35, power: 9.0, release: [5.0, 8.0, 11.0, 15.0] },
    { wander: 8, hunt: 8.5, enemySpeed: 5.0, power: 5.8, release: [2.2, 4.0, 5.8, 7.6] },
    { wander: 5.5, hunt: 7.5, enemySpeed: 5.45, power: 5.0, release: [1.8, 3.2, 4.6, 6.0] },
    { wander: 3.5, hunt: 6.5, enemySpeed: 6.25, power: 4.0, release: [1.4, 2.6, 3.8, 5.0] }
  ];
  const HUNTERS = [
    { name: "RHO", role: "DIRECT", color: "#ff5cae" },
    { name: "VEGA", role: "PREDICT", color: "#a58cff" },
    { name: "KITE", role: "FLANK", color: "#ffd166" },
    { name: "WILD", role: "ROAM", color: "#8bf0b0" }
  ];

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
  const opposite = (a, b) => !!a && !!b && a.x === -b.x && a.y === -b.y;
  const sameDirection = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;

  function wrapDelta(value, center, size) {
    let delta = value - center;
    if (size > 1) {
      delta = mod(delta + size / 2, size) - size / 2;
    }
    return delta;
  }

  function distanceBetween(a, b, cols) {
    const dx = wrapDelta(a.x, b.x, cols);
    const dy = a.y - b.y;
    return Math.hypot(dx, dy);
  }

  function parseLevel(level) {
    const grid = [];
    let player = null;
    for (let r = 0; r < level.rows.length; r += 1) {
      const row = [];
      for (let c = 0; c < level.rows[r].length; c += 1) {
        const cell = level.rows[r][c];
        if (cell === "#") row.push(0);
        else if (cell === ".") row.push(1);
        else if (cell === "*") row.push(2);
        else {
          row.push(3);
          if (cell === "P") player = { x: c, y: r };
        }
      }
      grid.push(row);
    }
    if (!player) player = { ...level.player };
    return { grid, player };
  }

  function makePlayer(spawn) {
    return {
      kind: "player", c: spawn.x, r: spawn.y,
      fromX: spawn.x, fromY: spawn.y, toX: spawn.x, toY: spawn.y,
      progress: 0, dir: null, stopped: false, turning: false,
      trail: []
    };
  }

  class Run {
    constructor(levelIndex = 0, options = {}) {
      if (!data.levels[levelIndex]) throw new Error(`Unknown level ${levelIndex}`);
      this.levelIndex = levelIndex;
      this.level = data.levels[levelIndex];
      this.cols = this.level.rows[0].length;
      this.rows = this.level.rows.length;
      this.tuning = TUNING[levelIndex] || TUNING[TUNING.length - 1];
      const parsed = parseLevel(this.level);
      this.grid = parsed.grid;
      this.floorCells = [];
      for (let r = 0; r < this.rows; r += 1) {
        for (let c = 0; c < this.cols; c += 1) if (this.grid[r][c] !== 0) this.floorCells.push({ x: c, y: r });
      }
      this.playerSpawn = parsed.player;
      this.totalDots = this.grid.flat().filter((cell) => cell === 1).length;
      this.dotsLeft = this.totalDots;
      this.score = options.score || 0;
      this.lives = options.lives === undefined ? 3 : options.lives;
      this.nextLifeScore = options.nextLifeScore || 1500;
      this.state = "ready";
      this.phaseTimer = 1.8;
      this.runTime = 0;
      this.levelTime = 0;
      this.invulnerable = 0;
      this.powerTimer = 0;
      this.powerDuration = this.tuning.power;
      this.combo = 0;
      this.dashCharge = 45;
      this.dashTimer = 0;
      this.deathsThisMaze = 0;
      this.mode = "wander";
      this.modeTimer = this.tuning.wander;
      this.events = [];
      this.accumulator = 0;
      this.heldDirection = null;
      this.buffer = null;
      this.rngState = (options.seed === undefined ? 0x4c554d45 : options.seed) >>> 0;
      this.player = makePlayer(this.playerSpawn);
      this.enemies = HUNTERS.map((_, index) => this.makeEnemy(index));
      this.emit("ready", { level: levelIndex + 1, name: this.level.name });
    }

    random() {
      // A tiny deterministic PRNG keeps headless replays reproducible.
      let x = this.rngState || 0x6d2b79f5;
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      this.rngState = x >>> 0;
      return this.rngState / 4294967296;
    }

    emit(type, detail = {}) {
      this.events.push({ type, ...detail });
    }

    drainEvents() {
      const events = this.events;
      this.events = [];
      return events;
    }

    makeEnemy(index) {
      const home = this.level.homes[index];
      const gate = this.level.gates[index];
      if (!home || !gate || this.grid[home.y][home.x] !== 0 || this.grid[gate.y][gate.x] === 0) {
        throw new Error(`Invalid home/gate for hunter ${index + 1}`);
      }
      const enemy = {
        kind: "enemy", index, home, gate,
        c: home.x, r: home.y,
        fromX: home.x, fromY: home.y, toX: home.x, toY: home.y,
        progress: 0, dir: null, stopped: false, turning: false,
        state: "home", releaseTimer: this.tuning.release[index],
        releaseProgress: 0, respawnTimer: 0,
        baseSpeed: this.tuning.enemySpeed + index * 0.04,
        releaseDir: { x: Math.sign(gate.x - home.x), y: Math.sign(gate.y - home.y) },
        corner: this.nearestFloorTo(CORNERS[index].x, CORNERS[index].y), trail: [], roamTarget: null, roamClock: 0
      };
      return enemy;
    }

    resetHunter(enemy, delay = null) {
      const home = enemy.home;
      enemy.c = home.x; enemy.r = home.y;
      enemy.fromX = home.x; enemy.fromY = home.y;
      enemy.toX = home.x; enemy.toY = home.y;
      enemy.progress = 0; enemy.dir = null; enemy.stopped = false; enemy.turning = false;
      enemy.state = "home";
      enemy.releaseTimer = delay === null ? this.tuning.release[enemy.index] : delay;
      enemy.releaseProgress = 0; enemy.respawnTimer = 0;
      enemy.trail = []; enemy.roamTarget = null; enemy.roamClock = 0;
    }

    nearestFloorTo(x, y) {
      let best = this.floorCells[0] || { x, y };
      let bestDistance = Infinity;
      for (const cell of this.floorCells) {
        const d = (cell.x - x) ** 2 + (cell.y - y) ** 2;
        if (d < bestDistance) { best = cell; bestDistance = d; }
      }
      return { x: best.x, y: best.y };
    }

    resetPlayer() {
      this.player = makePlayer(this.playerSpawn);
      this.buffer = null;
      this.heldDirection = null;
      this.dashTimer = 0;
    }

    resetAfterDeath() {
      this.resetPlayer();
      this.enemies.forEach((enemy) => { this.resetHunter(enemy); });
      this.powerTimer = 0;
      this.combo = 0;
      this.mode = "wander";
      this.modeTimer = this.tuning.wander;
      this.invulnerable = 2.2;
      this.dashCharge = Math.max(this.dashCharge, 35);
      this.state = "run";
      this.emit("reset", { lives: this.lives });
    }

    neighbors(c, r) {
      const result = [];
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return result;
      for (const dir of DIR_LIST) {
        let nc = c + dir.x;
        const nr = r + dir.y;
        if (nc < 0 || nc >= this.cols) {
          // A tunnel exists only when both edge cells of the row are floor.
          if (nr < 0 || nr >= this.rows || this.grid[r][0] === 0 || this.grid[r][this.cols - 1] === 0) continue;
          nc = mod(nc, this.cols);
        }
        if (nr < 0 || nr >= this.rows || this.grid[nr][nc] === 0) continue;
        result.push({ dir, c: nc, r: nr });
      }
      return result;
    }

    isOpen(c, r, dir) {
      return this.neighbors(c, r).some((n) => sameDirection(n.dir, dir));
    }

    isCorner(c, r) {
      const ns = this.neighbors(c, r);
      return ns.length === 2 && !opposite(ns[0].dir, ns[1].dir);
    }

    isDecision(c, r) {
      const ns = this.neighbors(c, r);
      return ns.length >= 3 || (ns.length === 2 && !opposite(ns[0].dir, ns[1].dir));
    }

    position(entity) {
      if (entity.kind === "enemy" && entity.state === "home") {
        return { x: entity.home.x, y: entity.home.y };
      }
      if (entity.kind === "enemy" && entity.state === "releasing") {
        const t = clamp(entity.releaseProgress, 0, 1);
        return {
          x: lerp(entity.home.x, entity.gate.x, t),
          y: lerp(entity.home.y, entity.gate.y, t)
        };
      }
      return {
        x: lerp(entity.fromX, entity.toX, entity.progress),
        y: lerp(entity.fromY, entity.toY, entity.progress)
      };
    }

    setHeldDirection(name) {
      if (!name) {
        this.heldDirection = null;
        return;
      }
      const dir = DIRECTIONS[name];
      if (!dir) return;
      this.heldDirection = name;
      // A tap is a one-shot request.  If the previous key is still held when
      // the tap is released, its held direction must not overwrite that tap.
      if (this.buffer?.source === "tap") {
        if (this.buffer.name === name) this.buffer.time = INPUT_BUFFER;
      } else {
        this.buffer = { name, time: INPUT_BUFFER, source: "held" };
      }
      const tapPending = this.buffer?.source === "tap" && this.buffer.name !== name;
      if (!tapPending && this.player.dir && opposite(this.player.dir, dir) && this.player.progress <= 0.000001 && this.isOpen(this.player.c, this.player.r, dir)) {
        this.reverseEntity(this.player, dir);
      }
    }

    tapDirection(name) {
      const dir = DIRECTIONS[name];
      if (!dir) return;
      this.buffer = { name, time: INPUT_BUFFER, source: "tap" };
      if (this.player.dir && opposite(this.player.dir, dir) && this.player.progress <= 0.000001 && this.isOpen(this.player.c, this.player.r, dir)) {
        this.reverseEntity(this.player, dir);
      }
    }

    useDash() {
      if (this.state !== "run" || this.dashCharge < 100 || this.dashTimer > 0) return false;
      this.dashCharge = 0;
      this.dashTimer = 0.34;
      this.invulnerable = Math.max(this.invulnerable, 0.42);
      this.emit("dash", {});
      return true;
    }

    reverseEntity(entity, dir) {
      if (!entity.dir || (entity.kind === "enemy" && entity.state !== "active")) return;
      const moving = entity.progress > 0.000001 && (entity.toX !== entity.fromX || entity.toY !== entity.fromY);
      if (moving) {
        const oldFromX = entity.fromX;
        const oldFromY = entity.fromY;
        entity.fromX = entity.toX;
        entity.fromY = entity.toY;
        entity.toX = oldFromX;
        entity.toY = oldFromY;
        const shift = mod(entity.fromX, this.cols) - entity.fromX;
        entity.fromX += shift;
        entity.toX += shift;
        entity.c = mod(entity.fromX, this.cols);
        entity.r = entity.fromY;
        entity.progress = 1 - entity.progress;
        entity.dir = dir;
        entity.stopped = false;
        entity.turning = false;
      } else {
        entity.dir = dir;
        entity.toX = entity.fromX + dir.x;
        entity.toY = entity.fromY + dir.y;
        entity.progress = 0;
        entity.stopped = false;
        entity.turning = false;
      }
    }

    arrive(entity) {
      entity.fromX = entity.toX;
      entity.fromY = entity.toY;
      const shift = mod(entity.fromX, this.cols) - entity.fromX;
      entity.fromX += shift;
      entity.c = mod(entity.fromX, this.cols);
      entity.r = entity.fromY;
      entity.toX = entity.fromX;
      entity.toY = entity.fromY;
      entity.progress = 0;
      entity.turning = false;
    }

    preparePlayer() {
      const p = this.player;
      const ns = this.neighbors(p.c, p.r);
      const open = ns.map((n) => n.dir);
      const decision = this.isDecision(p.c, p.r);
      let choice = null;
      if (this.buffer) {
        const wanted = DIRECTIONS[this.buffer.name];
        const wantedOpen = open.some((dir) => sameDirection(dir, wanted));
        if (wantedOpen && (decision || (p.dir && opposite(p.dir, wanted)))) choice = wanted;
      }
      if (!choice && p.dir && open.some((dir) => sameDirection(dir, p.dir))) choice = p.dir;
      // Never invent a steering choice for Lumen. At a corner or junction
      // with no buffered input, keep the current heading if possible; if it
      // is blocked, stop and wait for the player.
      if (!choice && !p.dir && ns.length && this.buffer) {
        // A deliberate input starts or restarts movement. With no input,
        // Lumen waits at the spawn rather than wandering on their own.
        const wanted = DIRECTIONS[this.buffer.name];
        if (open.some((dir) => sameDirection(dir, wanted))) choice = wanted;
      }
      if (!choice) {
        p.dir = null;
        p.toX = p.fromX; p.toY = p.fromY;
        p.progress = 0; p.stopped = true;
        return;
      }
      const turning = !!p.dir && !sameDirection(p.dir, choice) && !opposite(p.dir, choice);
      p.dir = choice;
      p.toX = p.fromX + choice.x;
      p.toY = p.fromY + choice.y;
      p.progress = 0;
      p.stopped = false;
      p.turning = turning;
      if (decision && this.buffer && sameDirection(choice, DIRECTIONS[this.buffer.name])) {
        const bufferedName = this.buffer.name;
        if (this.buffer.source === "tap") {
          // Consume the one-shot request.  A still-held direction continues as
          // a held buffer; a released tap must not leak into a later junction.
          this.buffer = this.heldDirection === bufferedName
            ? { name: bufferedName, time: INPUT_BUFFER, source: "held" }
            : null;
        } else if (!this.heldDirection) {
          this.buffer = null;
        }
      }
    }

    huntTarget(enemy) {
      const p = this.player;
      const pp = this.position(p);
      const pd = p.dir || DIRECTIONS.right;
      if (enemy.index === 1) {
        return { x: pp.x + pd.x * 4, y: pp.y + pd.y * 4 };
      }
      if (enemy.index === 2) {
        // Kite aims at a flank point, not directly at Lumen.
        return { x: pp.x + pd.x * 2 - pd.y * 4, y: pp.y + pd.y * 2 + pd.x * 4 };
      }
      if (enemy.index === 3) {
        const ep = this.position(enemy);
        // Wild roams when far away, but gives up the chase at close range.
        if (distanceBetween(ep, pp, this.cols) < 5) return enemy.corner;
        if (!enemy.roamTarget || this.runTime >= enemy.roamClock) {
          enemy.roamTarget = this.floorCells[Math.floor(this.random() * this.floorCells.length)];
          enemy.roamClock = this.runTime + 1.8 + this.random() * 1.2;
        }
        return enemy.roamTarget;
      }
      return pp;
    }

    targetDistance(c, r, target) {
      const dx = wrapDelta(c, target.x, this.cols);
      const dy = r - target.y;
      return dx * dx + dy * dy;
    }

    chooseEnemyDirection(enemy, supplied = null) {
      let ns = supplied || this.neighbors(enemy.c, enemy.r);
      if (!ns.length) return null;
      if (enemy.dir) {
        const forward = ns.filter((n) => !opposite(n.dir, enemy.dir));
        if (forward.length) ns = forward;
      }
      const pp = this.position(this.player);
      if (this.powerTimer > 0) {
        return ns.slice().sort((a, b) => {
          const da = distanceBetween({ x: a.c, y: a.r }, pp, this.cols);
          const db = distanceBetween({ x: b.c, y: b.r }, pp, this.cols);
          return db - da || ((a.c * 13 + a.r * 7 + enemy.index) % 5) - ((b.c * 13 + b.r * 7 + enemy.index) % 5);
        })[0].dir;
      }
      const target = this.mode === "wander" ? enemy.corner : this.huntTarget(enemy);
      return ns.slice().sort((a, b) => {
        const da = this.targetDistance(a.c, a.r, target);
        const db = this.targetDistance(b.c, b.r, target);
        const tieA = ((a.c * 17 + a.r * 31 + enemy.index * 13) % 7) * 0.0001;
        const tieB = ((b.c * 17 + b.r * 31 + enemy.index * 13) % 7) * 0.0001;
        // Yield to a nearby hunter already using the same corridor.
        let crowdA = 0, crowdB = 0;
        for (const other of this.enemies) {
          if (other.index === enemy.index || other.state !== "active" || !other.dir) continue;
          const op = this.position(other);
          if (distanceBetween({ x: a.c, y: a.r }, op, this.cols) < 2.2 && sameDirection(a.dir, other.dir)) crowdA += 2.5;
          if (distanceBetween({ x: b.c, y: b.r }, op, this.cols) < 2.2 && sameDirection(b.dir, other.dir)) crowdB += 2.5;
        }
        return da + tieA + crowdA - db - tieB - crowdB;
      })[0].dir;
    }

    prepareEnemy(enemy) {
      const ns = this.neighbors(enemy.c, enemy.r);
      if (!ns.length) {
        enemy.dir = null; enemy.stopped = true;
        enemy.toX = enemy.fromX; enemy.toY = enemy.fromY;
        return;
      }
      // Target-based decisions belong at junctions. A release gate is a
      // straight corridor, so give it a deterministic inward heading instead
      // of letting the hunter make an ordinary corridor decision.
      const decision = this.isDecision(enemy.c, enemy.r);
      let choice = null;
      if (!enemy.dir && !decision) {
        const release = enemy.releaseDir || { x: enemy.gate.x < this.cols / 2 ? 1 : -1, y: 0 };
        const inward = DIR_LIST.find((dir) => dir.x === release.x && dir.y === release.y);
        choice = (ns.find((n) => sameDirection(n.dir, inward)) || ns[0]).dir;
      } else if (!enemy.dir || decision) choice = this.chooseEnemyDirection(enemy, ns);
      else if (ns.some((n) => sameDirection(n.dir, enemy.dir))) choice = enemy.dir;
      else {
        const forward = ns.find((n) => !opposite(n.dir, enemy.dir));
        choice = (forward || ns[0]).dir;
      }
      if (!choice) choice = ns[0].dir;
      const turning = !!enemy.dir && !sameDirection(enemy.dir, choice) && !opposite(enemy.dir, choice);
      enemy.dir = choice;
      enemy.toX = enemy.fromX + choice.x;
      enemy.toY = enemy.fromY + choice.y;
      enemy.progress = 0;
      enemy.stopped = false;
      enemy.turning = turning;
    }

    inTunnel(entity) {
      return entity.c === 0 || entity.c === this.cols - 1 ||
        entity.fromX < 0 || entity.toX < 0 || entity.fromX >= this.cols || entity.toX >= this.cols;
    }

    speedFor(entity) {
      if (entity.kind === "player") return PLAYER_SPEED * (this.dashTimer > 0 ? 2.75 : 1);
      let speed = entity.baseSpeed * (1 - Math.min(0.09, this.deathsThisMaze * 0.03));
      if (this.mode === "wander") speed *= 0.82;
      if (this.powerTimer > 0) speed *= 0.52;
      if (entity.turning) speed *= 0.58;
      if (this.inTunnel(entity)) speed *= 0.45;
      return speed;
    }

    advanceEntity(entity, dt, isPlayer = false) {
      // Buffered input is consumed at the next tile centre.  In particular,
      // do not repeatedly snap an approaching player back to the old centre.
      let remaining = dt;
      let guard = 0;
      while (remaining > 0.0000001 && guard < 12) {
        guard += 1;
        if (entity.progress === 0) {
          if (isPlayer) this.preparePlayer();
          else this.prepareEnemy(entity);
          if (entity.stopped || (entity.toX === entity.fromX && entity.toY === entity.fromY)) return;
        }
        const speed = this.speedFor(entity);
        const needed = 1 - entity.progress;
        const travel = speed * remaining;
        if (travel < needed) {
          entity.progress += travel;
          return;
        }
        remaining -= needed / speed;
        this.arrive(entity);
        if (isPlayer) {
          this.consumePlayerTile();
          if (this.state !== "run") return;
        }
      }
    }

    addScore(points) {
      this.score += points;
      while (this.score >= this.nextLifeScore) {
        this.lives += 1;
        this.nextLifeScore += 3000;
        this.emit("life", { lives: this.lives });
      }
    }

    consumePlayerTile() {
      if (this.state !== "run") return;
      const p = this.player;
      const cell = this.grid[p.r][p.c];
      if (cell === 1) {
        this.grid[p.r][p.c] = 4;
        this.dotsLeft -= 1;
        this.dashCharge = Math.min(100, this.dashCharge + 4);
        this.addScore(10);
        this.emit("dot", { left: this.dotsLeft });
        if (this.dotsLeft === 0) this.clearSector();
      } else if (cell === 2) {
        this.grid[p.r][p.c] = 4;
        this.powerTimer = this.powerDuration;
        this.combo = 0;
        this.addScore(200);
        // Fleeing is chosen at the next junction; no hidden mid-corridor turn.
        this.emit("power", { duration: this.powerDuration });
      }
    }

    clearSector() {
      if (this.state !== "run") return;
      this.state = "clear";
      this.phaseTimer = 2.2;
      this.addScore(500 * (this.levelIndex + 1));
      this.emit("clear", { level: this.levelIndex + 1, bonus: 500 * (this.levelIndex + 1) });
    }

    eatHunter(enemy) {
      enemy.state = "eaten";
      enemy.respawnTimer = 2.5;
      enemy.dir = null;
      enemy.toX = enemy.fromX; enemy.toY = enemy.fromY;
      enemy.progress = 0;
      this.combo += 1;
      const points = 200 * (2 ** (this.combo - 1));
      this.addScore(points);
      this.emit("eat", { hunter: HUNTERS[enemy.index].name, combo: this.combo, points });
    }

    hitPlayer() {
      if (this.invulnerable > 0 || this.state !== "run" || this.dashTimer > 0) return;
      this.lives -= 1;
      this.deathsThisMaze += 1;
      this.state = "hit";
      this.phaseTimer = 1.4;
      this.powerTimer = 0;
      this.combo = 0;
      this.emit("hit", { lives: this.lives });
    }

    toggleMode() {
      this.mode = this.mode === "wander" ? "hunt" : "wander";
      this.modeTimer = this.mode === "wander" ? this.tuning.wander : this.tuning.hunt;
      this.emit("mode", { mode: this.mode });
    }

    updateEnemies(dt) {
      for (const enemy of this.enemies) {
        if (enemy.state === "eaten") {
          enemy.respawnTimer -= dt;
          if (enemy.respawnTimer <= 0) this.resetHunter(enemy, 1.5 + enemy.index * 0.75);
          continue;
        }
        if (enemy.state === "home") {
          enemy.releaseTimer -= dt;
          if (enemy.releaseTimer <= 0) {
            enemy.state = "releasing";
            enemy.releaseProgress = 0;
            this.emit("release", { hunter: HUNTERS[enemy.index].name });
          }
          continue;
        }
        if (enemy.state === "releasing") {
          enemy.releaseProgress += dt / 0.45;
          if (enemy.releaseProgress >= 1) {
            enemy.state = "active";
            enemy.c = enemy.gate.x; enemy.r = enemy.gate.y;
            enemy.fromX = enemy.gate.x; enemy.fromY = enemy.gate.y;
            enemy.toX = enemy.gate.x; enemy.toY = enemy.gate.y;
            enemy.progress = 0; enemy.dir = null; enemy.stopped = false;
            this.emit("entered", { hunter: HUNTERS[enemy.index].name });
          }
          continue;
        }
        if (enemy.state === "active") this.advanceEntity(enemy, dt, false);
      }
    }

    checkCollisions() {
      if (this.state !== "run") return;
      const pp = this.position(this.player);
      for (const enemy of this.enemies) {
        if (enemy.state !== "active") continue;
        const ep = this.position(enemy);
        if (distanceBetween(ep, pp, this.cols) >= HIT_DISTANCE) continue;
        if (this.dashTimer > 0) continue;
        if (this.powerTimer > 0) this.eatHunter(enemy);
        else if (this.invulnerable <= 0) {
          this.hitPlayer();
          break;
        }
      }
    }

    step(dt) {
      // Fixed-step endpoints are kept separately for interpolated drawing.
      for (const entity of [this.player, ...this.enemies]) {
        const p = this.position(entity);
        entity.visualFromX = p.x; entity.visualFromY = p.y;
        entity.visualToX = p.x; entity.visualToY = p.y;
      }
      if (this.state === "ready") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.state = "run";
          this.emit("go", { level: this.levelIndex + 1 });
        }
        return;
      }
      if (this.state === "hit") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.lives <= 0) {
            this.state = "gameover";
            this.emit("gameover", { score: this.score });
          } else this.resetAfterDeath();
        }
        return;
      }
      if (this.state === "clear") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.levelIndex >= data.levels.length - 1) {
            this.state = "victory";
            this.emit("victory", { score: this.score });
          } else {
            this.state = "levelClear";
            this.emit("levelClear", { level: this.levelIndex + 1, score: this.score, lives: this.lives, nextLifeScore: this.nextLifeScore });
          }
        }
        return;
      }
      if (this.state !== "run") return;

      this.runTime += dt;
      this.levelTime += dt;
      this.invulnerable = Math.max(0, this.invulnerable - dt);
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (this.powerTimer > 0) {
        this.powerTimer = Math.max(0, this.powerTimer - dt);
        if (this.powerTimer === 0) {
          this.emit("powerEnd");
        }
      } else {
        this.modeTimer -= dt;
        if (this.modeTimer <= 0) this.toggleMode();
      }

      this.advanceEntity(this.player, dt, true);
      if (this.state !== "run") return;
      this.updateEnemies(dt);
      this.checkCollisions();
      for (const entity of [this.player, ...this.enemies]) {
        const p = this.position(entity);
        entity.visualToX = p.x; entity.visualToY = p.y;
      }
    }

    update(dt, heldDirection = null) {
      this.setHeldDirection(heldDirection);
      this.accumulator += clamp(dt, 0, 0.25);
      let guard = 0;
      while (this.accumulator >= FIXED_STEP && guard < 40) {
        if (this.buffer && (this.buffer.source === "tap" || !this.heldDirection)) {
          this.buffer.time -= FIXED_STEP;
          if (this.buffer.time <= 0) this.buffer = null;
        }
        this.step(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        guard += 1;
      }
    }

    renderPosition(entity, alpha = 1) {
      const t = clamp(alpha, 0, 1);
      const fromX = entity.visualFromX === undefined ? entity.fromX : entity.visualFromX;
      const fromY = entity.visualFromY === undefined ? entity.fromY : entity.visualFromY;
      const to = this.position(entity);
      const toX = entity.visualToX === undefined ? to.x : entity.visualToX;
      const toY = entity.visualToY === undefined ? to.y : entity.visualToY;
      const dx = wrapDelta(toX, fromX, this.cols);
      return { x: fromX + dx * t, y: fromY + (toY - fromY) * t };
    }

    snapshot() {
      const pp = this.position(this.player);
      return {
        state: this.state, level: this.levelIndex + 1, name: this.level.name,
        score: this.score, lives: this.lives, dotsLeft: this.dotsLeft,
        totalDots: this.totalDots, powerTimer: this.powerTimer,
        powerDuration: this.powerDuration, dashCharge: this.dashCharge,
        dashTimer: this.dashTimer, deathsThisMaze: this.deathsThisMaze,
        mode: this.mode,
        modeTimer: this.modeTimer, runTime: this.runTime,
        player: { c: this.player.c, r: this.player.r, x: pp.x, y: pp.y, dir: this.player.dir?.name || null },
        enemies: this.enemies.map((enemy) => {
          const p = this.position(enemy);
          return { name: HUNTERS[enemy.index].name, state: enemy.state, x: p.x, y: p.y, dir: enemy.dir?.name || null };
        })
      };
    }
  }

  return {
    Run, DIRECTIONS, DIR_LIST, HUNTERS, TUNING, CORNERS,
    FIXED_STEP, INPUT_BUFFER, PLAYER_SPEED, HIT_DISTANCE,
    distanceBetween, wrapDelta, opposite, parseLevel
  };
});
