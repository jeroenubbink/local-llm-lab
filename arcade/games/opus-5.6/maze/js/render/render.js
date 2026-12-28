/* Mothwane renderer 6/6: pipeline and public API (MW.Render). Load order: gl, materials, scenes, sprites, fx, render.
   Garden loaded: field -> material pass (2x) -> resolve (normals, AO, moon shadow). Per frame: light visibility (half size, soft
   shadows marched through the wall distance field) -> lighting (HDR) -> dew -> bloom -> grade + overlay canvas (characters, effects). */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {}), G = MW.GLX, VW = 1920, VH = 1080, NL = 16;
  const R = (MW.Render = {});
  let cv = null, gl = null, c2 = null, mode = null, W = 1920, H = 1080, lost = false, soft = false;
  let prog = {}, buf = {}, gar = null, ov = null, ox = null, un = null, ux = null, quad = null, dewVB = null, dewVAO = null;
  const dewArr = new Float32Array(4 * 700), baked = {};
  let regen = 0, lastS = null;
  const lin = (c) => c.map((v) => Math.pow(v, 2.2)), hexc = {};
  R.hex = (h) => (hexc[h] = hexc[h] || lin([1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255))); // '#rrggbb' -> linear rgb

  R.layout = function (S) { const w = S.maze.w, h = S.maze.h, t = Math.min(1012 / h, 1330 / w, 58); return { tile: t, x: 960 - ((w - 1) / 2) * t, y: 540 - ((h - 1) / 2) * t }; };

  /* ---------------------------------------------------------------- shaders */
  const VIS = `#version 300 es
  precision highp float; in vec2 uv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
  uniform sampler2D uField; uniform vec4 uLay; uniform vec4 uL[${NL}]; uniform int uLN;
  float fw(vec2 p){ return texture(uField,(p*uLay.z+uLay.xy)/vec2(1920.,1080.)).x; }
  float vis(vec2 p,vec2 s,float atten,vec4 L){ vec2 d=L.xy-p; float D=length(d); if(D>L.z) return 0.; vec2 v=L.xy-s; float T=length(v); v/=max(T,1e-4); float r=1.,t=.10;
    for(int i=0;i<20;i++){ if(t>=T-.12) break; float c=-fw(s+v*t); r=min(r,.5+c*(T*.5+1.2)/(t*.55+.28)); if(r<.0) return 0.; t+=clamp(c,.09,.7); } r=clamp(r,0.,1.); return r*r*(3.-2.*r)*atten; }
  void main(){ vec2 p=(vec2(uv.x,1.-uv.y)*vec2(1920.,1080.)-uLay.xy)/uLay.z; float w=fw(p); vec2 s=p; float at=1.;
    if(w>-.04){ vec2 g=vec2(fw(p+vec2(.04,0.))-fw(p-vec2(.04,0.)),fw(p+vec2(0.,.04))-fw(p-vec2(0.,.04))); g=normalize(g+1e-5); s=p-g*(w+.10); at=exp(-max(w,0.)*2.6); }
    float v[16]; for(int i=0;i<16;i++) v[i]=i<uLN?vis(p,s,at,uL[i]):0.; o0=vec4(v[0],v[1],v[2],v[3]); o1=vec4(v[4],v[5],v[6],v[7]); o2=vec4(v[8],v[9],v[10],v[11]); o3=vec4(v[12],v[13],v[14],v[15]); }`;

  const LIGHT = `#version 300 es
  precision highp float; precision highp int; in vec2 uv; out vec4 o; ${G.NOISE}
  uniform sampler2D uAlb,uNor,uEmi,uField,uUnder,uGeoL,uGeoW,uV0,uV1,uV2,uV3; uniform vec4 uLay; uniform vec2 uDim; uniform vec4 uL[${NL}]; uniform vec3 uC[${NL}]; uniform int uLN,uTheme; uniform float uT;
  uniform vec3 uAmb,uMoon,uDir,uHaze; uniform float uFloor,uHz,uBloom,uClear,uDim2; uniform vec4 uWave,uWave2; uniform vec3 uWCol,uWCol2; // wave: radius, width, strength, -
  void main(){ vec2 px=vec2(uv.x,1.-uv.y)*vec2(1920.,1080.); vec2 p=(px-uLay.xy)/uLay.z; vec2 f=texture(uField,px/vec2(1920.,1080.)).xy;
    vec4 A=texture(uAlb,uv),N=texture(uNor,uv),E=texture(uEmi,uv); vec3 alb=A.rgb*A.rgb,emi=E.rgb*E.rgb; vec2 nx=N.xy*2.-1.; float gloss=A.a,ao=N.z,sh=N.w,k=E.a;
    float fl=smoothstep(.03,-.04,f.x)*step(f.y,0.),out1=smoothstep(0.,.4,f.y),glint=0.; vec3 add=vec3(0.);
    if(uTheme==2&&k>.02){ // water: ripples, caustics, koi below the surface
      vec2 q=p*1.7; float e=.12; vec2 d1=vec2(uT*.16,uT*.11),d2=vec2(-uT*.13,uT*.17); float a0=vn(q+d1)+vn(q*1.9-d2),ax=vn(q+d1+vec2(e,0.))+vn(q*1.9-d2+vec2(e*1.9,0.)),ay=vn(q+d1+vec2(0.,e))+vn(q*1.9-d2+vec2(0.,e*1.9)); vec2 rp=vec2(a0-ax,a0-ay)/e; nx+=rp*.20*k;
      vec4 un=texture(uUnder,uv+vec2(rp.x,-rp.y)*.0016); vec2 cq=p*1.35+rp*.22; float c1=cell(cq+uT*.10,.9).y,c2=cell(cq*1.12+5.-uT*.12,.9).y; float cau=pow(1.-min(c1,1.),7.)*.5+pow(1.-min(c2,1.),7.)*.5; float dp=smoothstep(.15,.75,f.x);
      alb=mix(alb,un.rgb*un.rgb,un.a*k*.92); alb+=vec3(.05,.17,.17)*cau*k*(1.-.45*dp)*(1.-.5*out1); glint=pow(max(0.,dot(normalize(vec3(nx,1.1)),normalize(vec3(uDir.xy*.7,1.4)))),260.)*k*.5; gloss=mix(gloss,1.,k); }
    else if(uTheme==1&&k>.02){ float s=sin((p.x*.9-p.y*1.3)*.55-uT*.35); glint=smoothstep(.93,1.,s)*.10*k; }
    else if(uTheme==4&&k>.02){ vec4 un=texture(uUnder,uv); alb=mix(alb,un.rgb*un.rgb,un.a*min(k*2.,1.)); emi+=un.rgb*un.rgb*un.a*.10; }
    else if(uTheme==5&&k>.02){ float tw=.62+.38*sin(uT*2.3+h21(floor(p*3.3))*40.); emi*=tw; vec2 q=vec2(p.x*.16+.35*fbm3(vec2(p.x*.12-uT*.02,p.y*.10+uT*.015)),p.y*.10); float b=fbm3(q*3.+vec2(uT*.035,0.)); float cur=pow(smoothstep(.40,.80,b),1.5); float ray=.55+.45*vn(vec2(p.x*2.2+b*9.+uT*.12,p.y*.12));
      vec3 au=mix(vec3(.05,.55,.42),vec3(.42,.16,.75),smoothstep(.45,.8,vn(q*2.+4.))); add+=au*cur*ray*k*mix(.085,.30,out1); }
    if(uTheme==3) emi*=.78+.30*sin(uT*1.1+h21(floor(p*.9))*6.28);
    vec3 n=normalize(vec3(nx,sqrt(max(.02,1.-dot(nx,nx))))); float cloud=.72+.42*smoothstep(.30,.70,fbm3(p*.13+vec2(uT*.030,uT*.012)));
    float flr=mix(1.,uFloor,fl),ndl=max(dot(n,normalize(uDir)),0.); vec3 lit=uAmb*ao*flr*(.72+.28*n.z)*.62+uMoon*pow(ndl,1.2)*sh*(.35+.65*ao)*cloud*.60*mix(1.,mix(1.,uFloor,.6),fl); lit*=1.+1.15*uClear; lit*=mix(1.,.62,out1*(1.-uClear*.6));
    vec3 H=normalize(normalize(uDir)+vec3(0.,0.,1.)); vec3 spec=uMoon*pow(max(dot(n,H),0.),mix(10.,90.,gloss))*gloss*gloss*(uTheme==2&&k>.5?.10:.42)*sh*cloud;
    vec4 V[4]; V[0]=texture(uV0,uv);V[1]=texture(uV1,uv);V[2]=texture(uV2,uv);V[3]=texture(uV3,uv);
    for(int i=0;i<uLN;i++){ vec2 d=uL[i].xy-p; float D=length(d),r=uL[i].z; if(D>=r) continue; float v=V[i>>2][i&3],x=1.-D/r,at=x*x*(1.+1.6*x*x); vec3 l=normalize(vec3(d,.55+.10*r)); float nd=max(dot(n,l),0.)*.80+.20; vec3 c=uC[i]*uL[i].w*at;
      lit+=c*(v*nd*(.35+.65*ao)+.055*x); vec3 h=normalize(l+vec3(0.,0.,1.)); spec+=c*v*pow(max(dot(n,h),0.),mix(12.,70.,gloss))*gloss*gloss*.65; }
    vec2 gu=(p+.5)/uDim; float gL=texture(uGeoL,gu).x,gW=texture(uGeoW,gu).x,near=smoothstep(.55,.0,f.x)*step(f.y,.6);
    if(uBloom>.001){ float fall=exp(-gL*.105),puls=.5+.5*sin(gL*1.15-uT*7.); vec3 b=vec3(1.05,.98,1.18)*uBloom*fall*(1.15+.55*puls*puls)*near; lit+=b*(.55+.45*ao); }
    vec3 wv=vec3(0.); if(uWave.z>.001){ float b=(gW-uWave.x)/uWave.y; b=b>0.?exp(-b*b*7.):exp(-b*b*.9); wv+=uWCol*b*uWave.z*near; } if(uWave2.z>.001){ float b=(gL-uWave2.x)/uWave2.y; b=b>0.?exp(-b*b*7.):exp(-b*b*.9); wv+=uWCol2*b*uWave2.z*near; }
    lit+=wv*1.6; float lk=max(max(lit.r,lit.g),lit.b)/mix(9.,1.18,fl); lit*=1./sqrt(1.+lk*lk); // cap the light on the path, not its texture
    vec3 col=alb*lit+spec*mix(vec3(1.),alb*2.4,uTheme==4?.8:.15)+emi*(1.35+uClear)+add+vec3(.75,.92,1.)*glint+wv*.05;
    float lm=max(max(col.r,col.g),col.b),cap=mix(.72,.36,fl); col*=1./sqrt(1.+pow(lm/cap,2.)); // the path keeps a soft ceiling far below white: dew stays the brightest thing on it
    float edge=smoothstep(.0,.035,f.x)*smoothstep(.12,.045,f.x)*step(f.y,0.); col+=edge*(uMoon*.030+lit*.045)*(.4+.6*sh); // a thin lit rim: the corridor shape reads at a glance
    float hz=fbm3(p*.17+vec2(uT*.035,-uT*.012))*.65+.35*fbm3(p*.42-vec2(uT*.05,0.)); col=mix(col,uHaze*(.55+.75*hz)*(1.+uClear),clamp(uHz*(smoothstep(.2,7.,f.y)*.62+.07)*(.35+1.1*hz),0.,.8));
    float hud=max(smoothstep(345.,235.,px.x),smoothstep(1575.,1685.,px.x))*smoothstep(.0,.5,f.y); col=mix(col,uHaze*(.16+.10*hz)+min(col,vec3(.05))*.5,hud*.86); // calm and dark behind the HUD columns
    col*=uDim2; if(any(isnan(col))||any(isinf(col))) col=vec3(0.); o=vec4(clamp(col,0.,64.),1.); }`;

  const DEWV = `#version 300 es
  layout(location=0) in vec2 a; layout(location=1) in vec4 d; uniform vec4 uLay; uniform vec3 uPlayer; uniform float uT; out vec2 q; out float vN;
  void main(){ q=a; vec2 e=d.xy-uPlayer.xy; float nr=exp(-dot(e,e)*.10),wv=pow(max(0.,sin((d.x+d.y)*.32-uT*1.7)),14.); vN=nr*.8+wv*1.1+d.z; float r=.52*(1.+.12*sin(uT*3.+d.w*30.)*vN); vec2 px=(d.xy+a*r+vec2(0.,-.02*sin(uT*2.2+d.w*20.)))*uLay.z+uLay.xy; gl_Position=vec4(px/vec2(960.,-540.)+vec2(-1.,1.),0.,1.); }`;
  const DEWF = `#version 300 es
  precision highp float; in vec2 q; in float vN; out vec4 o;
  void main(){ float r=length(q)*.52,R=.138,body=smoothstep(R,R-.022,r); vec2 u=q*.52/R; float z=sqrt(max(0.,1.-dot(u,u))),rim=pow(1.-z,1.6),hi=smoothstep(.42,.10,length(u-vec2(-.34,-.38))),lo=smoothstep(.75,.2,length(u-vec2(.28,.36)));
    vec3 c=mix(vec3(.42,.70,1.),vec3(.86,.95,1.),z)*(.75+.5*lo)+hi*1.6+rim*.25; c*=.78+.65*vN; float gl=exp(-r*r*30.)*(.10+.30*vN)*smoothstep(R,R+.06,r),st=max(0.,1.-abs(q.x*q.y)*90.)*max(0.,1.-r*2.1)*smoothstep(.55,1.5,vN)*.9,sh=max(smoothstep(R+.105,R-.01,length(q*.52-vec2(.020,.036)))*.60,smoothstep(R+.050,R+.012,r)*.88);
    o=vec4(c*body+vec3(.50,.74,1.)*gl*(1.-body)+st*vec3(.9,.96,1.),max(body,sh*(1.-body))); }`;

  const DOWN = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uS,uO; uniform vec2 uPx; uniform float uFirst;
  void main(){ vec3 c=(texture(uS,uv+uPx*vec2(-1.,-1.)).rgb+texture(uS,uv+uPx*vec2(1.,-1.)).rgb+texture(uS,uv+uPx*vec2(-1.,1.)).rgb+texture(uS,uv+uPx*vec2(1.,1.)).rgb)*.25;
    if(uFirst>.5){ vec4 q=texture(uO,uv); float l=max(max(q.r,q.g),q.b); c=min(c,vec3(6.)); float b=max(max(c.r,c.g),c.b); c*=smoothstep(.42,1.15,b); c=c*(1.-q.a)+q.rgb*q.rgb*smoothstep(.45,.95,l)*.75; } o=vec4(c,1.); }`;
  const UP = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uK;
  void main(){ vec3 c=texture(uS,uv).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.); c+=texture(uS,uv+d*uPx).rgb; vec2 ax=i<2?vec2(d.x*1.4,0.):vec2(0.,(float(i-2)*2.-1.)*1.4); c+=texture(uS,uv+ax*uPx).rgb*2.; } o=vec4(c/16.*uK,1.); }`;
  const POST = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uS,uB,uO; uniform vec2 uShake; uniform vec3 uGrade,uFlash,uRip,uIris; uniform float uT,uVig,uSat,uDeath,uBloomK,uFlashA; // ripple: x,y (uv), radius
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  vec3 tone(vec3 x){ x*=1.02; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  void main(){ vec2 u=(uv-.5)*(1.-max(abs(uShake.x),abs(uShake.y))*2.)+.5+uShake; if(uRip.z>0.){ vec2 d=(u-uRip.xy)*vec2(1.7778,1.); float l=length(d),b=exp(-pow((l-uRip.z)/.035,2.))*max(0.,1.-uRip.z*1.1); u-=normalize(d+1e-5)*vec2(.5625,1.)*b*.012; }
    vec3 c=texture(uS,u).rgb+texture(uB,u).rgb*uBloomK; c=tone(c); c=pow(c,vec3(1./2.2)); c*=uGrade; float l=dot(c,vec3(.25,.62,.13)); c=mix(vec3(l),c,uSat*(1.-.75*uDeath)); c=c*(.94+.10*c); vec2 v=uv-.5; c*=1.-uVig*smoothstep(.18,.62,dot(v,v)*1.55);
    vec4 q=texture(uO,u); if(uDeath>0.){ float r=length((u-uIris.xy)*vec2(1.7778,1.)); c*=mix(1.,.42+.58*smoothstep(uIris.z,uIris.z*.25,r),uDeath); }
    c=c*(1.-q.a)+q.rgb; c=mix(c,uFlash,uFlashA); c+=(h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.022; o=vec4(c,1.); }`;

  /* ---------------------------------------------------------------- set-up */
  R.init = function (canvas) {
    cv = canvas; gl = null; mode = null;
    try { gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch {}
    if (gl) {
      try { setupGL(); mode = 'webgl2'; } catch (e) {
        console.warn('Mothwane: WebGL2 renderer unavailable, using Canvas2D.', e.message || e); R.error = String(e.message || e); gl = null;
        const n = cv.cloneNode(false); cv.replaceWith(n); cv = n; // a canvas that had a GL context cannot become 2D
      }
      if (gl && !cv._mw) { cv._mw = true;
        cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
        cv.addEventListener('webglcontextrestored', () => { try { lost = false; if (gar) gar.tex = null; MW.Scenes?.reset(true); setupGL(); sizeGL(); if (gar) R.loadGarden(lastS); } catch (e) { lost = true; console.warn('Mothwane: context restore failed', e); } }); }
    }
    if (!gl) { c2 = cv.getContext('2d', { alpha: false }); mode = '2d'; }
    if (!ov) { ov = document.createElement('canvas'); ox = ov.getContext('2d'); un = document.createElement('canvas'); un.width = 960; un.height = 540; ux = un.getContext('2d'); }
    MW.Sprites?.init?.(); MW.FX?.init?.(); R.canvas = cv; R.mode = mode; R.resize(root.Platform?.View?.w || cv.width || 1920, root.Platform?.View?.h || cv.height || 1080);
    return mode;
  };
  function setupGL() {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float render targets');
    const ri = gl.getExtension('WEBGL_debug_renderer_info'); soft = /swiftshader|llvmpipe|software/i.test(ri ? gl.getParameter(ri.UNMASKED_RENDERER_WEBGL) : ''); R.soft = soft;
    prog = {}; buf = {}; const P = (n, f, v) => (prog[n] = G.program(gl, v || G.VS, f, n));
    P('vis', VIS); P('light', LIGHT); P('dew', DEWF, DEWV); P('down', DOWN); P('up', UP); P('post', POST); P('resolve', G.resolveFS);
    quad = gl.createVertexArray(); gl.bindVertexArray(quad); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    dewVAO = gl.createVertexArray(); gl.bindVertexArray(dewVAO); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    dewVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, dewVB); gl.bufferData(gl.ARRAY_BUFFER, dewArr.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null);
    buf.ov = G.tex(gl, 4, 4); buf.un = G.tex(gl, 4, 4); const one = { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, data: new Float32Array([99]) }; buf.geoL = G.tex(gl, 1, 1, one); buf.geoW = G.tex(gl, 1, 1, one);
  }
  R.resize = function (w, h) {
    w = Math.max(320, w | 0); h = Math.max(180, h | 0); if (!cv) { W = w; H = h; return; } if (w === W && h === H && buf.hdr && cv.width === w) return;
    if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; ov.width = w; ov.height = h; W = w; H = h; if (gl && !lost) { sizeGL(); if (gar && (gar.w !== w || gar.h !== h)) regen = performance.now() + 250; } MW.Scenes?.reset();
  };
  function sizeGL() {
    for (const k of ['hdr', 'vis', 'b0', 'b1', 'b2', 'b3', 'b4', 'b5']) if (buf[k]) { buf[k].free(); buf[k] = null; }
    const r11 = { internal: gl.R11F_G11F_B10F, format: gl.RGB, type: gl.HALF_FLOAT }; buf.hdr = G.fbo(gl, W, H, [r11]); buf.vis = G.fbo(gl, W >> 1, H >> 1, [{}, {}, {}, {}]);
    let w = W, h = H; for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); buf['b' + i] = G.fbo(gl, w, h, [r11]); }
  }
  const use = (n) => { const p = prog[n]; gl.useProgram(p.p); return p.u; };
  const bind = (u, unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); if (u) gl.uniform1i(u, unit); };
  const target = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.f : null); gl.viewport(0, 0, f ? f.w : w, f ? f.h : h); };
  const full = () => { gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  R._gl = () => ({ gl, G, use, bind, target, full, quad, prog, buf, W, H, soft });

  /* ---------------------------------------------------------------- garden */
  R.loadGarden = function (S) {
    lastS = S; if (!mode) return 0; const lay = R.layout(S), theme = S.maze.theme, t0 = performance.now(), field = G.field(S, lay), old = gar;
    gar = { S, src: S.maze.rows, lay, theme, look: MW.Looks[theme] || MW.Looks.hedge, dim: [S.maze.w, S.maze.h], w: W, h: H, id: S.garden, field };
    if (gl && !lost) { if (old?.tex) for (const t of old.tex) gl.deleteTexture(t); if (!soft) MW.Scenes?.reset(); paint(); /* the title's textures go while a garden is open */ } else { gar.key = theme; loadBaked(gar.key); }
    MW.FX?.load?.(S, gar, field); MW.Sprites?.load?.(S, gar); R.loadMs = performance.now() - t0; return R.loadMs;
  };
  function paint() { // material pass, in strips so a slow GPU never trips the watchdog
    const g = gar, k = !soft && W * H <= 2560 * 1440 ? 2 : 1, w = W * k, h = H * k; g.w = W; g.h = H;
    const ft = G.tex(gl, g.field.w, g.field.h, { internal: gl.RG16F, format: gl.RG, type: gl.FLOAT, data: g.field.data });
    const key = 'mat_' + g.theme; if (!prog[key]) prog[key] = G.program(gl, G.VS, G.materialFS(g.theme), key);
    const raw = G.fbo(gl, w, h, [{}, { internal: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT }, {}]); target(raw); gl.disable(gl.BLEND); let u = use(key); bind(u.uField, 0, ft); gl.uniform4f(u.uLay, g.lay.x, g.lay.y, g.lay.tile, 0); if (u.uDim) gl.uniform2f(u.uDim, ...g.dim);
    gl.enable(gl.SCISSOR_TEST); const n = 12; for (let i = 0; i < n; i++) { gl.scissor(0, Math.floor((h * i) / n), w, Math.ceil(h / n) + 1); full(); gl.flush(); } gl.disable(gl.SCISSOR_TEST);
    const out = G.fbo(gl, W, H, [{}, {}, {}]); target(out); u = use('resolve'); bind(u.uA, 0, raw.t[0]); bind(u.uH, 1, raw.t[1]); bind(u.uE, 2, raw.t[2]); gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform3f(u.uDir, ...g.look.dir); gl.uniform1f(u.uTile, (g.lay.tile * W) / VW); full();
    raw.free(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(out.f); g.tex = [...out.t, ft]; g.alb = out.t[0]; g.nor = out.t[1]; g.emi = out.t[2]; g.ft = ft;
  }
  function loadBaked(key) { if (baked[key]) return; const im = new Image(); baked[key] = im; im.onerror = () => { im.bad = true; }; im.src = (R.assetBase || '') + 'assets/baked/' + key + '.jpg'; }

  R.event = function (e, S) { if (!gar) return; try { MW.FX?.event?.(e, S, gar); } catch (err) { if (!R._warned) { R._warned = 1; console.warn('fx', err); } } };

  /* ---------------------------------------------------------------- frame */
  R.draw = function (S, alpha = 1, dt = 1 / 60, now = 0, opt = {}) {
    if (lost || !mode) return; const scene = opt.scene || (S ? 'play' : 'title');
    if (scene !== 'play' || !S) { MW.Scenes?.draw?.({ scene, dt, now, reduced: !!opt.reduced, bare: !!opt.bare, mode, W, H, ox, ov, c2, R }); return; }
    if (!gar || gar.src !== S.maze.rows) R.loadGarden(S); gar.S = S; lastS = S;
    if (regen && performance.now() > regen) { regen = 0; if (gl) { for (const t of gar.tex || []) gl.deleteTexture(t); paint(); } }
    const fx = MW.FX, lay = gar.lay, V = fx.frame(S, alpha, dt, now, gar, !!opt.reduced, opt.shake !== false); // V: interpolated positions, lights, waves, shake...
    if (mode === '2d') return draw2D(S, V, now);
    ox.setTransform(1, 0, 0, 1, 0, 0); ox.clearRect(0, 0, W, H); ox.setTransform((W / VW) * lay.tile, 0, 0, (H / VH) * lay.tile, (lay.x * W) / VW, (lay.y * H) / VH);
    fx.drawUnder(ox, S, V, now, gar); MW.Sprites.draw(ox, S, V, now, gar); fx.drawOver(ox, S, V, now, gar);
    if (opt.bare) { ox.setTransform(1, 0, 0, 1, 0, 0); ox.clearRect(0, 0, W, H); V.lights = []; V.dim = 1; V.geoL = null; V.bloom = 0; V.vig = 0.5; V.wave = V.wave2 = [0, 1, 0]; } // background only: tests/bake.mjs photographs it for the Canvas2D fallback
    const underOn = !opt.bare && gar.theme === 'koi' || gar.theme === 'orrery'; if (underOn) { ux.setTransform(1, 0, 0, 1, 0, 0); ux.clearRect(0, 0, 960, 540); ux.setTransform(lay.tile / 2, 0, 0, lay.tile / 2, lay.x / 2, lay.y / 2); fx.ambientUnder(ux, S, V, now, gar); }
    drawGL(S, V, now, underOn);
  };
  function up(tex, src) { gl.activeTexture(gl.TEXTURE0 + 12); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
  function geoUp(tex, S, d) { gl.activeTexture(gl.TEXTURE0 + 12); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, S.maze.w, S.maze.h, 0, gl.RED, gl.FLOAT, d); }
  R.uploadOverlay = () => up(buf.ov, ov);
  const LA = new Float32Array(NL * 4), CA = new Float32Array(NL * 3);
  function drawGL(S, V, now, underOn) {
    const g = gar, L = g.look, n = Math.min(NL, V.lights.length); for (let i = 0; i < n; i++) { const l = V.lights[i]; LA.set([l.x, l.y, l.r, l.i], i * 4); CA.set(l.c, i * 3); }
    gl.disable(gl.BLEND); up(buf.ov, ov); if (underOn) up(buf.un, un); if (V.geoL) geoUp(buf.geoL, S, V.geoL); if (V.geoWNew) { geoUp(buf.geoW, S, V.geoW); V.geoWNew = false; }
    target(buf.vis); let u = use('vis'); bind(u.uField, 0, g.ft); gl.uniform4f(u.uLay, g.lay.x, g.lay.y, g.lay.tile, 0); gl.uniform4fv(u.uL, LA); gl.uniform1i(u.uLN, n); full();
    target(buf.hdr); u = use('light'); bind(u.uAlb, 0, g.alb); bind(u.uNor, 1, g.nor); bind(u.uEmi, 2, g.emi); bind(u.uField, 3, g.ft); bind(u.uUnder, 4, buf.un); bind(u.uGeoL, 5, buf.geoL); bind(u.uGeoW, 6, buf.geoW); for (let i = 0; i < 4; i++) bind(u['uV' + i], 7 + i, buf.vis.t[i]);
    gl.uniform4f(u.uLay, g.lay.x, g.lay.y, g.lay.tile, 0); gl.uniform2f(u.uDim, ...g.dim); gl.uniform4fv(u.uL, LA); gl.uniform3fv(u.uC, CA); gl.uniform1i(u.uLN, n); gl.uniform1i(u.uTheme, L.amb2); gl.uniform1f(u.uT, now % 3600);
    gl.uniform3f(u.uAmb, ...L.amb); gl.uniform3f(u.uMoon, ...L.moon); gl.uniform3f(u.uDir, ...L.dir); gl.uniform3f(u.uHaze, ...L.haze); gl.uniform1f(u.uFloor, L.floor); gl.uniform1f(u.uHz, L.hz); gl.uniform1f(u.uBloom, V.bloom); gl.uniform1f(u.uClear, V.clear); gl.uniform1f(u.uDim2, V.dim);
    gl.uniform4f(u.uWave, ...V.wave, 0); gl.uniform3f(u.uWCol, ...V.waveCol); gl.uniform4f(u.uWave2, ...V.wave2, 0); gl.uniform3f(u.uWCol2, ...V.waveCol2); full();
    let k = 0; const mw = S.maze.w, D = V.lights.length ? S.dew : []; for (let i = 0; i < D.length && k < 700; i++) if (D[i] === 1) { const o = k++ * 4; dewArr[o] = i % mw; dewArr[o + 1] = (i / mw) | 0; dewArr[o + 2] = V.dewGlow; dewArr[o + 3] = ((i * 7919) % 997) / 997; }
    if (k) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = use('dew'); gl.bindVertexArray(dewVAO); gl.bindBuffer(gl.ARRAY_BUFFER, dewVB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dewArr.subarray(0, k * 4)); gl.uniform4f(u.uLay, g.lay.x, g.lay.y, g.lay.tile, 0); gl.uniform3f(u.uPlayer, V.px, V.py, 0); gl.uniform1f(u.uT, now % 3600); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); gl.disable(gl.BLEND); }
    R.finish(V, L.grade, now);
  }
  R.finish = function (V, grade, now) { // bloom + post; also used by the title and ending scenes
    let u = use('down'), src = buf.hdr.t[0], sw = W, sh = H; bind(u.uO, 1, buf.ov); for (let i = 0; i < 6; i++) { const b = buf['b' + i]; target(b); bind(u.uS, 0, src); gl.uniform2f(u.uPx, 0.5 / sw, 0.5 / sh); gl.uniform1f(u.uFirst, i ? 0 : 1); full(); src = b.t[0]; sw = b.w; sh = b.h; }
    u = use('up'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = 5; i > 0; i--) { const b = buf['b' + i], d = buf['b' + (i - 1)]; target(d); bind(u.uS, 0, b.t[0]); gl.uniform2f(u.uPx, 1 / b.w, 1 / b.h); gl.uniform1f(u.uK, 0.8); full(); } gl.disable(gl.BLEND);
    target(null, W, H); u = use('post'); bind(u.uS, 0, buf.hdr.t[0]); bind(u.uB, 1, buf.b0.t[0]); bind(u.uO, 2, buf.ov); gl.uniform2f(u.uShake, V.shake[0], V.shake[1]); gl.uniform3f(u.uGrade, ...grade); gl.uniform3f(u.uFlash, ...V.flash); gl.uniform1f(u.uFlashA, V.flashA); gl.uniform1f(u.uT, now % 60); gl.uniform1f(u.uVig, V.vig); gl.uniform1f(u.uSat, V.sat); gl.uniform1f(u.uDeath, V.death); gl.uniform1f(u.uBloomK, V.bloomK ?? 0.42); gl.uniform3f(u.uRip, ...V.rip); gl.uniform3f(u.uIris, ...V.iris); full();
  };

  /* ---------------------------------------------------------------- Canvas2D fallback: pictures baked from the GL path (tests/art.html?bake) */
  let dewSpr = null; const simple = {};
  function simpleBack(g) { // when no baked picture fits: painted directly, plain but readable
    if (simple.src === g.src) return simple.c; const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d'), im = x.createImageData(960, 540), f = g.field.data;
    const pal = { hedge: [[84, 84, 92], [20, 52, 30], [10, 22, 24]], glass: [[128, 84, 62], [24, 62, 52], [14, 26, 26]], koi: [[104, 122, 126], [10, 48, 60], [4, 22, 34]], root: [[120, 88, 60], [44, 28, 22], [18, 12, 12]], orrery: [[36, 46, 82], [138, 98, 44], [10, 14, 34]], moonwell: [[38, 40, 80], [156, 162, 186], [12, 14, 34]] }[g.theme] || [[90, 90, 100], [30, 40, 60], [10, 14, 30]];
    for (let i = 0; i < f.length / 2; i++) { const w = f[i * 2], o = f[i * 2 + 1], c0 = o > 0 ? pal[2] : w > 0 ? pal[1] : pal[0], s = Math.sin(i * 12.9898) * 43758.5, nz = 0.82 + 0.36 * (s - Math.floor(s)), sh = w > 0 && w < 0.12 ? 1.5 : w < 0 && w > -0.12 ? 0.62 : 1; for (let k = 0; k < 3; k++) im.data[i * 4 + k] = c0[k] * nz * sh; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); simple.src = g.src; return (simple.c = c); }
  R.hash = (S) => { let h = 7; for (let r = 0; r < S.maze.h; r++) for (let c = 0; c < S.maze.w; c++) h = (h * 31 + (S.wall(c, r) ? 1 : 2)) | 0; return h >>> 0; }; // baked pictures only fit the maze they were made from
  function draw2D(S, V, now) {
    const g = gar, lay = g.lay, im = baked[g.key]; g.hash = g.hash || R.hash(S); const ok = im && im.complete && !im.bad && im.naturalWidth && MW.BAKED?.[g.key] === g.hash, x = c2; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.drawImage(ok ? im : simpleBack(g), 0, 0, W, H); const sx = V.shake[0] * W, sy = V.shake[1] * H;
    x.setTransform((W / VW) * lay.tile, 0, 0, (H / VH) * lay.tile, (lay.x * W) / VW + sx, (lay.y * H) / VH + sy);
    x.globalCompositeOperation = 'lighter'; for (const l of V.lights) { const r = l.r * 0.8; x.globalAlpha = Math.min(0.5, l.i * 0.2); x.drawImage(MW.Sprites.glow(l.hex || '#ffffff'), l.x - r, l.y - r, r * 2, r * 2); } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (V.dim < 0.98) { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1 - V.dim; x.fillStyle = '#050816'; x.fillRect(0, 0, W, H); x.restore(); }
    if (!dewSpr) { dewSpr = document.createElement('canvas'); dewSpr.width = dewSpr.height = 64; const d = dewSpr.getContext('2d'); let q = d.createRadialGradient(32, 32, 2, 32, 32, 30); q.addColorStop(0, 'rgba(150,205,255,.55)'); q.addColorStop(1, 'rgba(150,205,255,0)'); d.fillStyle = q; d.fillRect(0, 0, 64, 64); d.fillStyle = 'rgba(4,6,20,.8)'; d.beginPath(); d.arc(33, 34, 15, 0, 7); d.fill(); q = d.createRadialGradient(27, 26, 1, 32, 32, 12); q.addColorStop(0, '#fff'); q.addColorStop(0.5, '#d5ecff'); q.addColorStop(1, '#7db8ee'); d.fillStyle = q; d.beginPath(); d.arc(32, 32, 11.5, 0, 7); d.fill(); }
    const D = S.dew, mw = S.maze.w; for (let i = 0; i < D.length; i++) if (D[i] === 1) x.drawImage(dewSpr, (i % mw) - 0.36, ((i / mw) | 0) - 0.36, 0.72, 0.72);
    MW.FX.drawUnder(x, S, V, now, g); MW.Sprites.draw(x, S, V, now, g); MW.FX.drawOver(x, S, V, now, g);
    if (V.flashA > 0.01) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = V.flashA; x.fillStyle = '#eaf0ff'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
  }
})(window);
