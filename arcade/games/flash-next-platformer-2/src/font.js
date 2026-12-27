/* EMBERLING — src/font.js
   A hand-authored 5x7 pixel font. There is no font file in this project and
   nothing is downloaded: every glyph below is painted as 1x1 canvas rects, so
   the game renders identically offline, from file://, with no font loading
   and no layout. Uppercase only, retro-style; unknown characters render as a
   small diamond instead of a blank box so bugs stay visible.
*/
(function (PL) {
  'use strict';

  var G = {};
  function d(name, rows) { G[name] = rows.split(' ').map(function (r) { return r === '00000' ? 0 : parseInt(r, 2); }); }

  d('A', '01110 10001 10001 11111 10001 10001 10001');
  d('B', '11110 10001 10001 11110 10001 10001 11110');
  d('C', '01111 10000 10000 10000 10000 10000 01111');
  d('D', '11110 10001 10001 10001 10001 10001 11110');
  d('E', '11111 10000 10000 11110 10000 10000 11111');
  d('F', '11111 10000 10000 11110 10000 10000 10000');
  d('G', '01110 10001 10000 10111 10001 10001 01110');
  d('H', '10001 10001 10001 11111 10001 10001 10001');
  d('I', '11111 00100 00100 00100 00100 00100 11111');
  d('J', '00111 00010 00010 00010 00010 10010 01100');
  d('K', '10001 10010 10100 11000 10100 10010 10001');
  d('L', '10000 10000 10000 10000 10000 10000 11111');
  d('M', '10001 11011 10101 10101 10001 10001 10001');
  d('N', '10001 11001 10101 10011 10001 10001 10001');
  d('O', '01110 10001 10001 10001 10001 10001 01110');
  d('P', '11110 10001 10001 11110 10000 10000 10000');
  d('Q', '01110 10001 10001 10001 10101 10010 01101');
  d('R', '11110 10001 10001 11110 10100 10010 10001');
  d('S', '01111 10000 10000 01110 00001 00001 11110');
  d('T', '11111 00100 00100 00100 00100 00100 00100');
  d('U', '10001 10001 10001 10001 10001 10001 01110');
  d('V', '10001 10001 10001 10001 10001 01010 00100');
  d('W', '10001 10001 10001 10101 10101 11011 10001');
  d('X', '10001 10001 01010 00100 01010 10001 10001');
  d('Y', '10001 10001 01010 00100 00100 00100 00100');
  d('Z', '11111 00001 00010 00100 01000 10000 11111');
  d('0', '01110 10001 10011 10101 11001 10001 01110');
  d('1', '00100 01100 00100 00100 00100 00100 01110');
  d('2', '01110 10001 00001 00010 00100 01000 11111');
  d('3', '11111 00010 00100 00010 00001 10001 01110');
  d('4', '00010 00110 01010 10010 11111 00010 00010');
  d('5', '11111 10000 11110 00001 00001 10001 01110');
  d('6', '00110 01000 10000 11110 10001 10001 01110');
  d('7', '11111 00001 00010 00100 01000 01000 01000');
  d('8', '01110 10001 10001 01110 10001 10001 01110');
  d('9', '01110 10001 10001 01111 00001 00010 01100');
  d(' ', '00000 00000 00000 00000 00000 00000 00000');
  d('.', '00000 00000 00000 00000 00000 01100 01100');
  d(',', '00000 00000 00000 00000 01100 00100 01000');
  d(':', '00000 01100 01100 00000 01100 01100 00000');
  d(';', '00000 01100 01100 00000 01100 00100 01000');
  d('!', '00100 00100 00100 00100 00100 00000 00100');
  d('?', '01110 10001 00001 00010 00100 00000 00100');
  d("'", '00100 00100 00000 00000 00000 00000 00000');
  d('"', '01010 01010 00000 00000 00000 00000 00000');
  d('-', '00000 00000 00000 11111 00000 00000 00000');
  d('_', '00000 00000 00000 00000 00000 00000 11111');
  d('+', '00000 00100 00100 11111 00100 00100 00000');
  d('/', '00001 00010 00010 00100 01000 01000 10000');
  d('\\', '10000 01000 01000 00100 00010 00010 00001');
  d('*', '00000 10101 01110 11111 01110 10101 00000');
  d('(', '00010 00100 01000 01000 01000 00100 00010');
  d(')', '01000 00100 00010 00010 00010 00100 01000');
  d('[', '01110 01000 01000 01000 01000 01000 01110');
  d(']', '01110 00010 00010 00010 00010 00010 01110');
  d('<', '00010 00100 01000 10000 01000 00100 00010');
  d('>', '01000 00100 00010 00001 00010 00100 01000');
  d('=', '00000 00000 11111 00000 11111 00000 00000');
  d('%', '11001 11010 00010 00100 01000 01011 10011');
  d('&', '01100 10010 10100 01000 10101 10010 01101');
  d('@', '01110 10001 10111 10101 10111 10000 01110');
  d('#', '01010 01010 11111 01010 11111 01010 01010');
  d('$', '00100 01111 10100 01110 00101 11110 00100');
  d('|', '00100 00100 00100 00100 00100 00100 00100');
  // arrows / UI marks
  d('^', '00100 01110 10101 00100 00100 00100 00000');
  d('~', '00000 01000 10101 00010 00000 00000 00000');
  d('{', '00011 00100 00100 01000 00100 00100 00011');
  d('}', '11000 00100 00100 00010 00100 00100 11000');
  d('§', '00111 01010 01000 00100 00010 01010 11100');

  var UNKNOWN = [0x0e, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x0e];

  var FW = 5, FH = 7;      // glyph cell
  var SP = 1;              // space between glyphs

  function glyph(ch) {
    var g = G[ch];
    return g || G[ch.toUpperCase()] || UNKNOWN;
  }

  /** Width in px of a string at the given scale. */
  function measure(text, sc) {
    sc = sc || 1;
    var n = String(text).length;
    return n <= 0 ? 0 : (n * (FW + SP) - SP) * sc;
  }

  /**
   * Draw text. x,y is the top-left (unless align/opts say otherwise).
   * opts: {align:'left'|'center'|'right', baseline:'top'|'middle', shadow:color,
   *        shadowDy, shadowDx, glow:color, glowBlur}
   */
  function text(ctx, str, x, y, color, sc, opts) {
    str = String(str == null ? '' : str).toUpperCase();
    sc = sc || 1;
    opts = opts || {};
    var w = measure(str, sc);
    if (opts.align === 'center') x = Math.round(x - w / 2);
    else if (opts.align === 'right') x = Math.round(x - w);
    if (opts.baseline === 'middle') y = Math.round(y - FH * sc / 2);
    x = Math.round(x); y = Math.round(y);

    if (opts.shadow) {
      text(ctx, str, x + (opts.shadowDx == null ? 1 : opts.shadowDx) * sc,
        y + (opts.shadowDy == null ? 1 : opts.shadowDy) * sc,
        opts.shadow, sc, {});
    }
    if (opts.glow) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.shadowColor = opts.glow;
      ctx.shadowBlur = (opts.glowBlur || 6);
      text(ctx, str, x, y, color, sc, {});
      ctx.restore();
      return;
    }
    ctx.fillStyle = color;
    for (var i = 0; i < str.length; i++) {
      glyphDraw(ctx, glyph(str[i]), x + i * (FW + SP) * sc, y, color, sc);
    }
    return w;
  }

  /** Word-wrap into lines that each fit maxW px at scale sc. */
  function wrap(str, sc, maxW) {
    var words = String(str).split(/\s+/), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + ' ' + words[i] : words[i];
      if (measure(t, sc) > maxW && cur) { lines.push(cur); cur = words[i]; }
      else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function paragraph(ctx, str, x, y, color, sc, maxW, lineH, opts) {
    var lines = wrap(str, sc, maxW), lh = (lineH || (FH + 2) * sc);
    for (var i = 0; i < lines.length; i++) text(ctx, lines[i], x, y + i * lh, color, sc, opts);
    return lines.length * lh;
  }

  // Direction icons for control hints. Kept out of the letter map so that
  // ordinary prose can contain any letter without turning into arrows.
  var ICONS = {
    up: '00100 01110 10101 00100 00100 00100 00000',
    down: '00000 00100 00100 00100 10101 01110 00100',
    left: '00100 01000 10000 11111 10000 01000 00100',
    right: '00100 00010 00001 11111 00001 00010 00100',
    stick: '01110 10001 10001 10001 10001 01110 00100',
    heart: '00000 01010 11111 11111 01110 00100 00000',
    spark: '00100 00100 01110 11111 01110 00100 00100'
  };
  var ICONMAP = {};
  Object.keys(ICONS).forEach(function (k) {
    ICONMAP[k] = ICONS[k].split(' ').map(function (r) { return parseInt(r, 2); });
  });
  function icon(ctx, name, x, y, color, sc, opts) {
    var g = ICONMAP[name]; if (!g) return 0;
    return glyphDraw(ctx, g, x, y, color, sc, opts);
  }
  function glyphDraw(ctx, g, x, y, color, sc, opts) {
    opts = opts || {};
    x = Math.round(x); y = Math.round(y); sc = sc || 1;
    ctx.fillStyle = color;
    for (var r = 0; r < FH; r++) for (var c = 0; c < FW; c++) {
      if (g[r] & (16 >> c)) ctx.fillRect(x + c * sc, y + r * sc, sc, sc);
    }
    return FW * sc;
  }

  PL.font = {
    FW: FW, FH: FH, SP: SP,
    text: text, measure: measure, wrap: wrap, paragraph: paragraph,
    icon: icon, ICONS: Object.keys(ICONS),
    /** Render a glyph map into a canvas for reuse (used by the logo). */
    has: function (ch) { return !!G[ch] || !!G[String(ch).toUpperCase()]; }
  };
})(window.EMBERLING = window.EMBERLING || {});
