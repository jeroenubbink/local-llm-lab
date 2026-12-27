/* OVERCLOCK — unified keyboard + gamepad input (Gamepad API, standard mapping).
   Designed for the 8BitDo Ultimate 2 Wireless over its USB receiver:
   D-pad + left stick move, A confirms, B goes back, Start pauses, RT/LB boost.
   But any "standard mapping" gamepad works. */
(function (OC) {
  'use strict';

  var KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm',
    Escape: 'back', Backspace: 'back',
    KeyP: 'pause',
    ShiftLeft: 'boost', ShiftRight: 'boost',
    KeyM: 'sound'
  };

  // standard-mapping button indices
  var BTN = {
    A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
    SELECT: 8, START: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15
  };

  var I = {
    moveDir: 'none',          // 'up' | 'down' | 'left' | 'right' | 'none'
    moveAnalog: { x: 0, y: 0 },
    padConnected: false,
    padName: '',
    _edges: {},               // action -> true this frame
    _keysHeld: {},
    _padHeld: {},
    _padIndex: -1,
    _stickPrev: { x: 0, y: 0 }
  };

  I.init = function () {
    window.addEventListener('keydown', function (e) {
      var a = KEYMAP[e.code];
      if (a) {
        if (['up', 'down', 'left', 'right', 'confirm', 'back', 'space'].indexOf(a) >= 0 ||
            e.code.indexOf('Arrow') === 0 || e.code === 'Space') e.preventDefault();
        if (!e.repeat) I._edge(a);
        I._keysHeld[a] = true;
      }
    });
    window.addEventListener('keyup', function (e) {
      var a = KEYMAP[e.code];
      if (a) I._keysHeld[a] = false;
    });
    window.addEventListener('gamepadconnected', function (e) {
      I._padIndex = e.gamepad.index;
      I.padConnected = true;
      I.padName = e.gamepad.id || 'gamepad';
    });
    window.addEventListener('gamepaddisconnected', function () {
      I._padIndex = -1;
      I.padConnected = false;
      I.padName = '';
    });
    // hot-plug before first "connected" event was seen
    window.addEventListener('focus', function () {
      var pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < pads.length; i++) {
        if (pads[i]) { I._padIndex = pads[i].index; I.padConnected = true; I.padName = pads[i].id || 'gamepad'; break; }
      }
    });
  };

  I._edge = function (a) { I._edges[a] = true; };

  I.pressed = function (a) { return !!I._edges[a]; };
  I.anyPressed = function () {
    for (var k in I._edges) if (I._edges[k]) return true;
    return false;
  };

  function dpadDir(pad) {
    if (pad.buttons[BTN.UP] && pad.buttons[BTN.UP].pressed) return 'up';
    if (pad.buttons[BTN.DOWN] && pad.buttons[BTN.DOWN].pressed) return 'down';
    if (pad.buttons[BTN.LEFT] && pad.buttons[BTN.LEFT].pressed) return 'left';
    if (pad.buttons[BTN.RIGHT] && pad.buttons[BTN.RIGHT].pressed) return 'right';
    return null;
  }

  I.update = function () {
    // keyboard movement (last held wins is fine for arcade)
    var kd = null;
    if (I._keysHeld.up) kd = 'up';
    else if (I._keysHeld.down) kd = 'down';
    else if (I._keysHeld.left) kd = 'left';
    else if (I._keysHeld.right) kd = 'right';
    if (kd) I.moveDir = kd;

    var pad = null;
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (I._padIndex >= 0 && pads[I._padIndex]) pad = pads[I._padIndex];
    else {
      I._padIndex = -1;
      for (var i = 0; i < pads.length; i++) {
        if (pads[i]) { pad = pads[i]; I._padIndex = pad.index; I.padName = pad.id || 'gamepad'; break; }
      }
    }
    I.padConnected = !!pad;

    var stick = { x: 0, y: 0 };
    if (pad) {
      var ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      var dz = 0.32;
      if (Math.sqrt(ax * ax + ay * ay) > dz) {
        stick.x = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 1 : -1) : 0;
        stick.y = Math.abs(ay) >= Math.abs(ax) ? (ay > 0 ? 1 : -1) : 0;
      }
      I.moveAnalog.x = Math.abs(ax) > dz ? ax : 0;
      I.moveAnalog.y = Math.abs(ay) > dz ? ay : 0;

      var btn = function (idx) { return pad.buttons[idx] && pad.buttons[idx].pressed; };
      var analog = function (idx) { return pad.buttons[idx] ? (pad.buttons[idx].value || 0) : 0; };

      // several physical buttons can share one action (RB and RT both boost), so
      // OR them together first: writing per entry lets an unpressed button clear
      // an action another button is holding.
      var map = [
        [BTN.A, 'confirm'], [BTN.B, 'back'], [BTN.START, 'pause'],
        [BTN.UP, 'up'], [BTN.DOWN, 'down'], [BTN.LEFT, 'left'], [BTN.RIGHT, 'right'],
        [BTN.LB, 'boost2'], [BTN.RB, 'boost2'], [BTN.RT, 'boost2'],
        [BTN.SELECT, 'select'], [BTN.X, 'select']
      ];
      var pressed = {};
      for (var b = 0; b < map.length; b++) {
        var idx = map[b][0], act = map[b][1];
        var isDown = idx === BTN.RT || idx === BTN.LT ? analog(idx) > 0.5 : btn(idx);
        if (isDown) pressed[act] = true;
      }
      var acts = ['confirm', 'back', 'pause', 'up', 'down', 'left', 'right', 'boost2', 'select'];
      for (var a = 0; a < acts.length; a++) {
        var act2 = acts[a], now = !!pressed[act2];
        if (now && !I._padHeld[act2]) I._edge(act2);
        I._padHeld[act2] = now;
      }
      I._padHeld['boost'] = I._padHeld['boost2'];

      var dd = dpadDir(pad);
      var sd = null;
      if (stick.x === 1) sd = 'right'; else if (stick.x === -1) sd = 'left';
      else if (stick.y === 1) sd = 'down'; else if (stick.y === -1) sd = 'up';
      var pd = dd || sd;
      if (pd) I.moveDir = pd;

      // stick-edge for menus
      var st2 = sd || dd;
      var prev = I._stickPrev.d;
      if (st2 && st2 !== prev) I._edge(st2);
      I._stickPrev.d = st2;
    } else {
      // pad vanished (unplugged / sleep) while a button was held: release it, or
      // a held boost or menu action would stick forever
      var clear = ['confirm', 'back', 'pause', 'up', 'down', 'left', 'right', 'boost2', 'select', 'boost'];
      for (var cc = 0; cc < clear.length; cc++) I._padHeld[clear[cc]] = false;
      I._stickPrev.d = null;
      I.moveAnalog.x = 0; I.moveAnalog.y = 0;
    }

    I.boostHeld = !!(I._keysHeld['boost'] || I._padHeld['boost']);
  };

  // call at end of frame: movement only "sticks" while held, else keeps last
  I.releaseMove = function () { /* movement is sticky like classic arcade */ };

  // call at end of frame: edges from keydown/gamepad are consumed by that frame's logic
  I.endFrame = function () { I._edges = {}; };

  // call after the first logic tick of a frame so held-button edges fire once, not per substep
  I.consumeEdges = function () { I._edges = {}; };

  I.rumble = function (strong, weak, ms) {
    try {
      var pads = navigator.getGamepads ? navigator.getGamepads() : [];
      var p = I._padIndex >= 0 ? pads[I._padIndex] : null;
      if (p && p.vibrationActuator && p.vibrationActuator.playEffect) {
        p.vibrationActuator.playEffect('dual-rumble', {
          duration: ms || 150, strongMagnitude: strong || 0.6, weakMagnitude: weak || 0.3
        });
      }
    } catch (e) { /* not supported, no problem */ }
  };

  OC.Input = I;
})(window.OC = window.OC || {});
