// main.js — bootstrap + main loop
window.NF = window.NF || {};
(function(){
  const t0 = performance.now();

  // ---------- on-screen error reporting (no devtools needed) ----------
  let errShown = false;
  function showErr(msg){
    let el = document.getElementById('err-overlay');
    if(!el){
      el = document.createElement('div');
      el.id = 'err-overlay';
      document.body.appendChild(el);
    }
    if(!errShown){
      el.innerHTML = '<div class="err-title">⚠ NEON FURY ERROR</div>';
      errShown = true;
    }
    el.style.display = 'block';
    el.textContent += '\n' + msg;
    console.error('[NEON FURY]', msg);
  }
  window.addEventListener('error', e=>{
    showErr((e.message||'error') + (e.filename ? '  ('+String(e.filename).split('/').pop()+':'+e.lineno+')' : ''));
  });
  window.addEventListener('unhandledrejection', e=>{
    showErr('promise: ' + String(e.reason && e.reason.message || e.reason));
  });

  // ---------- crash-proof main loop, fixed 60Hz logic ----------
  // Game logic steps at a locked 1/60s no matter the display refresh rate
  // (frame data, timers and hitstun only mean something at a fixed rate);
  // rendering happens once per animation frame. The accumulator clamps so a
  // long stall (tab switch, GC pause) can't spiral: max 4 steps per frame,
  // backlog discarded. A single bad frame must never kill the loop.
  const STEP_MS = 1000/60;
  let acc = 0, last = performance.now();
  function loop(now){
    requestAnimationFrame(loop);
    if(typeof now !== 'number') now = performance.now();
    acc += Math.min(250, now - last);
    last = now;
    let steps = 0;
    while(acc >= STEP_MS && steps < 4){
      try { NF.game.update(); } catch(e){ showErr('frame error: ' + (e && e.message ? e.message : e)); }
      acc -= STEP_MS; steps++;
    }
    if(steps === 4) acc = 0;
    try { NF.game.render(); focusWatchdog(); } catch(e){ showErr('render error: ' + (e && e.message ? e.message : e)); }
  }

  // ---------- focus watchdog ----------
  // If the page loses focus (e.g. a browser AI panel steals it), keys never
  // arrive. Poll: when the page is focused but idle on a menu, nudge it so a
  // stray keypress or click still gets through. Also re-focus on pointerdown.
  let idleFrames = 0;
  function focusWatchdog(){
    const st = NF.game.G.state;
    const onMenu = st === 'title' || st === 'select' || st === 'result' || st === 'controls';
    if(document.hasFocus && document.hasFocus() && onMenu){
      idleFrames++;
      // every ~2s of "focused but nothing happening", synthesize an edge so
      // any pending real input can't be lost; harmless if input is already working
      if(idleFrames >= 120){
        idleFrames = 0;
        NF.input.forceMenuAdvance();
      }
    } else {
      idleFrames = 0;
    }
  }

  window.addEventListener('load', ()=>{
    // click/tap anywhere unlocks audio and also acts as "any button"
    window.addEventListener('pointerdown', ()=>{
      NF.audio.unlock();
      if(window.focus) window.focus();
      if(NF.game.G.state === 'title') NF.game.beginFromTitle();
    });
    NF.game.setState('title');
    requestAnimationFrame(loop);
    console.log('[NEON FURY] booted in', Math.round(performance.now()-t0), 'ms');
    console.log('[NEON FURY] diag:', JSON.stringify(NF.input.diag()));
  });
})();