/* Procedural Web Audio music and effects for LUMEN//RUN. No audio files. */
(function (root) {
  "use strict";

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const read = (key, fallback) => {
    try { const value = localStorage.getItem(key); return value === null ? fallback : value; }
    catch (_) { return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, String(value)); } catch (_) { /* private mode */ }
  };

  class LumenAudio {
    constructor() {
      this.context = null;
      this.master = null;
      this.limiter = null;
      this.compressor = null;
      this.musicBus = null;
      this.effectsBus = null;
      this.enabled = read("lumen-run-sound", "on") !== "off";
      this.musicVolume = clamp(Number(read("lumen-run-music", "0.8")), 0, 1);
      this.effectsVolume = clamp(Number(read("lumen-run-effects", "0.8")), 0, 1);
      if (!Number.isFinite(this.musicVolume)) this.musicVolume = 0.8;
      if (!Number.isFinite(this.effectsVolume)) this.effectsVolume = 0.8;
      this.nextBeat = 0;
      this.beat = 0;
      this.scene = "";
      this.level = 0;
      this.dotIndex = 0;
      this.lastDot = 0;
      this.needsGesture = false;
      this.noiseBuffer = null;
    }

    attachContext(c) {
      this.context = c;
      this.compressor = c.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.22;
      this.master = c.createGain();
      this.master.gain.value = this.enabled ? 2.0 : 0;
      this.musicBus = c.createGain();
      this.effectsBus = c.createGain();
      this.musicBus.connect(this.compressor);
      this.effectsBus.connect(this.compressor);
      this.compressor.connect(this.master);
      this.limiter = c.createWaveShaper();
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i += 1) {
        const x = i / (curve.length - 1) * 2 - 1;
        curve[i] = Math.tanh(x * 1.2) / Math.tanh(1.2) * 0.86;
      }
      this.limiter.curve = curve;
      this.limiter.oversample = "none";
      this.master.connect(this.limiter);
      this.limiter.connect(c.destination);
      this.applyVolumes();
      const length = Math.floor(c.sampleRate * 0.5);
      this.noiseBuffer = c.createBuffer(1, length, c.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    }

    unlock() {
      if (!this.enabled) return;
      try {
        if (!this.context) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) { this.needsGesture = true; return; }
          this.attachContext(new AudioContext());
        }
        if (this.context.state === "suspended") {
          this.needsGesture = true;
          this.context.resume().then(() => {
            this.needsGesture = this.context.state !== "running";
            this.nextBeat = 0;
          }).catch(() => { this.needsGesture = true; });
        } else this.needsGesture = this.context.state !== "running";
      } catch (_) { this.needsGesture = true; }
    }

    applyVolumes() {
      if (!this.context) return;
      const now = this.context.currentTime;
      this.master.gain.setTargetAtTime(this.enabled ? 2.0 : 0, now, 0.02);
      this.musicBus.gain.setTargetAtTime(this.musicVolume * 4.0, now, 0.02);
      this.effectsBus.gain.setTargetAtTime(this.effectsVolume * 2.30, now, 0.02);
    }

    toggle() {
      this.enabled = !this.enabled;
      this.needsGesture = this.enabled && (this.context?.state !== "running");
      write("lumen-run-sound", this.enabled ? "on" : "off");
      this.applyVolumes();
      this.sfx("menu");
      return this.enabled;
    }

    adjustMusic(delta) {
      this.musicVolume = clamp(Math.round((this.musicVolume + delta) * 10) / 10, 0, 1);
      write("lumen-run-music", this.musicVolume);
      this.applyVolumes();
      this.sfx("menu");
    }

    adjustEffects(delta) {
      this.effectsVolume = clamp(Math.round((this.effectsVolume + delta) * 10) / 10, 0, 1);
      write("lumen-run-effects", this.effectsVolume);
      this.applyVolumes();
      this.sfx("menu");
    }

    tone(frequency, duration, type = "sine", volume = 0.1, delay = 0, endFrequency = null, bus = "effects") {
      if (!this.enabled || !this.context || this.context.state !== "running") return;
      const c = this.context;
      const now = c.currentTime + Math.max(0, delay);
      const oscillator = c.createOscillator();
      const gain = c.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), now);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(bus === "music" ? this.musicBus : this.effectsBus);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.025);
    }

    noise(duration = 0.08, volume = 0.08, delay = 0, highpass = 500, bus = "effects") {
      if (!this.enabled || !this.context || this.context.state !== "running" || !this.noiseBuffer) return;
      const c = this.context, now = c.currentTime + delay;
      const source = c.createBufferSource();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = "highpass";
      filter.frequency.value = highpass;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      source.connect(filter); filter.connect(gain); gain.connect(bus === "music" ? this.musicBus : this.effectsBus);
      source.start(now); source.stop(now + duration + 0.02);
    }

    sfx(name, detail = {}) {
      // unlock() is deliberately called only by keyboard/pointer handlers.
      // Gamepad polling must never be treated as an audio user gesture.
      if (!this.enabled || !this.context || this.context.state !== "running") return;
      if (name === "dot") {
        const now = this.context.currentTime;
        if (now - this.lastDot < 0.035) return;
        this.lastDot = now;
        const scale = [0, 2, 4, 7, 9, 12, 14, 16];
        const root = [261.63, 293.66, 220, 329.63][this.level] || 261.63;
        const note = root * 2 ** (scale[this.dotIndex % scale.length] / 12);
        this.dotIndex += 1;
        this.tone(note, 0.075, "sine", 0.075, 0, note * 1.01);
      } else if (name === "menu") {
        this.tone(420, 0.055, "square", 0.07, 0, 570);
      } else if (name === "start") {
        [220, 330, 440, 660].forEach((n, i) => { this.tone(n, 0.16, "triangle", 0.12, i * 0.07, n * 1.01); });
      } else if (name === "power") {
        [523, 659, 784, 1047, 1319].forEach((n, i) => { this.tone(n, 0.2, "sine", 0.13, i * 0.055); });
        this.noise(0.18, 0.05, 0, 1800);
      } else if (name === "eat") {
        const chain = clamp(detail.combo || 1, 1, 5);
        const base = 420 * 2 ** ((chain - 1) * 0.18);
        this.tone(base, 0.2, "square", 0.13, 0, base * 2.4);
        this.tone(base * 0.5, 0.16, "triangle", 0.1, 0.06, base * 1.8);
      } else if (name === "hit") {
        this.tone(180, 0.42, "sawtooth", 0.2, 0, 48);
        this.tone(82, 0.48, "square", 0.14, 0.03, 38);
        this.noise(0.25, 0.13, 0, 180);
      } else if (name === "life") {
        [523, 659, 784, 1047].forEach((n, i) => { this.tone(n, 0.22, "triangle", 0.13, i * 0.08); });
      } else if (name === "clear") {
        [392, 523, 659, 784, 1047, 1319].forEach((n, i) => { this.tone(n, 0.25, "triangle", 0.14, i * 0.085); });
      } else if (name === "over") {
        [330, 277, 220, 165].forEach((n, i) => { this.tone(n, 0.3, "sawtooth", 0.11, i * 0.14); });
      } else if (name === "pause") {
        this.tone(330, 0.09, "sine", 0.09, 0, 220);
      } else if (name === "dash") {
        this.tone(180, 0.2, "sawtooth", 0.12, 0, 920);
        this.noise(0.12, 0.07, 0, 1200);
      } else if (name === "release") {
        this.tone(130, 0.12, "square", 0.07, 0, 190);
      } else if (name === "ending") {
        [262, 330, 392, 523, 659, 784].forEach((n, i) => { this.tone(n, 0.5, "sine", 0.12, i * 0.16); });
      }
    }

    updateMusic(scene, level = 0, danger = 0, power = false, paused = false) {
      if (!this.enabled || !this.context || this.context.state !== "running") return;
      const c = this.context, now = c.currentTime;
      const sceneKey = `${scene}:${level}`;
      if (sceneKey !== this.scene) {
        this.scene = sceneKey; this.level = level; this.beat = 0; this.nextBeat = now + 0.04;
      }
      if (paused) { this.nextBeat = now + 0.1; return; }
      if (this.nextBeat < now) this.nextBeat = now + 0.02;
      const roots = [130.81, 146.83, 110, 164.81];
      const tempos = [112, 120, 128, 136];
      const scales = [
        [0, 2, 4, 7, 9, 12, 14, 16],
        [0, 2, 3, 7, 8, 12, 14, 15],
        [0, 3, 5, 7, 10, 12, 15, 17],
        [0, 2, 3, 7, 9, 12, 14, 15]
      ];
      const root = scene === "title" ? 130.81 : scene === "ending" ? 196 : roots[level] || roots[0];
      const bpm = scene === "title" ? 96 : scene === "ending" ? 88 : tempos[level] || 120;
      const beatLength = 60 / bpm / 2;
      const scale = scales[scene === "ending" ? 0 : level] || scales[0];
      const leadTypes = ["triangle", "sine", "square", "sawtooth"];
      while (this.nextBeat < now + 0.12) {
        const delay = this.nextBeat - now;
        const step = this.beat % 16;
        const degree = scale[(step * 3 + Math.floor(this.beat / 16)) % scale.length];
        const frequency = root * 2 ** (degree / 12);
        if (step % 2 === 0) {
          this.tone(root * (step % 8 === 0 ? 0.5 : 1), beatLength * 1.7, "triangle", 0.075, delay, null, "music");
        }
        if (step % 2 === 0 || scene === "title" || scene === "ending") {
          this.tone(frequency * 2, beatLength * 0.72, leadTypes[level] || "triangle", power ? 0.065 : 0.045, delay, null, "music");
        }
        // Danger adds a bass pulse and percussion; power-ups brighten the lead.
        if (scene === "playing" && (danger > 0.25 || step % 4 === 0)) {
          this.tone(root * 0.5, beatLength * 0.45, "square", 0.035 + danger * 0.025, delay, null, "music");
        }
        if (scene === "playing" && (danger > 0.45 || step % 4 === 2)) {
          this.noise(0.045, 0.025 + danger * 0.025, delay, 1800, "music");
        }
        if (power && step % 2 === 1) this.tone(frequency * 4, beatLength * 0.4, "sine", 0.035, delay, null, "music");
        this.nextBeat += beatLength;
        this.beat += 1;
      }
    }
  }

  root.LumenAudio = LumenAudio;
})(typeof globalThis !== "undefined" ? globalThis : this);
