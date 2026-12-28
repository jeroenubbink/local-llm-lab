/* Shared browser shell for both games: input (keyboard + gamepad), fixed-step loop, audio core, saving, view, fullscreen.
   Source of truth: shared/platform.js. Each game carries an identical copy (js/platform.js), because a game folder must work on
   its own. After editing: cp shared/platform.js maze/js/ && cp shared/platform.js platformer/js/ */
(function (root) {
  'use strict';
  const P = (root.Platform = {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------------------------------------------------------------- input
     Actions: left right up down a b x y lb rb start select.
       a = A / Space / Enter / Z    b = B / Backspace / Escape in menus    x = X / J / K / X key    start = Start / Escape / P
     Edges are latched from events, so a tap shorter than a frame is never lost. Use exactly one of the two readers per frame:
       Input.tick()  one fixed simulation step -> { left..: held, pressed:{a:true..}, released:{}, moveX, moveY }
       Input.menu()  one rendered frame       -> ['up','down','left','right','ok','back','start','x','y'] with auto-repeat
     Call Input.flush() when changing screens. */
  const KEYS = {
    ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right'], ArrowUp: ['up'], KeyW: ['up'], ArrowDown: ['down'], KeyS: ['down'],
    Space: ['a'], Enter: ['a'], NumpadEnter: ['a'], KeyZ: ['a'], KeyX: ['x'], KeyJ: ['x'], KeyK: ['x'], KeyC: ['y'], KeyL: ['y'],
    Escape: ['start', 'esc'], KeyP: ['start'], Backspace: ['b'], KeyQ: ['lb'], KeyE: ['rb'], Tab: ['select'],
  };
  const STD = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'select', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right'];
  const XPAD = ['a', 'b', 'x', 'y', 'lb', 'rb', 'select', 'start', 'home', 'ls', 'rs']; // unmapped pads through the Linux xpad driver
  const keyHeld = new Set(), padHeld = new Set();
  let edges = {}, ups = {}, rep = {}, lastPad = null, stick = { x: 0, y: 0 }, stickDir = { x: 0, y: 0 };
  const listeners = { device: [], pad: [], blur: [], anykey: [] };
  const Input = (P.Input = {
    device: 'keyboard', padConnected: false, padName: '', fourWay: false, rumbleOn: true,
    on(ev, fn) { listeners[ev].push(fn); },
    held(a) { return keyHeld.has(a) || padHeld.has(a); },
    flush() { edges = {}; ups = {}; rep = {}; },
    tick() {
      const pressed = edges, released = ups; edges = {}; ups = {};
      const h = (a) => Input.held(a) || !!pressed[a];
      const s = { pressed, released, left: h('left'), right: h('right'), up: h('up'), down: h('down'), a: h('a'), b: h('b'), x: h('x'), y: h('y'), lb: h('lb'), rb: h('rb') };
      const kx = (s.right ? 1 : 0) - (s.left ? 1 : 0), ky = (s.down ? 1 : 0) - (s.up ? 1 : 0);
      s.moveX = Math.abs(stick.x) > 0.25 && !keyHeld.size ? clamp(stick.x * 1.15, -1, 1) : kx;
      s.moveY = Math.abs(stick.y) > 0.25 && !keyHeld.size ? clamp(stick.y * 1.15, -1, 1) : ky;
      return s;
    },
    menu(now = performance.now()) {
      const out = [], e = edges; edges = {}; ups = {};
      for (const d of ['up', 'down', 'left', 'right']) {
        if (e[d]) { out.push(d); rep[d] = now + 380; } else if (Input.held(d)) { if (!rep[d]) rep[d] = now + 380; else if (now >= rep[d]) { out.push(d); rep[d] = now + 95; } } else rep[d] = 0;
      }
      if (e.a) out.push('ok'); if (e.b || e.esc) out.push('back'); else if (e.start) out.push('start');
      if (e.x) out.push('x'); if (e.y) out.push('y'); if (e.lb) out.push('lb'); if (e.rb) out.push('rb');
      return out;
    },
    rumble(strong = 0.5, weak = 0.5, ms = 120) {
      if (!Input.rumbleOn || Input.device !== 'gamepad') return;
      try { lastPad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) })?.catch?.(() => {}); } catch {}
    },
    poll() {
      const now = new Set(); let sx = 0, sy = 0, any = null;
      let pads = []; try { pads = navigator.getGamepads?.() ?? []; } catch {}
      for (const g of pads) {
        if (!g || !g.connected) continue; any = any ?? g;
        const std = g.mapping === 'standard', names = std ? STD : XPAD; let used = false;
        g.buttons.forEach((b, i) => { if ((b.pressed || b.value > 0.5) && names[i]) { now.add(names[i]); used = true; } });
        const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
        if (Math.hypot(ax, ay) > 0.25) { sx = ax; sy = ay; used = true; }
        if (!std) for (const [i, neg, pos] of [[6, 'left', 'right'], [7, 'up', 'down']]) { const v = g.axes[i]; if (v < -0.5 && v >= -1) now.add(neg), (used = true); else if (v > 0.5 && v <= 1) now.add(pos), (used = true); }
        if (used) lastPad = g;
      }
      stick.x = sx; stick.y = sy;
      // stick -> digital, with hysteresis so a resting thumb never flickers between directions
      const thr = (cur, v) => (Math.abs(v) > (cur && Math.sign(v) === cur ? 0.35 : 0.5) ? Math.sign(v) : 0);
      let dx = thr(stickDir.x, sx), dy = thr(stickDir.y, sy);
      if (Input.fourWay && dx && dy) { const keepX = stickDir.x && !stickDir.y; if (Math.abs(sx) > Math.abs(sy) * (keepX ? 0.8 : 1.25)) dy = 0; else dx = 0; }
      stickDir = { x: dx, y: dy };
      if (dx < 0) now.add('left'); if (dx > 0) now.add('right'); if (dy < 0) now.add('up'); if (dy > 0) now.add('down');
      for (const a of now) if (!padHeld.has(a)) { edges[a] = true; setDevice('gamepad'); }
      for (const a of padHeld) if (!now.has(a)) ups[a] = true;
      if (now.size) for (const a of now) if (!padHeld.has(a)) { listeners.pad.forEach((f) => f('press', a)); break; }
      padHeld.clear(); now.forEach((a) => padHeld.add(a));
      if (!!any !== Input.padConnected) { Input.padConnected = !!any; Input.padName = any?.id ?? ''; listeners.pad.forEach((f) => f(any ? 'connect' : 'disconnect')); if (!any) setDevice('keyboard'); }
    },
  });
  function setDevice(d) { if (Input.device !== d) { Input.device = d; listeners.device.forEach((f) => f(d)); } }
  const codes = new Set();
  function heldFromCodes() { keyHeld.clear(); for (const c of codes) for (const a of KEYS[c] ?? []) keyHeld.add(a); }
  function releaseAll() { for (const a of keyHeld) ups[a] = true; codes.clear(); keyHeld.clear(); }
  if (root.addEventListener && root.document) {
    root.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const acts = KEYS[e.code]; if (acts) e.preventDefault();
      if (e.repeat || codes.has(e.code)) return;
      codes.add(e.code); setDevice('keyboard');
      if (acts) for (const a of acts) edges[a] = true;
      heldFromCodes(); listeners.anykey.forEach((f) => f(e.code));
    });
    root.addEventListener('keyup', (e) => { const acts = KEYS[e.code]; codes.delete(e.code); heldFromCodes(); if (acts) for (const a of acts) if (!keyHeld.has(a)) ups[a] = true; });
    root.addEventListener('blur', () => { releaseAll(); listeners.blur.forEach((f) => f()); });
    root.document.addEventListener('visibilitychange', () => { if (root.document.hidden) { releaseAll(); listeners.blur.forEach((f) => f()); } });
  }

  /* ---------------------------------------------------------------- loop: fixed step + interpolation
     Loop.start({ dt: 1/120, update(dt), render(alpha, frameDt, now) }); Loop.scale = 1 (slow motion < 1). update() returning false
     drops the rest of the accumulated time (use it when switching screens). */
  /* Even steps. The screen shows frames at a fixed beat, but the clock a page gets is rounded (Firefox: whole milliseconds, so 16, 17, 17, 16 ...) and moving things
     by those numbers makes them tremble. So: learn the beat, and when a frame took about a whole number of beats, count exactly that many. What rounding leaves over is
     kept in `owed` and paid back in tiny bits, so game time never drifts from real time. */
  let beat = 0, owed = 0; const seen = [];
  function even(raw) {
    if (raw > 0.002 && raw < 0.05) { seen.push(raw); if (seen.length > 90) seen.shift(); if (seen.length >= 12 && (seen.length < 30 || P.Loop.frames % 15 === 0)) { const s = seen.slice().sort((a, b) => a - b), m = s[s.length >> 1], near = s.filter((x) => Math.abs(x - m) < 0.0022); beat = near.length > seen.length * 0.6 ? near.reduce((a, b) => a + b, 0) / near.length : 0; } }
    if (!beat || raw > 0.1) { owed = 0; return raw; }
    const n = Math.max(1, Math.round(raw / beat)), snap = n * beat; if (Math.abs(raw - snap) > 0.0035) { owed = 0; return raw; }
    owed += raw - snap; const pay = clamp(owed * 0.05, -0.0002, 0.0002); owed -= pay; return snap + pay;
  }
  P.evenStep = even; // for the tests
  P.Loop = {
    scale: 1, frames: 0,
    start({ dt = 1 / 120, update, render }) {
      let last = performance.now(), acc = 0;
      const frame = (t) => {
        root.requestAnimationFrame(frame);
        const now = Math.max(t, last); let el = even((now - last) / 1000); last = now; if (el > 0.1) el = 0.1; // never a spiral of death, never a leap
        Input.poll(); acc += el * P.Loop.scale;
        while (acc >= dt) { acc -= dt; if (update(dt) === false) { acc = 0; break; } }
        render(acc / dt, el, now / 1000); P.Loop.frames++;
      };
      root.requestAnimationFrame((t) => { last = t; frame(t); });
    },
  };

  /* ---------------------------------------------------------------- audio core
     musicBus -> duck -> musicVol \
     sfxBus   ---------> sfxVol   -> master -> glue compressor -> limiter -> speakers.
     Browsers start sound only after a key press, click or touch; gamepad buttons do not count. Any such event resumes the
     context. Sound.ready is true once sound really plays; Sound.on(fn) is called when that changes. */
  const subs = [];
  const Sound = (P.Sound = {
    ctx: null, musicBus: null, sfxBus: null, ready: false, vol: { music: 0.8, sfx: 0.8 }, userSuspended: false,
    on(fn) { subs.push(fn); },
    init() {
      if (Sound.ctx) return Sound.ctx;
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
      const c = (Sound.ctx = new AC({ latencyHint: 'interactive' })), g = Sound.build(c, c.destination);
      Object.assign(Sound, g); Sound.setVolume('music', Sound.vol.music); Sound.setVolume('sfx', Sound.vol.sfx);
      c.onstatechange = sync; sync(); return c;
    },
    build(c, dest) { // also used by the offline loudness tests, so what is measured is what is heard
      const G = (v) => { const n = c.createGain(); n.gain.value = v; return n; };
      const musicBus = G(1), duckNode = G(1), musicVol = G(1), sfxBus = G(1), sfxVol = G(1), master = G(1), comp = c.createDynamicsCompressor(), lim = c.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.012; comp.release.value = 0.18;
      lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
      musicBus.connect(duckNode).connect(musicVol).connect(master); sfxBus.connect(sfxVol).connect(master); master.connect(comp).connect(lim).connect(dest);
      return { musicBus, duckNode, musicVol, sfxBus, sfxVol, master };
    },
    setVolume(which, v) { Sound.vol[which] = clamp(v, 0, 1); const n = which === 'music' ? Sound.musicVol : Sound.sfxVol; if (n) n.gain.setTargetAtTime(Math.pow(Sound.vol[which], 1.6) * 1.4, Sound.ctx.currentTime, 0.02); },
    duck(amount = 0.5, time = 0.4) { if (!Sound.ctx) return; const g = Sound.duckNode.gain, t = Sound.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - amount, t, 0.03); g.setTargetAtTime(1, t + time, 0.25); },
    unlock() { const c = Sound.init(); if (c && c.state !== 'running' && !Sound.userSuspended) c.resume().then(sync, () => {}); },
    pauseAll(p) { Sound.userSuspended = p; if (!Sound.ctx) return; if (p) Sound.ctx.suspend(); else Sound.ctx.resume().then(sync, () => {}); },
  });
  function sync() { const r = !!Sound.ctx && Sound.ctx.state === 'running'; if (r !== Sound.ready) { Sound.ready = r; subs.forEach((f) => f(r)); } }
  if (root.document) {
    for (const ev of ['keydown', 'pointerdown', 'pointerup', 'touchend']) root.addEventListener(ev, () => Sound.unlock(), true);
    root.document.addEventListener('visibilitychange', () => { if (Sound.ctx) Sound.pauseAll(root.document.hidden); });
  }

  /* ---------------------------------------------------------------- saving */
  P.Store = {
    open(key, defaults) {
      const merge = (d, s) => { if (Array.isArray(d) || typeof d !== 'object' || !d) return s === undefined || typeof s !== typeof d ? d : s; const o = { ...d }; for (const k in s ?? {}) o[k] = k in d ? merge(d[k], s[k]) : s[k]; return o; };
      let raw = null; try { raw = JSON.parse(root.localStorage.getItem(key)); } catch {}
      const st = { data: merge(JSON.parse(JSON.stringify(defaults)), raw ?? undefined), save() { try { root.localStorage.setItem(key, JSON.stringify(st.data)); } catch {} }, reset() { st.data = JSON.parse(JSON.stringify(defaults)); st.save(); } };
      if (typeof st.data !== 'object' || !st.data) st.data = JSON.parse(JSON.stringify(defaults));
      return st;
    },
  };

  /* ---------------------------------------------------------------- view: a 16:9 stage, scaled to the window
     #stage holds the canvas (any pixel size) and #ui, a 1920x1080 DOM layer scaled as a whole. View.w/h = canvas pixels to use. */
  P.View = {
    w: 1920, h: 1080, scale: 1, maxPixels: 2560 * 1440, fns: [],
    onresize(fn) { P.View.fns.push(fn); },
    init(stage, ui) {
      const fit = () => {
        const W = root.innerWidth, H = root.innerHeight, s = Math.min(W / 1920, H / 1080), w = Math.round(1920 * s), h = Math.round(1080 * s);
        Object.assign(stage.style, { position: 'absolute', width: w + 'px', height: h + 'px', left: ((W - w) >> 1) + 'px', top: ((H - h) >> 1) + 'px', overflow: 'hidden' });
        if (ui) Object.assign(ui.style, { position: 'absolute', left: 0, top: 0, width: '1920px', height: '1080px', transformOrigin: '0 0', transform: `scale(${w / 1920})` });
        let pw = w * (root.devicePixelRatio || 1), ph = h * (root.devicePixelRatio || 1); const k = Math.min(1, Math.sqrt(P.View.maxPixels / (pw * ph)));
        P.View.w = Math.max(320, Math.round(pw * k)); P.View.h = Math.max(180, Math.round(ph * k)); P.View.scale = w / 1920; P.View.fns.forEach((f) => f(P.View.w, P.View.h));
      };
      root.addEventListener('resize', fit); fit(); P.View.fit = fit;
    },
  };

  /* ---------------------------------------------------------------- fullscreen
     Like sound, a gamepad press is no "user gesture": toggle() then resolves to 'armed' and the next key press or click does it.
     'refused' = the browser said no although a key was really pressed (embedded page, policy): stop asking.
     Show that to the player ("press any key or click for fullscreen"). */
  let armed = false;
  P.Fullscreen = {
    get active() { return !!root.document?.fullscreenElement; }, get armed() { return armed; },
    async toggle() {
      const d = root.document; armed = false;
      if (d.fullscreenElement) { try { await d.exitFullscreen(); } catch {} return 'off'; }
      try { await d.documentElement.requestFullscreen({ navigationUI: 'hide' }); return 'on'; } catch { if (root.navigator.userActivation?.isActive) return 'refused'; armed = true; return 'armed'; }
    },
    disarm() { armed = false; },
  };
  if (root.document) for (const ev of ['keydown', 'pointerdown']) root.addEventListener(ev, () => { if (armed) P.Fullscreen.toggle().then((r) => { if (r !== 'on') { armed = false; P.Fullscreen.onrefuse?.(); } }); });

  /* ---------------------------------------------------------------- glyphs: a prompt that always shows the active device
     P.glyph('a') -> HTML holding both the keyboard and the gamepad drawing; body[data-device] decides which one is visible. */
  const KB = { a: 'Space', b: 'Esc', x: 'X', y: 'C', start: 'Esc', lb: 'Q', rb: 'E', ok: 'Enter' };
  const cross = (d) => `<svg viewBox="0 0 40 40"><path class="gd" d="M15 4h10v11h11v10H25v11H15V25H4V15h11z"/>${{ left: '<path class="gh" d="M4 15h11v10H4z"/>', right: '<path class="gh" d="M25 15h11v10H25z"/>', up: '<path class="gh" d="M15 4h10v11H15z"/>', down: '<path class="gh" d="M15 25h10v11H15z"/>', all: '<path class="gh" d="M4 15h11v10H4zM25 15h11v10H25zM15 4h10v11H15zM15 25h10v11H15z"/>', x: '<path class="gh" d="M4 15h11v10H4zM25 15h11v10H25z"/>' }[d] ?? ''}</svg>`;
  P.glyph = function (a, kb) {
    let pad, key;
    if (/^(dpad|move|left|right|up|down)/.test(a)) {
      const [name, d = name === 'move' || name === 'dpad' ? 'all' : name] = a.split('-');
      pad = `<b class="pd cross">${cross(d)}</b>`;
      const K = (t) => `<kbd>${t}</kbd>`, one = { left: '←', right: '→', up: '↑', down: '↓' };
      key = `<b class="kb">${kb ? K(kb) : one[d] ? K(one[d]) : d === 'x' ? K('←') + K('→') : K('←') + K('↑') + K('↓') + K('→')}</b>`;
    } else {
      const n = a === 'ok' ? 'a' : a, face = /^[abxy]$/.test(n);
      pad = face ? `<b class="pd face face-${n}">${n.toUpperCase()}</b>` : `<b class="pd pill">${{ start: 'Start', select: 'Select', lb: 'LB', rb: 'RB' }[n] ?? n}</b>`;
      key = `<b class="kb"><kbd>${kb ?? KB[a] ?? a}</kbd></b>`;
    }
    return `<span class="gl">${key}${pad}</span>`;
  };
  if (root.document) { const set = (d) => { if (root.document.body) root.document.body.dataset.device = d; }; Input.on('device', set); root.document.addEventListener('DOMContentLoaded', () => set(Input.device)); if (root.document.body) set(Input.device); }

  /* ---------------------------------------------------------------- menu: focus and actions for DOM screens
     Focusable = [data-act] inside the shown element. data-kind: button (default) | slider (min,max,step,value) | toggle | choice.
     Menu.show(el, { on:{act(el, value)}, back(), focus:'act' }); feed it Input.menu() once per frame through Menu.input(list).
     Mouse hover focuses, click activates. Menu.sound(kind) is called with move|ok|back|change|error. */
  const Menu = (P.Menu = {
    el: null, cur: null, on: {}, back: null, sound: () => {}, locked: false,
    items() { return Menu.el ? [...Menu.el.querySelectorAll('[data-act]')].filter((e) => e.offsetParent !== null && !e.hasAttribute('disabled')) : []; },
    show(el, { on = {}, back = null, focus = null } = {}) { Menu.focus(null); Menu.el = el; Menu.on = on; Menu.back = back; Input.flush(); if (el) { const it = Menu.items(); Menu.focus(it.find((e) => e.dataset.act === focus || e.dataset.id === focus) ?? it.find((e) => e.hasAttribute('data-first')) ?? it[0] ?? null); } },
    hide() { Menu.show(null); },
    focus(e, loud) { if (Menu.cur === e) return; Menu.cur?.classList.remove('focus'); Menu.cur = e; if (e) { e.classList.add('focus'); const sc = e.closest('[data-scroll]'); if (sc) e.scrollIntoView({ block: 'nearest' }); if (loud) Menu.sound('move'); Menu.onfocus?.(e); } },
    move(d) {
      const cur = Menu.cur, all = Menu.items(); if (!all.length) return; if (!cur || !all.includes(cur)) return Menu.focus(all[0], true);
      if ((d === 'left' || d === 'right') && Menu.adjust(cur, d === 'left' ? -1 : 1)) return;
      const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2, v = d === 'up' || d === 'down', s = d === 'up' || d === 'left' ? -1 : 1;
      let best = null, bs = 1e9, far = null, fs = -1e9;
      for (const e of all) { if (e === cur) continue; const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; const along = (v ? y - cy : x - cx) * s; let side = Math.abs(v ? x - cx : y - cy);
        if (v ? r.left < c.right && r.right > c.left : r.top < c.bottom && r.bottom > c.top) side *= 0.25;
        if (along > 4) { const q = along + side * 2.2; if (q < bs) { bs = q; best = e; } } else if (along < -4) { const q = -along - side * 3; if (q > fs) { fs = q; far = e; } } }
      if (!best && v) best = far; // lists wrap around
      if (best) Menu.focus(best, true);
    },
    adjust(e, s) {
      const k = e.dataset.kind; if (k === 'toggle') { Menu.set(e, e.dataset.value === '1' ? '0' : '1'); return true; }
      if (k === 'slider') { const a = +e.dataset.min || 0, b = +(e.dataset.max ?? 10), st = +e.dataset.step || 1, v = clamp(+e.dataset.value + s * st, a, b); if (v === +e.dataset.value) Menu.sound('error'); else Menu.set(e, v); return true; }
      if (k === 'choice') { const o = e.dataset.options.split('|'), i = (o.indexOf(e.dataset.value) + s + o.length) % o.length; Menu.set(e, o[i]); return true; }
      return false;
    },
    paint(e, v) { e.dataset.value = v; if (e.dataset.kind === 'slider') e.style.setProperty('--v', ((+v - (+e.dataset.min || 0)) / ((+(e.dataset.max ?? 10)) - (+e.dataset.min || 0))).toFixed(4)); const o = e.querySelector('[data-out]'); if (o) o.textContent = e.dataset.kind === 'toggle' ? (v === '1' || v === 1 ? 'On' : 'Off') : e.dataset.kind === 'choice' ? v : v; },
    set(e, v) { Menu.paint(e, String(v)); Menu.sound('change'); Menu.on[e.dataset.act]?.(e, e.dataset.value); },
    press(e) { if (!e || Menu.locked) return; if (e.dataset.kind === 'toggle' || e.dataset.kind === 'choice') return Menu.adjust(e, 1); if (e.dataset.kind === 'slider') return; if (e.classList.contains('locked')) { Menu.sound('error'); e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); return; } Menu.sound('ok'); Menu.on[e.dataset.act]?.(e, e.dataset.id); },
    input(list) {
      for (const a of list) { if (!Menu.el || Menu.locked) return; if (a === 'ok') Menu.press(Menu.cur); else if (a === 'back') { if (Menu.back) { Menu.sound('back'); Menu.back(); } } else if (a === 'start') { if (Menu.onstart?.()) return; } else if (a === 'left' || a === 'right' || a === 'up' || a === 'down') Menu.move(a); else Menu.onkey?.(a); }
    },
  });
  if (root.document) {
    const hit = (e) => { const t = e.target.closest?.('[data-act]'); return t && Menu.el?.contains(t) ? t : null; };
    let mx = -1, my = -1, drag = null;
    const slide = (el, x) => { const tr = el.querySelector('[data-track]') ?? el, r = tr.getBoundingClientRect(), a = +el.dataset.min || 0, b = +(el.dataset.max ?? 10), st = +el.dataset.step || 1, v = clamp(Math.round((a + ((x - r.left) / r.width) * (b - a)) / st) * st, a, b); if (v !== +el.dataset.value) Menu.set(el, v); };
    root.addEventListener('pointermove', (e) => { if (drag) return slide(drag, e.clientX); if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) < 3) return; mx = e.clientX; my = e.clientY; root.document.body?.classList.remove('nomouse'); const t = hit(e); if (t) Menu.focus(t, true); });
    root.addEventListener('pointerdown', (e) => { const t = hit(e); if (!t || e.button) return; Menu.focus(t); if (t.dataset.kind === 'slider') { drag = t; slide(t, e.clientX); } });
    root.addEventListener('pointerup', () => { drag = null; });
    root.addEventListener('click', (e) => { const t = hit(e); if (t && t.dataset.kind !== 'slider') { mx = e.clientX; my = e.clientY; Menu.press(t); } });
    const hideMouse = () => root.document.body?.classList.add('nomouse'); Input.on('anykey', hideMouse); Input.on('pad', hideMouse);
  }
})(typeof window !== 'undefined' ? window : globalThis);
