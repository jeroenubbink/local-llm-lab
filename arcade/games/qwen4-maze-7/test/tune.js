"use strict";
/* GLIMMERLOOP difficulty tuner.  Overrides the per-sector diff knobs in
   js/mazes.js (in memory) and reports novice/competent clear rates.
   Usage:
     node test/tune.js 40                 # baseline with current knobs
     node test/tune.js 40 --ov ov.json    # apply overrides {"3": {"enemySpeed": 5.0}}
   Knobs: enemySpeed firstRelease releaseGap surgeDur bruteRadius frightMul
          waves (JSON array of [secs, hunt]) */

const { playRun, MAZES } = require("./bot.js");

const args = process.argv.slice(2);
const runs = parseInt(args[0] || "40", 10);
const novice = !args.includes("competent");

const ovIdx = args.indexOf("--ov");
if (ovIdx !== -1) {
	const ov = JSON.parse(require("fs").readFileSync(args[ovIdx + 1], "utf8"));
	for (const [secStr, knobs] of Object.entries(ov)) {
		const sec = parseInt(secStr, 10) - 1;
		for (const [k, v] of Object.entries(knobs)) MAZES[sec].diff[k] = v;
	}
}

const out = [];
for (let i = 0; i < MAZES.length; i++) {
	let clears = 0,
		deaths = 0;
	for (let r = 0; r < runs; r++) {
		const res = playRun(i, r, novice);
		if (res.cleared) clears++;
		deaths += res.deaths;
	}
	out.push({ i, pct: (clears / runs) * 100, dpr: deaths / runs });
	process.stderr.write(
		`${i + 1} ${MAZES[i].name.padEnd(16)} ${clears}/${runs} = ${(
			(clears / runs) * 100
		).toFixed(0)}%  deaths/run ${(deaths / runs).toFixed(2)}\n`,
	);
}
console.log(
	`${novice ? "NOVICE " : "COMPET "} clear curve: ${out.map((o) => o.pct.toFixed(0)).join(" / ")} %   deaths/run: ${out.map((o) => o.dpr.toFixed(2)).join(" / ")}`,
);