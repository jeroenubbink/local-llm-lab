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
      this.blockWatch = 0;            // how long the player has been camping in block
      this.lastP = -99;               // fighter-tick of our last punch press (throw safety)
      this.lastK = -99;               // fighter-tick of our last kick press (throw safety)
    }

    // returns an input object shaped like NF.input.state()
    getInput(opponent){
      const f=this.f, o=opponent;
      const inp={left:false,right:false,up:false,down:false,punch:false,kick:false,special:false,block:false};
      if(!f || f.state==='ko' || !o) return inp;

      const dist = Math.abs(o.x - f.x);
      const dir = o.x > f.x ? 1 : -1;
      const aggression = 0.3 + this.diff*0.27;

      // block counter: rises while the player holds guard, falls when they don't.
      // A player who blocks a lot pushes the CPU toward its anti-block move (throw).
      if(o.blocking) this.blockWatch = Math.min(240, this.blockWatch+1);
      else this.blockWatch = Math.max(0, this.blockWatch-2);

      this.think--; this.planTimer--;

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
        if(this.blockWatch>45 && dist<90 && o.onGround && r < 0.15+this.diff*0.1){
          // player is turtling in block right in front of us: reach for a throw
          this.plan='throw';
        }
        else if(dist>260) this.plan='approach';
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
            // choose an attack. punch and kick must never land within the
            // started attack's 4-frame throw-conversion window or the fighter
            // would read the pair as a throw — only the 'throw' plan presses
            // that pair, on purpose, and only when free to act. Measured on
            // the fighter's game-frame clock, which (unlike a local counter)
            // stands still during hitstop and counts the startup exactly.
            if(f.meter>=100 && Math.random()<0.3+this.diff*0.25){ inp.special=true; inp.ps=true; }
            else if(Math.random()<0.5){
              if(f.tick - this.lastK > 4){ inp.punch=true; inp.pp=true; this.lastP=f.tick; }
            } else {
              if(f.tick - this.lastP > 4){ inp.kick=true; inp.pk=true; this.lastK=f.tick; }
            }
          }
          break;
        case 'throw':
          if(!o.onGround){ this.plan='approach'; break; }
          if(dist>72){ if(dir>0) inp.right=true; else inp.left=true; }
          else if(f.canAct() && Math.random()<0.5){
            // punch+kick on the same frame = throw (fighter detects the pair)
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