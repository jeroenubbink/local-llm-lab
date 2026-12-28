/* Mothwane: HUD, menus and texts. DOM/CSS in a 1920x1080 layer; main.js owns the state machine. */
(function () {
  'use strict';
  const MW = (window.MW = window.MW || {}), P = window.Platform, { Menu, glyph } = P;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = (n) => Math.round(n || 0).toLocaleString('en-US'), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
  const WORDS = {
    hedge: 'Somebody still clips the yew by moonlight.', glass: 'Nobody has opened a window since summer.', koi: 'Mind the carp. They are dreaming.',
    root: 'Someone left the mushrooms on.', orrery: 'It still keeps time. Just not ours.', moonwell: 'The deepest drop is always the last one home.',
  };
  const GLOAMS = {
    bramble: { name: 'Bramble', color: '#ff5d7a', how: 'Follows the dust you leave behind. Do not circle back over your own trail.' },
    hush: { name: 'Hush', color: '#ffb347', how: 'Glides to the crossing you are heading for. Change your mind late.' },
    loom: { name: 'Loom', color: '#3fe0c5', how: 'Guards the thickest dew. Lure her away before you feast.' },
    fidget: { name: 'Fidget', color: '#a98bff', how: 'Brave for five seconds, then a nervous wreck. Wait it out.' },
  };
  const GIFTS = { honeybell: ['Honeybell', 'Sweet, and worth a lot'], veil: ['Silk Veil', 'Unseen for a while'], frost: ['Hoarfrost', 'The Gloams go stiff with cold'], honey: ['Wild Honey', 'One more moth'] };

  /* ---------- touch: what the prompts show, and the Flit button with its own charge */
  const hand = (inner) => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  P.touchGlyphs = {
    move: hand('<path d="M16 31l-5-6q-2-3 1-4 2 0 4 2V11q0-3 2.500-3t2.500 3v8l7 1.500q4 1 3.500 5L30 32z" fill="rgba(200,218,255,.25)"/><path d="M8 13H2m0 0l3-3M2 13l3 3M29 13h7m0 0l-3-3m3 3l-3 3"/>'),
    a: hand('<circle cx="20" cy="20" r="17" fill="rgba(110,150,235,.45)"/><path d="M12 25c2-9 9-13 17-13-2 8-8 14-17 13zm-1 4c4-6 8-9 13-13" fill="rgba(200,222,255,.35)"/>'),
    start: hand('<circle cx="20" cy="20" r="17"/><path d="M15.500 13v14M24.500 13v14" stroke-width="4"/>'),
  };

  /* ---------- drawings */
  const mothSVG = (cls = '') => `<svg class="moth ${cls}" viewBox="0 0 64 48"><g id="w"><path class="wing" d="M31 21C27 7 12 1 3 6c-1 11 9 21 27 20z"/><path class="wing low" d="M30 26c-11-1-18 6-15 16 8 2 15-4 16-13z"/><circle class="spot" cx="14" cy="13" r="3.4"/></g><g transform="matrix(-1 0 0 1 64 0)"><path class="wing" d="M31 21C27 7 12 1 3 6c-1 11 9 21 27 20z"/><path class="wing low" d="M30 26c-11-1-18 6-15 16 8 2 15-4 16-13z"/><circle class="spot" cx="14" cy="13" r="3.4"/></g><path class="feel" d="M31 16C29 9 25 6 21 5M33 16c2-7 6-10 10-11"/><ellipse class="body" cx="32" cy="24" rx="4.2" ry="9"/></svg>`;
  const flowerSVG = (cls = '') => `<svg class="flower ${cls}" viewBox="-32 -32 64 64">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M0-5C-9-13-8-25 0-30 8-25 9-13 0-5z" transform="rotate(${i * 45})"/>`).join('')}<circle r="5.5"/></svg>`;
  const giftSVG = {
    honeybell: '<path d="M32 8c13 0 17 12 18 24l5 9H9l5-9C15 20 19 8 32 8zM25 45a7 7 0 0 0 14 0M32 3v5"/>',
    veil: '<path d="M10 14c14-9 30 9 44 0v34c-14 9-30-9-44 0zM20 13v32M32 16v32M44 17v32"/>',
    frost: '<path d="M32 5v54M9 18l46 28M55 18 9 46M24 9l8 8 8-8M24 55l8-8 8 8M10 28l10-4-2-11M54 36l-10 4 2 11M54 28l-10-4 2-11M10 36l10 4-2 11"/>',
    honey: '<path d="M14 24h36l-3 30H17zM12 16h40v8H12zM22 34c4 6 8-4 12 2s6 0 9-1"/>',
  };
  /* a silver sprig: stem with leaves and one moonflower; used as ornament */
  function sprig(w = 420, h = 120, flip = false, seed = 1) {
    let r = seed * 9301; const rnd = () => (r = (r * 16807 + 11) % 2147483647) / 2147483647; let out = '', x = 0;
    const y = (t) => h * 0.62 - Math.sin(t * Math.PI * 0.9) * h * 0.34 + Math.sin(t * 9) * 4; const pts = [];
    for (let i = 0; i <= 24; i++) pts.push([(i / 24) * w * 0.9, y(i / 24)]);
    out += `<path d="M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}"/>`;
    for (let i = 2; i < 24; i++) { const [px, py] = pts[i], up = i % 2 ? 1 : -1, L = (13 + rnd() * 9) * (1.25 - i / 30), a = -0.5 * up - 0.25 + rnd() * 0.3; x = px;
      out += `<path class="leaf" transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${((a * 180) / Math.PI * 1.6).toFixed(1)}) scale(1 ${up})" d="M0 0C${(L * 0.3).toFixed(1)} ${(-L * 0.55).toFixed(1)} ${(L * 0.9).toFixed(1)} ${(-L * 0.6).toFixed(1)} ${(L * 1.5).toFixed(1)} 0 ${(L * 0.9).toFixed(1)} ${(L * 0.25).toFixed(1)} ${(L * 0.4).toFixed(1)} ${(L * 0.2).toFixed(1)} 0 0M0 0L${(L * 1.2).toFixed(1)} ${(-L * 0.12).toFixed(1)}"/>`; }
    const [fx, fy] = pts[24]; void x;
    out += `<g transform="translate(${fx + 14} ${fy}) scale(.72)">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M0-3C-8-11-7-21 0-26 7-21 8-11 0-3z" transform="rotate(${i * 51.4 + 12})"/>`).join('')}<circle r="4"/></g>`;
    return `<svg class="sprig${flip ? ' flip' : ''}" viewBox="0 0 ${w + 20} ${h}" width="${w}" height="${(h * w) / (w + 20)}">${out}</svg>`;
  }
  const phaseSVG = (f) => { const k = 1 - 2 * f, rx = Math.abs(k) * 9; return `<svg class="phase" viewBox="-11 -11 22 22"><circle r="9" class="pd0"/><path class="pl" d="M0-9A9 9 0 0 1 0 9A${rx.toFixed(2)} 9 0 0 ${k > 0 ? 0 : 1} 0-9z"/><circle r="9" class="pr"/></svg>`; };
  const phases = (n = 9) => `<div class="phases">${Array.from({ length: n }, (_, i) => { const t = i / (n - 1), f = 1 - Math.abs(t * 2 - 1); return `<span${t > 0.5 ? ' class="wane"' : ''}>${phaseSVG(f)}</span>`; }).join('')}</div>`;

  /* the moon: craters painted once, then lit from the right up to fraction f */
  let moonTex = null;
  function moonTexture() {
    if (moonTex) return moonTex; const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); let r = 77; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    x.save(); x.beginPath(); x.arc(N / 2, N / 2, N / 2 - 2, 0, 7); x.clip();
    let g = x.createRadialGradient(N * 0.58, N * 0.42, 10, N / 2, N / 2, N / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e9eefc'); g.addColorStop(0.9, '#b6c3e6'); g.addColorStop(1, '#8b9cc9'); x.fillStyle = g; x.fillRect(0, 0, N, N);
    for (const [mx, my, mr, a] of [[0.36, 0.34, 0.17, 0.26], [0.5, 0.27, 0.11, 0.2], [0.62, 0.42, 0.1, 0.16], [0.3, 0.55, 0.14, 0.2], [0.42, 0.68, 0.12, 0.17], [0.68, 0.62, 0.07, 0.13], [0.22, 0.42, 0.09, 0.2]])
      for (let i = 0; i < 26; i++) { const px = (mx + (rnd() - 0.5) * mr * 1.1) * N, py = (my + (rnd() - 0.5) * mr * 1.1) * N, pr = mr * N * (0.25 + rnd() * 0.5); g = x.createRadialGradient(px, py, 0, px, py, pr); g.addColorStop(0, `rgba(104,122,172,${a * 0.3})`); g.addColorStop(0.7, `rgba(104,122,172,${a * 0.18})`); g.addColorStop(1, 'rgba(104,122,172,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, pr, 0, 7); x.fill(); }
    for (let i = 0; i < 190; i++) { const a = rnd() * 7, d = Math.sqrt(rnd()) * N * 0.48, px = N / 2 + Math.cos(a) * d, py = N / 2 + Math.sin(a) * d, pr = 2 + Math.pow(rnd(), 4) * 26, sq = Math.sqrt(1 - Math.pow(d / (N * 0.5), 2)) * 0.75 + 0.25;
      x.save(); x.translate(px, py); x.rotate(a); x.scale(sq, 1); x.fillStyle = `rgba(110,126,174,${0.12 + rnd() * 0.14})`; x.beginPath(); x.arc(0, 0, pr, 0, 7); x.fill(); x.rotate(-a); x.lineWidth = Math.max(0.8, pr * 0.13); x.strokeStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.arc(0, 0, pr, 0.6, 2.6); x.stroke(); x.strokeStyle = 'rgba(80,95,145,.35)'; x.beginPath(); x.arc(0, 0, pr, 3.7, 5.7); x.stroke(); x.restore(); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(70,85,135,.07)'; x.fillRect(rnd() * N, rnd() * N, 1.6, 1.6); }
    x.restore(); return (moonTex = c);
  }
  function drawMoon(cv, f, glow = 1, tint = null) {
    const x = cv.getContext('2d'), W = cv.width, R = W * 0.34, m = W / 2; x.clearRect(0, 0, W, W); f = clamp(f, 0, 1);
    let g = x.createRadialGradient(m, m, R * 0.8, m, m, W / 2); const a = (0.08 + 0.5 * f) * glow; g.addColorStop(0, `rgba(${tint ?? '176,205,255'},${a})`); g.addColorStop(0.35, `rgba(${tint ?? '176,205,255'},${a * 0.32})`); g.addColorStop(1, 'rgba(150,180,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, W);
    x.save(); x.translate(m, m); x.beginPath(); x.arc(0, 0, R, 0, 7); x.fillStyle = '#0c1330'; x.fill(); x.save(); x.clip(); x.globalAlpha = 0.13; x.drawImage(moonTexture(), -R, -R, R * 2, R * 2); x.restore();
    if (f > 0.002) { const k = 1 - 2 * f; x.save(); // soft terminator: a few nested slices
      for (let i = 0; i < 6; i++) { const kk = clamp(k + (5 - i) * -0.022 + 0.05, -1, 1); x.save(); x.beginPath(); x.arc(0, 0, R + 0.5, -Math.PI / 2, Math.PI / 2); x.ellipse(0, 0, Math.abs(kk) * R, R + 0.5, 0, Math.PI / 2, -Math.PI / 2, kk > 0); x.closePath(); x.clip(); x.globalAlpha = i === 5 ? 1 : 0.24; x.drawImage(moonTexture(), -R, -R, R * 2, R * 2); x.restore(); }
      x.restore(); }
    x.beginPath(); x.arc(0, 0, R, 0, 7); x.strokeStyle = 'rgba(200,216,255,.35)'; x.lineWidth = W / 260; x.stroke(); x.restore();
  }
  /* the plan of a garden as fine line art */
  function drawPlan(cv, maze, color = '#bfd0ff', dew = true) {
    const x = cv.getContext('2d'), W = cv.width, H = cv.height, rows = maze.rows, w = Math.max(...rows.map((r) => r.length)), h = rows.length, t = Math.min((W - 12) / w, (H - 12) / h); x.clearRect(0, 0, W, H);
    const ox = (W - w * t) / 2, oy = (H - h * t) / 2, F = (c, r) => { const ch = rows[r]?.[(c + w) % w] ?? '#'; return ch !== '#' && ch !== 'x' && ch !== 'H'; };
    x.lineCap = 'round'; x.strokeStyle = color; x.fillStyle = color; x.lineWidth = Math.max(1, t * 0.12); x.globalAlpha = 0.9; x.beginPath();
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { if (!F(c, r)) continue; const X = ox + c * t, Y = oy + r * t, i = t * 0.08; const u = F(c, r - 1), d = F(c, r + 1), l = c > 0 ? F(c - 1, r) : true, rr = c < w - 1 ? F(c + 1, r) : true;
      if (!u) { x.moveTo(X + (l ? 0 : i * 3), Y - i); x.lineTo(X + t - (rr ? 0 : i * 3), Y - i); } if (!d) { x.moveTo(X + (l ? 0 : i * 3), Y + t + i); x.lineTo(X + t - (rr ? 0 : i * 3), Y + t + i); }
      if (!l) { x.moveTo(X - i, Y + (u ? 0 : i * 3)); x.lineTo(X - i, Y + t - (d ? 0 : i * 3)); } if (!rr) { x.moveTo(X + t + i, Y + (u ? 0 : i * 3)); x.lineTo(X + t + i, Y + t - (d ? 0 : i * 3)); } }
    x.stroke(); if (dew) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const ch = rows[r][c]; if (ch !== '.' && ch !== 'o') continue; x.globalAlpha = ch === 'o' ? 1 : 0.35; x.beginPath(); x.arc(ox + (c + 0.5) * t, oy + (r + 0.5) * t, ch === 'o' ? t * 0.36 : t * 0.1, 0, 7); x.fill(); }
    x.globalAlpha = 1;
  }

  /* ---------- markup */
  const item = (act, label, extra = '') => `<button class="item" data-act="${act}" ${extra}><i class="mk"></i><span>${label}</span></button>`;
  const slider = (act, label, v) => `<div class="item row" data-act="${act}" data-kind="slider" data-min="0" data-max="10" data-step="1" data-value="${v}"><i class="mk"></i><span>${label}</span><div class="trk" data-track><i></i><b></b></div><em data-out>${v}</em></div>`;
  const toggle = (act, label, on, note = '') => `<div class="item row" data-act="${act}" data-kind="toggle" data-value="${on ? 1 : 0}"><i class="mk"></i><span>${label}${note ? `<small>${note}</small>` : ''}</span><div class="sw"></div><em data-out>${on ? 'On' : 'Off'}</em></div>`;
  const choice = (act, label, v, list) => `<div class="item row if-touch" data-act="${act}" data-kind="choice" data-options="${list.join('|')}" data-value="${v}"><i class="mk"></i><span>${label}</span><em data-out>${v}</em></div>`; // touch only
  const foot = (...p) => `<div class="foot">${p.map(([g, t]) => `<span>${g}${t}</span>`).join('')}</div>`;
  const head = (t, sub = '') => `<header><h2>${t}</h2>${sub ? `<p>${sub}</p>` : ''}</header>`;
  const FT = () => foot([glyph('move'), 'Choose'], [glyph('ok'), 'Confirm'], [glyph('b'), 'Back']);

  const UI = (MW.UI = { current: '', moonShown: 0 });
  UI.flitButton = `<svg class="tflit" viewBox="-50 -50 100 100"><circle class="fg" r="59" pathLength="100" transform="rotate(-90)"/><g transform="scale(2.100)"><path class="ic" d="M-14 8C-10-8 2-16 16-16 12-2 2 10-14 8zM-16 14C-8 4 0-2 8-8"/></g><circle class="ch" cx="-13" cy="42" r="6"/><circle class="ch" cx="13" cy="42" r="6"/></svg>`;
  UI.touchLayout = function ({ scale, pause, L }) { // the pause button may sit on the picture: the column below it moves down
    const over = pause.x - pause.r < L.x + L.w, y = (pause.y + pause.r + 8 - L.y) / scale; document.body.style.setProperty('--rtop', Math.max(40, over ? y : 0).toFixed(0) + 'px'); hud.last = {};
  };
  let G, ui, hud = {}, curtainBusy = false, hint = null, gateHits = 0, tally = null, toastT = 0, planCache = {};

  UI.init = function (game) {
    G = game; ui = $('#ui');
    ui.innerHTML = `
    <div id="hud" class="hud">
      <div class="side left">
        <div class="gname"><span class="num"></span><b class="nm"></b></div>
        <div class="moonbox"><canvas id="moon" width="520" height="520"></canvas><div class="pct"></div></div>
        <div class="stat score"><label>Score</label><b id="h-score">0</b></div>
        <div class="stat best"><label>Best</label><b id="h-best">0</b></div>
        <div class="orn">${sprig(196, 84, false, 3)}</div>
      </div>
      <div class="side right">
        <div class="block"><label>Moths</label><div id="h-lives" class="lives"></div></div>
        <div class="block kflit"><label>Flit ${glyph('a')}</label><div id="h-flit" class="flit">${[0, 1].map(() => `<svg viewBox="-32 -32 64 64"><circle class="bg" r="27"/><circle class="fg" r="27" pathLength="100" transform="rotate(-90)"/><path class="ic" d="M-14 8C-10-8 2-16 16-16 12-2 2 10-14 8zM-16 14C-8 4 0-2 8-8"/></svg>`).join('')}</div></div>
        <div class="block pow" id="h-bloom"><div class="ring"><svg viewBox="-50 -50 100 100"><circle class="bg" r="45"/><circle class="fg" r="45" pathLength="100" transform="rotate(-90)"/></svg>${flowerSVG()}</div><b>Full Bloom</b><small>Touch them</small></div>
        <div class="block pow" id="h-gift"><div class="ring"><svg viewBox="-50 -50 100 100"><circle class="bg" r="45"/><circle class="fg" r="45" pathLength="100" transform="rotate(-90)"/></svg><svg class="gi" viewBox="0 0 64 64"></svg></div><b></b><small></small></div>
        <div class="pausehint">${glyph('start')} Pause</div>
      </div>
      <div id="hint"></div>
    </div>
    <section class="scr veil" id="s-gate"><div class="gate">${sprig(420, 110, false, 7)}<h1><span class="if-key">Press any key, or click</span><span class="if-touch">Tap to begin</span></h1><p class="why"><span class="if-key">Browsers only switch sound on after a key press or a mouse click, and a controller button does not count as one. So we ask once. After that, play however you like.</span><span class="if-touch">Hold the screen sideways, and steer with a thumb.</span></p><p class="padnote"></p></div></section>
    <section class="scr" id="s-title"><div class="ttl"><h1 class="logo"><span>M</span><canvas class="lm" width="360" height="360"></canvas><span>THWANE</span></h1><p class="tag">The moon fell into the garden. Bring it home before dawn.</p></div>
      <nav class="menu" id="m-title"></nav>${foot([glyph('move'), 'Choose'], [glyph('ok'), 'Confirm'], [`<span class="gl kbonly"><kbd>F</kbd></span>`, '<span class="kbonly">Fullscreen</span>'])}</section>
    <section class="scr veil" id="s-select">${head('Choose a garden', 'Every garden you have reached. The score starts at zero.')}<div class="gardens"></div>${FT()}</section>
    <section class="scr veil" id="s-scores">${head('Brightest nights')}<div class="scores"></div>${FT()}</section>
    <section class="scr veil" id="s-howto">${head('How to be a moth')}<div class="howto"></div>${FT()}</section>
    <section class="scr veil" id="s-settings">${head('Settings')}<div class="set"></div>${FT()}</section>
    <section class="scr veil" id="s-erase">${head('Erase everything?', 'Scores, gardens and settings go back to the very first night. This cannot be undone.')}<nav class="menu mid">${item('no', 'Keep my moon', 'data-first')}${item('yes', 'Erase it all')}</nav></section>
    <section class="scr dim" id="s-pause"><div class="pbox">${sprig(330, 90, true, 5)}<h2>Resting on a leaf</h2><p class="why2"></p><nav class="menu mid">${item('resume', 'Fly on', 'data-first')}${item('restart', 'Start this garden again')}${item('howto', 'How to play')}${item('settings', 'Settings')}${item('quit', 'Back to the title')}</nav></div></section>
    <section class="scr dim" id="s-clear"><div class="tally"></div></section>
    <section class="scr dim" id="s-over"><div class="tally"></div></section>
    <section class="scr" id="s-ending"><div class="poem"></div></section>
    <div id="intro"></div><div id="curtain"></div><div id="toast"></div>
    <div id="nosound"><i></i>Sound is still off. <span class="if-key">&nbsp;Press any key or click once.</span><span class="if-touch">&nbsp;Tap once.</span></div>`;
    hud = { root: $('#hud'), moon: $('#moon'), pct: $('.pct'), score: $('#h-score'), best: $('#h-best'), lives: $('#h-lives'), flit: $$('#h-flit svg'), bloom: $('#h-bloom'), gift: $('#h-gift'), num: $('.num'), nm: $('.nm'), hint: $('#hint'), last: {} };
    drawMoon($('.lm'), 1, 1.1);
    Menu.sound = (k) => MW.Audio?.ui?.(k === 'change' ? 'move' : k);
    Menu.onstart = () => { if (G.state === 'pause') { G.resume(); return true; } if (G.state === 'title' && UI.current === 'title') { Menu.press(Menu.cur); return true; } if (Menu.cur) { Menu.press(Menu.cur); return true; } };
    window.addEventListener('keydown', () => { if (G.state === 'gate') setTimeout(() => G.state === 'gate' && G.set('title'), 500); });
    window.addEventListener('pointerdown', () => { if (G.state === 'gate') setTimeout(() => G.state === 'gate' && G.set('title'), 500); });
  };

  /* ---------- screens */
  function show(name, opt) { UI.current = name; $$('.scr').forEach((s) => s.classList.toggle('on', s.id === 's-' + name)); const el = $('#s-' + name); if (el && opt) Menu.show(el, opt); else Menu.hide(); }
  UI.screen = function (st, data, prev) {
    hud.root.classList.toggle('on', !!G.S && ['play', 'pause', 'clear', 'over', 'loading'].includes(st)); hud.root.classList.toggle('back', st !== 'play');
    if (st !== 'play') setHint(null);
    if (st === 'gate') { show('gate'); }
    else if (st === 'title') title();
    else if (st === 'play') { show('none'); if (prev === 'pause') toastOff(); }
    else if (st === 'pause') pause(data?.why);
    else if (st === 'clear') clear(data);
    else if (st === 'over') over(data);
    else if (st === 'ending') ending(data);
    else show('none');
  };
  function title(focus) {
    const d = G.store.data, far = d.unlocked > 1, m = $('#m-title');
    m.innerHTML = item('play', far ? 'Begin a new night' : 'Begin the night', 'data-first') + (far ? item('select', 'Choose a garden') : '') + (d.finished ? item('second', 'Second Night') : '') + item('scores', 'Brightest nights') + item('howto', 'How to play') + item('settings', 'Settings');
    show('title', { focus, on: { play: () => G.newRun(0, 0), select: () => select(), second: () => G.newRun(0, 1), scores, howto: () => howto(() => title('howto')), settings: () => settings(() => title('settings')) } });
  }
  function select() {
    const d = G.store.data, list = MW.Mazes ?? [];
    $('.gardens').innerHTML = list.map((m, i) => { const open = i < d.unlocked, r = d.gardens[m.id]; return `<button class="card${open ? '' : ' locked'}" data-act="go" data-id="${i}"><canvas width="460" height="312"></canvas><i>${ROMAN[i]}</i><b>${open ? m.name : 'Still dark'}</b><small>${open ? (r?.clears ? `Restored ${r.clears}× · best ${fmt(r.best)}` : WORDS[m.theme] ?? '') : 'Restore the garden before it'}</small></button>`; }).join('') || '<p>No gardens yet.</p>';
    $$('.gardens canvas').forEach((c, i) => drawPlan(c, list[i], i < d.unlocked ? '#c9d8ff' : '#3d4a78', i < d.unlocked));
    show('select', { focus: String(Math.min(d.unlocked, list.length) - 1), on: { go: (e, id) => G.newRun(+id, 0) }, back: () => title('select') });
  }
  function scores() {
    const s = G.store.data.scores, date = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    $('.scores').innerHTML = `<ol>${Array.from({ length: 8 }, (_, i) => { const e = s[i]; return e ? `<li><i>${i + 1}</i><b>${fmt(e.score)}</b><span>${gname(e.garden)}${e.loop ? ', night ' + (e.loop + 1) : ''}</span><em>${date(e.date)}</em></li>` : `<li class="none"><i>${i + 1}</i><b>·</b><span></span><em></em></li>`; }).join('')}</ol><nav class="menu mid">${item('back', 'Back', 'data-first')}</nav>`;
    show('scores', { on: { back: () => title('scores') }, back: () => title('scores') });
  }
  const gname = (i) => MW.Mazes?.[i]?.name ?? 'Garden ' + (i + 1);
  const FACE = '<g class="ey"><ellipse cx="38" cy="0" rx="6.500" ry="8"/><ellipse cx="58" cy="0" rx="6.500" ry="8"/><circle class="pu" cx="40" cy="1" r="3"/><circle class="pu" cx="60" cy="1" r="3"/></g>';
  const BODY = {
    bramble: `<path class="sh" d="M14 62L4 52l11-1L6 38l12 2L14 25l12 6 1-15 10 10 8-14 7 13 11-11 3 14 13-6-2 14 13-1-8 11 11 5-12 5 6 10H78q-8 8-30 8t-32-8z"/><path class="ln" d="M24 46l-7-3M30 32l-5-6M48 26v-8M66 32l5-6M74 46l7-3"/><g transform="translate(0 46)">${FACE}</g>`,
    hush: `<path class="sh" d="M22 66C10 50 12 28 20 16l2-12 14 8q12-4 24 0l14-8 2 12c8 12 10 34-2 50-14 8-38 8-52 0z"/><circle class="ln" cx="37" cy="32" r="13"/><circle class="ln" cx="59" cy="32" r="13"/><path class="ln" d="M44 43l4 7 4-7M34 56q14 6 28 0"/><g transform="translate(0 32)">${FACE}</g>`,
    loom: `<path class="ln" d="M30 40Q14 30 6 40M29 46Q12 44 5 58M33 52Q22 58 18 68M66 40Q82 30 90 40M67 46Q84 44 91 58M63 52Q74 58 78 68M48 0v18"/><ellipse class="sh" cx="48" cy="40" rx="24" ry="22"/><path class="ln" d="M40 56l8-5 8 5"/><g transform="translate(0 38)">${FACE}</g>`,
    fidget: `<path class="sh" d="M48 24l6-13 6 14C72 12 88 14 95 26c-8 0-9 6-9 12-7-3-12 0-14 8-6 2-8 12-24 14C32 58 30 48 24 46c-2-8-7-11-14-8 0-6-1-12-9-12 7-12 23-14 35-1l6-14z"/><path class="ln" d="M31 30Q22 32 24 46M65 30q9 2 7 16M44 51l2 5 2-5 2 5 2-5"/><g transform="translate(0 36)">${FACE}</g>`,
  };
  const portrait = (id, c) => `<svg class="gloam" viewBox="0 0 96 72" style="color:${c}">${BODY[id]}</svg>`;
  function howto(back) {
    $('.howto').innerHTML = `<div class="how3"><div><div class="pic">${glyph('move')}</div><b>Steer</b><p class="if-key">Press a direction early and Luna takes the next opening. She never stops by herself, and she can always turn right around.</p><p class="if-touch">Slide a thumb anywhere, and keep it down if you like. Do it early: Luna takes the next opening. She can always turn right around.</p></div>
      <div><div class="pic">${glyph('a')}</div><b>Flit</b><p><span class="if-touch">Tap anywhere, or use the button. </span>A quick burst straight through any Gloam. Forty drops of dew charge one, and you can save two.</p></div>
      <div><div class="pic">${flowerSVG()}</div><b>Moonflower</b><p>Full Bloom: now they are afraid of you. Touch them one after another, each is worth double.</p></div></div>
      <div class="how4">${Object.entries(GLOAMS).map(([id, g]) => `<div style="--c:${g.color}">${portrait(id, g.color)}<b>${g.name}</b><p>${g.how}</p></div>`).join('')}</div>
      <p class="how5">A streak of light in front of a Gloam shows which way it will go. Gather all the dew and the moon is whole again. Extra moth at 10,000 points, then every 30,000.</p><nav class="menu mid">${item('back', 'Back', 'data-first')}</nav>`;
    show('howto', { on: { back }, back });
  }
  function settings(back, focus) {
    const s = G.store.data.settings, v = (x) => Math.round(x * 10);
    $('.set').innerHTML = `<nav class="menu wide">${slider('music', 'Music', v(s.music))}${slider('sfx', 'Effects', v(s.sfx))}
      ${P.Fullscreen.able ? `<div class="item row" data-act="full"><i class="mk"></i><span>Fullscreen</span><em class="fs">${P.Fullscreen.active ? 'On' : 'Off'}</em></div>` : ''}
      ${choice('steer', 'Steer by', s.steer, ['Swipe', 'Arrows'])}${choice('buttons', 'Buttons', s.buttons, ['Normal', 'Large', 'Small'])}${toggle('lefty', 'Left-handed', s.lefty).replace('item row', 'item row if-touch')}
      ${toggle('gentle', 'Gentle night', s.gentle, 'Slower Gloams and five moths. From the next garden on.')}${toggle('shake', 'Screen shake', s.shake)}${toggle('reduced', 'Calm screen', s.reduced, 'Fewer flashes and less movement')}${toggle('rumble', '<span class="if-key">Controller rumble</span><span class="if-touch">Buzz along</span>', s.rumble).replace('item row', 'item row' + (navigator.vibrate ? '' : ' if-key'))}
      ${item('erase', 'Erase saved data')}${item('back', 'Done')}</nav>`;
    $$('.set [data-kind]').forEach((e) => Menu.paint(e, e.dataset.value)); const b = (k) => (e, val) => { s[k] = val === '1'; G.applySettings(); };
    show('settings', { focus, back, on: {
      music: (e, x) => { s.music = x / 10; G.applySettings(); }, sfx: (e, x) => { s.sfx = x / 10; G.applySettings(); MW.Audio?.ui?.('ok'); },
      full: () => G.fullscreen(), steer: (e, x) => { s.steer = x; G.applySettings(); }, buttons: (e, x) => { s.buttons = x; G.applySettings(); P.Touch.layout(); }, lefty: (e, x) => { b('lefty')(e, x); P.Touch.layout(); }, gentle: b('gentle'), shake: b('shake'), reduced: b('reduced'), rumble: (e, x) => { b('rumble')(e, x); P.Input.rumble(0.6, 0.6, 200); }, back,
      erase: () => show('erase', { back: () => settings(back, 'erase'), on: { no: () => settings(back, 'erase'), yes: () => { G.store.reset(); location.reload(); } } }) } });
  }
  function pause(why) {
    $('.why2').textContent = why === 'pad' ? P.Input.device === 'touch' ? 'The controller lost its connection. The screen works too.' : 'The controller lost its connection. Reconnect it, or use the keyboard.' : why === 'blur' ? 'You looked away for a moment. Nothing moved.' : gname(G.garden);
    const again = (f) => () => pauseMenu(f); show('pause', null); pauseMenu();
    function pauseMenu(focus) { show('pause', { focus, back: () => G.resume(), on: { resume: () => G.resume(), restart: () => { const l = G.loop; G.newRun(G.garden, l); }, howto: () => howto(again('howto')), settings: () => settings(again('settings')), quit: () => { const S = G.S; G.bank({ score: S.score, garden: G.garden, loop: G.loop, date: Date.now() }); G.store.data.best = Math.max(G.store.data.best, S.score); G.store.save(); UI.curtain(() => G.quit()); } } }); }
  }
  function clear(d) {
    const line = (l, n, c = '') => `<li class="${c}"><span>${l}</span><b data-n="${n}">0</b></li>`;
    $('#s-clear .tally').innerHTML = `<canvas width="520" height="520"></canvas><h2>${gname(d.garden)}</h2><p>${d.last ? 'The last drop is home.' : 'The moon over this garden is whole again.'}</p><ul>${line('Gathered', d.base)}${d.noLoss ? line('No moth lost', d.bonusLife) : ''}${d.bonusFlit ? line('Flits saved', d.bonusFlit) : ''}${line('Score', d.total, 'sum')}</ul><nav class="menu mid">${item('next', d.last ? 'Look up' : 'Next: ' + gname(d.garden + 1), 'data-first')}${item('quit', 'Back to the title')}</nav>`;
    drawMoon($('#s-clear canvas'), 1, 1.2); tally = { t: 0, els: $$('#s-clear [data-n]') };
    show('clear', { on: { next: () => G.next(), quit: () => { G.bank({ score: d.total, garden: d.garden, loop: G.loop, date: Date.now() }); G.store.save(); UI.curtain(() => G.quit()); } } });
  }
  function over(d) {
    const pc = Math.round((1 - d.left) * 100);
    $('#s-over .tally').innerHTML = `<canvas width="520" height="520"></canvas><h2>${d.isBest ? 'Your brightest night yet' : 'The night was longer'}</h2><p>${pc >= 90 ? 'So close. A sliver was missing.' : `${gname(d.garden)}: ${pc}% of the moon gathered.`}</p><ul><li class="sum"><span>Score</span><b data-n="${d.score}">0</b></li>${d.rank >= 0 ? `<li><span>Brightest nights</span><b>No. ${d.rank + 1}</b></li>` : ''}</ul><nav class="menu mid">${item('again', 'Try this garden again', 'data-first')}${G.garden || G.loop ? item('new', 'Begin a new night') : ''}${item('quit', 'Back to the title')}</nav>`;
    drawMoon($('#s-over canvas'), 1 - d.left, 0.8); tally = { t: 0, els: $$('#s-over [data-n]') };
    show('over', { on: { again: () => G.newRun(d.garden, d.loop), new: () => G.newRun(0, 0), quit: () => UI.curtain(() => G.quit()) } });
  }
  const POEM = ['The last drop rises, and the garden holds its breath.', 'Bramble uncurls. Hush blinks. Loom lets go of the thread.', 'Fidget lands on your shoulder, as if that had been the plan all along.', 'They were never hungry, you know. Only dark.', 'Above you the moon is round, and a little bit moth-eaten.'];
  function ending(d) {
    $('.poem').innerHTML = `${POEM.map((l, i) => `<p style="animation-delay:${0.8 + i * 3.8}s">${l}</p>`).join('')}<div class="fin" style="animation-delay:${1 + POEM.length * 3.8}s">${phases()}<b>${fmt(d?.score)}</b><small>The Second Night is open: all six gardens, a little faster, for as long as you last.</small><nav class="menu mid">${item('second', 'Into the Second Night', 'data-first')}${item('quit', 'Back to the title')}</nav></div>`;
    const bank = () => { G.bank({ score: d?.score ?? 0, garden: 5, loop: 0, date: Date.now() }); G.store.save(); };
    show('ending', { on: { second: () => { if (!$('.poem').classList.contains('fast') && UI.endT < 1 + POEM.length * 3.8) return $('.poem').classList.add('fast'); G.secondNight(); }, quit: () => { bank(); UI.curtain(() => G.quit()); } } }); $('.poem').classList.remove('fast'); UI.endT = 0;
  }

  /* ---------- overlays */
  UI.curtain = function (fn) {
    if (curtainBusy) return; curtainBusy = true; Menu.locked = true; const c = $('#curtain'); c.classList.add('on');
    setTimeout(() => requestAnimationFrame(() => setTimeout(() => { try { fn(); } finally { requestAnimationFrame(() => requestAnimationFrame(() => { c.classList.remove('on'); curtainBusy = false; Menu.locked = false; })); } }, 0)), 240);
  };
  UI.intro = function (S, i, loop) {
    const m = MW.Mazes[i], e = $('#intro'); UI.moonShown = 0; hud.last = {}; hud.num.textContent = 'Garden ' + ROMAN[i] + (loop ? ` · night ${loop + 1}` : ''); hud.nm.textContent = m.name; document.body.dataset.theme = m.theme;
    e.innerHTML = `<div>${phases(7)}<small>${loop ? 'Night ' + (loop + 1) + ', garden ' : 'Garden '}${ROMAN[i]}</small><h2>${m.name}</h2><p>${WORDS[m.theme] ?? ''}</p></div>`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
  };
  UI.toast = function (t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(toastOff, ms); };
  function toastOff() { $('#toast').classList.remove('on'); }
  UI.sound = function (ready) { $('#nosound').classList.toggle('on', !ready && G.state !== 'gate' && G.state !== 'boot'); if (ready && gateHits) UI.toast('Sound is on'); gateHits = 0; };
  UI.pad = function (ev) {
    if (G.state === 'gate') { if (ev === 'press' || ev === 'connect') { if (ev === 'press') gateHits++; $('.gate').classList.add('pad'); $('.gate h1').innerHTML = 'One key press or click'; $('.padnote').innerHTML = 'Controller found, and it works everywhere. It just cannot switch the sound on by itself.<br>Press a button again to go on without sound for now.'; const g = $('.gate'); g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump'); if (gateHits >= 2) { G.set('title'); UI.sound(P.Sound.ready); gateHits = 1; } } return; }
    if (ev === 'connect') UI.toast('Controller connected'); if (ev === 'disconnect' && G.state !== 'pause') UI.toast('Controller disconnected');
  };
  UI.fullscreen = function (r) { const e = $('.fs'); if (e) e.textContent = r === 'on' ? 'On' : r === 'armed' ? 'Press any key or click' : 'Off'; if (r === 'refused') UI.toast('This browser does not allow fullscreen here'); if (r === 'armed') UI.toast('A controller may not do this by itself: press any key or click once for fullscreen', 5000); else if (r === 'on') toastOff(); };
  UI.input = function () {};

  /* ---------- tutorial hints (garden I only, each until it has been done a few times) */
  function setHint(id, html) { if (hint === id) return; hint = id; if (html) hud.hint.innerHTML = html; hud.hint.classList.toggle('on', !!id); }
  function hints(S) {
    const h = G.store.data.hints, p = S.player; if (G.bot || (G.garden > 0 && h.flit > 2) || S.phase !== 'play') return setHint(null);
    if (h.steer < 6) return setHint('steer', P.Input.device === 'touch' && G.store.data.settings.steer === 'Swipe' ? `${glyph('move')} Slide a thumb anywhere. Early is fine.` : `${glyph('move')} Steer Luna. Press early, she takes the next opening.`);
    const near = S.gloams.some((g) => g.mode === 'hunt' && Math.hypot(g.x - p.x, g.y - p.y) < 5);
    if (h.flit < 2 && p.flitCharges > 0 && (near || S.time > 25) && !(p.bloomT > 0)) return setHint('flit', `${glyph('a')} ${P.Input.device === 'touch' ? '<b>Tap</b> to flit' : '<b>Flit</b>'} straight through a Gloam`);
    if (h.flower < 1 && S.time > 8) return setHint('flower', `${flowerSVG()} A <b>moonflower</b> turns the hunt around`);
    if (p.bloomT > 0 && h.flower < 2) return setHint('bloom', 'They are afraid of you now. <b>Touch them!</b>');
    setHint(null);
  }
  UI.event = function (e, S) {
    const h = G.store.data.hints;
    if (e.t === 'turn' && h.steer < 6) h.steer++; else if (e.t === 'flower') h.flower++; else if (e.t === 'flit') { h.flit++; pulse($('#h-flit')); } else if (e.t === 'flitReady') pulse($('#h-flit'), 'ready');
    else if (e.t === 'giftSpawn') UI.toast('A night gift: ' + (GIFTS[e.type]?.[0] ?? ''), 1800);
    else if (e.t === 'gift') { hud.giftOn = { type: e.type, t: 0, max: e.type === 'veil' || e.type === 'frost' ? 6 : 2.4 }; }
    else if (e.t === 'extraLife') { UI.toast('Another moth joins you'); pulse(hud.lives); } else if (e.t === 'death') { setHint(null); if (h.flit < 2) h.flit = 0; }
  };
  function pulse(el, c = 'pulse') { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }

  /* ---------- every rendered frame */
  UI.frame = function (S, now, dt) {
    UI.endT = (UI.endT ?? 0) + dt;
    if (tally) { tally.t += dt; const k = clamp((tally.t - 0.25) / 0.9, 0, 1), q = 1 - Math.pow(1 - k, 3); tally.els.forEach((e) => (e.textContent = fmt(+e.dataset.n * q))); if (k >= 1) tally = null; }
    if (!S || !hud.root.classList.contains('on')) return;
    const L = (hud.last = hud.last ?? {}), p = S.player, put = (k, v, f) => { if (L[k] !== v) { L[k] = v; f(v); } };
    if (P.Input.device === 'touch' && MW.Render.layout) { const l = MW.Render.layout(S); P.Touch.behind([p, ...S.gloams.filter((g) => Math.abs(g.x - p.x) + Math.abs(g.y - p.y) < 9)].map((q) => [l.x + (q.x + 0.5) * l.tile, l.y + (q.y + 0.5) * l.tile])); } // Luna and whoever is close to her stay visible behind a button
    const f = S.dewTotal ? 1 - S.dewLeft / S.dewTotal : 0; UI.moonShown += (f - UI.moonShown) * Math.min(1, dt * 5); const bl = p.bloomDur ? clamp(p.bloomT / p.bloomDur, 0, 1) : 0;
    put('moon', Math.round(UI.moonShown * 400) + ':' + (bl > 0 ? 1 : 0), () => drawMoon(hud.moon, UI.moonShown, bl > 0 ? 1.7 : 1)); put('pct', S.dewLeft, (v) => (hud.pct.textContent = v ? `${v} drops to go` : 'Whole again'));
    L.sc = (L.sc ?? S.score) + (S.score - (L.sc ?? S.score)) * Math.min(1, dt * 14); put('score', Math.abs(S.score - L.sc) < 3 ? S.score : Math.round(L.sc / 10) * 10, (v) => (hud.score.textContent = fmt(v))); put('best', Math.max(G.store.data.best, S.score), (v) => { hud.best.textContent = fmt(v); hud.best.parentNode.classList.toggle('new', S.score > 0 && S.score >= G.store.data.best); });
    put('lives', S.lives, (v) => (hud.lives.innerHTML = Array.from({ length: Math.min(6, Math.max(0, v)) }, () => mothSVG()).join('') + (v > 6 ? `<em>+${v - 6}</em>` : '')));
    put('flit', p.flitCharges + ':' + Math.round((p.flitMeter || 0) * 40), () => hud.flit.forEach((s, i) => { const v = i < p.flitCharges ? 100 : i === p.flitCharges ? (p.flitMeter || 0) * 100 : 0; s.classList.toggle('full', v >= 100); s.querySelector('.fg').style.strokeDasharray = `${v} 100`; }));
    put('tflit', p.flitCharges + ':' + Math.round((p.flitMeter || 0) * 40), () => { const e = $('.tflit'); if (!e) return; e.parentNode.parentNode.classList.toggle('full', p.flitCharges > 0); e.querySelector('.fg').style.strokeDasharray = `${p.flitCharges > 1 ? 100 : (p.flitMeter || 0) * 100} 100`; e.querySelectorAll('.ch').forEach((c, i) => c.classList.toggle('on', i < p.flitCharges)); });
    put('bloomOn', bl > 0, (v) => hud.bloom.classList.toggle('on', v)); if (bl > 0) { hud.bloom.querySelector('.fg').style.strokeDasharray = `${bl * 100} 100`; put('bw', p.bloomT < 2, (v) => hud.bloom.classList.toggle('warn', v)); }
    const go = hud.giftOn, giftOn = go ? go.t < go.max : false; if (go && G.state === 'play') go.t += dt; if (go?.type === 'veil' && p.veilT >= 0) go.t = go.max - p.veilT;
    put('gift', giftOn ? go.type : '', (v) => { hud.gift.classList.toggle('on', !!v); if (v) { hud.gift.querySelector('.gi').innerHTML = giftSVG[v] ?? ''; hud.gift.querySelector('b').textContent = GIFTS[v][0]; hud.gift.querySelector('small').textContent = GIFTS[v][1]; } }); if (giftOn) hud.gift.querySelector('.fg').style.strokeDasharray = `${100 - (go.t / go.max) * 100} 100`;
    if (G.state === 'play') hints(S);
  };

  /* screenshots: ?screen=title|select|scores|howto|settings|erase|pause|clear|over|ending */
  UI.debug = function (n) {
    if (n === 'demo') n = 'title'; G.set(n === 'ending' ? 'ending' : 'title', { score: 48210 }); const back = () => title();
    if (n === 'select') { G.store.data.unlocked = 4; select(); } if (n === 'scores') { G.store.data.scores = [48210, 31980, 22040].map((s, i) => ({ score: s, garden: 5 - i, loop: i ? 0 : 1, date: Date.now() - i * 9e7 })); scores(); } if (n === 'howto') howto(back); if (n === 'settings') settings(back); if (n === 'erase') show('erase', { on: {}, back }); if (n === 'pause') { G.state = 'pause'; pause('blur'); }
    if (n === 'clear') clear({ base: 12480, bonusLife: 1000, noLoss: true, bonusFlit: 500, total: 13980, garden: 0 }); if (n === 'over') over({ score: 12480, rank: 1, isBest: false, garden: 1, loop: 0, left: 0.3 });
  };
})();
