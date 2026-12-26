/* Tiny procedural score and sound effects: no audio files, no network. */
(() => {
  class MoonAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.musicClock = 0;
      this.musicStep = 0;
      this.theme = 'fern';
    }

    unlock() {
      if (!this.ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        try {
          this.ctx = new AudioContext();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 0.16;
          this.master.connect(this.ctx.destination);
        } catch (_) {
          this.ctx = null;
          return;
        }
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }

    toggle() {
      this.muted = !this.muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.16, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    tone(frequency, duration = 0.12, type = 'sine', volume = 0.12, delay = 0) {
      if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return;
      const start = this.ctx.currentTime + delay;
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.04);
    }

    sfx(name) {
      this.unlock();
      if (!this.ctx || this.muted) return;
      switch (name) {
        case 'click':
          this.tone(440, 0.07, 'triangle', 0.09);
          break;
        case 'jump':
          this.tone(260, 0.13, 'triangle', 0.12);
          this.tone(390, 0.1, 'sine', 0.07, 0.04);
          break;
        case 'land':
          this.tone(120, 0.07, 'square', 0.045);
          break;
        case 'collect':
          this.tone(523.25, 0.16, 'sine', 0.13);
          this.tone(659.25, 0.18, 'sine', 0.11, 0.08);
          this.tone(783.99, 0.22, 'sine', 0.1, 0.16);
          break;
        case 'checkpoint':
          this.tone(392, 0.18, 'triangle', 0.1);
          this.tone(523.25, 0.25, 'triangle', 0.1, 0.12);
          break;
        case 'hit':
          this.tone(150, 0.2, 'sawtooth', 0.13);
          this.tone(90, 0.25, 'square', 0.08, 0.04);
          break;
        case 'stomp':
          this.tone(220, 0.09, 'square', 0.1);
          this.tone(440, 0.12, 'triangle', 0.08, 0.04);
          break;
        case 'splash':
          this.tone(180, 0.16, 'sine', 0.08);
          this.tone(280, 0.12, 'sine', 0.06, 0.05);
          break;
        case 'deny':
          this.tone(180, 0.12, 'square', 0.07);
          this.tone(150, 0.16, 'square', 0.06, 0.1);
          break;
        case 'complete':
          [392, 523.25, 659.25, 783.99].forEach((note, i) => {
            this.tone(note, 0.35, 'triangle', 0.12, i * 0.12);
          });
          break;
        case 'death':
          [220, 174.61, 130.81].forEach((note, i) => {
            this.tone(note, 0.3, 'sawtooth', 0.09, i * 0.13);
          });
          break;
        case 'wind':
          this.tone(90, 0.35, 'sine', 0.04);
          break;
        default:
          break;
      }
    }

    update(dt) {
      if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return;
      this.musicClock -= dt;
      if (this.musicClock > 0) return;
      this.musicClock = 0.42;
      const scores = {
        fern: [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23],
        cog: [220, 277.18, 329.63, 415.3, 329.63, 277.18, 246.94, 329.63],
        tide: [196, 246.94, 293.66, 369.99, 293.66, 246.94, 220, 293.66],
        storm: [174.61, 220, 261.63, 349.23, 261.63, 220, 196, 261.63],
      };
      const notes = scores[this.theme] || scores.fern;
      const note = notes[this.musicStep % notes.length];
      this.tone(note, 0.34, 'sine', 0.035);
      if (this.musicStep % 4 === 0) this.tone(note / 2, 0.7, 'triangle', 0.025);
      this.musicStep += 1;
    }
  }

  window.MoonAudio = MoonAudio;
})();
