/* EMBERLING — src/input.js
   One action layer for keyboard AND gamepad. Both work everywhere, menus
   included: every screen reads the same action names.

   Keyboard            Gamepad (standard mapping, e.g. 8BitDo Ultimate 2
                       over its USB receiver)
   Arrows / WASD       D-pad + left stick
   Space / Z / K       A  (button 0)  — jump, and confirm in menus
   X / J / Shift       X (2), Y (3), LB/RB (4/5), LT/RT — dash
   Esc / P             Start (9)      — pause
   Enter / Space       A (0) / Start  — confirm
   Esc / B / Backspace B (1) / Select — back
   M                   Select (8)     — mute
   R                                  — restart level
   F                                  — fullscreen
*/
(function (PL) {
  'use strict';

  var KEYS = Object.create(null);      // raw keydown state, by event.code
  var PREVENT = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1,
    Enter: 1, Backspace: 1, Tab: 1, KeyM: 1, KeyR: 1, KeyF: 1, KeyP: 1
  };

  var MAP = {
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    jump: ['Space', 'KeyZ', 'KeyK'],
    dash: ['KeyX', 'KeyJ', 'ShiftLeft', 'ShiftRight'],
    pause: ['Escape', 'KeyP'],
    confirm: ['Enter', 'Space', 'KeyZ'],
    back: ['Escape', 'KeyB', 'Backspace'],
    mute: ['KeyM'],
    restart: ['KeyR'],
    fullscreen: ['KeyF']
  };

  // standard-gamepad button indexes per action
  // standard Gamepad API indexes: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT,
  // 8 Select, 9 Start, 12-15 d-pad up/down/left/right
  var PAD = {
    jump: [0],
    dash: [2, 3, 4, 5, 6, 7],
    pause: [9],
    confirm: [0, 9],
    back: [1],
    mute: [8],
    up: [12], down: [13], left: [14], right: [15]
  };

  var ACTIONS = Object.keys(MAP);
  var cur = Object.create(null), prev = Object.create(null), rel = Object.create(null);
  for (var i = 0; i < ACTIONS.length; i++) { cur[ACTIONS[i]] = false; prev[ACTIONS[i]] = false; rel[ACTIONS[i]] = false; }

  var axisX = 0, axisY = 0, lastSource = 'key', pads = [], padName = '', padIndex = -1;
  var anyEver = false, listeners = [];
  var DEAD = 0.30;

  window.addEventListener('keydown', function (e) {
    if (e.repeat) { if (PREVENT[e.code]) e.preventDefault(); return; }
    KEYS[e.code] = true;
    if (PREVENT[e.code]) e.preventDefault();
    lastSource = 'key';
    gesture();
  });
  window.addEventListener('keyup', function (e) {
    KEYS[e.code] = false;
    if (PREVENT[e.code]) e.preventDefault();
  });
  window.addEventListener('blur', function () { for (var k in KEYS) KEYS[k] = false; });

  function onPad(e) {
    padIndex = e.gamepad && e.gamepad.index != null ? e.gamepad.index : -1;
    padName = (e.gamepad && e.gamepad.id) || 'gamepad';
    lastSource = 'pad';
    PL.input.hasPad = true;
    gesture();
  }
  window.addEventListener('gamepadconnected', onPad);
  window.addEventListener('gamepaddisconnected', function (e) {
    if (e.gamepad && e.gamepad.index === padIndex) { padIndex = -1; padName = ''; }
  });

  function gesture() {
    if (!anyEver) { anyEver = true; for (var i = 0; i < listeners.length; i++) { try { listeners[i](); } catch (e) { } } }
    else if (PL.audio && PL.audio.resume) PL.audio.resume();
  }

  function downKey(list) {
    for (var i = 0; i < list.length; i++) if (KEYS[list[i]]) return true;
    return false;
  }

  /** Read every gamepad each frame (polling, not events, so late joins work). */
  function pollPads() {
    pads.length = 0;
    var g = null;
    try { g = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { g = null; }
    if (!g) return null;
    var best = null;
    for (var i = 0; i < g.length; i++) {
      var p = g[i];
      if (!p || p.connected === false) continue;
      pads.push(p);
      if (!best) best = p;
      if (p.index === padIndex) best = p;
    }
    if (best && !PL.input.hasPad) PL.input.hasPad = true;
    return best;
  }

  var padPrev = Object.create(null);

  /** Call exactly once per frame, before reading input. */
  function poll() {
    var gp = pollPads();

    for (var i = 0; i < ACTIONS.length; i++) {
      var a = ACTIONS[i];
      prev[a] = cur[a];
      var v = downKey(MAP[a]);
      if (!v && gp && PAD[a]) {
        var bs = PAD[a];
        for (var b = 0; b < bs.length; b++) {
          var btn = gp.buttons[bs[b]];
          if (btn && (btn.pressed || (btn.value || 0) > 0.5)) { v = true; break; }
        }
      }
      cur[a] = v; rel[a] = prev[a] && !v;
    }

    // movement: d-pad buttons OR analog sticks
    var ax = 0, ay = 0;
    if (cur.left) ax -= 1;
    if (cur.right) ax += 1;
    if (cur.up) ay -= 1;
    if (cur.down) ay += 1;
    if (gp && gp.axes) {
      var sx = gp.axes[0] || 0, sy = gp.axes[1] || 0;
      if (Math.abs(sx) > DEAD) ax = sx > 0 ? 1 : -1;
      if (Math.abs(sy) > DEAD) ay = sy > 0 ? 1 : -1;
      var rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
      if (!ax && Math.abs(rx) > DEAD) ax = rx > 0 ? 1 : -1;
      if (!ay && Math.abs(ry) > DEAD) ay = ry > 0 ? 1 : -1;
      // some pads report the hat as extra axes instead of buttons 12-15
      if (gp.axes.length > 9) {
        var hx = gp.axes[9] || 0, hy = gp.axes[8] || 0;
        if (!ax && Math.abs(hx) > DEAD) ax = hx > 0 ? 1 : -1;
        if (!ay && Math.abs(hy) > DEAD) ay = hy > 0 ? 1 : -1;
      }
    }
    axisX = ax; axisY = ay;
    if ((ax || ay) && gp) lastSource = 'pad';

    if ((cur.left || cur.right || cur.jump || cur.dash || cur.confirm || cur.pause || cur.back) && gp) lastSource = 'pad';
  }

  function pressed(a) { return !!cur[a]; }
  function hit(a) { return !!cur[a] && !prev[a]; }
  function released(a) { return !!rel[a]; }
  /** true if any action or letter/digit key went down this frame */
  function anyHit() {
    for (var i = 0; i < ACTIONS.length; i++) if (hit(ACTIONS[i])) return true;
    return false;
  }

  /** Directional menu navigation: -1 / 0 / 1, edge-triggered. */
  function stepY() {
    if (hit('down')) return 1;
    if (hit('up')) return -1;
    return 0;
  }
  function stepX() {
    if (hit('right')) return 1;
    if (hit('left')) return -1;
    return 0;
  }

  PL.input = {
    poll: poll, down: pressed, hit: hit, released: released,
    axisX: function () { return axisX; },
    axisY: function () { return axisY; },
    stepY: stepY, stepX: stepX,
    anyHit: anyHit,
    anyEver: function () { return anyEver; },
    onFirstGesture: function (fn) { listeners.push(fn); },
    source: function () { return lastSource; },
    padName: function () { return padName; },
    padCount: function () { return pads.length; },
    hasPad: false,
    keys: KEYS
  };
})(window.EMBERLING = window.EMBERLING || {});
