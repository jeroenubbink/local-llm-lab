/* Moonward's original procedural score and sound effects.
 * Everything is synthesized locally with Web Audio; there are no downloads.
 */
(() => {
  const STORAGE_KEY = 'moonward-audio-v2';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const midi = (note) => 440 * 2 ** ((note - 69) / 12);

  class MoonAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicGain = null;
      this.effectsGain = null;
      this.musicFilter = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.musicVolume = 0.42;
      this.effectsVolume = 0.72;
      this.loadSettings();
      this.scene = 'title';
      this.theme = 'fern';
      this.musicStep = 0;
      this.nextNoteTime = 0;
      this.ambientClock = 0;
      this.intensity = 0;
      this.goalProximity = 0;
      this.climb = 0;
      this.underwater = false;
      this.lastDanger = 0;
    }

    loadSettings() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        if (Number.isFinite(saved.musicVolume)) this.musicVolume = clamp(saved.musicVolume, 0, 1);
        if (Number.isFinite(saved.effectsVolume)) this.effectsVolume = clamp(saved.effectsVolume, 0, 1);
        this.muted = Boolean(saved.muted);
      } catch (_) {
        // Audio still works when local storage is unavailable.
      }
    }

    saveSettings() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          musicVolume: this.musicVolume,
          effectsVolume: this.effectsVolume,
          muted: this.muted,
        }));
      } catch (_) {
        // Private file:// contexts can disable storage.
      }
    }

    /* This method is called only from a real keyboard/pointer gesture. */
    unlock() {
      if (!this.ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return Promise.resolve(false);
        try {
          this.ctx = new AudioContext();
          this.master = this.ctx.createGain();
          this.musicFilter = this.ctx.createBiquadFilter();
          this.musicGain = this.ctx.createGain();
          this.effectsGain = this.ctx.createGain();
          const compressor = this.ctx.createDynamicsCompressor();
          compressor.threshold.value = -18;
          compressor.knee.value = 18;
          compressor.ratio.value = 5;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.18;
          this.musicFilter.type = 'lowpass';
          this.musicFilter.frequency.value = 12000;
          this.musicFilter.Q.value = 0.4;
          this.musicGain.connect(this.musicFilter);
          this.musicFilter.connect(this.master);
          this.effectsGain.connect(this.master);
          this.master.connect(compressor);
          compressor.connect(this.ctx.destination);
          this.noiseBuffer = this.makeNoiseBuffer();
          this.applyVolumes();
        } catch (_) {
          this.ctx = null;
          return Promise.resolve(false);
        }
      }
      if (this.ctx.state === 'suspended') {
        return this.ctx.resume().then(() => {
          this.nextNoteTime = this.ctx.currentTime + 0.06;
          return true;
        }).catch(() => false);
      }
      if (!this.nextNoteTime) this.nextNoteTime = this.ctx.currentTime + 0.06;
      return Promise.resolve(true);
    }

    applyVolumes() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.82, now, 0.025);
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.34, now, 0.04);
      this.effectsGain.gain.setTargetAtTime(this.effectsVolume * 0.58, now, 0.025);
    }

    setMusicVolume(value) {
      this.musicVolume = clamp(value, 0, 1);
      this.applyVolumes();
      this.saveSettings();
    }

    setEffectsVolume(value) {
      this.effectsVolume = clamp(value, 0, 1);
      this.applyVolumes();
      this.saveSettings();
    }

    toggle() {
      this.muted = !this.muted;
      this.applyVolumes();
      this.saveSettings();
      return this.muted;
    }

    setScene(scene, theme = 'fern') {
      if (this.scene === scene && this.theme === theme) return;
      this.scene = scene;
      this.theme = theme;
      this.musicStep = 0;
      if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.08;
    }

    setEnvironment({ danger = 0, goal = 0, climb = 0, underwater = false } = {}) {
      this.intensity += (clamp(danger, 0, 1) - this.intensity) * 0.08;
      this.goalProximity += (clamp(goal, 0, 1) - this.goalProximity) * 0.06;
      this.climb += (clamp(climb, 0, 1) - this.climb) * 0.05;
      this.underwater = underwater;
      if (this.ctx && this.musicFilter) {
        const frequency = underwater ? 720 : this.scene === 'paused' ? 2400 : 12000;
        this.musicFilter.frequency.setTargetAtTime(frequency, this.ctx.currentTime, 0.18);
      }
    }

    makeNoiseBuffer() {
      const length = Math.floor(this.ctx.sampleRate * 1.2);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let previous = 0;
      for (let index = 0; index < length; index += 1) {
        const white = Math.random() * 2 - 1;
        previous = previous * 0.72 + white * 0.28;
        data[index] = previous;
      }
      return buffer;
    }

    /* A short envelope with a click-free release. */
    envelope(gain, start, duration, volume) {
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    }

    tone(frequency, duration = 0.12, type = 'sine', volume = 0.12, delay = 0, endFrequency = null) {
      if (!this.ctx || !this.effectsGain || this.ctx.state !== 'running') return;
      const start = this.ctx.currentTime + delay;
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
      this.envelope(gain, start, duration, volume);
      oscillator.connect(gain);
      gain.connect(this.effectsGain);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.04);
    }

    musicTone(frequency, start, duration, type = 'sine', volume = 0.04, detune = 0) {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
      oscillator.detune.value = detune;
      this.envelope(gain, start, duration, volume);
      oscillator.connect(gain);
      gain.connect(this.musicGain);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.05);
    }

    noise(duration = 0.12, volume = 0.05, delay = 0, frequency = 1200, music = false) {
      if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
      const start = this.ctx.currentTime + delay;
      const source = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(frequency, start);
      this.envelope(gain, start, duration, volume);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(music ? this.musicGain : this.effectsGain);
      source.start(start);
      source.stop(start + duration + 0.03);
    }

    musicNoise(start, duration, volume, frequency) {
      if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
      const source = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = 'highpass';
      filter.frequency.value = frequency;
      this.envelope(gain, start, duration, volume);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      source.start(start);
      source.stop(start + duration + 0.03);
    }

    /* Each realm has its own harmony, rhythm, and instrumentation. */
    score() {
      const scores = {
        title: { bpm: 72, root: 60, chords: [48, 45, 53, 55], scale: [0, 4, 7, 11, 7, 4, 2, 7], wave: 'sine' },
        fern: { bpm: 88, root: 62, chords: [50, 47, 53, 55], scale: [0, 4, 7, 9, 7, 4, 2, 7], wave: 'triangle' },
        cog: { bpm: 106, root: 57, chords: [45, 48, 43, 50], scale: [0, 3, 7, 10, 7, 3, 5, 7], wave: 'square' },
        tide: { bpm: 66, root: 50, chords: [38, 41, 36, 43], scale: [0, 3, 7, 10, 7, 3, 5, 2], wave: 'sine' },
        storm: { bpm: 96, root: 53, chords: [41, 46, 48, 43], scale: [0, 3, 7, 12, 10, 7, 5, 3], wave: 'triangle' },
        ending: { bpm: 76, root: 60, chords: [48, 53, 55, 48], scale: [0, 4, 7, 12, 11, 7, 4, 7], wave: 'sine' },
      };
      return scores[this.theme] || scores.fern;
    }

    update(dt, state = {}) {
      this.setEnvironment(state);
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const score = this.score();
      const paused = this.scene === 'paused' || this.scene === 'gameOver';
      const stepDuration = 60 / score.bpm / 2;
      if (!this.nextNoteTime || this.nextNoteTime < this.ctx.currentTime - 0.5) this.nextNoteTime = this.ctx.currentTime + 0.06;
      while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
        this.scheduleStep(this.musicStep, this.nextNoteTime, score, stepDuration, paused);
        this.nextNoteTime += stepDuration;
        this.musicStep += 1;
      }
      this.ambientClock -= dt;
      if (this.ambientClock <= 0 && this.scene === 'playing') {
        if (this.theme === 'tide') {
          this.tone(420 + Math.random() * 180, 0.09, 'sine', 0.018, 0, 690);
          this.ambientClock = 0.55 + Math.random() * 0.5;
        } else if (this.theme === 'storm') {
          this.noise(1.1, 0.012, 0, 500);
          this.ambientClock = 1.8;
        } else {
          this.ambientClock = 2.5;
        }
      }
    }

    scheduleStep(step, start, score, stepDuration, paused) {
      const position = step % 16;
      const chord = score.chords[Math.floor(step / 16) % score.chords.length];
      const intensity = paused ? 0 : this.intensity;
      const goal = paused ? 0 : this.goalProximity;
      const climb = this.theme === 'storm' && !paused ? this.climb : 0;
      const root = chord + 12;

      if (position % 4 === 0) {
        this.musicTone(midi(root - 12), start, stepDuration * 3.7, 'triangle', paused ? 0.025 : 0.052);
      }
      if (position % 8 === 0) {
        [0, 3, 7].forEach((interval, index) => {
          this.musicTone(midi(root + interval), start + index * 0.015, stepDuration * 7.5, 'sine', paused ? 0.018 : 0.026);
        });
      }

      const melodyIndex = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 1][position];
      const playMelody = !paused && (position % 2 === 0 || intensity > 0.35 || goal > 0.45);
      if (playMelody) {
        const note = score.root + score.scale[melodyIndex % score.scale.length] + (climb > 0.55 && position % 4 === 2 ? 12 : 0);
        const volume = (this.theme === 'cog' ? 0.026 : 0.038) + intensity * 0.012 + goal * 0.012;
        this.musicTone(midi(note), start, stepDuration * 1.45, score.wave, volume, this.theme === 'tide' ? -5 : 0);
      }

      if (!paused && (this.theme === 'cog' || intensity > 0.18 || climb > 0.45) && position % 2 === 0) {
        this.musicNoise(start, 0.045, 0.012 + intensity * 0.009, 3500);
      }
      if (!paused && position % 4 === 0 && (intensity > 0.25 || climb > 0.65)) {
        this.musicTone(72, start, 0.12, 'sine', 0.045);
      }
      if (!paused && intensity > 0.45 && position % 2 === 1) {
        this.musicTone(midi(root + 6), start, stepDuration * 0.65, 'sawtooth', 0.012);
      }
      if (!paused && goal > 0.35 && position % 2 === 0) {
        this.musicTone(midi(score.root + 24 + score.scale[(position / 2) % score.scale.length]), start, stepDuration, 'sine', 0.018);
      }
    }

    sfx(name) {
      if (this.ctx?.state !== 'running') return;
      switch (name) {
        case 'click':
          this.tone(620, 0.045, 'triangle', 0.075);
          break;
        case 'confirm':
          this.tone(523.25, 0.08, 'triangle', 0.09);
          this.tone(783.99, 0.12, 'sine', 0.07, 0.055);
          break;
        case 'back':
          this.tone(330, 0.08, 'triangle', 0.07, 0, 220);
          break;
        case 'pause':
          this.tone(440, 0.08, 'sine', 0.07);
          this.tone(330, 0.12, 'sine', 0.05, 0.07);
          break;
        case 'jump':
          this.tone(285, 0.14, 'triangle', 0.13, 0, 520);
          this.noise(0.055, 0.025, 0, 1800);
          break;
        case 'land':
          this.tone(105, 0.09, 'sine', 0.11, 0, 65);
          this.noise(0.08, 0.045, 0, 650);
          break;
        case 'step':
          this.noise(0.045, 0.018, 0, 850);
          this.tone(125, 0.045, 'sine', 0.025, 0, 95);
          break;
        case 'collect':
          [523.25, 659.25, 783.99, 1046.5].forEach((note, index) => {
            this.tone(note, 0.2, 'sine', 0.105, index * 0.065);
          });
          break;
        case 'secret':
          [659.25, 987.77, 1318.51].forEach((note, index) => {
            this.tone(note, 0.25, 'triangle', 0.075, index * 0.08);
          });
          break;
        case 'checkpoint':
          [392, 523.25, 659.25].forEach((note, index) => {
            this.tone(note, 0.32, 'triangle', 0.095, index * 0.1);
          });
          break;
        case 'splash':
          this.noise(0.22, 0.075, 0, 900);
          this.tone(180, 0.18, 'sine', 0.08, 0, 320);
          break;
        case 'bubble':
          this.tone(380 + Math.random() * 120, 0.08, 'sine', 0.025, 0, 720);
          break;
        case 'stomp':
          this.tone(190, 0.09, 'square', 0.09, 0, 90);
          this.tone(520, 0.12, 'triangle', 0.08, 0.045);
          break;
        case 'hit':
          this.tone(170, 0.2, 'sawtooth', 0.12, 0, 75);
          this.noise(0.18, 0.08, 0, 700);
          break;
        case 'death':
          [220, 174.61, 130.81].forEach((note, index) => {
            this.tone(note, 0.28, 'sawtooth', 0.075, index * 0.12);
          });
          break;
        case 'respawn':
          this.tone(196, 0.18, 'sine', 0.07, 0, 392);
          this.tone(523.25, 0.22, 'triangle', 0.06, 0.12);
          break;
        case 'enemy':
          this.tone(155, 0.12, 'square', 0.045, 0, 205);
          break;
        case 'ventWarn':
          this.tone(240, 0.12, 'square', 0.04, 0, 300);
          this.noise(0.16, 0.025, 0, 1400);
          break;
        case 'vent':
          this.noise(0.42, 0.11, 0, 1100);
          this.tone(90, 0.3, 'sawtooth', 0.05, 0, 55);
          break;
        case 'crumble':
          this.noise(0.25, 0.075, 0, 500);
          this.tone(95, 0.18, 'square', 0.045, 0, 55);
          break;
        case 'wind':
          this.noise(0.5, 0.035, 0, 700);
          break;
        case 'deny':
          this.tone(180, 0.1, 'square', 0.065);
          this.tone(150, 0.15, 'square', 0.055, 0.09);
          break;
        case 'complete':
          [392, 523.25, 659.25, 783.99, 1046.5].forEach((note, index) => {
            this.tone(note, 0.38, 'triangle', 0.1, index * 0.11);
          });
          break;
        case 'volume':
          this.tone(660, 0.06, 'sine', 0.06);
          break;
        default:
          break;
      }
    }
  }

  window.MoonAudio = MoonAudio;
})();
