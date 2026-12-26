/* Moonward — an original, dependency-free canvas platformer. */
(() => {
  const W = 1280;
  const H = 720;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const statusElement = document.getElementById('status');
  const LEVELS = window.MOONWARD_LEVELS;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, amount) => a + (b - a) * amount;
  const approach = (value, target, amount) => value < target ? Math.min(value + amount, target) : Math.max(value - amount, target);
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const circleHitsRect = (circle, rect, radius) => {
    const x = clamp(circle.x, rect.x, rect.x + rect.w);
    const y = clamp(circle.y, rect.y, rect.y + rect.h);
    return (circle.x - x) ** 2 + (circle.y - y) ** 2 < radius ** 2;
  };

  function roundedRect(x, y, w, h, radius = 12) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function label(value, x, y, size = 20, color = '#f7f1dc', align = 'left', weight = 400, family = 'sans') {
    ctx.font = `${weight} ${size}px ${family === 'serif' ? 'Georgia, serif' : '"Trebuchet MS", "Segoe UI", sans-serif'}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function wrapped(value, x, y, maxWidth, size = 20, color = '#d9deeb', lineHeight = 28, align = 'left') {
    ctx.font = `400 ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    const words = value.split(' ');
    let line = '';
    let row = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y + row * lineHeight);
        line = word;
        row += 1;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + row * lineHeight);
    return row + 1;
  }

  function shardIcon(x, y, size = 16, color = '#f8d98a', alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = size * 0.8;
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff8d7';
    ctx.fillRect(-size / 5, -size / 5, size / 2.5, size / 2.5);
    ctx.restore();
  }

  function heartIcon(x, y, full = true) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.bezierCurveTo(-18, -7, -12, -20, 0, -11);
    ctx.bezierCurveTo(12, -20, 18, -7, 0, 5);
    ctx.closePath();
    ctx.fillStyle = full ? '#f28b83' : '#3b3c51';
    ctx.fill();
    ctx.strokeStyle = full ? '#ffd1a6' : '#62647a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  class Input {
    constructor(game) {
      this.game = game;
      this.keys = new Set();
      this.pressed = new Set();
      this.pad = null;
      this.padPrev = Array(17).fill(false);
      this.stickDir = 0;
      this.stickXDir = 0;
      this.stickLast = 0;
      this.stickXLast = 0;
      this.left = false;
      this.right = false;
      this.moveAxis = 0;
      this.jumpPressed = false;
      this.jumpHeld = false;
      this.confirmPressed = false;
      this.backPressed = false;
      this.pausePressed = false;
      this.menuUpPressed = false;
      this.menuDownPressed = false;
      this.menuLeftPressed = false;
      this.menuRightPressed = false;

      window.addEventListener('keydown', (event) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Backspace'].includes(event.code)) event.preventDefault();
        if (!event.repeat) this.pressed.add(event.code);
        this.keys.add(event.code);
        this.game.audio.unlock();
        canvas.focus({ preventScroll: true });
      });
      window.addEventListener('keyup', (event) => this.keys.delete(event.code));
      window.addEventListener('blur', () => {
        this.keys.clear();
        if (this.game.screen === 'playing') this.game.pause();
      });
      window.addEventListener('gamepadconnected', () => {
        this.game.audio.unlock();
        this.game.notify('Controller connected · A jump / confirm, B back, Start pause');
      });
    }

    poll() {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let pad = null;
      for (const candidate of pads) {
        if (candidate?.connected) {
          pad = candidate;
          break;
        }
      }
      this.pad = pad;
      const buttons = Array.from({ length: 17 }, (_, index) => {
        const button = pad?.buttons[index];
        return Boolean(button && (button.pressed || button.value > 0.5));
      });
      const axisX = Number.isFinite(pad?.axes[0]) ? pad.axes[0] : 0;
      const axisY = Number.isFinite(pad?.axes[1]) ? pad.axes[1] : 0;
      const key = (code) => this.keys.has(code);
      const keyPressed = (code) => this.pressed.has(code);
      const buttonPressed = (index) => buttons[index] && !this.padPrev[index];
      const now = performance.now();

      const stickDirection = Math.abs(axisY) > 0.62 ? Math.sign(axisY) : 0;
      let stickUp = false;
      let stickDown = false;
      if (stickDirection && (stickDirection !== this.stickDir || now - this.stickLast > 190)) {
        stickUp = stickDirection < 0;
        stickDown = stickDirection > 0;
        this.stickLast = now;
      }
      this.stickDir = stickDirection;
      const stickXDirection = Math.abs(axisX) > 0.62 ? Math.sign(axisX) : 0;
      let stickLeft = false;
      let stickRight = false;
      if (stickXDirection && (stickXDirection !== this.stickXDir || now - this.stickXLast > 190)) {
        stickLeft = stickXDirection < 0;
        stickRight = stickXDirection > 0;
        this.stickXLast = now;
      }
      this.stickXDir = stickXDirection;

      this.menuUpPressed = keyPressed('ArrowUp') || keyPressed('KeyW') || buttonPressed(12) || stickUp;
      this.menuDownPressed = keyPressed('ArrowDown') || keyPressed('KeyS') || buttonPressed(13) || stickDown;
      this.menuLeftPressed = keyPressed('ArrowLeft') || keyPressed('KeyA') || buttonPressed(14) || stickLeft;
      this.menuRightPressed = keyPressed('ArrowRight') || keyPressed('KeyD') || buttonPressed(15) || stickRight;
      this.left = key('ArrowLeft') || key('KeyA') || buttons[14] || axisX < -0.25;
      this.right = key('ArrowRight') || key('KeyD') || buttons[15] || axisX > 0.25;
      const digitalAxis = (this.right ? 1 : 0) - (this.left ? 1 : 0);
      this.moveAxis = digitalAxis || clamp(axisX, -1, 1);
      this.jumpPressed = keyPressed('Space') || keyPressed('KeyZ') || keyPressed('KeyW') || keyPressed('ArrowUp') || buttonPressed(0);
      this.jumpHeld = key('Space') || key('KeyZ') || key('KeyW') || key('ArrowUp') || buttons[0];
      this.confirmPressed = keyPressed('Enter') || keyPressed('Space') || keyPressed('KeyZ') || buttonPressed(0);
      this.backPressed = keyPressed('Escape') || keyPressed('KeyB') || keyPressed('Backspace') || buttonPressed(1);
      this.pausePressed = keyPressed('KeyP') || buttonPressed(9);
      if (pad && buttons.some(Boolean)) this.game.audio.unlock();
      this.padPrev = buttons;
    }

    endFrame() {
      this.pressed.clear();
    }
  }

  class Game {
    constructor() {
      this.audio = new window.MoonAudio();
      this.input = new Input(this);
      this.screen = 'title';
      this.menuIndex = 0;
      this.time = 0;
      this.levelTime = 0;
      this.totalTime = 0;
      this.endingTime = 0;
      this.levelIndex = 0;
      this.level = null;
      this.player = null;
      this.camera = { x: 0, y: 0 };
      this.checkpoint = { x: 100, y: 570 };
      this.particles = [];
      this.toast = null;
      this.howtoReturn = 'title';
      this.progress = this.loadProgress();
      this.stars = Array.from({ length: 90 }, (_, index) => ({
        x: (index * 197 + 43) % W,
        y: (index * 83 + 29) % 470,
        size: 1 + (index % 3) * 0.65,
        phase: index * 1.7,
      }));
      this.setScreen('title');
      this.lastFrame = performance.now();
      requestAnimationFrame((now) => this.frame(now));
    }

    loadProgress() {
      try {
        const saved = JSON.parse(localStorage.getItem('moonward-progress') || '{}');
        return {
          unlocked: clamp(Number(saved.unlocked) || 1, 1, 4),
          completed: Boolean(saved.completed),
        };
      } catch (_) {
        return { unlocked: 1, completed: false };
      }
    }

    saveProgress() {
      try {
        localStorage.setItem('moonward-progress', JSON.stringify(this.progress));
      } catch (_) {
        // Private file:// contexts can disable storage; the game still works.
      }
    }

    announce(message) {
      statusElement.textContent = message;
    }

    notify(message) {
      this.toast = { text: message, life: 2.8 };
      this.announce(message);
    }

    setScreen(screen) {
      this.screen = screen;
      this.menuIndex = 0;
      const messages = {
        title: 'Moonward title screen. Begin the journey, chapter select, or how to play.',
        chapters: 'Chapter select. Use up and down to choose a chapter.',
        howto: 'How to play. Controls and objective.',
        levelIntro: this.level ? `Chapter ${this.level.chapter}, ${this.level.name}. Press confirm to begin.` : 'Chapter introduction.',
        playing: this.level ? `Playing chapter ${this.level.chapter}, ${this.level.name}.` : 'Playing.',
        paused: 'Game paused. Resume, restart, controls, sound, or return to title.',
        levelComplete: 'Beacon awakened. Chapter complete.',
        gameOver: 'The light went out. Retry the chapter or return to title.',
        ending: 'The night is yours again. Moonward complete.',
      };
      this.announce(messages[screen] || screen);
    }

    startLevel(index) {
      this.levelIndex = clamp(index, 0, LEVELS.length - 1);
      this.level = JSON.parse(JSON.stringify(LEVELS[this.levelIndex]));
      this.level.time = 0;
      for (const platform of this.level.platforms) {
        platform.baseX = platform.x;
        platform.baseY = platform.y;
        platform.dx = 0;
        platform.dy = 0;
        platform.active = true;
        platform.crumbleTimer = 0;
        platform.respawnTimer = 0;
      }
      const spawn = this.level.spawn;
      this.player = {
        x: spawn.x, y: spawn.y, w: 34, h: 48, vx: 0, vy: 0,
        onGround: false, groundPlatform: null, coyote: 0, jumpBuffer: 0,
        facing: 1, health: 3, invincible: 0, bubbleClock: 0,
      };
      this.checkpoint = { x: spawn.x, y: spawn.y };
      this.levelTime = 0;
      this.particles = [];
      this.audio.theme = this.level.theme;
      this.updateCamera(1, true);
      this.setScreen('levelIntro');
    }

    beginJourney() {
      this.totalTime = 0;
      this.startLevel(0);
    }

    beginPlay() {
      if (!this.level) return;
      this.player.invincible = 0.8;
      this.setScreen('playing');
    }

    returnTitle() {
      this.audio.theme = 'fern';
      this.setScreen('title');
    }

    pause() {
      if (this.screen !== 'playing') return;
      this.audio.sfx('click');
      this.setScreen('paused');
    }

    resume() {
      if (this.screen !== 'paused') return;
      this.setScreen('playing');
    }

    openHowTo(returnTo) {
      this.howtoReturn = returnTo;
      this.setScreen('howto');
    }

    returnFromHowTo() {
      this.setScreen(this.howtoReturn === 'paused' ? 'paused' : 'title');
    }

    getMenuItems() {
      if (this.screen === 'title') return [
        { label: 'Begin the journey', action: () => this.beginJourney() },
        { label: 'Chapter select', action: () => this.setScreen('chapters') },
        { label: 'How to play', action: () => this.openHowTo('title') },
      ];
      if (this.screen === 'chapters') return LEVELS.map((level, index) => ({
        label: `${level.chapter}  ${level.name}${index >= this.progress.unlocked ? '  · locked' : ''}`,
        action: () => {
          if (index < this.progress.unlocked) {
            this.totalTime = 0;
            this.startLevel(index);
          } else {
            this.audio.sfx('deny');
            this.notify('Awaken the previous beacon to unlock this chapter.');
          }
        },
      })).concat([{ label: 'Back', action: () => this.returnTitle() }]);
      if (this.screen === 'howto') return [{ label: 'Back', action: () => this.returnFromHowTo() }];
      if (this.screen === 'levelIntro') return [
        { label: 'Begin chapter', action: () => this.beginPlay() },
        { label: 'Return to title', action: () => this.returnTitle() },
      ];
      if (this.screen === 'paused') return [
        { label: 'Resume', action: () => this.resume() },
        { label: 'Restart chapter', action: () => this.startLevel(this.levelIndex) },
        { label: 'How to play', action: () => this.openHowTo('paused') },
        { label: `Sound: ${this.audio.muted ? 'off' : 'on'}`, action: () => {
          const muted = this.audio.toggle();
          this.notify(muted ? 'Sound muted' : 'Sound on');
        } },
        { label: 'Quit to title', action: () => this.returnTitle() },
      ];
      if (this.screen === 'levelComplete') return [
        { label: 'Next chapter', action: () => this.startLevel(this.levelIndex + 1) },
        { label: 'Replay chapter', action: () => this.startLevel(this.levelIndex) },
        { label: 'Return to title', action: () => this.returnTitle() },
      ];
      if (this.screen === 'gameOver') return [
        { label: 'Retry chapter', action: () => this.startLevel(this.levelIndex) },
        { label: 'Return to title', action: () => this.returnTitle() },
      ];
      if (this.screen === 'ending') return [
        { label: 'Play again', action: () => this.beginJourney() },
        { label: 'Chapter select', action: () => this.setScreen('chapters') },
        { label: 'Return to title', action: () => this.returnTitle() },
      ];
      return [];
    }

    handleBack() {
      if (this.screen === 'title') {
        this.notify('Choose a path with the D-pad or arrow keys.');
      } else if (this.screen === 'chapters') {
        this.returnTitle();
      } else if (this.screen === 'howto') {
        this.returnFromHowTo();
      } else if (this.screen === 'levelIntro') {
        this.returnTitle();
      } else if (this.screen === 'paused') {
        this.resume();
      } else if (['levelComplete', 'gameOver', 'ending'].includes(this.screen)) {
        this.returnTitle();
      }
    }

    handleMenu() {
      const items = this.getMenuItems();
      if (!items.length) return;
      if (this.input.menuUpPressed || this.input.menuLeftPressed) {
        this.menuIndex = (this.menuIndex - 1 + items.length) % items.length;
        this.audio.sfx('click');
      }
      if (this.input.menuDownPressed || this.input.menuRightPressed) {
        this.menuIndex = (this.menuIndex + 1) % items.length;
        this.audio.sfx('click');
      }
      this.menuIndex = clamp(this.menuIndex, 0, items.length - 1);
      if (this.input.confirmPressed) {
        this.audio.sfx('click');
        items[this.menuIndex].action();
        return;
      }
      if (this.input.backPressed) this.handleBack();
    }

    frame(now) {
      const dt = Math.min(0.033, Math.max(0, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.input.poll();
      this.update(dt);
      this.draw();
      this.input.endFrame();
      requestAnimationFrame((next) => this.frame(next));
    }

    update(dt) {
      this.time += dt;
      if (this.toast) {
        this.toast.life -= dt;
        if (this.toast.life <= 0) this.toast = null;
      }
      if (this.input.pressed.has('KeyM')) {
        const muted = this.audio.toggle();
        this.notify(muted ? 'Sound muted' : 'Sound on');
      }
      this.audio.update(dt);

      if (this.screen === 'playing') {
        if (this.input.pausePressed || this.input.backPressed) {
          this.pause();
          return;
        }
        this.updatePlaying(dt);
      } else if (this.screen === 'paused') {
        if (this.input.pausePressed) this.resume();
        else this.handleMenu();
      } else if (this.screen === 'ending') {
        this.endingTime += dt;
        this.handleMenu();
      } else {
        this.handleMenu();
      }
    }

    updatePlaying(dt) {
      this.level.time += dt;
      this.levelTime += dt;
      this.totalTime += dt;
      this.updatePlatforms(dt);
      this.updatePlayer(dt);
      if (this.screen !== 'playing') return;
      this.updateEnemies();
      this.updateParticles(dt);
      this.updateCamera(dt);
      this.checkInteractions();
    }

    updatePlatforms(dt) {
      for (const platform of this.level.platforms) {
        if (platform.type === 'moving') {
          const oldX = platform.x;
          const oldY = platform.y;
          const wave = Math.sin(this.level.time * platform.speed + platform.phase) * platform.range;
          platform.x = platform.baseX + (platform.axis === 'x' ? wave : 0);
          platform.y = platform.baseY + (platform.axis === 'y' ? wave : 0);
          platform.dx = platform.x - oldX;
          platform.dy = platform.y - oldY;
        }
        if (platform.type === 'crumble') {
          if (!platform.active) {
            platform.respawnTimer -= dt;
            if (platform.respawnTimer <= 0) {
              platform.active = true;
              platform.crumbleTimer = 0;
            }
          } else if (platform.crumbleTimer > 0) {
            platform.crumbleTimer -= dt;
            if (platform.crumbleTimer <= 0) {
              platform.active = false;
              platform.respawnTimer = 3.2;
            }
          }
        }
      }
    }

    updatePlayer(dt) {
      const player = this.player;
      const level = this.level;
      player.invincible = Math.max(0, player.invincible - dt);
      if (player.groundPlatform?.active) {
        player.x += player.groundPlatform.dx || 0;
        player.y += player.groundPlatform.dy || 0;
      } else {
        player.groundPlatform = null;
      }

      const wasOnGround = player.onGround;
      player.coyote = wasOnGround ? 0.11 : Math.max(0, player.coyote - dt);
      player.jumpBuffer = this.input.jumpPressed ? 0.13 : Math.max(0, player.jumpBuffer - dt);
      if (player.jumpBuffer > 0 && player.coyote > 0) {
        player.vy = level.water ? -330 : -760;
        player.onGround = false;
        player.groundPlatform = null;
        player.coyote = 0;
        player.jumpBuffer = 0;
        this.audio.sfx(level.water ? 'splash' : 'jump');
        this.spawnParticles(player.x + player.w / 2, player.y + player.h, level.water ? '#8ee6df' : '#d7e7b0', 7);
      }

      const speed = level.water ? 245 : 310;
      const acceleration = level.water ? 1100 : (wasOnGround ? 2500 : 1500);
      player.vx = approach(player.vx, this.input.moveAxis * speed, acceleration * dt);
      if (this.input.moveAxis) player.facing = this.input.moveAxis > 0 ? 1 : -1;

      const centerX = player.x + player.w / 2;
      const centerY = player.y + player.h / 2;
      for (const current of level.currents) {
        if (centerX >= current.x && centerX <= current.x + current.w && centerY >= current.y && centerY <= current.y + current.h) {
          player.vx += current.currentX * dt;
          player.vy += current.currentY * dt;
        }
      }
      for (const wind of level.wind || []) {
        if (centerX >= wind.x && centerX <= wind.x + wind.w && centerY >= wind.y && centerY <= wind.y + wind.h) {
          player.vx += wind.force * dt;
        }
      }
      player.vx = clamp(player.vx, -470, 470);

      const oldX = player.x;
      player.x += player.vx * dt;
      for (const platform of level.platforms) {
        if (!platform.active || platform.type === 'oneway' || platform.h <= 24) continue;
        if (!overlaps(player, platform)) continue;
        if (player.vx > 0 && oldX + player.w <= platform.x + 8) player.x = platform.x - player.w;
        else if (player.vx < 0 && oldX >= platform.x + platform.w - 8) player.x = platform.x + platform.w;
        else if (player.vx > 0) player.x = platform.x - player.w;
        else if (player.vx < 0) player.x = platform.x + platform.w;
        player.vx = 0;
      }
      player.x = clamp(player.x, 0, level.width - player.w);

      const gravity = level.water ? 420 : 1800;
      const oldY = player.y;
      player.vy += gravity * dt;
      if (level.water && this.input.jumpHeld && !player.onGround) {
        player.vy -= 650 * dt;
        player.vy = Math.max(player.vy, -270);
        player.bubbleClock -= dt;
        if (player.bubbleClock <= 0) {
          player.bubbleClock = 0.16;
          this.spawnParticles(player.x + player.w / 2, player.y + 8, '#9ce8e1', 2, true);
        }
      } else if (!this.input.jumpHeld && player.vy < -180) {
        player.vy += gravity * 1.4 * dt;
      }
      player.vy = Math.min(player.vy, level.water ? 190 : 1100);
      const fallSpeed = player.vy;
      player.y += player.vy * dt;
      player.onGround = false;
      player.groundPlatform = null;

      for (const platform of level.platforms) {
        if (!platform.active || !overlaps(player, platform)) continue;
        // Thin ledges let the keeper jump up through them and land on top.
        const oneWay = platform.type === 'oneway' || platform.h <= 24;
        if (player.vy >= 0 && oldY + player.h <= platform.y + (oneWay ? 9 : 14)) {
          player.y = platform.y - player.h;
          player.vy = 0;
          player.onGround = true;
          player.groundPlatform = platform;
          if (platform.type === 'crumble' && platform.crumbleTimer === 0) platform.crumbleTimer = 1.15;
        } else if (!oneWay && player.vy < 0 && oldY >= platform.y + platform.h - 14) {
          player.y = platform.y + platform.h;
          player.vy = 0;
        } else if (player.vy >= 0) {
          player.y = platform.y - player.h;
          player.vy = 0;
          player.onGround = true;
          player.groundPlatform = platform;
        } else if (!oneWay) {
          player.y = platform.y + platform.h;
          player.vy = 0;
        }
      }
      if (!wasOnGround && player.onGround && fallSpeed > 260) {
        this.audio.sfx('land');
        this.spawnParticles(player.x + player.w / 2, player.y + player.h, '#b7c6a4', 5);
      }
      if (player.y < 0) {
        player.y = 0;
        player.vy = Math.max(0, player.vy);
      }
      if (player.y > level.killY) this.fall();
    }

    updateEnemies() {
      for (const enemy of this.level.enemies) {
        if (enemy.dead) continue;
        if (enemy.type === 'crawler' || enemy.type === 'drone') {
          enemy.x = enemy.baseX + Math.sin(this.level.time * enemy.speed + enemy.phase) * enemy.range;
        } else if (enemy.type === 'wisp' || enemy.type === 'jelly') {
          enemy.x = enemy.baseX + Math.sin(this.level.time * enemy.speed + enemy.phase) * enemy.range;
          enemy.y = enemy.baseY + Math.sin(this.level.time * enemy.speed * 1.7 + enemy.phase) * 18;
        }
      }
    }

    updateParticles(dt) {
      for (const particle of this.particles) {
        particle.life -= dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += (particle.gravity || 0) * dt;
      }
      this.particles = this.particles.filter((particle) => particle.life > 0);
    }

    updateCamera(dt, snap = false) {
      if (!this.level || !this.player) return;
      const targetX = clamp(this.player.x + this.player.w / 2 - W / 2 + this.player.facing * 45, 0, Math.max(0, this.level.width - W));
      const targetY = clamp(this.player.y + this.player.h / 2 - H * 0.58, 0, Math.max(0, this.level.height - H));
      const amount = snap ? 1 : 1 - Math.exp(-dt * 7);
      this.camera.x = lerp(this.camera.x, targetX, amount);
      this.camera.y = lerp(this.camera.y, targetY, amount);
    }

    checkInteractions() {
      const player = this.player;
      const collected = this.level.shards.filter((shard) => shard.collected).length;
      for (const shard of this.level.shards) {
        if (!shard.collected && circleHitsRect(shard, player, 25)) {
          shard.collected = true;
          this.audio.sfx('collect');
          this.spawnParticles(shard.x, shard.y, '#ffe49a', 18);
          const count = this.level.shards.filter((item) => item.collected).length;
          this.notify(count === 3 ? 'All three lights found · the beacon is awake!' : `Light gathered · ${count}/3`);
        }
      }
      for (const checkpoint of this.level.checkpoints) {
        const area = { x: checkpoint.x - 28, y: checkpoint.y - 76, w: 56, h: 76 };
        if (!checkpoint.active && overlaps(player, area)) {
          checkpoint.active = true;
          this.checkpoint = { x: checkpoint.x, y: checkpoint.y - player.h - 2 };
          player.health = 3;
          this.audio.sfx('checkpoint');
          this.spawnParticles(checkpoint.x, checkpoint.y - 50, '#f8d98a', 16);
          this.notify('Lantern checkpoint · hearts restored');
        }
      }
      for (const hazard of this.level.hazards) {
        if (hazard.type === 'vent' && !this.ventActive(hazard)) continue;
        if (overlaps(player, hazard)) this.hurt(hazard.x + hazard.w / 2);
      }
      for (const enemy of this.level.enemies) {
        if (enemy.dead) continue;
        const body = { x: enemy.x, y: enemy.y, w: enemy.type === 'urchin' ? 44 : 38, h: enemy.type === 'urchin' ? 28 : 34 };
        if (!overlaps(player, body)) continue;
        if (enemy.type !== 'urchin' && player.vy > 100 && player.y + player.h < enemy.y + 22) {
          enemy.dead = true;
          player.vy = -430;
          this.audio.sfx('stomp');
          this.spawnParticles(enemy.x + 19, enemy.y + 15, '#d6b5e8', 12);
        } else {
          this.hurt(enemy.x + 19);
        }
      }
      const goal = this.level.goal;
      if (overlaps(player, goal)) {
        const count = this.level.shards.filter((shard) => shard.collected).length;
        if (count === 3) this.completeLevel();
        else if (!this.toast) {
          this.audio.sfx('deny');
          this.notify(`The beacon needs ${3 - count} more light${3 - count === 1 ? '' : 's'}.`);
        }
      }
      if (collected === 3 && !this.toast) this.announce('All lights found. Reach the beacon.');
    }

    ventActive(vent) {
      return ((this.level.time + vent.offset) % vent.period) < 1.15;
    }

    hurt(sourceX) {
      const player = this.player;
      if (player.invincible > 0 || this.screen !== 'playing') return;
      player.health -= 1;
      this.audio.sfx('hit');
      this.spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#f28b83', 14);
      if (player.health <= 0) {
        this.gameOver();
        return;
      }
      player.invincible = 1.6;
      player.vx = (player.x + player.w / 2 < sourceX ? -1 : 1) * 270;
      player.vy = -360;
      player.onGround = false;
      player.groundPlatform = null;
      this.notify(`A heart of light spent · ${player.health} remaining`);
    }

    fall() {
      if (this.screen !== 'playing') return;
      this.player.health -= 1;
      this.audio.sfx('hit');
      if (this.player.health <= 0) {
        this.gameOver();
        return;
      }
      this.player.x = this.checkpoint.x;
      this.player.y = this.checkpoint.y;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.invincible = 2;
      this.player.onGround = false;
      this.player.groundPlatform = null;
      this.updateCamera(1, true);
      this.notify(`The lantern pulled you back · ${this.player.health} hearts remaining`);
    }

    gameOver() {
      this.audio.sfx('death');
      this.setScreen('gameOver');
    }

    completeLevel() {
      if (this.screen !== 'playing') return;
      this.audio.sfx('complete');
      this.progress.unlocked = Math.max(this.progress.unlocked, Math.min(4, this.levelIndex + 2));
      if (this.levelIndex === LEVELS.length - 1) this.progress.completed = true;
      this.saveProgress();
      this.spawnParticles(this.level.goal.x + 38, this.level.goal.y + 45, '#ffe49a', 35);
      if (this.levelIndex === LEVELS.length - 1) {
        this.endingTime = 0;
        this.setScreen('ending');
      } else {
        this.setScreen('levelComplete');
      }
    }

    spawnParticles(x, y, color, count = 10, bubble = false) {
      for (let index = 0; index < count; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = bubble ? 15 + Math.random() * 35 : 45 + Math.random() * 150;
        this.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: bubble ? -35 - Math.random() * 45 : Math.sin(angle) * speed,
          life: 0.45 + Math.random() * 0.65,
          maxLife: 1.1,
          size: bubble ? 2 + Math.random() * 4 : 2 + Math.random() * 5,
          color,
          gravity: bubble ? -12 : 260,
        });
      }
    }

    draw() {
      ctx.clearRect(0, 0, W, H);
      if (this.screen === 'title') {
        this.drawTitle();
      } else if (this.screen === 'chapters') {
        this.drawTitleBackdrop();
        this.drawChapters();
      } else if (this.screen === 'howto') {
        if (this.howtoReturn === 'paused' && this.level) this.drawWorld();
        else this.drawTitleBackdrop();
        this.drawHowTo();
      } else if (this.screen === 'ending') {
        this.drawEnding();
      } else if (this.level) {
        this.drawWorld();
        if (this.screen === 'levelIntro') this.drawLevelIntro();
        else if (this.screen === 'paused') this.drawPause();
        else if (this.screen === 'levelComplete') this.drawLevelComplete();
        else if (this.screen === 'gameOver') this.drawGameOver();
      } else {
        this.drawTitleBackdrop();
      }
      if (this.toast) this.drawToast();
    }

    drawTitleBackdrop() {
      this.drawBackground('fern', 0, 0);
      ctx.fillStyle = 'rgba(5, 9, 22, 0.18)';
      ctx.fillRect(0, 0, W, H);
    }

    drawTitle() {
      this.drawTitleBackdrop();
      ctx.save();
      ctx.shadowColor = '#f7d98a';
      ctx.shadowBlur = 28;
      shardIcon(112, 112, 28, '#f7d98a');
      ctx.restore();
      label('M O O N W A R D', 92, 230, 72, '#fff4cf', 'left', 700, 'serif');
      label('A tiny light in a big, sleeping world', 98, 274, 23, '#c6d6cf');
      label('AN ORIGINAL FOUR-CHAPTER ADVENTURE', 100, 316, 13, '#8ea9a4', 'left', 700);
      this.drawMenu(this.getMenuItems(), 96, 374, 410, 58);
      this.drawTitleKeeper(955, 390);
      label('Four realms. Three lights each. One last beacon.', 955, 570, 17, '#b8c8c4', 'center');
      label('Keyboard + standard gamepad  ·  works offline', W / 2, 684, 15, '#91a0b5', 'center');
    }

    drawTitleKeeper(x, y) {
      ctx.save();
      ctx.translate(x, y);
      const glow = ctx.createRadialGradient(0, -80, 5, 0, -80, 150);
      glow.addColorStop(0, 'rgba(255, 222, 143, 0.28)');
      glow.addColorStop(1, 'rgba(255, 222, 143, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-160, -240, 320, 320);
      ctx.fillStyle = '#263e46';
      ctx.beginPath();
      ctx.moveTo(-48, 100);
      ctx.quadraticCurveTo(-62, 10, -28, -35);
      ctx.quadraticCurveTo(0, -62, 28, -35);
      ctx.quadraticCurveTo(62, 10, 48, 100);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8c995';
      ctx.beginPath();
      ctx.arc(0, -58, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26313c';
      ctx.beginPath();
      ctx.arc(-10, -62, 3.5, 0, Math.PI * 2);
      ctx.arc(10, -62, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f7d98a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(38, -10);
      ctx.lineTo(62, 20);
      ctx.stroke();
      ctx.fillStyle = '#f7d98a';
      ctx.shadowColor = '#f7d98a';
      ctx.shadowBlur = 25;
      roundedRect(48, 18, 30, 38, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff5c9';
      ctx.fillRect(56, 26, 14, 20);
      ctx.restore();
    }

    drawMenu(items, x, y, w, itemHeight = 54) {
      items.forEach((item, index) => {
        const selected = index === this.menuIndex;
        const itemY = y + index * itemHeight;
        if (selected) {
          roundedRect(x, itemY, w, itemHeight - 7, 10);
          ctx.fillStyle = 'rgba(247, 217, 138, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(247, 217, 138, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          shardIcon(x + 22, itemY + (itemHeight - 7) / 2, 10, '#f7d98a');
        }
        label(item.label, x + (selected ? 44 : 20), itemY + (itemHeight - 7) / 2 + 7, 20, selected ? '#fff1c4' : '#b9c4d2', 'left', selected ? 700 : 400);
      });
    }

    drawBackground(theme, cameraX = 0, cameraY = 0) {
      const palettes = {
        fern: ['#101d32', '#1d4b50', '#477565'],
        cog: ['#251b35', '#874b51', '#e39a62'],
        tide: ['#071b38', '#0b4260', '#14767d'],
        storm: ['#090d22', '#202544', '#4b4164'],
      };
      const palette = palettes[theme] || palettes.fern;
      const gradient = ctx.createLinearGradient(0, 0, 0, H);
      gradient.addColorStop(0, palette[0]);
      gradient.addColorStop(0.58, palette[1]);
      gradient.addColorStop(1, palette[2]);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, W, H);

      if (theme !== 'tide') {
        for (const star of this.stars) {
          const x = ((star.x - cameraX * 0.035) % W + W) % W;
          const y = ((star.y - cameraY * 0.025) % 470 + 470) % 470;
          ctx.globalAlpha = 0.35 + Math.sin(this.time * 1.5 + star.phase) * 0.2;
          ctx.fillStyle = theme === 'cog' ? '#ffd6a0' : '#d9e6e1';
          ctx.fillRect(x, y, star.size, star.size);
        }
        ctx.globalAlpha = 1;
      }

      if (theme === 'fern') {
        const moon = ctx.createRadialGradient(1030, 125, 10, 1030, 125, 100);
        moon.addColorStop(0, 'rgba(255, 241, 190, 0.35)');
        moon.addColorStop(1, 'rgba(255, 241, 190, 0)');
        ctx.fillStyle = moon;
        ctx.fillRect(900, 0, 260, 260);
        ctx.fillStyle = '#f4e8bd';
        ctx.beginPath();
        ctx.arc(1030, 125, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b3c46';
        ctx.beginPath();
        ctx.moveTo(0, 520);
        for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 430 + Math.sin((x + cameraX * 0.08) * 0.009) * 60);
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.fill();
        for (let index = 0; index < 15; index += 1) {
          const x = ((index * 173 - cameraX * 0.16) % (W + 200) + W + 200) % (W + 200) - 100;
          const height = 110 + (index % 4) * 35;
          ctx.fillStyle = '#102d35';
          ctx.fillRect(x, 500 - height, 13, height);
          ctx.beginPath();
          ctx.arc(x + 6, 500 - height, 55 + (index % 3) * 12, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (theme === 'cog') {
        ctx.fillStyle = '#f6bd7b';
        ctx.beginPath();
        ctx.arc(1040, 160, 72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 211, 144, 0.18)';
        for (let index = 0; index < 5; index += 1) {
          const x = ((index * 310 - cameraX * 0.08) % (W + 400) + W + 400) % (W + 400) - 200;
          ctx.beginPath();
          ctx.ellipse(x, 280 + index % 2 * 70, 160, 22, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#3b2c3d';
        for (let index = 0; index < 8; index += 1) {
          const x = index * 190 - (cameraX * 0.12) % 190;
          const height = 100 + (index % 3) * 55;
          ctx.fillRect(x, 570 - height, 75, height);
          ctx.fillRect(x + 15, 540 - height, 16, 30);
        }
        this.drawGear(190 - cameraX * 0.05, 220, 70, 12, '#6e4650');
        this.drawGear(1130 - cameraX * 0.04, 370, 95, 14, '#6e4650');
      } else if (theme === 'tide') {
        ctx.fillStyle = 'rgba(107, 221, 211, 0.07)';
        for (let index = 0; index < 7; index += 1) {
          const x = index * 220 - (cameraX * 0.05) % 220;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 110, 0);
          ctx.lineTo(x + 260, H);
          ctx.lineTo(x + 80, H);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(126, 224, 214, 0.16)';
        ctx.lineWidth = 2;
        for (let index = 0; index < 12; index += 1) {
          const x = ((index * 149 - cameraX * 0.12 + this.time * 12) % (W + 100) + W + 100) % (W + 100) - 50;
          const y = 80 + (index * 67) % 540;
          ctx.beginPath();
          ctx.arc(x, y, 5 + index % 4 * 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#092c42';
        ctx.beginPath();
        ctx.moveTo(0, 610);
        for (let x = 0; x <= W; x += 60) ctx.lineTo(x, 570 + Math.sin((x + cameraX * 0.1) * 0.015) * 35);
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.fill();
      } else if (theme === 'storm') {
        const flash = Math.max(0, Math.sin(this.time * 0.37) - 0.985) * 30;
        ctx.fillStyle = `rgba(196, 190, 255, ${flash})`;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#151a35';
        for (let index = 0; index < 8; index += 1) {
          const x = ((index * 230 - cameraX * 0.08) % (W + 300) + W + 300) % (W + 300) - 150;
          const y = 100 + (index % 3) * 80 - cameraY * 0.04;
          ctx.beginPath();
          ctx.ellipse(x, y, 150, 42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(174, 185, 224, 0.22)';
        ctx.lineWidth = 2;
        for (let index = 0; index < 55; index += 1) {
          const x = ((index * 113 + this.time * 210) % (W + 100)) - 50;
          const y = ((index * 79 + this.time * 390) % (H + 100)) - 50;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 12, y + 28);
          ctx.stroke();
        }
        ctx.fillStyle = '#10162d';
        ctx.beginPath();
        ctx.moveTo(1020, 560);
        ctx.lineTo(1080, 180);
        ctx.lineTo(1120, 180);
        ctx.lineTo(1180, 560);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f4d58c';
        ctx.fillRect(1080, 175, 40, 22);
      }
      const vignette = ctx.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 760);
      vignette.addColorStop(0, 'rgba(3, 6, 16, 0)');
      vignette.addColorStop(1, 'rgba(3, 6, 16, 0.42)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);
    }

    drawGear(x, y, radius, teeth, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.time * 0.08);
      ctx.fillStyle = color;
      for (let index = 0; index < teeth; index += 1) {
        ctx.rotate(Math.PI * 2 / teeth);
        ctx.fillRect(radius - 5, -7, 18, 14);
      }
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#342b3d';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawWorld() {
      if (!this.level) return;
      this.drawBackground(this.level.theme, this.camera.x, this.camera.y);
      ctx.save();
      ctx.translate(-this.camera.x, -this.camera.y);
      this.drawWorldDecor();
      for (const platform of this.level.platforms) this.drawPlatform(platform);
      for (const current of this.level.currents) this.drawCurrent(current);
      for (const checkpoint of this.level.checkpoints) this.drawCheckpoint(checkpoint);
      for (const shard of this.level.shards) this.drawShard(shard);
      for (const hazard of this.level.hazards) this.drawHazard(hazard);
      for (const enemy of this.level.enemies) this.drawEnemy(enemy);
      this.drawGoal(this.level.goal);
      this.drawPlayer();
      this.drawParticles();
      ctx.restore();
      this.drawHUD();
    }

    drawWorldDecor() {
      const theme = this.level.theme;
      if (theme === 'fern') {
        for (let x = 80; x < this.level.width; x += 230) {
          const y = 620;
          ctx.strokeStyle = '#5c8b68';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x - 8, y - 28, x - 18, y - 35);
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + 8, y - 25, x + 20, y - 30);
          ctx.stroke();
        }
      } else if (theme === 'tide') {
        for (let x = 120; x < this.level.width; x += 280) {
          ctx.strokeStyle = '#247b7d';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(x, 680);
          ctx.quadraticCurveTo(x - 25, 610, x + 8, 570);
          ctx.moveTo(x + 8, 680);
          ctx.quadraticCurveTo(x + 38, 630, x + 28, 600);
          ctx.stroke();
          ctx.fillStyle = '#3b9b91';
          ctx.beginPath();
          ctx.arc(x + 8, 570, 13, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (theme === 'storm') {
        ctx.strokeStyle = 'rgba(177, 183, 218, 0.18)';
        ctx.lineWidth = 3;
        for (let y = 120; y < this.level.height; y += 170) {
          ctx.beginPath();
          ctx.moveTo(80, y);
          ctx.lineTo(250, y - 25);
          ctx.moveTo(2300, y + 40);
          ctx.lineTo(2500, y);
          ctx.stroke();
        }
      }
    }

    drawPlatform(platform) {
      if (!platform.active && platform.type !== 'crumble') return;
      const colors = {
        fern: ['#29483f', '#6ea87c', '#b4d18a'],
        cog: ['#593b3c', '#c78355', '#ffd38a'],
        tide: ['#173e58', '#4b9296', '#8bd7c5'],
        storm: ['#303449', '#777b9e', '#c2b5d9'],
      }[this.level.theme];
      ctx.save();
      if (!platform.active) ctx.globalAlpha = 0.22;
      if (platform.type === 'crumble' && platform.crumbleTimer > 0) ctx.translate(Math.sin(this.time * 55) * 3, 0);
      roundedRect(platform.x, platform.y, platform.w, platform.h, Math.min(9, platform.h / 3));
      ctx.fillStyle = colors[0];
      ctx.fill();
      ctx.fillStyle = colors[1];
      ctx.fillRect(platform.x + 3, platform.y + 3, platform.w - 6, Math.min(8, platform.h / 3));
      ctx.fillStyle = colors[2];
      ctx.globalAlpha *= 0.65;
      ctx.fillRect(platform.x + 8, platform.y + 3, platform.w - 16, 2);
      ctx.globalAlpha = platform.active ? 1 : 0.22;
      if (platform.h > 40) {
        ctx.strokeStyle = colors[1];
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 2;
        for (let x = platform.x + 35; x < platform.x + platform.w; x += 70) {
          ctx.beginPath();
          ctx.moveTo(x, platform.y + 20);
          ctx.lineTo(x - 12, platform.y + platform.h);
          ctx.stroke();
        }
        ctx.globalAlpha = platform.active ? 1 : 0.22;
      }
      if (platform.type === 'moving') {
        ctx.fillStyle = '#f4c77d';
        for (let x = platform.x + 18; x < platform.x + platform.w - 10; x += 34) {
          ctx.beginPath();
          ctx.arc(x, platform.y + platform.h / 2, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (platform.type === 'crumble') {
        ctx.strokeStyle = platform.active ? '#d2b6cf' : '#6d637d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(platform.x + platform.w * 0.25, platform.y + 4);
        ctx.lineTo(platform.x + platform.w * 0.45, platform.y + platform.h * 0.7);
        ctx.lineTo(platform.x + platform.w * 0.35, platform.y + platform.h);
        ctx.moveTo(platform.x + platform.w * 0.7, platform.y + 3);
        ctx.lineTo(platform.x + platform.w * 0.58, platform.y + platform.h * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawCurrent(current) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = '#8ce1d5';
      ctx.lineWidth = 3;
      for (let index = 0; index < 5; index += 1) {
        const y = current.y + 45 + index * 75;
        const direction = Math.sign(current.currentX) || 1;
        const x = current.x + ((this.time * Math.abs(current.currentX) + index * 83) % current.w);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + direction * 45, y);
        ctx.lineTo(x + direction * 34, y - 7);
        ctx.moveTo(x + direction * 45, y);
        ctx.lineTo(x + direction * 34, y + 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawCheckpoint(checkpoint) {
      ctx.save();
      ctx.translate(checkpoint.x, checkpoint.y);
      ctx.strokeStyle = checkpoint.active ? '#f7d98a' : '#708078';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -62);
      ctx.stroke();
      if (checkpoint.active) {
        const glow = ctx.createRadialGradient(0, -65, 2, 0, -65, 45);
        glow.addColorStop(0, 'rgba(255, 222, 143, 0.5)');
        glow.addColorStop(1, 'rgba(255, 222, 143, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(-48, -113, 96, 96);
      }
      roundedRect(-12, -79, 24, 28, 5);
      ctx.fillStyle = checkpoint.active ? '#f7d98a' : '#46594f';
      ctx.fill();
      ctx.fillStyle = checkpoint.active ? '#fff4c7' : '#82958a';
      ctx.fillRect(-6, -73, 12, 15);
      ctx.restore();
    }

    drawShard(shard) {
      if (shard.collected) return;
      const y = shard.y + Math.sin(this.time * 3 + shard.x) * 6;
      const glow = ctx.createRadialGradient(shard.x, y, 2, shard.x, y, 42);
      glow.addColorStop(0, 'rgba(255, 228, 154, 0.5)');
      glow.addColorStop(1, 'rgba(255, 228, 154, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(shard.x - 45, y - 45, 90, 90);
      shardIcon(shard.x, y, 20, '#ffe49a');
      ctx.strokeStyle = 'rgba(255, 239, 183, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(shard.x, y, 28 + Math.sin(this.time * 2) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawHazard(hazard) {
      if (hazard.type === 'spikes') {
        ctx.fillStyle = '#d5c4b0';
        for (let x = hazard.x; x < hazard.x + hazard.w; x += 16) {
          ctx.beginPath();
          ctx.moveTo(x, hazard.y + hazard.h);
          ctx.lineTo(x + 8, hazard.y);
          ctx.lineTo(x + 16, hazard.y + hazard.h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (hazard.type === 'vent') {
        const active = this.ventActive(hazard);
        const warning = !active && ((this.level.time + hazard.offset) % hazard.period) > hazard.period - 0.55;
        ctx.fillStyle = '#3b3540';
        roundedRect(hazard.x, hazard.y + hazard.h - 12, hazard.w, 12, 3);
        ctx.fill();
        ctx.fillStyle = active ? '#f3b37c' : warning ? '#f7d98a' : '#72606a';
        ctx.fillRect(hazard.x + 8, hazard.y + hazard.h - 16, hazard.w - 16, 4);
        if (active || warning) {
          ctx.globalAlpha = active ? 0.65 : 0.25;
          ctx.fillStyle = active ? '#f6d2b0' : '#f7d98a';
          for (let index = 0; index < 4; index += 1) {
            const rise = (this.time * 90 + index * 17) % 55;
            ctx.beginPath();
            ctx.arc(hazard.x + 10 + index * 8, hazard.y + hazard.h - 20 - rise, 7 + index * 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    drawEnemy(enemy) {
      if (enemy.dead) return;
      ctx.save();
      ctx.translate(enemy.x + 19, enemy.y + 17);
      if (enemy.type === 'crawler') {
        ctx.fillStyle = '#222b3c';
        ctx.beginPath();
        ctx.ellipse(0, 5, 21, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f3c87e';
        ctx.beginPath();
        ctx.arc(-7, 0, 3, 0, Math.PI * 2);
        ctx.arc(7, 0, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#222b3c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-12, 17);
        ctx.lineTo(-15, 23);
        ctx.moveTo(12, 17);
        ctx.lineTo(15, 23);
        ctx.stroke();
      } else if (enemy.type === 'drone') {
        this.drawGear(0, 0, 16, 8, '#b37568');
        ctx.fillStyle = '#f7d98a';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.type === 'wisp') {
        ctx.fillStyle = 'rgba(194, 157, 221, 0.75)';
        ctx.shadowColor = '#c29ddd';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.quadraticCurveTo(22, -5, 14, 17);
        ctx.quadraticCurveTo(0, 28, -14, 17);
        ctx.quadraticCurveTo(-22, -5, 0, -20);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#273044';
        ctx.beginPath();
        ctx.arc(-6, -2, 3, 0, Math.PI * 2);
        ctx.arc(6, -2, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.type === 'jelly') {
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = '#a583c5';
        ctx.beginPath();
        ctx.arc(0, -3, 20, Math.PI, 0);
        ctx.lineTo(20, 8);
        ctx.quadraticCurveTo(0, 20, -20, 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#a583c5';
        ctx.lineWidth = 3;
        for (let index = -1; index <= 1; index += 1) {
          ctx.beginPath();
          ctx.moveTo(index * 10, 8);
          ctx.quadraticCurveTo(index * 10 + Math.sin(this.time * 4 + index) * 8, 22, index * 10, 32);
          ctx.stroke();
        }
        ctx.fillStyle = '#e7d5f2';
        ctx.beginPath();
        ctx.arc(-6, -5, 2.5, 0, Math.PI * 2);
        ctx.arc(6, -5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.type === 'urchin') {
        ctx.fillStyle = '#b57b9f';
        for (let index = 0; index < 10; index += 1) {
          const angle = index * Math.PI * 2 / 10;
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * 10, Math.sin(angle) * 10);
          ctx.lineTo(Math.cos(angle) * 25, Math.sin(angle) * 25);
          ctx.lineTo(Math.cos(angle + 0.18) * 11, Math.sin(angle + 0.18) * 11);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4d1b0';
        ctx.beginPath();
        ctx.arc(-4, -2, 2, 0, Math.PI * 2);
        ctx.arc(4, -2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawGoal(goal) {
      const count = this.level.shards.filter((shard) => shard.collected).length;
      const open = count === 3;
      const color = open ? '#f7d98a' : '#7c8791';
      ctx.save();
      if (open) {
        const glow = ctx.createRadialGradient(goal.x + goal.w / 2, goal.y + 45, 5, goal.x + goal.w / 2, goal.y + 45, 100);
        glow.addColorStop(0, 'rgba(255, 222, 143, 0.42)');
        glow.addColorStop(1, 'rgba(255, 222, 143, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(goal.x - 70, goal.y - 60, goal.w + 140, 220);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(goal.x + 8, goal.y + goal.h);
      ctx.lineTo(goal.x + 8, goal.y + 28);
      ctx.quadraticCurveTo(goal.x + goal.w / 2, goal.y - 12, goal.x + goal.w - 8, goal.y + 28);
      ctx.lineTo(goal.x + goal.w - 8, goal.y + goal.h);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = open ? 25 : 0;
      roundedRect(goal.x + 23, goal.y + 30, goal.w - 46, 40, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = open ? '#fff4c7' : '#a5afb1';
      ctx.fillRect(goal.x + 32, goal.y + 39, goal.w - 64, 22);
      label(open ? 'BEACON AWAKE' : `${count}/3 LIGHTS`, goal.x + goal.w / 2, goal.y - 22, 13, color, 'center', 700);
      ctx.restore();
    }

    drawPlayer() {
      const player = this.player;
      if (!player) return;
      ctx.save();
      if (player.invincible > 0 && Math.floor(this.time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
      ctx.translate(player.x + player.w / 2, player.y + player.h);
      ctx.scale(player.facing, 1);
      const step = player.onGround ? Math.sin(this.time * 14) * Math.min(5, Math.abs(player.vx) / 60) : 0;
      const glow = ctx.createRadialGradient(17, -22, 2, 17, -22, 54);
      glow.addColorStop(0, 'rgba(255, 222, 143, 0.38)');
      glow.addColorStop(1, 'rgba(255, 222, 143, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-40, -80, 120, 100);
      ctx.strokeStyle = '#1b2833';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(-10 + step, 0);
      ctx.moveTo(8, -8);
      ctx.lineTo(10 - step, 0);
      ctx.stroke();
      ctx.fillStyle = '#28454a';
      ctx.beginPath();
      ctx.moveTo(-17, -10);
      ctx.quadraticCurveTo(-22, -37, -10, -43);
      ctx.quadraticCurveTo(0, -49, 10, -43);
      ctx.quadraticCurveTo(22, -37, 17, -10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d9b77f';
      ctx.beginPath();
      ctx.arc(0, -43, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26313c';
      ctx.beginPath();
      ctx.arc(-5, -45, 2.5, 0, Math.PI * 2);
      ctx.arc(5, -45, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e99b72';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, -31);
      ctx.quadraticCurveTo(-25, -27, -29, -19);
      ctx.stroke();
      ctx.strokeStyle = '#f7d98a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(13, -25);
      ctx.lineTo(20, -17);
      ctx.stroke();
      roundedRect(15, -22, 17, 22, 4);
      ctx.fillStyle = '#f7d98a';
      ctx.fill();
      ctx.fillStyle = '#fff5c9';
      ctx.fillRect(19, -18, 9, 13);
      ctx.restore();
    }

    drawParticles() {
      for (const particle of this.particles) {
        ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    drawHUD() {
      const gradient = ctx.createLinearGradient(0, 0, 0, 120);
      gradient.addColorStop(0, 'rgba(5, 9, 20, 0.72)');
      gradient.addColorStop(1, 'rgba(5, 9, 20, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, W, 130);
      label(`CHAPTER ${this.level.chapter}`, 32, 38, 13, '#f7d98a', 'left', 700);
      label(this.level.name, 32, 66, 23, '#f5f0df', 'left', 700, 'serif');
      for (let index = 0; index < 3; index += 1) heartIcon(43 + index * 30, 98, index < this.player.health);
      const count = this.level.shards.filter((shard) => shard.collected).length;
      for (let index = 0; index < 3; index += 1) shardIcon(177 + index * 30, 94, 13, index < count ? '#f8d98a' : '#53606c', index < count ? 1 : 0.65);
      label(`${count}/3`, 270, 101, 16, '#d8e0dc');
      const minutes = Math.floor(this.levelTime / 60);
      const seconds = Math.floor(this.levelTime % 60).toString().padStart(2, '0');
      label(`${minutes}:${seconds}`, W - 34, 42, 18, '#d8e0dc', 'right');
      label(this.audio.muted ? 'M  SOUND OFF' : 'M  SOUND ON', W - 34, 68, 12, '#9eacbb', 'right');
      if (this.levelTime < 7 && this.screen === 'playing') {
        label(this.level.water ? 'Hold A / Space to swim · find three lights' : this.level.wind ? 'Climb with A / Space · wind pushes sideways' : 'Find three lights · reach the beacon', W / 2, H - 28, 16, '#e3e4d8', 'center');
      }
    }

    drawOverlay(alpha = 0.68) {
      ctx.fillStyle = `rgba(5, 8, 19, ${alpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    drawPanel(x, y, w, h, accent = '#f7d98a') {
      roundedRect(x, y, w, h, 18);
      ctx.fillStyle = 'rgba(14, 23, 40, 0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(247, 217, 138, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(x + 28, y, 70, 3);
    }

    drawLevelIntro() {
      this.drawOverlay(0.48);
      this.drawPanel(220, 92, 840, 540);
      label(`CHAPTER ${this.level.chapter}`, W / 2, 150, 15, '#f7d98a', 'center', 700);
      label(this.level.name, W / 2, 215, 46, '#fff1c9', 'center', 700, 'serif');
      label(this.level.subtitle, W / 2, 255, 22, '#c7d9d1', 'center');
      wrapped(this.level.description, W / 2, 310, 620, 20, '#b7c4d1', 29, 'center');
      for (let index = 0; index < 3; index += 1) shardIcon(W / 2 - 40 + index * 40, 370, 17, '#f8d98a');
      label('Collect all three lights, then wake the beacon.', W / 2, 415, 17, '#d8e0dc', 'center');
      this.drawMenu(this.getMenuItems(), 420, 458, 440, 50);
      label('A / Space to begin  ·  B / Esc to go back', W / 2, 610, 14, '#91a0b5', 'center');
    }

    drawPause() {
      this.drawOverlay(0.62);
      this.drawPanel(365, 82, 550, 566);
      label('Paused', W / 2, 154, 44, '#fff1c9', 'center', 700, 'serif');
      label('The world will wait.', W / 2, 188, 17, '#aab9c7', 'center');
      this.drawMenu(this.getMenuItems(), 415, 224, 450, 60);
      label('Start / P resumes  ·  B / Esc goes back', W / 2, 610, 14, '#91a0b5', 'center');
    }

    drawLevelComplete() {
      this.drawOverlay(0.62);
      this.drawPanel(300, 110, 680, 500);
      shardIcon(W / 2, 174, 30, '#f7d98a');
      label('Beacon awakened', W / 2, 245, 42, '#fff1c9', 'center', 700, 'serif');
      label(this.level.name, W / 2, 282, 21, '#c7d9d1', 'center');
      label(`Three lights gathered  ·  ${this.formatTime(this.levelTime)}`, W / 2, 335, 19, '#f7d98a', 'center');
      wrapped('Another piece of the sleeping world is glowing again.', W / 2, 378, 500, 18, '#b7c4d1', 26, 'center');
      this.drawMenu(this.getMenuItems(), 415, 435, 450, 54);
    }

    drawGameOver() {
      this.drawOverlay(0.76);
      this.drawPanel(330, 140, 620, 440, '#f28b83');
      label('The light went out', W / 2, 225, 43, '#ffd0b5', 'center', 700, 'serif');
      wrapped('Even small lights can be dimmed. Take a breath, then try this chapter again.', W / 2, 280, 480, 20, '#c5c6d2', 29, 'center');
      this.drawMenu(this.getMenuItems(), 415, 370, 450, 60);
      label('Checkpoints restore hearts. Falling costs one.', W / 2, 535, 15, '#9eacbb', 'center');
    }

    drawChapters() {
      this.drawOverlay(0.55);
      this.drawPanel(260, 80, 760, 570);
      label('Chapter select', W / 2, 150, 42, '#fff1c9', 'center', 700, 'serif');
      label('Return to any beacon you have awakened.', W / 2, 187, 17, '#aab9c7', 'center');
      this.drawMenu(this.getMenuItems(), 330, 222, 620, 60);
      label('B / Esc returns to the title', W / 2, 610, 14, '#91a0b5', 'center');
    }

    drawHowTo() {
      this.drawOverlay(0.62);
      this.drawPanel(130, 60, 1020, 600);
      label('How to play', W / 2, 130, 42, '#fff1c9', 'center', 700, 'serif');
      label('A little light goes a long way.', W / 2, 165, 18, '#aab9c7', 'center');
      label('MOVE', 190, 225, 14, '#f7d98a', 'left', 700);
      label('A / D  or  ← / →', 190, 258, 21, '#e4e8e4');
      label('JUMP / SWIM / CONFIRM', 190, 315, 14, '#f7d98a', 'left', 700);
      label('Space / W / Z  ·  gamepad A', 190, 348, 20, '#e4e8e4');
      label('BACK / PAUSE', 190, 405, 14, '#f7d98a', 'left', 700);
      label('Esc / B goes back  ·  P / Start pauses', 190, 438, 19, '#e4e8e4');
      label('M toggles sound', 190, 478, 17, '#aab9c7');
      ctx.strokeStyle = 'rgba(247, 217, 138, 0.2)';
      ctx.beginPath();
      ctx.moveTo(620, 215);
      ctx.lineTo(620, 510);
      ctx.stroke();
      label('YOUR JOURNEY', 680, 225, 14, '#f7d98a', 'left', 700);
      wrapped('Collect three floating lights in each chapter. The beacon at the end stays dark until all three are found.', 680, 265, 400, 20, '#e4e8e4', 29);
      wrapped('Touch a lantern checkpoint to restore your three hearts. Falling costs a heart and returns you to the last checkpoint.', 680, 370, 400, 20, '#e4e8e4', 29);
      label('Gamepad: D-pad / left stick · A · B · Start', 680, 490, 16, '#aab9c7');
      this.drawMenu(this.getMenuItems(), 440, 550, 400, 50);
    }

    drawEnding() {
      const gradient = ctx.createLinearGradient(0, 0, 0, H);
      gradient.addColorStop(0, '#11183a');
      gradient.addColorStop(0.55, '#28516a');
      gradient.addColorStop(1, '#d08b72');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, W, H);
      for (const star of this.stars) {
        ctx.globalAlpha = 0.35 + Math.sin(this.time * 2 + star.phase) * 0.25;
        ctx.fillStyle = '#fff1c9';
        ctx.fillRect(star.x, star.y * 0.7, star.size, star.size);
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.globalAlpha = 0.28 + Math.sin(this.endingTime) * 0.08;
      ctx.strokeStyle = '#a4f0cf';
      ctx.lineWidth = 35;
      ctx.beginPath();
      ctx.moveTo(-100, 220);
      ctx.bezierCurveTo(280, 20, 570, 350, 940, 110);
      ctx.bezierCurveTo(1100, 20, 1220, 80, 1380, 30);
      ctx.stroke();
      ctx.strokeStyle = '#d4b5f2';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(-100, 280);
      ctx.bezierCurveTo(300, 100, 620, 390, 1000, 170);
      ctx.bezierCurveTo(1160, 90, 1260, 150, 1380, 100);
      ctx.stroke();
      ctx.restore();
      for (let index = 0; index < 4; index += 1) {
        const angle = this.endingTime * 0.35 + index * Math.PI / 2;
        shardIcon(W / 2 + Math.cos(angle) * 180, 290 + Math.sin(angle) * 45, 18, ['#f7d98a', '#e8a47c', '#8ce1d5', '#c2b5d9'][index]);
      }
      label('MOONWARD', W / 2, 105, 18, '#f7d98a', 'center', 700);
      label('The night is yours again.', W / 2, 185, 50, '#fff1c9', 'center', 700, 'serif');
      label('Four beacons burning. One small keeper, home at last.', W / 2, 225, 20, '#d6e4df', 'center');
      label(`Journey time  ${this.formatTime(this.totalTime)}  ·  All four realms restored`, W / 2, 375, 18, '#f7d98a', 'center');
      this.drawMenu(this.getMenuItems(), 440, 435, 400, 52);
      label('Thank you for carrying the light.', W / 2, 650, 16, '#d6e4df', 'center');
    }

    drawToast() {
      ctx.font = '400 17px "Trebuchet MS", "Segoe UI", sans-serif';
      const width = Math.min(820, ctx.measureText(this.toast.text).width + 50);
      const x = (W - width) / 2;
      roundedRect(x, 650, width, 40, 10);
      ctx.fillStyle = 'rgba(8, 15, 29, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(247, 217, 138, 0.35)';
      ctx.stroke();
      label(this.toast.text, W / 2, 676, 17, '#f7e8bd', 'center');
    }

    formatTime(seconds) {
      const minutes = Math.floor(seconds / 60);
      const remainder = Math.floor(seconds % 60).toString().padStart(2, '0');
      return `${minutes}:${remainder}`;
    }
  }

  const game = new Game();
  window.moonward = game;
})();
