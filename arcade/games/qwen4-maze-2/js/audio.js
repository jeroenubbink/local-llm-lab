"use strict";
/* GLIMMERLOOP — all sound is synthesised with WebAudio. No audio files.
 *
 * Two layers:
 *  - sfx:  short procedural blips (eating, surge, munch, death, UI…)
 *  - music: a tiny lookahead-scheduled synthwave loop (bass / arp / kick /
 *            hats) that gains an extra intensity layer while a SURGE is up.
 */

const AudioSys = (() => {
	let ctx = null,
		master = null,
		sfxBus = null,
		musBus = null;
	let noiseBuf = null;
	let muted = false;
	let musicTimer = null,
		curStep = 0,
		nextT = 0,
		intense = false,
		ducked = false;

	const BPM = 122;
	const STEP = 60 / BPM / 4; // 16th note

	// --- patterns (32 sixteenths = two bars) --------------------------------
	const BASS = [45, 0, 45, 0, 48, 0, 45, 0, 43, 0, 43, 0, 50, 0, 48, 47];
	const CHORDS = [
		[69, 72, 76, 81], // Am
		[65, 69, 72, 77], // F
		[64, 67, 72, 76], // C
		[62, 67, 71, 74], // G
	];
	const ARPP = [0, 1, 2, 3, 2, 3, 1, 2];

	const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

	function loadMuted() {
		try {
			muted = localStorage.getItem("glimmerloop_muted") === "1";
		} catch {
			/* file:// */
		}
	}

	function ensure() {
		if (!ctx) {
			const AC = window.AudioContext || window.webkitAudioContext;
			if (!AC) return;
			loadMuted();
			ctx = new AC();
			master = ctx.createGain();
			master.gain.value = muted ? 0 : 0.55;
			master.connect(ctx.destination);
			sfxBus = ctx.createGain();
			sfxBus.gain.value = 0.9;
			sfxBus.connect(master);
			musBus = ctx.createGain();
			musBus.gain.value = 0.26;
			musBus.connect(master);
			// white-noise buffer for percussion / bursts
			noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
			const d = noiseBuf.getChannelData(0);
			for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
			startMusic();
		}
		if (ctx.state === "suspended") ctx.resume();
	}

	function now() {
		return ctx ? ctx.currentTime : 0;
	}

	// --- primitive voices ---------------------------------------------------
	function blip(freq, dur, type, vol, when = 0, slideTo = 0, bus = null) {
		if (!ctx) return;
		const t = now() + when;
		const o = ctx.createOscillator(),
			g = ctx.createGain();
		o.type = type;
		o.frequency.setValueAtTime(Math.max(20, freq), t);
		if (slideTo)
			o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + 0.008);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		o.connect(g);
		g.connect(bus || sfxBus);
		o.start(t);
		o.stop(t + dur + 0.05);
	}

	function noise(
		dur,
		vol,
		when = 0,
		filterType = "lowpass",
		filterFreq = 3000,
		q = 0.8,
	) {
		if (!ctx) return;
		const t = now() + when;
		const s = ctx.createBufferSource();
		s.buffer = noiseBuf;
		s.loop = true;
		const f = ctx.createBiquadFilter();
		f.type = filterType;
		f.frequency.value = filterFreq;
		f.Q.value = q;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + 0.006);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		s.connect(f);
		f.connect(g);
		g.connect(sfxBus);
		s.start(t);
		s.stop(t + dur + 0.05);
	}

	function musNote(midi, t, dur, type, vol, filterFreq = 0) {
		const o = ctx.createOscillator(),
			g = ctx.createGain();
		o.type = type;
		o.frequency.value = mtof(midi);
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + 0.01);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		if (filterFreq) {
			const f = ctx.createBiquadFilter();
			f.type = "lowpass";
			f.frequency.setValueAtTime(filterFreq, t);
			f.frequency.exponentialRampToValueAtTime(
				Math.max(120, filterFreq * 0.4),
				t + dur,
			);
			o.connect(f);
			f.connect(g);
		} else o.connect(g);
		g.connect(musBus);
		o.start(t);
		o.stop(t + dur + 0.05);
	}

	// --- music scheduler -----------------------------------------------------
	function scheduleStep(step, t) {
		const s16 = step % 16;
		// kick
		if (s16 % 4 === 0) {
			const o = ctx.createOscillator(),
				g = ctx.createGain();
			o.type = "sine";
			o.frequency.setValueAtTime(150, t);
			o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
			g.gain.setValueAtTime(0.5, t);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
			o.connect(g);
			g.connect(musBus);
			o.start(t);
			o.stop(t + 0.16);
		}
		// hats
		if (s16 % 2 === 1)
			noiseAt(t, 0.03, intense ? 0.09 : 0.055, "highpass", 7500);
		if (intense && s16 % 4 === 2) noiseAt(t, 0.09, 0.07, "highpass", 6000);
		// snare-ish
		if (s16 === 4 || s16 === 12)
			noiseAt(t, 0.09, intense ? 0.16 : 0.1, "bandpass", 1900, 1.2);
		// bass
		const b = BASS[s16];
		if (b) musNote(b, t, 0.2, "sawtooth", 0.3, intense ? 900 : 520);
		if (intense && s16 % 4 === 2)
			musNote(b + 12, t, 0.09, "square", 0.07, 1200);
		// arp (8ths), chord changes every 8 steps
		if (step % 2 === 0) {
			const chord = CHORDS[(((step >> 3) % 4) + 4) % 4];
			const n = chord[ARPP[(step >> 1) % 8]];
			musNote(n, t, 0.11, "square", 0.055, 2600);
			musNote(n, t + 0.19, 0.09, "square", 0.02, 2000); // cheap echo
			if (intense) musNote(n + 12, t, 0.08, "sawtooth", 0.03, 3200);
		}
	}

	function noiseAt(t, dur, vol, type, freq, q = 0.8) {
		const s = ctx.createBufferSource();
		s.buffer = noiseBuf;
		s.loop = true;
		const f = ctx.createBiquadFilter();
		f.type = type;
		f.frequency.value = freq;
		f.Q.value = q;
		const g = ctx.createGain();
		g.gain.setValueAtTime(vol, t);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		s.connect(f);
		f.connect(g);
		g.connect(musBus);
		s.start(t);
		s.stop(t + dur + 0.02);
	}

	function startMusic() {
		if (!ctx || musicTimer) return;
		curStep = 0;
		nextT = ctx.currentTime + 0.1;
		musicTimer = setInterval(() => {
			if (!ctx) return;
			while (nextT < ctx.currentTime + 0.18) {
				scheduleStep(curStep, nextT);
				curStep = (curStep + 1) % 32;
				nextT += STEP;
			}
		}, 40);
	}

	// --- public sfx -----------------------------------------------------------
	let eatAlt = false;
	const sfx = {
		eat() {
			eatAlt = !eatAlt;
			blip(eatAlt ? 620 : 480, 0.06, "square", 0.16);
			blip(eatAlt ? 930 : 720, 0.05, "sine", 0.12, 0.012);
		},
		surge() {
			blip(170, 0.4, "sawtooth", 0.26, 0, 980);
			noise(0.25, 0.2, 0, "highpass", 2500);
			[69, 73, 76, 81].forEach((m, i) => {
				blip(mtof(m + 12), 0.12, "square", 0.1, 0.05 + i * 0.05);
			});
		},
		munch(chain) {
			const base = 440 * Math.pow(2, (Math.min(chain - 1, 3) * 2) / 12);
			[0, 4, 7, 12].forEach((s, i) => {
				blip(base * Math.pow(2, s / 12), 0.09, "square", 0.16, i * 0.055);
			});
			noise(0.12, 0.12, 0, "bandpass", 2400, 1.5);
		},
		death() {
			blip(660, 0.7, "sawtooth", 0.24, 0, 80);
			blip(662, 0.7, "square", 0.1, 0.05, 84);
			noise(0.5, 0.22, 0.1, "lowpass", 1400);
		},
		clear() {
			[64, 67, 71, 76, 71, 76, 83].forEach((m, i) => {
				blip(mtof(m), 0.16, "square", 0.14, i * 0.09);
				blip(mtof(m + 12), 0.12, "sine", 0.08, i * 0.09 + 0.02);
			});
		},
		extra() {
			[88, 90, 93, 95, 98].forEach((m, i) => {
				blip(mtof(m), 0.1, "triangle", 0.16, i * 0.07);
			});
		},
		gameover() {
			[57, 53, 50, 45].forEach((m, i) => {
				blip(mtof(m), 0.4, "sawtooth", 0.14, i * 0.22, mtof(m) * 0.8, sfxBus);
			});
			noise(0.8, 0.12, 0.9, "lowpass", 800);
		},
		victory() {
			// rising run into a held major chord — the loop closes
			[64, 67, 71, 76, 83, 88].forEach((m, i) => {
				blip(mtof(m), 0.2, "square", 0.12, i * 0.1);
				blip(mtof(m + 12), 0.16, "sine", 0.06, i * 0.1 + 0.03);
			});
			[76, 83, 88, 95].forEach((m) => {
				blip(mtof(m), 1.1, "triangle", 0.09, 0.66);
			});
			noise(0.6, 0.08, 0.66, "highpass", 3200);
		},
		uiMove() {
			blip(400, 0.045, "square", 0.1);
		},
		uiOk() {
			blip(620, 0.06, "square", 0.14);
			blip(930, 0.09, "square", 0.12, 0.05);
		},
		uiBack() {
			blip(320, 0.07, "square", 0.12, 0, 210);
		},
		release() {
			blip(240, 0.12, "triangle", 0.1, 0, 480);
		},
	};

	function setIntense(b) {
		intense = b;
	}
	function setDuck(b) {
		ducked = b;
		if (musBus && ctx)
			musBus.gain.setTargetAtTime(b ? 0.06 : 0.26, ctx.currentTime, 0.08);
	}
	function toggleMute() {
		muted = !muted;
		try {
			localStorage.setItem("glimmerloop_muted", muted ? "1" : "0");
		} catch {
			/* ignore */
		}
		if (master && ctx)
			master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.03);
		return muted;
	}

	return {
		ensure,
		sfx,
		setIntense,
		setDuck,
		toggleMute,
		isMuted: () => muted,
		isDucked: () => ducked,
		// true once an AudioContext exists AND is running — game.js uses this
		// to show the "press ENTER or click" hint for controller-only players
		isReady: () => !!ctx && ctx.state === "running",
	};
})();
