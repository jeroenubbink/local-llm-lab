/*
 * Headless input-mapping test. Loads the real js/input.js in a bare VM with a
 * fake navigator.getGamepads and checks the standard-mapping layout the 8BitDo
 * Ultimate 2 uses — including the traps where several physical buttons share
 * one action (LB/RB/RT all boost), a pad disappears mid-press, or a pad is
 * replugged. No browser needed:  node tools/input_check.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const buttons = (down) => Array.from({ length: 16 }, (_, i) => ({
  pressed: down.includes(i), touched: down.includes(i), value: down.includes(i) ? 1 : 0
}));
const padAt = (down, axes) => [{
  id: '8BitDo Ultimate 2 Wireless', index: 0, mapping: 'standard', connected: true,
  axes: axes || [0, 0, 0, 0], buttons: buttons(down)
}];

const win = {
  addEventListener() {}, removeEventListener() {}, OC: {},
  localStorage: { getItem() { return null; }, setItem() {} },
  performance: { now: () => Date.now() },
  document: { addEventListener() {}, hidden: false }
};
const nav = { getGamepads: () => [] };
const ctx = vm.createContext({ window: win, navigator: nav, performance: win.performance, console, Math, JSON, Object, Array, Date });
vm.runInContext(fs.readFileSync(ROOT + '/js/input.js', 'utf8'), ctx, { filename: 'input.js' });
const I = win.OC.Input;

const step = (down, axes) => { nav.getGamepads = () => (down === null ? [] : padAt(down, axes)); I.update(); };
const held = () => Object.entries(I._padHeld).filter(([, v]) => v).map(([k]) => k).sort().join(',');

const results = [];
const t = (label, ok, got) => {
  results.push({ label, ok: !!ok, got: got === undefined ? held() : String(got) });
};

step(null);
step([0]); t('A (0) confirms', I._padHeld.confirm === true);
step(null); step([1]); t('B (1) backs', I._padHeld.back === true);
step(null); step([9]); t('Start (9) pauses', I._padHeld.pause === true);
step(null); step([12]); t('d-pad up (12)', I._padHeld.up === true && I.moveDir === 'up');
step(null); step([13]); t('d-pad down (13)', I._padHeld.down === true && I.moveDir === 'down');
step(null); step([14]); t('d-pad left (14)', I._padHeld.left === true && I.moveDir === 'left');
step(null); step([15]); t('d-pad right (15)', I._padHeld.right === true && I.moveDir === 'right');
step(null);
step([0, 1]); t('A + B held together both register', I._padHeld.confirm && I._padHeld.back);
step(null);

// boost: any of LB / RB / RT, and RT through its analog value
step(null); step([4]); t('LB (4) boosts', I.boostHeld === true);
step(null); step([5]); t('RB (5) boosts', I.boostHeld === true);
step(null); step([7]); t('RT (7) boosts', I.boostHeld === true);
step(null);
nav.getGamepads = () => [{ id: 'pad', index: 0, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: buttons([7]).map((b, i) => (i === 7 ? { pressed: false, touched: true, value: 0.8 } : b)) }];
I.update(); t('RT half-pressed counts as boost', I.boostHeld === true, 'analog 0.8');
step(null); step([5, 7]); t('RB + RT together still boost', I.boostHeld === true);
step(null); t('releasing boost clears it', I.boostHeld === false);

// mute toggle buttons
step(null); step([2]); t('X (2) selects / mutes', I._padHeld.select === true);
step(null); step([8]); t('Select (8) selects / mutes', I._padHeld.select === true);

// analog stick, four directions and the dead zone
step(null); step([], [0, 1]); t('stick down', I.moveDir === 'down' && I.moveAnalog.y === 1);
step(null); step([], [0, -1]); t('stick up', I.moveDir === 'up' && I.moveAnalog.y === -1);
step(null); step([], [-1, 0]); t('stick left', I.moveDir === 'left' && I.moveAnalog.x === -1);
step(null); step([], [1, 0]); t('stick right', I.moveDir === 'right' && I.moveAnalog.x === 1);
step(null); step([], [0.2, 0.2]); t('stick inside dead zone is ignored', I.moveAnalog.x === 0 && I.moveAnalog.y === 0, `${I.moveAnalog.x},${I.moveAnalog.y}`);

// menu edges fire once per press, not once per frame
step(null); I.endFrame();
step([13]); const first = I._edges.down === true;
I.endFrame();          // the frame that saw the press consumes the edge
I.update();            // next frame, button still held
const second = I._edges.down !== true;
t('d-pad menu edge fires once, not per frame', first && second, `first=${first} repeat=${!second}`);
step(null);

// pad taken away while a button is held must not leave a stuck action
step([5]); step(null);
t('pad unplugged mid-boost releases it', I.boostHeld === false && held() === '', `${held()} boost=${I.boostHeld}`);
t('pad unplug clears the stuck-action flags', held() === '');

// replug
step([7]);
t('replugged pad is detected again', I.padConnected === true && I.boostHeld === true, `padConnected=${I.padConnected}`);
step(null);

// rumble must never throw on a pad without an actuator
let rumbleOk = true;
try { step([0]); I.rumble(0.5, 0.3, 100); I.rumble(); } catch (e) { rumbleOk = false; }
t('rumble is safe when unsupported', rumbleOk);

/* --- report --- */
const w = Math.max(...results.map((r) => r.label.length));
let bad = 0;
for (const r of results) {
  if (!r.ok) bad++;
  console.log(`  ${(r.ok ? 'ok  ' : 'FAIL')} ${r.label.padEnd(w)}  ${r.got}`);
}
console.log(bad ? `\n${bad} of ${results.length} input checks FAILED` : `\nall ${results.length} input checks pass`);
process.exitCode = bad ? 1 : 0;
