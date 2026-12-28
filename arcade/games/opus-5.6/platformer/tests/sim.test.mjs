// Headless tests of the platformer core. node platformer/tests/sim.test.mjs [fuzzSeconds=600] [name filter]
import { LS, inp, run, mini } from './load.mjs';
import { fight } from './bossbot.mjs';
const FUZZ = +(process.argv[2] || 600), only = process.argv[3]; let fails = 0, n = 0; const Ph = LS.Phys;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('   FAIL ' + msg); } }, near = (a, b, t, msg) => ok(Math.abs(a - b) <= t, `${msg}: ${(+a).toFixed(3)} is not ${b} +-${t}`);
const test = (name, f) => { if (only && !name.includes(only)) return; const b = fails, t = Date.now(); try { f(); } catch (e) { fails++; console.log('   THROWS ' + e.stack.split('\n').slice(0, 4).join('\n')); } console.log(`${fails === b ? 'ok  ' : 'FAIL'} ${name} (${Date.now() - t} ms)`); };
const sky = (k, w) => Array(k).fill(' '.repeat(w)), pad = (s, w) => s.padEnd(w), J = 120;
const flat = (w = 60, row = '  S') => mini([...sky(14, w), pad(row, w), '#'.repeat(w)]);
const start = (def, o) => { const S = LS.Sim.create(def, o); run(S, 0.2); return S; };

test('jump: 3.4 tiles high, about 6 far, gap of 4 comfortable, variable height', () => {
  const S = start(flat()); run(S, 0.8, { right: 1 }); const x0 = S.hero.x, y0 = S.hero.y; let top = y0; S.step(inp({ right: 1, a: 1 }, ['a'])); for (let i = 0; i < 300 && !S.hero.onGround; i++) { S.step(inp({ right: 1, a: 1 })); top = Math.min(top, S.hero.y); }
  near((y0 - top) / 64, 3.42, 0.1, 'height'); near((S.hero.x - x0) / 64, 6.1, 0.4, 'distance');
  const hs = [0, 6, 14, 24, 40].map((hold) => { const S = start(flat()); const y = S.hero.y; let t = y; for (let i = 0; i < 160; i++) { S.step(inp({ a: i < hold }, i === 0 ? ['a'] : [])); t = Math.min(t, S.hero.y); } return (y - t) / 64; }); ok(hs.every((h, i) => !i || h >= hs[i - 1] - 0.001) && hs[0] < 1.6 && hs[4] > 3.3, 'variable height ' + hs.map((h) => h.toFixed(2)));
  // gap of 4: how many different take-off moments work
  const w = 40, gap = mini([...sky(9, w), pad('  S', w), '##########    ' + '#'.repeat(w - 14)], {}); let good = 0; for (let k = 0; k < 40; k++) { const S = start(gap); let f = 0; for (let i = 0; i < 400; i++) { const go = S.hero.x > 640 - k * 6 - 20 && f === 0; if (go) f = 1; else if (f) f++; S.step(inp({ right: 1, a: f > 0 && f < 45 }, go ? ['a'] : [])); if (S.hero.x > 15 * 64) { good++; break; } if (S.phase !== 'play') break; } } ok(good >= 17, `gap of 4 works from ${good * 6} px of take-off room`); console.log(`     gap 4: ${good * 6} px take-off window (${(good * 6 / 512 * 1000).toFixed(0)} ms); heights ${hs.map((h) => h.toFixed(1)).join(' ')}`);
});
test('coyote time 0.1 s and jump buffer 0.13 s', () => {
  const def = mini([...sky(9, 40), pad('  S', 40), '#'.repeat(10) + ' '.repeat(30), ...sky(6, 40)]);
  for (const [wait, want] of [[0.05, true], [0.09, true], [0.14, false]]) { const S = start(def); while (S.hero.onGround) S.step(inp({ right: 1 })); run(S, wait - 1 / J, { right: 1 }); S.step(inp({ right: 1, a: 1 }, ['a'])); ok((S.hero.vy < -900) === want, `jump ${wait} s after the edge: ${want}`); }
  for (const [early, want] of [[0.05, true], [0.12, true], [0.2, false]]) { const S = start(flat()); S.hero.y -= 200; S.hero.onGround = false; let land = 0; const probe = start(flat()); probe.hero.y -= 200; probe.hero.onGround = false; while (!probe.hero.onGround) { probe.step(inp()); land++; } for (let i = 0; i < land - Math.round(early * J); i++) S.step(inp()); S.step(inp({ a: 0 }, ['a'])); let j = false; for (let i = 0; i < 40; i++) { S.step(inp()); if (S.hero.vy < -400) j = true; } ok(j === want, `press ${early} s before landing: ${want}`); }
});
test('corner correction: head 14 px, feet 12 px', () => {
  for (const off of [4, 10, 13]) { const S = start(mini([...sky(6, 30), pad('        ##', 30), ...sky(3, 30), pad('  S', 30), '#'.repeat(30)])); S.hero.x = S.hero.px = 8 * 64 - 17 + off; S.step(inp({ a: 1 }, ['a'])); let top = 1e9; for (let i = 0; i < 60; i++) { S.step(inp({ a: 1 })); top = Math.min(top, S.hero.y); } ok(top < 11 * 64 - 200, `head clips ${off} px: slides past (${top})`); }
  for (const deep of [4, 11]) { const S = start(mini([...sky(8, 30), pad('', 30), pad('  S       ', 10) + '#'.repeat(20), '#'.repeat(30)])); const h = S.hero; h.x = 10 * 64 - 19; h.y = 9 * 64 + deep - 3; h.vy = 200; h.vx = 512; h.onGround = false; run(S, 0.15, { right: 1 }); ok(h.x > 10 * 64 && h.y <= 9 * 64 + 1, `toes ${deep} px under the edge step up (${h.x | 0}, ${h.y})`); }
});
test('nothing tunnels: extreme speeds in every direction', () => {
  const box = mini(['#'.repeat(20), ...Array(12).fill('#' + ' '.repeat(18) + '#'), pad('#  S', 19) + '#', '#'.repeat(20)]);
  for (let k = 0; k < 400; k++) { const S = LS.Sim.create(box); const h = S.hero, a = k * 2.399, v = 3000 + (k % 40) * 5000; h.x = 200 + (k * 37) % 800; h.y = 200 + (k * 53) % 600; const m = Ph.move(S, h, (Math.cos(a) * v) / J, (Math.sin(a) * v) / J, { head: 14, foot: 12 }); void m; ok(h.x >= 64 + 17 - 0.02 && h.x <= 19 * 64 - 17 + 0.02 && h.y >= 64 + 62 - 0.02 && h.y <= 14 * 64 + 0.02, `v ${v | 0} at ${a.toFixed(1)}: ${h.x | 0},${h.y | 0}`); ok(!Ph.boxHits(S, h.x, h.y, h.w, h.h), 'ends inside a wall'); }
  const thin = mini([...sky(6, 20), pad('  S', 20), '='.repeat(20), ...sky(5, 20), '#'.repeat(20)]); const S = LS.Sim.create(thin), h = S.hero; h.y = 100; Ph.move(S, h, 0, 5000); ok(h.y === 7 * 64, 'a thin platform catches any fall: ' + h.y);
});
test('seams, walls, bounds and pits', () => {
  const S = start(flat(200)); let v = 0, bad = 0; for (let i = 0; i < 1200; i++) { S.step(inp({ right: 1 })); if (i > 60 && S.hero.vx < 511 && S.hero.x < 12000) bad++; v = S.hero.vx; } ok(!bad && v !== undefined, 'running over tile seams never slows down: ' + bad);
  ok(S.hero.x <= 200 * 64 - 17, 'right side is a wall'); run(S, 5, { left: 1 }); const L = start(flat()); run(L, 2, { left: 1 }); ok(L.hero.x >= 17, 'left side is a wall');
  const wall = start(mini([...sky(2, 30), ...Array(12).fill(' '.repeat(12) + '##' + ' '.repeat(16)), pad('  S', 12) + '##' + ' '.repeat(16), '#'.repeat(30)])); const h = wall.hero; h.x = 11 * 64 + 40; h.y = 300; h.onGround = false; let slow = 0; for (let i = 0; i < 40; i++) { wall.step(inp({ right: 1 })); if (i > 20 && h.vy < 500) slow++; } ok(!slow, 'pushing against a wall does not stall a fall');
  const pit = mini([...sky(8, 40), pad('  S', 40), '##########      ' + '#'.repeat(24)]); const P = start(pit); run(P, 3, { right: 1 }); ok(P.hero.hearts === 3 || P.hero.x > 0, 'pit costs a heart'); const Q = start(pit); let t = 0, seen = false; for (let i = 0; i < 400; i++) { const run_ = Q.hero.hearts === 4; Q.step(inp({ right: run_ })); if (Q.phase === 'respawn') { seen = true; t++; } } ok(seen && Q.hero.hearts === 3 && Q.phase === 'play' && Q.hero.onGround && t / J < 0.5, `back on safe ground within half a second (${(t / J).toFixed(2)})`); ok(Q.hero.x < 10 * 64, 'on the near side');
});
test('one-way platforms: jump through, stand, down + jump drops', () => {
  const S = start(mini([...sky(8, 20), pad('  ====', 20), ...sky(1, 20), pad('   S', 20), '#'.repeat(20)])); run(S, 0.7, { a: 1 }, ['a']); run(S, 0.4); ok(S.hero.onGround && S.hero.y === 8 * 64, 'lands on top after jumping through: ' + S.hero.y); S.step(inp({ down: 1, a: 1 }, ['a'])); run(S, 0.6, { down: 1 }); ok(S.hero.y === 11 * 64, 'dropped through: ' + S.hero.y);
});
test('glide falls slowly; wind carries an open umbrella, not a closed one', () => {
  const S = start(mini([...Array(30).fill(' '.repeat(60)), '#'.repeat(60)])); const h = S.hero; h.x = 600; h.y = 300; h.vy = 0; h.onGround = false; run(S, 0.2); S.step(inp({ a: 1, right: 1 }, ['a'])); run(S, 0.5, { a: 1, right: 1 }); near(h.vy, 135, 3, 'glide fall'); near(h.vx, 450, 5, 'glide run'); ok(h.state === 'glide' && h.umb === 1, 'state ' + h.state); run(S, 0.15); ok(h.vy > 400, 'closing it drops');
  const W = start(mini([...Array(30).fill(' '.repeat(60)), '#'.repeat(60)], { regions: [{ type: 'wind', x: 5, y: 2, w: 6, h: 27, ax: 0, ay: -5 }] })); const k = W.hero; k.x = 8 * 64; k.y = 1200; k.onGround = false; W.step(inp({ a: 1 }, ['a'])); run(W, 1, { a: 1 }); near(k.vy, -320, 5, 'updraft lifts'); W.step(inp()); run(W, 0.4); ok(k.vy > 300, 'closed umbrella falls in the updraft');
});
test('awning, net and stomp bounces', () => {
  const S = start(mini([...sky(12, 20), pad('  S', 20), pad('  AAA', 20), '#'.repeat(20)])); const h = S.hero; h.y = 600; h.onGround = false; let up = 0; for (let i = 0; i < 200; i++) { S.step(inp()); up = Math.min(up, h.vy); } ok(up < -1300, 'awning bounces: ' + up); ok(S.events.some((e) => e.t === 'bounce' && e.kind === 'awning'), 'event');
  for (const type of ['nipper', 'burr', 'gustling']) { const S = start(mini([...sky(8, 30), pad('   S', 30), '#'.repeat(30)], { ents: [{ type, x: 8, y: 8 }] })); const h = S.hero, e = S.ents.find((q) => q.type === type); let b = false; h.x = e.x + 24; h.y = e.y - 300; h.onGround = false; for (let i = 0; i < 90 && !b; i++) { h.x = e.x + 24; S.step(inp()); b = S.events.some((q) => q.t === 'bounce'); } ok(b && h.hearts === 4, type + ': an off-centre stomp bounces without damage'); }
  for (const type of ['nipper', 'burr']) { const S = start(mini([...sky(8, 30), pad('   S', 30), '#'.repeat(30)], { ents: [{ type, x: 5, y: 8 }] })); S.hero.face = 1; S.step(inp({ x: 1 }, ['x'])); run(S, 0.2); ok(S.ents.find((q) => q.type === type).dead, type + ' is swatted from two tiles away'); }
});
test('the umbrella opens by itself in a fall below the take-off height, never on hops or awnings', () => {
  const S = start(mini([...sky(3, 20), pad('  S', 20), '#####', ...sky(14, 20), '#'.repeat(20)])); let o = -1, i = 0; run(S, 0.1, { right: 1 }); S.step(inp({ right: 1, a: 1 }, ['a'])); while (!S.hero.onGround && i < 900) { S.step(inp({ right: 1, a: 1 })); i++; if (S.hero.umbOn && o < 0) o = S.hero.y; } ok(o > 4 * 64 + 60 && o < 4 * 64 + 260, 'opened at ' + o); ok(S.hero.hearts === 4, 'soft landing');
  for (const row of ['  S', '  AAAAS']) { const A = start(mini([...sky(12, 20), pad(row, 20), '#'.repeat(20)])); if (row.includes('A')) { A.hero.x = 260; A.hero.y = 400; A.hero.onGround = false; } let open = false; for (let k = 0; k < 900; k++) { A.step(inp({ a: k % 120 < 119 }, k % 120 === 0 && A.hero.onGround ? ['a'] : [])); open ||= A.hero.umbOn; } ok(!open, 'stays closed: ' + row); }
});
test('enemies telegraph: 0.5 s and more between the first sign and the first possible hit', () => {
  const S = start(mini([...sky(8, 30), pad('   S', 30), '#'.repeat(30)], { ents: [{ type: 'nipper', x: 8, y: 8 }] })); let w = 0, l = 0; for (let i = 0; i < 600 && !l; i++) { S.step(inp()); for (const e of S.events.splice(0)) { if (e.t === 'nipperWarn') w = w || i; if (e.t === 'nipperLunge') l = i; } } ok(w && l && l - w >= 58, `nipper ${(l - w) / J}`);
  const R = start(mini([...sky(8, 30), pad('   S', 30), '#'.repeat(30)], { ents: [{ type: 'rod', x: 3, y: 8, period: 3 }] })); w = l = 0; for (let i = 0; i < 900 && !l; i++) { R.step(inp()); for (const e of R.events.splice(0)) { if (e.t === 'lightningWarn') w = i; if (e.t === 'hurt') l = i; } } ok(w && l && l - w >= 118, `rod ${(l - w) / J}`);
});
test('swap: never inside a platform', () => {
  let bad = 0, thr = 0; for (let k = 0; k < 600; k++) { const S = start(mini([...sky(3, 20), pad('   BBBUUU BU B', 20), pad('  S BUBU  BUU', 20), pad('   UBBU  BU BU', 20), pad('', 20), '#'.repeat(20)])); const h = S.hero; S.swap = k & 1; h.x = 180 + (k * 71) % 700; h.y = 210 + (k * 29) % 260; if (Ph.boxHits(S, h.x, h.y, h.w, h.h)) continue; thr++; h.vy = (k % 7) * 150 - 450; h.vx = ((k % 5) - 2) * 200; S.ring({ x: 0, y: 0 }); if (Ph.boxHits(S, h.x, h.y, h.w, h.h)) bad++; for (let i = 0; i < 90; i++) { S.step(inp({ right: k % 3 === 0, left: k % 3 === 1 })); if (S.phase === 'play' && Ph.boxHits(S, h.x, h.y, h.w, h.h)) { bad++; break; } } } ok(thr > 100 && !bad, `${bad} of ${thr} swaps ended inside a platform`);
});
test('water: swim, stroke, float, jump out, air', () => {
  const w = mini([...sky(4, 30), pad('  S', 30), '#####' + '~'.repeat(20) + '#####', ...Array(9).fill('#####' + '~'.repeat(20) + '#####'), '#'.repeat(30)]); const S = start(w), h = S.hero; h.x = 12 * 64; h.y = 300; h.onGround = false; run(S, 3.5); ok(h.inWater && !h.submerged && Math.abs(h.vy) < 30, `floats with the head out (${h.y | 0}, v ${h.vy | 0})`); S.step(inp({ a: 1 }, ['a'])); let top = h.y; for (let i = 0; i < 90; i++) { S.step(inp({ a: 1, left: 1 })); top = Math.min(top, h.y); } ok(top < 5 * 64 - 100, 'jumps out of the water: ' + top);
  const D = start(w), d = D.hero; d.x = 12 * 64; d.y = 600; d.onGround = false; run(D, 0.6, { down: 1 }); near(d.vy, 340, 12, 'swims down'); run(D, 0.5, { right: 1 }); near(d.vx, 340, 12, 'swims right'); run(D, 0.02); D.step(inp({ left: 1, a: 1 }, ['a'])); ok(d.vx < -500, 'stroke ' + d.vx); d.air = 1; let secs = 0; while (d.hearts === 4 && secs < 40) { run(D, 0.1, { down: 1 }); secs += 0.1; } ok(secs > 22 && secs < 27, `first heart lost after ${secs.toFixed(1)} s without air`); ok(D.events.some((e) => e.t === 'airLow'), 'warned');
  const B = start({ ...w, ents: [{ type: 'airbell', x: 12, y: 10 }] }), b = B.hero; b.x = 12 * 64 + 32; b.y = 10 * 64 + 60; b.air = 0.2; run(B, 0.6); ok(b.air === 1, 'an air bell fills the lungs');
});
test('movers carry, crumble falls and returns, lever opens the gate', () => {
  const S = start(mini([...sky(10, 40), pad('    S', 40), ...sky(3, 40), '#'.repeat(4) + ' '.repeat(36)], { ents: [{ type: 'mover', x: 3, y: 11, w: 3, path: [[3, 11], [14, 6]], speed: 3 }] })); const h = S.hero, m = S.ents.find((e) => e.type === 'mover'); run(S, 0.5); let off = 0; for (let i = 0; i < 1400; i++) { S.step(inp()); if (Math.abs(h.y - m.y) > 0.6 || !h.onGround) off++; } ok(!off, `stays on a mover (${off} steps off)`); S.step(inp({ a: 1 }, ['a'])); ok(h.vy < -900, 'jumps off it');
  const C = start(mini([...sky(6, 20), pad('   S', 20), ...sky(4, 20), '#'.repeat(20)], { ents: [{ type: 'crumble', x: 3, y: 7, w: 2 }] })); run(C, 0.3); ok(C.hero.onGround && C.hero.y === 7 * 64, 'stands on it'); run(C, 0.9); ok(C.hero.y > 7 * 64, 'it falls'); run(C, 3); ok(C.ents[0].state === 'idle', 'it is back: ' + C.ents[0].state);
  const G = start(mini([...sky(8, 30), pad('   S', 30), '#'.repeat(30)], { ents: [{ type: 'lever', x: 5, y: 8, opens: 'g' }, { type: 'gate', x: 9, y: 8, id: 'g', h: 9 }] })); run(G, 1.5, { right: 1 }); ok(G.hero.x < 9 * 64, 'closed gate stops'); G.hero.x = 260; G.hero.face = 1; G.step(inp({ x: 1 }, ['x'])); run(G, 1.4); run(G, 1, { right: 1 }); ok(G.hero.x > 10 * 64, 'open gate lets through');
});
test('knocked out: back at the postbox with full hearts in under a second, things stay collected', () => {
  const S = start(mini([...sky(8, 40), pad('  S  C  o L     n', 40), '#'.repeat(40)])); run(S, 1.3, { right: 1 }); ok(S.checkpoint === 0 && S.buttons === 1 && S.letters[0], 'postbox, button and letter'); const h = S.hero; h.hearts = 1; h.inv = 0; LS.Hero.hurt(S, h.x + 10, 'nipper'); ok(S.phase === 'dead', 'dead'); let t = 0; while (S.phase !== 'play' && t < 400) { S.step(inp()); t++; } ok(t / J < 1, `back in ${(t / J).toFixed(2)} s`); ok(h.hearts === 4 && Math.abs(h.x - (5 * 64 + 32)) < 2 && S.letters[0] && S.buttons === 1 && S.deaths === 1, 'state kept');
});
test('camera: no jitter at constant speed, Pim always in view', () => {
  const S = start(flat(300)); run(S, 2, { right: 1 }); let worst = 0, p = [], out = 0; for (let i = 0; i < 1200; i++) { S.step(inp({ right: 1 })); p.push(S.cam.x); if (p.length > 2) worst = Math.max(worst, Math.abs(p.at(-1) - 2 * p.at(-2) + p.at(-3))); } ok(worst < 0.05, 'second difference ' + worst.toFixed(4)); ok(S.cam.x - S.hero.x > 120, `looks ahead ${(S.cam.x - S.hero.x) | 0} px`);
  const H = start(flat(300)); let vmax = 0, last = H.cam.y; for (let i = 0; i < 900; i++) { H.step(inp({ right: 1, a: i % 100 < 40 }, i % 100 === 0 ? ['a'] : [])); vmax = Math.max(vmax, Math.abs(H.cam.y - last)); last = H.cam.y; if (H.hero.y > H.cam.y + 540 || H.hero.y - 62 < H.cam.y - 540) out++; } ok(vmax < 0.6 && !out, `hopping does not pump the view (${vmax.toFixed(2)} px a step)`);
});
test('same seed and input give the same world', () => { const go = () => { const S = LS.Sim.create(LS.TestLevel, { seed: 3 }), r = rnd(5); for (let i = 0; i < 6000; i++) S.step(monkey(r, i, S)); return JSON.stringify([S.hero.x, S.hero.y, S.buttons, S.time, S.ents.map((e) => [e.x, e.y, e.state])]); }; ok(go() === go(), 'deterministic'); });
test('boss: every phase beatable, also with other seeds', () => { if (!LS.Levels[3]) return; for (let s = 1; s <= 5; s++) { const r = fight(3, { seed: s }, 200); ok(r.won, `seed ${s} lost`); ok(r.hurts <= 2, `seed ${s}: ${r.hurts} hits taken by a careful player`); } });

function rnd(a) { return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
function monkey(r, i, S) { // presses things like an excited child, mostly to the right
  const m = (S.mk = S.mk || { h: {}, t: 0 }); const pr = []; if (m.t-- <= 0) { m.t = 6 + r() * 50; const q = r(); m.h = { right: q < 0.55, left: q > 0.7 && q < 0.95, up: r() < 0.15, down: r() < 0.15 }; } if (r() < 0.03) { pr.push('a'); m.a = 4 + r() * 90; } if (r() < 0.012) pr.push('x'); m.a = Math.max(0, (m.a || 0) - 1); return inp({ ...m.h, a: m.a > 0 }, pr);
}
test(`fuzz: ${FUZZ} s of random play on every level`, () => {
  const all = [['test', LS.TestLevel], ...[0, 1, 2, 3].filter((i) => LS.Levels[i]).map((i) => [i + 1, i])];
  for (const [name, lv] of all) {
    const cps = LS.Sim.create(lv).level.checkpoints.length, runs = cps + 1, per = Math.round((FUZZ * J) / runs); let died = 0, stuck = 0, far = 0, resp = 0;
    for (let c = -1; c < cps; c++) {
      const S = LS.Sim.create(lv, { checkpoint: c, seed: c + 9 }), r = rnd(c * 77 + 13), h = S.hero; let still = 0, lx = h.x, ly = h.y;
      for (let i = 0; i < per; i++) {
        const was = S.phase; S.step(monkey(r, i, S)); S.events.length = 0;
        if (![h.x, h.y, h.vx, h.vy, S.cam.x, S.cam.y, S.cam.zoom].every(Number.isFinite)) { ok(false, `level ${name} cp ${c}: NaN at step ${i}`); break; }
        if (h.x < 0 || h.x > S.level.pw || h.y > S.level.ph + 200) { ok(false, `level ${name} cp ${c}: out of bounds ${h.x | 0},${h.y | 0}`); break; }
        if (S.phase === 'play' && Ph.boxHits(S, h.x, h.y, h.w, h.h)) { ok(false, `level ${name} cp ${c}: inside a wall at ${(h.x / 64).toFixed(2)},${(h.y / 64).toFixed(2)} step ${i} ${h.state}`); break; }
        if (was !== 'play' && S.phase === 'play') { resp++; if (Ph.hazardHit(S, h.x, h.y, h.w, h.h, 0, 0)) ok(false, `level ${name}: respawn on thorns ${h.x / 64},${h.y / 64}`); if (!Ph.groundUnder(S, h.x, h.y + 0.5, h.w) && !S.isWater(h.x, h.y - 10) && !Ph.solidAt(S, h.x, h.y + 40)) ok(false, `level ${name}: respawn in the air ${(h.x / 64).toFixed(1)},${(h.y / 64).toFixed(1)}`); }
        if (S.phase === 'play' && (h.y - 62 > S.cam.y + 540 / S.cam.zoom || h.y < S.cam.y - 540 / S.cam.zoom - 80 || Math.abs(h.x - S.cam.x) > 960 / S.cam.zoom) && h.y < S.level.ph) far++;
        if (S.phase === 'exit') { S.phase = 'play'; h.x = S.level.start.x; h.y = S.level.start.y; }
        if (i % 2400 === 0) { if (Math.abs(h.x - lx) < 2 && Math.abs(h.y - ly) < 2) still++; else still = 0; lx = h.x; ly = h.y; if (still > 3) { stuck++; ok(false, `level ${name}: stuck at ${(h.x / 64).toFixed(1)},${(h.y / 64).toFixed(1)}`); break; } }
      }
      died += S.deaths;
    }
    ok(!far, `level ${name}: Pim out of view for ${far} steps`); console.log(`     level ${name}: ${runs} starts, ${died} knock-outs, ${resp} respawns, stuck ${stuck}`);
  }
});
console.log(fails ? `${fails} of ${n} checks FAILED` : `all ${n} checks passed`); process.exit(fails ? 1 : 0);
