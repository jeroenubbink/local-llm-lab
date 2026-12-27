/* EMBERLING — src/audio.js
   Every sound in this game is synthesised at runtime by the Web Audio API.
   There is not one audio file in the folder and nothing is fetched.

   Two parts:
     1. A tiny synth (osc + noise + envelopes + convolution reverb made of
        decaying noise) with named sound effects.
     2. A 16th-note step sequencer that plays a different original piece for
        each area: MOSSGRAVE is a slow 6/8 folk waltz in Dorian, the FOUNDRY a
        7/8 mechanical loop with side-chained pads, the CAVERNS a slow underwater
        4/4 with heavy reverb and a clarinet-ish lead, the SPIRE a fast 16th
        storm in Phrygian dominant, plus a title theme, a boss cue, a victory
        fanfare and a warm ending theme.
*/
(function (PL) {
  'use strict';

  var ctx = null, master = null, comp = null, musicBus = null, sfxBus = null, verb = null, verbSend = null;
  var noiseBuf = null;
  var failed = false, started = false;
  var wantMusic = true, wantSfx = true;

  /* ---------- setup ---------- */
  function init() {
    if (ctx || failed) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { failed = true; return; }
    try { ctx = new AC(); } catch (e) { failed = true; return; }

    master = ctx.createGain(); master.gain.value = 0.9;
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 3.4;
    comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); comp.connect(ctx.destination);

    musicBus = ctx.createGain(); musicBus.gain.value = 0.0; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.95; sfxBus.connect(master);

    verb = ctx.createConvolver(); verb.buffer = impulse(2.6, 2.4);
    verbSend = ctx.createGain(); verbSend.gain.value = 0.24;
    verbSend.connect(verb); verb.connect(musicBus); verb.connect(master);

    noiseBuf = makeNoise(2.0);
  }

  /* ---------- tension layer ----------
     A pair of detuned low saws behind the score that only arrives when the run
     gets dangerous: the boss, or a single heart left. It is mixed through the
     music bus level, so muting the music mutes it too. */
  var tensOn = false, tensG = null, tensWanted = 0;
  function tensionNodes() {
    if (tensOn || !ctx) return tensOn;
    tensG = ctx.createGain(); tensG.gain.value = 0.0001;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 230; lp.Q.value = 4;
    var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
    var o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55; o2.detune.value = 21;
    var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.55;
    var lfoG = ctx.createGain(); lfoG.gain.value = 14;
    lfo.connect(lfoG); lfoG.connect(o2.frequency);
    o1.connect(lp); o2.connect(lp); lp.connect(tensG);
    tensG.connect(master);
    try { o1.start(); o2.start(); lfo.start(); } catch (e) { }
    tensOn = true;
    return tensOn;
  }
  function setTension(v) {
    tensWanted = Math.max(0, Math.min(1, v || 0));
    if (!ctx) return;
    if (tensWanted > 0.01 && !tensionNodes()) return;
    if (!tensG) return;
    var target = Math.max(0.0001, (wantMusic ? 1 : 0) * tensWanted * 0.085);
    var t = ctx.currentTime;
    if (Math.abs(target - tensG.gain.value) < 0.0015) return;
    tensG.gain.cancelScheduledValues(t);
    tensG.gain.setTargetAtTime(target, t, 0.4);
  }

  function impulse(len, decay) {
    var n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c);
      for (var i = 0; i < n; i++) {
        var t = i / n;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (1 - t * 0.2);
      }
    }
    return b;
  }
  function makeNoise(sec) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function resume() {
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { } }
  }

  /* ---------- primitives ---------- */
  function env(node, t, a, d, peak, sus, rel, end) {
    var g = node.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    if (sus != null) { g.exponentialRampToValueAtTime(Math.max(0.0001, sus), t + a + d); g.exponentialRampToValueAtTime(0.0001, t + a + d + rel); }
    else g.exponentialRampToValueAtTime(0.0001, t + a + d);
    return t + (end || a + d + (rel || 0));
  }

  function tone(t, o) {
    if (!ctx) return;
    var osc = ctx.createOscillator();
    osc.type = o.wave || 'square';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1 != null) {
      if (o.exp !== false) osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.f1), t + o.dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(8, o.f1), t + o.dur);
    }
    if (o.detune) osc.detune.value = o.detune;
    var g = ctx.createGain();
    var lp = null;
    if (o.lp) {
      lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(o.lp, t);
      if (o.lp1 != null) lp.frequency.exponentialRampToValueAtTime(Math.max(60, o.lp1), t + o.dur);
      lp.Q.value = o.q || 1;
    }
    osc.connect(g);
    var out = g;
    if (lp) { g.connect(lp); out = lp; }
    var dest = o.bus === 'music' ? musicBus : sfxBus;
    out.connect(dest);
    var wet = o.wet == null ? 0 : o.wet;
    if (wet) { var wg = ctx.createGain(); wg.gain.value = wet; out.connect(wg); wg.connect(verbSend); }
    var peak = o.g == null ? 0.25 : o.g;
    env(g, t, o.a == null ? 0.004 : o.a, o.dur, peak, o.sus, o.rel == null ? 0.05 : o.rel);
    osc.start(t);
    osc.stop(t + o.dur + (o.sus ? (o.rel || 0.05) : (o.rel || 0.05)) + 0.05);
    return osc;
  }

  function noise(t, o) {
    if (!ctx) return;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = o.rate || 1;
    var f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 900, t);
    if (o.f1 != null) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1), t + o.dur);
    f.Q.value = o.q == null ? 1.2 : o.q;
    var g = ctx.createGain();
    src.connect(f); f.connect(g);
    var dest = o.bus === 'music' ? musicBus : sfxBus;
    g.connect(dest);
    if (o.wet) { var wg = ctx.createGain(); wg.gain.value = o.wet; g.connect(wg); wg.connect(verbSend); }
    env(g, t, o.a == null ? 0.003 : o.a, o.dur, o.g == null ? 0.2 : o.g, null, 0.03);
    src.start(t, Math.random() * 1.5);
    src.stop(t + o.dur + 0.08);
  }

  var midi = (function () {
    var NAMES = { C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11 };
    return function (n) {
      var m = /^([A-G][#B]?)(-?\d)$/.exec(n);
      if (!m) return 69;
      return (parseInt(m[2], 10) + 1) * 12 + NAMES[m[1].toUpperCase()];
    };
  })();
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- sequencer ---------- */
  var song = null, songStep = 0, nextTime = 0, timer = null, playing = false, cur = null, gainRamp = 0;

  function stepDur() { return 60 / song.bpm / 4; }

  function scaleNote(root, scale, deg) {
    var n = scale.length, o = Math.floor(deg / n), d = ((deg % n) + n) % n;
    return root + 12 * o + scale[d];
  }

  function schedule() {
    if (!playing || !song || !ctx) return;
    var ahead = ctx.currentTime + 0.12;
    var guard = 0;
    while (nextTime < ahead && guard++ < 64) {
      playStep(song, songStep, nextTime);
      nextTime += stepDur();
      songStep = (songStep + 1) % (song.len * 16);
    }
  }

  function playStep(s, step, t) {
    var bar = Math.floor(step / 16) % s.prog.length;
    var s16 = step % 16;
    var ch = s.prog[bar];
    var root = s.root;

    // --- drums
    if (s.drums) {
      var D = s.drums;
      if (D.k && D.k.indexOf(s16) >= 0) kick(t, D.gk == null ? 0.72 : D.gk);
      if (D.s && D.s.indexOf(s16) >= 0) snare(t, D.gs == null ? 0.34 : D.gs);
      if (D.h && D.h.indexOf(s16) >= 0) hat(t, D.gh == null ? 0.12 : D.gh, s16 % 4 === 2);
      if (D.o && D.o.indexOf(s16) >= 0) toms(t);
    }

    // --- bass
    if (s.bass) {
      var bv = s.bass[s16];
      if (bv !== 0 && bv != null) {
        var deg = ch + (bv === 1 ? 0 : bv === 2 ? 4 : bv === 3 ? 7 : bv === 4 ? 2 : bv === 5 ? 5 : 0);
        bassNote(t, hz(scaleNote(root - 12, s.scale, deg)), stepDur() * (s.bassLen || 2.2), s.bassGain == null ? 0.3 : s.bassGain, s.bassWave || 'triangle');
      }
    }

    // --- arpeggio / pick pattern
    if (s.arp) {
      var av = s.arp[s16];
      if (av !== 0 && av != null) {
        var adeg = ch + [0, 2, 4, 6, 7, 4, 2, 9][av % 8] + (av > 8 ? 7 : 0);
        pluck(t, hz(scaleNote(root, s.scale, adeg)), stepDur() * (s.arpLen || 1.6),
          s.arpGain == null ? 0.075 : s.arpGain, s.arpWave || 'square', s.arpWet == null ? 0.3 : s.arpWet);
      }
    }

    // --- pad chord, one per bar
    if (s.pad && s16 === 0) {
      var dur = stepDur() * 16 * (s.padBars || 1);
      for (var i = 0; i < 3; i++) {
        padVoice(t, hz(scaleNote(root, s.scale, ch + [0, 2, 4][i])), dur, s.padGain == null ? 0.05 : s.padGain, s.padWave || 'sawtooth');
      }
    }

    // --- lead melody: array of [stepWithinLoop, degreeDelta, lengthSteps]
    if (s.lead) {
      var loop = s.leadLen || 32;
      var pos = step % loop;
      for (var j = 0; j < s.lead.length; j++) {
        var e = s.lead[j];
        if (e[0] === pos) {
          leadVoice(t, hz(scaleNote(root + (s.leadOct || 12), s.scale, ch + e[1])), stepDur() * e[2],
            s.leadGain == null ? 0.11 : s.leadGain, s.leadWave || 'triangle');
        }
      }
    }
  }

  function kick(t, g) {
    tone(t, { wave: 'sine', f0: 150, f1: 42, dur: 0.16, g: g, a: 0.002, rel: 0.03, bus: 'music' });
    noise(t, { type: 'bandpass', f0: 900, f1: 200, dur: 0.03, g: g * 0.16, bus: 'music' });
  }
  function snare(t, g) {
    noise(t, { type: 'bandpass', f0: 1750, f1: 900, dur: 0.13, g: g, q: 0.8, bus: 'music', wet: 0.22 });
    tone(t, { wave: 'triangle', f0: 210, f1: 150, dur: 0.06, g: g * 0.45, bus: 'music' });
  }
  function hat(t, g, open) {
    noise(t, { type: 'highpass', f0: open ? 6500 : 8200, dur: open ? 0.13 : 0.035, g: g, bus: 'music', wet: 0.1 });
  }
  function toms(t) {
    tone(t, { wave: 'sine', f0: 260, f1: 150, dur: 0.16, g: 0.22, bus: 'music', wet: 0.25 });
  }
  function bassNote(t, f, dur, g, wave) {
    tone(t, { wave: wave, f0: f, dur: dur * 0.9, g: g, a: 0.006, rel: 0.06, bus: 'music', lp: 900, lp1: 260, q: 3 });
    tone(t, { wave: 'sine', f0: f / 2, dur: dur * 0.8, g: g * 0.5, a: 0.008, rel: 0.05, bus: 'music' });
  }
  function pluck(t, f, dur, g, wave, wet) {
    tone(t, { wave: wave, f0: f, dur: dur, g: g, a: 0.002, rel: 0.08, bus: 'music', lp: 5200, lp1: 700, q: 1.2, wet: wet });
  }
  function padVoice(t, f, dur, g, wave) {
    tone(t, { wave: wave, f0: f * 0.9965, dur: dur, g: g, a: 0.55, sus: g * 0.6, rel: 0.7, bus: 'music', lp: 1500, lp1: 900, wet: 0.5, q: 0.7 });
    tone(t, { wave: wave, f0: f * 1.0035, dur: dur, g: g * 0.85, a: 0.6, sus: g * 0.5, rel: 0.7, bus: 'music', lp: 1200, lp1: 800, wet: 0.5, q: 0.7 });
  }
  function leadVoice(t, f, dur, g, wave) {
    tone(t, { wave: wave, f0: f, dur: dur * 0.92, g: g, a: 0.02, sus: g * 0.7, rel: 0.12, bus: 'music', lp: 4200, lp1: 1800, wet: 0.34 });
    tone(t, { wave: 'square', f0: f * 2, dur: dur * 0.5, g: g * 0.12, a: 0.02, rel: 0.1, bus: 'music', wet: 0.3 });
  }

  var SCALES = {
    dorian: [0, 2, 3, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    major: [0, 2, 4, 5, 7, 9, 11],
    mixo: [0, 2, 4, 5, 7, 9, 10],
    phrygD: [0, 1, 4, 5, 7, 8, 11],
    pentMin: [0, 3, 5, 7, 10]
  };

  /* ---- original themes ---- */
  var SONGS = {
    /* Title: sparse, wondering. A minor pentatonic lullaby over a soft pulse. */
    title: {
      bpm: 84, root: midi('A3'), scale: SCALES.pentMin, len: 4,
      prog: [0, 0, 3, 4],
      bass: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 3, 0, 0, 0], bassGain: 0.2, bassLen: 3.5,
      arp: [1, 0, 4, 0, 2, 0, 5, 0, 1, 0, 4, 0, 7, 0, 4, 0], arpGain: 0.05, arpWave: 'triangle', arpLen: 2.4, arpWet: 0.5,
      pad: 1, padGain: 0.035, padBars: 2,
      lead: [[0, 4, 6], [7, 2, 3], [11, 3, 5], [18, 1, 4], [22, 2, 6], [28, 0, 4]],
      leadLen: 32, leadGain: 0.085, leadWave: 'triangle',
      drums: { k: [0, 8], s: [], h: [4, 12], gh: 0.05 }
    },
    /* 1 MOSSGRAVE HOLLOW: gentle 6/8-ish dorian folk walk, woodwinds, lots of air. */
    l1: {
      bpm: 104, root: midi('D4'), scale: SCALES.dorian, len: 8,
      prog: [0, 0, 5, 3, 0, 5, 4, 3],
      bass: [1, 0, 0, 2, 0, 0, 1, 0, 4, 0, 0, 2, 0, 0, 1, 0], bassGain: 0.24, bassLen: 2.4,
      arp: [0, 2, 0, 4, 0, 2, 4, 0, 0, 2, 0, 5, 4, 0, 2, 0], arpGain: 0.06, arpWave: 'triangle', arpLen: 2.2, arpWet: 0.42,
      pad: 1, padGain: 0.03, padBars: 1, padWave: 'triangle',
      lead: [[0, 7, 3], [3, 5, 2], [6, 4, 4], [12, 6, 3], [16, 7, 2], [19, 9, 5], [26, 7, 3], [30, 5, 2],
      [32, 4, 4], [38, 6, 3], [42, 9, 4], [48, 7, 3], [52, 5, 2], [56, 4, 6]],
      leadLen: 64, leadGain: 0.095, leadWave: 'triangle', leadOct: 12,
      drums: { k: [0, 6, 8, 14], s: [4, 12], h: [2, 6, 10, 14], gh: 0.055 }
    },
    /* 2 COPPER FOUNDRY: stubborn 7/8-ish machine loop, distorted-ish bass, clank. */
    l2: {
      bpm: 132, root: midi('E3'), scale: SCALES.minor, len: 2,
      prog: [0, 5],
      bass: [1, 0, 1, 0, 3, 0, 1, 0, 1, 0, 2, 0, 3, 0, 0, 1], bassGain: 0.3, bassLen: 1.6, bassWave: 'sawtooth',
      arp: [0, 0, 4, 0, 0, 7, 0, 4, 0, 0, 5, 0, 7, 0, 4, 0], arpGain: 0.055, arpWave: 'square', arpLen: 1.1, arpWet: 0.22,
      pad: 1, padGain: 0.028, padBars: 1,
      lead: [[0, 7, 2], [4, 7, 1], [6, 10, 2], [10, 7, 2], [14, 5, 2], [16, 7, 4], [22, 9, 2], [24, 12, 6]],
      leadLen: 32, leadGain: 0.075, leadWave: 'square', leadOct: 12,
      drums: { k: [0, 3, 6, 8, 11, 14], s: [4, 12], h: [2, 5, 8, 10, 13, 15], gh: 0.05, o: [7, 15] }
    },
    /* 3 TIDEGlass CAVERNS: slow, wide, underwater. Deep pulse + glassy lead. */
    l3: {
      bpm: 76, root: midi('G3'), scale: SCALES.phrygD, len: 8,
      prog: [0, 0, 1, 0, 3, 0, 1, 6],
      bass: [1, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0], bassGain: 0.3, bassLen: 7, bassWave: 'sine',
      arp: [0, 0, 4, 0, 0, 0, 7, 0, 0, 4, 0, 0, 9, 0, 0, 0], arpGain: 0.055, arpWave: 'sine', arpLen: 4, arpWet: 0.75,
      pad: 1, padGain: 0.045, padBars: 2, padWave: 'sawtooth',
      lead: [[0, 7, 8], [10, 9, 6], [20, 8, 4], [26, 7, 10], [40, 11, 6], [48, 9, 12]],
      leadLen: 64, leadGain: 0.075, leadWave: 'sine', leadOct: 12,
      drums: { k: [0, 11], s: [], h: [], gh: 0.0, o: [6, 14] }
    },
    /* 4 STORMSPIRE: fast phrygian-dominant chase, driving 16ths, storm toms. */
    l4: {
      bpm: 152, root: midi('F3'), scale: SCALES.phrygD, len: 8,
      prog: [0, 0, 1, 4, 0, 5, 1, 4],
      bass: [1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 3, 0, 1, 0], bassGain: 0.3, bassLen: 1.2, bassWave: 'sawtooth',
      arp: [2, 4, 6, 4, 2, 4, 7, 4, 2, 5, 7, 5, 9, 7, 5, 4], arpGain: 0.045, arpWave: 'square', arpLen: 0.9, arpWet: 0.18,
      pad: 1, padGain: 0.03, padBars: 1,
      lead: [[0, 7, 2], [2, 8, 1], [4, 7, 2], [8, 11, 2], [12, 7, 1], [14, 9, 2], [18, 7, 2], [20, 4, 4],
      [24, 7, 2], [26, 11, 1], [28, 12, 2], [32, 11, 2], [36, 9, 2], [40, 7, 6]],
      leadLen: 64, leadGain: 0.08, leadWave: 'square', leadOct: 12,
      drums: { k: [0, 4, 8, 12], s: [4, 12], h: [2, 6, 10, 14], gh: 0.05, o: [14] }
    },
    /* Boss: same key, harder, half-time stomp. */
    boss: {
      bpm: 144, root: midi('F3'), scale: SCALES.phrygD, len: 2,
      prog: [0, 4],
      bass: [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 5, 0, 1, 1, 0, 0], bassGain: 0.34, bassLen: 1.4, bassWave: 'sawtooth',
      arp: [0, 0, 7, 0, 0, 0, 9, 0, 0, 0, 7, 0, 11, 0, 0, 0], arpGain: 0.05, arpWave: 'sawtooth', arpLen: 1.4, arpWet: 0.3,
      pad: 1, padGain: 0.05, padBars: 1,
      lead: [[0, 14, 3], [4, 12, 2], [8, 11, 4], [16, 14, 2], [20, 12, 6]],
      leadLen: 32, leadGain: 0.09, leadWave: 'sawtooth', leadOct: 12,
      drums: { k: [0, 6, 8, 14], s: [4, 12], h: [2, 3, 6, 7, 10, 11, 14, 15], gh: 0.04, o: [13] }
    },
    /* Victory / ending: warm major, bells. */
    win: {
      bpm: 96, root: midi('D4'), scale: SCALES.major, len: 8,
      prog: [0, 3, 4, 0, 5, 3, 4, 0],
      bass: [1, 0, 0, 0, 4, 0, 0, 0, 3, 0, 0, 0, 2, 0, 5, 0], bassGain: 0.24, bassLen: 3,
      arp: [1, 0, 3, 0, 5, 0, 7, 0, 1, 0, 4, 0, 7, 0, 9, 0], arpGain: 0.075, arpWave: 'triangle', arpLen: 2.6, arpWet: 0.6,
      pad: 1, padGain: 0.045, padBars: 2,
      lead: [[0, 7, 4], [4, 9, 4], [8, 11, 8], [18, 9, 4], [22, 7, 8], [32, 12, 6], [40, 11, 4], [46, 9, 8], [56, 7, 8]],
      leadLen: 64, leadGain: 0.1, leadWave: 'triangle',
      drums: { k: [0, 8], s: [], h: [4, 12], gh: 0.04 }
    }
  };

  function playSong(name, fade) {
    if (!ctx) return;
    if (playing && cur === name) return;
    init(); if (!ctx) return;
    var s = SONGS[name];
    if (!s) { stopSong(fade); return; }
    song = s; cur = name; songStep = 0;
    playing = true;
    nextTime = ctx.currentTime + 0.08;
    musicTarget(wantMusic ? (song.gain || 1) : 0, fade == null ? 0.7 : fade);
    if (!timer) timer = setInterval(schedule, 30);
    schedule();
  }
  function stopSong(fade) {
    playing = false; cur = null;
    musicTarget(0, fade == null ? 0.5 : fade);
  }
  function musicTarget(v, fade) {
    if (!ctx) return;
    var g = musicBus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.linearRampToValueAtTime(Math.max(0.0001, v), t + (fade || 0.5));
  }
  function setMusic(on) {
    wantMusic = !!on; PL.util.save.music = wantMusic; PL.util.flush();
    if (ctx) musicTarget(wantMusic && playing ? 1 : 0, 0.4);
    setTension(tensWanted);
  }
  function setSfx(on) {
    wantSfx = !!on; PL.util.save.sfx = wantSfx; PL.util.flush();
    if (ctx) sfxBus.gain.value = wantSfx ? 0.95 : 0.0001;
  }

  /* ---------- sound effects ---------- */
  function now() { return ctx ? ctx.currentTime + 0.001 : 0; }
  function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }

  var SFX = {
    jump: function () { tone(now(), { wave: 'square', f0: 330, f1: 760, dur: 0.13, g: 0.14, a: 0.002, rel: 0.05, lp: 3200, lp1: 1200 }); },
    double: function () { tone(now(), { wave: 'square', f0: 520, f1: 1180, dur: 0.15, g: 0.12, a: 0.002, rel: 0.06, lp: 4200, lp1: 1600 }); tone(now(), { wave: 'triangle', f0: 1560, dur: 0.07, g: 0.05, rel: 0.06 }); },
    dash: function () {
      noise(now(), { type: 'bandpass', f0: 500, f1: 4200, dur: 0.2, g: 0.2, q: 1.6 });
      tone(now(), { wave: 'sawtooth', f0: 700, f1: 180, dur: 0.18, g: 0.09, lp: 2400, lp1: 400 });
    },
    land: function (a) {
      // how hard the ground arrived: a 2 px drop is a tick, a long fall is a thump
      var amp = clampN(a == null ? 0.55 : a, 0.2, 1);
      noise(now(), { type: 'lowpass', f0: 480 + 900 * amp, f1: 200, dur: 0.06 + 0.05 * amp, g: 0.045 + 0.13 * amp });
      tone(now(), { wave: 'sine', f0: 132 - 34 * amp, f1: 62, dur: 0.075, g: 0.05 + 0.11 * amp });
      if (amp > 0.7) noise(now(), { type: 'bandpass', f0: 1900, dur: 0.05, g: 0.045, q: 2 });
    },
    step: function () { noise(now(), { type: 'bandpass', f0: 1400, dur: 0.03, g: 0.035, q: 2 }); },
    mote: function (n) {
      var f = 880 * Math.pow(2, Math.min(12, (n || 0) % 12) / 12);
      tone(now(), { wave: 'triangle', f0: f, dur: 0.09, g: 0.1, a: 0.001, rel: 0.09, wet: 0.4 });
      tone(now(), { wave: 'sine', f0: f * 3, dur: 0.06, g: 0.035, rel: 0.07, wet: 0.5 });
    },
    core: function () {
      var t = now(); [0, 4, 7, 12].forEach(function (s, i) {
        tone(t + i * 0.05, { wave: 'triangle', f0: 523 * Math.pow(2, s / 12), dur: 0.16, g: 0.09, a: 0.002, rel: 0.2, wet: 0.5 });
      });
    },
    checkpoint: function () {
      var t = now(); [0, 7, 12, 16].forEach(function (s, i) {
        tone(t + i * 0.07, { wave: 'square', f0: 392 * Math.pow(2, s / 12), dur: 0.18, g: 0.075, a: 0.003, rel: 0.22, lp: 3000, wet: 0.45 });
      });
    },
    shard: function () {
      var t = now(); [0, 4, 7, 11, 14, 19].forEach(function (s, i) {
        tone(t + i * 0.08, { wave: 'sine', f0: 523 * Math.pow(2, s / 12), dur: 0.5, g: 0.1, a: 0.004, rel: 0.5, wet: 0.8 });
      });
    },
    hurt: function () {
      tone(now(), { wave: 'sawtooth', f0: 420, f1: 90, dur: 0.34, g: 0.2, a: 0.002, rel: 0.1, lp: 1800, lp1: 300 });
      noise(now(), { type: 'lowpass', f0: 1200, f1: 200, dur: 0.2, g: 0.14 });
    },
    death: function () {
      var t = now();
      tone(t, { wave: 'sawtooth', f0: 520, f1: 60, dur: 0.85, g: 0.2, a: 0.004, rel: 0.2, lp: 2000, lp1: 200 });
      noise(t, { type: 'lowpass', f0: 2200, f1: 120, dur: 0.6, g: 0.12, wet: 0.5 });
      tone(t + 0.1, { wave: 'sine', f0: 220, f1: 40, dur: 0.8, g: 0.12, rel: 0.3, wet: 0.6 });
    },
    splash: function () { noise(now(), { type: 'bandpass', f0: 400, f1: 2600, dur: 0.24, g: 0.18, q: 0.7, wet: 0.4 }); },
    surface: function () { noise(now(), { type: 'highpass', f0: 900, f1: 3000, dur: 0.16, g: 0.1, wet: 0.4 }); },
    bubble: function () { var f = 420 + Math.random() * 500; tone(now(), { wave: 'sine', f0: f, f1: f * 2.6, dur: 0.09, g: 0.07, a: 0.004, rel: 0.05, wet: 0.6 }); },
    breath: function () { noise(now(), { type: 'bandpass', f0: 500, f1: 1200, dur: 0.3, g: 0.09, q: 0.6, wet: 0.5 }); },
    crumble: function () { noise(now(), { type: 'lowpass', f0: 900, f1: 180, dur: 0.3, g: 0.14, q: 0.8, wet: 0.3 }); noise(now(), { type: 'bandpass', f0: 2200, dur: 0.06, g: 0.05, q: 3 }); },
    bounce: function () { tone(now(), { wave: 'sine', f0: 200, f1: 900, dur: 0.16, g: 0.16, a: 0.003, rel: 0.08 }); },
    steam: function () { noise(now(), { type: 'highpass', f0: 1600, dur: 0.42, g: 0.1, wet: 0.3 }); },
    clank: function () { var t = now(); tone(t, { wave: 'square', f0: 190, f1: 120, dur: 0.09, g: 0.12, lp: 1400 }); noise(t, { type: 'bandpass', f0: 2600, dur: 0.05, g: 0.08, q: 4 }); },
    whir: function () { noise(now(), { type: 'bandpass', f0: 320, dur: 0.2, g: 0.045, q: 6 }); },
    bolt: function () {
      var t = now();
      noise(t, { type: 'highpass', f0: 2000, f1: 6000, dur: 0.1, g: 0.22, wet: 0.5 });
      tone(t, { wave: 'square', f0: 1800, f1: 120, dur: 0.25, g: 0.12, lp: 3000, lp1: 400, wet: 0.5 });
      noise(t + 0.02, { type: 'lowpass', f0: 400, dur: 0.4, g: 0.12, wet: 0.6 });
    },
    thud: function () { tone(now(), { wave: 'sine', f0: 90, f1: 45, dur: 0.25, g: 0.22, rel: 0.1, wet: 0.3 }); },
    hitBoss: function () {
      var t = now();
      tone(t, { wave: 'square', f0: 900, f1: 200, dur: 0.2, g: 0.18, lp: 2600, lp1: 500 });
      noise(t, { type: 'bandpass', f0: 3000, f1: 800, dur: 0.18, g: 0.14, wet: 0.4 });
    },
    killBoss: function () {
      var t = now();
      noise(t, { type: 'lowpass', f0: 3000, f1: 120, dur: 1.1, g: 0.24, wet: 0.7 });
      tone(t, { wave: 'sawtooth', f0: 300, f1: 40, dur: 1.0, g: 0.16, lp: 1600, lp1: 200, wet: 0.6 });
      tone(t + 0.25, { wave: 'sine', f0: 90, f1: 35, dur: 0.9, g: 0.16, rel: 0.3, wet: 0.7 });
    },
    stomp: function () { tone(now(), { wave: 'triangle', f0: 500, f1: 160, dur: 0.12, g: 0.16, a: 0.002, rel: 0.06 }); noise(now(), { type: 'bandpass', f0: 1200, dur: 0.05, g: 0.07 }); },
    shoot: function () { tone(now(), { wave: 'square', f0: 1200, f1: 500, dur: 0.1, g: 0.08, lp: 2400, lp1: 700 }); },
    /* the warning chirp: quiet, dry, always the same sound, so you learn it in
       one go and hear it coming for the rest of the game */
    telegraph: function () {
      tone(now(), { wave: 'triangle', f0: 660, f1: 1240, dur: 0.1, g: 0.05, a: 0.012, rel: 0.05, lp: 3000, wet: 0.2 });
      noise(now(), { type: 'bandpass', f0: 2600, dur: 0.04, g: 0.028, q: 6 });
    },
    /* the one-heart heartbeat */
    pulse: function () {
      var t = now();
      tone(t, { wave: 'sine', f0: 72, f1: 46, dur: 0.13, g: 0.13, a: 0.008, rel: 0.1, wet: 0.2 });
      tone(t + 0.2, { wave: 'sine', f0: 66, f1: 42, dur: 0.1, g: 0.085, a: 0.008, rel: 0.08 });
    },
    gate: function () { var t = now(); tone(t, { wave: 'sawtooth', f0: 120, f1: 60, dur: 0.6, g: 0.14, lp: 900, lp1: 200, wet: 0.4 }); noise(t, { type: 'lowpass', f0: 500, f1: 120, dur: 0.5, g: 0.09 }); },
    uiMove: function () { tone(now(), { wave: 'square', f0: 620, dur: 0.045, g: 0.05, a: 0.001, rel: 0.04, lp: 3000 }); },
    uiSel: function () { var t = now(); tone(t, { wave: 'square', f0: 720, dur: 0.06, g: 0.07, rel: 0.05, lp: 3600 }); tone(t + 0.05, { wave: 'square', f0: 1080, dur: 0.08, g: 0.06, rel: 0.06, lp: 3600 }); },
    uiBack: function () { tone(now(), { wave: 'square', f0: 420, f1: 260, dur: 0.09, g: 0.06, rel: 0.05, lp: 2200 }); },
    pauseIn: function () { tone(now(), { wave: 'triangle', f0: 700, f1: 300, dur: 0.16, g: 0.09, rel: 0.1, wet: 0.3 }); },
    pauseOut: function () { tone(now(), { wave: 'triangle', f0: 380, f1: 820, dur: 0.14, g: 0.08, rel: 0.09, wet: 0.3 }); },
    fanfare: function () {
      var t = now(), notes = [[0, 0], [0.11, 4], [0.22, 7], [0.33, 12], [0.5, 7], [0.62, 12], [0.74, 16], [0.9, 19]];
      for (var i = 0; i < notes.length; i++) {
        tone(t + notes[i][0], { wave: 'square', f0: 392 * Math.pow(2, notes[i][1] / 12), dur: 0.22, g: 0.09, a: 0.004, rel: 0.25, lp: 4000, wet: 0.45 });
        tone(t + notes[i][0], { wave: 'triangle', f0: 196 * Math.pow(2, notes[i][1] / 12), dur: 0.24, g: 0.06, rel: 0.25 });
      }
      noise(t + 0.9, { type: 'highpass', f0: 3000, dur: 0.7, g: 0.06, wet: 0.6 });
    },
    mute: function () { tone(now(), { wave: 'square', f0: 300, dur: 0.05, g: 0.05, rel: 0.04 }); }
  };

  function sfx(name, arg) {
    if (failed) return;
    if (!ctx) init();
    if (!ctx || !wantSfx) return;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { } }
    var f = SFX[name];
    if (f) { try { f(arg); } catch (e) { } }
  }

  PL.audio = {
    init: init, resume: resume, sfx: sfx, playSong: playSong, stopSong: stopSong,
    setMusic: setMusic, setSfx: setSfx, setTension: setTension,
    musicOn: function () { return wantMusic; }, sfxOn: function () { return wantSfx; },
    ready: function () { return !!ctx; },
    time: function () { return ctx ? ctx.currentTime : 0; },
    /** how loud the low end currently is — used by a couple of visual effects */
    bpmOf: function (n) { return SONGS[n] ? SONGS[n].bpm : 0; },
    stepOf: function () { return playing ? songStep : 0; }
  };
})(window.EMBERLING = window.EMBERLING || {});
