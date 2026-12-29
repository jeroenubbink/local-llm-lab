/* A Letter for the Storm: HUD, menus, map, album and story texts. DOM/CSS in a 1920x1080 layer; main.js owns the state machine. */
(function () {
  'use strict';
  const LS = (window.LS = window.LS || {}), P = window.Platform, { Menu, Input, glyph } = P;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const TAG = ['Rooftops, laundry, and one very proud crab.', 'Three windmills have forgotten how to turn.', 'Closed until further notice, on account of the sea.', 'Four hundred steps. Somebody added: sorry.'];
  const NAMES = ['Tin Roof Morning', 'The Kite Farms', 'The Drowned Arcade', 'The Long Stair'];
  const STAMP = [['Delivered', 'Reach the end'], ['Lost Post', 'Find the three lost letters'], ['Swift', 'Be there within '], ['Unruffled', 'Never run out of hearts']];

  /* ---------- touch: the same little drawings on the buttons and in every prompt */
  const UMB = '<path class="u" d="M20 7C10 7 4 14 3 21q3-3 6 0 3-3 5.500 0 2.500-3 5.500 0 3-3 5.500 0 2.500-3 5.500 0 3-3 6 0C36 14 30 7 20 7z"/><path class="l" d="M20 4v3M20 20v11q0 4 4 4t4-4"/>';
  const TI = {
    jump: '<path class="u" d="M20 5l13 14h-7v7H14v-7H7z"/><path class="l" d="M11 34h18"/>', glide: UMB, swim: '<path class="l" d="M4 14q5-5 10 0t10 0 10 0M4 24q5-5 10 0t10 0 10 0"/><path class="u" d="M20 2l6 7H14z"/>',
    swat: '<g transform="rotate(40 20 20)"><path class="u" d="M20-1q7 9 5.500 21h-11Q13 8 20-1z"/><path class="l" d="M20 20v13q0 4.500 4.500 4.500T29 33"/></g><path class="l" d="M5 22Q5 9 16 4M11 27q-2-9 4-14"/>',
    pad: (l, r) => `<rect class="p" x="1" y="10" width="38" height="20" rx="10"/><path class="${l ? 'u' : 'v'}" d="M6 20l8-6v12z"/><path class="${r ? 'u' : 'v'}" d="M34 20l-8-6v12z"/>`,
    down: '<path class="l" d="M3 13h7M30 13h7"/><path class="u" d="M20 36L7 22h7V5h12v17h7z"/>', stick: '<circle class="p" cx="20" cy="20" r="17"/><path class="u" d="M20 5l4 5h-8zM20 35l4-5h-8zM5 20l5-4v8zM35 20l-5-4v8z"/><circle class="u" cx="20" cy="20" r="4.500"/>', tap: '<path class="u" d="M15 34l-5-6q-2-3 1-4 2 0 4 2V11q0-3 2.500-3t2.500 3v8l8 2q4 1 3 5l-2 8z"/><path class="l" d="M10 10q-1-6 7-7 8 0 8 7"/>', pause: '<circle class="p" cx="20" cy="20" r="17"/><path class="l" d="M15 14v12M25 14v12"/>',
  };
  const ti = (k, round) => `<svg class="ti" viewBox="${round ? '-7 -7 54 54' : '0 0 40 40'}">${round ? '<circle class="p" cx="20" cy="20" r="25"/>' : ''}${k}</svg>`;
  P.touchGlyphs = { a: ti(TI.jump, true), x: ti(TI.swat, true), move: ti(TI.stick), 'move-x': ti(TI.pad(1, 1)), left: ti(TI.pad(1, 0)), right: ti(TI.pad(0, 1)), down: ti(TI.down, true), up: ti(TI.stick), ok: ti(TI.tap), b: '', start: ti(TI.pause) };

  /* ---------- the story */
  const CARDS = {
    intro1: ['The storm had been sitting on the lighthouse for a hundred days.', 'Nobody knew why. Everybody had an opinion.'],
    intro2: ['At the Harbour Post, in the tray marked <i>undeliverable</i>, lay one letter.', '<i>To whoever keeps the storm.</i>'],
    intro3: ['The big couriers laughed until they had to sit down.', 'Pim, the smallest, picked up the letter, the bag and the red umbrella.', '"It has a stamp on it," said Pim. "So it goes."'],
    l2: ['The gulls said the storm came in over the kite farms.', 'Gulls will say anything for a crust.', 'But the wind up there did smell of thunder.'],
    l3: ['Past the hills lay the old arcade, right where the sea had put it.', 'Nobody had ever come back to turn off the lamps.', 'Pim looked at the water. Pim looked at the letter. Pim found a jam jar.'],
    l4: ['And then there was only the lighthouse.', 'No light in the window. A great deal of weather around it.', 'Pim checked the stamp, out of habit, and went in.'],
    end1: ['Bront read it twice.', 'Then he held it up to the lamp, and read it again.', 'It was a very small letter, in a very large paw.'],
    end2: ['And the storm came down as rain.', 'Ordinary rain. The soft kind, that smells of summer.'],
    end3: ['By morning there was a light in the lighthouse again.', 'Next to the door hung a mailbox. An extremely large mailbox.'],
    end4: ['There is something in it most days now.', 'It is still four hundred steps. Pim has not complained once.'],
    end4all: ['There is something in it most days now.', 'And in the album of the Harbour Post: sixteen stamps out of sixteen.', 'The big couriers no longer laugh. One of them asked if the umbrella comes in blue.'],
  };
  const LETTER = `<p>To whoever keeps the storm,</p>
    <p>I live in the house with the green door. It is right under you.</p>
    <p>Everybody says you are angry. I don't think so. I think you are very big and it got dark, and nobody says goodnight to you.</p>
    <p>I do that too when it's dark. I make noise.</p>
    <p>So: goodnight, storm.</p>
    <p>You can keep the lamp until you are not scared any more. Then we need it back, for the boats.</p>
    <p class="sig">Nora (7)</p><p class="ps">P.S. This is my best stamp.</p>`;

  /* ---------- drawings */
  const seal = `<svg class="seal" viewBox="0 0 64 64"><path class="wx" d="M33 3c8-1 12 5 18 8s9 8 9 15 3 11-1 18-7 12-15 14-13 4-20 1S9 53 5 46 1 32 4 24 9 12 16 8 26 4 33 3z"/><circle class="in" cx="32" cy="32" r="20"/><path class="ht" d="M32 44C20 35 19 24 26 22c4-1 6 3 6 5 0-2 2-6 6-5 7 2 6 13-6 22z"/><path class="gls" d="M13 20c4-7 11-10 17-11"/></svg>`;
  const brass = `<svg class="brass" viewBox="0 0 64 64"><circle class="b0" cx="32" cy="32" r="27"/><circle class="b1" cx="32" cy="32" r="19"/><g class="hl"><circle cx="26" cy="26" r="3.6"/><circle cx="38" cy="26" r="3.6"/><circle cx="26" cy="38" r="3.6"/><circle cx="38" cy="38" r="3.6"/></g><path class="gls" d="M12 26C15 17 22 11 30 10"/></svg>`;
  const env = `<svg class="env" viewBox="0 0 72 50"><rect class="e0" x="3" y="3" width="66" height="44" rx="3"/><path class="e1" d="M4 5l32 25L68 5M4 45l24-21M68 45L44 24"/><circle class="e2" cx="36" cy="28" r="7"/></svg>`;
  const SCENE = [
    `<rect width="120" height="90" fill="#f6c59a"/><circle cx="92" cy="22" r="12" fill="#fff1cf"/><path d="M0 66l18-18 18 18v24H0z" fill="#3e8f8a"/><path d="M30 72l24-26 24 26v18H30z" fill="#c25b43"/><path d="M72 64l20-20 28 26v20H72z" fill="#2f7470"/><path d="M58 40h9v14h-9z" fill="#7a3b30"/><path d="M36 60q24 9 44-6" fill="none" stroke="#fff6e2" stroke-width="2"/>`,
    `<rect width="120" height="90" fill="#f1b45f"/><circle cx="26" cy="40" r="14" fill="#ffe9ae"/><path d="M0 62q32-20 64-2t56-10v40H0z" fill="#8a8a3f"/><path d="M0 76q40-16 120-2v16H0z" fill="#5d6636"/><path d="M80 62l5-30h10l5 30z" fill="#7b4a5c"/><g stroke="#fff3d6" stroke-width="4"><path d="M90 32l20-14M90 32L70 46M90 32L76 12M90 32l14 20"/></g>`,
    `<rect width="120" height="90" fill="#1f6f78"/><path d="M0 0h34L16 90H0zM62 0h24L64 90H44z" fill="#3c97a0" opacity=".6"/><path d="M14 90V46q16-22 32 0v44zM74 90V46q16-22 32 0v44z" fill="#0f4751"/><circle cx="30" cy="58" r="7" fill="#ffcf73"/><circle cx="90" cy="58" r="7" fill="#ffcf73"/><path d="M50 26q10-9 20 0-10 9-20 0zM50 26l-7-5v10z" fill="#f08a5d"/>`,
    `<rect width="120" height="90" fill="#2c2c5e"/><path d="M0 22q18-20 36-8 14-16 34-6 22-14 50 8v14H0z" fill="#17183b"/><path d="M50 90l5-52h14l5 52z" fill="#e8dcc6"/><path d="M52 66l1-11h18l1 11zM54 44h16l-.6-6H54.600z" fill="#b63c42"/><path d="M52 28h20v10H52z" fill="#ffd36b"/><path d="M50 28l12-9 12 9z" fill="#7c2b35"/><path d="M96 26l-9 18h7l-6 18 16-23h-8l7-13z" fill="#fff6c9"/>`,
  ];
  const MARK = [
    `<g transform="translate(36 40) scale(.68)"><rect x="3" y="3" width="66" height="44" rx="3" fill="#fff8e6" stroke="#2b2a3a" stroke-width="4"/><path d="M4 5l32 25L68 5" fill="none" stroke="#2b2a3a" stroke-width="4"/><circle cx="36" cy="28" r="7" fill="#c8323c"/></g>`,
    `<g transform="translate(34 34)" fill="#fff8e6" stroke="#2b2a3a" stroke-width="2.6">${[[0, 10, -14], [12, 2, 0], [24, 9, 14]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r} 15 12)"><rect width="30" height="21" rx="2"/><path d="M0 1l15 11L30 1" fill="none"/></g>`).join('')}</g>`,
    `<g transform="translate(26 30)" fill="#fff8e6" stroke="#2b2a3a" stroke-width="2.8" stroke-linejoin="round"><path d="M6 30C20 28 24 20 22 6c8 8 10 14 9 20 14-6 26-6 38 2-14-2-22 2-28 10-10 8-24 6-35-8z"/><path d="M-6 12h16M-10 22h14" fill="none"/></g>`,
    `<g transform="translate(60 26)" stroke="#2b2a3a" stroke-width="2.8" stroke-linejoin="round"><path d="M0 0v44q0 8 7 8t7-8" fill="none"/><path d="M-32 26C-30 6-14-4 0-6 14-4 30 6 32 26q-8-7-16 0-8-7-16 0-8-7-16 0-8-7-16 0z" fill="#d8343d"/></g>`,
  ];
  const stamp = (l, k, got, small) => `<div class="stamp${got ? ' got' : ''}${small ? ' small' : ''}" style="--r:${[-3, 2, -1.5, 3.4][(k + l) % 4]}deg"><div class="pf"><svg viewBox="0 0 120 90">${got ? SCENE[l] + MARK[k] : ''}</svg><span>${STAMP[k][0]}<em>${[5, 10, 20, 50][k]}</em></span></div></div>`;
  /* Nora's best stamp: her own drawing of the storm above the house with the green door */
  const NORA = `<div class="stamp got" style="--r:4deg"><div class="pf"><svg viewBox="0 0 120 90"><rect width="120" height="90" fill="#fdf6df"/><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"><path stroke="#5a6bb5" fill="#b9c4ee" d="M24 34q-12-2-8-12t16-8q6-12 20-8 10-8 22 0 14-2 16 8 10 6 2 16-6 6-14 3-8 8-18 2-10 7-18 1-10 5-18-2z"/><path stroke="#3b4682" d="M44 18v2M64 18v2M46 26q8 6 17 0"/><path stroke="#c8323c" fill="#f2b3a4" d="M36 62l18-13 19 12z"/><path stroke="#7a5a3a" fill="#fff" d="M40 62h30v20H40z"/><path stroke="#2f8a4a" fill="#57b56f" d="M50 67h9v15h-9z"/><path stroke="#5a9a4a" d="M8 83q26-4 52-1t52-2"/><path stroke="#e0a520" d="M92 58l6 6M104 54v9M114 60l-6 6M96 74h18"/></g></svg><span>goodnight<em>1</em></span></div></div>`;
  const postmark = (t, b, cls = '') => `<svg class="postmark ${cls}" viewBox="0 0 260 120"><defs><path id="pmA${cls}" d="M18 60a42 42 0 0 1 84 0"/><path id="pmB${cls}" d="M12 60a48 48 0 0 0 96 0"/></defs><circle cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="35"/><text><textPath href="#pmA${cls}" startOffset="50%" text-anchor="middle">${t}</textPath></text><text class="mid" x="60" y="67" text-anchor="middle">${b}</text><text><textPath href="#pmB${cls}" startOffset="50%" text-anchor="middle">HARBOUR POST</textPath></text>${[0, 1, 2, 3].map((i) => `<path d="M118 ${32 + i * 18}q12-9 24 0t24 0 24 0 24 0 24 0"/>`).join('')}</svg>`;

  /* paper with fibres, painted once and used as a CSS background */
  function paper(base, a, seed) {
    const N = 768, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; x.fillStyle = base; x.fillRect(0, 0, N, N);
    const wrap = (px, py, R, f) => { for (const ox of [0, px < R ? N : px > N - R ? -N : 0]) for (const oy of [0, py < R ? N : py > N - R ? -N : 0]) f(px + ox, py + oy); };
    for (let i = 0; i < 70; i++) { const R = 90 + rnd() * 160, d = rnd() > 0.5; wrap(rnd() * N, rnd() * N, R, (px, py) => { const g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, d ? `rgba(120,80,30,${0.017 * a})` : `rgba(255,255,255,${0.05 * a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - R, py - R, R * 2, R * 2); }); }
    for (let i = 0; i < 1700; i++) { x.strokeStyle = rnd() > 0.55 ? `rgba(110,74,30,${0.09 * a})` : `rgba(255,255,255,${0.2 * a})`; x.lineWidth = 0.5 + rnd() * 0.8; const px = rnd() * N, py = rnd() * N, an = rnd() * 7, L = 5 + rnd() * 16; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(an) * L * 0.5 + rnd() * 5, py + Math.sin(an) * L * 0.5, px + Math.cos(an) * L, py + Math.sin(an) * L); x.stroke(); }
    const im = x.getImageData(0, 0, N, N); for (let i = 0; i < im.data.length; i += 4) { const n = (rnd() - 0.5) * 9 * a; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } x.putImageData(im, 0, 0); /* a short address, not the picture itself as text: Brave reads a CSS variable again at every animation, and half a megabyte of it costs 25 ms */ const raw = atob(c.toDataURL().split(',')[1]), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); return `url(${URL.createObjectURL(new Blob([b], { type: 'image/png' }))})`;
  }

  /* ---------- markup helpers */
  const item = (act, label, extra = '') => `<button class="item" data-act="${act}" ${extra}><span>${label}</span></button>`;
  const slider = (act, label, v) => `<div class="item row" data-act="${act}" data-kind="slider" data-min="0" data-max="10" data-step="1" data-value="${v}"><span>${label}</span><div class="trk" data-track><i></i><b></b></div><em data-out>${v}</em></div>`;
  const toggle = (act, label, on, note = '') => `<div class="item row" data-act="${act}" data-kind="toggle" data-value="${on ? 1 : 0}"><span>${label}${note ? `<small>${note}</small>` : ''}</span><div class="sw"></div><em data-out>${on ? 'On' : 'Off'}</em></div>`;
  const foot = (...p) => `<div class="foot">${p.map(([g, t]) => `<span>${g}${t}</span>`).join('')}</div>`, FT = () => foot([glyph('move'), 'Choose'], [glyph('ok'), 'Confirm'], [glyph('b'), 'Back']);
  const rich = (t) => String(t ?? '').replace(/\{key:(\w+)\}/g, (m, k) => ({ move: glyph('move-x'), jump: glyph('a'), swat: glyph('x'), down: glyph('down'), drop: glyph('down') + `<span class="if-key">${glyph('a')}</span>`, up: glyph('up'), swim: glyph('move') }[k] ?? glyph(k)));

  const choice = (act, label, v, list) => `<div class="item row if-touch" data-act="${act}" data-kind="choice" data-options="${list.join('|')}" data-value="${v}"><span>${label}</span><em data-out>${v}</em></div>`; // touch only
  const UI = (LS.UI = { current: '', jumpButton: ['jump', 'glide', 'swim'].map((k) => `<svg class="ti i-${k}" viewBox="0 0 40 40">${TI[k]}</svg>`).join(''), swatButton: ti(TI.swat), downButton: ti(TI.down) });
  UI.touchLayout = function ({ scale, pause, L }) { const over = (L.x + L.w - (pause.x - pause.r - 8)) / scale; document.body.style.setProperty('--rgap', Math.max(34, over).toFixed(0) + 'px'); }; // the letters make room for the pause button
  let G, hud = {}, busy = false, gateHits = 0, toastT = 0, story = null, results = null, L = {}, signEl, signId = null;

  UI.init = function (game) {
    G = game; const root = document.documentElement.style; root.setProperty('--paper', paper('#f7ecd3', 1, 11)); root.setProperty('--kraft', paper('#d8b27c', 1.5, 23)); root.setProperty('--sea', paper('#bcd9d2', 1, 5));
    $('#ui').innerHTML = `
    <div id="hud"><div class="tl"><div id="h-hearts"></div><div class="cnt">${brass}<b id="h-btn">0</b><i id="h-more"></i></div></div>
      <div class="tr"><div id="h-letters">${env + env + env}</div></div><div id="h-air"><b>Air!</b><span>Swim up, or into a glowing bell</span></div><div id="h-boss"><b>Bront</b><div></div></div><div id="sign"></div><div id="caption"></div></div>
    <section class="scr shade" id="s-gate"><div class="envl"><div class="air"></div><div class="stampbox">${stamp(0, 0, true)}</div>${postmark('TIN ROOF', Input.device === 'touch' ? '1 TAP' : '1 KEY', 'g')}<h1><span class="if-key">Press any key, or click</span><span class="if-touch">Tap to set out</span></h1><p class="why"><span class="if-key">Browsers only turn the sound on after a key press or a mouse click. A controller button does not count, however politely you press it. So we ask once. After that, play with whatever you like.</span><span class="if-touch">Hold the screen sideways. Left thumb walks, right thumb jumps.</span></p><p class="padnote"></p></div></section>
    <section class="scr" id="s-title"><h1 class="logo"><small>A Letter</small><i>for the</i><b>Storm</b></h1><nav class="menu tag" id="m-title"></nav>${foot([glyph('move'), 'Choose'], [glyph('ok'), 'Confirm'], ['<span class="gl kbonly"><kbd>F</kbd></span>', '<span class="kbonly">Fullscreen</span>'])}</section>
    <section class="scr" id="s-map"></section>
    <section class="scr shade" id="s-settings"><div class="sheet"><div class="air"></div><h2>Settings</h2><div class="set"></div></div>${FT()}</section>
    <section class="scr shade" id="s-help"><div class="sheet"><div class="air"></div><h2>A little help</h2><p class="lead">The road is the same, only kinder. Turn on whatever makes it fun. Stamps count all the same.</p><div class="set2"></div></div>${FT()}</section>
    <section class="scr shade" id="s-howto"><div class="sheet big"><div class="air"></div><h2>Courier's handbook</h2><div class="how"></div></div>${FT()}</section>
    <section class="scr shade" id="s-erase"><div class="sheet small"><div class="air"></div><h2>Empty the album?</h2><p class="lead">All stamps, letters and settings go. The storm will be back, and nobody will remember you.</p><nav class="menu">${item('no', 'Keep my stamps', 'data-first')}${item('yes', 'Erase everything')}</nav></div></section>
    <section class="scr shade" id="s-resume"><div class="sheet small"><div class="air"></div><h2 class="rn"></h2><p class="lead">You left your bag at a postbox along the way.</p><nav class="menu">${item('cp', 'Go on from the postbox', 'data-first')}${item('start', 'From the beginning')}</nav></div></section>
    <section class="scr shade" id="s-pause"><div class="sheet small"><div class="air"></div><h2>Tea break</h2><p class="lead why2"></p><nav class="menu">${item('resume', 'Go on', 'data-first')}${item('cp', 'Back to the last postbox')}${item('howto', "Courier's handbook")}${item('settings', 'Settings')}${item('map', 'Leave for the map')}</nav></div></section>
    <section class="scr shade" id="s-results"></section>
    <section class="scr" id="s-story"><canvas id="cardcv" width="1920" height="1080"></canvas><div class="strip"></div><div class="thel"></div><div class="skip"><svg viewBox="-20 -20 40 40"><circle r="16" pathLength="100"/></svg>${glyph('b')} <span class="if-key">Hold to skip</span><span class="if-touch">Skip</span></div><div class="cont">${glyph('ok')}</div></section>
    <div id="letter"><div class="thel on"></div><div class="cont on">${glyph('ok')}</div></div><div id="intro"></div><div id="curtain"></div><div id="toast"></div><div id="nosound"><i></i>Sound is still off. <span class="if-key">&nbsp;Press any key or click once.</span><span class="if-touch">&nbsp;Tap once.</span></div>`;
    hud = { root: $('#hud'), hearts: $('#h-hearts'), btn: $('#h-btn'), more: $('#h-more'), letters: $$('#h-letters svg'), air: $('#h-air'), boss: $('#h-boss') }; signEl = $('#sign');
    Menu.sound = (k) => LS.Audio?.ui?.(k === 'change' ? 'move' : k);
    Menu.onstart = () => { if (G.state === 'pause' && UI.current === 'pause') { G.resume(); return true; } if (Menu.cur) { Menu.press(Menu.cur); return true; } };
    for (const ev of ['keydown', 'pointerdown']) window.addEventListener(ev, () => { if (G.state === 'gate') setTimeout(() => G.state === 'gate' && G.title(), 500); });
    window.addEventListener('click', (e) => { if (G.state !== 'story' || !story) return; if (e.target.closest?.('.skip') && Input.device === 'touch') return skipStory(); advance(); });
  };

  /* ---------- screens */
  function show(name, opt) { UI.current = name; $$('.scr').forEach((s) => s.classList.toggle('on', s.id === 's-' + name)); const el = $('#s-' + name); if (el && opt) Menu.show(el, opt); else Menu.hide(); }
  UI.screen = function (st, d, prev) {
    hud.root.classList.toggle('on', !!G.S && st === 'play' && !G.reading); if (!G.reading) $('#letter').classList.remove('on'); if (st !== 'story') story = null; if (st !== 'results') results = null;
    if (st === 'title') title(); else if (st === 'map') map(d?.focus); else if (st === 'pause') pause(d?.why); else if (st === 'results') showResults(d); else if (st === 'story') startStory(d); else if (st === 'gate') show('gate'); else show('none');
    if (st === 'play' && prev === 'pause') $('#toast').classList.remove('on');
  };
  function title(focus) {
    const d = G.store.data, begun = d.levels[0].done || d.resume; $('#m-title').innerHTML = item('go', begun ? 'Continue the round' : 'Take the letter', 'data-first') + (begun ? item('story', 'Read the beginning again') : '') + item('howto', "Courier's handbook") + item('settings', 'Settings') + item('help', 'A little help');
    const b = (f) => () => title(f); show('title', { focus, on: { go: () => (begun ? UI.curtain(() => G.map()) : G.start(0)), story: () => UI.curtain(() => G.story(LS.Levels?.[0]?.story?.intro ?? ['intro1', 'intro2', 'intro3'], () => UI.curtain(() => G.title()))), howto: () => howto(b('howto')), settings: () => settings(b('settings')), help: () => help(b('help')) } });
  }
  const NODE = [[300, 760], [660, 470], [1010, 770], [1138, 452]];
  function map(focus) {
    const d = G.store.data, open = G.unlocked(), cur = clamp(focus ?? Math.min(d.last, open - 1), 0, open - 1);
    $('#s-map').innerHTML = `<div class="mapart">${mapSVG(open)}</div>${NODE.map(([x, y], i) => `<button class="node${i < open ? '' : ' locked'}${d.levels[i].done ? ' done' : ''}" style="left:${x}px;top:${y}px" data-act="lv" data-id="${i}"><b>${i + 1}</b></button>`).join('')}
      <div class="maptitle"><h2>The round</h2><p>${G.total()} of 16 stamps</p></div><aside class="album"></aside>${foot([glyph('move'), 'Choose'], [glyph('ok'), 'Set out'], [glyph('b'), 'Title'])}`;
    Menu.onfocus = (e) => { if (e.dataset.act === 'lv') album(+e.dataset.id, +e.dataset.id < open); };
    show('map', { focus: String(cur), back: () => { Menu.onfocus = null; UI.curtain(() => G.title()); }, on: { go: () => press(+$('.node.sel').dataset.id), lv: (e, id) => { if (!P.Touch.fresh || Input.device !== 'touch') press(+id); } } }); // touch: the first tap on a place shows its page of the album, the second (or the button there) goes
    function press(i) { const r = d.resume; if (r && r.level === i && r.cp > 0) { $('.rn').textContent = LS.Levels[i]?.name ?? NAMES[i]; show('resume', { back: () => map(i), on: { cp: () => G.start(i, { resume: r }), start: () => G.start(i) } }); } else G.start(i); }
    album(cur, true);
  }
  function album(i, open) {
    const d = G.store.data.levels[i], s = G.stamps(i), Lv = LS.Levels?.[i], par = Lv?.par ?? 0; $$('.node').forEach((n) => n.classList.toggle('sel', +n.dataset.id === i));
    $('.album').innerHTML = `<div class="air"></div><small>No. ${i + 1}</small><h3>${open ? Lv?.name ?? NAMES[i] : 'Not on the round yet'}</h3><p>${open ? TAG[i] : 'Finish the place before it.'}</p><div class="grid">${[0, 1, 2, 3].map((k) => `<div>${stamp(i, k, s[k])}<q>${k === 2 ? STAMP[2][1] + clock(par) : STAMP[k][1]}${k === 1 && !s[1] && d.letters.some(Boolean) ? ` (${d.letters.filter(Boolean).length} of 3)` : ''}</q></div>`).join('')}</div>${d.done ? `<div class="bestt">Best time <b>${clock(d.time)}</b></div>` : ''}${open ? '<button class="item if-touch setout" data-act="go"><span>Set out</span></button>' : ''}`;
  }
  function mapSVG(open) {
    const tree = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="fl g1" d="M0 0c-16-2-20-16-11-24-3-12 8-20 14-14 10-4 17 8 11 16 8 8 0 22-14 22z"/><path d="M1 0v13"/></g>`, house = (x, y, c, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="fl wall" d="M0 0h44v30H0z"/><path class="fl ${c}" d="M-6 2l28-24L50 2z"/><path class="fl dk" d="M17 12h10v18H17z"/><path d="M33-10v-14h7v20"/></g>`, mill = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="fl wall" d="M-14 60L-9 0H9l5 60z"/><path class="fl red" d="M-11 0q11-18 22 0z"/><path d="M0-3l34-20-6-10zM0-3l-34 20 6 10zM0-3l-20-34-10 6zM0-3l20 34 10-6z" class="fl sail"/></g>`, wave = (x, y, w = 60) => `<path class="wv" d="M${x} ${y}q${w / 8}-9 ${w / 4} 0t${w / 4} 0 ${w / 4} 0 ${w / 4} 0"/>`;
    return `<svg viewBox="0 0 1920 1080"><defs><filter id="wob" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter><filter id="wash" x="-.1" y="-.1" width="1.2" height="1.2"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="4" seed="9"/><feDisplacementMap in="SourceGraphic" scale="46" result="d"/><feGaussianBlur stdDeviation="2.2"/></filter><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="4" seed="2"/><feColorMatrix values="0 0 0 0 .25  0 0 0 0 .2  0 0 0 0 .1  0 0 0 .9 -.38"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>
      <g filter="url(#wash)"><path class="land l0" d="M-60 1140V640q60-60 150-40t180 60 160 130 60 160 80 190z"/><path class="land l1" d="M330 560q20-150 170-220t310-20 170 170-80 150-230 30-190 40-150-150z"/><path class="land l2" d="M1110 500q-14-80 70-110t140 20 34 100-120 40-120-20z"/><path class="shoal" d="M800 800q60-110 220-110t230 110-110 160-230 30-110-190z"/></g>
      <g filter="url(#grain)" opacity=".5"><path d="M-60 1140V640q60-60 150-40t180 60 160 130 60 160 80 190zM330 560q20-150 170-220t310-20 170 170-80 150-230 30-190 40-150-150z"/></g>
      <g class="ink" filter="url(#wob)">
      <path d="M0 636q60-60 130-36t170 60 150 130 60 160 40 130M330 560q20-150 170-220t310-20 170 170-80 150-230 30-190 40-150-150z"/>
      <path class="thin" d="M12 660q50-50 110-26t150 54M350 570q24-120 160-190M430 700q-40-20-66-60M900 650q50-50 58-110M480 1060q-20-70-50-120"/>
      ${house(110, 800, 'red', 1.2)}${house(186, 852, 'teal', 1.4)}${house(70, 900, 'teal', 1.3)}${house(330, 860, 'red', 1.1)}${house(150, 960, 'red', 1.4)}${house(270, 980, 'teal', 1.2)}${house(60, 730, 'red', 0.9)}
      <path d="M400 830l70 34M392 842l66 34M410 838v26M436 850v28"/><path class="fl sail" d="M520 900l34-60 6 58zM516 906h62l-10 16h-42z"/>
      ${mill(520, 420, 1.05)}${mill(772, 384, 1.25)}${mill(720, 560, 0.85)}${tree(450, 540)}${tree(480, 560, 0.8)}${tree(850, 520, 1.1)}${tree(884, 540, 0.8)}${tree(600, 600, 0.9)}${tree(410, 500, 0.7)}<path class="thin" d="M560 540q50-24 110 0M572 556q44-20 90 0M820 470q40-20 80 4"/><path class="fl red" d="M868 262l24-16 14 26-26 12z"/><path class="thin" d="M878 284q-20 40-6 80t-40 50"/>
      <path class="fl glassy" d="M880 830v-60q30-46 60 0v60zM1070 850v-66q34-50 68 0v66zM1000 906v-40q24-34 48 0v40z"/><path d="M870 832h80M1060 852h90M910 746v84M1104 756v94M880 790h60M1070 806h68"/><circle class="fl lamp" cx="910" cy="806" r="7"/><circle class="fl lamp" cx="1104" cy="826" r="8"/><path class="fl red" d="M1170 760q18-14 36 0-18 14-36 0zM1170 760l-13-9v18z"/>
      <g transform="translate(1262 372)"><path class="fl rock" d="M-86 84q10-46 50-50t76 2 54 48-90 20-90-20z" transform="translate(-4 44)"/><path class="fl wall" d="M-22 84l8-150h28l8 150z" transform="translate(0 -4)"/><path class="fl red" d="M-19 30l2-34h34l2 34zM-22 80l1-24h42l1 24z"/><path class="fl ${G.store.data.ended ? 'lamp' : 'dk'}" d="M-14-96h28v26h-28z"/><path class="fl red" d="M-20-96L0-118l20 22z"/></g>
      ${G.store.data.ended ? '<path class="beam" d="M1278 292l330-90v150zM1246 292l-330-90v150z"/>' : `<g class="cloud"><g transform="translate(-96 34)"><path class="fl storm" d="M1130 190q-30-60 40-80 20-60 100-44 50-50 120-10 80-20 100 40 70 20 30 84-60 40-130 14-60 34-130 6-70 24-130-10z"/><path class="thin" d="M1190 150q30-40 70-10M1330 110q40-34 80 4M1240 190q40-20 70 6"/><path class="fl bolt" d="M1236 214l-22 44h18l-16 46 44-62h-20l18-28zM1452 208l-18 36h14l-12 38 36-50h-16l14-24z"/></g></g>`}
      ${[[560, 960], [680, 1010], [1260, 960], [1120, 1030], [1200, 620], [1060, 560], [120, 480], [220, 380], [100, 300], [1060, 300], [860, 1030], [1290, 700]].map(([x, y]) => wave(x, y)).join('')}
      <g transform="translate(150 150)"><circle r="58" class="thin"/><path class="fl red" d="M0-74l12 62-12 12-12-12z"/><path class="fl wall" d="M0 74l12-62L0 0l-12 12zM-74 0l62-12L0 0l-12 12zM74 0L12-12 0 0l12 12z"/></g>
      </g><path class="route" d="M300 760C420 700 420 560 520 530S620 520 660 470"/><path class="route${open > 2 ? '' : ' off'}" d="M660 470C780 480 900 560 900 640S960 740 1010 770"/><path class="route${open > 3 ? '' : ' off'}" d="M1010 770C1130 760 1190 690 1180 600S1130 520 1138 452"/></svg>`;
  }
  function settings(back, focus) {
    const s = G.store.data.settings, v = (x) => Math.round(x * 10); $('.set').innerHTML = `<nav class="menu">${slider('music', 'Music', v(s.music))}${slider('sfx', 'Effects', v(s.sfx))}${P.Fullscreen.able ? `<div class="item row" data-act="full"><span>Fullscreen</span><em class="fs">${P.Fullscreen.active ? 'On' : 'Off'}</em></div>` : ''}${choice('buttons', 'Buttons', s.buttons, ['Normal', 'Large', 'Small'])}${toggle('lefty', 'Left-handed', s.lefty).replace('item row', 'item row if-touch')}${toggle('shake', 'Screen shake', s.shake)}${toggle('reduced', 'Calm screen', s.reduced, 'No flashes, less movement')}${toggle('rumble', '<span class="if-key">Controller rumble</span><span class="if-touch">Buzz along</span>', s.rumble).replace('item row', 'item row' + (navigator.vibrate ? '' : ' if-key'))}${item('help', 'A little help')}${item('erase', 'Empty the album')}${item('back', 'Done')}</nav>`;
    $$('.set [data-kind]').forEach((e) => Menu.paint(e, e.dataset.value)); const b = (k) => (e, x) => { s[k] = x === '1'; G.applySettings(); }, again = (f) => () => settings(back, f);
    show('settings', { focus, back, on: { back, music: (e, x) => { s.music = x / 10; G.applySettings(); }, sfx: (e, x) => { s.sfx = x / 10; G.applySettings(); LS.Audio?.ui?.('ok'); }, full: () => G.fullscreen(), buttons: (e, x) => { s.buttons = x; G.applySettings(); P.Touch.layout(); }, lefty: (e, x) => { b('lefty')(e, x); P.Touch.layout(); }, shake: b('shake'), reduced: b('reduced'), rumble: (e, x) => { b('rumble')(e, x); Input.rumble(0.6, 0.6, 200); }, help: () => help(again('help')), erase: () => show('erase', { back: again('erase'), on: { no: again('erase'), yes: () => { G.store.reset(); location.reload(); } } }) } });
  }
  function help(back) {
    const s = G.store.data.settings, b = (k) => (e, x) => { s[k] = x === '1'; G.applySettings(); }; $('.set2').innerHTML = `<nav class="menu">${toggle('hearts8', 'Eight hearts', s.hearts8, 'Instead of four')}${toggle('nopit', 'Falling is free', s.nopit, 'Pits and thorns put you back, but cost no heart')}${toggle('slow', 'Slower weather', s.slow, 'The whole game runs at 80% speed')}${toggle('longglide', 'Bigger umbrella', s.longglide, 'You sink more slowly when you glide')}${item('back', 'Done')}</nav>${G.S ? '<p class="note">Hearts, falling and umbrella change the next time you enter a place.</p>' : ''}`;
    $$('.set2 [data-kind]').forEach((e) => Menu.paint(e, e.dataset.value)); show('help', { back, on: { back, hearts8: b('hearts8'), nopit: b('nopit'), slow: b('slow'), longglide: b('longglide') } });
  }
  function howto(back) {
    const c = (g, t, d) => `<div><div class="pic">${g}</div><b>${t}</b><p>${d}</p></div>`;
    $('.how').innerHTML = `<div class="g6">${c(glyph('move-x'), 'Run', '<span class="if-key">The stick works too.</span><span class="if-touch">Left thumb. Slide it back to turn round.</span>')}${c(glyph('a'), 'Jump', `<span class="if-touch">The whole right side is this button. </span>Hold it longer to jump higher.<span class="if-touch"> On thin planks ${glyph('down')} appears: tap it to drop through.</span>`)}${c(glyph('a') + '<u>again, hold</u>', 'Glide', 'Press jump again in the air and hold. Wind will carry you.')}${c(glyph('x'), 'Swat', 'Swing the umbrella at crabs, bells, levers, and anything thrown at you.<span class="if-touch"> Your thumb can roll onto it in mid-jump.</span>')}${c(glyph('a') + '<u>hold</u>', 'Bounce', 'Land on awnings, jellies and most enemies. Hold jump to go higher.')}${c(glyph('move'), 'Swim', `Any direction. ${glyph('a')} is a strong stroke. The bubbles around you are your air.`)}</div>
      <div class="g3"><div>${env}<p>Three <b>lost letters</b> are hidden in every place.</p></div><div>${brass}<p>Fifty <b>buttons</b> sew on one more heart.</p></div><div>${seal}<p>A <b>postbox</b> remembers you. Out of hearts, you wake up there.</p></div></div><nav class="menu">${item('back', 'Done', 'data-first')}</nav>`;
    show('howto', { back, on: { back } });
  }
  function pause(why) {
    $('.why2').textContent = why === 'pad' ? (Input.device === 'touch' ? 'The controller lost its connection. The screen works too.' : 'The controller lost its connection. Reconnect it, or use the keyboard.') : why === 'blur' ? 'You looked away, so the weather is waiting.' : LS.Levels?.[G.level]?.name ?? ''; const again = (f) => () => menu(f); menu();
    function menu(focus) { show('pause', { focus, back: () => G.resume(), on: { resume: () => G.resume(), cp: () => { const S = G.S; G.start(G.level, { resume: { cp: S.checkpoint | 0, letters: [0, 1, 2].map((k) => !!S.letters?.[k]), buttons: S.buttons, time: S.playTime, deaths: S.deaths } }); }, howto: () => howto(again('howto')), settings: () => settings(again('settings')), map: () => UI.curtain(() => G.map(G.level)) } }); }
  }
  function showResults(d) {
    const el = $('#s-results'); results = { t: 0, n: 0, d };
    el.innerHTML = `<div class="card"><div class="air"></div>${postmark(d.name.toUpperCase().slice(0, 18), clock(d.time), 'r')}<h2>${d.name}</h2><p class="lead">${d.deaths === 0 ? 'Delivered without a crease.' : d.deaths < 3 ? 'Delivered, slightly rained on.' : 'Delivered. The umbrella would like a word.'}</p>
      <div class="facts"><div>${env}<b>${d.letters.filter(Boolean).length} of 3</b><span>lost letters</span></div><div>${brass}<b>${d.buttons}</b><span>buttons</span></div><div><svg class="clk" viewBox="0 0 64 64"><circle cx="32" cy="34" r="24"/><path d="M32 18v16l10 7M26 4h12M32 4v6"/></svg><b>${clock(d.time)}</b><span>swift is ${clock(d.par)}</span></div></div>
      <div class="row4">${[0, 1, 2, 3].map((k) => `<div class="slot">${stamp(d.level, k, false)}<div class="hit" data-k="${k}">${d.after[k] ? stamp(d.level, k, true) : ''}</div><q>${d.after[k] ? '' : k === 1 ? 'Look up. Look behind things.' : k === 2 ? `Within ${clock(d.par)}` : k === 3 ? 'Never run out of hearts' : ''}</q></div>`).join('')}</div>
      <nav class="menu">${item('next', d.level === 3 ? 'Back to the map' : 'Onward', 'data-first')}${item('again', 'Once more')}</nav></div>`;
    show('results', { on: { next: () => { d.then(); }, again: () => G.start(d.level) } });
  }

  /* ---------- story cards */
  const HOLD = 0.9;
  function startStory(d) { story = { ...d, i: -1, t: 0, hold: 0, n: 0, lines: [], failed: {} }; show('story'); $('#toast').classList.remove('on'); nextCard(); }
  function nextCard() {
    const s = story; s.i++; if (s.i >= s.cards.length) { const f = s.then; story = null; f?.(); return; } s.t = 0; s.n = 0; const id = s.cards[s.i], letter = id === 'boss', strip = $('.strip'), thel = $('.thel');
    const lines = CARDS[id === 'end4' && G.total() >= 16 ? 'end4all' : id] ?? []; s.letter = letter; strip.classList.toggle('on', !letter && !!lines.length); thel.classList.toggle('on', letter); $('.cont').classList.remove('on');
    if (letter) { thel.innerHTML = `<div>${LETTER}<div class="ts">${NORA}</div></div>`; s.lines = $$('.thel p, .thel .ts'); } else { strip.innerHTML = lines.map((l) => `<p>${l}</p>`).join(''); strip.classList.toggle('tall', lines.length > 2); s.lines = $$('.strip p'); }
    s.gap = letter ? 1.5 : 1.35; $('#s-story').classList.remove('fade'); void $('#s-story').offsetWidth; $('#s-story').classList.add('fade'); LS.Audio?.ui?.('page');
  }
  function advance() { const s = story; if (!s || busy) return; if (s.t < 0.25) return; if (s.n < s.lines.length) { while (s.n < s.lines.length) s.lines[s.n++].classList.add('on'); return; } nextCard(); }
  UI.input = function (list) {
    if (G.state !== 'story') return false; if (!story) return true; for (const a of list) if (a === 'ok' || a === 'x' || a === 'y' || a === 'right') { advance(); break; } return true;
  };
  function tickStory(dt) {
    const s = story; if (!s) return; s.t += dt; const want = Math.min(s.lines.length, Math.floor((s.t - 0.5) / s.gap) + 1); while (s.n < want) s.lines[s.n++].classList.add('on'); $('.cont').classList.toggle('on', s.n >= s.lines.length && s.t > 0.8);
    const holding = Input.held('b') || Input.held('esc'); s.hold = holding ? s.hold + dt : Math.max(0, s.hold - dt * 3); $('.skip circle').style.strokeDasharray = `${Math.min(100, (s.hold / HOLD) * 100)} 100`; $('.skip').classList.toggle('on', s.t > 0.4 || s.hold > 0);
    const cv = $('#cardcv'), x = cv.getContext('2d'), id = s.cards[s.i]; if (LS.Actors?.card && !s.failed[id]) { try { x.save(); LS.Actors.card(x, id, s.t, 1920, 1080); x.restore(); } catch (e) { s.failed[id] = 1; console.error('[card ' + id + ']', e?.stack ?? e); } } else { x.fillStyle = '#23324a'; x.fillRect(0, 0, 1920, 1080); }
    if (s.hold >= HOLD) skipStory();
  }
  function skipStory() { const s = story; story = null; s.cards.forEach((c) => (G.store.data.seen[c] = 1)); s.then?.(); }

  /* the letter, read on the spot: called every simulation step while main.js has G.reading; returns the input for the sim */
  UI.reading = function (inp, dt) {
    const r = G.reading, el = $('#letter'), none = { pressed: {}, released: {}, moveX: 0, moveY: 0 }; r.t += dt;
    if (!r.open) { if (r.t > 1.1) { r.open = true; r.t = 0; r.n = 0; $('.thel', el).innerHTML = `<div>${LETTER}<div class="ts">${NORA}</div></div>`; r.lines = $$('.thel p, .thel .ts', el); el.classList.add('on'); hud.root.classList.remove('on'); LS.Audio?.ui?.('page'); } return none; }
    const want = Math.min(r.lines.length, Math.floor((r.t - 0.5) / 1.5) + 1); while (r.n < want) r.lines[r.n++].classList.add('on'); $('.cont', el).classList.toggle('on', r.n >= r.lines.length);
    if ((inp.pressed.a || inp.pressed.x) && r.t > 0.4) { if (r.n < r.lines.length) r.t = 0.5 + r.lines.length * 1.5; else { el.classList.remove('on'); G.reading = null; G.S.deliver(); } }
    return none;
  };

  /* ---------- overlays */
  UI.curtain = function (fn) {
    if (busy) return; busy = true; Menu.locked = true; const c = $('#curtain'); c.classList.add('on');
    setTimeout(() => requestAnimationFrame(() => setTimeout(() => { busy = false; Menu.locked = false; try { fn(); } finally { requestAnimationFrame(() => requestAnimationFrame(() => { if (!busy) c.classList.remove('on'); })); } }, 0)), 260);
  };
  UI.intro = function (Lv, i) { L = {}; signId = null; signEl.classList.remove('on'); $('#caption').classList.remove('on'); const e = $('#intro'); e.innerHTML = `<div><div class="air"></div><small>No. ${i + 1}</small><h2>${Lv.name}</h2><p>${TAG[i]}</p></div>`; e.classList.remove('on', 'off'); void e.offsetWidth; e.classList.add('on'); UI.introX = G.S.hero.x; };
  UI.toast = function (t, ms = 2600) { const e = $('#toast'); e.innerHTML = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); };
  UI.sound = function (ready) { $('#nosound').classList.toggle('on', !ready && G.state !== 'gate' && G.state !== 'boot'); if (ready && gateHits) UI.toast('Sound is on'); gateHits = 0; };
  UI.pad = function (ev) {
    if (G.state === 'gate') { if (ev === 'press') gateHits++; $('.envl').classList.add('pad'); $('.envl h1').textContent = 'One key press or click'; $('.padnote').innerHTML = 'Controller found, and it works everywhere. It just cannot turn the sound on by itself.<br>Press a button again to go on without sound for now.'; pulse($('.envl'), 'bump'); if (gateHits >= 2) { G.title(); UI.sound(P.Sound.ready); gateHits = 1; } return; }
    if (ev === 'connect') UI.toast('Controller connected'); if (ev === 'disconnect' && G.state !== 'pause') UI.toast('Controller disconnected');
  };
  UI.fullscreen = function (r) { const e = $('.fs'); if (e) e.textContent = r === 'on' ? 'On' : r === 'armed' ? 'Press any key or click' : 'Off'; if (r === 'refused') UI.toast('This browser does not allow fullscreen here'); if (r === 'armed') UI.toast('A controller may not do this by itself: press any key or click once for fullscreen', 5000); else if (r === 'on') $('#toast').classList.remove('on'); };
  function pulse(el, c = 'pulse') { if (!el) return; el.classList.remove(c); void el.getBoundingClientRect(); el.classList.add(c); }

  UI.event = function (e, S) {
    if (e.t === 'button') pulse(hud.btn.parentNode); else if (e.t === 'letter') { UI.toast(`A lost letter! ${S.letters.filter(Boolean).length} of 3`); hud.letters.forEach((s) => pulse(s)); } else if (e.t === 'maxHeart') UI.toast('Fifty buttons: one more heart sewn on');
    else if (e.t === 'checkpoint') UI.toast('Postbox. You will wake up here.', 1700); else if (e.t === 'hurt') pulse(hud.hearts, 'ouch');
    else if (e.t === 'gate') UI.toast('Somewhere, a gate opens', 2000); else if (e.t === 'text' && !('who' in e)) { const c = $('#caption'); c.innerHTML = rich(e.text ?? LS.Texts?.[e.id] ?? ''); if (c.innerHTML) { c.classList.add('on'); clearTimeout(UI.capT); UI.capT = setTimeout(() => c.classList.remove('on'), 5200); } }
  };

  UI.frame = function (S, now, dt, alpha) {
    if (story) tickStory(dt);
    if (results) { const r = results; r.t += dt; while (r.n < 4 && r.t > 0.55 + r.n * 0.42) { const h = $(`.hit[data-k="${r.n}"]`); if (r.d.after[r.n]) { h.classList.add(r.d.before[r.n] ? 'was' : 'slam'); if (!r.d.before[r.n]) { LS.Audio?.ui?.('stamp'); pulse($('#s-results .card'), 'thud'); Input.rumble(0.7, 0.2, 90); } } r.n++; } }
    if (!S || G.state !== 'play') return; const h = S.hero, put = (k, v, f) => { if (L[k] !== v) { L[k] = v; f(v); } };
    if (UI.introX !== null && (Math.abs(h.x - UI.introX) > 40 || !h.onGround) && S.time > 0.5) { UI.introX = null; $('#intro').classList.add('off'); }
    put('hearts', h.hearts + '/' + h.maxHearts, () => (hud.hearts.innerHTML = Array.from({ length: h.maxHearts }, (_, i) => seal.replace('class="seal"', `class="seal${i < h.hearts ? '' : ' gone'}"`)).join(''))); hud.hearts.classList.toggle('low', h.hearts === 1);
    put('btn', S.buttons | 0, (v) => { hud.btn.textContent = v; hud.more.textContent = v < 50 ? '/ 50' : ''; }); put('let', [0, 1, 2].map((k) => +!!S.letters?.[k]).join(''), (v) => hud.letters.forEach((s, i) => s.classList.toggle('got', v[i] === '1')));
    put('air', !!h.inWater && (h.air ?? 1) < 0.3, (v) => hud.air.classList.toggle('on', v));
    if (Input.device === 'touch') { const c = S.cam, z = c.zoom || 1; P.Touch.behind([[(h.x - c.x) * z + 960, (h.y - 45 - c.y) * z + 540]]); }
    if (Input.device === 'touch') put('jump', h.inWater ? 'swim' : h.onGround || h.coyote > 0 ? 'jump' : 'glide', (v) => { const e = $('.t-a'); if (e) e.dataset.i = v; });
    const b = S.boss, bon = !!b && b.active && b.phase >= 1 && b.phase <= 3; put('boss', bon ? b.phase + ':' + (b.hits ?? b.hp ?? 0) : '', (v) => { hud.boss.classList.toggle('on', !!v); if (v) hud.boss.querySelector('div').innerHTML = [1, 2, 3].map((p) => `<span class="${p < b.phase ? 'past' : p === b.phase ? 'now' : ''}">${[0, 1, 2].map((k) => `<i class="${p < b.phase || (p === b.phase && k < (b.hits ?? 0)) ? 'f' : ''}"></i>`).join('')}</span>`).join(''); });
    // sign bubble over the sign in reach (S.sign); texts of a region go to the caption at the bottom
    const sg = S.sign && S.sign.type !== 'text' ? S.sign : null, sk = sg ? sg.uid ?? sg.x : null; if (sk !== signId) { signId = sk; if (sg) { signEl.innerHTML = `<div>${sg.boss ? glyph('a') + ' ' : ''}${rich(sg.text)}</div>`; UI.sign = { x: sg.x, y: sg.y }; } signEl.classList.toggle('on', !!sg && !!signEl.textContent.trim()); }
    if (UI.sign) { const c = S.cam, a = alpha ?? 1, z = c.zoom || 1, lx = (c.px ?? c.x) + (c.x - (c.px ?? c.x)) * a, ly = (c.py ?? c.y) + (c.y - (c.py ?? c.y)) * a; signEl.style.transform = `translate(${((UI.sign.x - lx) * z + 960).toFixed(1)}px,${((UI.sign.y - 150 - ly) * z + 540).toFixed(1)}px)`; }
  };

  UI.debug = function (n) {
    const d = G.store.data, back = () => title(); if (n !== 'title') { d.levels.forEach((l, i) => { l.done = i < 3; l.time = 131 + i * 40; l.unruffled = i === 0; l.swift = i === 1; l.letters = [true, i < 2, i === 0]; }); }
    if (n === 'map') return G.map(1); if (/^(intro|l\d|boss|end)/.test(n)) return G.story([n], () => G.title()); G.set('title');
    if (n === 'settings') settings(back); if (n === 'help') help(back); if (n === 'howto') howto(back); if (n === 'erase') show('erase', { back, on: {} }); if (n === 'pause') { G.state = 'pause'; pause('blur'); }
    if (n === 'results') G.set('results', { level: 0, name: NAMES[0], time: 148, par: 170, letters: [true, true, false], buttons: 43, deaths: 1, before: [false, false, false, false], after: [true, false, true, false], then: () => G.map(1) });
  };
})();
