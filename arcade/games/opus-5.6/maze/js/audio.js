/* ==ENGINE== synth engine, identical in both games (tools/loudness.mjs --sync copies it from maze/js/audio.js to platformer/js/audio.js).
   Every instrument note is calculated once, sample by sample, in a worker (function DSP) and then played as a buffer: rich
   instruments, few live audio nodes, no crackles. Scores are compiled to event lists; a look-ahead scheduler plays them. */
(function (root) {
  'use strict';

  /* ---------------- DSP: self-contained (its source text is also run inside the worker) ---------------- */
  function DSP() {
    const TAU = Math.PI * 2, D = {}, A = (D.inst = {});
    let seed = 12345;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, nz = () => rnd() * 2 - 1;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const F = (n) => new Float32Array(Math.max(1, Math.floor(n)));
    const fade = (x, sr, a = 0.0012, r = 0.03) => { const n = x.length, i1 = Math.floor(a * sr), i2 = Math.floor(r * sr); for (let i = 0; i < i1 && i < n; i++) x[i] *= i / i1; for (let i = 0; i < i2 && i < n; i++) x[n - 1 - i] *= i / i2; return x; };
    // state variable filter, cutoff may be a function of time in seconds. mode: 0 low, 1 band, 2 high
    const svf = (x, sr, fc, q, mode) => {
      const y = F(x.length); let ic1 = 0, ic2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q, dyn = typeof fc === 'function';
      const set = (f) => { g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; };
      if (!dyn) set(fc);
      for (let i = 0; i < x.length; i++) { if (dyn && !(i & 15)) set(fc(i / sr)); const v3 = x[i] - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3; ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2; y[i] = mode === 0 ? v2 : mode === 1 ? v1 * k : x[i] - k * v1 - v2; }
      return y;
    };
    const noise = (n) => { const x = F(n); for (let i = 0; i < x.length; i++) x[i] = nz(); return x; };
    const env = (x, sr, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / sr); return x; };
    const add = (a, b, g = 1, off = 0) => { for (let i = 0; i < b.length && i + off < a.length; i++) if (i + off >= 0) a[i + off] += b[i] * g; return a; };
    // sum of decaying sines: parts = [freq, amp, t60, phase?]
    const modal = (dur, sr, parts, out) => {
      out = out || F(dur * sr); const N = out.length;
      for (const [f, a, t, ph] of parts) { if (f > sr * 0.45 || !a) continue; const w = TAU * f / sr, r = Math.pow(0.001, 1 / (t * sr)), c = 2 * r * Math.cos(w), r2 = r * r, p = ph || 0; let y1 = a * Math.sin(p - w) / r, y2 = a * Math.sin(p - 2 * w) / r2; for (let i = 0; i < N; i++) { const y = c * y1 - r2 * y2; out[i] += y; y2 = y1; y1 = y; } }
      return out;
    };
    // sine with time-varying frequency
    const sweep = (dur, sr, ff, af) => { const x = F(dur * sr); let p = 0; for (let i = 0; i < x.length; i++) { const t = i / sr; p += TAU * ff(t) / sr; x[i] = Math.sin(p) * af(t); } return x; };
    // level every sound alike: loudest 50 ms window (with a gentle ear weighting) at target, peak capped
    const norm = (ch, sr, target = 0.17, cap = 0.92) => {
      const w = Math.floor(0.05 * sr); let best = 0, pk = 0;
      for (const x of ch) { let lp = 0, s = 0, n = 0; const k = 1 - Math.exp(-TAU * 160 / sr); for (let i = 0; i < x.length; i++) { lp += k * (x[i] - lp); const h = x[i] - lp * 0.65; s += h * h; if (++n === w) { best = Math.max(best, s / w); s = n = 0; } const a = Math.abs(x[i]); if (a > pk) pk = a; } if (n > w / 3) best = Math.max(best, s / w); }
      const g = Math.min(target / Math.sqrt(best + 1e-12), cap / (pk + 1e-9)); for (const x of ch) for (let i = 0; i < x.length; i++) x[i] *= g; return ch;
    };
    /* plucked string: extended Karplus-Strong. The string starts as a real pluck shape (harmonics by pluck position), not noise */
    const pluck = (m, sr, o) => {
      const f = mtof(m), P = sr / f, S = o.S, N = Math.floor(o.dur * sr), out = F(N); let L = Math.floor(P - S - 0.1), fr = P - S - L; if (fr >= 1.1) { L++; fr--; }
      const C = (1 - fr) / (1 + fr), g = Math.pow(0.001, 1 / (f * o.t60)), d = F(L), H = Math.min(Math.floor(sr * 0.42 / f), o.maxH || 70);
      for (let h = 1; h <= H; h++) { const a = Math.sin(Math.PI * h * o.beta) * Math.pow(h, -(o.pw || 1)) * Math.exp(-h * f / o.fc), ph = rnd() * TAU * (o.rand ?? 0.6); for (let i = 0; i < L; i++) d[i] += a * Math.sin(TAU * h * i / P + ph); }
      let i = 0, prev = 0, ax = 0, ay = 0;
      for (let n = 0; n < N; n++) { const y = d[i], lp = (1 - S) * y + S * prev; prev = y; const ap = C * lp + ax - C * ay; ax = lp; ay = ap; d[i] = ap * g; out[n] = y; if (++i >= L) i = 0; }
      if (o.click) { const c = svf(env(noise(0.02 * sr), sr, (t) => Math.exp(-t / 0.003)), sr, o.clickF || 2500, 0.9, 1); add(out, c, o.click); }
      if (o.body) { const src = out.slice(); for (const [bf, bq, bg] of o.body) add(out, svf(src, sr, bf, bq, 1), bg); }
      return [fade(out, sr, 0.001, 0.12)];
    };
    /* sustained sounds: band-limited wavetables, several detuned players, vibrato, drift, breath; looped with a crossfade */
    const table = (f, sr, amps) => { const T = 2048, t = F(T + 1), H = Math.min(Math.floor(sr * 0.44 / f), 90); let pw = 0; for (let h = 1; h <= H; h++) { const a = amps(h, h * f); if (Math.abs(a) < 1e-4) continue; pw += a * a; const ph = h * h * 0.7; for (let i = 0; i < T; i++) t[i] += a * Math.sin(TAU * h * i / T + ph); } const g = 1 / Math.sqrt(pw + 1e-9); for (let i = 0; i < T; i++) t[i] *= g; t[T] = t[0]; return t; };
    const ens = (m, sr, o) => {
      const f = mtof(m), LEN = o.len || 3.6, le = Math.floor(LEN * sr), X = Math.floor(0.7 * sr), ls = Math.floor((o.ls || 1.2) * sr), st = o.v.length > 1, L = F(le), R = st ? F(le) : null, T = 2048;
      const dark = table(f, sr, o.dark || o.amps), bright = table(f, sr, o.amps), bt = o.bt || 0.15, b0 = o.dark ? (o.b0 ?? 0) : 1;
      for (const [cents, pan, gain] of o.v) {
        let p = rnd() * T; const r1 = 0.25 + rnd() * 0.5, p1 = rnd() * TAU, r2 = (o.vr || 5.2) * (0.96 + rnd() * 0.08), p2 = rnd() * TAU, base = f * Math.pow(2, cents / 1200) * T / sr, gl = Math.cos((pan + 1) * Math.PI / 4) * gain, gr = Math.sin((pan + 1) * Math.PI / 4) * gain; let inc = base, tr = 1;
        for (let i = 0; i < le; i++) {
          if (!(i & 31)) { const t = i / sr, vv = o.vib ? o.vib * clamp((t - (o.vd ?? 0.25)) / 0.5, 0, 1) * Math.sin(TAU * r2 * t + p2) : 0, sc = o.scoop ? -o.scoop * Math.exp(-t / 0.05) : 0; inc = base * (1 + (vv + sc + (o.drift || 0) * Math.sin(TAU * r1 * t + p1)) * 0.0005778); tr = o.trem ? 1 + o.trem * clamp((t - 0.3) / 0.5, 0, 1) * Math.sin(TAU * r2 * t + p2 + 0.6) : 1; }
          p += inc; if (p >= T) p -= T; const j = p | 0, fr = p - j, b = b0 + (1 - b0) * (1 - Math.exp(-i / (bt * sr))); let y = bright[j] + (bright[j + 1] - bright[j]) * fr; if (b < 0.995) y = y * b + (dark[j] + (dark[j + 1] - dark[j]) * fr) * (1 - b); y *= tr; if (st) { L[i] += y * gl; R[i] += y * gr; } else L[i] += y * gain;
        }
      }
      if (o.breath) { const n = svf(noise(le), sr, clamp(f * (o.bf || 2), 300, 7000), o.bq || 1.2, 1), n2 = env(svf(noise(le), sr, clamp(f * 3, 800, 8000), 0.8, 1), sr, (t) => Math.exp(-t / 0.05)); add(L, n, o.breath); add(L, n2, o.breath * (o.chiff || 2)); if (R) { add(R, n, o.breath); add(R, n2, o.breath * 2); } }
      const ch = st ? [L, R] : [L]; norm(ch, sr, 0.16);
      // loop point: slide the start within one period to where the waves line up best, then crossfade
      let l0 = ls, bestC = -1e9; const P = Math.ceil(sr / f), few = o.v.length <= 3;
      if (few) for (let s0 = ls; s0 < ls + P; s0++) { let c = 0; for (let i = 0; i < X; i += 7) c += L[le - X + i] * L[s0 - X + i]; if (c > bestC) { bestC = c; l0 = s0; } }
      for (const x of ch) for (let i = 0; i < X; i++) { const a = i / X, c = few ? 1 - a : Math.cos(a * Math.PI / 2), s = few ? a : Math.sin(a * Math.PI / 2); x[le - X + i] = x[le - X + i] * c + x[l0 - X + i] * s; }
      return { ch, loop: [l0 / sr, le / sr] };
    };
    const form = (f, fs) => { let s = 0.02; for (const [c, w, g] of fs) { const d = (f - c) / w; s += g * Math.exp(-d * d); } return s; };
    const sp5 = [[-11, -0.8, 0.8], [-5, -0.35, 0.9], [0, 0, 1], [6, 0.4, 0.9], [12, 0.85, 0.8]], sp7 = [[-13, -0.9, 0.7], [-8, 0.5, 0.8], [-3, -0.4, 0.9], [1, 0.1, 1], [4, 0.6, 0.9], [9, -0.65, 0.8], [14, 0.9, 0.7]];

    /* instruments: (midi, samplerate, layer 0 soft | 1 bright) */
    A.harp = (m, sr, l) => pluck(m, sr, { t60: clamp(6.2 - (m - 36) * 0.07, 1.3, 6), dur: clamp(4 - (m - 36) * 0.045, 1.3, 3.4), S: l ? 0.12 : 0.22, beta: 0.27, fc: l ? 5600 : 3200, pw: 1.08, click: l ? 0.05 : 0.02, body: [[190, 3, 0.35], [420, 3, 0.25]] });
    A.guitar = (m, sr, l) => pluck(m, sr, { t60: clamp(3.6 - (m - 40) * 0.045, 0.8, 3.6), dur: clamp(2.8 - (m - 40) * 0.03, 1, 2.6), S: l ? 0.24 : 0.36, beta: 0.17, fc: l ? 3800 : 2300, pw: 1, click: 0.09, clickF: 1800, body: [[105, 4, 0.6], [205, 4, 0.5], [390, 3, 0.25]] });
    A.pizz = (m, sr, l) => pluck(m, sr, { t60: clamp(0.95 - (m - 40) * 0.009, 0.3, 0.95), dur: 0.8, S: l ? 0.33 : 0.42, beta: 0.24, fc: l ? 2800 : 1700, pw: 1.05, click: 0.12, clickF: 1100, body: [[280, 4, 0.6], [470, 4, 0.4], [1100, 2, 0.15]] });
    A.koto = (m, sr, l) => { const x = pluck(m, sr, { t60: clamp(3.4 - (m - 48) * 0.04, 0.9, 3.4), dur: 2.2, S: l ? 0.1 : 0.18, beta: 0.09, fc: l ? 5200 : 3300, pw: 0.95, click: 0.2, clickF: 3200, body: [[330, 4, 0.4], [760, 3, 0.25]] }); return x; };
    A.harpsi = (m, sr, l) => { const a = pluck(m, sr, { t60: clamp(3.8 - (m - 40) * 0.05, 0.9, 3.5), dur: 2.1, S: 0.09, beta: 0.13, fc: l ? 6200 : 4200, pw: 0.85, click: 0.12, clickF: 3800, body: [[240, 3, 0.3]] }), b = pluck(m + 12, sr, { t60: clamp(2.6 - (m - 40) * 0.035, 0.6, 2.6), dur: 1.6, S: 0.12, beta: 0.11, fc: 5200, pw: 0.95 }); add(a[0], b[0], 0.3); return a; };
    A.bass = (m, sr, l) => { const x = pluck(m, sr, { t60: 2.4, dur: 1.9, S: 0.46, beta: 0.2, fc: l ? 1100 : 750, pw: 0.9, maxH: 26, rand: 0.2, click: 0.16, clickF: 900, body: [[98, 3, 0.4], [190, 3, 0.35], [620, 2, 0.2]] }); const f = mtof(m); add(x[0], modal(0.9, sr, [[f, 0.35, 0.9]]), 1); return x; };
    A.celesta = (m, sr, l) => { const f = mtof(m), t = clamp(2.6 - (m - 60) * 0.035, 0.7, 2.6), x = modal(Math.min(2.4, t * 1.1), sr, [[f, 1, t], [f * 1.0016, 0.4, t * 0.8, 1], [f * 2.004, 0.07, t * 0.4], [f * 4.02, l ? 0.34 : 0.2, t * 0.36], [f * 6.8, l ? 0.12 : 0.05, 0.16], [f * 10.4, l ? 0.08 : 0.03, 0.06]]); add(x, svf(env(noise(0.02 * sr), sr, (u) => Math.exp(-u / 0.002)), sr, 2200, 1, 1), l ? 0.16 : 0.08); return [fade(x, sr, 0.0008, 0.15)]; };
    A.glock = (m, sr, l) => { const f = mtof(m), t = clamp(3.2 - (m - 70) * 0.05, 0.8, 3.2), x = modal(Math.min(2.8, t), sr, [[f, 1, t], [f * 1.0011, 0.3, t * 0.9, 2], [f * 2.756, l ? 0.3 : 0.16, t * 0.35], [f * 5.404, l ? 0.12 : 0.05, t * 0.14], [f * 8.93, l ? 0.05 : 0.01, 0.08]]); return [fade(x, sr, 0.0008, 0.2)]; };
    A.vibra = (m, sr, l) => { const f = mtof(m), t = clamp(5 - (m - 53) * 0.07, 1.4, 5), d = Math.min(3.6, t), x = modal(d, sr, [[f, 1, t], [f * 3.98, l ? 0.2 : 0.1, t * 0.22], [f * 10.7, l ? 0.05 : 0.015, 0.09]]), L = x.slice(), R = x; add(L, svf(env(noise(0.02 * sr), sr, (u) => Math.exp(-u / 0.003)), sr, 900, 1, 1), 0.08); for (let i = 0; i < x.length; i++) { const w = Math.sin(TAU * 4.6 * i / sr); L[i] *= 0.8 + 0.2 * w; R[i] *= 0.8 + 0.2 * Math.sin(TAU * 4.6 * i / sr + 1.7); } return [fade(L, sr, 0.0015, 0.25), fade(R, sr, 0.0015, 0.25)]; };
    A.marimba = (m, sr, l) => { const f = mtof(m), t = clamp(1.7 - (m - 45) * 0.028, 0.35, 1.7), x = modal(Math.min(1.5, t * 1.1), sr, [[f, 1, t], [f * 3.93, l ? 0.28 : 0.14, t * 0.22], [f * 9.4, l ? 0.1 : 0.03, 0.05]]); add(x, svf(env(noise(0.02 * sr), sr, (u) => Math.exp(-u / 0.003)), sr, 700, 1, 1), 0.2); return [fade(x, sr, 0.001, 0.08)]; };
    A.musicbox = (m, sr, l) => { const f = mtof(m), t = clamp(2.8 - (m - 65) * 0.04, 0.8, 2.6), x = modal(2.3, sr, [[f, 1, t], [f * 1.002, 0.3, t * 0.7, 1.3], [f * 2.98, 0.08, t * 0.4], [f * 6.27, l ? 0.18 : 0.09, t * 0.16], [f * 11.8, 0.04, 0.06]]); add(x, svf(env(noise(0.012 * sr), sr, (u) => Math.exp(-u / 0.0012)), sr, 4200, 1.2, 1), 0.12); return [fade(x, sr, 0.0006, 0.2)]; };
    A.pad = (m, sr) => ens(m, sr, { v: sp7, drift: 5, amps: (h, f) => Math.pow(h, -1.25) * Math.exp(-f / 1500), dark: (h, f) => Math.pow(h, -1.6) * Math.exp(-f / 700), bt: 0.7, len: 4.4 });
    A.strings = (m, sr) => ens(m, sr, { v: sp7, drift: 6, vib: 7, vr: 5.4, amps: (h, f) => Math.pow(h, -1.0) * Math.exp(-f / 3000) * (0.7 + form(f, [[480, 260, 0.6], [1100, 400, 0.35], [2700, 700, 0.35]])), dark: (h, f) => Math.pow(h, -1.4) * Math.exp(-f / 1200), bt: 0.22, breath: 0.012, len: 4.2 });
    A.choir = (m, sr) => ens(m, sr, { v: sp7, drift: 8, vib: 13, vr: 5, amps: (h, f) => Math.pow(h, -0.6) * form(f, [[430, 190, 1], [860, 210, 0.45], [2500, 420, 0.07], [3200, 420, 0.04]]), breath: 0.02, bf: 3, len: 4.4 });
    A.clarinet = (m, sr) => ens(m, sr, { v: [[0, 0, 1]], vib: 7, vr: 4.9, vd: 0.45, scoop: 18, amps: (h, f) => (h % 2 ? Math.pow(h, -0.95) : 0.12 * Math.pow(h, -0.6)) * Math.exp(-f / 2600) * (1 + form(f, [[1500, 500, 0.5]])), dark: (h, f) => (h % 2 ? Math.pow(h, -1.7) : 0.03) * Math.exp(-f / 1100), bt: 0.05, b0: 0.2, breath: 0.018, bf: 4 });
    A.flute = (m, sr) => ens(m, sr, { v: [[0, 0, 1]], vib: 11, vr: 5.1, vd: 0.3, trem: 0.1, scoop: 25, amps: (h, f) => [0, 1, 0.42, 0.16, 0.07, 0.03, 0.012][h] || 0, dark: (h) => [0, 1, 0.12, 0.03][h] || 0, bt: 0.07, breath: 0.07, bf: 2.2, chiff: 2.5 });
    A.whistle = (m, sr) => ens(m, sr, { v: [[0, 0, 1]], vib: 12, vr: 5.6, vd: 0.2, trem: 0.06, scoop: 35, amps: (h) => [0, 1, 0.22, 0.12, 0.04, 0.02][h] || 0, breath: 0.05, bf: 2, chiff: 3 });
    A.bassoon = (m, sr) => ens(m, sr, { v: [[0, 0, 1]], vib: 7, vr: 4.8, vd: 0.35, scoop: 15, amps: (h, f) => Math.pow(h, -0.35) * (0.12 + form(f, [[480, 170, 1], [1150, 260, 0.35]])) * Math.exp(-f / 2600), dark: (h, f) => Math.pow(h, -1.1) * Math.exp(-f / 800), bt: 0.04, b0: 0.3, breath: 0.012, bf: 5 });
    A.accordion = (m, sr) => ens(m, sr, { v: [[-7, -0.3, 0.8], [1, 0, 1], [9, 0.3, 0.8]], drift: 1.5, amps: (h, f) => Math.pow(h, -0.75) * Math.exp(-f / 2900) * (0.6 + form(f, [[750, 420, 0.7], [1900, 600, 0.35]])), dark: (h, f) => Math.pow(h, -1.2) * Math.exp(-f / 1400), bt: 0.06, b0: 0.35, breath: 0.006 });
    A.fiddle = (m, sr) => ens(m, sr, { v: [[-2, -0.15, 0.8], [3, 0.15, 0.7]], vib: 14, vr: 5.7, vd: 0.18, trem: 0.05, scoop: 22, amps: (h, f) => Math.pow(h, -0.95) * Math.exp(-f / 4200) * (0.35 + form(f, [[290, 90, 0.7], [520, 140, 0.8], [1150, 300, 0.4], [2700, 700, 0.55]])), dark: (h, f) => Math.pow(h, -1.5) * Math.exp(-f / 1800), bt: 0.05, b0: 0.25, breath: 0.012, bf: 6 });
    A.cello = (m, sr) => ens(m, sr, { v: [[-3, -0.2, 0.8], [3, 0.2, 0.8]], vib: 11, vr: 5.1, vd: 0.25, trem: 0.05, scoop: 16, amps: (h, f) => Math.pow(h, -0.9) * Math.exp(-f / 2300) * (0.4 + form(f, [[220, 90, 0.7], [440, 140, 0.6], [900, 260, 0.4], [2000, 500, 0.3]])), dark: (h, f) => Math.pow(h, -1.4) * Math.exp(-f / 900), bt: 0.08, b0: 0.2, breath: 0.01, bf: 8 });
    A.horn = (m, sr) => ens(m, sr, { v: [[-3, -0.25, 0.8], [2, 0.2, 0.8]], vib: 4, vr: 4.8, scoop: 30, amps: (h, f) => Math.pow(h, -0.55) * Math.exp(-f / 900) * (0.5 + form(f, [[450, 250, 0.8]])), dark: (h, f) => Math.pow(h, -1) * Math.exp(-f / 380), bt: 0.09, b0: 0.05 });
    A.brass = (m, sr) => ens(m, sr, { v: [[-6, -0.5, 0.8], [0, 0, 1], [6, 0.5, 0.8]], vib: 5, scoop: 35, amps: (h, f) => Math.pow(h, -0.4) * Math.exp(-f / 1700), dark: (h, f) => Math.pow(h, -0.9) * Math.exp(-f / 500), bt: 0.07, b0: 0.08 });
    A.drone = (m, sr) => ens(m, sr, { v: sp5, drift: 7, amps: (h, f) => Math.pow(h, -1.1) * Math.exp(-f / 520), len: 4.6, ls: 1.4 });

    /* percussion: layer = round-robin variant, midi 60 = normal pitch */
    const pr = (m) => Math.pow(2, (m - 60) / 12), hit = (sr, d, f, q, md, tau, n) => env(svf(n || noise(d * sr), sr, f, q, md), sr, (t) => Math.exp(-t / tau));
    A.kick = (m, sr, l) => { const p = pr(m), x = sweep(0.42, sr, (t) => p * (46 + 78 * Math.exp(-t / 0.028)), (t) => Math.exp(-t / 0.11)); add(x, hit(sr, 0.02, 1400, 0.7, 0, 0.004), 0.22 + l * 0.03); return [fade(x, sr, 0.001, 0.05)]; };
    A.taiko = (m, sr, l) => { const p = pr(m) * (1 + 0.01 * l), x = sweep(1.1, sr, (t) => p * (58 + 34 * Math.exp(-t / 0.05)), (t) => Math.exp(-t / 0.26)); modal(0, sr, [[p * 104, 0.3, 0.5], [p * 151, 0.2, 0.35], [p * 212, 0.12, 0.22]], x); add(x, hit(sr, 0.08, 900, 0.7, 0, 0.018), 0.55); return [fade(x, sr, 0.001, 0.15)]; };
    A.frame = (m, sr, l) => { const p = pr(m), x = sweep(0.5, sr, (t) => p * (112 + 40 * Math.exp(-t / 0.02)), (t) => 0.8 * Math.exp(-t / 0.12)); modal(0, sr, [[p * 183, 0.2, 0.25], [p * 266, 0.12, 0.15]], x); add(x, hit(sr, 0.05, 1900 + 200 * l, 0.8, 1, 0.012), 0.5); return [fade(x, sr, 0.001, 0.08)]; };
    A.brush = (m, sr, l) => { const p = pr(m), x = env(svf(noise(0.26 * sr), sr, (t) => p * (3300 + 1500 * Math.sin(t * 14 + l)), 0.7, 1), sr, (t) => Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.05) / 0.06)); return [fade(x, sr, 0.004, 0.05)]; };
    A.tap = (m, sr, l) => { const x = hit(sr, 0.16, (3000 + 350 * l) * pr(m), 0.7, 1, 0.032); modal(0, sr, [[196 * pr(m), 0.35, 0.09], [331 * pr(m), 0.18, 0.07]], x); return [fade(x, sr, 0.001, 0.03)]; };
    A.shaker = (m, sr, l) => { const x = env(svf(noise(0.11 * sr), sr, (6200 + 500 * l) * pr(m), 1.1, 1), sr, (t) => Math.min(1, t / 0.014) * Math.exp(-Math.max(0, t - 0.014) / 0.022)); return [fade(x, sr, 0.002, 0.02)]; };
    A.ride = (m, sr, l) => { const p = pr(m), x = F(1.3 * sr), fr = [417, 563, 811, 1093, 1531, 2017, 2741, 3533, 4409, 5471, 6637, 7919]; modal(0, sr, fr.map((f, i) => [f * p * (1 + 0.004 * l), 0.05 + 0.02 * (i % 3), 0.5 + 1.1 / (1 + i * 0.25), i * 1.7]), x); add(x, hit(sr, 0.2, 7000, 0.7, 2, 0.05), 0.22); return [fade(x, sr, 0.001, 0.3)]; };
    A.tri = (m, sr, l) => { const p = pr(m); return [fade(modal(1.5, sr, [[1740 * p, 0.3, 1.2], [3120 * p, 0.25, 1.4, 1], [4310 * p, 0.3, 1.1, 2], [6050 * p, 0.2, 0.8, 1], [8120 * p, 0.12, 0.5]]), sr, 0.0008, 0.3)]; };
    A.cym = (m, sr, l) => { const n = noise(2.4 * sr), x = env(svf(n, sr, (t) => 2500 + 6000 * Math.min(1, t / (l ? 0.02 : 0.9)), 0.6, 2), sr, (t) => (l ? Math.exp(-t / 0.55) : Math.min(1, Math.pow(t / 1.1, 2)) * Math.exp(-Math.max(0, t - 1.1) / 0.35))); return [fade(x, sr, 0.002, 0.3)]; };
    A.wood = (m, sr, l) => [fade(modal(0.18, sr, [[840 * pr(m), 1, 0.09], [1390 * pr(m) * (1 + 0.01 * l), 0.45, 0.06], [2650 * pr(m), 0.2, 0.03]]), sr, 0.0006, 0.03)];
    A.tick = (m, sr, l) => { const p = pr(m), x = modal(0.12, sr, [[2350 * p, 0.6, 0.035], [3900 * p, 0.35, 0.025], [1180 * p, 0.5, 0.05]]); add(x, hit(sr, 0.02, 5200, 0.9, 1, 0.0025), 0.5); return [fade(x, sr, 0.0004, 0.02)]; };
    A.tamb = (m, sr, l) => { const x = F(0.3 * sr); modal(0, sr, [5230, 6120, 7430, 8810, 9900].map((f, i) => [f * pr(m) * (1 + 0.006 * l), 0.2, 0.1 + 0.03 * i, i]), x); add(x, hit(sr, 0.2, 7200, 0.8, 2, 0.035), 0.6); return [fade(x, sr, 0.001, 0.05)]; };
    A.stomp = (m, sr, l) => { const x = sweep(0.3, sr, (t) => 62 + 50 * Math.exp(-t / 0.02), (t) => Math.exp(-t / 0.07)); add(x, hit(sr, 0.14, 420 + 60 * l, 0.8, 0, 0.03), 0.9); return [fade(x, sr, 0.001, 0.05)]; };
    A.silence = (m, sr) => [F(64)];

    Object.assign(D, { rnd, nz, mtof, clamp, F, fade, svf, noise, env, add, modal, sweep, norm, pluck, ens, table, form, hit, pr, TAU });
    const DRUM = { kick: 0.26, taiko: 0.2, frame: 0.17, bass: 0.135, brush: 0.12, tap: 0.15, shaker: 0.1, ride: 0.09, tri: 0.08, cym: 0.12, wood: 0.13, tick: 0.1, tamb: 0.11, stomp: 0.22 };
    D.render = (name, m, sr, layer) => { seed = (m * 7919 + layer * 104729 + name.length * 31337 + name.charCodeAt(0) * 271 + 1) >>> 0; const fn = A[name]; if (!fn) return { ch: [F(64)], loop: null }; const r = fn(m, sr, layer); if (r.loop) return r; const o = r.ch ? r : { ch: r }; if (!o.raw) norm(o.ch, sr, o.level || DRUM[name] || 0.2); return { ch: o.ch, loop: o.loop || null }; };
    return D;
  }

  /* ---------------- score language ---------------- */
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pcOf = (s) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12) % 12;
  const midi = (s) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('bad note ' + s); return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
  const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], 9: [0, 4, 7, 10, 14], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 69: [0, 4, 7, 9, 14], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '7b9': [0, 4, 7, 10, 13], mmaj7: [0, 3, 7, 11], 'maj7#11': [0, 4, 7, 11, 18], 5: [0, 7] };
  const parseChord = (s, tr = 0) => { const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(s); if (!m || !(m[2] in QUAL)) throw new Error('bad chord ' + s); const r = (pcOf(m[1]) + tr + 120) % 12; return { name: s, root: r, bass: m[3] ? (pcOf(m[3]) + tr + 120) % 12 : r, pcs: QUAL[m[2]].map((i) => (r + i) % 12), q: m[2] }; };
  const near = (pc, around) => { let m = around - ((((around - pc) % 12) + 12) % 12); return around - m > 6 ? m + 12 : m; };
  const inRange = (pc, lo, hi) => { let m = lo + ((pc - lo) % 12 + 12) % 12; return m > hi ? m - 12 : m; };
  // closest voicing of a chord to the previous one: every voice moves as little as possible
  function voiceLead(ch, prev, n, lo, hi) {
    const pcs = ch.pcs.length > n ? ch.pcs.filter((p, i) => ch.pcs.length - n < 2 ? i !== (ch.pcs.length > 3 ? 2 : 0) : i !== 0 && i !== 2) : ch.pcs; const out = [];
    const cand = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) cand.push(m);
    let best = null, bc = 1e9; const mid = (lo + hi) / 2;
    const rec = (i, from, v) => { if (v.length === n) { const set = new Set(v.map((m) => m % 12)); let c = (Math.min(n, pcs.length) - set.size) * 14; for (let k = 0; k < n; k++) c += prev ? Math.abs(v[k] - prev[k]) : Math.abs(v[k] - (lo + (hi - lo) * (k + 0.5) / n)); c += Math.abs((v[0] + v[n - 1]) / 2 - mid) * 0.35; if (prev && v[n - 1] - prev[n - 1] === v[0] - prev[0] && v[0] !== prev[0] && (v[n - 1] - v[0]) % 12 === 7) c += 4; if (c < bc) { bc = c; best = v.slice(); } return; } for (let k = from; k < cand.length; k++) { if (v.length && (cand[k] - v[v.length - 1] > 9 || cand[k] - v[v.length - 1] < 2)) { if (cand[k] - v[v.length - 1] > 9) break; continue; } v.push(cand[k]); rec(i + 1, k + 1, v); v.pop(); } };
    rec(0, 0, out); return best || cand.slice(0, n);
  }
  function Score(def) {
    const S = { ...def, ev: [], harm: [], errs: [] }, B = def.beats; let rs = 77 + def.id.length * 13 + def.bpm;
    const r = () => (rs = (rs * 16807) % 2147483647) / 2147483647, hum = () => (r() + r() + r() - 1.5) * 2;
    const tr = def.tr || 0; let V = {};
    S.put = (ch, t, d, m, v, o) => { if (v <= 0.01) return; const c = def.ch[ch]; if (!c) throw new Error(def.id + ': no channel ' + ch); let tt = t; if (def.swing) { const f = tt - Math.floor(tt); if (Math.abs(f - 0.5) < 0.02) tt += def.swing; else if (Math.abs(f - 0.75) < 0.02) tt += def.swing * 0.5; } const h = (o && o.tight ? 0.3 : 1) * (c.hum ?? 1); S.ev.push({ t: Math.max(0, tt + hum() * 0.007 * h * def.bpm / 60), d, m, v: Math.min(1.25, v * (1 + hum() * 0.06 * h)), ch, g: t, ...(o && o.x) }); };
    // harmony: "Dm | Gm7 A7 | C:3 D:1"
    S.h = (bar, str) => { str.split('|').forEach((b, i) => { const c = b.trim().split(/\s+/).filter(Boolean), L = B / c.length; let t = (bar + i) * B; for (const s of c) { const [n, d] = s.split(':'), len = d ? +d : L; if (n !== '%') S.harm.push({ t, ...parseChord(n, tr) }); t += len; } if (Math.abs(t - (bar + i + 1) * B) > 1e-6) S.errs.push(`${def.id} harmony bar ${bar + i}: ${b}`); }); S.harm.sort((a, b) => a.t - b.t); return S; };
    S.at = (t) => { let a = 0, b = S.harm.length - 1; if (b < 0) return null; while (a < b) { const m = (a + b + 1) >> 1; if (S.harm[m].t <= t + 1e-6) a = m; else b = m - 1; } return S.harm[a]; };
    const nextH = (t) => { for (const h of S.harm) if (h.t > t + 1e-6) return h.t; return S.bars * B; };
    // melody: "D5:1 A5:1.5 r:.5 | ..."; note^ accent, note, soft, trailing ' = staccato, note~ = grace from below, note+NOTE = double stop
    S.mel = (ch, bar, str, o = {}) => {
      const v0 = o.v ?? 0.75, bars = str.split('|');
      bars.forEach((b, i) => { let t = (bar + i) * B; const toks = b.trim().split(/\s+/).filter(Boolean);
        for (const tk of toks) { const m = /^(r|[A-G][#b]?-?\d(?:\+[A-G][#b]?-?\d)*)([\^,'~]*):([\d./]+)$/.exec(tk); if (!m) { S.errs.push(`${def.id} ${ch} bar ${bar + i}: token ${tk}`); continue; } const d = m[3].includes('/') ? m[3].split('/').reduce((a, b) => a / b) : +m[3];
          if (m[1] !== 'r') m[1].split('+').forEach((n, k) => { const nn = midi(n) + tr + (o.tr || 0), pos = (t - bar * B) / (bars.length * B), arch = 0.92 + 0.14 * Math.sin(Math.PI * Math.min(1, pos * 1.1)), beat = Math.abs(t / 1 - Math.round(t)) < 1e-6 ? 1 : 0.92; const v = v0 * arch * beat * (m[2].includes('^') ? 1.18 : m[2].includes(',') ? 0.72 : 1) * (k ? 0.72 : 1); if (m[2].includes('~')) S.put(ch, t - 0.09, 0.1, nn - 2, v * 0.55); S.put(ch, t + (o.off || 0), m[2].includes("'") ? Math.min(d * 0.45, 0.3) : d * (o.leg ?? 0.97), nn, v, { x: { lead: o.lead !== false && !k && !o.off } }); });
          t += d; }
        if (Math.abs(t - (bar + i + 1) * B) > 0.02) S.errs.push(`${def.id} ${ch} bar ${bar + i}: ${(t - (bar + i) * B).toFixed(2)} beats: ${b}`); }); return S; };
    S.pad = (ch, bar, n, o = {}) => { const k = o.voices || 4, lo = o.lo || 50, hi = o.hi || 76, end = (bar + n) * B; let t = bar * B, key = ch + lo; let last = null; while (t < end - 1e-6) { const c = S.at(t), e = Math.min(end, nextH(t)), v = voiceLead(c, V[key], k, lo, hi); V[key] = v; v.forEach((m, i) => { S.put(ch, t, (e - t) * (o.leg ?? 1.03), m, (o.v ?? 0.6) * (i === 0 ? 0.9 : 1)); }); last = v; t = e; } return S; };
    // arpeggio over the voiced chord. tokens: 0.. chord tone index, +n octave up, . rest, 0' accent, 02 = two together
    S.arp = (ch, bar, n, pat, o = {}) => { const st = o.step || 0.5, p = pat.trim().split(/\s+/), k = o.voices || 4, lo = o.lo || 52, hi = o.hi || 76, key = ch + 'a' + lo; let i = 0, hk = null, v = V[key]; for (let t = bar * B; t < (bar + n) * B - 1e-6; t += st, i++) { const c = S.at(t); if (c !== hk) { v = voiceLead(c, v, k, lo, hi); V[key] = v; hk = c; } const tk = p[i % p.length]; if (tk === '.') continue; const acc = tk.includes("'"), up = tk.includes('+') ? 12 : 0; for (const c1 of tk.replace(/['+]/g, '')) { const ix = +c1, m = v[ix % k] + up + 12 * Math.floor(ix / k); S.put(ch, t, o.ring || st * 1.8, m, (o.v ?? 0.5) * (acc ? 1.22 : 1) * (Math.abs(t % 1) < 1e-6 ? 1.06 : 0.94)); } } return S; };
    // bass tokens: R bass note, 5, 3, 8 octave, a = step into the next root, r rest
    S.bass = (ch, bar, n, pat, o = {}) => { const pats = pat.split('|').map((b) => b.trim().split(/\s+/)), lo = o.lo || 33, hi = o.hi || 52; let prev = V['b' + ch] || lo + 7; for (let b = 0; b < n; b++) { let t = (bar + b) * B; for (const tk of pats[b % pats.length]) { const [k, ds] = tk.split(':'), d = +ds, c = S.at(t); if (k !== 'r') { const acc = k.includes("'"), k1 = k.replace("'", ''); let m; const R = inRange(c.bass, lo, hi - 7 < lo + 11 ? lo + 11 : hi - 7), rt = Math.abs(R - prev) > 7 && R + 12 <= hi && Math.abs(R + 12 - prev) < Math.abs(R - prev) ? R + 12 : R; if (k1 === 'R') m = rt; else if (k1 === '8') m = rt + 12 > hi ? rt : rt + 12; else if (k1 === '5') { const f = c.pcs[2] ?? (c.root + 7) % 12; m = near(f, rt + 5); if (m < lo) m += 12; } else if (k1 === '3') { m = near(c.pcs[1] ?? c.root, rt + 3); if (m < lo) m += 12; } else if (k1 === 'a') { const nx = S.at(Math.min((S.bars) * B - 0.01, nextH(t))), nr = near(nx.bass, prev); m = nr + (prev >= nr ? 1 : -1) * (c.pcs.includes(((nr + (prev >= nr ? 2 : -2)) % 12 + 12) % 12) ? 2 : 1); if (prev === nr) m = nr - 1; if (m < lo) m += 12; } S.put(ch, t, d * (o.leg ?? 0.92), m, (o.v ?? 0.75) * (acc ? 1.15 : 1)); if (k1 !== 'a') prev = m; else prev = m; } t += d; } if (Math.abs(t - (bar + b + 1) * B) > 0.02) S.errs.push(`${def.id} bass bar ${bar + b}`); } V['b' + ch] = prev; return S; };
    // drums: { kick: 'x...o...', ... } one character per step (default 1/4 beat). x loud, o middle, - soft
    S.dr = (ch, bar, n, map, o = {}) => { const st = o.step || 0.25; for (const inst in map) { const p = map[inst].replace(/[\s|]/g, ''); let c = 0; for (let t = bar * B, i = 0; t < (bar + n) * B - 1e-6; t += st, i++) { const k = p[i % p.length], v = { x: 1, o: 0.68, '-': 0.4 }[k]; if (v) S.put(ch, t, 1, 60 + ((o.tune && o.tune[inst]) || 0), v * (o.v ?? 0.7), { x: { inst, layer: c++ % 3 } }); } } return S; };
    S.done = () => { S.ev.sort((a, b) => a.t - b.t); S.len = S.bars * B; S.loopT = (S.loopBar || 0) * B; return S; };
    return S;
  }

  /* ---------------- player ---------------- */
  const LOOPED = new Set(['pad', 'strings', 'choir', 'clarinet', 'flute', 'whistle', 'bassoon', 'accordion', 'fiddle', 'cello', 'horn', 'brass', 'drone']);
  const ATK = { pad: 0.5, strings: 0.16, choir: 0.35, clarinet: 0.035, flute: 0.045, whistle: 0.025, bassoon: 0.03, accordion: 0.035, fiddle: 0.04, cello: 0.06, horn: 0.06, brass: 0.045, drone: 0.8 };
  const REL = { pad: 0.5, strings: 0.18, choir: 0.35, clarinet: 0.05, flute: 0.06, whistle: 0.04, bassoon: 0.045, accordion: 0.045, fiddle: 0.05, cello: 0.09, horn: 0.09, brass: 0.07, drone: 0.7, harp: 0.35, guitar: 0.12, pizz: 0.1, koto: 0.2, harpsi: 0.09, bass: 0.07, celesta: 0.3, glock: 0.4, vibra: 0.28, marimba: 0.2, musicbox: 0.4 };
  const DRUMS = new Set(['kick', 'taiko', 'frame', 'brush', 'tap', 'shaker', 'ride', 'tri', 'cym', 'wood', 'tick', 'tamb', 'stomp']);
  function Engine(ctx, musicBus, sfxBus, opt) {
    const E = { ctx, seqs: [], now: () => ctx.currentTime }, sr = ctx.sampleRate, bufs = opt.cache || new Map(), waiting = new Map(), G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const local = DSP(); if (opt.extra) opt.extra(local);
    let worker = null; const queue = [];
    if (!opt.offline) try {
      const src = `const D=(${DSP.toString()})();${opt.extra ? `(${opt.extra.toString()})(D);` : ''}onmessage=(e)=>{const [k,n,m,s,l]=e.data;const r=D.render(n,m,s,l);postMessage([k,r.ch,r.loop],r.ch.map(c=>c.buffer))}`;
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      worker.onmessage = (e) => { const [k, ch, loop] = e.data; store(k, { ch, loop }); };
      worker.onerror = (e) => { e.preventDefault && e.preventDefault(); worker = null; for (const k of waiting.keys()) queue.push(k); };
    } catch { worker = null; }
    function store(k, r) { const s = r.sr || sr, b = ctx.createBuffer(r.ch.length, r.ch[0].length, s); r.ch.forEach((c, i) => b.copyToChannel(c, i)); const o = { b, loop: r.loop, used: Date.now() }; bufs.set(k, o); waiting.delete(k); return o; }
    const anchor = (inst, m) => (DRUMS.has(inst) || opt.exact?.(inst) ? m : Math.round(m / 3) * 3);
    const keyOf = (inst, m, layer) => inst + '|' + anchor(inst, m) + '|' + (LOOPED.has(inst) ? 0 : layer);
    E.need = (inst, m, layer = 0) => { const k = keyOf(inst, m, layer); if (bufs.has(k) || waiting.has(k)) return; const p = k.split('|'); if (opt.offline) { store(k, local.render(p[0], +p[1], sr, +p[2])); return; } waiting.set(k, 1); if (worker) worker.postMessage([k, p[0], +p[1], sr, +p[2]]); else queue.push(k); };
    E.get = (inst, m, layer = 0) => { const o = bufs.get(keyOf(inst, m, layer)); if (o) { o.used = Date.now(); return o; } E.need(inst, m, layer); return opt.offline ? bufs.get(keyOf(inst, m, layer)) : null; };
    E.pending = () => waiting.size;
    // without a worker: calculate in small slices between frames
    const slice = () => { const t = performance.now(); while (queue.length && performance.now() - t < 5) { const k = queue.shift(), p = k.split('|'); if (!bufs.has(k)) store(k, local.render(p[0], +p[1], sr, +p[2])); } };
    E.trim = (keep) => { if (bufs.size < 420) return; const l = [...bufs.entries()].filter(([k]) => !keep(k)).sort((a, b) => a[1].used - b[1].used); for (const [k] of l.slice(0, bufs.size - 320)) bufs.delete(k); };

    /* space: a generated hall (early reflections + a tail whose highs die sooner) and a stereo echo */
    const makeIR = (sec, bright, pre) => { const n = Math.floor(sec * sr), ir = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l1 = 0, l2 = 0; const R = local.rnd; for (let i = 0; i < n; i++) { const t = i / sr, x = R() * 2 - 1, k = Math.min(0.95, bright * Math.exp(-t * 1.6 / sec * 2) + 0.05); l1 += k * (x - l1); l2 += 0.004 * (l1 - l2); d[i] = t < pre ? 0 : (l1 - l2) * Math.exp(-6.2 * (t - pre) / sec) * Math.min(1, (t - pre) / 0.02) / Math.sqrt(k); } for (let e = 0; e < 9; e++) { const i = Math.floor((pre * 0.5 + 0.004 + e * 0.0085 + R() * 0.006) * sr); d[i] += (R() < 0.5 ? -1 : 1) * (1.6 - e * 0.13); } let s = 0; for (let i = 0; i < n; i++) s += d[i] * d[i]; const g = 1 / Math.sqrt(s); for (let i = 0; i < n; i++) d[i] *= g; } return ir; };
    const ir = makeIR(opt.hall || 2.6, opt.hallBright || 0.5, 0.018);
    const space = (bus) => { const inp = G(1), cv = ctx.createConvolver(), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 170; cv.normalize = false; cv.buffer = ir; inp.connect(hp).connect(cv).connect(G(0.8, bus)); return inp; };
    const echo = (bus, rv, time) => { const inp = G(1), sp = ctx.createChannelSplitter ? null : null, a = ctx.createDelay(2), b = ctx.createDelay(2), lp = ctx.createBiquadFilter(), fb = G(0.36), mg = ctx.createChannelMerger(2); a.delayTime.value = time; b.delayTime.value = time; lp.type = 'lowpass'; lp.frequency.value = 2600; inp.connect(lp).connect(a); a.connect(mg, 0, 0); a.connect(b); b.connect(mg, 0, 1); b.connect(fb).connect(lp); mg.connect(G(0.5, bus)); mg.connect(G(0.2, rv)); return { inp, set: (t) => { a.delayTime.setTargetAtTime(t, ctx.currentTime, 0.05); b.delayTime.setTargetAtTime(t, ctx.currentTime, 0.05); } }; };
    const mTone = ctx.createBiquadFilter(); mTone.type = 'lowpass'; mTone.frequency.value = 20000; mTone.Q.value = 0.4; const eq = (type, f, g, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; if (q) b.Q.value = q; return b; }; { const e1 = eq('peaking', 280, opt.mud ?? -3, 0.7), e2 = eq('highshelf', 2300, opt.air ?? 5); mTone.connect(e1); e1.connect(e2); e2.connect(musicBus); }; E.tone = mTone;
    E.musicIn = G(1, mTone); E.rev = space(E.musicIn); E.dly = echo(E.musicIn, E.rev, 0.45); const soft = ctx.createWaveShaper(), cv = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const v = (i / 2048 - 1) * 4, q = Math.abs(v); cv[i] = Math.sign(v) * (q < 0.5 ? q : 0.5 + 0.3 * Math.tanh((q - 0.5) / 0.3)); } soft.curve = cv; soft.connect(sfxBus); const pre = G(0.25, soft); E.sfxIn = G(opt.sfxGain ?? 1, pre); /* soft clip: many effects at once round off at 0.8 instead of distorting */ E.srev = space(E.sfxIn); E.ambIn = G(1, E.sfxIn);
    E.gain = G;

    // one note. dest: node; o: {atk, rel, pan, rate, send, sendTo}
    E.note = (dest, inst, m, t, dur, vel, o = {}) => {
      const layer = o.layer ?? (vel > 0.62 ? 1 : 0), buf = E.get(inst, m, layer) || (!DRUMS.has(inst) && bufs.get(keyOf(inst, m, layer ? 0 : 1))); if (!buf) return null;
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf.b; const rate = (DRUMS.has(inst) || opt.exact?.(inst) ? 1 : Math.pow(2, (m - anchor(inst, m)) / 12)) * (o.rate || 1); s.playbackRate.value = rate; if (o.bend) { s.playbackRate.setValueAtTime(rate, t); s.playbackRate.exponentialRampToValueAtTime(rate * o.bend, t + (o.bendT || dur)); }
      let tail = g; s.connect(g); if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); tail = p; } tail.connect(dest); if (o.send) { const sg = G(o.send, o.sendTo || E.srev); tail.connect(sg); }
      const a = o.atk ?? ATK[inst] ?? 0.002, r = o.rel ?? REL[inst] ?? 0.1, loop = !!buf.loop, natural = buf.b.duration / rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + Math.max(0.0015, Math.min(a, dur * 0.7 + 0.01)));
      if (loop) { s.loop = true; s.loopStart = buf.loop[0]; s.loopEnd = buf.loop[1]; }
      let end = t + natural + 0.01; if (loop || (REL[inst] && dur < natural)) { const te = t + Math.max(dur, 0.03); g.gain.setTargetAtTime(0, te, r * 0.6); end = Math.min(loop ? 1e9 : end, te + r * 5); }
      s.start(t); s.stop(end); return { s, g, end, stop: (t2, r2 = 0.08) => { g.gain.cancelScheduledValues(t2); g.gain.setTargetAtTime(0, t2, r2); try { s.stop(t2 + r2 * 6); } catch {} } };
    };
    E.k = 1; E.sfx = (inst, m, vel, o = {}) => E.note(o.dest || E.sfxIn, inst, m, (o.t ?? ctx.currentTime + 0.004) + (o.dt || 0), o.dur ?? 9, vel * E.k, { send: 0.18, layer: vel > 0.62 ? 1 : 0, ...o });

    /* a playing piece of music */
    E.needTrack = (tr) => { if (!tr) return; for (const e of tr.ev) { const i = e.inst || tr.ch[e.ch].inst; const ly = e.layer ?? (e.v > 0.62 ? 1 : 0); E.need(i, e.m, ly); } if (!opt.offline) for (const e of tr.ev) { const c = tr.ch[e.ch]; if (c.alt && !e.inst) E.need(c.alt, e.m, e.layer ?? (e.v > 0.62 ? 1 : 0)); } if (tr.bloom) E.needTrack(tr.bloom); };
    E.ready = (tr, beats) => { for (const e of tr.ev) { if (e.t > beats) break; const i = e.inst || tr.ch[e.ch].inst; if (!bufs.has(keyOf(i, e.m, e.layer ?? (e.v > 0.62 ? 1 : 0)))) return false; } return true; };
    E.start = (tr, t0, o = {}) => {
      const out = G(0, E.musicIn), rv = G(0, E.rev), dl = G(0, E.dly.inp), Q = { tr, t0, i: 0, lap: 0, out, rv, dl, ch: {}, layers: {}, spb: 60 / tr.bpm, dead: 0 }, L = (name) => Q.layers[name] || (Q.layers[name] = { g: G(1, out), r: G(1, rv), d: G(1, dl), v: 1 });
      const vol = tr.gain || 1; for (const p of [out.gain, rv.gain, dl.gain]) { p.setValueAtTime(0, t0); p.linearRampToValueAtTime(vol, t0 + (o.fade ?? 0.02)); }
      for (const n in tr.ch) { const c = tr.ch[n], l = L(c.layer || 'calm'), g = G(c.gain ?? 0.5); let e = g; if (c.lp || c.hp) { const f = ctx.createBiquadFilter(); f.type = c.lp ? 'lowpass' : 'highpass'; f.frequency.value = c.lp || c.hp; f.Q.value = 0.5; e.connect(f); e = f; } if (c.pan) { const p = ctx.createStereoPanner(); p.pan.value = c.pan; e.connect(p); e = p; } e.connect(l.g); if (c.rev) e.connect(G(c.rev, l.r)); if (c.dly) e.connect(G(c.dly, l.d)); Q.ch[n] = g; }
      E.dly.set((tr.echo || 0.75) * Q.spb);
      Q.layer = (n, v, tc = 0.35, at) => { const l = Q.layers[n]; if (!l || Math.abs(l.v - v) < 0.012) return; l.v = v; for (const x of [l.g, l.r, l.d]) x.gain.setTargetAtTime(v, at ?? ctx.currentTime, tc); };
      Q.pump = (until) => { for (;;) { if (Q.i >= tr.ev.length) { if (tr.once) return; Q.lap += tr.len - tr.loopT; Q.n = (Q.n || 0) + 1; Q.i = 0; while (Q.i < tr.ev.length && tr.ev[Q.i].t < tr.loopT - 0.04) Q.i++; if (tr.len <= tr.loopT) return; } const e = tr.ev[Q.i], t = Q.t0 + (e.t + Q.lap) * Q.spb; if (t > until) return; Q.i++; const nowT = opt.offline ? 0 : ctx.currentTime; if (t < nowT - 0.03) continue; const c = tr.ch[e.ch], l = Q.layers[c.layer || 'calm']; if (l.v < 0.02 && !opt.offline) continue; const inst = e.inst || (c.alt && Q.n & 1 ? c.alt : c.inst); E.note(Q.ch[e.ch], inst, e.m, Math.max(t, nowT), e.d * Q.spb, e.v, { layer: e.layer, atk: c.atk ?? ATK[inst] ?? 0.002, rel: c.rel }); } };
      Q.beat = (t = ctx.currentTime) => (t - Q.t0) / Q.spb; Q.pos = (t = ctx.currentTime) => { let b = Q.beat(t); if (b >= tr.len) b = tr.loopT + ((b - tr.loopT) % (tr.len - tr.loopT)); return Math.max(0, b); };
      Q.nextBeat = (every = 1) => { const b = Math.ceil((Q.beat(ctx.currentTime + 0.06)) / every) * every; return Q.t0 + b * Q.spb; };
      Q.stop = (t, f = 0.8) => { if (Q.dead) return; Q.dead = t + f * 4 + 3; for (const p of [out.gain, rv.gain, dl.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, f / 2.5); } Q.until = t + f * 1.6; };
      E.seqs.push(Q); return Q;
    };
    E.pump = (ahead) => { const t = ctx.currentTime; for (const q of E.seqs) q.pump(q.until ? Math.min(q.until, t + ahead) : t + ahead); for (let i = E.seqs.length - 1; i >= 0; i--) { const q = E.seqs[i]; if (q.dead && t > q.dead) { for (const n of [q.out, q.rv, q.dl]) n.disconnect(); E.seqs.splice(i, 1); } } slice(); };
    // looping background sound
    E.bed = (inst, vol, o = {}) => { const g = G(0, E.ambIn), B = { g, inst, on: true, s: null, vol }; B.try = () => { if (B.s || !B.on) return; const b = E.get(inst, 60, 0); if (!b) return; const s = ctx.createBufferSource(); s.buffer = b.b; s.loop = true; if (b.loop) { s.loopStart = b.loop[0]; s.loopEnd = b.loop[1]; } s.connect(g); s.start(opt.offline ? 0 : ctx.currentTime, opt.offline ? 0 : Math.random() * b.b.duration * 0.6); g.gain.setTargetAtTime(B.vol, ctx.currentTime, o.fade ?? 0.8); B.s = s; }; B.level = (v, tc = 0.4) => { if (Math.abs(v - B.vol) < 0.004) return; B.vol = v; if (B.s) g.gain.setTargetAtTime(v, ctx.currentTime, tc); }; B.stop = () => { B.on = false; g.gain.setTargetAtTime(0, ctx.currentTime, 0.5); if (B.s) try { B.s.stop(ctx.currentTime + 3); } catch {} setTimeout?.(() => { try { g.disconnect(); } catch {} }, 4000); }; B.try(); return B; };
    return E;
  }
  root.TinyOrchestra = { DSP, Score, Engine, midi, parseChord, near, inRange, voiceLead };
})(typeof window !== 'undefined' ? window : globalThis);
/* ==/ENGINE== */
/* MOTHWANE: music and sound. Score notation: see Score() above ("D5:1 A5:1.5" = note:beats, | = bar line).
   Luna's motif (root, fifth, fourth, third, second: D A G F | E) opens the title, returns in every garden and is resolved in the ending. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {}), T = root.TinyOrchestra;

  /* ---------------- extra sounds, calculated in the same worker ---------------- */
  function extra(D) {
    const { rnd, nz, clamp, F, fade, svf, noise, env, add, modal, sweep, TAU } = D, A = D.inst;
    const loopify = (chs, sr, X) => { const n = chs[0].length, x = Math.floor(X * sr), m = n - x; return chs.map((c) => { const o = c.slice(0, m); for (let i = 0; i < x; i++) { const a = i / x * Math.PI / 2; o[i] = c[i] * Math.sin(a) + c[m + i] * Math.cos(a); } return o; }); };
    const bump = (t, a, d) => (t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d));
    A.flit = (m, sr, l) => { const n = 0.62, x = env(svf(noise(n * sr), sr, (t) => 700 + 4200 * Math.exp(-Math.pow((t - 0.16) / 0.13, 2)), 1.1, 1), sr, (t) => Math.min(1, t / 0.02) * Math.exp(-t / 0.2) * (0.55 + 0.45 * Math.sin(TAU * (34 * t - 14 * t * t)))); add(x, sweep(n, sr, (t) => 520 + 900 * Math.min(1, t / 0.18), (t) => 0.12 * bump(t, 0.05, 0.13)), 1); return [fade(x, sr, 0.003, 0.08)]; };
    A.wing = (m, sr, l) => { const x = env(svf(noise(0.12 * sr), sr, 1500 + 400 * l, 0.9, 1), sr, (t) => Math.sin(Math.PI * clamp(t / 0.11, 0, 1)) ** 2); return [fade(x, sr)]; };
    A.bloomup = (m, sr) => { const n = 2.2, mk = (p) => { const x = env(svf(noise(n * sr), sr, (t) => 400 + 6500 * Math.min(1, (t / 0.5) ** 2), 0.8, 1), sr, (t) => 0.5 * (t < 0.45 ? (t / 0.45) ** 2 : Math.exp(-(t - 0.45) / 0.45))); [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66].forEach((f, i) => { let ph = rnd() * TAU; const dt = i * 0.055; for (let k = 0; k < x.length; k++) { const t = k / sr - dt; if (t < 0) continue; ph += TAU * f * (1 + 0.002 * Math.sin(TAU * 5 * t + i + p)) / sr; x[k] += Math.sin(ph) * 0.13 * Math.min(1, t / 0.08) * Math.exp(-t / 0.7); } }); return x; }, L = mk(0), R = mk(1.5), th = sweep(0.7, sr, (t) => 55 + 60 * Math.exp(-t / 0.06), (t) => 0.8 * Math.exp(-t / 0.2)); add(L, th, 0.7, Math.floor(0.42 * sr)); add(R, th, 0.7, Math.floor(0.42 * sr)); return [fade(L, sr, 0.004, 0.3), fade(R, sr, 0.004, 0.3)]; };
    A.unravel = (m, sr, l) => { const p = D.pr(m), n = 0.75, x = F(n * sr); let a = 0, b = 0; for (let i = 0; i < x.length; i++) { const t = i / sr, f = p * (260 + 900 * Math.exp(-t / 0.13)) * (1 + 0.16 * Math.sin(TAU * 17 * t)); a += TAU * f / sr; b += TAU * f * 1.51 / sr; x[i] = Math.sin(a + 1.6 * Math.exp(-t / 0.2) * Math.sin(b)) * 0.6 * Math.min(1, t / 0.006) * Math.exp(-t / 0.2); } add(x, env(svf(noise(n * sr), sr, (t) => 5200 - 4300 * Math.min(1, t / 0.4), 1.4, 1), sr, (t) => 0.5 * bump(t, 0.015, 0.16))); return [fade(x, sr, 0.002, 0.1)]; };
    A.fall = (m, sr) => { const n = 1.9, x = F(n * sr); let a = 0; for (let i = 0; i < x.length; i++) { const t = i / sr, f = 160 + 620 * Math.exp(-t / 0.55); a += TAU * f * (1 + 0.035 * Math.sin(TAU * (9 - 2.5 * t) * t)) / sr; x[i] = (Math.sin(a) + 0.25 * Math.sin(2 * a)) * 0.5 * Math.min(1, t / 0.01) * Math.exp(-t / 0.6) * (0.7 + 0.3 * Math.sin(TAU * (13 - 3 * t) * t)); } add(x, env(svf(noise(n * sr), sr, (t) => 2400 * Math.exp(-t / 0.7) + 200, 0.8, 1), sr, (t) => 0.4 * bump(t, 0.01, 0.35) * (0.6 + 0.4 * Math.sin(TAU * 12 * t)))); add(x, sweep(0.5, sr, (t) => 60 + 90 * Math.exp(-t / 0.03), (t) => 0.7 * Math.exp(-t / 0.12))); return [fade(x, sr, 0.002, 0.3)]; };
    A.whoosh = (m, sr, l) => { const p = D.pr(m), x = env(svf(noise(0.5 * sr), sr, (t) => p * (380 + 1500 * Math.sin(Math.PI * clamp(t / 0.34, 0, 1))), 1.3, 1), sr, (t) => Math.sin(Math.PI * clamp(t / 0.42, 0, 1)) ** 2); return [fade(x, sr)]; };
    A.heart = (m, sr) => { const x = F(0.42 * sr), h = (o, g) => add(x, sweep(0.18, sr, (t) => 52 + 40 * Math.exp(-t / 0.018), (t) => g * Math.exp(-t / 0.045)), 1, Math.floor(o * sr)); h(0, 1); h(0.15, 0.7); return [fade(x, sr)]; };
    A.frost = (m, sr) => { const mk = () => { const x = F(1.7 * sr); for (let k = 0; k < 26; k++) { const o = (rnd() ** 1.7) * 0.9, f = 2000 + rnd() * 4500; const p = modal(0.5, sr, [[f, 1, 0.22 + rnd() * 0.25, rnd() * 6], [f * 1.51, 0.5, 0.18], [f * 2.32, 0.25, 0.1]]); add(x, p, 0.12 + 0.2 * rnd(), Math.floor(o * sr)); } add(x, env(svf(noise(1.2 * sr), sr, (t) => 7500 - 3500 * t, 1.5, 1), sr, (t) => 0.3 * bump(t, 0.08, 0.3))); return fade(x, sr, 0.001, 0.2); }; return [mk(), mk()]; };
    A.silk = (m, sr) => { const mk = (p) => fade(env(svf(noise(1.2 * sr), sr, (t) => 1800 + 1500 * Math.sin(5 * t + p), 1.6, 1), sr, (t) => Math.sin(Math.PI * clamp(t / 1.15, 0, 1)) * (0.7 + 0.3 * Math.sin(TAU * 7 * t + p))), sr); return [mk(0), mk(2)]; };
    A.ghost = (m, sr, l) => { const p = D.pr(m), n = 0.8, src = F(n * sr); let a = 0; for (let i = 0; i < src.length; i++) { const t = i / sr; a += p * (120 + 70 * Math.sin(Math.PI * Math.min(1, t / 0.6))) * (1 + 0.02 * Math.sin(TAU * 6 * t)) / sr; a -= Math.floor(a); src[i] = (a * 2 - 1) * 0.5 + nz() * 0.25; } const x = add(svf(src, sr, (t) => 380 + 380 * Math.min(1, t / 0.4), 6, 1), svf(src, sr, (t) => 900 + 500 * Math.min(1, t / 0.4), 7, 1), 0.6); return [fade(env(x, sr, (t) => Math.sin(Math.PI * clamp(t / 0.78, 0, 1)) ** 1.4), sr)]; };
    A.sub = (m, sr) => [fade(sweep(0.9, sr, (t) => 44 + 60 * Math.exp(-t / 0.05), (t) => Math.exp(-t / 0.24)), sr, 0.002, 0.1)];

    /* background beds: seamless loops */
    const bed = (mk, len, sr) => { const X = 1.2, r = loopify([mk(0, (len + X) * sr), mk(1, (len + X) * sr)], sr, X); return { ch: r, loop: [0, r[0].length / sr], raw: true }; };
    const wind = (n, sr, f0, d, q = 0.8) => { const a = rnd() * 6, b = rnd() * 6; return env(svf(noise(n), sr, (t) => f0 * (1 + d * Math.sin(t * 0.7 + a) * Math.sin(t * 0.31 + b)), q, 1), sr, (t) => 0.7 + 0.3 * Math.sin(t * 0.9 + b)); };
    const cricket = (x, sr, f, g, every, ph) => { for (let t = ph; t < x.length / sr - 0.4; t += every * (0.95 + 0.1 * rnd())) for (let k = 0; k < 4; k++) { const o = Math.floor((t + k * 0.034) * sr), n = Math.floor(0.024 * sr); for (let i = 0; i < n; i++) x[o + i] += Math.sin(TAU * f * i / sr) * Math.sin(Math.PI * i / n) ** 2 * g; } };
    const drip = (x, sr, t, f, g) => { const n = Math.floor(0.16 * sr), o = Math.floor(t * sr); let p = 0; for (let i = 0; i < n && o + i < x.length; i++) { const u = i / sr; p += TAU * f * (1 + 1.6 * u / 0.1 * Math.exp(-u / 0.05)) / sr; x[o + i] += Math.sin(p) * g * Math.min(1, u / 0.002) * Math.exp(-u / 0.028); } };
    A.bed_hedge = (m, sr) => bed((c, n) => { const x = wind(n, sr, 420, 0.4); add(x, wind(n, sr, 2600, 0.3), 0.25); cricket(x, sr, 4300 + c * 260, 0.16, 0.62, 0.1 + c * 0.27); cricket(x, sr, 3700 - c * 180, 0.07, 1.13, 0.4 + c * 0.2); return x; }, 9, sr);
    A.bed_glass = (m, sr) => bed((c, n) => { const x = env(wind(n, sr, 300, 0.2), sr, () => 0.6); cricket(x, sr, 5200 + c * 300, 0.07, 0.47, c * 0.2); for (let k = 0; k < 9; k++) drip(x, sr, rnd() * (n / sr - 0.3), 900 + rnd() * 900, 0.35 * rnd() + 0.1); add(x, wind(n, sr, 5200, 0.1), 0.12); return x; }, 9, sr);
    A.bed_koi = (m, sr) => bed((c, n) => { const x = env(svf(noise(n), sr, (t) => 520 + 260 * Math.sin(t * 2.1 + c) + 160 * Math.sin(t * 5.3), 1.1, 1), sr, (t) => 0.55 + 0.3 * Math.sin(t * 1.4 + c * 2) + 0.15 * Math.sin(t * 3.7)); for (let k = 0; k < 26; k++) drip(x, sr, rnd() * (n / sr - 0.3), 380 + rnd() * 700, 0.12 + 0.2 * rnd()); cricket(x, sr, 3300, 0.03, 1.7, 0.5 + c * 0.7); return x; }, 9, sr);
    A.bed_root = (m, sr) => bed((c, n) => { const x = wind(n, sr, 160, 0.4, 1.6); for (let k = 0; k < 11; k++) { const t = rnd() * (n / sr - 0.6), f = 700 + rnd() * 700, g = 0.2 + 0.3 * rnd(); drip(x, sr, t, f, g); drip(x, sr, t + 0.19, f * 0.99, g * 0.35); } return x; }, 9, sr);
    A.bed_orrery = (m, sr) => bed((c, n) => { const x = env(wind(n, sr, 210, 0.15, 2), sr, () => 0.5); for (let t = 0.05 + c * 0.25; t < n / sr - 0.2; t += 0.5357) { const h = modal(0.1, sr, [[c ? 1900 : 2300, 0.2, 0.03], [c ? 3300 : 3900, 0.1, 0.02]]); add(x, h, 0.6, Math.floor(t * sr)); } add(x, sweep(n / sr, sr, () => 97.999, (t) => 0.1 * (1 + 0.5 * Math.sin(t * 1.3 + c)))); return x; }, 9.6426, sr);
    A.bed_well = (m, sr) => bed((c, n) => { const x = env(wind(n, sr, 620, 0.5, 1.5), sr, () => 0.7); for (let k = 0; k < 16; k++) { const f = [1975.5, 2217.5, 2960, 3322.4, 4434.9][Math.floor(rnd() * 5)]; add(x, modal(1.6, sr, [[f, 0.1, 1.3, rnd() * 6]]), 0.5 * rnd() + 0.15, Math.floor(rnd() * (n - 1.7 * sr))); } return x; }, 9, sr);
  }
  const EXTRA = new Set(['flit', 'wing', 'bloomup', 'unravel', 'fall', 'whoosh', 'heart', 'frost', 'silk', 'ghost', 'sub', 'bed_hedge', 'bed_glass', 'bed_koi', 'bed_root', 'bed_orrery', 'bed_well']);

  /* ---------------- the music ---------------- */
  // Full Bloom: Luna's motif in major, transposed to each garden's key; replaces the garden music while it lasts
  function bloomPart(id, bpm, tr, lead, lowLead) {
    const S = T.Score({ id: id + '-bloom', bpm, beats: 4, bars: 8, loopBar: 0, tr, gain: 1, ch: {
      lead: { inst: 'glock', gain: 0.4, pan: 0.15, rev: 0.4, dly: 0.25, layer: 'bloom' }, lead2: { inst: lead, gain: 0.42, pan: -0.15, rev: 0.3, layer: 'bloom' }, arp: { inst: 'celesta', gain: 0.24, pan: -0.35, rev: 0.4, layer: 'bloom' }, arp2: { inst: 'harp', gain: 0.32, pan: 0.4, rev: 0.3, layer: 'bloom' },
      str: { inst: 'strings', gain: 0.3, rev: 0.4, layer: 'bloom' }, bass: { inst: 'bass', gain: 0.55, layer: 'bloom' }, dr: { inst: 'tamb', gain: 0.4, pan: 0.2, rev: 0.12, layer: 'bloom' }, k: { inst: 'kick', gain: 0.5, layer: 'bloom' } } });
    S.h(0, 'D | A/C# | Bm7 | F#m | G | D/F# | Em7 | A7');
    const mel = 'D5:1 A5:1.5 G5:.5 F#5:1 | E5:1.5 F#5:.5 E5:1 C#5:1 | D5:1 F#5:1.5 E5:.5 D5:1 | C#5:2 A4:1 C#5:1 | B4:1 G5:1.5 F#5:.5 E5:1 | F#5:1.5 G5:.5 A5:2 | B5:1 G5:1 E5:1 G5:1 | E5:1.5 G5:.5 C#5:1 E5:1';
    S.mel('lead', 0, mel, { v: 0.7, tr: tr > 4 ? 0 : 12 }).mel('lead2', 0, mel, { v: 0.7, tr: lowLead || 0, lead: false });
    S.arp('arp', 0, 8, '0+ 1+ 2+ 3+ 2+ 1+ 3+ 2+', { step: 0.25, lo: 60, hi: 79, v: 0.42 }).arp('arp2', 0, 8, "0' 1 2 3 2 1 2 3", { step: 0.5, lo: 50, hi: 74, v: 0.55 });
    S.pad('str', 0, 8, { lo: 57, hi: 81, v: 0.55 }).bass('bass', 0, 8, "R':1 R:.5 5:.5 R':1 5:.5 a:.5", { v: 0.72, lo: 33 });
    S.dr('dr', 0, 8, { tamb: '--x---x---x---x-', shaker: 'x-o-x-o-x-o-x-o-' }, { v: 0.5 }).dr('k', 0, 8, { kick: 'x.......x.o.....' }, { v: 0.7 });
    return S.done();
  }
  const comp = {
    title() {
      const S = T.Score({ id: 'title', bpm: 84, beats: 3, bars: 48, loopBar: 4, echo: 1, ch: { box: { inst: 'musicbox', alt: 'celesta', gain: 0.706, pan: 0.12, rev: 0.5, dly: 0.25 }, harp: { inst: 'harp', gain: 0.41, pan: -0.25, rev: 0.4 }, pad: { inst: 'pad', gain: 0.286, rev: 0.5 }, vc: { inst: 'cello', alt: 'clarinet', gain: 0.34, pan: 0.2, rev: 0.45 }, cel: { inst: 'celesta', gain: 0.533, pan: 0.35, rev: 0.5, dly: 0.3 }, bass: { inst: 'bass', gain: 0.4, rev: 0.1 }, ch: { inst: 'choir', gain: 0.22, rev: 0.6 } } });
      S.h(0, 'Dm | Dm/C | Bbmaj7 | A7').h(4, 'Dm | Dm/C | Bbmaj7 | A7 | Gm7 | C7 | Fmaj7 | A7 | Dm | F/C | Bbmaj7 | Gm7 | Dm/A | A7 | Dm | Dm');
      S.h(20, 'Bbmaj7 | C | Am7 | Dm7 | Gm7 | C7 | Fmaj7 | Fmaj7 | Bbmaj7 | C | Am7 | Dm7 | Em7b5 | A7 | Dm | A7').h(36, 'Dm | Dm/C | Bbmaj7 | A7 | Gm7 | A7 | Dm | Dm | Bbmaj7 | Gm6 | A7sus4 | A7');
      S.mel('box', 4, 'D5:1 A5:2 | G5:1 F5:2 | D5:1 F5:2 | E5:3 | Bb4:1 F5:2 | E5:1 D5:1 C5:1 | A4:1 C5:1 E5:1 | C#5:3 | D5:1 A5:2 | C6:1 A5:2 | Bb5:1 A5:1 F5:1 | G5:2 D5:1 | F5:1 E5:1 D5:1 | E5:2 C#5:1 | D5:3 | r:3', { v: 0.72 });
      S.mel('cel', 4, 'r:3 | r:3 | r:3 | r:1 A5:1 C#6:1 | r:3 | r:3 | r:3 | r:1 E5:1 G5:1 | r:3 | r:3 | r:3 | r:1 Bb5:1 D6:1 | r:3 | r:3 | r:1 A5:1 F5:1 | D5:3', { v: 0.42, lead: false });
      S.mel('vc', 20, 'D4:1 F4:1 Bb4:1 | G4:2 E4:1 | E4:1 G4:1 C5:1 | A4:2 F4:1 | Bb4:1 A4:1 G4:1 | E4:2 G4:1 | A4:3 | r:1 C4:1 F4:1 | F4:1 A4:1 D5:1 | C5:2 G4:1 | C5:1 G4:1 E4:1 | F4:2 D4:1 | G4:1 Bb4:1 E4:1 | C#4:2 E4:1 | D4:3 | r:3', { v: 0.75 });
      S.mel('box', 20, 'r:3 | r:1 G5:1 C6:1 | r:3 | r:1 F5:1 A5:1 | r:3 | r:1 G5:1 Bb5:1 | r:1 C6:1 A5:1 | F5:3 | r:3 | r:1 E5:1 G5:1 | r:3 | r:1 A5:1 F5:1 | r:3 | r:1 E5:1 A5:1 | F5:1 E5:1 D5:1 | C#5:3', { v: 0.5, lead: false });
      S.mel('cel', 36, 'D5:1 A5:2 | G5:1 F5:2 | D5:1 F5:2 | E5:3 | Bb4:1 F5:2 | E5:1 G5:1 C#5:1 | D5:3 | r:3 | A5:1 D5:2 | G5:1 E5:2 | D5:3 | C#5:3', { v: 0.6 });
      S.arp('harp', 0, 20, '0 1 2 3 2 1', { step: 0.5, lo: 48, hi: 72, v: 0.5, ring: 2.2 }).arp('harp', 20, 16, "0' 2 3 1+ 3 2", { step: 0.5, lo: 48, hi: 72, v: 0.55, ring: 2 }).arp('harp', 36, 12, '0 . 1 2 3 .', { step: 0.5, lo: 48, hi: 72, v: 0.45, ring: 2.5 });
      S.pad('pad', 0, 48, { lo: 50, hi: 72, v: 0.55 }).pad('ch', 20, 16, { lo: 57, hi: 77, v: 0.5, voices: 3 }).bass('bass', 4, 16, 'R:3 | R:2 5:1', { v: 0.55 }).bass('bass', 20, 16, 'R:2 5:1', { v: 0.62 }); return S.done();
    },
    ending() {
      const S = T.Score({ id: 'ending', bpm: 88, beats: 3, bars: 60, loopBar: 4, echo: 1, ch: { box: { inst: 'musicbox', gain: 0.593, pan: 0.15, rev: 0.45, dly: 0.2 }, vl: { inst: 'strings', gain: 0.494, pan: -0.1, rev: 0.45 }, fl: { inst: 'flute', gain: 0.403, pan: 0.25, rev: 0.4 }, harp: { inst: 'harp', gain: 0.42, pan: -0.3, rev: 0.35 }, pad: { inst: 'pad', gain: 0.3, rev: 0.45 }, vc: { inst: 'cello', gain: 0.32, pan: 0.2, rev: 0.4 }, ch: { inst: 'choir', gain: 0.26, rev: 0.5 }, bass: { inst: 'bass', gain: 0.42 }, gl: { inst: 'glock', gain: 0.339, pan: 0.35, rev: 0.45, dly: 0.2 }, dr: { inst: 'tri', gain: 0.3, rev: 0.3 }, hn: { inst: 'horn', gain: 0.26, pan: -0.25, rev: 0.4 } } });
      const hA = 'D | A/C# | Bm7 | F#m | G | D/F# | Em7 | A7 | D | A/C# | Bm7 | D7/A | G | Em7:2 A7:1 | D | D', hB = 'G | A | F#m7 | Bm | Em7 | A7 | Dmaj7 | D7 | G | A | F#m7 | Bm7 | Em7 | A7sus4 | D | D';
      S.h(0, 'D | G/D | D | A7sus4').h(4, hA).h(20, hB).h(36, hA).h(52, 'G | D/F# | Em7 | D | G | A7sus4 | D | D');
      const A = 'D5:1 A5:2 | G5:1 E5:2 | D5:1 F#5:2 | C#5:2 A4:1 | B4:1 G5:2 | F#5:1 A5:2 | B5:1 G5:1 E5:1 | C#5:2 E5:1 | D5:1 A5:2 | C#6:1 A5:1 E5:1 | D6:2 B5:1 | A5:2 F#5:1 | G5:1 B5:1 D6:1 | B5:1 G5:1 C#5:1 | D5:3 | r:3';
      const Bm = 'B5:2 A5:1 | C#6:2 A5:1 | A5:2 E5:1 | F#5:3 | G5:1 F#5:1 E5:1 | E5:1 G5:1 C#6:1 | D6:2 C#6:1 | A5:2 F#5:1 | B5:1 D6:1 G5:1 | A5:1 C#6:1 E6:1 | C#6:1 A5:1 F#5:1 | D6:2 B5:1 | G5:1 B5:1 E5:1 | D5:2 E5:1 | D5:3 | r:3';
      S.mel('box', 4, A, { v: 0.68 }).mel('fl', 20, Bm, { v: 0.7 }).mel('vl', 36, A, { v: 0.8 }).mel('gl', 36, A, { v: 0.5, tr: 12, lead: false });
      S.mel('vc', 12, 'F#4:3 | E4:3 | D4:2 F#4:1 | F#4:2 C4:1 | B3:2 D4:1 | E4:2 E4:1 | F#4:2 E4:1 | D4:3', { v: 0.6, lead: false }).mel('vc', 20, 'D4:3 | E4:3 | C#4:2 E4:1 | D4:3 | G4:2 B3:1 | C#4:3 | F#4:3 | F#4:2 C4:1 | B3:2 D4:1 | C#4:2 E4:1 | E4:2 C#4:1 | D4:3 | B3:3 | G3:2 A3:1 | F#4:2 E4:1 | D4:3', { v: 0.62, lead: false });
      S.mel('hn', 36, 'F#4:3 | E4:3 | D4:3 | C#4:3 | D4:2 G4:1 | F#4:3 | G4:2 E4:1 | E4:3 | F#4:3 | E4:2 A4:1 | B4:2 A4:1 | F#4:3 | G4:3 | G4:2 E4:1 | F#4:2 G4:1 | A4:3', { v: 0.65, lead: false });
      S.mel('box', 52, 'B5:1 G5:2 | A5:1 F#5:2 | G5:1 E5:2 | F#5:1 D5:2 | B4:1 G5:2 | E5:2 D5:1 | D5:3 | r:3', { v: 0.6 });
      S.arp('harp', 0, 20, '0 1 2 3 2 1', { lo: 50, hi: 74, v: 0.5, ring: 2.2 }).arp('harp', 20, 16, "0' 2 3 1+ 3 2", { lo: 50, hi: 74, v: 0.55, ring: 2 }).arp('harp', 36, 16, "0' 1 2 3 0+ 1+ 2+ 1+ 0+ 3 2 1", { step: 0.25, lo: 50, hi: 74, v: 0.45, ring: 1.5 }).arp('harp', 52, 8, '0 1 2 3 2 1', { lo: 50, hi: 74, v: 0.42, ring: 2.5 });
      S.pad('pad', 0, 60, { lo: 50, hi: 74, v: 0.55 }).pad('ch', 28, 24, { lo: 57, hi: 79, v: 0.55 }).bass('bass', 4, 16, 'R:3 | R:2 5:1', { v: 0.55 }).bass('bass', 20, 32, 'R:2 5:1 | R:1 5:1 a:1', { v: 0.65 }).bass('bass', 52, 7, 'R:3', { v: 0.5 }).dr('dr', 20, 32, { tri: 'x.....', brush: '..o.o.' }, { step: 0.5, v: 0.5 }).dr('dr', 35, 1, { cym: 'x.....' }, { step: 0.5, v: 0.6 }); return S.done();
    },
    // 1 Hedge Court: D minor, celesta over harp; brushes; cello answers
    garden1() {
      const S = T.Score({ id: 'garden1', bpm: 96, beats: 4, bars: 44, loopBar: 4, ch: { lead: { inst: 'celesta', alt: 'musicbox', gain: 0.778, pan: 0.12, rev: 0.35, dly: 0.22 }, harp: { inst: 'harp', gain: 0.378, pan: -0.28, rev: 0.3 }, vc: { inst: 'cello', alt: 'clarinet', gain: 0.357, pan: 0.25, rev: 0.35 }, pad: { inst: 'pad', gain: 0.27, rev: 0.4 }, bass: { inst: 'bass', gain: 0.5, rev: 0.05 }, br: { inst: 'brush', gain: 0.36, pan: 0.15, rev: 0.1 }, str: { inst: 'pizz', gain: 0.5, pan: -0.15, rev: 0.18, layer: 'pulse' }, pk: { inst: 'frame', gain: 0.6, rev: 0.12, layer: 'pulse' }, late: { inst: 'glock', gain: 0.283, pan: 0.4, rev: 0.4, dly: 0.3, layer: 'late' } } });
      const hA = 'Dm | Bbmaj7 | Gm7 | A7sus4 A7 | Dm | F/C | Gm7 A7 | Dm', hB = 'Bbmaj7 | C | Am7 | Dm7 | Gm7 | C7 | Fmaj7 | A7';
      S.h(0, 'Dm | Dm/C | Bbmaj7 | A7').h(4, hA).h(12, hA).h(20, hB).h(28, hA).h(36, 'Dm | Dm/C | Bbmaj7 | Gm6 | Dm/A | Em7b5 | A7sus4 | A7');
      S.mel('lead', 4, 'D5:1 A5:1.5 G5:.5 F5:1 | E5:.5 F5:.5 D5:2 r:1 | Bb4:1 F5:1.5 E5:.5 D5:1 | E5:2 C#5:2 | D5:1 A5:1.5 Bb5:.5 A5:1 | C6:1.5 A5:.5 F5:2 | G5:1 Bb5:.5 A5:.5 G5:.5 F5:.5 E5:1 | D5:3 r:1', { v: 0.74 });
      S.mel('lead', 12, 'D5:1 A5:1 G5:.5 A5:.5 F5:1 | E5:.5 F5:.5 D5:1.5 F5:.5 Bb5:1 | Bb5:1 G5:1 F5:.5 E5:.5 D5:1 | E5:1.5 F5:.5 E5:1 C#5:1 | D5:1 A5:1.5 Bb5:.5 C6:1 | D6:1.5 C6:.5 A5:1 F5:1 | G5:.5 A5:.5 Bb5:1 A5:.5 G5:.5 E5:1 | D5:2 r:2', { v: 0.78 });
      S.mel('vc', 12, 'F4:3 E4:1 | D4:4 | D4:2 Bb3:2 | D4:2 C#4:2 | F4:3 G4:1 | A4:2 C4:2 | Bb3:2 C#4:2 | D4:4', { v: 0.6, lead: false });
      S.mel('vc', 20, 'D4:1.5 F4:.5 A4:2 | G4:1.5 E4:.5 C4:2 | C4:1.5 E4:.5 G4:2 | F4:1 A4:1 D4:2 | Bb3:1 D4:1 F4:1 G4:1 | E4:1 G4:1 Bb4:1 G4:1 | A4:3 G4:.5 F4:.5 | E4:2 C#4:1 r:1', { v: 0.78 });
      S.mel('lead', 20, 'r:2 D6:.5 A5:.5 F5:1 | r:2 C6:.5 G5:.5 E5:1 | r:2 G5:.5 E5:.5 C5:1 | r:2 F5:.5 A5:.5 D6:1 | r:2 Bb5:.5 G5:.5 F5:1 | r:2 G5:.5 Bb5:.5 C6:1 | r:1 C6:.5 A5:.5 E5:1 F5:1 | r:2 A5:.5 G5:.5 E5:1', { v: 0.5, lead: false });
      S.mel('lead', 28, 'D5+F5:1 A5:1.5 G5:.5 F5:1 | E5:.5 F5:.5 D5:1 A5:.5 F5:.5 D5:1 | Bb4+D5:1 F5:1.5 E5:.5 D5:1 | E5:1 A5:1 G5:.5 E5:.5 C#5:1 | D5+F5:1 A5:1.5 Bb5:.5 A5:1 | C6+A5:1.5 A5:.5 F5:1 A5:1 | Bb5:.5 A5:.5 G5:1 G5:.5 F5:.5 E5:1 | D5+A4:3 r:1', { v: 0.8 });
      S.mel('vc', 28, 'A3:2 D4:2 | F4:2 D4:2 | G4:2 Bb3:2 | A3:2 G4:2 | F4:2 A4:2 | A4:3 F4:1 | D4:2 C#4:2 | D4:4', { v: 0.6, lead: false });
      S.mel('vc', 36, 'D4:1 A4:1.5 G4:.5 F4:1 | E4:2 D4:2 | r:4 | r:4 | D4:1 A4:1.5 G4:.5 F4:1 | E4:2 G4:2 | A4:4 | G4:2 E4:2', { v: 0.62 }).mel('lead', 38, 'D6:.5 A5:.5 F5:.5 D5:.5 r:2 | D6:.5 Bb5:.5 G5:.5 E5:.5 r:2 | r:4 | r:4 | D6:1 A5:1 G5:1 E5:1 | C#5:3 r:1', { v: 0.52, lead: false });
      S.arp('harp', 0, 4, '0 1 2 3 2 1 2 1', { lo: 50, hi: 72, v: 0.5, ring: 1.6 }).arp('harp', 4, 16, "0' 1 2 3 2 1 2 1", { lo: 50, hi: 72, v: 0.52, ring: 1.4 }).arp('harp', 20, 8, "0' 2 1+ 2 3 2 1+ 3", { lo: 50, hi: 72, v: 0.52, ring: 1.4 }).arp('harp', 28, 8, "0' 1 2 3 0+ 3 2 1", { lo: 50, hi: 72, v: 0.55, ring: 1.3 }).arp('harp', 36, 8, '0 . 2 . 3 . 1 .', { lo: 50, hi: 72, v: 0.5, ring: 2.4 });
      S.pad('pad', 0, 44, { lo: 53, hi: 74, v: 0.55 }).bass('bass', 4, 8, 'R:2 5:1 R:1 | R:3 a:1', { v: 0.68 }).bass('bass', 12, 24, 'R:1.5 5:.5 R:1 a:1 | R:1.5 8:.5 5:1 a:1', { v: 0.72 }).bass('bass', 36, 8, 'R:4', { v: 0.6 });
      S.dr('br', 4, 32, { brush: 'x...o...x...o...', tap: '....o.......o..-' }, { v: 0.6 }).dr('br', 36, 8, { brush: 'x.......o.......' }, { v: 0.5 }).dr('br', 11, 1, { tap: '..........-.-oo-' }, { v: 0.5 });
      S.arp('str', 0, 44, "0' 0 1 0 2 0 1 0", { lo: 43, hi: 62, v: 0.6, voices: 3, ring: 0.4 }).dr('pk', 0, 44, { frame: 'x..-..o.x..-o.o-', shaker: 'o-o-o-o-o-o-o-o-' }, { v: 0.62 }).arp('late', 0, 44, '3+ . 1+ . 2+ . 0+ .', { lo: 57, hi: 74, v: 0.5, ring: 1 });
      S.bloom = bloomPart('garden1', 96, 0, 'celesta'); return S.done();
    },
    // 2 Glasshouse: A dorian bossa, vibraphone and flute, nylon guitar
    garden2() {
      const S = T.Score({ id: 'garden2', bpm: 104, beats: 4, bars: 44, loopBar: 4, ch: { lead: { inst: 'vibra', alt: 'marimba', gain: 0.55, pan: 0.1, rev: 0.28, dly: 0.15 }, fl: { inst: 'flute', alt: 'clarinet', gain: 0.403, pan: -0.2, rev: 0.35, dly: 0.12 }, gt: { inst: 'guitar', gain: 0.38, pan: -0.32, rev: 0.16 }, pad: { inst: 'pad', gain: 0.22, rev: 0.4 }, bass: { inst: 'bass', gain: 0.56 }, dr: { inst: 'shaker', gain: 0.42, pan: 0.28, rev: 0.08 }, mar: { inst: 'marimba', gain: 0.42, pan: 0.3, rev: 0.18, layer: 'pulse' }, pk: { inst: 'frame', gain: 0.49, rev: 0.1, layer: 'pulse' }, late: { inst: 'celesta', gain: 0.339, pan: 0.42, rev: 0.4, dly: 0.25, layer: 'late' } } });
      const hA = 'Am9 | D9 | Am9 | D9 | Fmaj7 | Em7 | Dm7 G7 | Cmaj7 E7', hA2 = 'Am9 | D9 | Am9 | D9 | Fmaj7 | Em7 | Dm7 G7 | Am9', hB = 'Fmaj7 | G6 | Em7 | Am7 | Dm7 | G7 | Cmaj7 | Bm7b5 E7';
      S.h(0, 'Am9 | D9 | Am9 | D9').h(4, hA).h(12, hA2).h(20, hB).h(28, hA2).h(36, 'Am9 | Am9 | Fmaj7 | Fmaj7 | Dm9 | Dm9 | E7sus4 | E7');
      const A1 = 'E5:1.5 C5:.5 B4:1 A4:1 | r:.5 C5:.5 D5:1 F#5:1.5 E5:.5 | E5:1.5 G5:.5 E5:1 C5:1 | A4:1 r:.5 C5:.5 D5:2 | C5:1.5 E5:.5 A5:1.5 G5:.5 | G5:1 E5:.5 D5:.5 B4:2 | F5:1 E5:.5 D5:.5 B4:1 D5:1 | C5:1 E5:1 G#4:1 B4:1';
      const A2 = 'E5:.5 G5:.5 E5:.5 C5:.5 B4:1 A4:1 | r:.5 C5:.5 D5:.5 E5:.5 F#5:1.5 A5:.5 | G5:1 E5:1.5 D5:.5 C5:1 | D5:1 C5:.5 A4:.5 F#4:2 | A4:.5 C5:.5 E5:1 A5:1.5 B5:.5 | B5:1 G5:1 E5:2 | F5:.5 A5:.5 F5:.5 D5:.5 B4:1 F5:1 | E5:3 r:1';
      S.mel('lead', 4, A1, { v: 0.75 }).mel('lead', 12, A2, { v: 0.78 });
      S.mel('fl', 12, 'r:4 | r:2 A5:1 F#5:1 | r:4 | r:2 A5:.5 C6:.5 A5:1 | r:4 | r:2 G5:1 B5:1 | A5:2 F5:2 | E5:2 C5:1 B4:1', { v: 0.5, lead: false });
      S.mel('fl', 20, 'A5:1.5 G5:.5 F5:1 E5:1 | D5:1 E5:1 G5:2 | G5:1.5 D5:.5 E5:1 B4:1 | C5:2 r:1 E5:1 | F5:1.5 E5:.5 D5:1 A5:1 | G5:1.5 F5:.5 D5:1 B4:1 | E5:3 D5:.5 C5:.5 | D5:1 F5:1 E5:1 G#4:1', { v: 0.78 });
      S.mel('lead', 20, 'r:.5 C5:.5 r:3 | r:.5 B4:.5 D5:.5 r:2.5 | r:.5 G4:.5 r:3 | r:1.5 G4:.5 C5:.5 r:1.5 | r:.5 F4:.5 A4:.5 r:2.5 | r:.5 F4:.5 r:3 | r:1 G4:.5 B4:.5 E5:.5 G5:.5 E5:1 | r:4', { v: 0.5, lead: false });
      S.mel('lead', 28, A2, { v: 0.8 }).mel('fl', 28, 'C5:.5 E5:.5 C5:.5 A4:.5 G4:1 E4:1 | r:.5 A4:.5 A4:.5 C5:.5 D5:1.5 F#5:.5 | E5:1 C5:1.5 B4:.5 A4:1 | F#4:1 A4:.5 F#4:.5 D4:2 | F4:.5 A4:.5 C5:1 E5:1.5 G5:.5 | G5:1 E5:1 B4:2 | D5:.5 F5:.5 D5:.5 A4:.5 G4:1 D5:1 | C5:3 r:1', { v: 0.55, lead: false });
      S.mel('lead', 36, 'A4:1 E5:1.5 D5:.5 C5:1 | B4:3 r:1 | A4:1 E5:1.5 D5:.5 C5:1 | A4:3 r:1 | A4:1 F5:1.5 E5:.5 D5:1 | C5:2 A4:2 | A4:1 B4:1 D5:1 E5:1 | G#4:3 r:1', { v: 0.62 });
      S.arp('gt', 0, 36, "0 . 12 3 . 12 . 3 0 . 12 . 3 12 . .", { step: 0.25, lo: 50, hi: 70, v: 0.52, ring: 0.7 }).arp('gt', 36, 8, '0 1 2 3 2 1 2 3', { lo: 50, hi: 70, v: 0.5, ring: 1.5 });
      S.pad('pad', 0, 44, { lo: 55, hi: 74, v: 0.5 }).bass('bass', 2, 34, "R':1.5 5:.5 5:1.5 a:.5 | R':1.5 5:.5 8:1 a:1", { v: 0.75 }).bass('bass', 36, 8, 'R:3 5:1', { v: 0.6 });
      S.dr('dr', 0, 36, { shaker: 'x-o-x-o-x-o-x-o-', wood: 'x..x..x...x..x..' }, { v: 0.5 }).dr('dr', 36, 8, { shaker: '--o---o---o---o-', tri: 'x...............' }, { v: 0.42 }).dr('dr', 4, 32, { kick: 'x.....o.x.....o.', tap: '....o.......o..-' }, { v: 0.5 });
      S.arp('mar', 0, 44, "0' 2 1 2 3 2 1 2 0' 2 1 3 2 1 2 1", { step: 0.25, lo: 57, hi: 74, v: 0.48, ring: 0.3 }).dr('pk', 0, 44, { frame: 'x..o..x.o..o..o-', tamb: '....o.......o...' }, { v: 0.6 }).arp('late', 0, 44, '. 3+ . 2+ . 1+ . 2+', { lo: 57, hi: 74, v: 0.5, ring: 1 });
      S.bloom = bloomPart('garden2', 104, -5, 'vibra', 12); return S.done();
    },
    // 3 Koi Mirror: E minor in flowing triplets, flute and koto
    garden3() {
      const S = T.Score({ id: 'garden3', bpm: 92, beats: 4, bars: 44, loopBar: 4, echo: 2 / 3, ch: { fl: { inst: 'flute', alt: 'whistle', gain: 0.478, pan: 0.05, rev: 0.45, dly: 0.2 }, koto: { inst: 'koto', alt: 'harp', gain: 0.487, pan: -0.25, rev: 0.3, dly: 0.15 }, harp: { inst: 'harp', gain: 0.36, pan: 0.3, rev: 0.35 }, pad: { inst: 'pad', gain: 0.3, rev: 0.45 }, bass: { inst: 'bass', gain: 0.5 }, dr: { inst: 'frame', gain: 0.38, rev: 0.2 }, mar: { inst: 'marimba', gain: 0.44, pan: -0.1, rev: 0.2, layer: 'pulse' }, pk: { inst: 'taiko', gain: 0.5, rev: 0.2, layer: 'pulse' }, late: { inst: 'celesta', gain: 0.339, pan: 0.42, rev: 0.45, dly: 0.25, layer: 'late' } } });
      const hA = 'Em9 | Cmaj7 | Am7 | Bm7 | Em9 | G/D | C D | Em', hB = 'G | D/F# | Em7 | Bm7 | Cmaj7 | G/B | Am7 | B7sus4 B7';
      S.h(0, 'Em9 | Em9 | Cmaj7 | Bm7').h(4, hA).h(12, hA).h(20, hB).h(28, hA).h(36, 'Em9 | Em9 | Cmaj7 | Cmaj7 | Am7 | Am7 | Bm7 | B7');
      const A = 'r:1 B4:2/3 E5:1/3 F#5:1 G5:1 | E5:2 r:2/3 G5:1/3 F#5:2/3 E5:1/3 | E5:1 D5:2/3 C5:1/3 A4:2 | B4:2 D5:1 F#5:1 | G5:1 F#5:2/3 E5:1/3 B5:2 | A5:2/3 G5:1/3 D5:2 B4:1 | C5:2/3 E5:1/3 G5:1 F#5:1 A5:1 | E5:3 r:1';
      S.mel('fl', 4, A, { v: 0.72 });
      S.mel('koto', 4, 'r:4 | r:4 | r:2 E5:1/3 C5:1/3 A4:1/3 E4:1 | r:4 | r:4 | r:2 D5:1/3 B4:1/3 G4:1/3 D4:1 | r:4 | r:1 B4:1/3 G4:1/3 E4:1/3 B3:1 E4:1', { v: 0.6, lead: false });
      S.mel('koto', 12, 'r:1 B4:2/3 E5:1/3 F#5:1 G5:1 | E5:1 G5:1/3 E5:1/3 B4:1/3 G4:1 B4:1 | E5:1 D5:2/3 C5:1/3 A4:1 C5:1 | B4:1 D5:2/3 F#5:1/3 A5:1 F#5:1 | G5:1 F#5:2/3 E5:1/3 B5:1 G5:1 | A5:2/3 G5:1/3 D5:1 G5:1/3 D5:1/3 B4:1/3 G4:1 | C5:2/3 E5:1/3 G5:1 F#5:1 A5:1 | E5:1 B4:1 E4:2', { v: 0.8 });
      S.mel('fl', 12, 'B5:4 | B5:2 G5:2 | A5:3 G5:1 | F#5:4 | G5:3 A5:1 | B5:2 D6:2 | E6:2 D6:2 | B5:3 r:1', { v: 0.42, lead: false });
      S.mel('fl', 20, 'D5:1 G5:2/3 A5:1/3 B5:2 | A5:2 F#5:1 D5:1 | G5:5/3 F#5:1/3 E5:1 B4:1 | D5:3 r:1 | E5:1 G5:2/3 A5:1/3 B5:2 | D6:1 B5:1 G5:2 | A5:5/3 G5:1/3 E5:1 C5:1 | E5:2 D#5:2', { v: 0.82 });
      S.mel('koto', 20, 'r:3 B4:1/3 D5:1/3 G5:1/3 | r:3 F#5:1/3 D5:1/3 A4:1/3 | r:3 B4:1/3 E5:1/3 G5:1/3 | r:1 F#5:1/3 D5:1/3 B4:1/3 F#4:1 A4:1 | r:3 E5:1/3 G5:1/3 B5:1/3 | r:3 G5:1/3 D5:1/3 B4:1/3 | r:3 C5:1/3 E5:1/3 A5:1/3 | r:2 B4:1/3 D#5:1/3 F#5:1/3 A5:1', { v: 0.55, lead: false });
      S.mel('fl', 28, A, { v: 0.76 }).mel('koto', 28, 'E4:1 B4:1 E5:1 B4:1 | C5:1 B4:1 G4:1 E4:1 | C5:1 A4:1 E4:1 G4:1 | F#4:1 A4:1 B4:1 D5:1 | E5:1 B4:1 G4:1 B4:1 | D5:1 B4:1 G4:1 D4:1 | E4:1 G4:1 A4:1 F#4:1 | G4:1/3 B4:1/3 E5:1/3 G5:1 E5:2', { v: 0.55, lead: false });
      S.mel('koto', 36, 'E4:1 B4:5/3 A4:1/3 G4:1 | F#4:3 r:1 | E4:1 B4:5/3 A4:1/3 G4:1 | E4:3 r:1 | A4:1 E5:5/3 D5:1/3 C5:1 | B4:1 A4:3 | B4:1 F#5:5/3 E5:1/3 D5:1 | D#5:3 r:1', { v: 0.7 });
      const tri = 1 / 3; S.arp('harp', 0, 36, "0' 1 2 3 2 1 0 1 2 0+ 3 2", { step: tri, lo: 52, hi: 74, v: 0.46, ring: 1.2 }).arp('harp', 36, 8, "0' . 2 . 3 . 1 . 3 . 2 .", { step: tri, lo: 52, hi: 74, v: 0.44, ring: 1.8 });
      S.pad('pad', 0, 44, { lo: 52, hi: 74, v: 0.55 }).bass('bass', 4, 32, 'R:2 5:1 a:1 | R:1.6667 5:0.3333 R:1 a:1', { v: 0.68 }).bass('bass', 36, 8, 'R:4', { v: 0.55 });
      S.dr('dr', 4, 32, { frame: 'x....-o....-', shaker: 'o.-o.-o.-o.-' }, { step: tri, v: 0.5 }).dr('dr', 36, 8, { tri: 'x...........' }, { step: tri, v: 0.45 }).arp('mar', 0, 44, "0' 1 2 1 2 3 0' 1 2 3 2 1", { step: tri, lo: 47, hi: 66, v: 0.55, ring: 0.4 }).dr('pk', 0, 44, { taiko: 'x..o..x..o.o', tap: '..-..-..-.oo' }, { step: tri, v: 0.55 }).arp('late', 0, 44, '3+ . . 1+ . . 2+ . . 0+ . 1+', { step: tri, lo: 55, hi: 74, v: 0.5, ring: 1 });
      S.bloom = bloomPart('garden3', 92, 2, 'koto'); return S.done();
    },
    // 4 Rootcellar: C minor, sneaky swing, bassoon and clarinet, pizzicato
    garden4() {
      const S = T.Score({ id: 'garden4', bpm: 108, beats: 4, bars: 44, loopBar: 4, swing: 0.12, ch: { bn: { inst: 'bassoon', alt: 'clarinet', gain: 0.579, pan: -0.12, rev: 0.22 }, cl: { inst: 'clarinet', alt: 'bassoon', gain: 0.452, pan: 0.2, rev: 0.28 }, pz: { inst: 'pizz', gain: 0.5, pan: 0.25, rev: 0.16 }, cel: { inst: 'celesta', gain: 0.478, pan: 0.35, rev: 0.4, dly: 0.25 }, pad: { inst: 'strings', gain: 0.17, rev: 0.4, lp: 2200 }, bass: { inst: 'bass', gain: 0.58 }, dr: { inst: 'brush', gain: 0.42, pan: -0.2, rev: 0.1 }, mar: { inst: 'marimba', gain: 0.45, pan: -0.32, rev: 0.16, layer: 'pulse' }, pk: { inst: 'frame', gain: 0.6, rev: 0.12, layer: 'pulse' }, late: { inst: 'musicbox', gain: 0.339, pan: 0.42, rev: 0.4, dly: 0.25, layer: 'late' } } });
      const hA = 'Cm | Cm | Fm7 | G7 | Cm | Ab7 | Dm7b5 G7 | Cm', hB = 'Eb | Bb7/D | Cm7 | G7 | Ab | Eb/G | D7 | G7';
      S.h(0, 'Cm | Cm | Cm | G7').h(4, hA).h(12, hA).h(20, hB).h(28, hA).h(36, 'Fm9 | Bb9 | Ebmaj7 | Abmaj7 | Dm7b5 | G7b9 | Cm9 | G7');
      const A = "G3':.5 C4':.5 r:.5 Eb4:1 D4:.5 C4':1 | G3':.5 C4':.5 r:.5 D4:.5 Eb4':.5 D4':.5 C4:1 | Ab3':.5 C4':.5 r:.5 F4:1 Eb4:.5 C4':1 | B3:1 D4':.5 F4:1 D4':.5 B3:1 | G3':.5 C4':.5 r:.5 Eb4:1 D4:.5 C4':1 | Eb4:1 Gb4:.5 Eb4:.5 C4:1 Ab3:1 | F4:.5 Eb4:.5 D4:.5 C4:.5 B3:1 G3:1 | C4:1.5 r:2.5";
      S.mel('bn', 4, A, { v: 0.8 }).mel('cl', 4, "r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:1.5 G4:.5 C5':.5 Eb5':.5 D5':.5 C5':.5", { v: 0.6, lead: false });
      S.mel('bn', 12, A, { v: 0.8 }).mel('cl', 12, "r:2 G4':.5 C5':.5 Eb5:1 | D5:1 C5':.5 G4':.5 Eb4:2 | r:2 F4':.5 Ab4':.5 C5:1 | D5:1.5 B4:.5 G4:2 | r:2 G4':.5 C5':.5 G5:1 | Gb5:1.5 Eb5:.5 C5:2 | Ab4:1 F4:1 G4:1 F4:1 | Eb4:1 G4':.5 C5':.5 r:2", { v: 0.62, lead: false });
      S.mel('cl', 20, 'G4:.5 Bb4:.5 Eb5:1.5 D5:.5 C5:1 | D5:1.5 C5:.5 Bb4:1 F4:1 | Eb4:.5 G4:.5 C5:1.5 Bb4:.5 G4:1 | B4:2 D5:1 F5:1 | Eb5:1.5 C5:.5 Ab4:1 C5:1 | Bb4:1.5 G4:.5 Eb4:1 G4:1 | A4:1 C5:1 F#4:1 A4:1 | G4:2 B4:1 D5:1', { v: 0.78 });
      S.mel('bn', 20, 'Eb3:2 G3:2 | F3:2 D3:2 | Eb3:2 C3:2 | D3:2 G3:2 | Ab3:2 Eb3:2 | G3:2 Bb3:2 | F#3:2 C4:2 | B3:2 G3:2', { v: 0.55, lead: false });
      S.mel('bn', 28, A, { v: 0.82 }).mel('cel', 28, "r:1.5 G5':.5 r:2 | r:1.5 G5':.5 Eb5':.5 r:1.5 | r:1.5 Ab5':.5 r:2 | r:1.5 F5':.5 D5':.5 r:1.5 | r:1.5 G5':.5 r:2 | r:1.5 Gb5':.5 Eb5':.5 r:1.5 | r:4 | r:2 G5:.5 Eb5:.5 C5:1", { v: 0.6, lead: false }).mel('cl', 28, 'Eb5:4 | Eb5:2 D5:2 | C5:4 | D5:4 | Eb5:4 | Eb5:2 C5:2 | D5:2 B4:2 | C5:4', { v: 0.4, lead: false });
      S.mel('cel', 36, 'C5:1 G5:1.5 F5:.5 Eb5:1 | D5:2 F5:2 | G5:1 Bb5:1.5 G5:.5 D5:1 | C5:2 Eb5:2 | F5:1 Ab5:1.5 F5:.5 C5:1 | B4:2 D5:1 F5:1 | Eb5:1 G5:1.5 Eb5:.5 D5:1 | B4:3 r:1', { v: 0.72 });
      S.arp('pz', 0, 36, '. . 12 . . . 12 .', { lo: 55, hi: 72, v: 0.55, voices: 3, ring: 0.3 }).arp('pz', 36, 8, '0 1 2 3 2 1 2 1', { lo: 50, hi: 70, v: 0.45, ring: 0.5 });
      S.pad('pad', 12, 32, { lo: 53, hi: 74, v: 0.55 }).bass('bass', 0, 36, 'R:1 r:.5 R:.5 5:1 a:1 | R:1 5:1 8:1 a:1', { v: 0.75, leg: 0.6 }).bass('bass', 36, 8, 'R:3 5:1', { v: 0.6 });
      S.dr('dr', 0, 36, { brush: 'x...x...x...x...', tap: '....o..-....o...', wood: '..-.......-.....' }, { v: 0.52 }).dr('dr', 36, 8, { wood: 'o.....-...o.....', brush: 'x.......x.......' }, { v: 0.4 }).arp('mar', 0, 44, "0' . 1 2 0 . 2 1", { lo: 45, hi: 64, v: 0.6, ring: 0.4 }).dr('pk', 0, 44, { frame: 'x.....o.x.o...o.', tamb: '....o.......o...' }, { v: 0.62 }).arp('late', 0, 44, '3+ . 2+ . 1+ . 2+ .', { lo: 55, hi: 74, v: 0.5, ring: 1 });
      S.bloom = bloomPart('garden4', 108, -2, 'clarinet'); return S.done();
    },
    // 5 The Orrery: G minor clockwork, harpsichord sequence through the circle of fifths, strings
    garden5() {
      const S = T.Score({ id: 'garden5', bpm: 112, beats: 4, bars: 44, loopBar: 4, ch: { hp: { inst: 'harpsi', alt: 'musicbox', gain: 0.449, pan: -0.18, rev: 0.24 }, gl: { inst: 'glock', gain: 0.444, pan: 0.3, rev: 0.4, dly: 0.18 }, vl: { inst: 'strings', alt: 'fiddle', gain: 0.504, pan: 0.08, rev: 0.4 }, vc: { inst: 'cello', gain: 0.34, pan: -0.25, rev: 0.3 }, pad: { inst: 'strings', gain: 0.2, rev: 0.4, lp: 1800 }, bass: { inst: 'bass', gain: 0.481 }, tk: { inst: 'tick', gain: 0.504, pan: 0.2, rev: 0.15, hum: 0.2 }, pz: { inst: 'pizz', gain: 0.52, pan: 0.2, rev: 0.16, layer: 'pulse' }, pk: { inst: 'taiko', gain: 0.5, rev: 0.16, layer: 'pulse' }, late: { inst: 'celesta', gain: 0.339, pan: 0.42, rev: 0.4, dly: 0.2, layer: 'late' } } });
      const hA = 'Gm | Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm', hB = 'Bb | F/A | Gm7 | Dm | Eb | Bb/D | Cm7 | D7sus4 D7';
      S.h(0, 'Gm | Gm | Eb | D7').h(4, hA).h(12, hA).h(20, hB).h(28, hA).h(36, 'Gm9 | Gm9 | Ebmaj7 | Ebmaj7 | Cm9 | Cm9 | D7sus4 | D7');
      const A = 'G5:.5 D5:.5 Bb4:.5 D5:.5 G5:1 A5:.5 Bb5:.5 | Eb5:.5 C5:.5 G4:.5 C5:.5 Eb5:1 F5:.5 G5:.5 | F5:.5 C5:.5 A4:.5 C5:.5 F5:1 G5:.5 A5:.5 | D5:.5 Bb4:.5 F4:.5 Bb4:.5 D5:1 Eb5:.5 F5:.5 | Eb5:.5 Bb4:.5 G4:.5 Bb4:.5 Eb5:1 F5:.5 G5:.5 | C5:.5 A4:.5 Eb4:.5 A4:.5 C5:1 D5:.5 Eb5:.5 | D5:.5 F#4:.5 A4:.5 C5:.5 F#5:1 D5:.5 C5:.5 | Bb4:.5 A4:.5 G4:2 r:1';
      const A2 = 'G5:.5 D5:.25 G5:.25 Bb5:.5 A5:.5 G5:.5 D5:.5 A5:.5 Bb5:.5 | Eb5:.5 C5:.25 Eb5:.25 G5:.5 F5:.5 Eb5:.5 C5:.5 F5:.5 G5:.5 | F5:.5 C5:.25 F5:.25 A5:.5 G5:.5 F5:.5 C5:.5 G5:.5 A5:.5 | D5:.5 Bb4:.25 D5:.25 F5:.5 Eb5:.5 D5:.5 Bb4:.5 Eb5:.5 F5:.5 | Eb5:.5 Bb4:.25 Eb5:.25 G5:.5 F5:.5 Eb5:.5 Bb4:.5 F5:.5 G5:.5 | C5:.5 A4:.25 C5:.25 Eb5:.5 D5:.5 C5:.5 A4:.5 D5:.5 Eb5:.5 | D5:.5 A4:.25 D5:.25 F#5:.5 A5:.5 C6:.5 A5:.5 F#5:.5 D5:.5 | G5:1.5 D5:.5 Bb4:.5 G4:.5 r:1';
      S.mel('hp', 4, A, { v: 0.72 }).mel('hp', 12, A2, { v: 0.72 });
      S.mel('gl', 12, 'r:2 D6:1 Bb5:1 | r:2 C6:1 G5:1 | r:2 C6:1 A5:1 | r:2 Bb5:1 F5:1 | r:2 Bb5:1 G5:1 | r:2 A5:1 Eb5:1 | r:2 A5:1 F#5:1 | G5:3 r:1', { v: 0.6, lead: false }).mel('vc', 12, 'G3:4 | Eb4:2 C4:2 | A3:2 C4:2 | D4:4 | Bb3:2 G3:2 | A3:2 C4:2 | F#3:2 A3:2 | G3:4', { v: 0.62, lead: false });
      S.mel('vl', 20, 'F5:2 Bb5:1 A5:1 | C6:1.5 Bb5:.5 A5:2 | Bb5:1 G5:1 D5:2 | F5:2 A5:2 | G5:1.5 F5:.5 Eb5:1 G5:1 | F5:2 D5:1 Bb4:1 | Eb5:1.5 F5:.5 G5:1 C5:1 | G5:2 F#5:2', { v: 0.82 });
      S.arp('hp', 20, 8, "0' 1 2 3 2 1 2 1 0' 1 2 3 0+ 3 2 1", { step: 0.25, lo: 55, hi: 76, v: 0.42, ring: 0.4 });
      S.mel('hp', 28, A2, { v: 0.7 }).mel('vl', 28, 'D5:4 | Eb5:3 D5:1 | C5:3 Eb5:1 | D5:2 F5:2 | G5:3 F5:1 | Eb5:2 C5:2 | D5:2 F#5:2 | G5:4', { v: 0.68, lead: false }).mel('gl', 28, 'Bb5:1 D6:1 r:2 | G5:1 C6:1 r:2 | A5:1 C6:1 r:2 | F5:1 Bb5:1 r:2 | G5:1 Bb5:1 r:2 | Eb5:1 A5:1 r:2 | F#5:1 A5:1 C6:1 A5:1 | G5:3 r:1', { v: 0.55, lead: false });
      S.mel('gl', 36, 'G4:1 D5:1.5 C5:.5 Bb4:1 | A4:3 r:1 | G4:1 D5:1.5 C5:.5 Bb4:1 | G4:3 r:1 | G4:1 Eb5:1.5 D5:.5 C5:1 | Bb4:2 D5:2 | C5:1 D5:1 G5:1 A5:1 | F#5:3 r:1', { v: 0.7, tr: 12 }).mel('vc', 36, 'G3:4 | D4:4 | Eb4:4 | Bb3:4 | C4:4 | G3:4 | A3:4 | F#3:4', { v: 0.55, lead: false });
      S.pad('pad', 4, 40, { lo: 53, hi: 74, v: 0.55 }).bass('bass', 4, 32, 'R:.5 r:.5 5:.5 r:.5 R:.5 r:.5 8:.5 a:.5 | R:1 5:1 R:1 a:1', { v: 0.74, leg: 0.7 }).bass('bass', 36, 8, 'R:4', { v: 0.55 });
      S.dr('tk', 0, 44, { tick: 'x.-.o.-.x.-.o.--' }, { v: 0.7 }).dr('tk', 0, 44, { wood: '....-.......-...' }, { v: 0.5, tune: { wood: 5 } }).dr('tk', 4, 32, { kick: 'x.......x.......', ride: '..o...o...o...o.' }, { v: 0.55 });
      S.arp('pz', 0, 44, "0' 0 2 1 0 2 1 2", { lo: 43, hi: 62, v: 0.62, voices: 3, ring: 0.35 }).dr('pk', 0, 44, { taiko: 'x.....x.o...o.o.', tamb: '....o.......o.-.' }, { v: 0.58 }).arp('late', 0, 44, '3+ 2+ 1+ 2+ 3+ 1+ 2+ 0+', { step: 0.5, lo: 55, hi: 74, v: 0.42, ring: 0.7 });
      S.bloom = bloomPart('garden5', 112, 5, 'harpsi'); return S.done();
    },
    // 6 Moonwell: B minor, the motif grown to full size: strings, choir, horn
    garden6() {
      const S = T.Score({ id: 'garden6', bpm: 100, beats: 4, bars: 44, loopBar: 4, ch: { vl: { inst: 'strings', gain: 0.65, pan: -0.05, rev: 0.45 }, ch: { inst: 'choir', gain: 0.241, rev: 0.55 }, hn: { inst: 'horn', alt: 'cello', gain: 0.404, pan: -0.25, rev: 0.4 }, harp: { inst: 'harp', gain: 0.357, pan: 0.28, rev: 0.32 }, cel: { inst: 'celesta', alt: 'musicbox', gain: 0.676, pan: 0.38, rev: 0.45, dly: 0.25 }, bass: { inst: 'bass', gain: 0.5 }, vc: { inst: 'cello', gain: 0.359, pan: 0.2, rev: 0.35 }, dr: { inst: 'taiko', gain: 0.4, rev: 0.25 }, str: { inst: 'pizz', gain: 0.5, pan: -0.2, rev: 0.2, layer: 'pulse' }, pk: { inst: 'taiko', gain: 0.463, rev: 0.2, layer: 'pulse' }, late: { inst: 'glock', gain: 0.311, pan: 0.42, rev: 0.45, dly: 0.25, layer: 'late' } } });
      const hA = 'Bm | Gmaj7 | D | A | Em7 | Bm/D | Gmaj7 | F#sus4 F#', hB = 'D | A/C# | Bm7 | F#m7 | Gmaj7 | D/F# | Em7 | A7sus4 A7';
      S.h(0, 'Bm | Bm/A | Gmaj7 | F#').h(4, hA).h(12, hA).h(20, hB).h(28, hA).h(36, 'Gmaj7 | Gmaj7 | A6 | A6 | Bm9 | Bm9 | F#7sus4 | F#7');
      const A = 'B4:1 F#5:1.5 E5:.5 D5:1 | D5:1.5 C#5:.5 B4:2 | A4:1 F#5:1.5 E5:.5 D5:1 | E5:3 C#5:1 | E5:1 B5:1.5 A5:.5 G5:1 | F#5:1.5 E5:.5 D5:2 | D5:1 G5:1 F#5:1 B5:1 | B5:2 A#5:2';
      S.mel('cel', 4, A, { v: 0.76 }).mel('vl', 12, A, { v: 0.8 });
      S.mel('cel', 12, 'r:3 F#6:.5 D6:.5 | r:3 D6:.5 B5:.5 | r:3 A5:.5 D6:.5 | r:2 A5:.5 C#6:.5 E6:1 | r:3 G6:.5 E6:.5 | r:3 F#6:.5 D6:.5 | r:3 B5:.5 D6:.5 | r:2 C#6:.5 A#5:.5 F#5:1', { v: 0.55, lead: false }).mel('vc', 12, 'D4:3 F#4:1 | G4:2 B3:2 | F#4:3 A3:1 | C#4:2 E4:2 | G4:3 E4:1 | D4:2 F#4:2 | B3:2 D4:2 | F#4:4', { v: 0.6, lead: false });
      S.mel('hn', 20, 'F#4:1.5 G4:.5 A4:2 | E4:1.5 F#4:.5 E4:1 C#4:1 | D4:1.5 E4:.5 F#4:1 B4:1 | A4:2 F#4:1 C#4:1 | B3:1 D4:1 G4:1.5 F#4:.5 | A4:2 F#4:1 D4:1 | G4:1.5 F#4:.5 E4:1 G4:1 | D4:2 C#4:2', { v: 0.82 }).mel('vl', 20, 'A5:4 | A5:2 E5:2 | F#5:3 D5:1 | C#5:4 | D5:2 B4:2 | A4:2 D5:2 | E5:3 B4:1 | G5:2 E5:2', { v: 0.55, lead: false });
      S.mel('vl', 28, A, { v: 0.85 }).mel('hn', 28, 'F#4:3 D4:1 | B3:3 D4:1 | F#4:3 A4:1 | A4:2 E4:2 | G4:3 B4:1 | F#4:4 | G4:2 D4:2 | C#4:2 F#4:2', { v: 0.68, lead: false }).mel('cel', 28, A, { v: 0.5, tr: 12, lead: false });
      S.mel('cel', 36, 'B5:1 G5:1 D5:1 F#5:1 | B4:3 r:1 | C#6:1 A5:1 E5:1 F#5:1 | C#5:3 r:1 | B4:1 F#5:1.5 E5:.5 D5:1 | C#5:3 r:1 | B4:1 E5:1 F#5:1 B5:1 | A#5:3 r:1', { v: 0.68 });
      S.arp('harp', 0, 36, "0' 1 2 3 0+ 3 2 1 0 1 2 3 1+ 3 2 1", { step: 0.25, lo: 47, hi: 71, v: 0.42, ring: 1.3 }).arp('harp', 36, 8, "0' 1 2 3 0+ 1+ 2+ 3+ 2+ 1+ 0+ 3 2 1 2 1", { step: 0.25, lo: 47, hi: 71, v: 0.46, ring: 1.6 });
      S.pad('ch', 0, 44, { lo: 54, hi: 76, v: 0.58 }).bass('bass', 4, 8, 'R:3 5:1', { v: 0.62 }).bass('bass', 12, 24, "R':1.5 R:.5 5:1 a:1", { v: 0.75 }).bass('bass', 36, 8, 'R:4', { v: 0.6 });
      S.dr('dr', 12, 24, { taiko: 'x.....o.x.......', shaker: '--o---o---o---o-' }, { v: 0.52 }).dr('dr', 11, 1, { cym: 'x...............' }, { v: 0.6 }).dr('dr', 27, 1, { cym: 'x...............' }, { v: 0.7 }).dr('dr', 36, 8, { tri: 'x.......-.......' }, { v: 0.45 });
      S.arp('str', 0, 44, "0' 0 0 1 0 0 2 1", { lo: 42, hi: 62, v: 0.62, voices: 3, ring: 0.35 }).dr('pk', 0, 44, { taiko: 'x..x..x.x..x..oo', tap: '....o.......o.-o' }, { v: 0.6 }).arp('late', 0, 44, '3+ . 1+ 2+ . 0+ 1+ .', { lo: 55, hi: 74, v: 0.48, ring: 1 });
      S.bloom = bloomPart('garden6', 100, -3, 'strings', 0); return S.done();
    },
  };
  const GAIN = { 'garden2-bloom': -2.4, 'garden1-bloom': -1.7, 'garden3-bloom': -1.8, 'garden4-bloom': -2.5, garden1: 0, garden3: 0, 'garden5-bloom': -2.1, garden5: 0, 'garden6-bloom': -1.8, title: 1.2, garden4: 0.7, garden2: -0.9, ending: -0.3, garden6: -1.7 }; // per-track trim in dB, written by tools/loudness.mjs --fit
  const TRIM = { dew: -1.8, flower: -4.8, bloomEnd: -2, unravel: 1.2, flit: 2.3, flitReady: 1, turn: 1, giftSpawn: 0, gift: 0.5, extraLife: -2.2, death: -0.5, ready: -4.6, go: -1.7, clear: -3, phase: -5.9, release: 0, home: -1.3, near: 0, ui_move: 0.8, ui_ok: -0.5, ui_back: -0.7, ui_error: -0.8, ui_start: -5.5, ui_gameover: -2, ui_score: -3 }; // per-effect trim in dB, written by tools/loudness.mjs --fit
  const BED = { title: ['bed_hedge', 0.1], garden1: ['bed_hedge', 0.16], garden2: ['bed_glass', 0.16], garden3: ['bed_koi', 0.16], garden4: ['bed_root', 0.18], garden5: ['bed_orrery', 0.16], garden6: ['bed_well', 0.16], ending: ['bed_hedge', 0.12] };
  const DEWINST = { garden1: 'harp', garden2: 'marimba', garden3: 'koto', garden4: 'pizz', garden5: 'musicbox', garden6: 'celesta' };

  /* ---------------- game side ---------------- */
  function create(ctx, musicBus, sfxBus, opt = {}) {
    const E = T.Engine(ctx, musicBus, sfxBus, { extra, exact: (n) => EXTRA.has(n), hall: 2.7, hallBright: 0.55, sfxGain: 1, ...opt }), tracks = {}, now = () => ctx.currentTime;
    const A = { E, tracks, cur: 'none' }; let playing = null, pending = null, pendT = 0, bloomQ = null, bloomOn = false, bed = null, dew = { t: -9, i: 0 }, lastTurn = -9, lastNear = -9, lastHeart = -9, inten = { d: 0, b: 0, l: 1 };
    A.track = (id) => { if (!comp[id]) return null; if (!tracks[id]) { const t = comp[id](); t.gain = Math.pow(10, (GAIN[id] || 0) / 20); if (t.bloom) t.bloom.gain = Math.pow(10, (GAIN[id + '-bloom'] ?? GAIN[id] ?? 0) / 20); tracks[id] = t; } return tracks[id]; };
    A.preload = (id) => { const t = A.track(id); if (t) E.needTrack(t); };
    A.music = (id) => { if (id === A.cur) return; A.cur = id; const t = A.track(id); if (bed && (!BED[id] || BED[id][0] !== bed.inst)) { bed.stop(); bed = null; } if (BED[id] && !bed) bed = E.bed(...BED[id]); else if (bed) bed.level(BED[id][1]); if (!t) { pending = null; if (playing) { playing.stop(now() + 0.05, 1); playing = null; } stopBloom(); return; } E.needTrack(t); E.trim((k) => t.ev.some((e) => k.startsWith((e.inst || t.ch[e.ch].inst) + '|'))); pending = t; pendT = now(); A.tick(); };
    const stopBloom = () => { if (bloomQ) { bloomQ.stop(now() + 0.02, 0.5); bloomQ = null; } bloomOn = false; };
    const layers = () => { if (!playing) return; const b = bloomOn ? 0 : 1, s = Math.max(0, Math.min(1, (inten.d - 0.08) / 0.72)); playing.layer('calm', bloomOn ? 0.04 : 1, bloomOn ? 0.12 : 0.5); playing.layer('pulse', b * s * s * (3 - 2 * s), 0.45); playing.layer('late', b * Math.max(0, Math.min(1, (0.3 - inten.l) / 0.15)), 1.2); };
    A.intensity = (d = 0, b = 0, l = 1) => { inten = { d, b, l }; if (!playing) return; const want = b > 0.001 && !!playing.tr.bloom; if (want !== bloomOn) { if (want) { bloomOn = true; E.needTrack(playing.tr.bloom); bloomQ = E.start(playing.tr.bloom, playing.nextBeat(1), { fade: 0.03 }); } else stopBloom(); } layers(); };
    A.tick = () => { if (bed) bed.try(); if (pending && (E.ready(pending, 9) || now() - pendT > 3)) { const t0 = playing ? playing.nextBeat(1) : now() + 0.09; if (playing) playing.stop(t0, 0.9); stopBloom(); playing = E.start(pending, t0, { fade: 0.03 }); for (const n of ['pulse', 'late']) { const l = playing.layers[n]; if (l) { l.v = 0; for (const x of [l.g, l.r, l.d]) x.gain.setValueAtTime(0, 0); } } pending = null; layers(); } E.pump(0.3); };
    A.playing = () => playing;
    const hAt = (tr, b) => { let r = tr.harm[0]; for (const h of tr.harm) { if (h.t <= b + 0.02) r = h; else break; } return r; };
    const harmony = () => { const q = bloomOn && bloomQ ? bloomQ : playing; return q && q.tr.harm.length ? hAt(q.tr, q.pos(now() + 0.02)) : T.parseChord('Dm'); };
    // notes of the current chord, ascending, from about lo
    const chordNotes = (lo, n) => { const h = harmony(), pcs = h.pcs.length > 3 ? h.pcs : [...h.pcs, (h.root + (h.q[0] === 'm' && !h.q.startsWith('maj') ? 10 : 2)) % 12], o = []; for (let m = lo; o.length < n; m++) if (pcs.includes(m % 12)) o.push(m); return o; };
    A.chordNotes = chordNotes;
    const fit = (m) => { const pcs = harmony().pcs; for (let d = 0; d < 6; d++) { if (pcs.includes((m + d) % 12)) return m + d; if (pcs.includes((m - d) % 12)) return m - d; } return m; };
    const pan = (e, S) => (S && S.maze && e.x != null ? Math.max(-0.7, Math.min(0.7, (e.x / S.maze.w - 0.5) * 1.3)) : 0), run = (inst, notes, v, gap, o = {}) => notes.forEach((n, i) => E.sfx(inst, n, v * (0.85 + 0.15 * (i / notes.length)), { ...o, dt: (o.dt || 0) + i * gap }));
    const CONTOUR = [0, 1, 2, 3, 2, 3, 4, 5, 4, 3, 4, 5, 6, 5, 4, 2, 3, 2, 1, 2, 4, 3, 5, 4, 3, 2, 1, 2], VO = { bramble: -3, hush: 0, loom: -7, fidget: 4 };
    const EV = {
      // eating a row is a melody: the next note of the sounding chord, nudged (at most 50 ms) onto the sixteenth grid
      dew(e, S) { const t = now(), gap = t - dew.t; if (gap < 0.075) return; if (gap > 0.6) dew.i = ((dew.i & 3) * 2) % CONTOUR.length; dew.t = t; const c = chordNotes(74, 7), m = c[CONTOUR[dew.i++ % CONTOUR.length] % 7]; let t0 = t + 0.004; const q = bloomOn && bloomQ ? bloomQ : playing; if (q) { const g = q.spb / 4, b = (t - q.t0) / g, nx = (Math.ceil(b) - b) * g; if (nx < 0.05) t0 = t + Math.max(0.004, nx); } const inst = bloomOn ? 'glock' : DEWINST[A.cur] || 'harp'; E.sfx(inst, bloomOn ? m + (m < 82 ? 12 : 0) : m, (dew.i % 4 === 1 ? 0.3 : 0.23) * (inst === 'glock' ? 0.8 : 1), { t: t0, pan: pan(e, S), send: 0.3, layer: 0 }); },
      flower(e, S) { E.sfx('bloomup', 60, 0.72, { send: 0.3 }); run('harp', chordNotes(62, 9), 0.4, 0.038, { send: 0.35 }); },
      bloomEnd() { run('celesta', chordNotes(62, 6).reverse().slice(0, 5), 0.3, 0.07, { send: 0.4, layer: 0 }); E.sfx('silk', 60, 0.2); },
      unravel(e, S) { const k = Math.min(3, Math.max(0, (e.chain || 1) - 1)), p = pan(e, S); E.sfx('unravel', 60 + k * 3, 0.62, { pan: p, send: 0.3 }); run('glock', chordNotes(79 + k * 3, 5 + k), 0.36, 0.055, { dt: 0.05, pan: p, send: 0.4 }); E.sfx('sub', 60, 0.4); },
      flit(e, S) { E.sfx('flit', 60, 0.62, { pan: pan(e, S), send: 0.2, rate: 0.95 + Math.random() * 0.1 }); E.sfx('celesta', chordNotes(79, 3)[2], 0.22, { send: 0.4 }); },
      flitReady() { const c = chordNotes(76, 4); E.sfx('celesta', c[0], 0.34, { send: 0.35 }); E.sfx('celesta', c[2], 0.4, { dt: 0.08, send: 0.35 }); },
      turn() { const t = now(); if (t - lastTurn < 0.12) return; lastTurn = t; E.sfx('wing', 60, 0.085, { rate: 0.9 + Math.random() * 0.25, layer: (Math.random() * 3) | 0, send: 0.05 }); },
      giftSpawn(e, S) { run('musicbox', [81, 86, 88, 93].map(fit), 0.36, 0.11, { pan: pan(e, S), send: 0.4 }); },
      gift(e, S) { const p = pan(e, S); if (e.type === 'frost') { E.sfx('frost', 60, 0.6, { send: 0.3 }); run('glock', chordNotes(84, 4).reverse(), 0.28, 0.09, { send: 0.4 }); } else if (e.type === 'veil') { E.sfx('silk', 60, 0.6, { send: 0.4 }); run('harp', chordNotes(60, 7).reverse(), 0.36, 0.06, { send: 0.45, layer: 0 }); } else if (e.type === 'honey') EV.extraLife(e, S); else { run('glock', chordNotes(76, 4), 0.42, 0.07, { pan: p, send: 0.35 }); E.sfx('vibra', chordNotes(64, 1)[0], 0.4, { send: 0.3 }); } },
      extraLife() { const c = chordNotes(67, 8); run('musicbox', [c[0], c[2], c[1], c[3], c[4], c[6], c[7]], 0.5, 0.095, { send: 0.4 }); run('strings', c.slice(0, 3), 0.3, 0.02, { dur: 0.9, send: 0.4 }); },
      death(e, S) { E.sfx('fall', 60, 0.8, { pan: pan(e, S), send: 0.35 }); [[74, 0], [69, 0.2], [67, 0.4], [65, 0.6], [62, 0.95]].forEach(([m, dt]) => E.sfx('harp', m, 0.42, { dt: 0.12 + dt, send: 0.45, layer: 0 })); if (playing) { const g = E.musicIn.gain, t = now(); g.cancelScheduledValues(t); g.setTargetAtTime(0.25, t, 0.08); g.setTargetAtTime(1, t + 1.6, 0.6); } },
      ready() { run('harp', chordNotes(57, 5), 0.42, 0.13, { send: 0.35 }); },
      go() { run('celesta', chordNotes(74, 3), 0.42, 0.03, { send: 0.35 }); E.sfx('wing', 60, 0.35); },
      clear() { stopBloom(); if (playing) { playing.stop(now() + 0.05, 0.7); playing = null; A.cur = 'none'; } [[62, 0], [69, 0.16], [67, 0.32], [66, 0.48], [69, 0.72], [74, 0.88], [78, 1.04], [81, 1.2], [86, 1.36]].forEach(([m, d]) => { E.sfx('musicbox', m + 12, 0.5, { dt: d, send: 0.4 }); E.sfx('harp', m, 0.5, { dt: d, send: 0.35 }); }); [50, 57, 62, 66, 69].forEach((m) => E.sfx('strings', m, 0.32, { dt: 0.7, dur: 1.9, send: 0.4, rel: 0.5 })); E.sfx('bloomup', 60, 0.4, { dt: 0.25 }); },
      over() { ui.gameover(); },
      phase(e) { if (e.mode === 'hunt') E.sfx('ghost', 55, 0.26, { send: 0.5 }); },
      release(e, S) { E.sfx('ghost', 60 + (VO[e.id] || 0), 0.3, { pan: pan(e, S), send: 0.45 }); },
      home(e) { E.sfx('ghost', 67 + (VO[e.id] || 0), 0.18, { send: 0.4 }); E.sfx('celesta', chordNotes(72, 1)[0], 0.2, { send: 0.4, layer: 0 }); },
      near(e, S) { const t = now(); if (t - lastNear > 0.5) { lastNear = t; E.sfx('whoosh', 60 + (VO[e.id] || 0), 0.5, { pan: pan(e, S), send: 0.2 }); } if (t - lastHeart > 1.2) { lastHeart = t; E.sfx('heart', 60, 0.45, { send: 0 }); } },
    };
    let mv = 0, overT = -9; const ui = {
      move() { E.sfx('musicbox', [81, 84, 86, 88][mv++ % 4], 0.2, { send: 0.2, layer: 0 }); E.sfx('wing', 64, 0.1, { layer: mv % 3 }); }, ok() { E.sfx('musicbox', 81, 0.4, { send: 0.3 }); E.sfx('musicbox', 88, 0.42, { dt: 0.07, send: 0.35 }); E.sfx('harp', 69, 0.3, { send: 0.3 }); }, back() { E.sfx('musicbox', 81, 0.32, { send: 0.25 }); E.sfx('musicbox', 74, 0.32, { dt: 0.07, send: 0.3 }); }, error() { E.sfx('pizz', 50, 0.5); E.sfx('pizz', 49, 0.5, { dt: 0.09 }); },
      start() { run('harp', [50, 57, 62, 65, 69, 74, 77, 81, 86, 89], 0.45, 0.05, { send: 0.4 }); E.sfx('bloomup', 60, 0.35); },
      gameover() { if (now() - overT < 2) return; overT = now(); [[74, 0], [81, 0.45], [79, 1.1], [77, 1.35], [76, 1.8], [74, 2.7]].forEach(([m, d]) => { E.sfx('musicbox', m, 0.46, { dt: d, send: 0.5 }); E.sfx('harp', m - 12, 0.4, { dt: d, send: 0.4, layer: 0 }); }); [[50, 0], [46, 1.1], [45, 1.8], [50, 2.7]].forEach(([m, d], i) => [0, 7, 12].forEach((k) => E.sfx('cello', m + k, 0.24, { dt: d, dur: i === 3 ? 1.8 : 0.9, send: 0.4 }))); },
      score() { run('glock', [74, 78, 81, 86, 90], 0.38, 0.08, { send: 0.35 }); },
    };
    const trim = (k, f) => { E.k = Math.pow(10, (TRIM[k] || 0) / 20); try { f(); } finally { E.k = 1; } }; A.trims = TRIM; A.event = (e, S) => { const f = e && EV[e.t]; if (f) trim(e.t, () => f(e, S)); }; A.ui = (id) => { if (ui[id]) trim('ui_' + id, ui[id]); }; A.events = Object.keys(EV); A.uis = Object.keys(ui);
    A.warm = () => { for (const i of ['bloomup', 'unravel', 'fall', 'whoosh', 'heart', 'flit', 'frost', 'silk', 'ghost', 'sub']) for (const l of [0, 1]) E.need(i, 60, l); for (const l of [0, 1, 2]) E.need('wing', 60, l); for (let m = 45; m <= 96; m += 3) { E.need('musicbox', m, 0); E.need('harp', m, 0); if (m > 60) { E.need('celesta', m, 0); E.need('glock', m, 0); } } for (const v of [3, 6, 9]) E.need('unravel', 60 + v, 0); for (const g in VO) { E.need('ghost', 60 + VO[g], 0); E.need('ghost', 67 + VO[g], 0); E.need('whoosh', 60 + VO[g], 0); } E.need('ghost', 55, 0); };
    return A;
  }

  /* public contract: nothing throws, everything before init is remembered or ignored */
  let I = null, want = 'none', timer = 0; const safe = (f) => { try { return f(); } catch (e) { if (!safe.told) { safe.told = 1; console.warn('audio:', e); } } };
  MW.Audio = {
    init(ctx, musicBus, sfxBus) { if (I || !ctx) return; safe(() => { I = create(ctx, musicBus, sfxBus); timer = setInterval(() => safe(I.tick), 45); I.music(want); I.warm(); }); },
    music(id) { want = id; if (I) safe(() => I.music(id)); }, preload(id) { if (I) safe(() => I.preload(id)); },
    intensity(d, b, l) { if (I) safe(() => I.intensity(d, b, l)); }, event(e, S) { if (I && I.E.ctx.state === 'running') safe(() => I.event(e, S)); }, ui(id) { if (I) safe(() => I.ui(id)); },
    get ready() { return !!I; }, _create: create, _ids: Object.keys(comp), _comp: comp, _gain: GAIN, _i: () => I,
  };
})(typeof window !== 'undefined' ? window : globalThis);
