// fighter.js — physics, state machine, procedural poses, rendering
window.NF = window.NF || {};
(function(){
  const GROUND_Y = 620;          // floor line in canvas coords
  const GRAVITY = 0.9;
  const WALK = 4.2, AIR_DRIFT = 3.2;

  // Attack definitions: startup/active/recovery frames, damage, range, hitbox, knockback.
  // Tuned for snappy arcade pace: hitstun exceeds attacker recovery + next
  // startup so buffered chains (punch>punch>kick>special) are true combos.
  const ATTACKS = {
    punch:  { startup:4,  active:4,  recovery:7,  dmg:6,  range:78,  hitH:46, hy:-96,  kb:5,  hitstun:18, meterGain:8,  chip:0 },
    kick:   { startup:7,  active:5,  recovery:11, dmg:11, range:96,  hitH:40, hy:-60,  kb:9,  hitstun:24, meterGain:11, chip:0 },
    air:    { startup:4,  active:6,  recovery:8,  dmg:9,  range:84,  hitH:52, hy:-30,  kb:7,  hitstun:18, meterGain:9,  chip:0 },
    special:{ startup:10, active:8,  recovery:18, dmg:22, range:130, hitH:80, hy:-80,  kb:16, hitstun:34, meterGain:0,  chip:3, meterCost:100 },
    // throw: punch+kick together. No striking hitbox — the grab is resolved by
    // a range check in game.js (resolveThrows). 5+3+14 = 22 frames total, so
    // a whiffed throw leaves the thrower locked up for well over 20 frames.
    throw:  { startup:5,  active:3,  recovery:14, dmg:0,  range:80,  hitH:0,  hy:0,    kb:0,  hitstun:0,  meterGain:0,  chip:0 }
  };

  class Fighter {
    constructor(charDef, x, facing, isAI){
      this.def = charDef;
      this.x = x; this.y = GROUND_Y;
      this.vx = 0; this.vy = 0;
      this.facing = facing;           // 1 = right, -1 = left
      this.isAI = isAI;
      this.hp = 100; this.maxHp = 100;
      this.meter = 0; this.maxMeter = 100;
      this.state = 'idle';            // idle|walk|jump|crouch|attack|hitstun|block|ko|win
      this.stateTime = 0;
      this.attack = null;             // current attack key
      this.attackFrame = 0;
      this.hasHit = false;            // current attack already connected
      this.canCancel = false;         // set by game when this attack connects
      this.hitstun = 0;
      this.blocking = false;
      this.crouching = false;
      this.onGround = true;
      this.combo = 0;                 // hits landed in current combo
      this.comboTimer = 0;
      this.dashT = 0;                 // remaining dash frames
      this.dashDir = 0;
      this.landLag = 0;               // landing recovery frames (blocks attacks/jump)
      this.blockstun = 0;             // frames the blocker is locked after blocking a hit
      this.lastTapDir = 0;            // double-tap detection
      this.lastTapTime = -999;        // this.age at the last direction tap
      this.age = 0;                   // monotonic frame counter (never resets, unlike stateTime)
      this.throwLock = 0;             // frames a thrown victim is locked up
      this.thrownBy = null;           // who threw us (for the minimum-distance rule)
      this.thrownDir = 1;             // direction we were hurled
      this.flash = 0;                 // hit flash timer
      this.koTime = 0;
      this.walkPhase = 0;
      this.idlePhase = Math.random()*100;
      this.ai = null;
      this.color = charDef.main;
      this.scale = 1;
    }

    get rect(){
      // body collision box (approx)
      const w = 46, h = this.crouching ? 92 : 150;
      return { x:this.x - w/2, y:this.y - h, w, h };
    }
    get hurtH(){ return this.crouching ? 92 : 150; }

    setState(s){ this.state = s; this.stateTime = 0; }

    canAct(){
      return this.state!=='hitstun' && this.state!=='ko' && this.state!=='thrown' && !this.attack && this.hitstun<=0;
    }

    startAttack(key){
      const a = ATTACKS[key];
      if(!a) return false;
      if(key==='special'){
        if(this.meter < a.meterCost) return false;
        this.meter -= a.meterCost;
        NF.audio.special();
        // charge-up burst so the meter payoff reads instantly
        NF.effects.ring(this.x, this.y-90, this.def.main);
        NF.effects.sparks(this.x + this.facing*30, this.y-95, this.def.main, 14);
        NF.effects.flash(this.def.main, 10);
      } else if(key==='throw'){
        NF.audio.grab();
        // grab telegraph so the throw reads instantly
        NF.effects.ring(this.x + this.facing*36, this.y-100, '#ffe93b');
      } else {
        NF.audio.whiff();
      }
      this.attack = key;
      this.attackFrame = 0;
      this.hasHit = false;
      this.canCancel = false;
      this.setState('attack');
      if(!this.onGround && key!=='special' && key!=='throw') this.attack='air';
      return true;
    }

    // compute active hitbox in world coords, or null
    getHitbox(){
      if(!this.attack || this.attack==='throw') return null; // the throw has no striking hitbox
      const a = ATTACKS[this.attack==='air'?'air':this.attack];
      if(this.attackFrame < a.startup || this.attackFrame >= a.startup+a.active) return null;
      const hx = this.x + this.facing * (a.range*0.55);
      return { x:hx - a.range/2, y:this.y + a.hy - a.hitH/2, w:a.range, h:a.hitH, atk:this.attack };
    }

    takeHit(atkDef, fromFacing, attacker){
      // blocking?
      const facingAttacker = (this.facing !== fromFacing);
      if(this.blocking && facingAttacker && this.onGround && this.state!=='hitstun'){
        const chip = atkDef.chip||0;
        this.hp = Math.max(0, this.hp - chip);
        this.meter = Math.min(this.maxMeter, this.meter + 4);
        if(attacker) attacker.meter = Math.min(attacker.maxMeter, attacker.meter + 5);
        // pushback: defender slides, attacker is shoved back too
        this.vx = fromFacing * 4;
        if(attacker) attacker.vx = -fromFacing * 2;
        this.blockstun = 5;
        NF.audio.block();
        NF.effects.sparks(this.x + fromFacing*-20, this.y - 90, '#9fd9ff', 8);
        return 'blocked';
      }
      const dmg = atkDef.dmg * (attacker ? attacker.def.power : 1);
      this.hp = Math.max(0, this.hp - dmg);
      this.meter = Math.min(this.maxMeter, this.meter + dmg*0.6);
      if(attacker){
        attacker.meter = Math.min(attacker.maxMeter, attacker.meter + atkDef.meterGain);
        attacker.combo++; attacker.comboTimer = 90;
      }
      this.hitstun = atkDef.hitstun;
      this.setState('hitstun');
      this.attack = null;
      this.vx = fromFacing * atkDef.kb;
      if(attacker) attacker.vx = -fromFacing * 1.5; // slight shove so hits don't overlap
      if(atkDef.kb >= 12) this.vy = -6;
      this.flash = 8;
      const heavy = atkDef.dmg >= 11;
      NF.audio.hit(heavy);
      NF.effects.sparks(this.x, this.y - 90, heavy?'#ffe93b':'#ffffff', heavy?18:10);
      NF.effects.shake(heavy?10:5, heavy?14:8);
      NF.effects.floatText(this.x, this.y-170, Math.round(dmg)+'', heavy?'#ffe93b':'#fff');
      if(atkDef.meterCost){ NF.effects.ring(this.x, this.y-90, '#ffffff'); NF.effects.flash('#ffffff', 8); }
      if(this.hp<=0){ this.setState('ko'); this.koTime=0; this.vy=-8; this.vx=fromFacing*6; NF.audio.ko(); NF.effects.shake(16,30); NF.effects.flash('#ffffff', 14); }
      return 'hit';
    }

    // grabbed by a throw: hurls the victim away, locked up for a while.
    // Goes straight through blocking — there is no block branch here.
    takeThrow(fromFacing, attacker){
      const dmg = 15 * (attacker ? attacker.def.power : 1);
      this.hp = Math.max(0, this.hp - dmg);
      this.meter = Math.min(this.maxMeter, this.meter + dmg*0.6);
      if(attacker) attacker.meter = Math.min(attacker.maxMeter, attacker.meter + 10);
      this.attack = null; this.attackFrame = 0; this.hasHit = false; this.canCancel = false;
      this.hitstun = 0; this.blockstun = 0; this.landLag = 0;
      this.blocking = false; this.crouching = false;
      this.dashT = 0; this.combo = 0; this.comboTimer = 0;
      this.thrownBy = attacker || null;
      this.thrownDir = fromFacing;
      this.vx = fromFacing * 9;
      this.vy = -8;
      this.onGround = false;
      this.flash = 8;
      if(this.hp <= 0){
        this.setState('ko'); this.koTime = 0;
        NF.audio.ko(); NF.effects.shake(16,30); NF.effects.flash('#ffffff', 14);
      } else {
        this.throwLock = 30;   // >= 25 frames the victim cannot act
        this.setState('thrown');
        NF.audio.throwHit();
        NF.effects.shake(9,14);
        NF.effects.ring(this.x, this.y-90, '#ffe93b');
        NF.effects.sparks(this.x, this.y-90, '#ffe93b', 14);
        NF.effects.floatText(this.x, this.y-170, 'THROW '+Math.round(dmg), '#ffe93b');
      }
      return 'thrown';
    }

    // a thrown victim must end up at least 120 px from the thrower; the
    // hurled arc usually clears that, this catches wall-clamped cases
    ensureThrowDistance(){
      const t = this.thrownBy;
      if(!t || t===this) return;
      if(Math.abs(this.x - t.x) >= 120) return;
      const side = this.thrownDir || 1;
      let target = t.x + side*120;
      if(target < 60 || target > 1220) target = t.x - side*120;
      this.x = Math.max(60, Math.min(1220, target));
    }

    update(input, opponent){
      this.stateTime++;
      this.age++;
      this.idlePhase += 0.05;
      if(this.flash>0) this.flash--;
      if(this.comboTimer>0){ this.comboTimer--; if(this.comboTimer===0) this.combo=0; }

      // face opponent when free
      if(this.canAct() && opponent && this.state!=='ko'){
        this.facing = (opponent.x >= this.x) ? 1 : -1;
      }

      const can = this.canAct();
      // buffered press consumption: player passes a consume() backed by the
      // input buffer; the AI wrapper passes one backed by its edge fields
      const eat = input && input.consume ? (a)=>input.consume(a) : ()=>false;

      // ----- intent from input -----
      let move = 0;
      this.blocking = false; this.crouching = false;

      if(this.state!=='ko' && this.state!=='thrown' && input){
        if(input.left) move -= 1;
        if(input.right) move += 1;
        if(input.block && this.onGround && can){ this.blocking = true; }
        if(input.down && this.onGround && can && !this.blocking){ this.crouching = true; }

        // ----- throw: punch + kick together -----
        // Same frame, or one button up to 3 frames after the other in either
        // order. From a free state both buffered presses are eaten; a normal
        // that just started is cancelled into the throw while it is still in
        // its first frames (nothing can have connected yet).
        if(input.edge){
          const pe=input.edge('punch'), ke=input.edge('kick');
          if(pe>=0 && ke>=0 && Math.abs(pe-ke)<=3){
            if(can && !this.blocking && this.onGround && this.landLag<=0 && this.blockstun<=0 &&
               input.peek && input.peek('punch') && input.peek('kick')){
              input.consume('punch'); input.consume('kick');
              this.startAttack('throw');
            } else if(!this.blocking && this.onGround && this.attack &&
                      (this.attack==='punch' || this.attack==='kick' || this.attack==='air') &&
                      this.attackFrame<=4 && !this.hasHit){
              this.startAttack('throw');
            }
          }
        }

        if(can && !this.blocking && this.landLag<=0 && this.blockstun<=0 && !this.attack){
          if(eat('up') && this.onGround){ this.vy = -17; this.onGround=false; this.setState('jump'); NF.audio.jump(); }
          if(eat('punch')) this.startAttack(this.onGround?'punch':'air');
          else if(eat('kick')) this.startAttack(this.onGround?'kick':'air');
          else if(eat('special')) this.startAttack('special');
        }
      }

      // ----- attack progression -----
      if(this.attack){
        const key = this.attack;
        const a = ATTACKS[key];
        this.attackFrame++;
        const total = a.startup+a.active+a.recovery;
        // cancel window: once an attack has CONNECTED (game sets canCancel on
        // hit or block), a buffered chain button starts the next move from the
        // first active frame onward. Whiffed attacks never set canCancel, so
        // they stay fully committed — whiffs remain punishable.
        if(this.canCancel && this.attackFrame>=a.startup){
          const chain = { punch:['punch','kick'], kick:['kick','special'], air:['punch','kick'], special:[] }[key] || [];
          for(const nxt of chain){
            if(nxt==='special' && this.meter < ATTACKS.special.meterCost) continue;
            if(eat(nxt)){ this.startAttack(nxt); break; }
          }
        }
        if(this.attack && this.attackFrame>=total){ this.attack=null; this.setState(this.onGround?'idle':'jump'); }
      }

      // ----- timers -----
      if(this.landLag>0) this.landLag--;
      if(this.blockstun>0) this.blockstun--;
      // thrown victims are locked up until the tumble ends
      if(this.state==='thrown'){
        if(this.throwLock>0) this.throwLock--;
        if(this.throwLock<=0 && this.onGround){ this.ensureThrowDistance(); this.setState('idle'); }
      }

      // ----- hitstun -----
      if(this.hitstun>0){
        this.hitstun--;
        if(this.hitstun===0 && this.state==='hitstun') this.setState(this.onGround?'idle':'jump');
      }

      // ----- movement -----
      // ground velocity eases toward the target walk speed instead of snapping,
      // so starts/stops read as weight; walking away from the opponent is slower
      const speed = WALK * this.def.speed * (this.blocking?0.35:1) * (this.crouching?0:1);
      if(this.state!=='ko' && this.state!=='thrown' && !this.attack && !this.blocking && this.hitstun<=0 && this.dashT<=0){
        if(this.onGround){
          const back = (move!==0 && move!==this.facing);
          const target = move*speed*(back?0.7:1);
          const ACC = 0.9;
          if(this.vx<target) this.vx = Math.min(target, this.vx+ACC);
          else if(this.vx>target) this.vx = Math.max(target, this.vx-ACC);
        } else {
          this.vx += move*0.5;
          this.vx = Math.max(-AIR_DRIFT*1.6, Math.min(AIR_DRIFT*1.6, this.vx));
        }
      } else if(this.onGround && (this.blocking || this.hitstun>0 || this.attack)){
        this.vx *= 0.8;
        if(Math.abs(this.vx)<0.2) this.vx=0;
      }

      // ----- dash (double-tap direction) -----
      // The window is measured on this.age, a counter that never resets:
      // stateTime is reset by every state change (the state resolver calls
      // setState each frame), which made even slow double-taps dash.
      if(input && this.state!=='ko' && this.state!=='thrown'){
        const tapR = eat('right'), tapL = eat('left');
        const tapDir = tapR ? 1 : (tapL ? -1 : 0);
        if(tapDir){
          if(tapDir===this.lastTapDir && this.age-this.lastTapTime<=14 &&
             this.canAct() && this.onGround && this.dashT<=0 && !this.attack && this.landLag<=0 && this.blockstun<=0){
            this.dashT = 21; this.dashDir = tapDir;
            NF.audio.dash();
          }
          this.lastTapDir = tapDir; this.lastTapTime = this.age;
        }
      }
      if(this.dashT>0){
        const e = 21 - this.dashT; // elapsed dash frame
        this.dashT--;
        if(!this.attack && this.hitstun<=0 && this.onGround){
          // 3f startup ramp, 10f at full speed, 8f eased recovery
          let v = 9.5;
          if(e<3) v = 9.5*(e+1)/3;
          else if(e>=13) v = 9.5*Math.max(0,21-e)/8;
          this.vx = this.dashDir * v;
          // afterimage trail during the active part
          if(e>=3 && e<13 && this.dashT%3===0) NF.effects.sparks(this.x - this.dashDir*16, this.y - 50 - Math.random()*60, this.def.main, 2);
        }
      }

      // ----- physics -----
      this.x += this.vx;
      if(!this.onGround){
        this.vy += GRAVITY;
        this.y += this.vy;
        if(this.y >= GROUND_Y){
          this.y = GROUND_Y; this.vy=0; this.onGround=true;
          if(this.state==='jump') this.setState('idle');
          if(this.state==='thrown') this.vx=0; // stop sliding once the tumble hits the floor
          if(this.state!=='ko') NF.audio.land();
          if(this.state!=='ko') this.landLag = 4;
          NF.effects.dust(this.x, GROUND_Y);
        }
      }
      // arena bounds
      this.x = Math.max(60, Math.min(1220, this.x));

      // ----- state resolution -----
      if(this.state!=='ko' && this.state!=='attack' && this.state!=='thrown' && this.hitstun<=0){
        if(!this.onGround) this.setState('jump');
        else if(this.blocking) this.setState('block');
        else if(this.crouching) this.setState('crouch');
        else if(Math.abs(this.vx)>0.5) { this.setState('walk'); this.walkPhase += 0.25*this.def.speed; }
        else this.setState('idle');
      }
      if(this.state==='ko') this.koTime++;
    }

    // ================= RENDERING =================
    draw(ctx){
      const f = this.facing;
      const t = this.stateTime;
      const flash = this.flash>0 && (this.flash%2===0);

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.scale(f,1);

      const col = flash ? '#ffffff' : this.def.main;
      const glow = flash ? '#ffffff' : this.def.main;

      // pose skeleton points (local coords, origin at feet, y up = negative)
      const P = this.pose(t);

      ctx.lineCap='round'; ctx.lineJoin='round';
      ctx.shadowColor = glow;

      const limb = (x1,y1,x2,y2,w,c)=>{
        ctx.strokeStyle=c; ctx.lineWidth=w;
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      };

      // back arm & leg (darker) — drawn without the glow pass; the dark
      // limbs read fine unblurred and it halves the per-frame blur work
      ctx.shadowBlur = 0;
      const dark = shade(col,-35);
      limb(P.hip.x,P.hip.y,P.backKnee.x,P.backKnee.y,13,dark);
      limb(P.backKnee.x,P.backKnee.y,P.backFoot.x,P.backFoot.y,11,dark);
      limb(P.backShoulder.x,P.backShoulder.y,P.backElbow.x,P.backElbow.y,12,dark);
      limb(P.backElbow.x,P.backElbow.y,P.backHand.x,P.backHand.y,10,dark);
      ctx.shadowBlur = 14;

      // torso
      ctx.strokeStyle=col; ctx.lineWidth=26;
      ctx.beginPath(); ctx.moveTo(P.hip.x,P.hip.y); ctx.lineTo(P.neck.x,P.neck.y); ctx.stroke();

      // front leg
      limb(P.hip.x,P.hip.y,P.frontKnee.x,P.frontKnee.y,14,col);
      limb(P.frontKnee.x,P.frontKnee.y,P.frontFoot.x,P.frontFoot.y,12,col);

      // head
      ctx.fillStyle = flash?'#fff':this.def.skin;
      ctx.beginPath(); ctx.arc(P.head.x,P.head.y,17,0,Math.PI*2); ctx.fill();
      // headband / accent
      ctx.strokeStyle=this.def.accent; ctx.lineWidth=5;
      ctx.beginPath(); ctx.arc(P.head.x,P.head.y,17,Math.PI*1.15,Math.PI*1.95); ctx.stroke();
      // eye
      ctx.fillStyle='#0a0a14';
      ctx.beginPath(); ctx.arc(P.head.x+8,P.head.y-2,2.6,0,Math.PI*2); ctx.fill();

      // front arm
      limb(P.shoulder.x,P.shoulder.y,P.frontElbow.x,P.frontElbow.y,13,col);
      limb(P.frontElbow.x,P.frontElbow.y,P.frontHand.x,P.frontHand.y,11,col);
      // fist glow on attack
      if(this.attack){
        const a=ATTACKS[this.attack];
        if(this.attackFrame>=a.startup && this.attackFrame<a.startup+a.active){
          ctx.fillStyle='#fff'; ctx.shadowBlur=24;
          ctx.beginPath(); ctx.arc(P.frontHand.x,P.frontHand.y,9,0,Math.PI*2); ctx.fill();
        }
      }
      // special move: charge orb during startup, energy beam during active
      if(this.attack==='special'){
        const a=ATTACKS.special;
        if(this.attackFrame<a.startup){
          const cp=this.attackFrame/a.startup;
          ctx.fillStyle='#fff'; ctx.shadowColor=this.def.main; ctx.shadowBlur=30;
          ctx.beginPath(); ctx.arc(P.frontHand.x+4,P.frontHand.y-6,3+cp*13,0,Math.PI*2); ctx.fill();
        } else if(this.attackFrame<a.startup+a.active){
          const ph=(this.attackFrame-a.startup)/a.active;
          const len=70+ph*100;
          const hx=P.frontHand.x+4, hy=P.frontHand.y-6;
          const grd=ctx.createLinearGradient(hx,0,hx+len,0);
          grd.addColorStop(0,'rgba(255,255,255,0.95)');
          grd.addColorStop(0.35,this.def.main);
          grd.addColorStop(1,'rgba(255,255,255,0)');
          ctx.fillStyle=grd; ctx.shadowColor=this.def.main; ctx.shadowBlur=36;
          ctx.beginPath(); ctx.ellipse(hx+len*0.45,hy,len*0.62,20+ph*12,0,0,Math.PI*2); ctx.fill();
          ctx.fillStyle='rgba(255,255,255,0.9)';
          ctx.beginPath(); ctx.ellipse(hx+len*0.28,hy,len*0.3,8,0,0,Math.PI*2); ctx.fill();
        }
      }
      ctx.restore();

      // KO: draw lying down overlay handled by pose; nothing extra here
    }

    // returns joint positions for current state (local space, facing +x)
    pose(t){
      const breathe = Math.sin(this.idlePhase)*2;
      const P = {};
      const set=(name,x,y)=>{P[name]={x,y};};

      // defaults: upright stance
      let hip={x:0,y:-78}, neck={x:2,y:-128+breathe*0.4}, head={x:4,y:-152+breathe*0.5};
      let fKnee={x:14,y:-40}, fFoot={x:20,y:0}, bKnee={x:-12,y:-42}, bFoot={x:-22,y:0};
      let fElbow={x:20,y:-104}, fHand={x:30,y:-88}, bElbow={x:-14,y:-104}, bHand={x:-6,y:-92};

      const st=this.state;

      if(st==='walk'){
        const s=Math.sin(this.walkPhase), c=Math.cos(this.walkPhase);
        fFoot={x:20+s*16,y:-Math.max(0,s)*8};
        bFoot={x:-22-s*16,y:-Math.max(0,-s)*8};
        fKnee={x:14+s*8,y:-40};
        bKnee={x:-12-s*8,y:-42};
        fHand={x:30-s*8,y:-88}; bHand={x:-6+s*8,y:-92};
      }
      else if(st==='jump'){
        const rise=this.vy<0;
        fKnee={x:18,y:-52}; fFoot={x:10,y:-30};
        bKnee={x:-10,y:-46}; bFoot={x:-24,y:-20};
        fElbow={x:22,y:-116}; fHand={x:34,y:-130};
        bElbow={x:-16,y:-112}; bHand={x:-26,y:-124};
        if(!rise){ fFoot={x:16,y:-8}; bFoot={x:-18,y:-4}; }
      }
      else if(st==='crouch'){
        hip={x:0,y:-52}; neck={x:4,y:-92}; head={x:8,y:-114};
        fKnee={x:22,y:-30}; fFoot={x:26,y:0}; bKnee={x:-16,y:-28}; bFoot={x:-24,y:0};
        fElbow={x:22,y:-78}; fHand={x:34,y:-70}; bElbow={x:-12,y:-76}; bHand={x:-2,y:-66};
      }
      else if(st==='block'){
        fElbow={x:18,y:-112}; fHand={x:26,y:-128};
        bElbow={x:6,y:-104}; bHand={x:22,y:-116};
        fKnee={x:12,y:-40}; bKnee={x:-14,y:-42};
        hip={x:-4,y:-76}; neck={x:-2,y:-124}; head={x:0,y:-146};
      }
      else if(st==='hitstun'){
        const w=Math.sin(t*0.9)*4;
        hip={x:-6,y:-74}; neck={x:-14+w,y:-120}; head={x:-20+w,y:-142};
        fElbow={x:8,y:-108}; fHand={x:2,y:-124}; bElbow={x:-24,y:-104}; bHand={x:-34,y:-96};
        fKnee={x:10,y:-40}; fFoot={x:18,y:0}; bKnee={x:-16,y:-40}; bFoot={x:-28,y:0};
      }
      else if(st==='thrown'){
        // tumbling away after a grab
        const sp=Math.min(1,this.stateTime/16);
        hip={x:-6-8*sp,y:-72}; neck={x:-20-14*sp,y:-106}; head={x:-30-18*sp,y:-122};
        fKnee={x:14,y:-54-6*sp}; fFoot={x:28,y:-38-8*sp};
        bKnee={x:0,y:-62}; bFoot={x:12,y:-50};
        fElbow={x:-14,y:-116}; fHand={x:-26,y:-132};
        bElbow={x:-30,y:-100}; bHand={x:-44,y:-90};
      }
      else if(st==='attack'){
        const a=ATTACKS[this.attack]||ATTACKS.punch;
        const fr=this.attackFrame;
        const phase = fr<a.startup ? fr/a.startup : (fr<a.startup+a.active ? 1 : 1-(fr-a.startup-a.active)/a.recovery);
        if(this.attack==='punch'||this.attack==='air'){
          const ext = phase* (this.attack==='air'?70:64);
          fElbow={x:20+ext*0.4,y:-110}; fHand={x:30+ext,y:-108};
          bHand={x:-10,y:-96};
          hip={x:2,y:-78}; neck={x:6,y:-128};
        } else if(this.attack==='kick'){
          const ext=phase*86;
          fKnee={x:18+ext*0.4,y:-64}; fFoot={x:24+ext,y:-58};
          bKnee={x:-14,y:-44}; bFoot={x:-20,y:0};
          hip={x:-6,y:-80}; neck={x:-8,y:-128};
          fHand={x:16,y:-96}; bHand={x:-18,y:-100};
        } else if(this.attack==='special'){
          const ext=phase*110;
          fElbow={x:24+ext*0.3,y:-112}; fHand={x:34+ext,y:-100};
          bElbow={x:10+ext*0.3,y:-104}; bHand={x:20+ext*0.9,y:-96};
          hip={x:4,y:-78}; neck={x:10,y:-126};
          fFoot={x:26,y:0}; bFoot={x:-26,y:0};
        } else if(this.attack==='throw'){
          // both arms shot out to grab, whole body leaning in
          const ext=phase*46;
          fElbow={x:20+ext*0.5,y:-114}; fHand={x:32+ext,y:-118};
          bElbow={x:12+ext*0.5,y:-106}; bHand={x:22+ext,y:-106};
          hip={x:2,y:-76}; neck={x:8,y:-126}; head={x:12,y:-149};
          fKnee={x:18,y:-42}; fFoot={x:26,y:0}; bKnee={x:-16,y:-44}; bFoot={x:-26,y:0};
        }
      }
      else if(st==='ko'){
        const k=Math.min(1,this.koTime/20);
        const ly=-14; // lying height
        hip={x:-10*k,y:ly}; neck={x:-46*k,y:ly-4}; head={x:-64*k,y:ly-2};
        fKnee={x:16,y:ly-6}; fFoot={x:34,y:ly}; bKnee={x:2,y:ly-8}; bFoot={x:16,y:ly};
        fElbow={x:-30*k,y:ly-10}; fHand={x:-44*k,y:ly-4}; bElbow={x:-38*k,y:ly-12}; bHand={x:-52*k,y:ly-6};
      }
      else if(st==='win'){
        const b=Math.sin(t*0.15)*3;
        fElbow={x:16,y:-128+b}; fHand={x:22,y:-152+b};
        bElbow={x:-14,y:-104}; bHand={x:-8,y:-92};
      }

      set('hip',hip.x,hip.y); set('neck',neck.x,neck.y); set('head',head.x,head.y);
      set('frontKnee',fKnee.x,fKnee.y); set('frontFoot',fFoot.x,fFoot.y);
      set('backKnee',bKnee.x,bKnee.y); set('backFoot',bFoot.x,bFoot.y);
      set('frontElbow',fElbow.x,fElbow.y); set('frontHand',fHand.x,fHand.y);
      set('backElbow',bElbow.x,bElbow.y); set('backHand',bHand.x,bHand.y);
      set('shoulder',neck.x+2,neck.y+8); set('backShoulder',neck.x-4,neck.y+8);
      return P;
    }
  }

  function shade(hex,amt){
    const n=parseInt(hex.slice(1),16);
    let r=(n>>16)+amt,g=((n>>8)&255)+amt,b=(n&255)+amt;
    r=Math.max(0,Math.min(255,r));g=Math.max(0,Math.min(255,g));b=Math.max(0,Math.min(255,b));
    return '#'+((r<<16)|(g<<8)|b).toString(16).padStart(6,'0');
  }

  NF.Fighter = Fighter;
  NF.ATTACKS = ATTACKS;
  NF.THROW = ATTACKS.throw;
  NF.GROUND_Y = GROUND_Y;
})();