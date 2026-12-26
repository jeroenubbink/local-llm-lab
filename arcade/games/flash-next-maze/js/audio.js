/* OVERCLOCK — all sound is synthesized live with WebAudio. No audio files. */
(function (OC) {
  'use strict';

  var S = {
    ctx: null,
    master: null,
    musicBus: null,
    sfxBus: null,
    enabled: true,
    started: false,
    track: null,
    paused: false,
    _step: 0,
    _nextTime: 0,
    _dotFlip: 0
  };

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  S.init = function () {
    if (S.ctx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    S.ctx = new AC();
    var comp = S.ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    S.master = S.ctx.createGain();
    S.master.gain.value = 0.9;
    S.master.connect(comp); comp.connect(S.ctx.destination);
    S.musicBus = S.ctx.createGain(); S.musicBus.gain.value = 0.0; S.musicBus.connect(S.master);
    S.sfxBus = S.ctx.createGain(); S.sfxBus.gain.value = 0.9; S.sfxBus.connect(S.master);
    S.enabled = OC.soundOn();
    S.started = true;
  };

  S.resume = function () {
    if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume();
  };

  S.setEnabled = function (on) {
    S.enabled = on;
    OC.setSound(on);
    if (S.ctx && !on) { /* ringing notes fade on their own */ }
  };

  function env(g, t, peak, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function osc(type, freq, t, dur, peak, bus, dest, slideTo) {
    if (!S.ctx || !S.enabled) return;
    var o = S.ctx.createOscillator();
    var g = S.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + dur);
    env(g, t, peak, Math.min(0.01, dur * 0.2), dur);
    o.connect(g); g.connect(dest || bus || S.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  function noise(t, dur, peak, hp, dest) {
    if (!S.ctx || !S.enabled) return;
    var n = S.ctx.createBufferSource();
    var len = Math.ceil(S.ctx.sampleRate * dur);
    var buf = S.ctx.createBuffer(1, len, S.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = buf;
    var f = S.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 800;
    var g = S.ctx.createGain();
    env(g, t, peak, 0.002, dur);
    n.connect(f); f.connect(g); g.connect(dest || S.sfxBus);
    n.start(t); n.stop(t + dur + 0.02);
    return n;
  }

  /* ---------- SFX ---------- */
  var now = function () { return S.ctx ? S.ctx.currentTime : 0; };

  S.sfx = {
    dot: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      S._dotFlip ^= 1;
      osc('square', S._dotFlip ? 620 : 480, t, 0.045, 0.06, null, S.sfxBus);
    },
    power: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      osc('sawtooth', 120, t, 0.5, 0.12, null, S.sfxBus, 720);
      osc('square', 240, t + 0.05, 0.45, 0.07, null, S.sfxBus, 900);
      noise(t, 0.3, 0.05, 1200);
    },
    daemon: function (combo) {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      var base = [330, 415, 494, 587, 698][Math.min(combo, 4)];
      osc('square', base, t, 0.09, 0.11, null, S.sfxBus);
      osc('square', base * 1.5, t + 0.07, 0.09, 0.11, null, S.sfxBus);
      osc('square', base * 2, t + 0.14, 0.16, 0.12, null, S.sfxBus);
      noise(t, 0.12, 0.06, 900);
    },
    death: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      osc('sawtooth', 880, t, 0.9, 0.14, null, S.sfxBus, 55);
      osc('square', 440, t + 0.08, 0.85, 0.09, null, S.sfxBus, 40);
      noise(t + 0.7, 0.4, 0.1, 300);
    },
    drop: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      [660, 830, 990, 1320].forEach(function (f, i) {
        osc('triangle', f, t + i * 0.06, 0.12, 0.09, null, S.sfxBus);
      });
    },
    uiMove: function () {
      if (!S.ctx || !S.enabled) return;
      osc('square', 300, now(), 0.04, 0.05, null, S.sfxBus);
    },
    uiConfirm: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      osc('square', 520, t, 0.06, 0.08, null, S.sfxBus);
      osc('square', 780, t + 0.06, 0.1, 0.08, null, S.sfxBus);
    },
    uiBack: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      osc('square', 400, t, 0.06, 0.07, null, S.sfxBus);
      osc('square', 260, t + 0.06, 0.09, 0.07, null, S.sfxBus);
    },
    boost: function () {
      if (!S.ctx || !S.enabled) return;
      noise(now(), 0.18, 0.08, 500, S.sfxBus);
      osc('sine', 200, now(), 0.15, 0.05, null, S.sfxBus, 500);
    },
    levelClear: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      var seq = [523, 659, 784, 1046, 784, 1046, 1318];
      seq.forEach(function (f, i) {
        osc('square', f, t + i * 0.1, 0.16, 0.09, null, S.sfxBus);
        osc('triangle', f / 2, t + i * 0.1, 0.2, 0.06, null, S.sfxBus);
      });
    },
    gameOver: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      [392, 349, 311, 262].forEach(function (f, i) {
        osc('sawtooth', f, t + i * 0.25, 0.35, 0.1, null, S.sfxBus);
        osc('square', f / 2, t + i * 0.25, 0.3, 0.05, null, S.sfxBus);
      });
    },
    extraLife: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      [880, 1108, 1318, 1760].forEach(function (f, i) {
        osc('triangle', f, t + i * 0.07, 0.15, 0.1, null, S.sfxBus);
      });
    }
  };

  /* ---------- music sequencer ---------- */
  // Patterns: 16 steps per bar. null = rest. Numbers are MIDI notes.
  var TRACKS = {
    menu: {
      bpm: 102,
      bass: [33, null, 33, null, 36, null, 33, null, 31, null, 31, null, 28, null, 31, null],
      arp: [69, 72, 76, 72, 69, 72, 76, 79, 67, 71, 74, 71, 67, 71, 74, 76,
            69, 72, 76, 79, 81, 79, 76, 72, 69, 72, 76, 72, 69, 67, 64, 67,
            65, 69, 72, 69, 65, 69, 72, 69, 65, 67, 70, 67, 63, 67, 70, 72,
            69, 72, 76, 72, 69, 67, 64, 67, 69, 74, 81, 84, 81, 74, 69, 64],
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      bassType: 'triangle', arpType: 'sine', arpVol: 0.05, bassVol: 0.10
    },
    game: {
      bpm: 126,
      bass: [45, null, 45, 45, null, 45, null, 45, 43, null, 43, 43, null, 43, null, 43,
             41, null, 41, 41, null, 41, null, 41, 40, null, 40, null, 43, null, 45, null],
      arp: [69, 72, 76, 81, 76, 72, 76, 84, 79, 82, 86, 91, 86, 82, 86, 94,
            77, 80, 84, 89, 84, 80, 84, 92, 84, 80, 77, 80, 84, 80, 77, 74,
            74, 77, 81, 86, 81, 77, 81, 89, 79, 82, 86, 91, 86, 82, 86, 94,
            77, 81, 84, 89, 84, 81, 77, 74, 76, 79, 83, 88, 83, 79, 76, 72],
      hat:  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      bassType: 'square', arpType: 'triangle', arpVol: 0.042, bassVol: 0.085
    },
    fright: {
      bpm: 148,
      bass: [33, 33, 34, 33, 33, 33, 34, 33, 35, 35, 36, 35, 33, 33, 34, 33],
      arp: [81, 80, 81, 88, 80, 81, 80, 79, 81, 80, 81, 88, 90, 89, 88, 87,
            79, 78, 79, 86, 78, 79, 78, 77, 79, 78, 79, 86, 88, 87, 86, 85,
            84, 83, 84, 91, 83, 84, 83, 82, 84, 83, 84, 91, 93, 92, 91, 90,
            86, 85, 84, 83, 84, 83, 82, 81, 80, 79, 78, 77, 76, 75, 74, 73],
      hat:  [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
      kick: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      bassType: 'sawtooth', arpType: 'square', arpVol: 0.038, bassVol: 0.09
    }
  };

  S.setTrack = function (name) {
    if (S.track === name) return;
    S.track = name;
    S._step = 0;
    S._nextTime = S.ctx ? S.ctx.currentTime + 0.05 : 0;
    if (S.musicBus) {
      var t = now();
      S.musicBus.gain.cancelScheduledValues(t);
      S.musicBus.gain.setValueAtTime(Math.max(S.musicBus.gain.value, 0.0001), t);
      S.musicBus.gain.linearRampToValueAtTime(name && !S.paused && S.enabled ? 0.9 : 0.0001, t + 0.25);
    }
  };

  S.setPaused = function (p) {
    S.paused = p;
    if (!S.ctx) return;
    var t = now();
    S.musicBus.gain.cancelScheduledValues(t);
    S.musicBus.gain.setValueAtTime(Math.max(S.musicBus.gain.value, 0.0001), t);
    S.musicBus.gain.linearRampToValueAtTime(p || !S.enabled || !S.track ? 0.0001 : 0.9, t + 0.15);
  };

  S.update = function () {
    if (!S.ctx || !S.track || !S.enabled) return;
    var tr = TRACKS[S.track];
    if (!tr) return;
    var spb = 60 / tr.bpm / 4; // 16th notes
    var ahead = S.ctx.currentTime + 0.14;
    if (S._nextTime < S.ctx.currentTime) S._nextTime = S.ctx.currentTime + 0.02;
    while (S._nextTime < ahead) {
      var st = S._step % 64;
      var bar16 = S._step % 16;
      var t = S._nextTime;
      var b = tr.bass[st % tr.bass.length];
      if (b != null) {
        var g = S.ctx.createGain();
        g.connect(S.musicBus);
        var o = S.ctx.createOscillator();
        o.type = tr.bassType;
        o.frequency.setValueAtTime(mtof(b), t);
        env(g, t, tr.bassVol, 0.005, spb * 1.7);
        o.connect(g); o.start(t); o.stop(t + spb * 2);
      }
      var a = tr.arp[st];
      if (a != null) {
        var g2 = S.ctx.createGain();
        g2.connect(S.musicBus);
        var o2 = S.ctx.createOscillator();
        o2.type = tr.arpType;
        o2.frequency.setValueAtTime(mtof(a), t);
        env(g2, t, tr.arpVol, 0.003, spb * 1.1);
        o2.connect(g2); o2.start(t); o2.stop(t + spb * 1.3);
      }
      if (tr.hat[bar16]) noise(t, 0.03, 0.012, 6000, S.musicBus);
      if (tr.kick[bar16]) {
        var g3 = S.ctx.createGain();
        g3.connect(S.musicBus);
        var o3 = S.ctx.createOscillator();
        o3.type = 'sine';
        o3.frequency.setValueAtTime(150, t);
        o3.frequency.exponentialRampToValueAtTime(40, t + 0.1);
        env(g3, t, 0.14, 0.002, 0.12);
        o3.connect(g3); o3.start(t); o3.stop(t + 0.18);
      }
      S._nextTime += spb;
      S._step++;
    }
  };

  OC.Sound = S;
})(window.OC = window.OC || {});
