// game.js — main game: states, arena, rounds, HUD, combat resolution
window.NF = window.NF || {};
(function(){
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const GROUND = NF.GROUND_Y;

  // ---------- DOM refs ----------
  const $ = id=>document.getElementById(id);
  const hud=$('hud'), titleScr=$('screen-title'), selectScr=$('screen-select'),
        resultScr=$('screen-result'), controlsScr=$('screen-controls'),
        rosterEl=$('roster'), selectInfo=$('select-info');

  // ---------- game state ----------
  const G = {
    state:'title',
    p1:null, p2:null,
    p1Char:null, p2Char:null,
    p1Wins:0, p2Wins:0,
    round:1,
    timer:60, timerFloat:60,
    phase:'idle',          // fight sub-phase: idle|intro|active|ko|roundover
    phaseT:0,
    announce:null,         // {text,sub,t,dur,color}
    selIndex:0,
    selConfirmed:false,
    paused:false,
    slowmo:0,
    hitstop:0,
    frame:0,
    twoPlayer:false,
    difficulty:1
  };

  // ---------- arena ----------
  const stars = [];
  for(let i=0;i<70;i++) stars.push({x:Math.random()*W,y:Math.random()*GROUND*0.9,r:Math.random()*1.6+0.4,tw:Math.random()*Math.PI*2});
  const buildings=[];
  (function(){ let x=0; while(x<W){ const w=40+Math.random()*70, h=80+Math.random()*220; buildings.push({x,w,h,hue:Math.random()<0.5?'#22e6ff':'#ff2fd6'}); x+=w+8; } })();

  // The static parts of the arena never change, so they are baked once into
  // offscreen canvases and blitted per frame: sky+sun on the far layer,
  // skyline+floor+grid on the near layer. Stars twinkle live between them.
  function bakeLayer(paint){
    const c=document.createElement('canvas');
    c.width=W; c.height=H;
    paint(c.getContext('2d'));
    return c;
  }
  const layerFar = bakeLayer(function(g){
    // sky
    const sky=g.createLinearGradient(0,0,0,H);
    sky.addColorStop(0,'#1a0533'); sky.addColorStop(0.5,'#2a0a4a'); sky.addColorStop(0.75,'#0d0221'); sky.addColorStop(1,'#05010f');
    g.fillStyle=sky; g.fillRect(0,0,W,H);

    // sun
    const sy=GROUND-180;
    const sg=g.createRadialGradient(W/2,sy,10,W/2,sy,180);
    sg.addColorStop(0,'rgba(255,120,60,0.9)'); sg.addColorStop(0.5,'rgba(255,47,120,0.35)'); sg.addColorStop(1,'rgba(255,47,120,0)');
    g.fillStyle=sg; g.beginPath(); g.arc(W/2,sy,180,0,Math.PI*2); g.fill();
    g.fillStyle='#ff7a3c';
    g.beginPath(); g.arc(W/2,sy,90,0,Math.PI*2); g.fill();
    // sun stripes
    g.fillStyle='rgba(26,5,51,0.9)';
    for(let i=0;i<6;i++){ g.fillRect(W/2-95, sy-10+i*16, 190, 5+i); }
  });
  const layerNear = bakeLayer(function(g){
    // skyline
    for(const b of buildings){
      g.fillStyle='rgba(10,4,30,0.9)';
      g.fillRect(b.x, GROUND-b.h, b.w, b.h);
      g.strokeStyle=b.hue; g.globalAlpha=0.5; g.lineWidth=2;
      g.strokeRect(b.x, GROUND-b.h, b.w, b.h);
      // windows
      g.fillStyle=b.hue; g.globalAlpha=0.35;
      for(let wy=GROUND-b.h+10; wy<GROUND-14; wy+=18){
        for(let wx=b.x+6; wx<b.x+b.w-8; wx+=14){
          if(((wx*7+wy*13)|0)%3===0) g.fillRect(wx,wy,5,7);
        }
      }
      g.globalAlpha=1;
    }

    // floor
    const fg=g.createLinearGradient(0,GROUND,0,H);
    fg.addColorStop(0,'#12042a'); fg.addColorStop(1,'#05010f');
    g.fillStyle=fg; g.fillRect(0,GROUND,W,H-GROUND);

    // neon grid floor (perspective)
    g.strokeStyle='rgba(34,230,255,0.35)'; g.lineWidth=1.5;
    g.beginPath(); g.moveTo(0,GROUND); g.lineTo(W,GROUND); g.stroke();
    g.strokeStyle='rgba(255,47,214,0.25)';
    const vpX=W/2;
    for(let i=-10;i<=10;i++){
      const fx=vpX+i*140;
      g.beginPath(); g.moveTo(vpX+(fx-vpX)*0.12, GROUND); g.lineTo(fx, H); g.stroke();
    }
    for(let gy=GROUND+14; gy<H; gy+=22){
      g.globalAlpha=0.5;
      g.beginPath(); g.moveTo(0,gy); g.lineTo(W,gy); g.stroke();
      g.globalAlpha=1;
    }
  });

  function drawArena(){
    ctx.drawImage(layerFar,0,0);

    // stars (live twinkle)
    for(const s of stars){
      s.tw+=0.03;
      ctx.globalAlpha=0.4+Math.sin(s.tw)*0.3;
      ctx.fillStyle='#cfe6ff';
      ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha=1;

    ctx.drawImage(layerNear,0,0);
  }

  // ---------- announcements ----------
  function announce(text,sub,dur,color){
    G.announce={text,sub:sub||'',t:0,dur:dur||70,color:color||'#ffe93b'};
  }
  function drawAnnounce(){
    const a=G.announce; if(!a) return;
    const prog=a.t/a.dur;
    if(prog>=1) return;
    // pop-in scale
    let scale=1;
    if(a.t<10) scale=0.4+ (a.t/10)*0.8;
    else if(a.t>a.dur-12) scale=1+ (a.t-(a.dur-12))/12*0.4;
    const alpha = prog>0.8 ? (1-prog)/0.2 : 1;
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.translate(W/2,H*0.38);
    ctx.scale(scale,scale);
    ctx.textAlign='center';
    ctx.font='900 92px "Segoe UI",sans-serif';
    ctx.fillStyle=a.color;
    ctx.shadowColor=a.color; ctx.shadowBlur=30;
    ctx.fillText(a.text,0,0);
    if(a.sub){
      ctx.font='700 30px "Segoe UI",sans-serif';
      ctx.fillStyle='#fff'; ctx.shadowBlur=14;
      ctx.fillText(a.sub,0,52);
    }
    ctx.restore();
    ctx.shadowBlur=0;
  }

  // ---------- HUD ----------
  function buildRounds(el,wins){
    el.innerHTML='';
    for(let i=0;i<2;i++){
      const p=document.createElement('div');
      p.className='pip'+(i<wins?' won':'');
      el.appendChild(p);
    }
  }
  function updateHUD(){
    if(!G.p1||!G.p2) return;
    $('p1-name').textContent=G.p1.def.name;
    $('p2-name').textContent=G.p2.def.name;
    $('p1-hp').style.width=(G.p1.hp/G.p1.maxHp*100)+'%';
    $('p2-hp').style.width=(G.p2.hp/G.p2.maxHp*100)+'%';
    // ghost bar trails behind
    $('p1-hp-ghost').style.width=(G.p1.hp/G.p1.maxHp*100)+'%';
    $('p2-hp-ghost').style.width=(G.p2.hp/G.p2.maxHp*100)+'%';
    $('p1-sp').style.width=(G.p1.meter/G.p1.maxMeter*100)+'%';
    $('p2-sp').style.width=(G.p2.meter/G.p2.maxMeter*100)+'%';
    $('timer').textContent=Math.ceil(G.timerFloat);
    buildRounds($('p1-rounds'),G.p1Wins);
    buildRounds($('p2-rounds'),G.p2Wins);
    // combo
    const c1=$('combo-p1');
    if(G.p1.combo>=2){ c1.textContent=G.p1.combo+' HITS'; c1.classList.add('show'); }
    else c1.classList.remove('show');
  }

  // ---------- combat resolution ----------
  function rectsOverlap(a,b){
    return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  }
  // Throw: a grab that goes straight through blocking. Checks every active
  // frame; if the opponent is airborne or out of range the grab whiffs and the
  // thrower eats its (long) recovery.
  function resolveThrow(atk, def){
    const t = NF.ATTACKS.throw;
    if(atk.hasHit) return;
    if(atk.attackFrame < t.startup || atk.attackFrame >= t.startup+t.active) return;
    const dx = Math.abs(def.x - atk.x);
    if(dx > t.range || !def.onGround || def.state==='ko') return; // whiff: no effect
    atk.hasHit = true;
    G.hitstop = 6;
    const dir = def.x >= atk.x ? 1 : -1;
    const dmg = t.dmg * atk.def.power;
    def.hp = Math.max(0, def.hp - dmg);
    def.meter = Math.min(def.maxMeter, def.meter + dmg*0.6);
    atk.meter = Math.min(atk.maxMeter, atk.meter + t.meterGain);
    atk.combo++; atk.comboTimer = 90;
    // thrown away: land at least 120px from the thrower (nudge the thrower if
    // the arena wall would otherwise clamp the distance) then tumble onward
    let nx = atk.x + dir*130;
    if(nx > 1220){ atk.x -= (nx-1220); nx = 1220; }
    if(nx < 60){ atk.x += (60-nx); nx = 60; }
    atk.x = Math.max(60, Math.min(1220, atk.x));
    def.x = nx;
    def.vx = dir*7; def.vy = -8; def.onGround = false;
    def.attack = null; def.blocking = false; def.crouching = false;
    def.hitstun = t.hitstun;
    def.setState('hitstun');
    def.flash = 8;
    NF.audio.throwHit();
    NF.effects.sparks(def.x, def.y-90, '#ffe93b', 16);
    NF.effects.ring(atk.x + dir*40, def.y-90, atk.def.main);
    NF.effects.shake(10, 14);
    NF.effects.floatText(def.x, def.y-180, 'THROWN', '#ffe93b');
    NF.effects.floatText(def.x, def.y-150, Math.round(dmg)+'', '#fff');
    if(def.hp<=0){ def.setState('ko'); def.koTime=0; def.vy=-8; def.vx=dir*6; NF.audio.ko(); NF.effects.shake(16,30); }
  }
  function resolveHits(){
    for(const [atk,def] of [[G.p1,G.p2],[G.p2,G.p1]]){
      if(!atk||!def) continue;
      if(atk.attack==='throw'){ resolveThrow(atk,def); continue; }
      const hb=atk.getHitbox();
      if(!hb || atk.hasHit) continue;
      if(rectsOverlap(hb, def.rect)){
        const res=def.takeHit(NF.ATTACKS[atk.attack], atk.facing, atk);
        atk.hasHit=true;
        // a connected attack (hit or block) may cancel into its chain link
        atk.canCancel = (res==='hit' || res==='blocked');
        // hitstop: brief impact freeze so hits land with weight
        if(res==='hit'){
          G.hitstop = atk.attack==='special' ? 10 : (NF.ATTACKS[atk.attack].dmg>=11 ? 7 : 4);
        } else if(res==='blocked'){ G.hitstop = 2; }
      }
    }
  }

  // ---------- round / match flow ----------
  function startMatch(){
    G.p1Wins=0; G.p2Wins=0; G.round=1;
    startRound();
  }
  function startRound(){
    G.p1=new NF.Fighter(G.p1Char, 380, 1, false);
    G.p2=new NF.Fighter(G.p2Char, 900, -1, true);
    G.p2.ai=new NF.AI(G.p2, G.difficulty);
    G.timerFloat=60; G.timer=60;
    G.phase='intro'; G.phaseT=0;
    NF.effects.clear();
    announce('ROUND '+G.round,'',60,'#22e6ff');
    NF.audio.count();
    setState('fight');
    hud.classList.remove('hidden');
  }
  function endRound(winner){
    G.phase='roundover'; G.phaseT=0;
    if(winner===1){ G.p1Wins++; G.p1.setState('win'); }
    else if(winner===2){ G.p2Wins++; G.p2.setState('win'); }
    else { announce('DRAW','',70,'#9fd9ff'); }
    if(winner){
      const name=winner===1?G.p1.def.name:G.p2.def.name;
      announce('K.O.', name+' WINS THE ROUND',80,'#ff2fd6');
    }
  }
  function checkMatchEnd(){
    if(G.p1Wins>=2 || G.p2Wins>=2){
      const playerWon=G.p1Wins>=2;
      setTimeout(()=>showResult(playerWon), 900);
      return true;
    }
    return false;
  }
  function showResult(playerWon){
    setState('result');
    hud.classList.add('hidden');
    $('result-title').textContent = playerWon?'VICTORY':'DEFEAT';
    $('result-title').style.color = playerWon?'#ffe93b':'#ff5f7a';
    $('result-sub').textContent = playerWon?'You are the NEON FURY champion.':'Better luck next time…';
    NF.audio.stopMusic();
    if(playerWon) NF.audio.confirm();
  }

  // ---------- state switching ----------
  function beginFromTitle(){
    NF.audio.unlock(); NF.audio.startMusic();
    setState('select');
  }

  function setState(s){
    G.state=s;
    titleScr.classList.toggle('hidden', s!=='title');
    selectScr.classList.toggle('hidden', s!=='select');
    resultScr.classList.toggle('hidden', s!=='result');
    controlsScr.classList.toggle('hidden', s!=='controls');
    if(s!=='fight' && s!=='result') hud.classList.add('hidden');
    if(s==='select') buildRoster();
  }

  // ---------- character select ----------
  function buildRoster(){
    rosterEl.innerHTML='';
    NF.ROSTER.forEach((c,i)=>{
      const card=document.createElement('div');
      card.className='card'+(i===G.selIndex?' sel':'');
      card.innerHTML=`
        <div class="portrait">${portraitSVG(c)}</div>
        <div class="cname" style="color:${c.main}">${c.name}</div>
        <div class="ctype">${c.type}</div>
        <div class="stats">
          <div class="stat"><span class="lbl">SPD</span><div class="track"><div class="fill" style="width:${c.speed*60}%"></div></div></div>
          <div class="stat"><span class="lbl">PWR</span><div class="track"><div class="fill" style="width:${c.power*60}%"></div></div></div>
          <div class="stat"><span class="lbl">DEF</span><div class="track"><div class="fill" style="width:${c.defense*60}%"></div></div></div>
        </div>`;
      card.addEventListener('click',()=>{ G.selIndex=i; confirmSelect(); });
      card.addEventListener('mouseenter',()=>{ G.selIndex=i; refreshSel(); });
      rosterEl.appendChild(card);
    });
    refreshSel();
  }
  function refreshSel(){
    [...rosterEl.children].forEach((c,i)=>c.classList.toggle('sel',i===G.selIndex));
    const c=NF.ROSTER[G.selIndex];
    const diffs=['EASY','NORMAL','HARD'];
    selectInfo.textContent=`P1 — ${c.name} (${c.type}). ${c.desc}  ·  CPU: ${diffs[G.difficulty]} [U / LB to change]`;
  }
  function portraitSVG(c){
    return `<svg width="90" height="140" viewBox="0 0 90 140">
      <g stroke="${c.main}" stroke-width="10" stroke-linecap="round" fill="none" style="filter:drop-shadow(0 0 6px ${c.main})">
        <line x1="45" y1="52" x2="45" y2="95"/>
        <line x1="45" y1="60" x2="26" y2="80"/><line x1="45" y1="60" x2="64" y2="78"/>
        <line x1="45" y1="95" x2="30" y2="128"/><line x1="45" y1="95" x2="60" y2="128"/>
      </g>
      <circle cx="45" cy="38" r="14" fill="${c.skin}"/>
      <path d="M31 34 a14 14 0 0 1 28 0" stroke="${c.accent}" stroke-width="5" fill="none"/>
    </svg>`;
  }
  function confirmSelect(){
    NF.audio.confirm();
    G.p1Char=NF.ROSTER[G.selIndex];
    // pick a different random opponent
    const others=NF.ROSTER.filter(c=>c.id!==G.p1Char.id);
    G.p2Char=others[Math.floor(Math.random()*others.length)];
    startMatch();
  }

  // ---------- controls panel ----------
  function buildControls(){
    const rows=[
      ['h3','KEYBOARD'],
      ['Move','A / D  or  ← / →'],
      ['Jump','W / ↑ / Space'],
      ['Crouch','S / ↓'],
      ['Punch','J'],
      ['Kick','K'],
      ['Throw','J + K together (within 3 frames, either order)'],
      ['Special','L  (needs full meter)'],
      ['CPU difficulty','U on the select screen cycles EASY / NORMAL / HARD'],
      ['Block','Hold U or Shift'],
      ['Dash','double-tap ← / →  or  A / D'],
      ['h3','CONTROLLER (standard)'],
      ['Move','Left Stick / D-Pad'],
      ['Dash','double-tap left / right'],
      ['Jump','A'],
      ['Punch','X'],
      ['Kick','B'],
      ['Throw','X + B together (within 3 frames, either order)'],
      ['Special','Y / RB'],
      ['Block','LB / LT'],
      ['h3','TIPS'],
      ['','Land hits to build meter. Special does huge damage.'],
      ['','Hold block to reduce damage (chip still applies on specials).'],
      ['','Inputs are buffered ~7 frames — pressing during recovery or hitstop still comes out.'],
      ['','Chains: PUNCH → PUNCH/KICK → KICK/SPECIAL cancel on hit or block. Whiffs are punishable.'],
      ['','Dash: 3f startup, 10f travel, 8f recovery. Landing costs 4f before you can act. Double-tap must be quick — second tap within 14 frames.'],
      ['','Blocking causes pushback and 5f of blockstun — no instant counter-attacks.'],
      ['','Throw (Punch+Kick): grabs a grounded opponent in close range, straight through block. Whiffing leaves you exposed.'],
    ];
    const el=$('controls-grid'); el.innerHTML='';
    for(const [k,v] of rows){
      if(k==='h3'){ const h=document.createElement('h3'); h.textContent=v; el.appendChild(h); continue; }
      const d=document.createElement('div'); d.className='ctl';
      if(k==='') d.classList.add('tip');   // tip rows may wrap; key rows stay nowrap
      d.innerHTML=`<span>${k}</span><span class="keys">${v}</span>`;
      el.appendChild(d);
    }
  }

  // ---------- main update ----------
  function update(){
    G.frame++;
    // announcements tick at logic rate (not render rate)
    if(G.announce){ G.announce.t++; if(G.announce.t >= G.announce.dur) G.announce=null; }
    NF.input._poll();

    switch(G.state){
      case 'title':
        // any key, any gamepad button, controller wake-up, or click/tap starts
        if(NF.input.anyPressed() || NF.input.anyHeld() || NF.input.consumePadWake()){
          beginFromTitle();
        }
        break;

      case 'select': {
        const inp=NF.input.state();
        const n=NF.ROSTER.length;
        if(NF.input.pressed('left')||inp.left){ if(!G._l){G.selIndex=(G.selIndex-1+n)%n; NF.audio.select();} G._l=true; } else G._l=false;
        if(NF.input.pressed('right')||inp.right){ if(!G._r){G.selIndex=(G.selIndex+1)%n; NF.audio.select();} G._r=true; } else G._r=false;
        refreshSel();
        // confirm on the press *edge* only — a button held over from the title
        // screen must not instantly confirm (that would skip character select)
        if(NF.input.pressed('block')){ G.difficulty=(G.difficulty+1)%3; NF.audio.select(); }
        if(NF.input.pressed('punch')||NF.input.pressed('start')||NF.input.pressed('up')||NF.input.pressed('down')){ confirmSelect(); }
        break;
      }

      case 'fight': updateFight(); break;

      case 'result':
        if(NF.input.anyPressed()){ NF.audio.startMusic(); setState('select'); }
        break;

      case 'controls':
        if(NF.input.anyPressed()) setState(G._prev||'title');
        break;
    }

    NF.effects.update();
    NF.input.endFrame(G.hitstop>0);
  }

  function updateFight(){
    // paused: freeze the whole fight — clock, fighters, round flow. Only the
    // pause toggle itself is polled, so Start resumes.
    if(G.paused){
      if(G.phase==='active' && NF.input.pressed('start')){ G.paused=false; }
      updateHUD();
      return;
    }
    G.phaseT++;
    const p1=G.p1,p2=G.p2;

    // intro sequence
    if(G.phase==='intro'){
      if(G.phaseT===50){ announce('FIGHT!','',50,'#3bff8f'); NF.audio.fight(); }
      if(G.phaseT>=70){ G.phase='active'; }
    }

    // inputs
    let in1=null;
    if(G.phase==='active'){
      const s=NF.input.state();
      in1={ ...s, consume:(a)=>NF.input.consume(a) };
      // pause (resume is handled by the frozen early-return above)
      if(NF.input.pressed('start')){ G.paused=true; }
    }
    let in2 = null;
    if(G.phase==='active' && p2.ai){
      const raw = p2.ai.getInput(p1);
      // expose the AI's per-frame edge fields through the same consume() API
      in2 = { ...raw, consume:(a)=>{
        const m={up:'pu',punch:'pp',kick:'pk',special:'ps'};
        if(m[a] && raw[m[a]]){ raw[m[a]]=false; return true; }
        return false;
      } };
    }

    if(!G.paused){
      if(G.hitstop>0){
        G.hitstop--; // impact freeze: nobody moves, everything else keeps drawing
      } else if(G.slowmo>0 && (G.frame%3)!==0){
        // KO slow-motion: fighters run at 1/3 speed for the cinematic
      } else {
        if(G.phase==='active'||G.phase==='ko'||G.phase==='roundover'){
          p1.update(in1,p2);
          p2.update(in2,p1);
          if(G.phase==='active') resolveHits();
        }
      }
    }

    // timer
    if(G.phase==='active' && !G.paused){
      G.timerFloat-=1/60;
      if(G.timerFloat<=10 && Math.floor(G.timerFloat)!==Math.floor(G.timerFloat+1/60)) NF.audio.count();
      if(G.timerFloat<=0){
        G.timerFloat=0;
        // time over: higher hp wins
        if(p1.hp>p2.hp) endRound(1);
        else if(p2.hp>p1.hp) endRound(2);
        else endRound(0);
      }
    }

    // KO detection
    if(G.phase==='active' && (p1.hp<=0||p2.hp<=0)){
      G.phase='ko'; G.phaseT=0; G.slowmo=40;
      if(p1.hp<=0&&p2.hp<=0) endRound(0);
      else endRound(p1.hp<=0?2:1);
    }

    // round over -> next round or match end
    if(G.phase==='roundover'){
      if(G.phaseT===1){
        if(checkMatchEnd()){ /* will show result */ }
      }
      if(G.phaseT>110 && G.state==='fight'){
        if(G.p1Wins<2 && G.p2Wins<2){ G.round++; startRound(); }
      }
    }

    if(G.slowmo>0) G.slowmo--;
    updateHUD();
  }

  // ---------- render ----------
  function render(){
    ctx.save();
    const sh=NF.effects.getShake();
    ctx.translate(sh.x,sh.y);

    drawArena();

    if(G.state==='fight' && G.p1 && G.p2){
      // shadows
      for(const f of [G.p1,G.p2]){
        ctx.fillStyle='rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(f.x,GROUND+6,34,8,0,0,Math.PI*2); ctx.fill();
      }
      // draw fighters (back one first)
      const order = G.p1.x<=G.p2.x ? [G.p1,G.p2] : [G.p2,G.p1];
      for(const f of order) f.draw(ctx);
      NF.effects.draw(ctx);
      drawAnnounce();
      if(G.paused){
        ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(0,0,W,H);
        ctx.fillStyle='#fff'; ctx.font='900 60px "Segoe UI"'; ctx.textAlign='center';
        ctx.fillText('PAUSED',W/2,H/2);
      }
    } else {
      // idle arena for menus
      NF.effects.draw(ctx);
    }

    ctx.restore();
    NF.effects.drawFlash(ctx);
  }

  // controls shortcut key (F1 or holding start on title)
  window.addEventListener('keydown',e=>{
    if(e.code==='F1'){ e.preventDefault(); G._prev=G.state; buildControls(); setState('controls'); }
  });

  NF.game={G,update,render,setState,startMatch,beginFromTitle};
})();