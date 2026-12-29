/* Touch controls for both games. Source of truth: shared/touch.js; each game carries a copy (see platform.js). Loaded right after platform.js.

   What it does with a finger while playing depends on how the steering side works at that moment, cfg.move():
     'swipe'   anywhere: a direction counts as soon as the finger has moved a few millimetres, so a turn is asked for early and the finger never has to come up;
               each new direction is a short press (Input.poke). A quick tap without moving is the main button.
     'arrows'  left / right. Touching left or right of the middle walks that way at once. After that only movement counts: a small slide back turns round, and the
               arrows follow the thumb, so it cannot drift off a button it cannot feel. A quick pull down = down (up likewise).
     'stick'   any direction, for swimming; the ring follows the thumb.
     'dpad'    four directions, for the maze, as an alternative to swiping.
   The other half of the screen is the main button as a whole ('a'); only a circle around the second button is that button. A thumb that rolls from the main button onto
   the second presses it too without letting go of the first, so one thumb can jump and swing.
   In menus a tap takes the nearest button. Taps are handled here (not by the browser's click), which also keeps phones from zooming in on a double tap.

   P.Touch.init({
     state()   'play' (fingers steer) | 'tap' (any tap = main button) | 'menu' | 'gate'
     move()    see above            tap: true = a quick tap while swiping is the main button
     buttons   [{ id: 'a', r, x, y, svg }, ...]  r, x, y in button sizes, measured from the lower corner; the first is the main button.
               With on() and press() a button is only there while on() is true, and a tap on it calls press(); thumbs do not roll onto it
     size()    1 = normal           lefty() true = mirrored
     pause()   the pause button     pull(dir) a pull 'up' | 'down' while walking; returns true if the game did something with it: then the walking stops
     P.Touch.behind([[x, y], ...])  every frame: figures a control must not hide        P.Touch.covered()  height of the stage behind the controls
     layout(info)  after every change of size: { u, scale, pause: { x, y, r }, L }
   }); css variables --t-bg --t-line --t-ink --t-lit colour the buttons. ?touch=1 shows them on a computer, a mouse then works as a finger. */
(function (root) {
  'use strict';
  const P = root.Platform, doc = root.document; if (!P || !doc) return;
  const { Input, Menu, View, Fullscreen } = P, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot, NAMES = ['right', 'down', 'left', 'up'];
  const ios = /iP(ad|hone|od)/.test(root.navigator.userAgent) || (/Mac/.test(root.navigator.platform ?? '') && root.navigator.maxTouchPoints > 1);
  const fingers = new Map(); let cfg = null, el = null, pad = null, knob = null, mark = null, btn = {}, u = 90, spot = {}, home = { x: 0, y: 0 }, vis = { x: 0, y: 0, idle: 9 }, mode = '', heldDirs = '', auto = true;
  const T = (P.Touch = { ios, fresh: false, u: 90, poll, release, layout, fingers });

  const CSS = `
  html{touch-action:none;overscroll-behavior:none;-webkit-text-size-adjust:100%;text-size-adjust:100%}body{touch-action:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
  .gl .tc,.if-touch{display:none}body[data-device=touch] .gl .kb,body[data-device=touch] .gl .pd,body[data-device=touch] .kbonly,body[data-device=touch] .if-key,body[data-device=touch] .foot{display:none}
  body[data-device=touch] .gl .tc{display:inline-flex}body[data-device=touch] .if-touch{display:inline}body[data-device=touch] p.if-touch{display:block}.item.if-touch{display:none}body[data-device=touch] .item.if-touch{display:flex}
  .tc svg{width:1.95em;height:1.95em;display:block}
  #touch{position:absolute;inset:0;display:none;pointer-events:none;z-index:5;user-select:none;-webkit-user-select:none}body[data-device=touch] #touch{display:block}
  #touch>*{position:absolute;left:0;top:0;opacity:0;visibility:hidden;transition:opacity .18s,visibility 0s .18s;will-change:transform}
  #touch.play .t-play,#touch.menu .t-back.has{opacity:var(--t-op,.62);visibility:visible;transition:opacity .18s}
  #touch.play .t-play.thin{opacity:.34!important}
  #touch svg{display:block;width:100%;height:100%;overflow:visible}
  .t-b{border-radius:50%;background:var(--t-bg);box-shadow:inset 0 0 0 2.5px var(--t-line);color:var(--t-ink)}.t-b>span{position:absolute;inset:16%;transition:transform .08s}
  #touch.play .t-b.dn{opacity:1;background:var(--t-lit)}.t-b.dn>span{transform:scale(1.12)}
  #touch .t-b.off{opacity:0!important;visibility:hidden!important}#touch.play .t-b.now{background:var(--t-lit);opacity:.96}.t-b.now::after{content:'';position:absolute;inset:0;border-radius:50%;border:3px solid var(--t-lit);animation:t-ring 1.2s ease-out infinite}.t-b.now>span{animation:t-bob 1.2s ease-in-out infinite}@keyframes t-ring{from{transform:none;opacity:.9}to{transform:scale(1.34);opacity:0}}@keyframes t-bob{0%,100%{transform:translateY(-4%)}50%{transform:translateY(7%)}}
  .t-pad>div{position:absolute;inset:0;display:none}.t-pad[data-m=arrows] .m-arrows,.t-pad[data-m=stick] .m-stick,.t-pad[data-m=dpad] .m-dpad{display:block}#touch.play .t-pad.dn{opacity:.9}
  .t-pad .f{fill:var(--t-bg);stroke:var(--t-line);stroke-width:2.5;stroke-linejoin:round}.t-pad .g{fill:var(--t-ink);transition:fill .06s}.t-pad .hl{fill:transparent;transition:fill .06s}
  .t-pad[data-d~=left] .hl.left,.t-pad[data-d~=right] .hl.right,.t-pad[data-d~=up] .hl.up,.t-pad[data-d~=down] .hl.down{fill:var(--t-lit)}
  .t-knob{position:absolute!important;border-radius:50%;background:var(--t-lit);box-shadow:inset 0 0 0 2.5px var(--t-line)}
  .t-mark{pointer-events:none}`;
  const tri = (c, x, y, a, s = 1) => `<path class="g" d="M-9-15Q-11-18-7-17L16-3Q20 0 16 3L-7 17Q-11 18-9 15Q-4 0-9-15z" transform="translate(${x} ${y}) rotate(${a}) scale(${s})"/>`;
  const PAD = { // drawn in a box of 2.1 x 2.1 button sizes = 210 units, centre at 105
    arrows: `<svg viewBox="0 0 210 210"><rect class="f" x="4" y="57" width="202" height="96" rx="48"/><path class="hl left" d="M52 61h50v88H52a44 44 0 0 1 0-88z"/><path class="hl right" d="M158 61h-50v88h50a44 44 0 0 0 0-88z"/><path class="f" d="M105 72v66" style="opacity:.6"/>${tri('', 54, 105, 180)}${tri('', 156, 105, 0)}</svg>`,
    stick: `<svg viewBox="0 0 210 210"><circle class="f" cx="105" cy="105" r="74"/>${[0, 90, 180, 270].map((a) => `<g transform="rotate(${a} 105 105)">${tri('', 164, 105, 0, 0.5)}</g>`).join('')}</svg>`,
    dpad: `<svg viewBox="0 0 210 210"><path class="f" d="M75 22q0-14 14-14h32q14 0 14 14v53h53q14 0 14 14v32q0 14-14 14h-53v53q0 14-14 14H89q-14 0-14-14v-53H22q-14 0-14-14V89q0-14 14-14h53z"/><path class="hl left" d="M12 79h63v52H12z"/><path class="hl right" d="M198 79h-63v52h63z"/><path class="hl up" d="M79 12v63h52V12z"/><path class="hl down" d="M79 198v-63h52v63z"/>${tri('', 40, 105, 180, 0.85)}${tri('', 170, 105, 0, 0.85)}${tri('', 105, 40, 270, 0.85)}${tri('', 105, 170, 90, 0.85)}</svg>`,
  };
  const PAUSE = '<svg viewBox="0 0 40 40"><path d="M13 9v22M27 9v22" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>', BACK = '<svg viewBox="0 0 40 40"><path d="M24 8L12 20l12 12" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------------------------------------------------------------- set-up and sizes */
  T.init = function (c) {
    cfg = c; const st = doc.createElement('style'); st.textContent = CSS; doc.head.prepend(st); el = doc.createElement('div'); el.id = 'touch';
    el.innerHTML = `<div class="t-pad t-play"><div class="m-arrows">${PAD.arrows}</div><div class="m-stick">${PAD.stick}<i class="t-knob"></i></div><div class="m-dpad">${PAD.dpad}</div></div>${cfg.buttons.map((b) => `<div class="t-b t-play t-${b.id}${b.on ? ' now off' : ''}"><span>${b.svg}</span></div>`).join('')}<div class="t-b t-play t-pause"><span>${PAUSE}</span></div><div class="t-b t-back"><span>${BACK}</span></div><div class="t-mark"><svg viewBox="0 0 40 40"><path d="M12 8l14 12-14 12" fill="none" stroke="var(--t-mark,#fff)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
    doc.body.appendChild(el); const q = (s) => el.querySelector(s); pad = q('.t-pad'); knob = q('.t-knob'); mark = q('.t-mark'); btn = { pause: q('.t-pause'), back: q('.t-back') }; for (const b of cfg.buttons) btn[b.id] = q('.t-' + b.id);
    const o = { capture: true }; root.addEventListener('pointerdown', down, o); root.addEventListener('pointermove', move, o); root.addEventListener('pointerup', up, o); root.addEventListener('pointercancel', up, o);
    // the browser must do nothing of its own with a finger: no scrolling, zooming, text loupe, going back from the edge, late clicks
    const stop = (e) => { if (e.cancelable) e.preventDefault(); }; doc.addEventListener('touchstart', (e) => { if (cfg.state() === 'play') stop(e); }, { passive: false }); for (const ev of ['touchmove', 'touchend', 'gesturestart', 'dblclick', 'contextmenu']) doc.addEventListener(ev, (e) => { if (ev !== 'contextmenu' || Input.device === 'touch') stop(e); }, { passive: false });
    doc.addEventListener('touchend', (e) => { if (!e.touches.length) setTimeout(() => { for (const f of [...fingers.values()]) if (f.touch && performance.now() - f.seen > 60) up({ type: 'pointercancel', pointerId: f.id }); }, 80); }); // no finger left on the glass: whatever still seems held got lost
    Input.on('blur', () => { release(); fingers.clear(); }); Input.on('device', layout); Menu.onshow = () => { const has = (a) => Menu.items().some((e) => a.includes(e.dataset.act)); btn.back.classList.toggle('has', !!Menu.back && !has(['back', 'resume', 'no'])); };
    View.onresize(layout); for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(ev, () => { if (!Fullscreen.active) { if (Input.device === 'touch' && cfg.state() !== 'menu') cfg.pause(); } }); layout();
  };
  function layout() {
    const L = View.L; if (!el || !L) return; const S = L.safe, k = cfg.size?.() ?? 1, lefty = !!cfg.lefty?.(), tall = clamp((L.H - 480) * 0.06, 0, 26), m = 12 + tall; u = T.u = clamp(Math.min(L.W, L.H) * 0.24, 74, 126) * k;
    const mir = (x) => (lefty ? L.W - x : x), put = (e, x, y, w, h = w) => Object.assign(e.style, { width: w + 'px', height: h + 'px', transform: `translate(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px)` }), sr = lefty ? S.l : S.r, sl = lefty ? S.r : S.l, base = L.H - Math.max(S.b * 0.6, 0) - m;
    spot = {}; for (const b of cfg.buttons) { const r = b.r * u, x = mir(L.W - sr - m - b.x * u), y = base - b.y * u; spot[b.id] = { x, y, r }; put(btn[b.id], x, y, r * 2); }
    const pr = clamp(u * 0.27, 22, 32); spot.pause = { x: L.W - S.r - 10 - pr, y: S.t + 10 + pr, r: pr }; put(btn.pause, spot.pause.x, spot.pause.y, pr * 2); spot.back = { x: S.l + 14 + pr * 1.15, y: S.t + 14 + pr * 1.15, r: pr * 1.15 }; put(btn.back, spot.back.x, spot.back.y, pr * 2.3);
    home = { x: mir(sl + m + 1.05 * u), y: base - (cfg.padY ?? 0.62) * u }; Object.assign(vis, home); put(mark, 0, 0, u * 0.5); Object.assign(knob.style, { width: u * 0.62 + 'px', height: u * 0.62 + 'px', left: u * 0.74 + 'px', top: u * 0.74 + 'px' }); pad.style.width = pad.style.height = 2.1 * u + 'px'; drawPad();
    cfg.layout?.({ u, scale: View.scale, pause: spot.pause, L });
  }
  /* the game tells where its important figures are, in stage pixels (1920 x 1080): a control in front of one of them goes see-through */
  T.behind = function (pts) {
    if (!el || Input.device !== 'touch') return; const L = View.L, k = L.w / 1920, at = pts.map(([x, y]) => [L.x + x * k, L.y + y * k]), hit = (x, y, w, h) => at.some(([X, Y]) => Math.abs(X - x) < w && Math.abs(Y - y) < h);
    const set = (e, on) => { if (e.thin !== on) { e.thin = on; e.classList.toggle('thin', on); } }; for (const b of cfg.buttons) if (!b.on) { const s = spot[b.id]; set(btn[b.id], hit(s.x, s.y, s.r + 14, s.r + 14)); }
    const flat = mode === 'arrows'; set(pad, mode !== 'swipe' && hit(vis.x, vis.y, 1.05 * u + 14, (flat ? 0.55 : 1) * u + 14));
  };
  T.covered = () => { const L = View.L; return el && L && Input.device === 'touch' ? clamp(((L.y + L.h - (home.y - 0.5 * u)) / L.w) * 1920, 0, 540) : 0; }; // how much of the lower edge of the stage lies behind the controls, in stage pixels
  const drawPad = () => { pad.style.transform = `translate(${(vis.x - 1.05 * u).toFixed(1)}px,${(vis.y - 1.05 * u).toFixed(1)}px)`; };
  const near = (p, s, k = 1) => hyp(p.x - s.x, p.y - s.y) <= s.r * k;

  /* ---------------------------------------------------------------- fingers */
  function finger(e) { const [x, y] = View.at(e.clientX, e.clientY); const t = performance.now(); return { id: e.pointerId, touch: e.pointerType === 'touch', x, y, sx: x, sy: y, t0: t, seen: t, far: 0 }; }
  function down(e) {
    if (e.pointerType === 'mouse' ? Input.device !== 'touch' || e.button : false) return; if (e.pointerType !== 'mouse') Input.setDevice('touch');
    const f = finger(e), st = cfg.state(); fingers.set(f.id, f); if (st === 'play') return grab(f); if (st === 'tap') { f.role = 'none'; Input.poke('a'); return; }
    f.role = 'menu'; if (near(f, spot.back, 1.25) && btn.back.classList.contains('has')) { f.role = 'back'; btn.back.classList.add('dn'); return; }
    f.item = item(e, 30); T.fresh = f.item !== Menu.cur; if (f.item && !Menu.locked) Menu.focus(f.item);
  }
  function grab(f) { // what this finger is going to do
    const m = cfg.move(), left = cfg.lefty?.() ? f.x > View.L.W * 0.55 : f.x < View.L.W * 0.45; f.keys = new Set();
    if (near(f, spot.pause, 1.45)) { f.role = 'pause'; btn.pause.classList.add('dn'); return; }
    const now = cfg.buttons.find((b) => b.shown && near(f, spot[b.id], 1.2)); if (now) { f.role = 'now'; f.b = btn[now.id]; f.b.classList.add('dn'); buzz(); now.press(); return; }
    const hit = cfg.buttons.find((b, i) => i && !b.on && near(f, spot[b.id], 1.35)) ?? cfg.buttons.find((b) => !b.on && near(f, spot[b.id], 1.25)); if (hit) { f.role = 'btn'; return press(f, hit.id); }
    if (m === 'swipe') { f.role = 'swipe'; f.pts = [[f.x, f.y, f.t0]]; f.last = -1; f.swiped = false; return; }
    if (!left) { f.role = 'btn'; return press(f, cfg.buttons[0].id); }
    for (const o of fingers.values()) if (o.role === 'move') o.role = 'none'; f.role = 'move'; pad.classList.add('dn'); vis.idle = 0; start(f, m);
  }
  function move(e) {
    const f = fingers.get(e.pointerId); if (!f) return; f.seen = performance.now(); f.t = e.timeStamp || f.seen; [f.x, f.y] = View.at(e.clientX, e.clientY); f.far = Math.max(f.far, hyp(f.x - f.sx, f.y - f.sy)); if (cfg.state() !== 'play') return;
    if (f.role === 'swipe') swipe(f); else if (f.role === 'move') steer(f); else if (f.role === 'btn') for (const b of cfg.buttons) if (!b.on) { const on = near(f, spot[b.id], 1.12); if (on && !f.keys.has(b.id)) press(f, b.id); else if (!on && b.id !== cfg.buttons[0].id && f.keys.has(b.id) && f.keys.size > 1) let_(f, b.id); }
  }
  function up(e) {
    const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(f.id); const off = e.type === 'pointercancel', st = cfg.state(); if (!off) [f.x, f.y] = View.at(e.clientX, e.clientY);
    if (f.role === 'pause') { btn.pause.classList.remove('dn'); if (!off && st === 'play' && near(f, spot.pause, 2)) cfg.pause(); return; }
    if (f.role === 'back') { btn.back.classList.remove('dn'); if (!off && near(f, spot.back, 1.8)) Menu.input(['back']); return; }
    if (f.role === 'now') { f.b.classList.remove('dn'); return; }
    if (f.role === 'btn') { for (const k of [...f.keys]) let_(f, k); return; } if (f.role === 'move') return drop();
    if (f.role === 'swipe') { if (!off && cfg.tap && !f.swiped && f.far < 14 && performance.now() - f.t0 < 280 && st === 'play') { Input.poke('a'); show(f.x, f.y, -1); buzz(); } return; }
    if (f.role !== 'menu' || off || f.far > 26 || e.pointerType === 'mouse') return; if (f.item?.dataset.act === 'full') auto = !Fullscreen.active; else full();
    const t = f.item ?? doc.elementFromPoint(e.clientX, e.clientY); if (f.item?.dataset.kind === 'slider') return; t?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
  }
  function item(e, reach) { // the button under the finger, or the nearest one within reach
    if (!Menu.el) return null; const t = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-act]'); if (t && Menu.el.contains(t)) return t; let best = null, bd = reach;
    for (const i of Menu.items()) { const r = i.getBoundingClientRect(), d = hyp(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (d < bd) { bd = d; best = i; } } return best;
  }
  const users = (id) => [...fingers.values()].some((f) => f.keys?.has(id));
  function press(f, id) { f.keys.add(id); Input.hold(id, false); Input.hold(id, true); btn[id].classList.add('dn'); buzz(); }
  function let_(f, id) { f.keys.delete(id); if (users(id)) return; Input.hold(id, false); btn[id].classList.remove('dn'); }
  function dirs(list) { const s = list.join(' '); if (s === heldDirs) return; heldDirs = s; for (const d of NAMES) Input.hold(d, list.includes(d)); pad.dataset.d = s; }
  function drop() { Input.thumb = { x: 0, y: 0 }; dirs([]); pad.classList.remove('dn'); knob.style.transform = ''; vis.idle = 0; }
  function release() { for (const f of fingers.values()) if (f.role !== 'menu') f.role = 'none'; if (!el) return; for (const b of cfg.buttons) { Input.hold(b.id, false); btn[b.id].classList.remove('dn'); } for (const f of fingers.values()) f.keys?.clear(); btn.pause.classList.remove('dn'); drop(); }
  const buzz = () => { if (Input.rumbleOn && root.navigator.userActivation?.hasBeenActive !== false) try { root.navigator.vibrate?.(8); } catch {} };
  /* On Android the first tap also asks for fullscreen (the bars of the browser take a quarter of a phone held sideways), and again after the back gesture ended it. Turning it
     off in the settings is respected. Not on an iPad: there a swipe down may end fullscreen. An iPhone has none; there "Add to Home Screen" does it. */
  function full() { if (ios || !auto || !Fullscreen.able || Fullscreen.active || Input.device !== 'touch' || !root.matchMedia?.('(pointer: coarse)').matches) return; Fullscreen.toggle().then((r) => { if (r !== 'on') { auto = false; Fullscreen.disarm(); } }); }

  /* ---------------------------------------------------------------- swiping */
  function swipe(f) {
    const t = f.t, len = clamp(u * 0.17, 15, 18), q = f.pts; // t: when the finger moved, not when a busy page got to hear of it
    if (hyp(f.x - q[q.length - 1][0], f.y - q[q.length - 1][1]) < 1) return; q.push([f.x, f.y, t]);
    while (q.length > 2 && (hyp(f.x - q[1][0], f.y - q[1][1]) >= len || t - q[0][2] > 450)) q.shift(); // the last few millimetres of the path decide, not where it began
    const dx = f.x - q[0][0], dy = f.y - q[0][1], ax = Math.abs(dx), ay = Math.abs(dy); if (hyp(dx, dy) < len) return; if (t - (f.moveT ?? 0) > 200) f.last = -1; f.moveT = t; // after a rest the same direction counts again
    const cur = f.last, flat = cur < 0 ? ax >= ay : cur & 1 ? ax > ay * 1.35 : ay <= ax * 1.35, d = flat ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3; if (d === cur) return;
    f.last = d; f.swiped = true; Input.poke(NAMES[d]); show(f.x, f.y, d); T.onswipe?.(d);
  }
  function show(x, y, d) { const s = u * 0.5, dx = [1, 0, -1, 0][d] ?? 0, dy = [0, 1, 0, -1][d] ?? 0, at = (k) => `translate(${x + dx * u * k - s / 2}px,${y + dy * u * k - s / 2}px) rotate(${d < 0 ? -90 : d * 90}deg)`; mark.animate?.([{ opacity: 0.85, visibility: 'visible', transform: at(0.45) }, { opacity: 0, visibility: 'visible', transform: at(1.15) }], { duration: 380, easing: 'ease-out' }); }

  /* ---------------------------------------------------------------- steering side */
  function start(f, m) { // the pad is drawn at vis; a touch on or near it means what is drawn there, further away the pad comes to the thumb
    const dx = f.x - vis.x, dy = f.y - vis.y, on = Math.abs(dx) < 1.45 * u && Math.abs(dy) < (m === 'arrows' ? 1 : 1.35) * u; f.m = m; f.ay = f.y; f.pull = 0;
    if (m === 'arrows') { f.dir = dx < 0 ? -1 : 1; f.ax = f.x - f.dir * 0.2 * u; } else { f.ax = on ? vis.x : f.x; f.ay = on ? vis.y : f.y; f.d4 = -1; } steer(f);
  }
  function change(f, m) { // from land into water with the thumb down, or back: keep going the same way. At the surface this can happen several times a second: then the stick keeps its old middle
    const now = performance.now(), dir = f.m === 'arrows' ? f.dir : Math.abs(Input.thumb.x) > 0.25 ? Math.sign(Input.thumb.x) : 0; if (f.m === 'stick') f.old = [f.ax, f.ay, now]; f.m = m; f.ay = f.y; f.pull = 0; f.d4 = -1;
    if (m === 'arrows') { f.dir = dir; f.ax = f.x - dir * 0.2 * u; Input.thumb = { x: 0, y: 0 }; knob.style.transform = ''; } else { f.ax = f.x - dir * 0.36 * u; if (f.old && now - f.old[2] < 1500) { f.ay = f.old[1]; if (dir * (f.x - f.old[0]) >= 0) f.ax = f.old[0]; } } steer(f);
  }
  function steer(f) {
    if (f.m === 'arrows') {
      const r = 0.2 * u, h = 0.07 * u; if (!f.dir) { if (Math.abs(f.x - f.ax) > r) f.dir = Math.sign(f.x - f.ax); } if (f.dir) { if ((f.x - f.ax) * f.dir > r) f.ax = f.x - f.dir * r; else if ((f.x - f.ax) * f.dir < -h) { f.dir = -f.dir; f.ax = f.x - f.dir * r; } }
      const dy = f.y - f.ay; if (!f.pull && Math.abs(dy) > 0.36 * u) { f.pull = Math.sign(dy); f.top = f.y; const took = cfg.pull?.(f.pull > 0 ? 'down' : 'up'); if (took || (performance.now() - f.t0 < 260 && Math.abs(f.x - f.sx) < Math.abs(dy) * 0.7)) { f.dir = 0; f.ax = f.x; } /* a quick flick straight down: no walking */ } else if (f.pull) { f.top = f.pull > 0 ? Math.max(f.top, f.y) : Math.min(f.top, f.y); if ((f.top - f.y) * f.pull > 0.22 * u) { f.pull = 0; f.ay = f.y; } }
      dirs([...(f.dir < 0 ? ['left'] : f.dir > 0 ? ['right'] : []), ...(f.pull ? [f.pull > 0 ? 'down' : 'up'] : [])]); f.vx = f.x - f.dir * 0.5 * u; f.vy = clamp(f.y, home.y - 3 * u, home.y + 0.2 * u); return;
    }
    let dx = f.x - f.ax, dy = f.y - f.ay, l = hyp(dx, dy); const R = (f.m === 'stick' ? 0.46 : 0.62) * u; if (l > R) { const k = (l - R) / l; f.ax += dx * k; f.ay += dy * k; dx = f.x - f.ax; dy = f.y - f.ay; l = R; } f.vx = f.ax; f.vy = f.ay;
    if (f.m === 'stick') { const v = clamp((l - 0.1 * u) / (0.24 * u), 0, 1); Input.thumb = v ? { x: (dx / l) * v, y: (dy / l) * v } : { x: 0, y: 0 }; const t = Input.thumb; dirs([...(t.x < -0.5 ? ['left'] : t.x > 0.5 ? ['right'] : []), ...(t.y < -0.5 ? ['up'] : t.y > 0.5 ? ['down'] : [])]); knob.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`; return; }
    if (l < 0.16 * u) return; const ax = Math.abs(dx), ay = Math.abs(dy), flat = f.d4 < 0 ? ax >= ay : f.d4 & 1 ? ax > ay * 1.3 : ay <= ax * 1.3; f.d4 = flat ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3; dirs([NAMES[f.d4]]);
  }

  /* ---------------------------------------------------------------- every frame: the state of the game may have changed under a resting finger */
  let was = ''; const slowT = { n: 0, t: 0, bad: 0, skip: 0 };
  function poll(now, dt) {
    if (!cfg || Input.device !== 'touch') { if (was) { was = ''; release(); } return; } const st = cfg.state(); if (st !== was) { if (was === 'play') release(); was = st; el.classList.toggle('play', st === 'play'); el.classList.toggle('menu', st === 'menu'); slowT.skip = 1; }
    if (st !== 'play') return; pace(dt);
    for (const b of cfg.buttons) if (b.on) { const on = b.on(); b.t = on ? Math.max(0, b.t ?? 0) + dt : Math.min(0, b.t ?? 0) - dt; const show = b.shown ? b.t > -0.2 : b.t > 0.08; if (show !== !!b.shown) { b.shown = show; btn[b.id].classList.toggle('off', !show); } } // no flicker at the edge of a plank
    const m = cfg.move(); if (m !== mode) { mode = m; pad.dataset.m = m; pad.style.display = m === 'swipe' ? 'none' : ''; for (const f of fingers.values()) if (f.role === 'move') change(f, m); }
    for (const f of fingers.values()) { // a thumb that was already down when the level began joins in
      if (f.role === 'menu' || !f.role) { f.t0 = performance.now(); f.sx = f.x; f.sy = f.y; f.far = 99; grab(f); }
      if (f.role === 'move') { if (f.m === 'arrows' && !f.pull) f.ay += (f.y - f.ay) * (1 - Math.exp(-dt / 0.3)); const k = 1 - Math.exp(-dt / 0.045), L = View.L; vis.x += (clamp(f.vx, 1.0 * u, L.W - 1.0 * u) - vis.x) * k; vis.y += (clamp(f.vy, 0.6 * u, L.H - 0.5 * u) - vis.y) * k; vis.idle = 0; drawPad(); } }
    if (vis.idle < 9 && !pad.classList.contains('dn')) { vis.idle += dt; if (vis.idle > 0.9) { const k = 1 - Math.exp(-dt / 0.12); vis.x += (home.x - vis.x) * k; vis.y += (home.y - vis.y) * k; if (hyp(home.x - vis.x, home.y - vis.y) < 0.5) { Object.assign(vis, home); vis.idle = 9; } drawPad(); } }
  }

  /* ---------------------------------------------------------------- sharpness that a slow tablet can keep up with
     Phones and tablets differ ten times in speed. Below about 50 frames a second for four seconds of play the picture gets one step less sharp (menus and texts stay
     sharp). Where that does not help (a phone in low power mode shows 30 whatever happens) it goes back. The step is remembered for three days. */
  const STEPS = [1600 * 900, 1280 * 720, 1024 * 576, 800 * 450], KEY = 'touch-sharpness', phone = Math.min(root.screen?.width ?? 999, root.screen?.height ?? 999) < 500; let step = phone ? 1 : 0, before = 0;
  try { const s = JSON.parse(root.localStorage.getItem(KEY)); if (s && Date.now() - s.at < 2592e5) step = clamp(s.step | 0, step, STEPS.length - 1); } catch {} View.touchPixels = STEPS[step]; T.sharpness = () => step;
  function setStep(n) { step = n; slowT.bad = 0; slowT.skip = 1.5; View.touchPixels = STEPS[n]; try { root.localStorage.setItem(KEY, JSON.stringify({ step, at: Date.now() })); } catch {} View.fit?.(); }
  function pace(dt) {
    if (slowT.skip > 0) { slowT.skip -= dt; slowT.n = slowT.t = 0; return; } if (dt <= 0 || dt >= 0.1 || before < 0) return; slowT.n++; slowT.t += dt; if (slowT.t < 2) return; const fps = slowT.n / slowT.t; slowT.n = slowT.t = 0;
    if (before) { const b = before; before = 0; if (fps < b * 1.08) { setStep(step - 1); before = -1; return; } }
    slowT.bad = fps < 50 ? slowT.bad + 1 : 0; if (slowT.bad >= 2 && step < STEPS.length - 1) { before = fps; setStep(step + 1); }
  }
})(typeof window !== 'undefined' ? window : globalThis);
