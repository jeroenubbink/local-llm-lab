/* EMBERLING — src/main.js
   Boots the game, sizes the canvas, and runs a fixed 60 Hz step so the
   physics behave identically on a 60 Hz laptop and a 144 Hz monitor.
   No modules, no fetch, no network: plain <script> files loaded in order,
   which is what lets index.html open straight from the filesystem.
*/
(function (PL) {
  'use strict';

  var STEP = 1000 / 60;
  var MAXFRAME = 4;                 // steps per frame, so a stall never spirals

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
    var cv = document.getElementById('game');
    var boot = document.getElementById('boot');
    if (!cv) return;
    cv.width = PL.VW; cv.height = PL.VH;
    if (boot) boot.className = 'hidden';

    var game = new PL.Game(cv);
    PL.game = game;

    /* ---- crisp integer scaling to the window ---- */
    function resize() {
      var availW = window.innerWidth, availH = window.innerHeight;
      var s = Math.max(1, Math.floor(Math.min(availW / PL.VW, availH / PL.VH)));
      // allow fractional down-scaling only on very small windows
      if (availW < PL.VW || availH < PL.VH) s = Math.max(0.5, Math.min(availW / PL.VW, availH / PL.VH));
      var w = Math.round(PL.VW * s), h = Math.round(PL.VH * s);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
    }
    window.addEventListener('resize', resize);
    resize();

    /* ---- audio needs a real user gesture; the input layer tells us when ---- */
    PL.input.onFirstGesture(function () {
      PL.audio.init();
      PL.audio.resume();
      if (PL.util.save.music === false) { PL.audio.setMusic(false); PL.audio.setSfx(false); }
    });
    // a click on the page also wakes audio (and focuses the canvas)
    window.addEventListener('pointerdown', function () {
      PL.audio.init(); PL.audio.resume();
      try { cv.focus(); } catch (e) { }
    });

    /* ---- pause the loop when the tab is hidden (and never eat an input) ---- */
    var hidden = false;
    document.addEventListener('visibilitychange', function () {
      hidden = document.hidden;
      if (hidden && game.state === 'play') { game.setState('pause'); PL.audio.sfx('pauseIn'); }
      last = 0;
    });

    var last = 0, acc = 0, fps = 60, fpsT = 0, frames = 0;
    function frame(now) {
      if (!last) last = now;
      var dt = now - last;
      last = now;
      if (dt > 250) dt = STEP;                 // came back from a stall
      // the slow-motion assist scales the clock, not the physics: the same
      // fixed step runs, just fewer of them per second, so jumps still feel
      // exact, there is only more time to make them
      var ts = game.timeScale > 0 ? game.timeScale : 1;
      acc += dt * ts;
      var steps = 0;
      while (acc >= STEP && steps < MAXFRAME) {
        PL.input.poll();
        try { game.update(); } catch (e) { fatal(e); throw e; }
        acc -= STEP;
        steps++;
        frames++;
      }
      if (acc > STEP * MAXFRAME) acc = 0;
      if (!hidden) {
        try { game.draw(); } catch (e) { fatal(e); throw e; }
      }
      fpsT += dt;
      if (fpsT > 1000) { fps = frames * 1000 / fpsT; frames = 0; fpsT = 0; PL.fps = fps; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    /* ---- a readable error instead of a black rectangle ---- */
    var saidFatal = false;
    function fatal(e) {
      if (saidFatal) return;
      saidFatal = true;
      var ctx = game.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#160f1c'; ctx.fillRect(0, 0, PL.VW, PL.VH);
      ctx.fillStyle = '#ff5b3a';
      PL.font.text(ctx, 'THE SPARK STUTTERED', 16, 20, '#ff5b3a', 2);
      ctx.fillStyle = '#ffe9a0';
      var msg = String((e && (e.stack || e.message)) || e).split('\n').slice(0, 9);
      for (var i = 0; i < msg.length; i++) {
        PL.font.text(ctx, msg[i].slice(0, 78), 12, 54 + i * 12, '#b58a8a', 1);
      }
      PL.font.text(ctx, 'RELOAD THE PAGE TO TRY AGAIN', 16, PL.VH - 26, '#ffe9a0', 1);
      try { ctx.imageSmoothingEnabled = false; } catch (e2) { }
    }
    window.addEventListener('error', function (ev) { if (ev && ev.error) fatal(ev.error); });

    /* ---- focus: keys go to the window, so nothing to do, but make the
            canvas tabbable and keep the browser from scrolling ---- */
    cv.setAttribute('tabindex', '0');
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' || e.code === 'ArrowRight') e.preventDefault();
    }, { passive: false });
  });
})(window.EMBERLING = window.EMBERLING || {});
