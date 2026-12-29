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

  // Per-maze music identity, set by the game at maze load: transposition,
  // tempo multiplier and lead instrument of the play track.
  S._key = 0;
  S._bpmMul = 1;
  S._lead = null;
  S._tension = 0;          // 0..1, grows when daemons are close
  S._tensionTarget = 0;
  S._dotStep = 0;

  S.setMusicTheme = function (theme) {
    if (!theme) return;
    S._key = theme.key || 0;
    S._bpmMul = theme.bpm || 1;
    S._lead = theme.lead || null;
    S._dotStep = 0;
  };

  // called every frame from the game: how threatened is the player?
  S.setTension = function (x) { S._tensionTarget = OC.clamp(x, 0, 1); };

  S.setMusicVol = function (v) {
    S.musicVol = OC.clamp(v, 0, 1);
    OC.setMusicVol(S.musicVol);
    if (S.ctx && S.musicBus && S.track && !S.paused && S.enabled) {
      S.musicBus.gain.setTargetAtTime(S.musicVol, now(), 0.05);
    }
  };
  S.setSfxVol = function (v) {
    S.sfxVol = OC.clamp(v, 0, 1);
    OC.setSfxVol(S.sfxVol);
    if (S.ctx && S.sfxBus) S.sfxBus.gain.setTargetAtTime(S.sfxVol, now(), 0.05);
  };

  S.init = function (ctxOverride) {
    if (S.ctx && !ctxOverride) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    S.ctx = ctxOverride || new AC();
    if (!S.ctx) return;
    // master chain: buses -> makeup gain -> limiter -> destination.  Makeup
    // BEFORE the limiter: raising it lifts the RMS while the compressor keeps
    // peaks in check (measured in tools/loudness.mjs).
    var comp = S.ctx.createDynamicsCompressor();
    comp.threshold.value = -8; comp.knee.value = 10; comp.ratio.value = 12;
    comp.attack.value = 0.003; comp.release.value = 0.18;
    S.master = S.ctx.createGain();
    S.master.gain.value = 0.8;            // master at 80 % by default
    S.out = S.ctx.createGain();
    S.out.gain.value = S._musMakeup;      // measured makeup (see tools/loudness.mjs)
    S.master.connect(S.out); S.out.connect(comp);
    // final soft clip: transparent below -6 dBFS, glides to a hard ceiling of
    // 0.89 (-1.0 dBFS) so transients can never bite the output (measured)
    var shaper = S.ctx.createWaveShaper();
    var N = 2048, curve = new Float32Array(N), a = 0.5, m = 0.80;
    for (var ci = 0; ci < N; ci++) {
      var x = (ci / (N - 1)) * 2 - 1, ax = Math.abs(x);
      curve[ci] = ax <= a ? x : (a + (m - a) * Math.tanh((ax - a) / (m - a))) * (x < 0 ? -1 : 1);
    }
    shaper.curve = curve;   // oversample off: the curve is smooth, and the
                            // resampling filters would ring past the ceiling
    comp.connect(shaper); shaper.connect(S.ctx.destination);
    S.musicVol = OC.musicVol();           // saved, default 0.8 each
    S.sfxVol = OC.sfxVol();
    S.musicBus = S.ctx.createGain(); S.musicBus.gain.value = 0.0; S.musicBus.connect(S.master);
    S.sfxBus = S.ctx.createGain(); S.sfxBus.gain.value = S.sfxVol; S.sfxBus.connect(S.master);
    // tension layer: extra drums/bass that fade in when the crew closes in
    S.tensionBus = S.ctx.createGain(); S.tensionBus.gain.value = 0.0;
    S.tensionBus.connect(S.musicBus);
    S.enabled = OC.soundOn();
    S.started = true;
  };

  /* Rebuild the whole graph on a fresh (offline) context and reset the
     sequencer — used by the loudness measurement, never during play. */
  S.resetForRender = function (ctx) {
    S.ctx = null; S.track = null; S.paused = false;
    S._step = 0; S._nextTime = 0; S._tension = 0; S._tensionTarget = 0; S._dotStep = 0;
    S.init(ctx);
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

  // the clock the whole scheduler runs on — swappable so an OfflineAudioContext
  // render (tools/loudness.mjs) can drive the exact same music/SFX code
  S._clock = function () { return S.ctx ? S.ctx.currentTime : 0; };
  S._musMakeup = 4.4;   // measured makeup gain: tools/loudness.mjs lands the
                        // mix at RMS -16.8..-17.6 dBFS, peaks -2.2..-2.5 dBFS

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
  var now = function () { return S.ctx ? S._clock() : 0; };

  // eating dots walks up a pentatonic scale that follows the maze key, so a
  // clean row of bits plays a little melody on top of the music.
  var DOT_SCALE = [0, 3, 5, 7, 10];

  S.sfx = {
    dot: function () {
      if (!S.ctx || !S.enabled) return;
      var t = now();
      var step = S._dotStep++;
      var n = 69 + S._key + DOT_SCALE[step % 5] + (step % 20 < 10 ? 0 : 12);
      osc('square', mtof(n), t, 0.05, 0.075, null, S.sfxBus);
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
      bassType: 'triangle', arpType: 'sine', arpVol: 0.115, bassVol: 0.19, arpDecay: 1.8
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
      bassType: 'square', arpType: 'triangle', arpVol: 0.068, bassVol: 0.135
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
      bassType: 'sawtooth', arpType: 'square', arpVol: 0.062, bassVol: 0.14
    }
  };

  S.setTrack = function (name) {
    if (S.track === name) return;
    S.track = name;
    S._step = 0;
    S._nextTime = S.ctx ? S._clock() + 0.05 : 0;
    if (S.musicBus) {
      var t = now();
      S.musicBus.gain.cancelScheduledValues(t);
      S.musicBus.gain.setValueAtTime(Math.max(S.musicBus.gain.value, 0.0001), t);
      S.musicBus.gain.linearRampToValueAtTime(name && !S.paused && S.enabled ? S.musicVol : 0.0001, t + 0.25);
    }
  };

  S.setPaused = function (p) {
    S.paused = p;
    if (!S.ctx) return;
    var t = now();
    S.musicBus.gain.cancelScheduledValues(t);
    S.musicBus.gain.setValueAtTime(Math.max(S.musicBus.gain.value, 0.0001), t);
    S.musicBus.gain.linearRampToValueAtTime(p || !S.enabled || !S.track ? 0.0001 : S.musicVol, t + 0.15);
  };

  S.update = function () {
    if (!S.ctx || !S.track || !S.enabled) return;
    // ease the tension layer toward its target (smooth swell, no clicks)
    S._tension += (S._tensionTarget - S._tension) * 0.045;
    if (S.tensionBus) S.tensionBus.gain.setTargetAtTime(S._tension * 0.9, S._clock(), 0.25);
    var tr = TRACKS[S.track];
    if (!tr) return;
    var spb = 60 / (tr.bpm * S._bpmMul) / 4; // 16th notes
    var clock = S._clock();
    var ahead = clock + 0.14;
    if (S._nextTime < clock) S._nextTime = clock + 0.02;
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
        o.frequency.setValueAtTime(mtof(b + S._key), t);
        env(g, t, tr.bassVol, 0.005, spb * 1.7);
        o.connect(g); o.start(t); o.stop(t + spb * 2);
        // tension layer: a sawtooth octave above the bass, faded in by fear
        if (S.track === 'game' && S._tension > 0.12) {
          var gt = S.ctx.createGain();
          gt.connect(S.tensionBus);
          var ot = S.ctx.createOscillator();
          ot.type = 'sawtooth';
          ot.frequency.setValueAtTime(mtof(b + 12 + S._key), t);
          env(gt, t, 0.05, 0.005, spb * 1.2);
          ot.connect(gt); ot.start(t); ot.stop(t + spb * 1.5);
        }
      }
      var a = tr.arp[st];
      if (a != null) {
        var g2 = S.ctx.createGain();
        g2.connect(S.musicBus);
        var o2 = S.ctx.createOscillator();
        o2.type = (S.track === 'game' && S._lead) ? S._lead : tr.arpType;
        o2.frequency.setValueAtTime(mtof(a + S._key), t);
        env(g2, t, tr.arpVol, 0.003, spb * (tr.arpDecay || 1.1));
        o2.connect(g2); o2.start(t); o2.stop(t + spb * 1.3);
      }
      if (tr.hat[bar16]) noise(t, 0.03, 0.016, 6000, S.musicBus);
      // tension layer: driving closed hats, only present while they hunt
      if (S.track === 'game' && S._tension > 0.12 && bar16 % 2 === 1) {
        noise(t, 0.028, 0.02 * S._tension, 7500, S.tensionBus);
      }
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
