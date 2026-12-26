/* ============================================================
 * input.js — keyboard + Gamepad API (standard mapping).
 * Actions: left, right, up, down, jump(A), back(B), pause(Start).
 * Every action works for both devices everywhere, menus included.
 * ============================================================ */
"use strict";

const Input = (() => {
  const keys = Object.create(null);

  // logical actions
  const ACTIONS = ["left", "right", "up", "down", "jump", "back", "pause"];
  const state = {};      // held this frame
  const prev = {};       // held last frame
  ACTIONS.forEach(a => { state[a] = false; prev[a] = false; });

  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "up", KeyW: "up",
    ArrowDown: "down", KeyS: "down",
    KeyZ: "jump", Space: "jump", KeyK: "jump", Enter: "jump",
    KeyX: "back", Backspace: "back",
    Escape: "pause", KeyP: "pause",
  };

  // standard gamepad button indices (8BitDo Ultimate 2 in XInput/standard mode)
  const PAD = {
    btnA: 0, btnB: 1, btnStart: 9,
    up: 12, down: 13, left: 14, right: 15,
  };
  const STICK_DEAD = 0.45;

  let padConnected = false;
  let padId = "";

  window.addEventListener("keydown", (e) => {
    const a = KEYMAP[e.code];
    if (a) {
      keys[a] = true;
      e.preventDefault();
    }
    AudioSys.ensure(); // unlock audio on first input
  });
  window.addEventListener("keyup", (e) => {
    const a = KEYMAP[e.code];
    if (a) keys[a] = false;
  });
  window.addEventListener("blur", () => {
    ACTIONS.forEach(a => { keys[a] = false; });
  });

  window.addEventListener("gamepadconnected", (e) => {
    padConnected = true;
    padId = e.gamepad.id || "gamepad";
    hint();
  });
  window.addEventListener("gamepaddisconnected", () => {
    padConnected = false;
    padId = "";
    hint();
  });

  function hint() {
    const el = document.getElementById("padhint");
    if (!el) return;
    el.textContent = padConnected
      ? "🎮 controller: " + padId.slice(0, 60)
      : "keyboard: arrows/WASD move · Z/Space jump · X back · Esc/P pause — or plug in your controller";
  }

  function padButtons() {
    if (!padConnected || !navigator.getGamepads) return [];
    const pads = navigator.getGamepads();
    for (const p of pads) if (p && p.connected) return p.buttons;
    return [];
  }
  function padAxes() {
    if (!padConnected || !navigator.getGamepads) return [];
    const pads = navigator.getGamepads();
    for (const p of pads) if (p && p.connected) return p.axes;
    return [];
  }

  // Call once per frame BEFORE reading state.
  function update() {
    ACTIONS.forEach(a => { prev[a] = state[a]; });

    const btns = padButtons();
    const axes = padAxes();
    const held = (i) => btns[i] && btns[i].pressed;

    let gx = axes.length ? axes[0] : 0;
    let gy = axes.length ? axes[1] : 0;
    if (Math.abs(gx) < STICK_DEAD) gx = 0;
    if (Math.abs(gy) < STICK_DEAD) gy = 0;

    state.left  = !!keys.left  || gx < 0 || held(PAD.left);
    state.right = !!keys.right || gx > 0 || held(PAD.right);
    state.up    = !!keys.up    || gy < 0 || held(PAD.up);
    state.down  = !!keys.down  || gy > 0 || held(PAD.down);
    state.jump  = !!keys.jump  || held(PAD.btnA);
    state.back  = !!keys.back  || held(PAD.btnB);
    state.pause = !!keys.pause || held(PAD.btnStart);
  }

  function down(a)  { return state[a]; }
  function pressed(a) { return state[a] && !prev[a]; }
  function released(a) { return !state[a] && prev[a]; }

  // any input this frame (for menu confirm detection)
  function anyPressed() { return ACTIONS.some(pressed); }

  return { update, down, pressed, released, anyPressed, isPad: () => padConnected };
})();