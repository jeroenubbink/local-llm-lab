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
      this.throwCooldown = 0;
      this.playerBlockFrames = 0;
    }

    // returns an input object shaped like NF.input.state()
    getInput(opponent){
      const f=this.f, o=opponent;
      const inp={left:false,right:false,up:false,down:false,punch:false,kick:false,special:false,block:false};
      let throwInput=false;
      if(!f || f.state==='ko' || !o) return inp;

      const dist = Math.abs(o.x - f.x);
      const dir = o.x > f.x ? 1 : -1;
      const aggression = 0.3 + this.diff*0.27;

      if(this.throwCooldown>0) this.throwCooldown--;
      this.playerBlockFrames = o.blocking ? this.playerBlockFrames+1 : 0;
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
        if(dist>260 || (this.playerBlockFrames>=10 && dist>80)) this.plan='approach';
        else if(dist<110) this.plan = r<aggression ? 'attack':'space';
        else this.plan = r<aggression*0.7 ? 'approach' : (r<0.8?'attack':'wait');
      }

      // Grabs are a minority of attack decisions. Sustained blocking makes
      // them much more likely, but normals remain the default in every plan.
      const throwChance = this.playerBlockFrames>=10 ? 0.22 : 0.025;
      if(dist<=80 && this.throwCooldown<=0 &&
         f.onGround && o.onGround && f.canAct() && f.landLag<=0 && f.blockstun<=0 &&
         this.plan==='attack' && Math.random()<throwChance){
        this.plan='throw'; this.planTimer=18;
      }

      switch(this.plan){
        case 'approach':
          if(dir>0) inp.right=true; else inp.left=true;
          if(Math.random()<0.01){ inp.up=true; inp.pu=true; }
          break;
        case 'space':
          if(dir>0) inp.left=true; else inp.right=true;
          break;
        case 'throw':
          if(dist<=80 && f.onGround && o.onGround && f.canAct() && f.landLag<=0 && f.blockstun<=0){
            // Two edges in one frame are a throw chord for the fighter input.
            inp.punch=true; inp.kick=true; inp.pp=true; inp.pk=true;
            throwInput=true;
            this.throwCooldown=100;
            this.plan='wait'; this.planTimer=30;
          } else {
            this.plan='approach'; this.planTimer=20;
          }
          break;
        case 'attack':
          if(dist>150 || (this.playerBlockFrames>0 && dist>80)){ if(dir>0) inp.right=true; else inp.left=true; }
          else {
            // choose an attack
            if(f.meter>=100 && Math.random()<0.3+this.diff*0.25){ inp.special=true; inp.ps=true; }
            else if(Math.random()<0.5){ inp.punch=true; inp.pp=true; }
            else { inp.kick=true; inp.pk=true; }
          }
          break;
        case 'wait':
        default:
          if(Math.random()<0.15+this.diff*0.2) inp.block=true;
          break;
      }

      // defensive block when opponent is attacking in range
      if(this.reaction>0 && dist<170 && !throwInput){
        this.reaction--; inp.block=true; inp.punch=inp.kick=inp.special=false;
        inp.pp=inp.pk=inp.ps=false;
      }

      // anti-air: jump over fireballs-ish / incoming
      if(!o.onGround && dist<160 && Math.random()<0.25+this.diff*0.25){ inp.block=true; }

      return inp;
    }
  }
  NF.AI = AI;
})();