/* OVERCLOCK — particles.js : glow sparks, trails, explosions. */
(function (root) {
  'use strict';
  var OC = root.OC;

  var list = [];
  var MAX = 420;

  function push(p) {
    if (list.length >= MAX) list.shift();
    list.push(p);
  }

  OC.Particles = {
    list: list,
    clear: function () { list.length = 0; },
    spawn: function (x, y, opts) {
      opts = opts || {};
      push({
        x: x, y: y,
        vx: opts.vx || 0, vy: opts.vy || 0,
        life: opts.life || 0.5, max: opts.life || 0.5,
        size: opts.size || 2.4,
        color: opts.color || '#8ff6ff',
        glow: opts.glow !== false,
        drag: opts.drag == null ? 2.2 : opts.drag,
        grav: opts.grav || 0,
        spin: opts.spin || 0, rot: 0,
        square: !!opts.square
      });
    },
    burst: function (x, y, color, n, opts) {
      opts = opts || {};
      for (var i = 0; i < n; i++) {
        var a = opts.angle == null ? Math.random() * Math.PI * 2 : opts.angle + (Math.random() - 0.5) * (opts.spread || Math.PI * 2);
        var sp = (opts.speed || 90) * (0.35 + Math.random() * 0.9);
        this.spawn(x, y, {
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: (opts.life || 0.55) * (0.5 + Math.random() * 0.8),
          size: (opts.size || 2.6) * (0.5 + Math.random()),
          color: Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color,
          grav: opts.grav, drag: opts.drag, square: opts.square
        });
      }
    },
    update: function (dt) {
      for (var i = list.length - 1; i >= 0; i--) {
        var p = list[i];
        p.life -= dt;
        if (p.life <= 0) { list.splice(i, 1); continue; }
        var k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k; p.vy *= k;
        p.vy += p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.rot += p.spin * dt;
      }
    },
    draw: function (ctx) {
      ctx.save();
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        var a = Math.max(0, Math.min(1, p.life / p.max));
        ctx.globalAlpha = a;
        if (p.glow) { ctx.shadowColor = p.color; ctx.shadowBlur = 8 * a; }
        else ctx.shadowBlur = 0;
        ctx.fillStyle = p.color;
        if (p.square) {
          ctx.save();
          ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.4, p.size * a), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
