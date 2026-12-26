// test/baseline.js — reproduce the reported bugs on the CURRENT code.
'use strict';
const { boot, makeKeyboard, makeGamepad } = require('./harness');

function step(env, n) { for (let i = 0; i < n; i++) env.NF.game.update(); }

function startFight(env) {
  const { NF } = env;
  const G = NF.game.G;
  G.p1Char = NF.ROSTER[0];
  G.p2Char = NF.ROSTER[1];
  NF.game.startMatch();
  for (let i = 0; i < 80; i++) NF.game.update();   // clear the intro
  G.p2.ai = null;                                   // deterministic: no AI
  return G;
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  [' + extra + ']' : '')); }
}

// ---------------- Bug 1: round clock runs while paused ----------------
function bug1() {
  console.log('\n[Bug 1] round clock while paused');
  const env = boot();
  const kb = makeKeyboard(env);
  const G = startFight(env);
  check('fight is active', G.phase === 'active', G.phase);
  const before = G.timerFloat;
  kb.down('Enter'); step(env, 1); kb.up('Enter');   // pause
  check('paused flag set', G.paused === true, String(G.paused));
  step(env, 60);                                      // one second paused
  const after = G.timerFloat;
  check('timer frozen while paused', Math.abs(after - before) < 0.001,
        'before=' + before.toFixed(3) + ' after=' + after.toFixed(3) + ' drift=' + (before - after).toFixed(3));
}

// ---------------- Bug 2: slow double-tap dashes ----------------
function bug2() {
  console.log('\n[Bug 2] slow double-tap should NOT dash');
  const env = boot();
  const kb = makeKeyboard(env);
  const G = startFight(env);
  const p1 = G.p1;

  // slow double tap: ~1s (60 frames) apart
  kb.down('KeyD'); step(env, 1); kb.up('KeyD');
  step(env, 56);
  kb.down('KeyD'); step(env, 1); kb.up('KeyD');
  check('slow double-tap does not dash', p1.dashT <= 0, 'dashT=' + p1.dashT);

  // fast double tap: a few frames apart -> SHOULD dash
  const env2 = boot();
  const kb2 = makeKeyboard(env2);
  const G2 = startFight(env2);
  const q1 = G2.p1;
  kb2.down('KeyD'); step(env2, 1); kb2.up('KeyD');
  step(env2, 3);
  kb2.down('KeyD'); step(env2, 1); kb2.up('KeyD');
  check('fast double-tap dashes', q1.dashT > 0, 'dashT=' + q1.dashT);
}

// ---------------- Bug 3: controller double-tap never dashes ----------------
function bug3() {
  console.log('\n[Bug 3] controller double-tap should dash');
  // D-pad
  const env = boot();
  const pad = makeGamepad(env);
  pad.connect();
  const G = startFight(env);
  const p1 = G.p1;
  // D-pad right = button 15
  pad.press(15); step(env, 1); pad.release(15);
  step(env, 3);
  pad.press(15); step(env, 1); pad.release(15);
  check('D-pad fast double-tap dashes', p1.dashT > 0, 'dashT=' + p1.dashT);

  // stick
  const env2 = boot();
  const pad2 = makeGamepad(env2);
  pad2.connect();
  const G2 = startFight(env2);
  const q1 = G2.p1;
  pad2.stick(1); step(env2, 1); pad2.stick(0);   // right
  step(env2, 3);
  pad2.stick(1); step(env2, 1); pad2.stick(0);
  check('stick fast double-tap dashes', q1.dashT > 0, 'dashT=' + q1.dashT);
}

bug1();
bug2();
bug3();

console.log('\n==== baseline: ' + pass + ' passed, ' + fail + ' failed ====');
process.exit(fail ? 1 : 0);