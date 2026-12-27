/* ============================================================
 * audio.js — all sound is synthesized with WebAudio.
 * No audio files: everything is generated at runtime, so the
 * game needs no internet and no assets.
 * ============================================================ */
"use strict";

const AudioSys = (() => {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let sfxGain = null;
  let muted = false;

  // --- music sequencer state ---
  let musicTimer = null;
  let track = null;      // current track definition
  let step = 0;
  let nextTime = 0;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.5;
      musicGain.connect(master);
      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.9;
      sfxGain.connect(master);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.55;
    return muted;
  }

  // ---------- basic voices ----------
  function blip(dest, t0, freq, dur, type, vol, slideTo) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dest, t0, dur, vol, filterFreq) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = filterFreq || 2000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  // ---------- sound effects ----------
  const SFX = {
    jump()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 320, 0.14, "square", 0.18, 620); },
    land()    { if (!ensure()) return; const t = ctx.currentTime;
                noise(sfxGain, t, 0.06, 0.10, 900); },
    stomp()   { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 200, 0.12, "square", 0.22, 60);
                noise(sfxGain, t, 0.10, 0.18, 1400); },
    spark()   { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 880, 0.09, "square", 0.14);
                blip(sfxGain, t + 0.07, 1320, 0.12, "square", 0.14); },
    hurt()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 220, 0.25, "sawtooth", 0.25, 70);
                noise(sfxGain, t, 0.2, 0.2, 800); },
    checkpoint() { if (!ensure()) return; const t = ctx.currentTime;
                [523, 659, 784].forEach((f, i) => blip(sfxGain, t + i * 0.09, f, 0.18, "triangle", 0.2)); },
    door()    { if (!ensure()) return; const t = ctx.currentTime;
                [392, 523, 659, 784, 1046].forEach((f, i) => blip(sfxGain, t + i * 0.1, f, 0.3, "triangle", 0.22)); },
    gameover(){ if (!ensure()) return; const t = ctx.currentTime;
                [330, 262, 208, 156].forEach((f, i) => blip(sfxGain, t + i * 0.22, f, 0.4, "sawtooth", 0.16)); },
    bossHit() { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 110, 0.4, "sawtooth", 0.3, 40);
                noise(sfxGain, t, 0.35, 0.3, 600); },
    bossSlam(){ if (!ensure()) return; const t = ctx.currentTime;
                noise(sfxGain, t, 0.4, 0.35, 500);
                blip(sfxGain, t, 90, 0.35, "sine", 0.4, 35); },
    tick()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 1200, 0.03, "square", 0.05); },
    menu()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 660, 0.07, "square", 0.12); },
    confirm() { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 520, 0.08, "square", 0.15);
                blip(sfxGain, t + 0.06, 780, 0.12, "square", 0.15); },
    back()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 420, 0.1, "square", 0.13, 260); },
    heart()   { if (!ensure()) return; const t = ctx.currentTime;
                [660, 880, 1100].forEach((f, i) => blip(sfxGain, t + i * 0.07, f, 0.16, "triangle", 0.18)); },
    secret()  { if (!ensure()) return; const t = ctx.currentTime;
                [784, 988, 1175, 1568].forEach((f, i) => blip(sfxGain, t + i * 0.08, f, 0.2, "sine", 0.16)); },
    batwarn() { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 1500, 0.05, "square", 0.08, 900);
                blip(sfxGain, t + 0.08, 1500, 0.05, "square", 0.08, 900); },
    marker()  { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 980, 0.06, "square", 0.09); },
    heartbeat(){ if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 70, 0.09, "sine", 0.3, 45);
                blip(sfxGain, t + 0.16, 62, 0.1, "sine", 0.26, 40); },
    fall()    { if (!ensure()) return; const t = ctx.currentTime;
                noise(sfxGain, t, 0.25, 0.16, 1200);
                blip(sfxGain, t, 500, 0.28, "triangle", 0.14, 120); },
    boom()    { if (!ensure()) return; const t = ctx.currentTime;
                noise(sfxGain, t, 0.3, 0.3, 700);
                blip(sfxGain, t, 120, 0.25, "sine", 0.3, 40); },
    bossdie() { if (!ensure()) return; const t = ctx.currentTime;
                noise(sfxGain, t, 0.8, 0.4, 900);
                [196, 147, 98, 66].forEach((f, i) => blip(sfxGain, t + i * 0.18, f, 0.5, "sawtooth", 0.22, f / 2)); },
    drop()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 900, 0.12, "square", 0.1, 300); },
    gear()    { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 240, 0.12, "square", 0.14, 480);
                noise(sfxGain, t, 0.08, 0.1, 2000); },
    hop()     { if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 260, 0.1, "square", 0.1, 420); },
    slamwind(){ if (!ensure()) return; const t = ctx.currentTime;
                blip(sfxGain, t, 80, 0.5, "sawtooth", 0.2, 220); },
    fanfare() { if (!ensure()) return; const t = ctx.currentTime;
                const seq = [523, 659, 784, 1046, 784, 1046, 1318];
                seq.forEach((f, i) => {
                  blip(sfxGain, t + i * 0.13, f, 0.25, "square", 0.16);
                  blip(sfxGain, t + i * 0.13, f / 2, 0.25, "triangle", 0.12);
                }); },
  };

  // ---------- music ----------
  // Each track: {bpm, bass:[...], lead:[...], drum:...}, notes are semitone
  // offsets from a base or null. Pattern length 32 steps (2 bars of 16ths).
  const N = { rest: null };
  const TRACKS = {
    title: {
      bpm: 96, base: 220,
      bass: [0,null,null,null, -5,null,null,null, -7,null,null,null, -5,null,null,null,
             0,null,null,null, -5,null,null,null, -9,null,null,null, -5,null,-3,null],
      lead: [12,null,15,null, 19,null,15,null, 14,null,12,null, null,10,null,null,
             12,null,15,null, 19,null,22,null, 21,null,19,null, 15,null,null,null],
      wave: "triangle", leadWave: "square", leadVol: 0.06, bassVol: 0.12, drums: false,
    },
    meadow: {
      bpm: 132, base: 262,
      bass: [0,null,7,null, 0,null,7,null, -3,null,4,null, -3,null,4,null,
             0,null,7,null, 0,null,7,null, -5,null,2,null, -5,null,4,null],
      lead: [12,14,16,19, 16,14,12,null, 11,12,14,16, 14,12,11,null,
             12,14,16,19, 21,null,19,16, 14,16,14,12, 11,null,7,null],
      wave: "triangle", leadWave: "square", leadVol: 0.055, bassVol: 0.13, drums: true,
    },
    caves: {
      bpm: 108, base: 196,
      bass: [0,null,null,0, 1,null,null,null, -2,null,null,-2, 1,null,null,null,
             0,null,null,0, 3,null,null,null, -2,null,null,null, -4,null,null,null],
      lead: [null,null,12,null, null,13,null,null, 12,null,null,10, null,8,null,null,
             null,null,12,null, null,15,null,null, 13,null,12,null, 10,null,null,null],
      wave: "sawtooth", leadWave: "sine", leadVol: 0.09, bassVol: 0.14, drums: false,
    },
    sky: {
      bpm: 150, base: 294,
      bass: [0,0,null,7, 0,0,null,5, 3,3,null,10, 3,3,null,7,
             0,0,null,7, 0,0,null,5, 8,8,null,10, 7,7,null,5],
      lead: [12,null,16,null, 19,null,16,null, 15,null,19,null, 22,null,19,null,
             12,null,16,null, 19,null,24,null, 22,21,19,16, 19,null,12,null],
      wave: "square", leadWave: "square", leadVol: 0.05, bassVol: 0.10, drums: true,
    },
    boss: {
      bpm: 168, base: 233,
      bass: [0,0,1,0, 0,0,1,3, 0,0,1,0, 5,4,3,1,
             0,0,1,0, 0,0,1,3, -2,-2,-1,0, 1,1,0,null],
      lead: [12,13,12,null, 19,null,18,17, 12,13,12,null, 20,19,18,17,
             12,13,12,null, 24,null,23,22, 20,null,19,18, 17,null,13,null],
      wave: "sawtooth", leadWave: "square", leadVol: 0.05, bassVol: 0.13, drums: true,
    },
    ending: {
      bpm: 84, base: 262,
      bass: [0,null,null,null, 4,null,null,null, 7,null,null,null, 4,null,null,null,
             5,null,null,null, 2,null,null,null, 0,null,null,null, null,null,null,null],
      lead: [12,null,null,16, null,null,19,null, 16,null,null,12, null,null,null,null,
             17,null,null,21, null,null,24,null, 19,null,null,null, null,null,null,null],
      wave: "triangle", leadWave: "triangle", leadVol: 0.10, bassVol: 0.10, drums: false,
    },
  };

  function noteFreq(base, semi) { return base * Math.pow(2, semi / 12); }

  function scheduleStep() {
    const t = track;
    const spb = 60 / t.bpm / 4; // 16th note
    if (nextTime < ctx.currentTime - 0.5) nextTime = ctx.currentTime + 0.05; // catch up after suspend
    while (nextTime < ctx.currentTime + 0.12) {
      const i = step % 32;
      const b = t.bass[i], l = t.lead[i];
      if (b !== null && b !== undefined)
        blip(musicGain, nextTime, noteFreq(t.base, b - 12), spb * 1.8, t.wave, t.bassVol);
      if (l !== null && l !== undefined)
        blip(musicGain, nextTime, noteFreq(t.base, l), spb * 1.4, t.leadWave, t.leadVol);
      if (t.drums) {
        if (i % 8 === 0) blip(musicGain, nextTime, 55, 0.1, "sine", 0.25, 40); // kick-ish
        if (i % 4 === 2) noise(musicGain, nextTime, 0.03, 0.05, 6000);        // hat
      }
      nextTime += spb;
      step++;
    }
  }

  function playMusic(name) {
    ensure();
    if (!ctx) return;
    stopMusic();
    track = TRACKS[name];
    if (!track) return;
    step = 0;
    nextTime = ctx.currentTime + 0.05;
    musicTimer = setInterval(scheduleStep, 40);
  }

  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    track = null;
  }

  // true once a real AudioContext is running (i.e. sound can be heard)
  function isRunning() { return !!ctx && ctx.state === "running"; }

  return { ensure, isRunning, sfx: (n) => { if (SFX[n]) { try { SFX[n](); } catch (e) {} } },
           playMusic, stopMusic, toggleMute, isMuted: () => muted };
})();