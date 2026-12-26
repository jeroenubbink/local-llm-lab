// effects.js — particles, screen shake, floating combat text
window.NF = window.NF || {};
(function(){
  const particles = [];
  const texts = [];
  let shakeT = 0, shakeMag = 0;
  let flashT = 0, flashMax = 1, flashColor = '#ffffff';

  NF.effects = {
    sparks(x,y,color,n){
      for(let i=0;i<n;i++){
        const a=Math.random()*Math.PI*2, s=2+Math.random()*7;
        particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-2,life:18+Math.random()*14,max:32,color,r:2+Math.random()*3,grav:0.25,type:'spark'});
      }
    },
    dust(x,y){
      for(let i=0;i<8;i++){
        particles.push({x:x+(Math.random()*30-15),y,vx:(Math.random()*2-1)*2,vy:-Math.random()*2,life:16,max:16,color:'rgba(160,180,220,0.5)',r:3+Math.random()*3,grav:0.05,type:'dust'});
      }
    },
    grab(x,y,color){
      for(let i=0;i<15;i++){
        const a=Math.random()*Math.PI*2, s=4+Math.random()*8;
        particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:12+Math.random()*8,max:25,color,r:5+Math.random()*5,grav:0,type:'grab'});
      }
    },
    ring(x,y,color){
      particles.push({x,y,vx:0,vy:0,life:16,max:16,color,r:6,grav:0,type:'ring'});
    },
    floatText(x,y,str,color){
      texts.push({x,y,str,color,life:40,max:40});
    },
    shake(mag,dur){ shakeMag=Math.max(shakeMag,mag); shakeT=Math.max(shakeT,dur); },
    // full-screen color flash (specials, KOs)
    flash(color,dur){ flashColor=color; flashT=dur; flashMax=dur; },

    update(){
      for(let i=particles.length-1;i>=0;i--){
        const p=particles[i];
        p.x+=p.vx; p.y+=p.vy; p.vy+=p.grav; p.life--;
        if(p.type==='ring') p.r+=3;
        if(p.life<=0) particles.splice(i,1);
      }
      for(let i=texts.length-1;i>=0;i--){
        const t=texts[i]; t.y-=1.2; t.life--;
        if(t.life<=0) texts.splice(i,1);
      }
      if(shakeT>0){ shakeT--; if(shakeT===0) shakeMag=0; }
    },

    draw(ctx){
      for(const p of particles){
        const a=p.life/p.max;
        ctx.globalAlpha=a;
        if(p.type==='ring'){
          ctx.strokeStyle=p.color; ctx.lineWidth=3;
          ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.stroke();
        } else if(p.type==='grab'){
          ctx.fillStyle=p.color; ctx.beginPath(); ctx.arc(p.x,p.y,p.r*a,0,Math.PI*2); ctx.fill();
        } else {
          ctx.fillStyle=p.color; ctx.beginPath(); ctx.arc(p.x,p.y,p.r*a,0,Math.PI*2); ctx.fill();
        }
      }
      ctx.globalAlpha=1;
      for(const t of texts){
        const a=Math.min(1,t.life/20);
        ctx.globalAlpha=a;
        ctx.font='bold 30px "Segoe UI",sans-serif';
        ctx.textAlign='center';
        ctx.fillStyle=t.color;
        ctx.shadowColor=t.color; ctx.shadowBlur=12;
        ctx.fillText(t.str,t.x,t.y);
        ctx.shadowBlur=0;
      }
      ctx.globalAlpha=1;
    },

    // draw + tick the screen flash; call outside the shake transform
    drawFlash(ctx){
      if(flashT<=0) return;
      ctx.globalAlpha=(flashT/flashMax)*0.32;
      ctx.fillStyle=flashColor;
      ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
      ctx.globalAlpha=1;
      flashT--;
    },

    getShake(){
      if(shakeT<=0) return {x:0,y:0};
      return { x:(Math.random()*2-1)*shakeMag, y:(Math.random()*2-1)*shakeMag };
    },
    clear(){ particles.length=0; texts.length=0; shakeT=0; shakeMag=0; flashT=0; }
  };
})();