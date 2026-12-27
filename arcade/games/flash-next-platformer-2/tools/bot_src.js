  /* --- play bot: drives PL.input.keys exactly like a human pressing keys --- */
  const K={};
  function set(k,v){ K[k]=v; Object.assign(window.EMBERLING.input.keys,K); }
  function clr(){ Object.keys(K).forEach(k=>K[k]=false); Object.keys(window.EMBERLING.input.keys).forEach(k=>window.EMBERLING.input.keys[k]=false); }
  const rf=()=>new Promise(r=>requestAnimationFrame(()=>r()));
  window.__bot=async function(frames,opts){
    opts=opts||{};
    const g=window.EMBERLING.game;
    if(opts.god) g.lives=999;
    const log=[]; let lastState=g.state, stuck=0, best=0, jumpT=0, dir=1, t=0, lastX=0, lastDeaths=g.levelDeaths|0;
    clr();
    for(let f=0; f<frames; f++){
      await rf(); t++;
      const p=g.player, W=g.W;
      if(g.state!==lastState){ log.push(t+':'+g.state); lastState=g.state; }
      if(!p||!W||g.state!=="play"){
        if(t%14===0){ clr(); set("Space",true); } else if(t%14===3) set("Space",false);
        continue;
      }
      if(p.dead){ clr(); continue; }
      const cx=p.centerX();
      const tx=Math.floor(cx/16), ty=Math.floor((p.y+6)/16), fy=Math.floor((p.y+p.h-1)/16);
      const dyn=W.dyn();
      const sol=(x,y)=> W.isSolid(x,y) || W.tile(x,y)==='=' || dyn.some(s=> x*16+8>s.x && x*16+8<s.x+s.w && y*16+8>s.y && y*16+8<s.y+s.h);
      const sup=(x,y)=> sol(x,y) && !W.isHazard(x,y);
      const water=W.inWater(p.x+1,p.y+6)||W.inWater(p.x+p.w-1,p.y+p.h-1);
      const want={l:false,r:false,j:false,d:false};
      want[dir>0?"r":"l"]=true;

      /* boss: chase it, hop at it, dash through it, dodge the dive */
      const boss=W.boss && W.boss.hp>0 && !W.boss.dead ? W.boss : null;
      if(boss && g.bossActive){
        const bcx=boss.x+boss.w/2, bcy=boss.y+boss.h/2;
        const dx=bcx-cx, dy=bcy-(p.y+p.h/2), adx=Math.abs(dx), ady=Math.abs(dy);
        want.r=dx>10; want.l=dx<-10;
        if(adx<40){ want.r=want.l=false; }
        if(adx<140 && ady<180){
          if(boss.y<p.y-14) want.j=true;
          if(!p.onGround && p.can(2) && p.jumps<2 && boss.y<p.y+12) want.j=true;
          if(adx<150 && ady<84 && p.dashCd<=0 && p.dashT<=0) want.d=true;
        }
        if(boss.state==='dive' && adx<170 && dy>4){ want.r=want.l=false; want[dx>0?'l':'r']=true; }
        if(!p.onGround && p.vy>1.2 && adx<48 && boss.y>p.y+6 && boss.y-p.y<70) want.j=false;
      }

      /* water: bob up and paddle sideways */
      if(water){ want.j=(t%3)!==2; if((p.breath|0)<70) want.j=true; }

      /* read the ground ahead */
      const ahead=d=>dir>0?tx+d:tx-d;
      let wall=false, ceil=sol(ahead(1),ty-2);
      for(let dy=0;dy<=1;dy++) if(sol(ahead(1),ty-dy)) wall=true;
      let pitD=0, landD=0;
      for(let d=1; d<=7; d++){ const c=ahead(d); let found=-1;
        for(let dy=0; dy<=7; dy++){ if(sup(c,fy+dy)){ found=dy; break; } }
        if(found<0){ if(!pitD) pitD=d; }
        else if(pitD && !landD) landD=d;
      }
      let hazD=0;
      for(let d=1; d<=4; d++){ const c=ahead(d);
        for(let dy=-1; dy<=2; dy++) if(W.isHazard(c,fy+dy)){ if(!hazD) hazD=d; } }
      let mob=null, mobD=99;
      for(const e of W.ents){ if(!e||e.got||e.dead) continue;
        if(e.kind!=="rind"&&e.kind!=="bat"&&e.kind!=="burr"&&e.kind!=="drone"&&e.kind!=="bell") continue;
        const dx=(e.x+(e.w||16)/2)-cx;
        if(dx>6&&dx<56&&Math.abs((e.y+(e.h||16)/2)-(p.y+6))<26&&dx<mobD){ mob=e; mobD=dx; } }

      if(!water){
        if(pitD){
          const lipX=ahead(pitD)*16;
          const slack=dir>0?(lipX-(p.x+p.w)):(p.x-(lipX+16));
          const far=landD?(landD-pitD):99;
          if(slack<20 && (p.onGround||p.coyote>0)) want.j=true;
          if(!p.onGround && p.vy>0.4 && far>=3 && p.can(2) && p.jumps<2) want.j=true;
          if(!p.onGround && far>=3 && p.can(3) && p.dashCd<=0 && p.dashT<=0) want.d=true;
        }
        if(wall && p.onGround && !ceil) want.j=true;
        if(wall && !p.onGround && p.can(2) && p.jumps<2 && p.vy>-1) want.j=true;
        if(hazD && hazD<=2 && p.onGround) want.j=true;
        if(mob && p.onGround && mobD<46) want.j=true;
        if(!p.onGround && p.vy>2.2 && wall && p.can(2) && p.jumps<2) want.j=true;
      }

      /* stuck: wait for a lift, then shuffle, then turn around */
      if(Math.abs(p.x-lastX)<0.3) stuck++; else stuck=0;
      lastX=p.x;
      if(stuck>40 && p.onGround && !wall && !mob) want.r=want.l=false;
      if(stuck>95){ want.j=true; if(p.can(3)) want.d=true; }
      if(stuck>200){ if(opts.fr){ dir=1; stuck=60; } else { dir=-dir; stuck=0; } }
      if(p.x>best) best=p.x;

      clr();
      set("ArrowRight",want.r); set("ArrowLeft",want.l); set("ArrowDown",opts.drop===true);
      if(want.j){ set("Space",true); jumpT=16; } else if(jumpT>0){ set("Space",true); jumpT--; }
      if(want.d) set("KeyX",true);
      if(f%600===0) log.push("f"+f+" x"+Math.round(p.x)+" y"+Math.round(p.y)+" lv"+g.lives+" d"+g.levelDeaths);
      if(opts.stopAt&&p.x>opts.stopAt){ log.push("reached "+Math.round(p.x)); break; }
    }
    clr();
    return {frames:t, bestX:Math.round(best), state:g.state, level:(g.levelIndex|0)+1, lives:g.lives, deaths:g.levelDeaths, motes:g.W?g.W.motes:-1, log:log.slice(0,44)};
  };
