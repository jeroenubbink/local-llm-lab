/* Mothwane renderer 2/6: garden materials, painted once on the GPU into albedo / height / emissive textures.
   Every theme implements  void material(vec2 p, float w, float o, inout Mat m)
     p = position in tiles (cell centres on integers), w = signed distance to the wall surface (+ inside), o = + outside the silhouette. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {}), G = MW.GLX;

  const COMMON = `
  struct Mat{ vec3 a; float h; vec3 e; float g; float k; }; // albedo (linear), height (tiles), emissive, gloss, animated mask
  uniform sampler2D uField; uniform vec4 uLay; uniform vec2 uDim; uniform float uSeed;
  vec2 fld(vec2 p){ return texture(uField,(p*uLay.z+uLay.xy)/vec2(1920.,1080.)).xy; }
  // One layer of leaves/petals/scales. sc = cells per tile, r = half length in cells, asp = width/length, dens 0..1.
  // Only where the wall distance at the leaf's own centre lies in [w0,w1] (so leaves overhang edges), outside only if o0<o<o1.
  // -> x order (-1 none), y along -1..1, z across -1..1, w id
  vec4 leaf(vec2 p,float sc,float r,float asp,float dens,vec2 wr,vec2 or,float seed,out vec2 dir){
    vec2 q=p*sc,i=floor(q); vec4 b=vec4(-1.); dir=vec2(1,0);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=i+vec2(x,y); vec3 k=h23(g+seed*13.7); if(h21(g*1.37+seed*7.1)>dens) continue;
      vec2 c=g+.5+(k.xy-.5)*.95; vec2 f=fld(c/sc); if(f.x<wr.x||f.x>wr.y||f.y<or.x||f.y>or.y) continue;
      float an=k.z*6.2832,L=r*(.72+.5*fract(k.x*7.31)); vec2 u=vec2(cos(an),sin(an)),d=q-c; float al=dot(d,u)/L; if(abs(al)>=1.) continue;
      float ac=(d.x*-u.y+d.y*u.x)/(L*asp*pow(1.-al*al,.75)*(1.-.28*al)); if(abs(ac)>=1.) continue;
      float z=h21(g*2.11+seed*3.3); if(z>b.x){ b=vec4(z,al,ac,h21(g+seed*31.)); dir=u; } }
    return b; }
  // round things (pads, caps, pebbles, blossoms): x order (-1 none), y radius 0..1, z angle, w id ; c = centre (tiles)
  vec4 disc(vec2 p,float sc,float r0,float r1,float dens,vec2 wr,vec2 or,float seed,out vec2 ctr){
    vec2 q=p*sc,i=floor(q); vec4 b=vec4(-1.); ctr=vec2(0);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=i+vec2(x,y); vec3 k=h23(g+seed*11.9); if(h21(g*1.71+seed*5.3)>dens) continue;
      float r=mix(r0,r1,k.z); vec2 c=g+.5+(k.xy-.5)*(1.-min(.9,r)); vec2 f=fld(c/sc); if(f.x<wr.x+r/sc||f.x>wr.y||f.y<or.x||f.y>or.y) continue;
      vec2 d=q-c; float l=length(d)/r; if(l>=1.) continue; float z=h21(g*2.31+seed*3.7); if(z>b.x){ b=vec4(z,l,atan(d.y,d.x),h21(g+seed*17.)); ctr=c/sc; } }
    return b; }
  const vec2 ANY=vec2(-99.,99.);
  vec3 hue(vec3 a,vec3 b,vec3 c,float t){ return t<.5?mix(a,b,t*2.):mix(b,c,t*2.-1.); }
  float line(float x,float w){ return 1.-smoothstep(w*.5,w,abs(x)); }
  void blossom(vec2 p,float sc,float dens,vec2 wr,vec2 or,float seed,vec3 c0,vec3 c1,float n,float glow,inout Mat m,float base){
    vec2 ct; vec4 d=disc(p,sc,.26,.42,dens,wr,or,seed,ct); if(d.x<0.) return; float pet=.62+.38*abs(cos((d.z+d.w*6.)*n*.5)); if(d.y>pet) return;
    float r=d.y/pet; vec3 c=mix(c1,c0,smoothstep(.1,.75,r)); c*=.72+.4*r+.15*cos((d.z+d.w*6.)*n); if(d.y<.2) c=vec3(.95,.62,.12); m.a=c; m.h=base+.10*(1.-r*r)+.04*r; m.e=c*glow; m.g=.25; }
  `;

  /* ------------------------------------------------------------ 1 Hedge Court */
  const HEDGE = `
  void foliage(vec2 p,vec2 wr,vec2 or,float base,float sc,vec3 dk,vec3 md,vec3 lt,inout Mat m){ vec2 u;
    for(int i=0;i<4;i++){ float fi=float(i); vec4 l=leaf(p,sc*(1.-fi*.09),.62,.52,.9,wr+vec2(.02*fi,0.),or,3.+fi*4.7,u);
      if(l.x<0.) continue; float t=fi/3.; float bend=1.-l.z*l.z; float rib=line(l.z,.16)*(1.-abs(l.y)); float n=vn(p*2.1+fi)*.5+l.w*.5;
      vec3 c=hue(dk,md,lt,clamp(n*.8+t*.35,0.,1.)); c*=.52+.62*bend*(.55+.45*t); c+=rib*lt*.22; c*=.55+.5*t; m.a=c; m.h=base+t*.12+bend*.05+l.x*.045-.04*abs(l.y); m.g=.35; } }
  void material(vec2 p,float w,float o,inout Mat m){
    vec2 ct,u; vec2 wp=p+.05*(vec2(fbm3(p*3.),fbm3(p*3.+9.))-.5);
    // floor: raked gravel, the rake follows the hedges
    float rake=sin(w*46.+fbm3(p*1.7)*2.2); vec4 g1=cell(p*11.,.95),g2=cell(p*19.+3.,.95);
    vec3 grav=hue(vec3(.135,.135,.165),vec3(.235,.225,.235),vec3(.38,.35,.31),g1.z*.6+g2.z*.4); grav*=.70+.46*smoothstep(.02,.38,g1.y); grav*=.90+.13*rake; grav*=.80+.42*fbm(p*.9);
    m.a=grav; m.h=.03*smoothstep(.55,.1,g1.x)+.016*rake+.01*g2.w; m.g=.18;
    vec4 pb=disc(p,3.1,.10,.21,.16,vec2(-9.,-.12),ANY,8.,ct); if(pb.x>0.){ m.a=mix(vec3(.30,.31,.36),vec3(.58,.56,.55),pb.w)*(.65+.45*(1.-pb.y*pb.y))*(.8+.4*vn(p*22.)); m.h=.07*sqrt(1.-pb.y*pb.y)+.01; m.g=.4; }
    float moss=smoothstep(-.24,-.02,w+.22*(fbm(p*4.)-.5)); vec3 mc=mix(vec3(.055,.125,.055),vec3(.14,.24,.09),fbm(p*9.))*(.7+.6*vn(p*34.)); m.a=mix(m.a,mc,moss*.92); m.h+=moss*(.03+.04*vn(p*21.));
    vec4 fl=leaf(p,2.7,.30,.5,.22,vec2(-9.,-.05),ANY,51.,u); if(fl.x>0.){ m.a=mix(vec3(.36,.20,.07),vec3(.30,.33,.11),fl.w)*(.6+.5*(1.-fl.z*fl.z)); m.h=.05+.03*(1.-fl.z*fl.z); }
    if(w>-.06){ // yew hedge: dark core, four layers of leaves that spill over the edge, blossom
      float dome=smoothstep(-.05,.26,w)*.42+.06*fbm(p*2.3); if(w>.0){ m.a=vec3(.010,.022,.014); m.h=dome*.8; m.g=.1; m.e=vec3(0); }
      foliage(p,vec2(.015,99.),ANY,dome,5.2,vec3(.012,.050,.034),vec3(.028,.112,.050),vec3(.105,.225,.075),m);
      float sunny=fbm(p*.7+4.); blossom(p,2.3,.10+.42*smoothstep(.5,.75,sunny),vec2(.08,99.),vec2(-99.,.12),2.,vec3(.86,.86,.95),vec3(.70,.52,.66),5.,.10,m,dome+.13);
    }
    if(o>-.05){ // the park around it: mown lawn, beds, dark tree crowns
      float st=smoothstep(-.12,.12,sin((p.x*.8+p.y*.45)*2.1)); float bl=vn(vec2(p.x*46.,p.y*15.))*.6+vn(p*37.)*.4; vec3 lawn=mix(vec3(.018,.050,.034),vec3(.036,.088,.046),st)*(.55+.9*bl); lawn*=.6+.75*fbm(p*.55);
      float path=fbm3(p*.45+3.); float edge=smoothstep(.0,.35,o); vec3 a=lawn; float h=.05+.05*bl; vec3 e=vec3(0); m.g=.12;
      if(edge>.02){ m.a=mix(m.a,a,edge); m.h=mix(m.h,h,edge); m.e=e; }
      vec2 cc; vec4 tr=disc(p,.40,.30,.48,.62,vec2(-99.,99.),vec2(1.15,99.),23.,cc); if(tr.x>0.&&o>.5){ float rr=tr.y+.13*(vn(p*3.4)-.5)+.05*sin(tr.z*9.); if(rr<.96){ float dm=sqrt(max(0.,1.-rr*rr)); m.a=vec3(.006,.013,.014); m.h=.3+dm*.7;
        foliage(p,vec2(-99.,99.),vec2(.3,99.),.3+dm*.8,3.6,vec3(.008,.026,.028),mix(vec3(.018,.066,.050),vec3(.052,.058,.040),step(.72,tr.w)),mix(vec3(.05,.13,.08),vec3(.13,.10,.06),step(.72,tr.w)),m); m.a*=.35+.75*dm; } }
      else if(o>.25) blossom(p,3.1,.30*smoothstep(.52,.7,fbm(p*.8+7.)),ANY,vec2(.25,9.),5.,vec3(.42,.46,.80),vec3(.70,.62,.95),5.,.05,m,.1);
    } }`;

  /* ------------------------------------------------------------ 2 The Glasshouse */
  const GLASS = `
  vec3 tilePat(vec2 q,vec2 id,out float rel){ // encaustic tile, q in -.5...5
    vec2 a=abs(q); float r=length(q),oct=max(max(a.x,a.y),(a.x+a.y)*.72); float an=atan(q.y,q.x),star=r*(1.+.32*cos(an*8.)); float kind=mod(id.x+id.y,2.); rel=0.;
    vec3 terra=vec3(.43,.165,.095),cream=vec3(.50,.415,.30),teal=vec3(.045,.17,.18),ink=vec3(.10,.075,.075),och=vec3(.52,.33,.10);
    if(kind<.5){ vec3 c=terra; if(oct>.43) c=cream; if(a.x+a.y>.80) c=teal; float s=smoothstep(.30,.285,star); c=mix(c,cream,s); c=mix(c,teal,smoothstep(.17,.16,r)); c=mix(c,och,smoothstep(.075,.065,r)); rel=line(oct-.43,.016)+line(star-.29,.014); return c; }
    vec3 c=cream; float ring=length(a-.5); c=mix(c,terra,smoothstep(.345,.335,ring)); c=mix(c,cream,smoothstep(.27,.26,ring)); c=mix(c,teal,smoothstep(.15,.14,ring)); float dq=max(abs(q.x+q.y),abs(q.x-q.y)); c=mix(c,ink,smoothstep(.20,.19,dq)); c=mix(c,och,smoothstep(.11,.10,dq)); rel=line(ring-.34,.014)+line(dq-.2,.014); return c; }
  void fern(vec2 p,vec2 wr,vec2 or,float sc,float base,float br,inout Mat m){ vec2 u; for(int i=0;i<3;i++){ float fi=float(i); vec4 l=leaf(p,sc*(1.-.13*fi),.86,.44,.85,wr,or,61.+fi*3.,u); if(l.x<0.) continue;
      float rib=line(l.z,.10),vein=.5+.5*sin((l.y*2.+abs(l.z)*1.4)*17.); float cut=step(.80,abs(l.z))*step(.5,vein); if(cut>.5) continue; vec3 c=hue(vec3(.018,.085,.050),vec3(.050,.20,.075),vec3(.20,.34,.10),l.w*.8+.12*fi); c*=.45+.40*vein*(.4+.6*abs(l.z))+.55*(1.-abs(l.z)); c+=rib*vec3(.10,.17,.07); m.a=c*br*(.62+.2*fi); m.h=base+.05*fi+.06*(1.-l.z*l.z); m.g=.55; } }
  void material(vec2 p,float w,float o,inout Mat m){
    vec2 q=p*2.+.5,id=floor(q),f=fract(q)-.5; float rel; vec3 k=h23(id); vec3 c=tilePat(f,id,rel); float wear=fbm(p*2.3+k.x*3.); c*=.62+.42*k.y*.5+.38*wear; c=mix(c,vec3(.30,.27,.23),.42*smoothstep(.52,.75,fbm(p*5.)));
    vec2 af=abs(f); float gr=max(af.x,af.y); float grout=smoothstep(.462,.485,gr); float crack=line(cell(p*1.7+k.z*.3,.9).y,.022)*step(.84,k.z); c=mix(c,vec3(.050,.052,.048),max(grout,crack*.8)); m.a=c*1.02; m.h=.05+.012*k.x-.035*grout-.02*crack-.006*rel; 
    float wet=smoothstep(.55,.70,fbm(p*.9+8.)); m.g=mix(.42,.95,wet); m.a*=1.-.28*wet;
    float alg=smoothstep(-.17,.0,w+.2*(fbm(p*5.)-.5)); m.a=mix(m.a,vec3(.050,.105,.045)*(.6+.8*vn(p*28.)),alg*.8);
    if(w>0.){ // glass over ferns, in painted iron
      m.a=vec3(.008,.024,.018); m.h=.26; m.g=.5; m.e=vec3(0); fern(p,vec2(-.1,99.),ANY,2.5,.26,.50,m);
      float lit=smoothstep(.46,.75,fbm3(p*.33+12.)); m.e=m.a*vec3(.95,.80,.35)*lit*.85; m.h=.40; // panes are flat: the relief of the ferns is only painted
      vec2 g=abs(fract(p+.5)-.5),gd=.5-g; float mull=min(gd.x,gd.y); float diag=abs(fract((p.x+p.y)*.5)-.5); float ir=max(smoothstep(.135,.115,w),smoothstep(.055,.040,mull)*step(.02,w));
      float streak=smoothstep(.55,.9,sin((p.x*.9-p.y*1.3)*1.9+vn(p*.6)*3.))*.5+.5*smoothstep(.72,.95,sin((p.x*.9-p.y*1.3)*5.3+1.)); m.a+=vec3(.10,.17,.17)*streak*(.55+.3*vn(p*3.)); float dro=disc(p,9.,.12,.34,.30,vec2(.1,99.),ANY,44.,q).y; if(dro>0.){ m.h+=.02*(1.-dro*dro); m.a+=vec3(.08,.11,.11)*(1.-dro); } m.g=.98; m.k=.35;
      if(ir>.02){ float paint=fbm(p*7.); vec3 iron=mix(vec3(.105,.150,.140),vec3(.235,.290,.255),paint)*(.75+.5*vn(p*31.)); iron=mix(iron,vec3(.26,.115,.045)*(.5+vn(p*24.)),smoothstep(.60,.74,fbm(p*4.3+2.))*.85); float prof=w<.135?1.-pow(abs(w-.0675)/.0675,2.):1.-pow(mull/.055,2.);
        m.a=mix(m.a,iron,ir); m.e*=1.-ir; m.h=mix(m.h,.42+.10*sqrt(max(prof,0.)),ir); m.g=mix(m.g,.62,ir); m.k*=1.-ir; vec2 rq=fract(p*4.)-.5; if(w<.12&&length(rq)<.17){ m.h+=.035; m.a=iron*1.7; } }
    }
    if(o>-.05){ vec4 cb=cell(p*2.4,.75); vec3 a=mix(vec3(.050,.066,.070),vec3(.115,.128,.120),cb.z)*(.55+.6*smoothstep(.03,.28,cb.y))*(.7+.6*fbm(p*3.)); float bed=smoothstep(.45,.75,fbm(p*.5+2.)+.18*smoothstep(1.,4.,o)); float ed=smoothstep(0.,.12,o); m.a=mix(m.a,a,ed); m.h=mix(m.h,.05+.07*smoothstep(0.,.3,cb.y),ed); m.g=mix(m.g,.8,ed); m.e*=1.-ed; m.k*=1.-ed;
      if(o>.16){ Mat t=m; t.a=vec3(.006,.020,.016); fern(p,ANY,vec2(.45,99.),1.15,.2,.60,t); fern(p*1.,ANY,vec2(.9,99.),.62,.34,.52,t); float use=step(.42,bed); if(use>.5){ m=t; } } } }`;

  /* ------------------------------------------------------------ 3 Koi Mirror */
  const KOI = `
  void pads(vec2 p,vec2 wr,vec2 or,float sc,float dens,float seed,inout Mat m){ vec2 ct; vec4 d=disc(p,sc,.20,.47,dens,wr,or,seed,ct); if(d.x<0.) return; float an=mod(d.z+d.w*6.2832,6.2832); if(an<.42&&d.y>.12) return; if(d.y>.95+.05*sin(an*7.)) return;
    float vein=pow(abs(cos(an*7.)),18.)*(1.-d.y*.5); vec3 c=mix(vec3(.050,.165,.080),vec3(.155,.285,.095),d.w)*(.62+.5*vn(p*9.)); c=mix(c,vec3(.30,.11,.10),smoothstep(.80,.97,d.y)*.8); c+=vein*vec3(.05,.09,.04); m.a=c; m.h=.10+.05*smoothstep(.75,1.,d.y)+.012*vein; m.g=.62; m.k=0.; m.e=vec3(0); }
  void material(vec2 p,float w,float o,inout Mat m){ vec2 ct;
    // floor: irregular wet slabs with moss in the joints
    vec2 q=p*1.35+.12*(vec2(vn(p*2.),vn(p*2.+5.))-.5); vec4 s=cell(q,.72); float joint=smoothstep(.085,.03,s.y); vec3 sl=hue(vec3(.185,.250,.275),vec3(.300,.355,.360),vec3(.41,.42,.385),s.z); float gr=fbm(p*6.+s.w*20.),vein=ridge(p*1.8+s.zw*30.);
    sl*=.62+.62*gr; sl+=.05*smoothstep(.72,.9,vein); sl*=.90+.18*vn(p*40.); m.a=sl; m.h=.07+.03*s.w*smoothstep(.02,.16,s.y)+.02*gr; m.g=.55+.4*smoothstep(.45,.65,fbm(p*.8+2.)); vec3 ms=mix(vec3(.030,.085,.055),vec3(.090,.170,.070),fbm(p*8.))*(.6+.8*vn(p*30.)); m.a=mix(m.a,ms,joint*.95); m.h=mix(m.h,.045,joint);
    float dmp=smoothstep(-.30,.0,w); m.a*=1.-.35*dmp; m.g=mix(m.g,.95,dmp);
    if(w>-.02){ float d=w-.16; // rim of rounded stones, then deep water
      if(w<.19){ vec4 r=cell(p*3.6,.55); float dome=smoothstep(0.,.35,r.y); vec3 c=mix(vec3(.30,.33,.33),vec3(.56,.55,.49),r.z)*(.55+.55*dome)*(.7+.6*fbm(p*9.)); c=mix(c,vec3(.075,.150,.070),smoothstep(.55,.7,fbm(p*3.+4.))*.7); float pf=1.-pow(abs(w-.085)/.105,2.); m.a=c; m.h=.12+.17*sqrt(max(pf,0.))*(.6+.4*dome); m.g=.5; m.k=0.; }
      if(w>.165){ float dp=smoothstep(.0,.65,d); vec3 bed=mix(vec3(.060,.135,.130),vec3(.120,.170,.130),fbm(p*3.))*(.6+.7*smoothstep(.05,.3,cell(p*4.2,.9).y)); m.a=mix(bed*.62,vec3(.004,.030,.044),.30+.62*dp); m.h=.0; m.g=1.; m.k=1.; m.e=vec3(0);
        pads(p,vec2(.06,99.),vec2(-99.,.4),1.25,.46,3.,m); pads(p+.37,vec2(.06,99.),vec2(-99.,.4),2.0,.24,9.,m); blossom(p,1.25,.085,vec2(.10,99.),vec2(-99.,.2),6.,vec3(.90,.52,.68),vec3(.98,.86,.90),8.,.20,m,.17); }
    }
    if(o>.0){ vec3 deep=mix(vec3(.003,.022,.036),vec3(.010,.052,.066),fbm(p*.6)); float e=smoothstep(0.,.5,o); m.a=mix(m.a,deep,e*m.k); pads(p,ANY,vec2(.2,99.),.62,.50,14.,m); pads(p+.6,ANY,vec2(.2,99.),1.1,.36,19.,m); blossom(p,.8,.16,ANY,vec2(.5,99.),21.,vec3(.80,.56,.80),vec3(.98,.90,.96),9.,.16,m,.18);
      vec2 u; vec4 l=leaf(p,.9,1.0,.045,.55*smoothstep(.5,.62,fbm(p*.35+6.)),ANY,vec2(1.3,99.),33.,u); if(l.x>0.){ m.a=mix(vec3(.035,.11,.060),vec3(.13,.19,.08),l.w)*(.5+.5*(1.-l.z*l.z)); m.h=.3; m.k=0.; } } }`;

  /* ------------------------------------------------------------ 4 Rootcellar */
  const ROOT = `
  float strands(vec2 p,float sc,float seed,out float id){ vec2 q=p*sc; q+=1.25*(vec2(fbm3(p*.8+seed),fbm3(p*.8+seed+31.))-.5)*sc*.62; float a=1e3; id=0.; float best=0.; // braided roots: distance to warped line families
    for(int i=0;i<3;i++){ float fi=float(i); vec2 r=rot(fi*1.05+seed)*q; float k=floor(r.y),y=fract(r.y)-.5; float th=.14+.24*h21(vec2(k,fi+seed)); y+=.2*sin(r.x*1.3+k*2.7); float v=1.-abs(y)/th; if(v>best&&h21(vec2(k*3.1,fi*5.+seed))>.34){ best=v; id=h21(vec2(k,fi*9.+seed)); } } return best; }
  void shroom(vec2 p,float sc,float dens,vec2 wr,vec2 or,float seed,vec3 cap,vec3 glow,float gi,float base,inout Mat m){ vec2 ct; vec4 d=disc(p,sc,.17,.43,dens,wr,or,seed,ct); if(d.x<0.) return; float r=d.y; vec3 c=mix(cap*1.15,cap*.55,r*r); float sp=step(.62,vn(vec2(d.z*2.6,r*4.)+d.w*50.))*step(r,.8); c=mix(c,vec3(.9,.85,.7),sp*.55); float gill=.5+.5*sin(d.z*22.); if(r>.86) c=glow*(.5+.5*gill);
    m.a=c; m.h=base+.30*sqrt(max(0.,1.-r*r)); m.g=.55; m.e=glow*gi*(.18+.95*smoothstep(.62,1.,r)*(.6+.4*gill))+glow*gi*.25*sp; m.k=0.; }
  void material(vec2 p,float w,float o,inout Mat m){ vec2 u,ct; float id;
    float n=fbm(p*2.2),fine=vn(p*31.)*.6+vn(p*57.)*.4; vec3 soil=hue(vec3(.215,.140,.085),vec3(.335,.225,.135),vec3(.445,.320,.195),n*.9+.1)*(.66+.55*fine); float trod=smoothstep(-.2,-.55,w); soil*=.80+.32*trod; m.a=soil; m.h=.03+.05*n+.02*fine; m.g=.15;
    vec4 pb=disc(p,4.3,.12,.30,.20,vec2(-9.,-.02),ANY,4.,ct); if(pb.x>0.){ m.a=mix(vec3(.21,.18,.17),vec3(.47,.41,.34),pb.w)*(.55+.55*(1.-pb.y*pb.y))*(.7+.6*vn(p*19.)); m.h=.10*sqrt(1.-pb.y*pb.y)+.03; }
    for(int i=0;i<2;i++){ vec4 l=leaf(p,2.1+.6*float(i),.40,.55,.26,vec2(-9.,.05),ANY,70.+float(i),u); if(l.x>0.){ float vn1=line(l.z,.12)+.5*line(fract((l.y+abs(l.z)*.5)*4.)-.5,.12); m.a=hue(vec3(.42,.135,.045),vec3(.55,.29,.07),vec3(.36,.30,.10),l.w)*(.58+.5*(1.-l.z*l.z))*(.75+.5*vn(p*15.))-vn1*.05; m.h=.07+.05*l.z*l.z; m.g=.25; } }
    if(w>-.10){ float e=w+.10*(fbm(p*3.2)-.5); float wall=smoothstep(-.02,.05,e); vec3 dk=mix(vec3(.022,.016,.019),vec3(.060,.040,.038),fbm(p*2.7))*(.55+.8*fine); float dome=smoothstep(-.03,.30,e)*.40; vec4 st=disc(p,1.9,.16,.36,.26,vec2(.02,99.),ANY,12.,ct); if(st.x>0.){ dk=mix(vec3(.115,.105,.105),vec3(.225,.195,.170),st.w)*(.5+.6*(1.-st.y*st.y))*(.7+.6*fbm(p*8.)); dome+=.10*sqrt(1.-st.y*st.y); }
      m.a=mix(m.a,dk,wall); m.h=mix(m.h,dome+.05*fbm(p*5.),wall); m.g=mix(m.g,.22,wall);
      float along=1.-abs(e-.09-.05*sin(p.x*2.3+p.y*1.9))/(.075+.035*vn(p*1.1)); float r1=strands(p,1.55,2.,id),r2=strands(p,2.9,7.,ct.x); float rr=max(max(r2*.72,r1)*smoothstep(.0,.07,e),along); if(rr>0.){ float bark=ridge(vec2(p.x*7.+p.y*2.,p.y*7.-p.x*2.)); vec3 c=mix(vec3(.070,.050,.046),vec3(.185,.128,.095),id*.6+.4*bark)*(.35+.80*sqrt(rr))*(.72+.45*bark); m.a=c; m.h=dome+.17*sqrt(rr)+.02*bark; m.g=.28; }
      float dampn=smoothstep(.48,.72,fbm(p*.62+3.)); shroom(p,2.0,.10+.40*dampn,vec2(-.02,99.),vec2(-99.,.3),5.,vec3(.10,.30,.34),vec3(.16,.95,.80),.75,dome+.12,m); shroom(p+.5,1.35,.13,vec2(-.02,99.),vec2(-99.,.3),15.,vec3(.62,.20,.07),vec3(1.,.50,.14),.62,dome+.14,m);
    }
    if(o>.0){ float y=p.y+.9*fbm(p*.35)*2.; float band=fbm(vec2(p.x*.35,y*1.9)); vec3 c=hue(vec3(.022,.014,.014),vec3(.056,.034,.026),vec3(.088,.060,.036),band)*(.6+.7*fine); vec4 st=disc(p,.85,.12,.42,.42,ANY,vec2(.2,99.),31.,ct); float h=.25+.1*band; if(st.x>0.){ float sp=length((p-ct)*.85); c=mix(vec3(.058,.052,.056),vec3(.118,.100,.092),st.w)*(.45+.65*(1.-st.y*st.y))*(.7+.6*fbm(p*6.)); h+=.18*sqrt(1.-st.y*st.y); if(st.w>.74){ float a2=atan(p.y-ct.y,p.x-ct.x),lr=log(max(st.y,.03)); float sw=sin((lr*4.6-a2)); c=mix(c,vec3(.27,.225,.165)*(.5+.6*smoothstep(-.6,.6,sw)),.9); h+=.05*sw; c*=.8+.25*sin(a2*26.+lr*9.); } }
      float r=strands(p,1.05,17.,id); if(r>0.){ c=mix(vec3(.070,.043,.030),vec3(.135,.088,.056),id)*(.35+.75*sqrt(r)); h+=.2*sqrt(r); } float my=line(cell(p*1.15+.5*fbm3(p*1.4),.95).y,.030)*smoothstep(.50,.66,fbm(p*.42+9.)); float ed=smoothstep(0.,.35,o); m.a=mix(m.a,c,ed); m.h=mix(m.h,h,ed); m.e=mix(m.e,vec3(.06,.42,.40)*my*.6,ed); shroom(p,.95,.16,ANY,vec2(.5,99.),41.,vec3(.10,.26,.34),vec3(.12,.80,.85),.5,h+.1,m); } }`;

  /* ------------------------------------------------------------ 5 The Orrery */
  const ORRERY = `
  vec2 ctrO(){ return (uDim-1.)*.5; }
  void material(vec2 p,float w,float o,inout Mat m){ vec2 c=ctrO(),d=p-c; float R=length(d),A=atan(d.y,d.x);
    // floor: night-blue marble, veins, thin brass inlay, constellations
    vec2 wp=p*.8+1.1*vec2(fbm(p*.7),fbm(p*.7+7.)); float v1=ridge(wp*1.5),v2=ridge(wp*3.7+4.); vec3 mb=mix(vec3(.030,.044,.098),vec3(.070,.100,.185),fbm(wp*1.6)); mb+=vec3(.20,.24,.33)*pow(smoothstep(.70,1.,v1),2.)*.75+vec3(.16,.13,.09)*pow(smoothstep(.76,1.,v2),2.)*.5; mb*=.86+.22*vn(p*40.);
    vec2 g=abs(fract(p+.5)-.5); float seam=smoothstep(.485,.497,max(g.x,g.y)); vec3 k=h23(floor(p+.5)); mb*=.80+.42*k.x; mb*=1.-.45*seam; m.a=mb*1.25; m.h=.05-.02*seam; m.g=.92;
    float inl=max(line(max(g.x,g.y)-.445,.012)*0.,line(w+.17,.028)); vec2 q=p*2.; vec4 st=disc(p,1.35,.07,.12,.34,vec2(-9.,-.25),ANY,6.,q); if(st.x>0.){ float s=st.y*(1.+.6*abs(sin(st.z*2.+st.w*3.)))*1.0; if(s<.95) inl=1.; }
    vec3 brass=mix(vec3(.56,.36,.12),vec3(.82,.60,.25),fbm(p*3.)); m.a=mix(m.a,brass*.72,inl); m.h+=.012*inl; m.g=mix(m.g,.8,inl);
    if(w>0.){ float brush=vn(vec2(R*52.,A*3.))*.5+vn(vec2(R*110.,A*7.))*.5; vec3 a=mix(vec3(.270,.150,.050),vec3(.510,.325,.115),.25+.5*fbm(p*1.4)+.35*(brush-.5)); float h=.44*smoothstep(0.,.10,w); // turned brass, engraved around the sun in the middle
      float ring=fract(R*1.0),eng=line(ring-.5,.05)+line(ring-.62,.028); float ticks=step(ring,.44)*step(.24,ring)*line(fract(A*max(6.,floor(R+.5)*14.)/6.2832)-.5,.13); float big=step(ring,.44)*step(.10,ring)*line(fract(A*max(1.,floor(R+.5)*2.8)/6.2832)-.5,.045); float cut=clamp(eng+ticks+big,0.,1.)*step(.15,w); a*=1.-.72*cut; h-=.045*cut;
      float bev=smoothstep(.15,.12,w); a=mix(a,vec3(.72,.50,.19)*(.8+.3*brush),bev*.8); h-=.05*smoothstep(.03,.0,abs(w-.15)-.004); float pat=smoothstep(.50,.68,fbm(p*1.9+5.)+.10*cut-.12*bev); vec3 ver=mix(vec3(.050,.215,.180),vec3(.165,.390,.315),fbm(p*8.))*(.7+.5*vn(p*33.)); a=mix(a,ver,pat*.82); m.a=a; m.h=h+.015*pat*vn(p*20.); m.g=mix(.86,.25,pat); m.k=0.;
      vec2 ct; vec4 rv=disc(p,2.2,.13,.20,.42,vec2(.16,99.),vec2(-99.,.0),9.,ct); if(rv.x>0.){ float dm=sqrt(1.-rv.y*rv.y); m.a=mix(vec3(.36,.22,.075),vec3(.78,.57,.24),dm); m.h=h+.09*dm; m.g=.9; vec2 sd=rot(rv.w*6.)*(p-ct); if(abs(sd.x)<.012) { m.a*=.25; m.h-=.03; } }
      vec4 jw=disc(p,.9,.10,.15,.16,vec2(.10,99.),vec2(-99.,.0),29.,ct); if(jw.x>0.){ float dm=sqrt(1.-jw.y*jw.y); vec3 jc=jw.w<.5?vec3(.10,.30,.80):vec3(.75,.12,.20); m.a=jw.y>.74?vec3(.80,.60,.25):jc*(.35+.6*dm); m.e=jw.y>.74?vec3(0):jc*.42*(1.-jw.y); m.h=h+.10*dm; m.g=1.; } }
    if(o>.0){ float ed=smoothstep(0.,.10,o); vec3 a=mix(vec3(.007,.012,.036),vec3(.018,.030,.075),fbm(p*.8))*(.8+.4*vn(p*30.)); vec3 au=vec3(.62,.43,.16); float gl=0.; float orb=line(fract(R*.42)-.5,.018*.42*2.4)+.6*line(fract(R*.42+.07)-.5,.007); gl+=orb*.75; float tk=step(fract(R*.42),.58)*step(.50,fract(R*.42))*line(fract(A*60./6.2832)-.5,.12); gl+=tk*.55; gl+=line(fract(A*12./6.2832)-.5,.010*3./max(R*.25,.6))*.32;
      vec2 ct; vec4 s=disc(p,1.7,.03,.17,.52,ANY,vec2(.3,99.),13.,ct); vec3 e=vec3(0); if(s.x>0.){ float an=s.z+s.w; float sp=s.y*(1.+1.8*pow(abs(sin(an*2.)),.7)); if(sp<1.){ gl=1.; e=vec3(.55,.62,.85)*(1.-sp)*.85; } } vec4 cc=cell(p*.62+3.,.85); gl+=line(cc.y,.012)*.30*step(.35,cc.z);
      m.a=mix(m.a,mix(a,au,clamp(gl,0.,1.)),ed); m.h=mix(m.h,.06+.02*gl,ed); m.g=mix(m.g,.72,ed); m.e=mix(m.e,e,ed); m.k=ed*.5; } }`;

  /* ------------------------------------------------------------ 6 Moonwell */
  const MOON = `
  void material(vec2 p,float w,float o,inout Mat m){ vec2 ct;
    // floor: dark glass, the sky below it; faint etched facets keep the corridor readable
    float n=fbm(p*.55+vec2(fbm3(p*.4),0.)); vec3 a=mix(vec3(.022,.026,.080),vec3(.066,.056,.158),n); a+=vec3(.03,.09,.13)*smoothstep(.5,.8,fbm(p*.4+9.)); vec4 f=cell(p*1.25,.8); float et=line(f.y,.035); a*=.85+.35*f.z; a+=vec3(.11,.14,.23)*et*.55; float fr=smoothstep(-.26,-.0,w+.24*(ridge(p*3.)-.6)); vec3 frost=vec3(.40,.50,.66)*(.35+.75*ridge(p*7.)); a=mix(a,frost,fr*.55); m.a=a; m.h=.05+.012*f.w-.02*et+.03*fr*ridge(p*9.); m.g=.97-.5*fr; m.k=1.-.8*fr; m.e=vec3(0);
    vec4 s=disc(p,3.3,.03,.13,.30,vec2(-9.,-.03),ANY,3.,ct); if(s.x>0.) m.e=mix(vec3(.50,.62,1.),vec3(1.,.86,.66),step(.7,s.w))*pow(1.-s.y,2.)*.62;
    if(w>0.){ vec2 q=p*.75+1.5*vec2(fbm(p*.55+2.),fbm(p*.55+13.)); float v=pow(smoothstep(.66,1.,ridge(q*1.25)),2.),v2=pow(smoothstep(.74,1.,ridge(q*3.1+5.)),2.); vec3 c=mix(vec3(.50,.53,.62),vec3(.74,.75,.80),fbm(q*2.)); c=mix(c,vec3(.150,.170,.260),v*.75); c=mix(c,vec3(.32,.35,.45),v2*.45); c*=.90+.14*vn(p*36.); float h=.46*smoothstep(0.,.13,w); // carved white marble
      float gr=line(w-.20,.022); c*=1.-.62*gr; h-=.05*gr; vec2 bl=p*vec2(.5,1.); bl.x+=.5*mod(floor(p.y+.5),2.); vec2 bg=abs(fract(bl+vec2(0.,.5))-.5); float jt=max(smoothstep(.488,.497,bg.x),smoothstep(.478,.492,bg.y)); c*=1.-.40*jt*step(.23,w); h-=.03*jt*step(.23,w); vec3 bid=h23(floor(bl+vec2(0.,.5))); c*=.80+.26*bid.x;
      float fz=smoothstep(.52,.75,fbm(p*1.7+3.)+.25*smoothstep(.2,.0,w)-.1); c=mix(c,vec3(.80,.88,1.)*(.55+.55*ridge(p*8.)),fz*.6); m.a=c*.98; m.h=h+.03*fz*ridge(p*8.); m.g=mix(.62,.30,fz); m.k=0.; m.e=vec3(.20,.34,.80)*pow(v,1.5)*.55;
      vec4 si=disc(p,1.05,.13,.22,.24,vec2(.05,99.),vec2(-99.,.0),8.,ct); if(si.x>0.){ vec2 d=p-ct; float cr=length(d-vec2(.045,-.02))/(.22*si.y/max(length(d),1e-3)*length(d)+1e-3); float r=si.y,r2=length(d*1.05/ (.17)+vec2(-.42,.10)); bool inC=r<.82&&r2>.70; if(r>.82&&r<.94||inC){ m.a=vec3(.72,.78,.95); m.h=h+.03; m.g=.95; m.e=inC?vec3(.42,.52,.86)*.55:vec3(0); } } }
    if(o>.0){ float cl=fbm(p*vec2(.22,.42)+vec2(fbm3(p*.3)*1.5,0.)); vec3 sky=mix(vec3(.006,.009,.030),vec3(.026,.028,.080),smoothstep(-4.,24.,p.y)); vec3 cd=mix(vec3(.030,.036,.090),vec3(.150,.165,.270),smoothstep(.5,.85,cl)); float cm=smoothstep(.46,.72,cl); vec3 c=mix(sky,cd,cm*.85); vec3 e=vec3(0); vec4 s1=disc(p,2.6,.03,.12,.42,ANY,vec2(.1,99.),14.,ct); if(s1.x>0.) e+=mix(vec3(.55,.66,1.),vec3(1.,.82,.62),step(.75,s1.w))*pow(1.-s1.y,2.)*(1.-cm)*.95; vec4 s2=disc(p,.6,.05,.13,.30,ANY,vec2(.5,99.),24.,ct); if(s2.x>0.){ float sp=s2.y*(1.+2.4*pow(abs(sin(s2.z*2.)),.6)); if(sp<1.) e+=vec3(.80,.88,1.)*(1.-sp); }
      float ed=smoothstep(0.,.05,o); m.a=mix(m.a,c,ed); m.h=mix(m.h,.05+.10*cm*cl,ed); m.e=mix(m.e,e,ed); m.g=mix(m.g,.1,ed); m.k=ed*(1.-cm*.6); } }`;

  const THEMES = { hedge: HEDGE, glass: GLASS, koi: KOI, root: ROOT, orrery: ORRERY, moonwell: MOON };

  /* Light and grade per garden. amb = sky ambient, moon = colour of the directional light, dir = towards the moon (xy, z),
     floor = brightness of floor light, lamp = Luna's lantern, fog = colour in the depth, sat/gam = grade, haze = drifting mist. */
  MW.Looks = {
    hedge: { amb: [0.30, 0.38, 0.62], moon: [0.95, 1.10, 1.50], dir: [-0.45, -0.62, 0.64], floor: 0.98, lamp: [1.0, 0.93, 0.80], haze: [0.10, 0.15, 0.26], hz: 0.5, grade: [1.0, 1.0, 1.04], accent: '#dfe7ff', amb2: 0 },
    glass: { amb: [0.34, 0.40, 0.42], moon: [1.02, 1.06, 1.0], dir: [0.50, -0.58, 0.64], floor: 0.80, lamp: [1.0, 0.90, 0.74], haze: [0.06, 0.14, 0.12], hz: 0.6, grade: [1.0, 1.0, 0.98], accent: '#b9f7c8', amb2: 1 },
    koi: { amb: [0.26, 0.44, 0.54], moon: [0.85, 1.18, 1.35], dir: [-0.55, -0.50, 0.67], floor: 0.86, lamp: [1.0, 0.92, 0.78], haze: [0.05, 0.17, 0.21], hz: 0.45, grade: [0.96, 1.02, 1.05], accent: '#8ff0ef', amb2: 2 },
    root: { amb: [0.42, 0.40, 0.46], moon: [1.00, 0.88, 0.78], dir: [0.42, -0.62, 0.66], floor: 1.15, lamp: [1.0, 0.88, 0.70], haze: [0.09, 0.065, 0.07], hz: 0.5, grade: [1.05, 0.99, 0.94], accent: '#ffcf8a', amb2: 3 },
    orrery: { amb: [0.34, 0.38, 0.58], moon: [1.25, 1.10, 0.95], dir: [-0.50, -0.55, 0.67], floor: 1.35, lamp: [0.9, 0.80, 0.64], haze: [0.07, 0.08, 0.17], hz: 0.35, grade: [1.03, 1.0, 1.0], accent: '#ffd98a', amb2: 4 },
    moonwell: { amb: [0.36, 0.40, 0.58], moon: [0.98, 1.00, 1.16], dir: [0.52, -0.55, 0.65], floor: 0.95, lamp: [0.62, 0.58, 0.52], haze: [0.09, 0.10, 0.24], hz: 0.4, grade: [1.0, 1.0, 1.06], accent: '#cfd8ff', amb2: 5 },
  };

  G.materialFS = (theme) => `#version 300 es
  precision highp float; precision highp int; in vec2 uv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
  ${G.NOISE}${COMMON}${THEMES[theme] || HEDGE}
  void main(){ vec2 px=vec2(uv.x,1.-uv.y)*vec2(1920.,1080.); vec2 p=(px-uLay.xy)/uLay.z; vec2 f=fld(p); Mat m=Mat(vec3(0.),0.,vec3(0.),.2,0.); material(p,f.x,f.y,m);
    o0=vec4(sqrt(clamp(m.a,0.,1.)),clamp(m.g,0.,1.)); o1=vec4(m.h,m.k,0.,1.); o2=vec4(sqrt(clamp(m.e,0.,1.)),1.); }`;

  /* Second pass: resolve (2x supersampled), normals from height, ambient occlusion and the moon's shadow. */
  G.resolveFS = `#version 300 es
  precision highp float; in vec2 uv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
  uniform sampler2D uA,uH,uE; uniform vec2 uPx; uniform vec3 uDir; uniform float uTile; // uPx = size of one output pixel in uv, uTile = pixels per tile
  float H(vec2 q){ return texture(uH,q).x; }
  void main(){ float h=H(uv); vec2 e=uPx; float s=uTile*.5; vec2 d=vec2(H(uv-vec2(e.x,0.))-H(uv+vec2(e.x,0.)),H(uv+vec2(0.,e.y))-H(uv-vec2(0.,e.y)))*s; vec3 n=normalize(vec3(d,1.15));
    float ao=0.,wt=0.; for(int i=0;i<40;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+.5)/40.); vec2 o=vec2(cos(a),sin(a))*r*uTile*.62*uPx; float dh=max(0.,H(uv+o)-h-.02); float w=1.-r*.6; ao+=w*dh/(dh+.16+r*.10); wt+=w; } ao=1.-.92*ao/wt;
    float sh=1.; vec2 dir=vec2(uDir.x,-uDir.y)/length(uDir.xy); float sl=uDir.z/length(uDir.xy)*.95; for(int i=1;i<28;i++){ float t=float(i)/27.*.78; float hh=H(uv+dir*t*uTile*uPx)-(h+t*sl); sh=min(sh,1.-smoothstep(-.03,.06+t*.18,hh)); }
    o0=texture(uA,uv); o1=vec4(n.xy*.5+.5,ao,sh); o2=vec4(texture(uE,uv).rgb,texture(uH,uv).y); }`;
})(window);
