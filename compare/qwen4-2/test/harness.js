// test/harness.js — headless boot of NEON FURY with stubbed DOM/canvas/audio/gamepad.
// Loads the real game scripts from ../js and exposes helpers to simulate input
// (keyboard + synthetic gamepad) and to step the fixed-60Hz loop.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// ---------- canvas 2d context stub ----------
function makeCtx() {
  const grad = { addColorStop() {} };
  const ctx = {
    canvas: { width: 1280, height: 720 },
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {},
    fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    drawImage() {}, setTransform() {}, transform() {}, clip() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    createPattern() { return {}; },
    measureText() { return { width: 10 }; },
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
    putImageData() {},
  };
  return ctx;
}

// ---------- element stub ----------
function makeEl(id) {
  const el = {
    id,
    style: {},
    dataset: {},
    children: [],
    _classes: new Set(),
    _listeners: {},
    textContent: '',
    innerHTML: '',
    width: 0, height: 0,
    value: '',
    classList: {
      add: (c) => el._classes.add(c),
      remove: (c) => el._classes.delete(c),
      toggle: (c, force) => {
        const has = el._classes.has(c);
        const want = force === undefined ? !has : !!force;
        if (want) el._classes.add(c); else el._classes.delete(c);
        return want;
      },
      contains: (c) => el._classes.has(c),
    },
    appendChild(ch) { el.children.push(ch); return ch; },
    addEventListener(t, fn) { (el._listeners[t] = el._listeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatch(t, ev) { (el._listeners[t] || []).forEach(fn => fn(ev)); },
    getContext() { return makeCtx(); },
    querySelector() { return makeEl('q'); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; },
    focus() {}, blur() {}, click() {},
    setAttribute() {}, getAttribute() { return null; }, remove() {},
    contains() { return false; },
  };
  return el;
}

// ---------- build sandbox ----------
function boot() {
  const elements = {};
  const documentStub = {
    readyState: 'complete',
    hidden: false,
    hasFocus: () => true,
    getElementById(id) { if (!elements[id]) elements[id] = makeEl(id); return elements[id]; },
    createElement(tag) { return makeEl('dyn-' + tag); },
    querySelector() { return makeEl('q'); },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    body: makeEl('body'),
    documentElement: makeEl('html'),
  };

  const windowListeners = {};
  const sandbox = {
    console,
    performance: { now: () => Date.now() },
    Math, JSON, Date, Object, Array, Number, String, Boolean, Map, Set, Promise,
    Uint8ClampedArray, Float32Array, Int32Array, Uint32Array,
    parseInt, parseFloat, isNaN, isFinite,
    setTimeout: (fn) => { return 0; },   // neutralise deferred result screen in tests
    clearTimeout() {},
    setInterval: () => 0,                 // music loop off
    clearInterval() {},
    requestAnimationFrame: () => 0,
    document: documentStub,
    navigator: { getGamepads: () => gamepads, userAgent: 'node-test' },
    addEventListener(t, fn) { (windowListeners[t] = windowListeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatch(t, ev) { (windowListeners[t] || []).forEach(fn => fn(ev)); },
    AudioContext: undefined,
    webkitAudioContext: undefined,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  // synthetic gamepad registry
  const gamepads = [];
  sandbox.__gamepads = gamepads;

  const context = vm.createContext(sandbox);

  // load scripts in dependency order
  const files = ['audio.js', 'input.js', 'characters.js', 'fighter.js', 'effects.js', 'ai.js', 'game.js'];
  for (const f of files) {
    const code = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    vm.runInContext(code, context, { filename: f });
  }

  return { sandbox, NF: sandbox.NF, document: documentStub, elements };
}

// ---------- input simulation helpers ----------
function makeKeyboard(env) {
  const { sandbox } = env;
  return {
    down(code) { sandbox.dispatch('keydown', { code, preventDefault() {} }); },
    up(code) { sandbox.dispatch('keyup', { code, preventDefault() {} }); },
    tap(code) { this.down(code); },   // caller must up() then step
  };
}

// Synthetic gamepad: standard mapping. axes[0]=stick X, axes[1]=stick Y.
function makeGamepad(env, { connect = true } = {}) {
  const { sandbox } = env;
  const gp = {
    index: 0,
    id: 'synthetic-pad',
    connected: true,
    mapping: 'standard',
    axes: [0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  sandbox.__gamepads.length = 0;
  if (connect) sandbox.__gamepads.push(gp);
  return {
    gp,
    connect() { sandbox.__gamepads.length = 0; sandbox.__gamepads.push(gp); sandbox.dispatch('gamepadconnected', { gamepad: gp }); },
    disconnect() { sandbox.dispatch('gamepaddisconnected', {}); },
    press(idx) { gp.buttons[idx] = { pressed: true, touched: true, value: 1 }; },
    release(idx) { gp.buttons[idx] = { pressed: false, touched: false, value: 0 }; },
    stick(x) { gp.axes[0] = x; },
  };
}

module.exports = { boot, makeKeyboard, makeGamepad, makeCtx, makeEl, ROOT };