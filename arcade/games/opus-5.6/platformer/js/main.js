/* A Letter for the Storm: state machine and glue. Fixed-step simulation, interpolated rendering, events to renderer/actors/audio/UI. */
(function () {
  'use strict';
  const LS = (window.LS = window.LS || {}), P = window.Platform, { Input, Loop, Sound, Store, View, Fullscreen } = P;
  const Q = new URLSearchParams(location.search), DT = 1 / 120;
  const lvl = () => ({ done: false, letters: [false, false, false], swift: false, unruffled: false, time: 0, buttons: 0 });
  const store = Store.open('letter-for-the-storm', {
    v: 1, levels: [lvl(), lvl(), lvl(), lvl()], seen: {}, last: 0, ended: false, resume: null,
    settings: { music: 0.8, sfx: 0.8, shake: true, reduced: false, rumble: true, hearts8: false, nopit: false, slow: false, longglide: false, buttons: 'Normal', lefty: false }, // the last two: touch only
  });
  const set = store.data.settings;
  const G = (LS.Game = { store, S: null, state: 'boot', level: 0, bot: Q.has('bot'), muted: Q.has('mute'), hold: 0, grace: 0, pending: null, time: 0, card: null });
  const canvas = document.getElementById('view'), seenErr = new Set();
  const call = (o, f, ...a) => { try { return o?.[f]?.(...a); } catch (e) { const k = f + e?.message; if (!seenErr.has(k)) { seenErr.add(k); console.error('[' + f + ']', e?.stack ?? e); } } };

  G.applySettings = function () {
    Sound.setVolume('music', G.muted ? 0 : set.music); Sound.setVolume('sfx', G.muted ? 0 : set.sfx);
    Input.rumbleOn = set.rumble; if (G.S) G.S.noHitstop = set.reduced; document.body.classList.toggle('reduced', set.reduced); store.save();
  };
  G.stamps = (i) => { const l = store.data.levels[i]; return [l.done, l.letters.every(Boolean), l.swift, l.unruffled]; };
  G.total = () => store.data.levels.reduce((n, l, i) => n + G.stamps(i).filter(Boolean).length, 0);
  G.unlocked = () => { let n = 1; for (const l of store.data.levels) if (l.done) n++; else break; return Math.min(4, n); };

  G.set = function (state, data) { const prev = G.state; G.state = state; Input.flush(); LS.UI.screen(state, data, prev); };

  /* ---------- flow: map -> (story) -> play -> results -> (story) -> map */
  G.title = function () { G.S = null; call(LS.Audio, 'music', 'title'); G.set('title'); };
  G.map = function (focus) { G.S = null; call(LS.Audio, 'music', 'title'); G.set('map', { focus }); };
  G.start = function (i, opt = {}) {
    const L = LS.Levels?.[i]; if (!L || !LS.Sim) { LS.UI.toast('This place is still being drawn.'); return; }
    const cards = (L.story?.intro ?? []).filter((c) => opt.story || !store.data.seen[c]);
    const go = () => LS.UI.curtain(() => {
      const a = { hearts8: set.hearts8, nopit: set.nopit, slow: set.slow, longglide: set.longglide }, r = opt.resume;
      // a checkpoint is a 0-based postbox index; -1 = the start of the level
      G.level = i; G.S = LS.Sim.create(i, { assist: a, checkpoint: opt.checkpoint ?? r?.cp ?? -1, seed: Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0, resume: r, bossPhase: opt.bossPhase });
      G.S.noHitstop = set.reduced; G.reading = null; G.botPlayer = null;
      G.assisted = Object.values(a).some(Boolean); G.hold = 0; G.grace = 0.35; G.pending = null; store.data.last = i; if (!r) store.data.resume = null; store.save();
      call(LS.Render, 'loadLevel', G.S); call(LS.Actors, 'loadLevel', G.S); call(LS.Audio, 'music', 'level' + (i + 1)); G.set('play'); LS.UI.intro(L, i);
    });
    if (cards.length && !Q.has('nostory')) G.story(cards, go); else go();
  };
  G.story = function (cards, then) { cards.forEach((c) => (store.data.seen[c] = 1)); store.save(); G.S = null; G.set('story', { cards, then }); };
  G.pause = function (why) { if (G.state !== 'play' || G.pending) return; G.set('pause', { why }); };
  G.resume = function () { if (G.state !== 'pause') return; G.grace = 0.35; G.set('play'); };

  function finished() {
    const S = G.S, l = store.data.levels[G.level], L = LS.Levels[G.level], letters = [0, 1, 2].map((k) => !!S.letters?.[k]), before = G.stamps(G.level), time = S.playTime ?? S.time;
    l.done = true; l.letters = l.letters.map((v, k) => v || letters[k]); if (time <= (L.par ?? 0)) l.swift = true; if (!S.deaths) l.unruffled = true; l.time = l.time ? Math.min(l.time, time) : time; l.buttons = Math.max(l.buttons, S.buttons | 0);
    store.data.resume = null; store.save(); const data = { level: G.level, name: L.name, time, par: L.par ?? 0, letters, buttons: S.buttons | 0, deaths: S.deaths | 0, before, after: G.stamps(G.level), now: [true, letters.every(Boolean), time <= (L.par ?? 0), !S.deaths] };
    const last = G.level === 3, outro = Q.has('nostory') ? [] : (L.story?.outro ?? []).filter((c) => c !== 'boss'); // the letter was read on the spot
    const results = () => { call(LS.Audio, 'music', last ? 'ending' : 'title'); G.set('results', { ...data, then: () => { if (last) { store.data.ended = true; store.save(); LS.UI.curtain(() => G.map(3)); } else if (outro.some((c) => !store.data.seen[c])) G.story(outro, () => LS.UI.curtain(() => G.map(G.level + 1))); else LS.UI.curtain(() => G.map(G.level + 1)); } }); };
    if (last) { call(LS.Audio, 'music', 'ending'); LS.UI.curtain(() => G.story(outro.length ? outro : ['end1', 'end2', 'end3', 'end4'], () => LS.UI.curtain(results))); }
    else results();
  }

  /* ---------- one fixed step */
  function step() {
    const S = G.S; let inp = Input.tick();
    if (inp.pressed.start) { G.pause(); return false; }
    if (G.reading) inp = LS.UI.reading(inp, DT);
    if (G.grace > 0) { G.grace -= DT; if (inp.pressed.a || inp.pressed.x) G.late = { a: inp.pressed.a, x: inp.pressed.x }; return; }
    if (G.hold > 0) { G.hold -= DT; if (inp.pressed.a || inp.pressed.x) G.late = { ...G.late, ...inp.pressed }; if (inp.released.a) G.lateUp = true; return; }
    if (G.late) { inp.pressed = { ...G.late, ...inp.pressed }; G.late = null; } if (G.lateUp) { inp.released = { ...inp.released, a: true }; G.lateUp = false; }
    if (G.bot && LS.Bot && !G.reading) { G.botPlayer ??= LS.Bot.create ? LS.Bot.create(S, Q.get('bot')) : LS.Bot; inp = G.botPlayer.think?.(S) ?? inp; } // only for steps the sim really takes: the routes are recorded step by step
    if (G.drop > 0) { G.drop -= DT; if (LS.Phys.canDrop(S)) inp = { ...inp, down: true, moveY: 1, a: true, pressed: { ...inp.pressed, a: true, down: true } }; } // the "down" button on a touch screen is down and jump in one
    S.assist.touch = Input.device === 'touch'; S.cam.low = Math.min(150, Math.max(0, P.Touch.covered() - 140)); S.step(inp);
    if (S.events.length) { const ev = S.events.splice(0); for (const e of ev) handle(e, S); }
    if (S.phase === 'exit' && !G.pending) G.pending = { fn: finished, t: 1.5 };
    if (G.state !== 'play') return false;
  }
  function handle(e, S) {
    call(LS.Render, 'event', e, S); call(LS.Actors, 'event', e, S); call(LS.Audio, 'event', e, S); LS.UI.event(e, S);
    const hs = set.reduced ? 0 : 1; // the sim has its own hit-stop for hits; here only for a death and a new boss phase
    switch (e.t) {
      case 'drop': G.drop = 0; break;
      case 'swatHit': Input.rumble(0.3, 0.5, 80); break;
      case 'enemyDown': Input.rumble(0.4, 0.4, 100); break;
      case 'hurt': Input.rumble(0.8, 0.6, 220); break;
      case 'death': G.hold = 0.12 * hs; Input.rumble(1, 0.8, 350); break;
      case 'bounce': Input.rumble(0.15, 0.4, 70); break;
      case 'lightning': Input.rumble(0.5, 0.3, 160); break;
      case 'bell': case 'lever': case 'mill': case 'letter': Input.rumble(0.2, 0.5, 120); break;
      case 'gate': Input.rumble(0.4, 0.2, 400); break;
      case 'checkpoint': store.data.resume = { level: G.level, cp: S.checkpoint, letters: [0, 1, 2].map((k) => !!S.letters?.[k]), buttons: S.buttons, time: S.playTime, deaths: S.deaths }; store.save(); break;
      case 'bossPhase': G.hold = 0.12 * hs; Input.rumble(0.8, 0.6, 300); break;
      case 'bossHit': Input.rumble(0.8, 0.6, 260); break;
      case 'bossSlam': Input.rumble(1, 0.3, 200); break;
      case 'bossLetter': G.reading = { t: 0 }; break; // the world goes on; the letter opens over it
    }
  }

  /* ---------- frame */
  function update() {
    if (G.pending && G.state === 'play') { G.pending.t -= DT; if (G.pending.t <= 0) { const f = G.pending.fn; G.pending = null; f(); return false; } }
    if (G.state === 'play') return step();
  }
  let shownParam = 0;
  function render(alpha, fdt, now) {
    G.time = now; Loop.scale = G.state === 'play' ? G.S?.timeScale ?? 1 : 1;
    if (G.state !== 'play') { const list = Input.menu(); if (!LS.UI.input(list)) P.Menu.input(list); }
    const S = G.S, scene = S ? 'play' : G.state === 'story' ? 'story' : G.state === 'map' ? 'map' : 'title', still = G.state !== 'play' || G.hold > 0 || G.grace > 0, adt = G.state === 'pause' ? 0 : fdt * Loop.scale;
    if (S) call(LS.Actors, 'update', adt, S);
    if (scene !== 'story') call(LS.Render, 'draw', S, still ? 1 : alpha, adt, now, { scene, reduced: set.reduced, shake: set.shake && !set.reduced });
    if (S && now - shownParam > 0.05) { shownParam = now; const h = S.hero, H = S.level?.map?.length ? S.level.map.length * 64 : 1; call(LS.Audio, 'param', { water01: h.inWater ? 1 : 0, height01: Math.max(0, Math.min(1, 1 - h.y / H)), intensity01: Math.max(S.env?.layer ?? 0, S.boss?.active ? 0.6 : 0), bossPhase: S.boss?.phase ?? 0, danger01: h.hearts <= 1 ? 1 : 0 }); }
    LS.UI.frame(S, now, fdt, still ? 1 : alpha);
  }
  Object.defineProperty(window, 'state', { get() { const S = G.S, h = S?.hero; return { state: G.state, screen: LS.UI.current, level: G.level + 1, sound: Sound.ready, device: Input.device, renderer: G.renderer, stamps: G.total(), ...(S ? { phase: S.phase, time: +S.time.toFixed(1), x: Math.round(h.x), y: Math.round(h.y), tile: [Math.floor(h.x / 64), Math.floor((h.y - 1) / 64)], hero: h.state, hearts: h.hearts, air: h.inWater ? +(h.air ?? 1).toFixed(2) : undefined, buttons: S.buttons, letters: S.letters, deaths: S.deaths, checkpoint: S.checkpoint, boss: S.boss ? S.boss.phase + ':' + S.boss.state : undefined } : {}) }; } });

  function boot() {
    View.init(document.getElementById('stage'), document.getElementById('ui'));
    const size = (w, h) => { const c = document.getElementById('view'); c.width = w; c.height = h; // the renderer may have replaced the canvas (2D fallback)
      call(LS.Render, 'resize', w, h); };
    G.renderer = call(LS.Render, 'init', canvas) ?? 'none'; View.onresize(size); size(View.w, View.h); call(LS.Actors, 'init');
    LS.UI.init(G);
    P.Touch.init({ state: () => (G.state === 'play' ? (G.reading ? 'tap' : 'play') : G.state === 'gate' ? 'gate' : 'menu'), move: () => (G.S?.hero.inWater ? 'stick' : 'arrows'),
      buttons: [{ id: 'a', r: 0.62, x: 0.62, y: 0.62, svg: LS.UI.jumpButton }, { id: 'x', r: 0.47, x: 1.86, y: 0.5, svg: LS.UI.swatButton },
        { id: 'd', r: 0.52, x: 0.62, y: 1.94, svg: LS.UI.downButton, on: () => !!G.S && LS.Phys.canDrop(G.S), press: () => { G.drop = 0.3; } }], size: () => ({ Small: 0.82, Normal: 1, Large: 1.2 })[set.buttons] ?? 1, lefty: () => set.lefty, pause: () => G.pause(), layout: LS.UI.touchLayout,
      pull: (d) => { if (d !== 'down' || !G.S || !LS.Phys.canDrop(G.S)) return false; G.drop = 0.3; return true; } }); // pulling the thumb down does the same as the "down" button
    const ac = Sound.init(); if (ac) call(LS.Audio, 'init', ac, Sound.musicBus, Sound.sfxBus);
    G.applySettings();
    Sound.on((ready) => { LS.UI.sound(ready); if (ready && G.state === 'gate') G.title(); });
    Input.on('blur', () => G.pause('blur'));
    Input.on('pad', (ev) => { if (ev === 'disconnect') G.pause('pad'); LS.UI.pad(ev); });
    G.fullscreen = async () => LS.UI.fullscreen(await Fullscreen.toggle());
    Fullscreen.onrefuse = () => LS.UI.fullscreen('refused');
    document.addEventListener('fullscreenchange', () => LS.UI.fullscreen(Fullscreen.active ? 'on' : 'off'));
    window.addEventListener('keydown', (e) => { if (e.repeat) return; if (e.code === 'KeyF' && !Fullscreen.armed) G.fullscreen(); if (e.code === 'KeyM') { G.muted = !G.muted; G.applySettings(); LS.UI.toast(G.muted ? 'Sound muted (M)' : 'Sound on'); } });
    Loop.start({ dt: DT, update, render });
    if (Q.has('level')) G.start(Math.max(0, +Q.get('level') - 1), { checkpoint: Q.has('cp') ? +Q.get('cp') : -1, bossPhase: Q.has('boss') ? +Q.get('boss') : undefined });
    else if (Q.has('screen')) LS.UI.debug(Q.get('screen'));
    else if (Q.has('skipgate') || Sound.ready) G.title();
    else G.set('gate');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
