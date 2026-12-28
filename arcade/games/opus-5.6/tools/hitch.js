/* Runs inside the platformer's page: plays on (use &bot=1) until the level ends or `ms` is over and lists every late frame: where it happened and which part took the time. */
function hitch(ms) {
  return new Promise((res) => {
    const now = performance.now.bind(performance), own = window.requestAnimationFrame.bind(window), LS = window.LS, late = [], part = {}; let n = 0, last = now(), over = null;
    const time = (o, k, name) => { const f = o?.[k]; if (typeof f !== 'function') return; o[k] = function (...a) { const s = now(); try { return f.apply(this, a); } finally { part[name] = (part[name] ?? 0) + now() - s; } }; };
    time(LS.Render, 'draw', 'draw'); time(LS.Render, 'loadLevel', 'load'); time(LS.Actors, 'draw', 'actors'); time(LS.Actors, 'drawBehind', 'behind'); time(LS.Audio, 'event', 'sound'); time(LS.Audio, 'update', 'soundTick'); time(LS.Audio, 'music', 'music'); time(LS.UI, 'event', 'ui'); time(LS.UI, 'hud', 'hud'); time(LS.UI, 'update', 'uiTick'); time(LS.Sim, 'step', 'sim');
    const t0 = last, end = last + ms;
    const f = () => { const t = now(), d = t - last; last = t; n++; const S = LS.Game.S; if (d > 21 && n > 3) late.push([+((t - t0) / 1000).toFixed(1), Math.round(d), S ? Math.round(S.hero.x / 64) + ',' + Math.round(S.hero.y / 64) : '-', Object.entries(part).filter((x) => x[1] >= 2).map(([k, v]) => k + ' ' + v.toFixed(0)).join(' ')]); for (const k in part) part[k] = 0;
      const fin = LS.Game.state !== 'play' && LS.Game.state !== 'pause'; if (fin && !over) over = t + 4000; if (t < end && !(over && t > over)) return own(f); res({ seconds: +((t - t0) / 1000).toFixed(0), frames: n, late: late.length, over34: late.filter((x) => x[1] > 34).length, list: late.slice(0, 60).map((x) => x.join(' ')) }); };
    own(f);
  });
}
