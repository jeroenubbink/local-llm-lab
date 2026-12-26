// audio.js — synthesized SFX + music via WebAudio (no external assets)
window.NF = window.NF || {};
(function () {
  let ctx = null, master = null, musicGain = null, musicTimer = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
    return ctx;
  }
  NF.audio = {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    get ready() { return !!ctx; },

    // --- basic synth helpers ---
    tone(freq, { type = 'sine', dur = 0.15, vol = 0.5, attack = 0.005, slide = 0 } = {}) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.05);
    },
    noise({ dur = 0.12, vol = 0.4, filter = 1200, type = 'lowpass' } = {}) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime;
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = filter;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t);
    },

    // --- game SFX ---
    hit(heavy) {
      this.noise({ dur: heavy ? 0.18 : 0.1, vol: heavy ? 0.6 : 0.4, filter: heavy ? 900 : 1600 });
      this.tone(heavy ? 90 : 160, { type: 'square', dur: heavy ? 0.16 : 0.1, vol: 0.4, slide: -60 });
    },
    block() { this.tone(520, { type: 'triangle', dur: 0.08, vol: 0.3, slide: -200 }); this.noise({ dur: 0.05, vol: 0.2, filter: 3000, type: 'highpass' }); },
    dash() { this.noise({ dur: 0.14, vol: 0.3, filter: 2600, type: 'highpass' }); this.tone(340, { type: 'sine', dur: 0.12, vol: 0.18, slide: 240 }); },
    whiff() { this.noise({ dur: 0.08, vol: 0.15, filter: 2400, type: 'highpass' }); },
    // throw: a two-hand snatch (wide whoosh + rising catch grunt) ...
    grab() {
      this.noise({ dur: 0.16, vol: 0.28, filter: 900, type: 'bandpass' });
      this.tone(150, { type: 'sawtooth', dur: 0.16, vol: 0.22, slide: 300 });
    },
    // ... and the throw-down: heavy body impact + a descending slam thud
    throwHit() {
      this.noise({ dur: 0.26, vol: 0.65, filter: 600 });
      this.tone(70, { type: 'square', dur: 0.34, vol: 0.5, slide: -35 });
      this.tone(320, { type: 'sawtooth', dur: 0.22, vol: 0.28, slide: -260 });
    },
    jump() { this.tone(220, { type: 'sine', dur: 0.12, vol: 0.25, slide: 260 }); },
    land() { this.noise({ dur: 0.06, vol: 0.2, filter: 500 }); },
    special() {
      this.tone(110, { type: 'sawtooth', dur: 0.5, vol: 0.5, slide: 440 });
      this.noise({ dur: 0.4, vol: 0.4, filter: 800 });
      this.tone(880, { type: 'square', dur: 0.3, vol: 0.2, slide: -600 });
    },
    ko() {
      this.tone(60, { type: 'sawtooth', dur: 0.9, vol: 0.6, slide: -30 });
      this.noise({ dur: 0.7, vol: 0.5, filter: 400 });
    },
    select() { this.tone(660, { type: 'square', dur: 0.07, vol: 0.25 }); },
    confirm() { this.tone(520, { type: 'square', dur: 0.09, vol: 0.3 }); this.tone(780, { type: 'square', dur: 0.12, vol: 0.3 }); },
    count() { this.tone(440, { type: 'square', dur: 0.1, vol: 0.3 }); },
    fight() { this.tone(220, { type: 'sawtooth', dur: 0.3, vol: 0.5, slide: 220 }); this.noise({ dur: 0.25, vol: 0.4, filter: 1200 }); },

    // --- simple looping synthwave-ish bass + arp ---
    startMusic() {
      const c = ensure(); if (!c || musicTimer) return;
      const bass = [55, 55, 65.4, 49];       // A, A, C, G
      const arp = [220, 261.6, 329.6, 392, 329.6, 261.6];
      let step = 0;
      const tick = () => {
        const t = c.currentTime;
        // bass
        const bo = c.createOscillator(), bg = c.createGain();
        bo.type = 'sawtooth'; bo.frequency.value = bass[Math.floor(step / 4) % bass.length];
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        bo.connect(bg); bg.connect(musicGain); bo.start(t); bo.stop(t + 0.3);
        // arp
        const ao = c.createOscillator(), ag = c.createGain();
        ao.type = 'square'; ao.frequency.value = arp[step % arp.length];
        ag.gain.setValueAtTime(0.0001, t);
        ag.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
        ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        ao.connect(ag); ag.connect(musicGain); ao.start(t); ao.stop(t + 0.16);
        step++;
      };
      musicTimer = setInterval(tick, 200);
    },
    stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
  };
})();