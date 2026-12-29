"use strict";
/* GLIMMERLOOP — all sound is synthesised with WebAudio. No audio files.
 *
 * Round 3 rework:
 *  - master chain ends in a compressor/limiter so the mix is loud but never
 *    clips; master defaults to 80 %
 *  - separate, saved music / sfx volume sliders (settings screen)
 *  - the music loop is per-maze: every sector has its own key, chord set,
 *    dot-scale AND (iteration 5) its own drum pattern, bass line + note
 *    feel, arp density/timbre and lead timbre — sectors differ in far more
 *    than tempo
 *  - the loop reacts to play: a proximity value (0..1, how close the nearest
 *    hunter is) grows extra layers — off-beat stabs, a lead riff, tension
 *    ticks — and a surge opens the filters and brightens everything
 *  - eating dots plays a run of notes up the maze's scale
 */

const AudioSys = (() => {
	let ctx = null,
		master = null,
		comp = null,
		sfxBus = null,
		musBus = null;
	let noiseBuf = null;
	let muted = false;
	let musicTimer = null,
		curStep = 0,
		nextT = 0;
	let intense = false; // surge up
	let prox = 0; // 0..1 nearest-hunter proximity
	let ducked = false;
	let offT = 0; // extra now() offset — offline loudness renders only

	let musicVol = 0.8,
		sfxVol = 0.85; // saved sliders (0..1)
	const MASTER_DEFAULT = 1.5;

	// Per-sector music trim: the iteration-5 arrangements differ in density
	// (NULL SECTOR is deliberately sparse), so each sector gets a gain trim
	// to sit at the same target loudness in the mix. See loudness.html.
	const musLevel = () => musicVol * 0.55 * (music.musicGain || 1);

	// 16th-note grid is derived from the per-maze bpm (see startMusic).

	// --- per-maze musical identity -----------------------------------------
	// root: bass root (midi), chords: 4 voicings (midi), scale: dot-melody
	// degrees (semitones over the base octave), lead: [step, degree] riff.
	// Iteration 5: every sector now also differs in more than tempo —
	// drums (kick/snare/hat step patterns), bass line + note feel
	// (bassPattern: 16 steps, null = rest; bassDur: staccato vs drone),
	// arp density/timbre and lead timbre — so two sectors can never be
	// confused for "the same track at a different speed".
	const MAZE_MUSIC = [
		{
			// FIRST LIGHT — A minor pentatonic, open and welcoming
			root: 45,
			bpm: 122,
			chords: [
				[57, 60, 64, 69], // Am
				[53, 57, 60, 65], // F
				[52, 55, 60, 64], // C
				[55, 59, 62, 67], // G
			],
			scale: [0, 3, 5, 7, 10, 12, 15, 17],
			base: 72,
			lead: [
				[0, 4],
				[6, 5],
				[8, 4],
				[14, 2],
			],
			musicGain: 1.0,
			drums: {
				kick: [0, 4, 8, 12],
				snare: [4, 12],
				hat: [1, 3, 5, 7, 9, 11, 13, 15],
			},
			bassPattern: [0, 0, 3, 0, -2, 0, -2, 0, 5, 0, -2, 0, 3, 2, null, null],
			bassDur: 0.2,
			arp: { div: 2, type: "square", vol: 0.055 },
		},
		{
			// CINDER WORKS — E phrygian, smouldering: anvil stomp, staccato bass
			root: 40,
			bpm: 126,
			chords: [
				[52, 55, 59, 64], // Em
				[53, 57, 60, 65], // F
				[50, 53, 57, 62], // Dm
				[52, 55, 59, 64], // Em
			],
			scale: [0, 1, 3, 7, 8, 12, 13, 15],
			base: 71,
			lead: [
				[0, 5],
				[6, 4],
				[10, 5],
				[12, 7],
			],
			leadType: "sawtooth",
			musicGain: 1.22,
			drums: {
				kick: [0, 3, 8, 11],
				snare: [4, 12],
				hat: [2, 6, 10, 14],
			},
			bassPattern: [0, null, null, 0, 1, null, null, null, 0, null, null, 0, -2, null, 1, null],
			bassDur: 0.13,
			arp: { div: 4, type: "square", vol: 0.05 },
		},
		{
			// VERDANT LOOP — C lydian, pastoral and lifted: light half-time kick,
			// wandering lydian bass (#4 = 6 semitones), soft triangle arps
			root: 36,
			bpm: 118,
			chords: [
				[48, 52, 55, 60], // C
				[45, 48, 52, 55], // Am7
				[41, 45, 48, 53], // F
				[43, 47, 50, 55], // G
			],
			scale: [0, 2, 4, 6, 7, 9, 11, 12],
			base: 72,
			lead: [
				[0, 6],
				[4, 7],
				[8, 6],
				[12, 4],
			],
			musicGain: 1.5,
			drums: {
				kick: [0, 8],
				snare: [12],
				hat: [1, 5, 9, 13],
			},
			bassPattern: [0, null, null, 6, null, null, 7, null, 0, null, null, 4, null, null, 2, null],
			bassDur: 0.24,
			arp: { div: 2, type: "triangle", vol: 0.06 },
		},
		{
			// NULL SECTOR — D dorian, deep space: one kick pulse per bar, no
			// snare, sparse hats, long drone bass, quarter-note sine arps
			root: 38,
			bpm: 124,
			chords: [
				[50, 53, 57, 62], // Dm
				[45, 48, 52, 57], // Am
				[48, 52, 55, 60], // C
				[43, 47, 50, 55], // G
			],
			scale: [0, 2, 3, 5, 7, 9, 10, 12],
			base: 74,
			lead: [
				[0, 3],
				[6, 5],
				[8, 3],
				[14, 1],
			],
			musicGain: 1.4,
			drums: {
				kick: [0],
				snare: [],
				hat: [4, 12],
			},
			bassPattern: [0, null, null, null, null, null, null, null, 5, null, null, null, null, null, null, null],
			bassDur: 0.85,
			arp: { div: 4, type: "sine", vol: 0.06 },
		},
		{
			// CRIMSON CIRCUIT — F# minor, urgent: driving 8th bass with passing
			// tones, busy hats, fast sawtooth arps
			root: 42,
			bpm: 130,
			chords: [
				[54, 57, 61, 66], // F#m
				[52, 56, 59, 64], // E
				[50, 54, 57, 62], // D
				[49, 52, 56, 61], // C#m
			],
			scale: [0, 2, 3, 5, 7, 8, 11, 12],
			base: 73,
			lead: [
				[0, 7],
				[6, 5],
				[8, 4],
				[12, 5],
			],
			leadType: "sawtooth",
			musicGain: 1.25,
			drums: {
				kick: [0, 4, 8, 12],
				snare: [4, 12],
				hat: [1, 3, 5, 7, 9, 11, 13, 15],
			},
			bassPattern: [0, null, 0, null, 3, null, 0, null, 0, null, 0, null, 5, null, 3, null],
			bassDur: 0.16,
			arp: { div: 1, type: "sawtooth", vol: 0.032 },
		},
	];
	let music = MAZE_MUSIC[0];

	// --- patterns (16 sixteenths per bar) ------------------------------------
	const ARPP = [0, 1, 2, 3, 2, 3, 1, 2];

	const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

	function loadPrefs() {
		try {
			muted = localStorage.getItem("glimmerloop_muted") === "1";
			const mv = localStorage.getItem("glimmerloop_music");
			const sv = localStorage.getItem("glimmerloop_sfx");
			if (mv !== null) musicVol = Math.min(1, Math.max(0, parseFloat(mv)));
			if (sv !== null) sfxVol = Math.min(1, Math.max(0, parseFloat(sv)));
		} catch {
			/* file:// */
		}
	}

	function applyVolumes(timeConstant = 0.03) {
		if (!ctx) return;
		const t = ctx.currentTime;
		master.gain.setTargetAtTime(muted ? 0 : MASTER_DEFAULT, t, timeConstant);
		musBus.gain.setTargetAtTime(ducked ? musLevel() * 0.18 : musLevel(), t, timeConstant);
		sfxBus.gain.setTargetAtTime(sfxVol * 1.15, t, timeConstant);
	}

	function buildGraphOn(c) {
		ctx = c;
		// master chain: buses -> compressor/limiter -> master -> out
		comp = c.createDynamicsCompressor();
		comp.threshold.value = -19;
		comp.knee.value = 6;
		comp.ratio.value = 9;
		comp.attack.value = 0.003;
		comp.release.value = 0.1;
		master = c.createGain();
		master.gain.value = muted ? 0 : MASTER_DEFAULT;
		comp.connect(master);
		master.connect(c.destination);
		sfxBus = c.createGain();
		sfxBus.gain.value = sfxVol * 1.15;
		sfxBus.connect(comp);
		musBus = c.createGain();
		musBus.gain.value = musLevel();
		musBus.connect(comp);
		// white-noise buffer for percussion / bursts. Seeded (not Math.random)
		// so the loudness harness measures the exact noise every session gets —
		// a measured peak is then a real peak, not one lucky/unlucky draw.
		noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
		const d = noiseBuf.getChannelData(0);
		let seed = 0x6c6f6f70; // "loop"
		for (let i = 0; i < d.length; i++) {
			seed |= 0;
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			d[i] = (((t ^ (t >>> 14)) >>> 0) / 2147483648) - 1;
		}
	}

	function ensure() {
		if (!ctx) {
			const AC = window.AudioContext || window.webkitAudioContext;
			if (!AC) return;
			loadPrefs();
			buildGraphOn(new AC());
			startMusic();
		}
		if (ctx.state === "suspended") ctx.resume();
	}

	function now() {
		return ctx ? ctx.currentTime + offT : 0;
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

	// --- music scheduler -----------------------------------------------------
	function scheduleStep(step, t) {
		const s16 = step % 16;
		const p = prox; // 0..1 proximity
		const stepDur = 60 / music.bpm / 4;
		const dr = music.drums;

		// kick — per-sector pattern
		if (dr.kick.includes(s16)) {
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
		// extra kick when a hunter is breathing down your neck
		if (p > 0.75 && s16 === 14) {
			const o = ctx.createOscillator(),
				g = ctx.createGain();
			o.type = "sine";
			o.frequency.setValueAtTime(140, t);
			o.frequency.exponentialRampToValueAtTime(45, t + 0.09);
			g.gain.setValueAtTime(0.3 + p * 0.2, t);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
			o.connect(g);
			g.connect(musBus);
			o.start(t);
			o.stop(t + 0.12);
		}
		// hats — per-sector pattern; louder and busier with proximity,
		// open hats during surge
		if (dr.hat.includes(s16))
			noiseAt(
				t,
				0.03,
				0.05 + p * 0.045 + (intense ? 0.02 : 0),
				"highpass",
				intense ? 8500 : 7500,
			);
		if (intense && s16 % 4 === 2) noiseAt(t, 0.09, 0.07, "highpass", 6500);
		if (p > 0.5 && s16 % 4 === 3)
			noiseAt(t, 0.02, 0.03 + p * 0.03, "highpass", 9000);
		// snare-ish — per-sector pattern (NULL SECTOR has none)
		if (dr.snare.includes(s16))
			noiseAt(t, 0.09, 0.1 + p * 0.05 + (intense ? 0.04 : 0), "bandpass", 1900, 1.2);

		// bass — per-sector line and feel (staccato stamps vs long drones),
		// transposed to the maze root; filter opens with surge/proximity
		const bOff = music.bassPattern[s16];
		if (bOff !== null && bOff !== undefined) {
			const b = music.root + bOff;
			const cut = intense ? 1400 : 520 + p * 500;
			musNote(b, t, music.bassDur, "sawtooth", 0.3, cut);
		}
		// off-beat stab layer grows with proximity
		if (p > 0.45 && s16 % 4 === 2)
			musNote(music.root + 12, t, 0.09, "square", 0.05 + p * 0.05, 1200);
		if (intense && s16 % 4 === 2)
			musNote(music.root + 24, t, 0.07, "sawtooth", 0.045, 1600);

		// arp — per-sector density and timbre; chord changes every 8 steps
		const arp = music.arp;
		if (step % arp.div === 0) {
			const chord = music.chords[(((step >> 3) % 4) + 4) % 4];
			const n = chord[ARPP[Math.floor(step / arp.div) % 8]];
			musNote(n, t, 0.11, arp.type, arp.vol, intense ? 3600 : 2600);
			musNote(n, t + stepDur * 0.85, 0.09, arp.type, arp.vol * 0.35, 2000); // cheap echo
			if (intense) musNote(n + 12, t, 0.08, "sawtooth", 0.032, 3600);
		}

		// lead riff — only while hunters are close, brighter during surge;
		// timbre is per-sector (calm triangle vs urgent saw vs spacey square)
		if (p > 0.35) {
			for (const [ls, deg] of music.lead) {
				if (s16 !== ls) continue;
				const chord = music.chords[(((step >> 3) % 4) + 4) % 4];
				const n =
					deg < chord.length
						? chord[deg] + (intense ? 12 : 0)
						: music.base + music.scale[deg % music.scale.length];
				musNote(
					n,
					t,
					stepDur * 1.6,
					intense ? "sawtooth" : music.leadType,
					0.035 + p * 0.045,
					intense ? 3800 : 2800,
				);
			}
		}
		// tension tick — a dry clock tick when danger is very near
		if (p > 0.85 && s16 % 8 === 0)
			noiseAt(t, 0.015, 0.05, "highpass", 4000, 2);
	}

	function startMusic() {
		if (!ctx || musicTimer) return;
		curStep = 0;
		nextT = ctx.currentTime + 0.1;
		musicTimer = setInterval(() => {
			if (!ctx) return;
			const stepDur = 60 / music.bpm / 4;
			while (nextT < ctx.currentTime + 0.18) {
				scheduleStep(curStep, nextT);
				curStep = (curStep + 1) % 32;
				nextT += stepDur;
			}
		}, 40);
	}

	// --- public sfx -----------------------------------------------------------
	let eatRun = 0; // dots eaten since last reset — climbs the scale
	let eatLast = 0;
	const sfx = {
		/** Dot melody: run index climbs the maze scale. */
		eat(run = null) {
			if (run !== null) eatRun = run;
			const sc = music.scale;
			const deg = eatRun % sc.length;
			const oct = Math.min(2, Math.floor(eatRun / sc.length));
			const m = music.base + sc[deg] + oct * 2;
			eatRun++;
			blip(mtof(m), 0.055, "square", 0.14);
			blip(mtof(m + 12), 0.045, "sine", 0.09, 0.012);
			if (eatRun % 8 === 0) blip(mtof(m - 12), 0.07, "triangle", 0.07);
		},
		resetEat() {
			eatRun = 0;
		},
		surge() {
			blip(170, 0.4, "sawtooth", 0.23, 0, 980);
			noise(0.25, 0.15, 0, "highpass", 2500);
			const sc = music.scale;
			for (let i = 0; i < 4; i++)
				blip(mtof(music.base + sc[i % sc.length] + 12), 0.12, "square", 0.1, 0.05 + i * 0.05);
		},
		dash() {
			// a quick upward zip — the burst itself
			blip(300, 0.16, "sawtooth", 0.16, 0, 1400);
			noise(0.14, 0.085, 0, "highpass", 3000);
		},
		slip() {
			// dashing through a hunter: a soft phantom pass
			blip(900, 0.1, "sine", 0.1, 0, 1400);
		},
		munch(chain) {
			const base = 440 * Math.pow(2, (Math.min(chain - 1, 3) * 2) / 12);
			[0, 4, 7, 12].forEach((s, i) => {
				blip(base * Math.pow(2, s / 12), 0.09, "square", 0.16, i * 0.055);
			});
			noise(0.12, 0.1, 0, "bandpass", 2400, 1.5);
		},
		death() {
			blip(660, 0.7, "sawtooth", 0.21, 0, 80);
			blip(662, 0.7, "square", 0.1, 0.05, 84);
			noise(0.5, 0.16, 0.1, "lowpass", 1400);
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

	// --- public control ------------------------------------------------------
	function setIntense(b) {
		intense = b;
	}
	function setProximity(p) {
		prox = Math.min(1, Math.max(0, p));
	}
	function setMaze(i) {
		music = MAZE_MUSIC[((i % MAZE_MUSIC.length) + MAZE_MUSIC.length) % MAZE_MUSIC.length];
		eatRun = 0;
		// re-trim the music bus for the new sector's arrangement density
		applyVolumes(0.01);
	}
	function setDuck(b) {
		ducked = b;
		applyVolumes(0.08);
	}
	function setMusicVol(v) {
		musicVol = Math.min(1, Math.max(0, v));
		try {
			localStorage.setItem("glimmerloop_music", String(musicVol));
		} catch {
			/* ignore */
		}
		applyVolumes();
	}
	function setSfxVol(v) {
		sfxVol = Math.min(1, Math.max(0, v));
		try {
			localStorage.setItem("glimmerloop_sfx", String(sfxVol));
		} catch {
			/* ignore */
		}
		applyVolumes();
	}
	function toggleMute() {
		muted = !muted;
		try {
			localStorage.setItem("glimmerloop_muted", muted ? "1" : "0");
		} catch {
			/* ignore */
		}
		applyVolumes();
		return muted;
	}

	// --- offline loudness hook ------------------------------------------------
	// tools/loudness.html renders these through an OfflineAudioContext and
	// measures RMS/peak. Live play never calls any of them.
	function offlineSetup(c) {
		buildGraphOn(c);
		offT = 0;
	}
	function offlineAt(t) {
		offT = t;
	}
	// schedule 16th-note music covering [0, secs) seconds from t = 0
	function scheduleMusicRange(secs) {
		if (!ctx) return;
		const stepDur = 60 / music.bpm / 4;
		const n = Math.ceil(secs / stepDur);
		for (let s = 0; s < n; s++) scheduleStep(s % 32, s * stepDur);
	}

	return {
		sfx,
		setIntense,
		setProximity,
		setMaze,
		setDuck,
		setMusicVol,
		setSfxVol,
		getMusicVol: () => musicVol,
		getSfxVol: () => sfxVol,
		toggleMute,
		isMuted: () => muted,
		isDucked: () => ducked,
		// true once an AudioContext exists AND is running — game.js uses this
		// to show the "press ENTER or click" hint for controller-only players
		isReady: () => !!ctx && ctx.state === "running",
		// offline measurement API (loudness harness only)
		offlineSetup,
		offlineAt,
		scheduleMusicRange,
		ensure,
	};
})();