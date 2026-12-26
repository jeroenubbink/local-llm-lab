/* OVERCLOCK — main.js : boot + fixed-timestep loop. */
(function (root) {
  'use strict';
  var OC = root.OC;

  var canvas = document.getElementById('game');
  OC.Input.init();
  OC.Game.init(canvas);

  var STEP = 1 / 120;
  var acc = 0, last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    var guard = 0, first = true;
    OC.Input.update();
    while (acc >= STEP && guard++ < 20) {
      acc -= STEP;
      var wdt = STEP * (OC.Game.state === 'dying' ? OC.Game.slowmo : 1);
      OC.Game.update(wdt);
      if (first) { OC.Input.consumeEdges(); first = false; }
    }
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
