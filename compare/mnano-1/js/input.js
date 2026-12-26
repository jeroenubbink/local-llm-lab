// input.js — unified keyboard + Gamepad API input
window.NF = window.NF || {};
(function () {
  const Actions = ['left','right','up','down','punch','kick','throw','special','block','start'];

  const keyboard = { left:false,right:false,up:false,down:false,punch:false,kick:false,throw:false,special:false,block:false,start:false };
  const keymap = {
    'ArrowLeft':'left','KeyA':'left',
    'ArrowRight':'right','KeyD':'right',
    'ArrowUp':'up','KeyW':'up','Space':'up',
    'ArrowDown':'down','KeyS':'down',
    'KeyJ':'punch','KeyX':'punch',
    'KeyK':'kick','KeyC':'kick',
    'KeyL':'special','KeyZ':'special',
    'KeyU':'block','ShiftLeft':'block','ShiftRight':'block','KeyI':'block',
    'Enter':'start','Escape':'start'
  };
  // edge-triggered "pressed this frame" tracking
  const pressed = {};
  const justPressed = {};

  // input buffer: presses made while the character can't act (recovery,
  // hitstun, hitstop, landing) are remembered for a few frames and executed
  // at the first actionable frame — this is what stops "swallowed" buttons
  const BUF_FRAMES = 7;
  const buf = {};

  // Attack buttons are also a chord: punch + kick within three logic frames
  // becomes a throw. Keep the first normal press buffered for the usual case,
  // then replace both buffered normals if the second button completes a chord.
  let inputFrame = 0;
  const lastAttackPress = {};
  function registerPress(a){
    if(a!=='punch' && a!=='kick') return;
    const other = a==='punch' ? 'kick' : 'punch';
    const prior = lastAttackPress[other];
    if(prior && inputFrame-prior.frame<=3){
      justPressed.throw = true;
      buf.throw = BUF_FRAMES;
      delete buf.punch;
      delete buf.kick;
      delete lastAttackPress.punch;
      delete lastAttackPress.kick;
    } else {
      lastAttackPress[a] = { frame:inputFrame };
    }
  }

  function setKey(code, val){
    const a = keymap[code];
    if(!a) return false;
    if(val && !keyboard[a]){ justPressed[a] = true; buf[a] = BUF_FRAMES; registerPress(a); }
    keyboard[a] = val;
    return true;
  }

  window.addEventListener('keydown', e=>{
    if(setKey(e.code,true)){ NF.audio.unlock(); if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault(); }
  });
  window.addEventListener('keyup', e=>{ setKey(e.code,false); });
  window.addEventListener('blur', ()=>{ for(const k in keyboard) keyboard[k]=false; });

  // ---- gamepad ----
  const pad = { connected:false, index:null, id:'' };
  const gpState = { left:false,right:false,up:false,down:false,punch:false,kick:false,throw:false,special:false,block:false,start:false };
  const gpJust = {};
  const gpPrevDir = { left:false,right:false,up:false,down:false };

  // standard mapping button indices
  const BTN = { A:0, B:1, X:2, Y:3, LB:4, RB:5, LT:6, RT:7, SELECT:8, START:9,
                DPAD_UP:12, DPAD_DOWN:13, DPAD_LEFT:14, DPAD_RIGHT:15 };

  // pressing a button on a sleeping controller wakes it; menus treat the wake as "any button"
  let padWake = false;
  // previous frame's pressed state per physical button, for true edge detection
  const gpPrev = {};
  window.addEventListener('gamepadconnected', e=>{
    pad.connected = true; pad.index = e.gamepad.index; pad.id = e.gamepad.id;
    padWake = true;
    document.getElementById('gamepad-badge').classList.remove('hidden');
    const dot = document.getElementById('pad-status'); if(dot) dot.classList.add('on');
  });
  window.addEventListener('gamepaddisconnected', ()=>{
    pad.connected=false; pad.index=null;
    for(const k in gpPrev) delete gpPrev[k];
    for(const k in gpPrevDir) gpPrevDir[k]=false;
    document.getElementById('gamepad-badge').classList.add('hidden');
    const dot = document.getElementById('pad-status'); if(dot) dot.classList.remove('on');
  });

  function readGamepad(){
    for(const k in gpState) gpState[k]=false;
    if(!pad.connected) return;
    const nav = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = nav[pad.index];
    if(!gp){
      for(const k in gpPrevDir) gpPrevDir[k]=false;
      return;
    }
    const b = i => gp.buttons[i] && gp.buttons[i].pressed;
    const ax = gp.axes[0]||0, ay = gp.axes[1]||0;
    const DEAD = 0.35;

    if(ax < -DEAD || b(BTN.DPAD_LEFT)) gpState.left = true;
    if(ax >  DEAD || b(BTN.DPAD_RIGHT)) gpState.right = true;
    if(ay < -DEAD || b(BTN.DPAD_UP)) gpState.up = true;
    if(ay >  DEAD || b(BTN.DPAD_DOWN)) gpState.down = true;

    // Directions are edges too. Button edges alone do not cover the D-pad or
    // stick, and without these edges the fighter never sees a double-tap.
    for(const k of ['left','right','up','down']){
      if(gpState[k] && !gpPrevDir[k]){ gpJust[k]=true; buf[k]=BUF_FRAMES; }
      gpPrevDir[k]=gpState[k];
    }

    const map = { [BTN.A]:'up', [BTN.X]:'punch', [BTN.B]:'kick', [BTN.Y]:'special',
                  [BTN.LB]:'block', [BTN.LT]:'block', [BTN.RB]:'special', [BTN.RT]:'punch',
                  [BTN.START]:'start' };
    // edge-trigger: fire gpJust only on the frame a button actually goes down,
    // never while it is held (holding must not re-fire "just pressed" every frame)
    for(const idx in map){
      const down = !!b(+idx);
      if(down && !gpPrev[idx]){ gpJust[map[idx]] = true; buf[map[idx]] = BUF_FRAMES; registerPress(map[idx]); }
      if(down) gpState[map[idx]] = true;
      gpPrev[idx] = down;
    }
  }

  NF.input = {
    Actions,
    // merged state (keyboard OR gamepad)
    state(){
      const s = {};
      for(const a of Actions) s[a] = keyboard[a] || gpState[a];
      return s;
    },
    // edge: true only on the frame the action went down
    pressed(a){
      return !!(justPressed[a] || gpJust[a]);
    },
    // consume per-frame edges; call once at end of each update.
    // freezeBuf: don't tick the buffer down while the action is frozen
    // (hitstop) — mashing through an impact freeze should still register
    endFrame(freezeBuf){
      inputFrame++;
      for(const k in justPressed) delete justPressed[k];
      for(const k in gpJust) delete gpJust[k];
      if(freezeBuf) return;
      for(const k in buf){ if(--buf[k] <= 0) delete buf[k]; }
    },
    // true once when a buffered press is available; clears it
    consume(a){
      if(buf[a] > 0){ delete buf[a]; return true; }
      return false;
    },
    // any input at all (for menus)
    anyPressed(){
      if(Object.values(justPressed).some(Boolean)) return true;
      if(Object.values(gpJust).some(Boolean)) return true;
      return false;
    },
    // force a menu advance (used by the focus watchdog and click fallback)
    forceMenuAdvance(){
      for(const k in justPressed) justPressed[k]=true;
      for(const k in gpJust) gpJust[k]=true;
    },
    anyHeld(){
      return Actions.some(a=>keyboard[a]||gpState[a]);
    },
    // diagnostics: is the page focused, is a gamepad seen?
    diag(){
      return { focused: document.hasFocus ? document.hasFocus() : null, pad: pad.connected, padId: pad.id || null };
    },
    // true once when a controller wakes up (first button press), then consumed
    consumePadWake(){ const v=padWake; padWake=false; return v; },
    readGamepad,
    pad
  };

  // poll gamepad each frame from the main loop
  NF.input._poll = function(){ readGamepad(); };
})();