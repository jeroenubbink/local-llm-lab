/* Mothwane renderer 1/6: WebGL2 helpers, distance fields of the maze, geodesic (through-the-corridors) distances. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {}), G = (MW.GLX = {});

  G.VS = `#version 300 es
  layout(location=0) in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

  G.program = function (gl, vs, fs, name) {
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
    };
    const p = gl.createProgram(), v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const log = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].filter(Boolean).join('\n');
      throw new Error('shader ' + name + ': ' + log.slice(0, 900));
    }
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), b = a.name.replace(/\[0\]$/, ''); u[b] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };

  G.tex = function (gl, w, h, { internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    t.w = w; t.h = h; return t;
  };

  G.fbo = function (gl, w, h, specs) {
    const f = gl.createFramebuffer(), texs = specs.map((s) => G.tex(gl, w, h, s));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { f, t: texs, w, h, free() { gl.deleteFramebuffer(f); texs.forEach((t) => gl.deleteTexture(t)); } };
  };

  /* Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), seeds hold their squared start value. */
  function edt(f, w, h) {
    const n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float32Array(n);
    const line = (off, st, len) => {
      for (let i = 0; i < len; i++) g[i] = f[off + i * st];
      let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
      for (let q = 1; q < len; q++) {
        let s;
        do { const r = v[k]; s = (g[q] + q * q - (g[r] + r * r)) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1);
        k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; f[off + q * st] = d * d + g[v[k]]; }
    };
    for (let x = 0; x < w; x++) line(x, w, h);
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    return f;
  }

  /* Screen-space field (SW x SH texels over 1920x1080), all in tiles:
       [0] wall: signed distance to the wall surface, + inside the wall, - on the floor
       [1] outer: + outside the silhouette (distance beyond the outer wall), - elsewhere
     Corridors are capsules of radius R around the centre lines; convex wall corners are rounded with radius Q. */
  G.SW = 960; G.SH = 540;
  G.field = function (S, lay, { R = 0.61, Q = 0.27, rim = 1.32 } = {}) {
    const W = G.SW, H = G.SH, k = 1920 / W, m = S.maze, N = W * H, out = new Float32Array(N * 2), px = lay.tile / k; // px texels per tile
    const d1 = new Float32Array(N).fill(9), fl = (c, r) => r >= 0 && r < m.h && c >= 0 && c < m.w && !S.wall(c, r);
    const X = (c) => (lay.x + c * lay.tile) / k - 0.5, Y = (r) => (lay.y + r * lay.tile) / k - 0.5, reach = Math.ceil(px * 2.6);
    const seg = (c0, r0, c1, r1) => { // distance to a horizontal/vertical centre-line segment, splatted around it
      const x0 = X(c0), y0 = Y(r0), x1 = X(c1), y1 = Y(r1);
      for (let y = Math.max(0, Math.floor(y0 - reach)); y <= Math.min(H - 1, y1 + reach); y++) for (let x = Math.max(0, Math.floor(x0 - reach)); x <= Math.min(W - 1, x1 + reach); x++) {
        const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0, d = Math.sqrt(dx * dx + dy * dy) / px, i = y * W + x; if (d < d1[i]) d1[i] = d;
      }
    };
    for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) if (fl(c, r)) {
      let lone = true;
      if (fl(c + 1, r)) { let e = c + 1; while (fl(e + 1, r)) e++; if (!fl(c - 1, r)) seg(c, r, e, r); lone = false; } else if (fl(c - 1, r)) lone = false;
      if (fl(c, r + 1)) { let e = r + 1; while (fl(c, e + 1)) e++; if (!fl(c, r - 1)) seg(c, r, c, e); lone = false; } else if (fl(c, r - 1)) lone = false;
      if (lone) seg(c, r, c, r);
      if (c === 0) seg(-1.15, r, 0, r); // tunnel mouths: a burrow just beyond the edge (Sprites draw the dark in it)
      if (c === m.w - 1) seg(c, r, c + 1.15, r);
    }
    // far from the floor: continue the distance with a transform (the splats only reach 2.6 tiles)
    const e1 = new Float32Array(N); for (let i = 0; i < N; i++) e1[i] = d1[i] < 2.3 ? 0 : 1e9; edt(e1, W, H); for (let i = 0; i < N; i++) if (e1[i] > 0) d1[i] = 2.3 + Math.sqrt(e1[i]) / px;
    // round the convex wall corners: erode the wall by Q, take the distance back out
    const e2 = new Float32Array(N), core = R + Q;
    for (let i = 0; i < N; i++) { const d = (core - d1[i]) * px; e2[i] = d <= 0 ? 0 : d < 1.5 ? d * d : 1e9; }
    edt(e2, W, H);
    // outside: flood from the border through everything far from the floor
    const reachable = new Uint8Array(N), st = []; const push = (i) => { if (!reachable[i] && d1[i] > rim) { reachable[i] = 1; st.push(i); } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    m.rows?.forEach((row, r) => { for (let c = 0; c < m.w; c++) if (row[c] === 'x') { const x = Math.round(X(c)), y = Math.round(Y(r)); if (x >= 0 && x < W && y >= 0 && y < H) push(y * W + x); } }); // `x` inside the garden: a hole with open sky
    while (st.length) { const i = st.pop(), x = i % W; if (x) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < N - W) push(i + W); }
    for (let i = 0; i < N; i++) {
      const inside = d1[i] - R, w = d1[i] >= core ? inside : Math.min(inside, Q - Math.sqrt(e2[i]) / px); out[i * 2] = w;
      let near = reachable[i]; if (!near && d1[i] > rim - 0.12) { const x = i % W; near = (x && reachable[i - 1]) || (x < W - 1 && reachable[i + 1]) || (i >= W && reachable[i - W]) || (i < N - W && reachable[i + W]); }
      out[i * 2 + 1] = near || d1[i] <= rim ? d1[i] - rim : -0.06 - Math.min(1, d1[i] - rim) * 0.2;
    }
    return { data: out, w: W, h: H };
  };

  /* Distance through the corridors from a point (tiles). Walls take the smallest neighbour + 0.6 so a wave laps over them. */
  G.geodesic = function (S, x, y, out) {
    const { w, h } = S.maze, N = w * h; out = out && out.length === N ? out : new Float32Array(N); out.fill(99);
    const c0 = Math.max(0, Math.min(w - 1, Math.round(x))), r0 = Math.max(0, Math.min(h - 1, Math.round(y))), q = [r0 * w + c0]; out[q[0]] = 0;
    for (let i = 0; i < q.length; i++) { const p = q[i], c = p % w, r = (p / w) | 0, d = out[p] + 1;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr; if (rr < 0 || rr >= h) continue; const cc = (c + dc + w) % w; if (S.wall(cc, rr)) continue; const n = rr * w + cc; if (out[n] > d) { out[n] = d; q.push(n); } } }
    const src = out.slice();
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; if (src[i] < 99) continue; let m = 99;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < h && cc >= 0 && cc < w) m = Math.min(m, src[rr * w + cc] + 0.6); } out[i] = m; }
    return out;
  };

  /* Shared GLSL: hashes, value/simplex-like noise, fbm, cellular. */
  G.NOISE = `
  float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
  float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
  vec3 h23(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
  const mat2 M2=mat2(.80,.60,-.60,.80);
  float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=M2*p*2.03+17.1; a*=.5; } return s/.97; }
  float fbm3(vec2 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*vn(p); p=M2*p*2.03+17.1; a*=.5; } return s/.875; }
  float ridge(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*(1.-abs(vn(p)*2.-1.)); p=M2*p*2.07+9.7; a*=.5; } return s/.94; }
  // cellular: x = distance to nearest point, y = second nearest - nearest (cell border), zw = cell id hash
  vec4 cell(vec2 p,float j){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; vec2 id=vec2(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=mix(vec2(.5),h22(i+g),j); float d=length(g+o-f); if(d<a){b=a;a=d;id=i+g;}else if(d<b)b=d; } return vec4(a,b-a,h22(id+71.7)); }
  float sm(float a,float b,float x){ return smoothstep(a,b,x); }
  mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
  `;
})(window);
