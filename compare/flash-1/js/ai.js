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
      this.blockWatch = 0;            // rising while the player holds block — tempts the CPU to throw
      this.cool = 0;                  // frames until the next attack decision (no per-frame mashing)
    }

    // returns an input object shaped like NF.input.state()
    getInput(opponent){
      const f=this.f, o=opponent;
      const inp={left:false,right:false,up:false,down:false,punch:false,kick:false,special:false,block:false};
      if(!f || f.state==='ko' || !o) return inp;

      const dist = Math.abs(o.x - f.x);
      const dir = o.x > f.x ? 1 : -1;
      const aggression = 0.3 + this.diff*0.27;

      // track how long the player has been blocking: holding block is the
      // main signal to try a throw
      if(o.blocking) this.blockWatch = Math.min(120, this.blockWatch+1);
      else this.blockWatch = Math.max(0, this.blockWatch-2);

      this.think--; this.planTimer--; this.cool--;

      // react to incoming attacks: chance to block (faster reaction on harder diff)
      if(o.attack && o.attackFrame < NF.ATTACKS[o.attack].startup){
        this.reaction = 14 - this.diff*4;
      }

      // punish: opponent stuck in attack recovery is free damage
      const oa = o.attack ? NF.ATTACKS[o.attack] : null;
      if(oa && o.attackFrame > oa.startup+oa.active && dist < 150 && Math.random() < 0.15 + this.diff*0.25){
        this.plan = 'attack'; this.planTimer = 24;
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
            // throw chance: only in grab range, mostly when the player has
            // been camping in block — and always < 50%, so normal attacks
            // stay the more common choice
            const tRange = dist<=90 && f.onGround;
            const tChance = tRange ? (this.blockWatch>30 ? 0.12+this.diff*0.05 : 0.02+this.diff*0.02) : 0;
            // one attack decision, then wait out the recovery — mashing
            // punch and kick on nearby frames would pair into throws and
            // make throws more common than normals
            if(this.cool<=0 && f.canAct()){
              this.cool = 18 + Math.random()*12;
              if(Math.random()<tChance){
                this.cool = 28;   // a throw commits ~23 frames
                // press punch+kick on the same frame: the fighter's throw
                // detector pairs them just like a human input
                inp.punch=true; inp.pp=true; inp.kick=true; inp.pk=true;
              }
              // choose an attack
              else if(f.meter>=100 && Math.random()<0.3+this.diff*0.25){ inp.special=true; inp.ps=true; }
              else if(Math.random()<0.5){ inp.punch=true; inp.pp=true; }
              else { inp.kick=true; inp.pk=true; }
            }
          }
          break;
        case 'wait':
        default:
          if(Math.random()<0.15+this.diff*0.2) inp.block=true;
          break;
      }

      // defensive block when opponent is attacking in range
      if(this.reaction>0 && dist<170){
        this.reaction--; inp.block=true;
        inp.punch=inp.kick=inp.special=false;
        inp.pp=inp.pk=inp.ps=inp.pu=false;  // clear the press edges too, or the attack still fires
      }

      // anti-air: jump over fireballs-ish / incoming
      if(!o.onGround && dist<160 && Math.random()<0.25+this.diff*0.25){ inp.block=true; }

      return inp;
    }
  }
  NF.AI = AI;
})();