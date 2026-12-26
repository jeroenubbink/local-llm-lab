// ai.js — opponent AI controller producing an input-like object
window.NF = window.NF || {};
(function(){
  class AI {
    constructor(fighter, difficulty){
      this.f = fighter;
      this.diff = difficulty||1;      // 0..2
      this.think = 0;
      this.plan = 'approach';
      this.planTimer = 0;
      this.reaction = 0;
      this.tick = 0;               // local frame counter (AI-side timing only)
      this.blockStreak = 0;        // how long the player has been blocking
      this.throwCd = 0;            // cooldown between CPU throws
      this.lastAtkBtn = null;      // last normal-attack button pressed
      this.lastAtkTick = -99;      // when it was pressed
    }

    // returns an input object shaped like NF.input.state()
    getInput(opponent){
      const f=this.f, o=opponent;
      const inp={left:false,right:false,up:false,down:false,punch:false,kick:false,special:false,block:false};
      if(!f || f.state==='ko' || !o) return inp;

      const dist = Math.abs(o.x - f.x);
      const dir = o.x > f.x ? 1 : -1;
      const aggression = 0.3 + this.diff*0.27;

      this.tick++; this.think--; this.planTimer--;
      if(this.throwCd>0) this.throwCd--;
      // sustained blocking is what throws are for — track it
      if(o.blocking) this.blockStreak++; else this.blockStreak=0;

      // react to incoming attacks: chance to block (faster reaction on harder diff)
      if(o.attack && o.attackFrame < NF.ATTACKS[o.attack].startup){
        this.reaction = 14 - this.diff*4;
      }

      // punish: opponent stuck in attack recovery is free damage
      const oa = o.attack ? NF.ATTACKS[o.attack] : null;
      if(oa && o.attackFrame > oa.startup+oa.active && dist < 150 && Math.random() < 0.15 + this.diff*0.25){
        this.plan = 'attack'; this.planTimer = 24;
      }

      // throw intent: mostly when the player keeps blocking, rarely otherwise.
      // The throw only reaches 80px, so this kicks off a 'throwseek' plan that
      // walks the CPU in close before the grab — normals stay the common answer
      // (the odds below are far lower than the attack-plan odds, and a cooldown
      // follows every throw).
      if(this.plan!=='throwseek' && this.throwCd<=0 && dist<240 &&
         ((this.blockStreak>25 && Math.random() < 0.010 + this.diff*0.004) ||
          Math.random() < 0.003)){
        this.plan = 'throwseek'; this.planTimer = 60;
      }

      if(this.planTimer<=0){
        this.planTimer = 20 + Math.random()*40;
        const r=Math.random();
        if(dist>260) this.plan='approach';
        else if(dist<110) this.plan = r<aggression ? 'attack':'space';
        else this.plan = r<aggression*0.7 ? 'approach' : (r<0.8?'attack':'wait');
      }

      switch(this.plan){
        case 'approach':
          if(dir>0) inp.right=true; else inp.left=true;
          if(Math.random()<0.01){ inp.up=true; inp.pu=true; }
          break;
        case 'space':
          if(dir>0) inp.left=true; else inp.right=true;
          break;
        case 'attack':
          if(dist>150){ if(dir>0) inp.right=true; else inp.left=true; }
          else {
            // choose an attack — but never press the partner button within 3
            // frames of the previous one, or mashing would keep accidentally
            // forming the punch+kick throw window
            if(f.meter>=100 && Math.random()<0.3+this.diff*0.25){ inp.special=true; inp.ps=true; }
            else {
              let btn = Math.random()<0.5 ? 'punch' : 'kick';
              if(this.lastAtkBtn && this.lastAtkBtn!==btn && this.tick-this.lastAtkTick<=3) btn = this.lastAtkBtn;
              inp[btn]=true; inp[btn==='punch'?'pp':'pk']=true;
              this.lastAtkBtn=btn; this.lastAtkTick=this.tick;
            }
          }
          break;
        case 'throwseek':
          // walk into grab range, then punch+kick together
          if(dist>70){ if(dir>0) inp.right=true; else inp.left=true; }
          else if(this.throwCd<=0 && f.canAct() && f.onGround && o.onGround && o.state!=='ko'){
            this.throwCd=90; this.lastAtkBtn=null; this.plan='attack'; this.planTimer=30;
            inp.punch=true; inp.pp=true; inp.kick=true; inp.pk=true;
          }
          break;
        case 'wait':
        default:
          if(Math.random()<0.15+this.diff*0.2) inp.block=true;
          break;
      }

      // defensive block when opponent is attacking in range
      if(this.reaction>0 && dist<170){ this.reaction--; inp.block=true; inp.punch=inp.kick=inp.special=false; inp.pp=inp.pk=inp.ps=false; }

      // anti-air: jump over fireballs-ish / incoming
      if(!o.onGround && dist<160 && Math.random()<0.25+this.diff*0.25){ inp.block=true; }

      return inp;
    }
  }
  NF.AI = AI;
})();