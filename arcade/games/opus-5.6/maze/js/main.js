/* Mothwane: state machine and glue. Fixed-step simulation, rendering with interpolation, events to renderer/audio/UI. */
(function () {
  'use strict';
  const MW = (window.MW = window.MW || {}), P = window.Platform, { Input, Loop, Sound, Store, View, Fullscreen } = P;
  const Q = new URLSearchParams(location.search), DT = 1 / 120;
  const store = Store.open('mothwane', {
    v: 1, best: 0, unlocked: 1, finished: false, loopBest: 0, scores: [], gardens: {}, hints: { steer: 0, flower: 0, flit: 0, wrap: 0 },
    settings: { music: 0.8, sfx: 0.8, shake: true, reduced: false, rumble: true, gentle: false, steer: 'Swipe', buttons: 'Normal', lefty: false }, // the last three: touch only
  });
  const set = store.data.settings;
  const G = (MW.Game = {
    store, S: null, state: 'boot', garden: 0, loop: 0, run: null, bot: Q.has('bot'), hold: 0, grace: 0, wish: -1, time: 0, muted: Q.has('mute'),
  });
  const canvas = document.getElementById('view');
  const call = (o, f, ...a) => { try { return o?.[f]?.(...a); } catch (e) { report(e, f); } };
  const seen = new Set();
  function report(e, where) { const k = where + e?.message; if (!seen.has(k)) { seen.add(k); console.error('[' + where + ']', e?.stack ?? e); } }

  /* ---------- settings */
  G.applySettings = function () {
    Sound.setVolume('music', G.muted ? 0 : set.music); Sound.setVolume('sfx', G.muted ? 0 : set.sfx);
    Input.rumbleOn = set.rumble; document.body.classList.toggle('reduced', set.reduced); store.save();
  };

  /* ---------- running a garden */
  const gardens = () => MW.Mazes?.length ?? 0;
  G.newRun = function (garden, loop = 0) { G.run = { score: 0, lives: undefined, from: garden, loop }; G.enter(garden, loop); };
  G.enter = function (garden, loop = G.loop) {
    if (!MW.Sim || !gardens()) { MW.UI.toast('The gardens are still being planted.'); return; }
    G.garden = garden % gardens(); G.loop = loop; G.set('loading');
    MW.UI.curtain(() => {
      const gentle = set.gentle;
      G.S = MW.Sim.create({ garden: G.garden, loop, gentle, seed: Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0, score: G.run.score, lives: G.run.lives });
      call(MW.Render, 'loadGarden', G.S); G.wish = -1; G.hold = 1.5; G.botPlayer = null; G.startLives = G.S.lives; G.t0 = 0;
      call(MW.Audio, 'music', 'garden' + (G.garden + 1));
      G.set('play'); MW.UI.intro(G.S, G.garden, loop);
    });
  };
  G.pause = function (why) { if (G.state !== 'play') return; G.set('pause', { why }); };
  G.resume = function () { if (G.state !== 'pause') return; G.grace = 0.5; G.set('play'); };
  G.quit = function () { G.S = null; G.run = null; call(MW.Audio, 'music', 'title'); G.set('title'); };

  G.set = function (state, data) {
    const prev = G.state; G.state = state; Input.flush(); Input.fourWay = state === 'play';
    if (state === 'title' && prev !== 'title') call(MW.Audio, 'music', 'title');
    MW.UI.screen(state, data, prev);
  };

  function cleared() {
    const d = store.data, g = G.S.maze, id = MW.Mazes[G.garden].id, rec = (d.gardens[id] = d.gardens[id] ?? { best: 0, clears: 0 });
    const S = G.S, last = G.garden === gardens() - 1, tally = { base: S.score, lives: S.lives, time: G.t0, noLoss: S.lives >= G.startLives };
    tally.bonusLife = tally.noLoss ? 1000 * (G.garden + 1) : 0; tally.bonusFlit = (S.player.flitCharges | 0) * 250;
    tally.total = tally.base + tally.bonusLife + tally.bonusFlit; rec.clears++; rec.best = Math.max(rec.best, tally.total); void g;
    G.run.score = tally.total; G.run.lives = S.lives; d.best = Math.max(d.best, tally.total); d.unlocked = Math.max(d.unlocked, Math.min(gardens(), G.garden + 2));
    if (last) { d.finished = true; d.loopBest = Math.max(d.loopBest, G.loop + 1); }
    store.save(); call(MW.Audio, 'preload', last ? 'ending' : 'garden' + (G.garden + 2)); G.set('clear', { ...tally, last, garden: G.garden });
  }
  G.next = function () {
    if (G.garden === gardens() - 1) { if (G.loop === 0) { G.S = null; call(MW.Audio, 'music', 'ending'); G.set('ending', { score: G.run.score }); return; } G.enter(0, G.loop + 1); return; }
    G.enter(G.garden + 1, G.loop);
  };
  G.secondNight = function () { G.run = G.run ?? { score: 0 }; G.enter(0, 1); };
  function over() {
    const d = store.data, S = G.S, score = S.score, entry = { score, garden: G.garden, loop: G.loop, date: Date.now() }, isBest = score > d.best;
    d.best = Math.max(d.best, score); let rank = -1; G.bank(entry); rank = d.scores.indexOf(entry); store.save();
    call(MW.Audio, 'music', 'none'); call(MW.Audio, 'ui', 'gameover'); G.set('over', { score, rank, isBest, garden: G.garden, loop: G.loop, left: S.dewLeft / S.dewTotal });
  }
  G.bank = function (entry) { const d = store.data; if (!entry.score || G.bot) return; d.scores.push(entry); d.scores.sort((a, b) => b.score - a.score); d.scores.length = Math.min(8, d.scores.length); };

  /* ---------- one fixed step */
  const NAMES = ['right', 'down', 'left', 'up'];
  function wishFrom(inp) {
    const pl = G.S.player; let fresh = -1;
    for (let d = 0; d < 4; d++) if (inp.pressed[NAMES[d]] && (fresh < 0 || d !== pl.dir)) fresh = d;
    if (fresh >= 0) { G.wish = fresh; G.asked = true; }
    // the tapped turn was taken and its key is up again, while another direction is still held: that one counts again
    else if (G.wish >= 0 && pl.dir === G.wish && !inp[NAMES[G.wish]]) for (let d = 0; d < 4; d++) if (inp[NAMES[d]]) G.wish = d;
    return G.wish;
  }
  const input = { dir: -1, held: false, flit: false };
  function step() {
    const S = G.S, inp = Input.tick();
    if (inp.pressed.start) { G.pause(); return false; }
    if (G.bot && MW.Bot) { G.botPlayer ??= MW.Bot.create('careful', Q.has('seed') ? +Q.get('seed') : 1); const b = G.botPlayer.think(S) ?? {}; input.dir = b.dir ?? -1; input.flit = !!b.flit; input.held = !!b.held; }
    // held: the wished direction is physically down right now, so pressing the same direction again after an automatic bend counts
    else { input.dir = wishFrom(inp); input.held = G.wish >= 0 && (!!inp[NAMES[G.wish]] || G.asked); /* asked: pressed or swiped just now, also when that fell in a moment of stillness */ input.flit = !!(inp.pressed.a || inp.pressed.x); }
    if (G.grace > 0) { G.grace -= DT; if (input.flit) Input.flush(); return; }
    if (G.hold > 0) { G.hold -= DT; if (input.flit && G.hold < 0.5) G.lateFlit = true; return; } // a tap while the garden is still being introduced does not spend a Flit
    if (G.lateFlit) { input.flit = true; G.lateFlit = false; }
    S.step(input); G.asked = false; if (S.phase === 'play') G.t0 += DT;
    if (S.events.length) { const ev = S.events.splice(0); for (const e of ev) handle(e, S); }
    if (G.state !== 'play') return false;
  }
  function handle(e, S) {
    call(MW.Render, 'event', e, S); call(MW.Audio, 'event', e, S); MW.UI.event(e, S);
    const shake = !set.reduced;
    switch (e.t) {
      case 'flower': G.hold = shake ? 0.07 : 0; Input.rumble(0.5, 0.7, 180); break;
      case 'unravel': G.hold = 0.09 + 0.03 * Math.min(3, e.chain | 0); Input.rumble(0.6, 0.4, 130); break;
      case 'flit': Input.rumble(0, 0.5, 90); break;
      case 'gift': case 'extraLife': Input.rumble(0.2, 0.5, 140); break;
      case 'death': G.hold = 0.28; Input.rumble(1, 0.8, 320); G.wish = -1; break;
      case 'near': Input.rumble(0.15, 0.3, 60); break;
      case 'ready': G.wish = -1; break;
      case 'clear': G.pending = { fn: cleared, t: 1.7 }; Input.rumble(0.3, 0.6, 400); break;
      case 'over': G.pending = { fn: over, t: 0.9 }; break;
    }
  }

  /* ---------- frame */
  function update() {
    if (G.pending && G.state === 'play') { G.pending.t -= DT; if (G.pending.t <= 0) { const f = G.pending.fn; G.pending = null; f(); return false; } }
    if (G.state === 'play') return step();
  }
  function render(alpha, fdt, now) {
    G.time = now;
    if (G.state !== 'play') { const list = Input.menu(); if (list.length) MW.UI.input(list); P.Menu.input(list); }
    const S = G.S, scene = G.state === 'ending' ? 'ending' : S ? 'play' : 'title', frozen = G.state !== 'play' || G.hold > 0 || G.grace > 0;
    call(MW.Render, 'draw', S, frozen ? 1 : alpha, G.state === 'pause' ? 0 : fdt, now, { scene, reduced: set.reduced, shake: set.shake && !set.reduced });
    if (S && MW.Audio?.intensity) call(MW.Audio, 'intensity', G.state === 'play' ? S.danger || 0 : 0, S.player.bloomDur ? Math.max(0, S.player.bloomT / S.player.bloomDur) : 0, S.dewTotal ? S.dewLeft / S.dewTotal : 1);
    MW.UI.frame(S, now, fdt);
  }
  Object.defineProperty(window, 'state', { get() { const S = G.S; return { state: G.state, garden: G.garden + 1, loop: G.loop, sound: Sound.ready, device: Input.device, fps: MW.Render?.fps, renderer: G.renderer, ...(S ? { phase: S.phase, score: S.score, lives: S.lives, dewLeft: S.dewLeft, dewTotal: S.dewTotal, flit: S.player.flitCharges, x: +S.player.x.toFixed(2), y: +S.player.y.toFixed(2), dir: S.player.dir, bloom: +(S.player.bloomT || 0).toFixed(1), time: +(S.time || 0).toFixed(1), gloams: S.gloams.map((g) => g.id + ':' + g.mode).join(' ') } : {}) }; } });

  /* ---------- boot */
  function boot() {
    View.init(document.getElementById('stage'), document.getElementById('ui'));
    const size = (w, h) => { const c = document.getElementById('view'); c.width = w; c.height = h; // the renderer may have replaced the canvas (2D fallback)
      call(MW.Render, 'resize', w, h); };
    G.renderer = call(MW.Render, 'init', canvas) ?? 'none'; View.onresize(size); size(View.w, View.h);
    MW.UI.init(G);
    P.Touch.init({ state: () => (G.state === 'play' ? 'play' : G.state === 'gate' ? 'gate' : 'menu'), move: () => (set.steer === 'Swipe' ? 'swipe' : 'dpad'), tap: true, padY: 0.95,
      buttons: [{ id: 'a', r: 0.62, x: 0.62, y: 0.62, svg: MW.UI.flitButton }], size: () => ({ Small: 0.82, Normal: 1, Large: 1.22 })[set.buttons] ?? 1, lefty: () => set.lefty, pause: () => G.pause(), layout: MW.UI.touchLayout });
    const ac = Sound.init(); if (ac) call(MW.Audio, 'init', ac, Sound.musicBus, Sound.sfxBus);
    G.applySettings();
    Sound.on((ready) => { MW.UI.sound(ready); if (ready && G.state === 'gate') G.set('title'); });
    Input.on('blur', () => G.pause('blur'));
    Input.on('pad', (ev) => { if (ev === 'disconnect') G.pause('pad'); MW.UI.pad(ev); });
    G.fullscreen = async () => { const r = await Fullscreen.toggle(); MW.UI.fullscreen(r); };
    Fullscreen.onrefuse = () => MW.UI.fullscreen('refused');
    document.addEventListener('fullscreenchange', () => MW.UI.fullscreen(Fullscreen.active ? 'on' : 'off'));
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && !Fullscreen.armed) G.fullscreen(); if (e.code === 'KeyM' && !e.repeat) { G.muted = !G.muted; G.applySettings(); MW.UI.toast(G.muted ? 'Sound muted (M)' : 'Sound on'); } });
    Loop.start({ dt: DT, update, render });
    if (Q.has('garden')) { G.loop = +(Q.get('loop') ?? 0); G.newRun(Math.max(0, +Q.get('garden') - 1), G.loop); }
    else if (Q.has('screen')) MW.UI.debug(Q.get('screen'));
    else if (Q.has('skipgate') || Sound.ready) G.set('title');
    else G.set('gate');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
