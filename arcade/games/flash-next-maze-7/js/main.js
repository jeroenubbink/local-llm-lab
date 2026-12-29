/* OVERCLOCK — main.js : boot, audio unlock, fixed-timestep loop. */
(function (root) {
  'use strict';
  var OC = root.OC;

  var canvas = document.getElementById('game');
  OC.Input.init();
  OC.Game.init(canvas);

  // Browsers only allow audio after real user activation.  A gamepad button is
  // NOT activation, so the player has to press a key, click or touch once.
  // After that the sticky activation lasts and the pad is enough on its own.
  function wakeAudio() {
    OC.Sound.init();
    OC.Sound.resume();
    OC.Sound.setPaused(OC.Game.state === 'paused');
    if (!OC.Game.audioReady) {
      OC.Game.audioReady = true;
      if (OC.Game.state === 'boot') OC.Sound.setTrack('menu');
    }
  }
  root.addEventListener('keydown', wakeAudio);
  root.addEventListener('pointerdown', wakeAudio);
  root.addEventListener('touchstart', wakeAudio);

  var STEP = 1 / 120;
  var acc = 0, last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    // time scale: a brief slow motion after eating a daemon, easing back to 1
    if (OC.Game.timeScale < 1) OC.Game.timeScale = Math.min(1, OC.Game.timeScale + dt * 2.2);
    var guard = 0, first = true;
    OC.Input.update();
    while (acc >= STEP && guard++ < 20) {
      acc -= STEP;
      var ts = OC.Game.state === 'dying' ? OC.Game.slowmo : OC.Game.timeScale;
      var wdt = STEP * ts;
      OC.Game.update(wdt);
      if (first) { OC.Input.consumeEdges(); first = false; }
    }
    if (guard >= 20) acc = 0;      // never let the simulation spiral after a stall
    OC.Sound.update();
    OC.Game.render();
    OC.Input.endFrame();
  }
  requestAnimationFrame(frame);

  // keep audio unlocked after tab switches
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && OC.Sound.ctx && OC.Sound.ctx.state === 'suspended') OC.Sound.ctx.resume();
  });
})(window);
