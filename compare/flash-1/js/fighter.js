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
    // Throw: punch+kick together (or within THROW_INPUT_WINDOW frames, either
    // order). Grabs a grounded opponent within `range` px straight through
    // block. Total 5+4+14 = 23 frames, so even a whiffed throw locks the
    // thrower out for >20 frames. The thrower's power stat scales the damage.
    throw:  { startup:5,  active:4,  recovery:14, dmg:15, range:80,  hitH:0,  hy:0,    kb:0,  hitstun:30, meterGain:0, chip:0, isThrow:true }
  };
  // frames the second button may land after the first (either order)
  const THROW_INPUT_WINDOW = 3;
  // a grabbed opponent must end up at least this far from the thrower
  const THROW_MIN_DIST = 120;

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
      this.lastTapTime = -999;
      this.ticks = 0;                 // ever-increasing frame counter (stateTime resets, dash timing must not)
      this.recentPunch = 0;           // tick of last punch press (throw pairing)
      this.recentKick = 0;            // tick of last kick press (throw pairing)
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
      return this.state!=='hitstun' && this.state!=='ko' && !this.attack && this.hitstun<=0;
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
        NF.audio.throwSwish();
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

    // true when a fresh punch+kick pair (within THROW_INPUT_WINDOW of each
    // other, the newer press essentially right now) just landed on the ground
    throwReady(){
      const r1=this.recentPunch, r2=this.recentKick;
      if(!r1 || !r2) return false;
      return Math.abs(r1-r2) <= THROW_INPUT_WINDOW &&
             this.ticks - Math.max(r1,r2) <= 1 &&
             this.onGround;
    }

    // start the throw move; consumes the punch/kick press pair
    startThrow(){
      if(!this.onGround || this.state==='ko') return false;
      this.recentPunch = 0; this.recentKick = 0;
      this.dashT = 0;
      this.vx = 0;
      return this.startAttack('throw');
    }

    // grabbed by a throw — goes straight through block
    takeThrow(atkDef, fromFacing, thrower){
      this.blocking = false; this.crouching = false;
      const dmg = atkDef.dmg * (thrower ? thrower.def.power : 1);
      this.hp = Math.max(0, this.hp - dmg);
      this.meter = Math.min(this.maxMeter, this.meter + dmg*0.6);
      if(thrower){ thrower.meter = Math.min(thrower.maxMeter, thrower.meter + 12); }
      this.attack = null; this.dashT = 0;
      // thrown away: a flat, scripted launch. vy=-7 with gravity 0.9 gives
      // ~15.5 airborne frames at vx=12 => ~186px, plus slide — always past
      // THROW_MIN_DIST unless the arena wall stops the flight.
      this.hitstun = atkDef.hitstun;      // 30 frames: can't act, >= 25
      this.setState('hitstun');
      this.onGround = false;
      this.vy = -7;
      this.vx = fromFacing * 12;
      this.flash = 10;
      NF.audio.throwHit();
      NF.effects.sparks(this.x, this.y-100, '#ff2fd6', 22);
      NF.effects.ring(this.x, this.y-100, '#ffe93b');
      NF.effects.shake(12, 18);
      NF.effects.floatText(this.x, this.y-170, 'THROW ' + Math.round(dmg), '#ff2fd6');
      if(this.hp<=0){ this.setState('ko'); this.koTime=0; this.vy=-8; this.vx=fromFacing*6; NF.audio.ko(); NF.effects.shake(16,30); NF.effects.flash('#ffffff',14); }
      return 'thrown';
    }

    // compute active hitbox in world coords, or null
    getHitbox(){
      if(!this.attack) return null;
      if(this.attack==='throw') return null;   // resolved by distance in game.js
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

    update(input, opponent){
      this.stateTime++;
      this.ticks++;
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
      // raw press edges (fire even while unactionable) — used to pair
      // punch+kick into a throw even when the two buttons don't line up
      if(input && input.edge){
        if(input.edge('punch')) this.recentPunch = this.ticks;
        if(input.edge('kick'))  this.recentKick  = this.ticks;
      }

      // ----- intent from input -----
      let move = 0;
      this.blocking = false; this.crouching = false;

      if(this.state!=='ko' && input){
        if(input.left) move -= 1;
        if(input.right) move += 1;
        if(input.block && this.onGround && can){ this.blocking = true; }
        if(input.down && this.onGround && can && !this.blocking){ this.crouching = true; }

        if(can && !this.blocking && this.landLag<=0 && this.blockstun<=0){
          if(eat('up') && this.onGround){ this.vy = -17; this.onGround=false; this.setState('jump'); NF.audio.jump(); }
          const pPress = eat('punch');
          if(pPress) this.recentPunch = this.ticks;
          // don't swallow a buffered kick if punch just launched an air attack (keep air chains)
          const kPress = (pPress && !this.onGround) ? false : eat('kick');
          if(kPress) this.recentKick = this.ticks;
          if((pPress || kPress) && this.throwReady()){
            this.startThrow();
          }
          else if(pPress) this.startAttack(this.onGround?'punch':'air');
          else if(kPress) this.startAttack(this.onGround?'kick':'air');
          else if(eat('special')) this.startAttack('special');
        }
      }

      // ----- attack progression -----
      if(this.attack){
        // a punch/kick still in its first frames can turn into a throw when
        // the second button lands up to THROW_INPUT_WINDOW frames late
        if((this.attack==='punch'||this.attack==='kick') && this.attackFrame<=THROW_INPUT_WINDOW && this.throwReady()){
          this.startThrow();
        }
        const key = this.attack;
        const a = ATTACKS[key];
        this.attackFrame++;
        const total = a.startup+a.active+a.recovery;
        // cancel window: once an attack has CONNECTED (game sets canCancel on
        // hit or block), a buffered chain button starts the next move from the
        // first active frame onward. Whiffed attacks never set canCancel, so
        // they stay fully committed — whiffs remain punishable.
        if(this.canCancel && this.attackFrame>=a.startup){
          const chain = { punch:['punch','kick'], kick:['kick','special'], air:['punch','kick'], special:[], throw:[] }[key] || [];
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

      // ----- hitstun -----
      if(this.hitstun>0){
        this.hitstun--;
        if(this.hitstun===0 && this.state==='hitstun') this.setState(this.onGround?'idle':'jump');
      }

      // ----- movement -----
      // ground velocity eases toward the target walk speed instead of snapping,
      // so starts/stops read as weight; walking away from the opponent is slower
      const speed = WALK * this.def.speed * (this.blocking?0.35:1) * (this.crouching?0:1);
      if(this.state!=='ko' && !this.attack && !this.blocking && this.hitstun<=0 && this.dashT<=0){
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
      if(input && this.state!=='ko'){
        const tapR = eat('right'), tapL = eat('left');
        const tapDir = tapR ? 1 : (tapL ? -1 : 0);
        if(tapDir){
          if(tapDir===this.lastTapDir && this.ticks-this.lastTapTime<=14 &&
             this.canAct() && this.onGround && this.dashT<=0 && !this.attack && this.landLag<=0 && this.blockstun<=0){
            this.dashT = 21; this.dashDir = tapDir;
            NF.audio.dash();
          }
          this.lastTapDir = tapDir; this.lastTapTime = this.ticks;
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
          if(this.state!=='ko') NF.audio.land();
          if(this.state!=='ko') this.landLag = 4;
          NF.effects.dust(this.x, GROUND_Y);
        }
      }
      // arena bounds
      this.x = Math.max(60, Math.min(1220, this.x));

      // ----- state resolution -----
      if(this.state!=='ko' && this.state!=='attack' && this.hitstun<=0){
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
      // throw: glowing two-hand grab arc just before/during the grab frames
      if(this.attack==='throw'){
        const a=ATTACKS.throw;
        if(this.attackFrame>=a.startup-2 && this.attackFrame<a.startup+a.active){
          const gp=(this.attackFrame-(a.startup-2))/(a.active+2);
          ctx.strokeStyle='#ffe93b'; ctx.shadowColor='#ffe93b'; ctx.shadowBlur=24;
          ctx.lineWidth=6; ctx.globalAlpha=0.9;
          ctx.beginPath(); ctx.arc(44+gp*14,-106,20+gp*10,-Math.PI*0.6,Math.PI*0.6); ctx.stroke();
          ctx.globalAlpha=1;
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
      else if(st==='attack'){
        const a=ATTACKS[this.attack]||ATTACKS.punch;
        const fr=this.attackFrame;
        const phase = fr<a.startup ? fr/a.startup : (fr<a.startup+a.active ? 1 : 1-(fr-a.startup-a.active)/a.recovery);
        if(this.attack==='throw'){
          // grab pose: both arms reach out, then a strong two-hand toss
          if(fr<a.startup){
            fElbow={x:26,y:-116}; fHand={x:46,y:-116};
            bElbow={x:6,y:-110}; bHand={x:26,y:-118};
            hip={x:-2,y:-78}; neck={x:0,y:-128}; head={x:2,y:-152};
          } else if(fr<a.startup+a.active){
            fElbow={x:32,y:-106}; fHand={x:56,y:-94};
            bElbow={x:16,y:-100}; bHand={x:44,y:-102};
            hip={x:4,y:-76}; neck={x:8,y:-126}; head={x:10,y:-150};
            fFoot={x:30,y:0}; bFoot={x:-24,y:0};
          } else {
            const rp=(fr-a.startup-a.active)/a.recovery;
            fElbow={x:22+10*(1-rp),y:-104}; fHand={x:34+16*(1-rp),y:-96};
            bElbow={x:-6,y:-104}; bHand={x:8*(1-rp)-6,y:-98};
          }
        }
        else if(this.attack==='punch'||this.attack==='air'){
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
  NF.THROW_INPUT_WINDOW = THROW_INPUT_WINDOW;
  NF.THROW_MIN_DIST = THROW_MIN_DIST;
  NF.GROUND_Y = GROUND_Y;
})();