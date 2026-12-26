// test/regress.js — confirm the fixes hold at the boundary and core mechanics still work.
'use strict';
const { boot, makeKeyboard, makeGamepad } = require('./harness');

function step(env, n) { for (let i = 0; i < n; i++) env.NF.game.update(); }

function startFight(env) {
  const { NF } = env;
  const G = NF.game.G;
  G.p1Char = NF.ROSTER[0];
  G.p2Char = NF.ROSTER[1];
  NF.game.startMatch();
  for (let i = 0; i < 80; i++) NF.game.update();
  G.p2.ai = null;
  return G;
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  [' + extra + ']' : '')); }
}

// gap between the two tap detections = N+1 when we do: down, step(1)[tap1], up, step(N), down, step(1)[tap2], up
function tapGapDashes(N) {
  const env = boot(); const kb = makeKeyboard(env);
  const G = startFight(env);
  const p1 = G.p1;
  kb.down('KeyD'); step(env, 1); kb.up('KeyD');
  step(env, N);
  kb.down('KeyD'); step(env, 1); kb.up('KeyD');
  return p1.dashT > 0;
}

console.log('\n[Dash window boundary]');
check('gap=14 dashes',  tapGapDashes(13) === true);
check('gap=15 no dash', tapGapDashes(14) === false);
check('gap=2 dashes',   tapGapDashes(1) === true);
check('gap=40 no dash', tapGapDashes(39) === false);

console.log('\n[Alternating / single taps]');
{
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env); const p1 = G.p1;
  kb.down('KeyD'); step(env,1); kb.up('KeyD');      // right
  step(env,2);
  kb.down('KeyA'); step(env,1); kb.up('KeyA');      // left (different dir)
  step(env,2);
  kb.down('KeyD'); step(env,1); kb.up('KeyD');      // right again -> should NOT dash (alternating)
  check('alternating R/L/R does not dash', p1.dashT <= 0, 'dashT=' + p1.dashT);
}
{
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env); const p1 = G.p1;
  kb.down('KeyD'); step(env,30); kb.up('KeyD');     // single tap, wait
  check('single tap does not dash', p1.dashT <= 0, 'dashT=' + p1.dashT);
}

console.log('\n[Core mechanics]');
{
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env);
  const p1 = G.p1, p2 = G.p2;
  p1.x = 600; p2.x = 660; p1.facing = 1; p2.facing = -1;
  const hp0 = p2.hp;
  kb.down('KeyJ'); step(env, 10); kb.up('KeyJ');    // punch
  check('punch lands (hp drops)', p2.hp < hp0, 'hp0=' + hp0 + ' hp=' + p2.hp);
  check('punch deals 6*dmg*power', Math.abs((hp0 - p2.hp) - 6 * 1.0 * 1.0) < 0.001, 'dealt=' + (hp0 - p2.hp));
}
{
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env);
  const p1 = G.p1, p2 = G.p2;
  p1.x = 600; p2.x = 665; p1.facing = 1; p2.facing = -1;
  const hp0 = p2.hp;
  kb.down('KeyK'); step(env, 14); kb.up('KeyK');    // kick (startup 7)
  check('kick lands (hp drops)', p2.hp < hp0, 'hp0=' + hp0 + ' hp=' + p2.hp);
  check('kick deals 11 base', Math.abs((hp0 - p2.hp) - 11) < 0.001, 'dealt=' + (hp0 - p2.hp));
}
{
  // block reduces damage to chip (punch chip=0)
  const env = boot(); const G = startFight(env);
  const p1 = G.p1, p2 = G.p2;
  p1.x = 600; p2.x = 660; p1.facing = 1; p2.facing = -1;
  p2.blocking = true; p2.onGround = true;
  const hp0 = p2.hp;
  const res = p2.takeHit(env.NF.ATTACKS.punch, 1, p1);
  check('block returns blocked', res === 'blocked', res);
  check('block negates punch damage (chip 0)', p2.hp === hp0, 'hp0=' + hp0 + ' hp=' + p2.hp);
  check('block sets blockstun', p2.blockstun === 5, 'blockstun=' + p2.blockstun);
}
{
  // unblocked hit does full damage + hitstun
  const env = boot(); const G = startFight(env);
  const p1 = G.p1, p2 = G.p2;
  p1.x = 600; p2.x = 660; p1.facing = 1; p2.facing = -1;
  const hp0 = p2.hp;
  const res = p2.takeHit(env.NF.ATTACKS.punch, 1, p1);
  check('clean hit returns hit', res === 'hit', res);
  check('clean hit sets hitstun', p2.hitstun === 18, 'hitstun=' + p2.hitstun);
  check('clean hit deals damage', p2.hp < hp0, 'hp=' + p2.hp);
}
{
  // jump
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env);
  const p1 = G.p1;
  kb.down('KeyW'); step(env, 3); kb.up('KeyW');
  check('jump leaves ground', p1.onGround === false, 'onGround=' + p1.onGround);
}
{
  // walk changes x
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env);
  const p1 = G.p1;
  const x0 = p1.x;
  kb.down('KeyD'); step(env, 20); kb.up('KeyD');
  check('walk moves fighter', p1.x > x0 + 5, 'x0=' + x0 + ' x=' + p1.x);
}
{
  // special consumes meter and lands
  const env = boot(); const kb = makeKeyboard(env); const G = startFight(env);
  const p1 = G.p1, p2 = G.p2;
  p1.x = 600; p2.x = 700; p1.facing = 1; p2.facing = -1;
  p1.meter = 100;
  const hp0 = p2.hp;
  kb.down('KeyL'); step(env, 24); kb.up('KeyL');
  check('special consumes meter', p1.meter === 0, 'meter=' + p1.meter);
  check('special lands big damage', p2.hp < hp0 - 15, 'hp0=' + hp0 + ' hp=' + p2.hp);
}

console.log('\n==== regress: ' + pass + ' passed, ' + fail + ' failed ====');
process.exit(fail ? 1 : 0);