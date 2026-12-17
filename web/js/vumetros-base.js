// VU FL - vumetro + espectro dibujados abajo de la pantalla Now Playing (puerto 4004)
// Datos y eleccion de modelos: ws://localhost:8765 (vu-server.js). Sin servidor no se muestra nada.
// Modelos de VU:       azul (VU L/R), deck90 (analogico crema), led (barras LED Deck 90)
// Modelos de espectro: fl (FL Spectrum verde/amarillo), showroom (FL Showroom cian/rosa)
(function () {
  if (location.port !== '4004') return;
  var ALTO = 300;
  var AMBAR = '#f5a623';
  var cfg = { vu: 'azul', espectro: 'fl', sens: 'intensa', vel: 'normal' };
  // sensibilidad del espectro: [piso, rango] sobre los valores 0..100 de peppyalsa
  var ESC_ESP = { suave: [30, 50], normal: [30, 42], intensa: [31, 35], maxima: [33, 29] };
  // velocidad de las agujas / LED: multiplica el tiempo de respuesta
  var VEL_VU = { lenta: 3.2, normal: 2.2, rapida: 1 };
  var franja, cvV, cvS, ctxV, ctxS, caraV, caraS, activo = false;
  var obj = { l: 0, r: 0, s: [] }, ultimaSenal = 0;
  var nivel = { l: 0, r: 0 }, pico = { l: 0, r: 0, tl: 0, tr: 0 };
  var barras = [], picos = [], picoT = [];
  var NB = 19, FREQ = [];
  for (var k = 0; k < NB; k++) FREQ.push(32 * Math.pow(2, k / 2));
  var ROT = ['32', '', '63', '', '125', '', '250', '', '500', '', '1k', '', '2k', '', '4k', '', '8k', '', '16k'];

  var css = document.createElement('style');
  css.textContent =
    'html.vufl-on .ScreenWrapper [class*="Screen--"] { height: calc(100% - ' + ALTO + 'px) !important; }' +
    'html.vufl-on .ScreenWrapper [class*="IdleScreen"] { height: 100% !important; }' +
    '#vufl { position: fixed; left: 0; right: 0; bottom: 0; height: ' + ALTO + 'px; z-index: 50; display: none;' +
    ' gap: 16px; padding: 10px 18px 14px; box-sizing: border-box; pointer-events: none; align-items: center;' +
    ' background: linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.55) 16%, rgba(0,0,0,.78) 100%); }' +
    'html.vufl-on #vufl { display: flex; }' +
    '#vufl canvas { display: block; }';
  document.documentElement.appendChild(css);

  // ================= utilidades de dibujo =================
  function lienzo(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function redondo(x, X, Y, W, H, R) {
    x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R);
    x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath();
  }
  function metal(x, w, h, r) {
    // marco oscuro, igual al panel de arriba a la derecha (antes era plateado)
    var g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1c1d21'); g.addColorStop(1, '#0c0c0e');
    x.fillStyle = g; redondo(x, 0, 0, w, h, r); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.10)'; x.lineWidth = 1; redondo(x, .5, .5, w - 1, h - 1, r); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.06)'; x.beginPath(); x.moveTo(r, 1.5); x.lineTo(w - r, 1.5); x.stroke();
  }
  function aDb(v, min, max, curva) { return min + (max - min) * Math.pow(Math.max(0, Math.min(100, v)) / 100, curva || 1); }

  // ================= VU 1: AZUL (par L/R) =================
  var VU_AZUL = {
    ancho: function (h) { return Math.round(h * 1.72) * 2 + 14; },
    rango: [-20, 3], curva: 1.15, tau: 0.085,
    ang: function (db) {
      var t = (Math.pow(10, db / 20) - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
      return (-48 + 96 * Math.max(0, Math.min(1.05, t))) * Math.PI / 180;
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), wm = (w - 14) / 2;
      [['LEVEL L', 0], ['LEVEL R', wm + 14]].forEach(function (m) {
        x.save(); x.translate(m[1], 0); VU_AZUL.unaCara(x, wm, h, m[0]); x.restore();
      });
      return c;
    },
    unaCara: function (x, w, h, rotulo) {
      metal(x, w, h, 10);
      x.fillStyle = '#111'; redondo(x, 8, 18, w - 16, h - 26, 8); x.fill();
      x.fillStyle = '#b4b8c0'; x.font = '600 11px Georgia, serif'; x.textAlign = 'center'; x.fillText(rotulo, w / 2, 13);
      var px = 14, py = 24, pw = w - 28, ph = h - 38, cx = w / 2, cy = h * .98, rad = h * .72;
      x.save(); redondo(x, px, py, pw, ph, 10); x.clip();
      var gb = x.createRadialGradient(w * .55, h * .95, 10, w * .5, h * .7, w * .75);
      gb.addColorStop(0, '#5ea0e8'); gb.addColorStop(.55, '#2a5fae'); gb.addColorStop(1, '#13306b');
      x.fillStyle = gb; x.fillRect(px, py, pw, ph);
      var gs = x.createLinearGradient(px, py, px + pw, py + ph);
      gs.addColorStop(0, 'rgba(255,255,255,.18)'); gs.addColorStop(.35, 'rgba(255,255,255,0)');
      x.fillStyle = gs; x.fillRect(px, py, pw, ph);
      var MAY = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
      x.lineCap = 'round';
      for (var db = -20; db <= 3; db += (db < -10 ? 5 : (db < -3 ? 1 : 0.5))) {
        var a = VU_AZUL.ang(db), rojo = db > 0, mayor = MAY.indexOf(db) >= 0;
        var r2 = rad - (mayor ? h * .07 : h * .04);
        x.strokeStyle = rojo ? '#ff5a4a' : '#f2f4f8'; x.lineWidth = mayor ? 2.6 : 1.4;
        x.beginPath(); x.moveTo(cx + Math.sin(a) * rad, cy - Math.cos(a) * rad); x.lineTo(cx + Math.sin(a) * r2, cy - Math.cos(a) * r2); x.stroke();
        if (mayor) {
          var rt = rad + h * .075;
          x.fillStyle = rojo ? '#ff6a58' : '#fff'; x.font = 'bold ' + Math.round(h * .085) + 'px Georgia, serif';
          x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillText((db > 0 ? '+' : '') + Math.abs(db), cx + Math.sin(a) * rt, cy - Math.cos(a) * rt);
        }
      }
      x.lineWidth = 2.4;
      x.strokeStyle = '#f2f4f8'; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2 + VU_AZUL.ang(-20), -Math.PI / 2 + VU_AZUL.ang(0)); x.stroke();
      x.strokeStyle = '#ff5a4a'; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2 + VU_AZUL.ang(0), -Math.PI / 2 + VU_AZUL.ang(3)); x.stroke();
      x.fillStyle = '#fff'; x.font = 'bold ' + Math.round(h * .2) + 'px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('VU', cx, py + ph * .62);
      x.font = 'bold ' + Math.round(h * .1) + 'px Georgia, serif';
      x.fillText('–', px + pw * .18, py + ph * .66);
      x.fillStyle = '#ff6a58'; x.fillText('+', px + pw * .82, py + ph * .66);
      x.fillStyle = '#fff'; x.font = 'bold ' + Math.round(h * .045) + 'px Georgia, serif'; x.fillText('PEAK', px + pw * .82, py + ph * .1);
      x.restore();
      x.strokeStyle = 'rgba(255,255,255,.25)'; x.lineWidth = 1; redondo(x, px, py, pw, ph, 10); x.stroke();
    },
    dibujar: function (x, cara, dbL, dbR, pkL, pkR) {
      var w = x.canvas.width, h = x.canvas.height, wm = (w - 14) / 2;
      x.drawImage(cara, 0, 0);
      [[dbL, pkL, 0], [dbR, pkR, wm + 14]].forEach(function (m) {
        x.save(); x.translate(m[2], 0);
        var cx = wm / 2, cy = h * .98, rad = h * .72, a = VU_AZUL.ang(m[0]);
        var lx = 14 + (wm - 28) * .93, ly = 24 + (h - 38) * .1;
        x.beginPath(); x.arc(lx, ly, h * .028, 0, Math.PI * 2); x.fillStyle = m[1] ? '#ff3b2f' : '#4a1d24'; x.fill();
        if (m[1]) { x.shadowColor = '#ff3b2f'; x.shadowBlur = 14; x.fill(); x.shadowBlur = 0; }
        redondo(x, 14, 24, wm - 28, h - 38, 10); x.clip();
        x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 3;
        x.beginPath(); x.moveTo(cx + 3, cy); x.lineTo(cx + 3 + Math.sin(a) * rad * 1.02, cy - Math.cos(a) * rad * 1.02 + 3); x.stroke();
        x.strokeStyle = '#f3dfb0'; x.lineWidth = 2;
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * rad * 1.02, cy - Math.cos(a) * rad * 1.02); x.stroke();
        x.restore();
      });
    }
  };

  // ================= VU 5: NOCHE (azul petroleo) =================
  var VU_NOCHE = {
    ancho: function (h) { return Math.round(h * 1.72) * 2 + 14; },
    rango: [-20, 3], curva: 1.15, tau: 0.085,
    ang: function (db) {
      var t = (Math.pow(10, db / 20) - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
      return (-48 + 96 * Math.max(0, Math.min(1.05, t))) * Math.PI / 180;
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), wm = (w - 14) / 2;
      [['LEVEL L', 0], ['LEVEL R', wm + 14]].forEach(function (m) {
        x.save(); x.translate(m[1], 0); VU_NOCHE.unaCara(x, wm, h, m[0]); x.restore();
      });
      return c;
    },
    unaCara: function (x, w, h, rotulo) {
      metal(x, w, h, 10);
      x.fillStyle = '#111'; redondo(x, 8, 18, w - 16, h - 26, 8); x.fill();
      x.fillStyle = '#b4b8c0'; x.font = '600 11px Georgia, serif'; x.textAlign = 'center'; x.fillText(rotulo, w / 2, 13);
      var px = 14, py = 24, pw = w - 28, ph = h - 38, cx = w / 2, cy = h * .98, rad = h * .72;
      x.save(); redondo(x, px, py, pw, ph, 10); x.clip();
      var gb = x.createRadialGradient(w * .5, h * .72, 10, w * .5, h * .6, w * .7);
      gb.addColorStop(0, '#41758c'); gb.addColorStop(.5, '#1f4458'); gb.addColorStop(1, '#0a1a24');
      x.fillStyle = gb; x.fillRect(px, py, pw, ph);
      var gs = x.createLinearGradient(px, py, px + pw, py + ph);
      gs.addColorStop(0, 'rgba(255,255,255,.12)'); gs.addColorStop(.3, 'rgba(255,255,255,0)');
      x.fillStyle = gs; x.fillRect(px, py, pw, ph);
      var MAY = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
      x.lineCap = 'round';
      for (var db = -20; db <= 3; db += (db < -10 ? 5 : (db < -3 ? 1 : 0.5))) {
        var a = VU_NOCHE.ang(db), rojo = db > 0, mayor = MAY.indexOf(db) >= 0;
        var r2 = rad - (mayor ? h * .07 : h * .04);
        x.strokeStyle = rojo ? '#ff5a4a' : '#f2f4f8'; x.lineWidth = mayor ? 2.6 : 1.4;
        x.beginPath(); x.moveTo(cx + Math.sin(a) * rad, cy - Math.cos(a) * rad); x.lineTo(cx + Math.sin(a) * r2, cy - Math.cos(a) * r2); x.stroke();
        if (mayor) {
          var rt = rad + h * .075;
          x.fillStyle = rojo ? '#ff6a58' : '#fff'; x.font = 'bold ' + Math.round(h * .085) + 'px Georgia, serif';
          x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillText((db > 0 ? '+' : '') + Math.abs(db), cx + Math.sin(a) * rt, cy - Math.cos(a) * rt);
        }
      }
      x.lineWidth = 2.4;
      x.strokeStyle = '#f2f4f8'; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2 + VU_NOCHE.ang(-20), -Math.PI / 2 + VU_NOCHE.ang(0)); x.stroke();
      x.strokeStyle = '#ff5a4a'; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2 + VU_NOCHE.ang(0), -Math.PI / 2 + VU_NOCHE.ang(3)); x.stroke();
      x.fillStyle = '#fff'; x.font = 'bold ' + Math.round(h * .2) + 'px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('VU', cx, py + ph * .62);
      x.font = 'bold ' + Math.round(h * .1) + 'px Georgia, serif';
      x.fillText('–', px + pw * .18, py + ph * .66);
      x.fillStyle = '#ff6a58'; x.fillText('+', px + pw * .82, py + ph * .66);
      x.fillStyle = '#fff'; x.font = 'bold ' + Math.round(h * .045) + 'px Georgia, serif'; x.fillText('PEAK', px + pw * .82, py + ph * .1);
      x.restore();
      x.strokeStyle = 'rgba(255,255,255,.25)'; x.lineWidth = 1; redondo(x, px, py, pw, ph, 10); x.stroke();
    },
    dibujar: function (x, cara, dbL, dbR, pkL, pkR) {
      var w = x.canvas.width, h = x.canvas.height, wm = (w - 14) / 2;
      x.drawImage(cara, 0, 0);
      [[dbL, pkL, 0], [dbR, pkR, wm + 14]].forEach(function (m) {
        x.save(); x.translate(m[2], 0);
        var cx = wm / 2, cy = h * .98, rad = h * .72, a = VU_NOCHE.ang(m[0]);
        var lx = 14 + (wm - 28) * .93, ly = 24 + (h - 38) * .1;
        x.beginPath(); x.arc(lx, ly, h * .028, 0, Math.PI * 2); x.fillStyle = m[1] ? '#ff3b2f' : '#3a1c20'; x.fill();
        if (m[1]) { x.shadowColor = '#ff3b2f'; x.shadowBlur = 14; x.fill(); x.shadowBlur = 0; }
        redondo(x, 14, 24, wm - 28, h - 38, 10); x.clip();
        x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 3;
        x.beginPath(); x.moveTo(cx + 3, cy); x.lineTo(cx + 3 + Math.sin(a) * rad * 1.02, cy - Math.cos(a) * rad * 1.02 + 3); x.stroke();
        x.strokeStyle = '#f3dfb0'; x.lineWidth = 2;
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * rad * 1.02, cy - Math.cos(a) * rad * 1.02); x.stroke();
        x.restore();
      });
    }
  };

  // ================= VU 4: CREMA clasico con lectura digital =================
  var VU_CREMA = {
    ancho: function (h) { return Math.round(h * 1.5) * 2 + 14; },
    rango: [-20, 3], curva: 1.15, tau: 0.09,
    ang: function (db) {
      var t = (Math.pow(10, db / 20) - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
      return (-50 + 100 * Math.max(0, Math.min(1.04, t))) * Math.PI / 180;
    },
    geo: function (wm, h) {
      var px = 12, py = 22, pw = wm - 24, ph = Math.round(h * .7);
      return { px: px, py: py, pw: pw, ph: ph, cx: wm / 2, cy: py + ph * 1.18, rad: ph * .92,
               ry: py + ph + 8, rh: h - (py + ph + 8) - 8 };
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), wm = (w - 14) / 2;
      [['LEVEL L', 0], ['LEVEL R', wm + 14]].forEach(function (m) {
        x.save(); x.translate(m[1], 0); VU_CREMA.una(x, wm, h, m[0]); x.restore();
      });
      return c;
    },
    una: function (x, w, h, rot) {
      var g = VU_CREMA.geo(w, h);
      metal(x, w, h, 10);
      x.fillStyle = '#b4b8c0'; x.font = '600 11px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(rot.split('').join(' '), w / 2, 11);
      x.fillStyle = '#0c0c0d'; redondo(x, 6, 17, w - 12, h - 23, 8); x.fill();
      x.save(); redondo(x, g.px, g.py, g.pw, g.ph, 9); x.clip();
      var gf = x.createRadialGradient(g.cx, g.py + g.ph * .75, 10, g.cx, g.py + g.ph * .5, g.pw * .75);
      gf.addColorStop(0, '#fff1c9'); gf.addColorStop(.55, '#f8dfa6'); gf.addColorStop(1, '#e4bd78');
      x.fillStyle = gf; x.fillRect(g.px, g.py, g.pw, g.ph);
      var cx = g.cx, cy = g.cy, rad = g.rad;
      var MAY = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
      x.lineCap = 'butt';
      for (var db = -20; db <= 3; db += (db < -10 ? 5 : (db < -3 ? 1 : 0.5))) {
        var a = VU_CREMA.ang(db), rojo = db > 0, mayor = MAY.indexOf(db) >= 0;
        var r2 = rad + (mayor ? h * .055 : h * .03);
        x.strokeStyle = rojo ? '#c72a1e' : '#1d1a15'; x.lineWidth = mayor ? 2.2 : 1.3;
        x.beginPath(); x.moveTo(cx + Math.sin(a) * rad, cy - Math.cos(a) * rad); x.lineTo(cx + Math.sin(a) * r2, cy - Math.cos(a) * r2); x.stroke();
        if (mayor) {
          var rt = rad + h * .1;
          x.fillStyle = rojo ? '#c72a1e' : '#1d1a15'; x.font = 'bold ' + Math.round(h * .072) + 'px Georgia, serif';
          x.fillText((db > 0 ? '+' : '') + Math.abs(db), cx + Math.sin(a) * rt, cy - Math.cos(a) * rt);
        }
      }
      x.strokeStyle = '#1d1a15'; x.lineWidth = 1.6;
      x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2 + VU_CREMA.ang(-20), -Math.PI / 2 + VU_CREMA.ang(0)); x.stroke();
      x.strokeStyle = '#c72a1e'; x.lineWidth = h * .035;
      x.beginPath(); x.arc(cx, cy, rad + h * .018, -Math.PI / 2 + VU_CREMA.ang(0), -Math.PI / 2 + VU_CREMA.ang(3)); x.stroke();
      // escala interna de porcentaje
      x.strokeStyle = 'rgba(60,50,35,.55)'; x.lineWidth = 1;
      x.beginPath(); x.arc(cx, cy, rad - h * .03, -Math.PI / 2 + VU_CREMA.ang(-20), -Math.PI / 2 + VU_CREMA.ang(0)); x.stroke();
      x.fillStyle = 'rgba(60,50,35,.7)'; x.font = Math.round(h * .042) + 'px Georgia, serif';
      [[-20, '0'], [-6, '50'], [0, '100']].forEach(function (p) {
        var a = VU_CREMA.ang(p[0]), rr = rad - h * .065;
        x.fillText(p[1], cx + Math.sin(a) * rr, cy - Math.cos(a) * rr);
      });
      x.fillStyle = '#1d1a15'; x.font = 'bold ' + Math.round(h * .17) + 'px Georgia, serif';
      x.fillText('VU', cx, g.py + g.ph * .66);
      x.font = 'bold ' + Math.round(h * .085) + 'px Georgia, serif';
      x.fillText('–', g.px + g.pw * .17, g.py + g.ph * .7);
      x.fillStyle = '#c72a1e'; x.fillText('+', g.px + g.pw * .83, g.py + g.ph * .7);
      x.fillStyle = '#1d1a15'; x.font = 'bold ' + Math.round(h * .04) + 'px Georgia, serif'; x.textAlign = 'right';
      x.fillText('PEAK', g.px + g.pw * .87, g.py + g.ph * .12); x.textAlign = 'center';
      var gs = x.createLinearGradient(g.px, g.py, g.px + g.pw, g.py + g.ph);
      gs.addColorStop(0, 'rgba(255,255,255,.22)'); gs.addColorStop(.4, 'rgba(255,255,255,0)'); gs.addColorStop(1, 'rgba(120,80,20,.12)');
      x.fillStyle = gs; x.fillRect(g.px, g.py, g.pw, g.ph);
      x.restore();
      x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 2; redondo(x, g.px, g.py, g.pw, g.ph, 9); x.stroke();
      // ventana de lectura digital
      x.fillStyle = '#030303'; redondo(x, g.px, g.ry, g.pw, g.rh, 5); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.1)'; x.lineWidth = 1; redondo(x, g.px + .5, g.ry + .5, g.pw - 1, g.rh - 1, 5); x.stroke();
    },
    dibujar: function (x, cara, dbL, dbR, pkL, pkR) {
      var w = x.canvas.width, h = x.canvas.height, wm = (w - 14) / 2;
      x.drawImage(cara, 0, 0);
      [[dbL, pkL, 0], [dbR, pkR, wm + 14]].forEach(function (m) {
        var g = VU_CREMA.geo(wm, h), a = VU_CREMA.ang(m[0]);
        x.save(); x.translate(m[2], 0);
        // LED de pico
        x.fillStyle = m[1] ? '#ff3b2f' : '#8a5a3c';
        if (m[1]) { x.shadowColor = '#ff3b2f'; x.shadowBlur = 10; }
        x.beginPath(); x.arc(g.px + g.pw * .925, g.py + g.ph * .12, h * .026, 0, Math.PI * 2); x.fill(); x.shadowBlur = 0;
        x.save(); redondo(x, g.px, g.py, g.pw, g.ph, 9); x.clip();
        var L = g.rad * 1.08;
        x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 3;
        x.beginPath(); x.moveTo(g.cx + 4, g.cy); x.lineTo(g.cx + 4 + Math.sin(a) * L, g.cy - Math.cos(a) * L + 4); x.stroke();
        x.strokeStyle = '#151311'; x.lineWidth = 1.8;
        x.beginPath(); x.moveTo(g.cx, g.cy); x.lineTo(g.cx + Math.sin(a) * L, g.cy - Math.cos(a) * L); x.stroke();
        x.restore();
        // lectura digital
        var v = Math.max(-20, Math.min(3, m[0]));
        x.font = 'bold ' + Math.round(g.rh * .58) + 'px "DejaVu Sans Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = 'rgba(255,170,40,.25)'; x.fillText((v > 0 ? '+' : '') + v.toFixed(1) + ' VU', g.cx, g.ry + g.rh / 2 + 1);
        x.fillStyle = '#ffc04a'; x.fillText((v > 0 ? '+' : '') + v.toFixed(1) + ' VU', g.cx, g.ry + g.rh / 2);
        x.restore();
      });
    }
  };

  // ================= VU 2: DECK 90 analogico crema =================
  var VU_DECK = {
    ancho: function (h) { return Math.round(h * 3.75); },
    rango: [-60, 3], curva: 0.55, tau: 0.09,
    ang: function (db) { return ((db + 60) / 63 * 100 - 50) * Math.PI / 180; },
    geo: function (w, h, i) {
      var mw = (w - 40) / 2, x0 = 20 + i * mw;
      return { cx: x0 + mw * .5, cy: h * 1.02, rad: h * .92, base: h * .6, x0: x0, mw: mw };
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d');
      x.fillStyle = '#1b1a18'; redondo(x, 0, 0, w, h, 14); x.fill();
      var gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#c9a24a'); gr.addColorStop(.5, '#6b5222'); gr.addColorStop(1, '#a8823a');
      x.fillStyle = gr; redondo(x, 6, 6, w - 12, h - 12, 12); x.fill();
      x.save(); redondo(x, 12, 12, w - 24, h - 24, 10); x.clip();
      var gc = x.createRadialGradient(w / 2, h * .55, 20, w / 2, h * .5, w * .55);
      gc.addColorStop(0, '#fff3d2'); gc.addColorStop(.6, '#f7dea0'); gc.addColorStop(1, '#e7b862');
      x.fillStyle = gc; x.fillRect(0, 0, w, h);
      for (var i = 0; i < 2; i++) {
        var g = VU_DECK.geo(w, h, i);
        x.strokeStyle = '#222'; x.lineWidth = 2;
        var ext = Math.tan(VU_DECK.ang(3)) * (g.cy - g.base);
        x.beginPath(); x.moveTo(g.cx - ext - g.mw * .04, g.base); x.lineTo(g.cx + ext + g.mw * .04, g.base); x.stroke();
        for (var db = -60; db <= 3; db += (db < -10 ? 5 : (db < 0 ? 2.5 : 1))) {
          var a = VU_DECK.ang(db), rojo = db >= 0, mayor = db % 10 === 0 || db === 3;
          var largo = mayor ? h * .3 : h * .2;
          var x1 = g.cx + Math.tan(a) * (g.cy - g.base);
          x.strokeStyle = rojo ? '#e2261b' : '#1c1c1c'; x.lineWidth = mayor ? 2.6 : 1.6;
          x.beginPath(); x.moveTo(x1, g.base);
          x.lineTo(x1 + Math.sin(a) * largo, g.base - Math.cos(a) * largo); x.stroke();
          if (mayor) {
            var lr = largo + h * .1;
            x.fillStyle = rojo ? '#e2261b' : '#1c1c1c'; x.font = Math.round(h * .068) + 'px Arial, sans-serif';
            x.textAlign = 'center'; x.textBaseline = 'middle';
            x.fillText((db > 0 ? '+' : (db < 0 ? '−' : '')) + Math.abs(db), x1 + Math.sin(a) * lr, g.base - Math.cos(a) * lr);
          }
        }
        x.fillStyle = '#333'; x.font = Math.round(h * .05) + 'px Arial, sans-serif'; x.textAlign = 'center';
        x.fillText('dB', g.cx, g.base + h * .09);
        x.font = 'bold ' + Math.round(h * .035) + 'px Arial, sans-serif'; x.textAlign = 'left';
        x.fillText(i ? 'LEVEL R' : 'LEVEL L', g.x0 + g.mw * (i ? .14 : .05), h * .8);
      }
      x.textAlign = 'center'; x.font = 'bold ' + Math.round(h * .035) + 'px Arial, sans-serif'; x.fillStyle = '#333';
      x.fillText('DECK 90', w / 2, h * .8);
      x.restore();
      x.strokeStyle = 'rgba(0,0,0,.5)'; x.lineWidth = 2; redondo(x, 12, 12, w - 24, h - 24, 10); x.stroke();
      return c;
    },
    dibujar: function (x, cara, dbL, dbR) {
      var w = x.canvas.width, h = x.canvas.height;
      x.drawImage(cara, 0, 0);
      x.save(); redondo(x, 12, 12, w - 24, h - 24, 10); x.clip();
      [dbL, dbR].forEach(function (db, i) {
        var g = VU_DECK.geo(w, h, i), a = VU_DECK.ang(db), L = g.cy - h * .12;
        x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 4;
        x.beginPath(); x.moveTo(g.cx + 6, g.cy); x.lineTo(g.cx + 6 + Math.sin(a) * L, g.cy - Math.cos(a) * L + 4); x.stroke();
        x.strokeStyle = '#111'; x.lineWidth = 2.4;
        x.beginPath(); x.moveTo(g.cx, g.cy); x.lineTo(g.cx + Math.sin(a) * L, g.cy - Math.cos(a) * L); x.stroke();
      });
      x.restore();
    }
  };

  // ================= VU 3: LED Deck 90 =================
  var VU_LED = {
    ancho: function (h) { return Math.round(h * 3.3); },
    rango: [-40, 3], curva: 0.8, tau: 0.03,
    N: 28,
    db: function (i) { return -40 + 43 * (i + .5) / VU_LED.N; },
    geo: function (w, h) {
      var x0 = w * .085, x1 = w * .92, celda = (x1 - x0) / VU_LED.N;   // led-grande
      var alto = h * .26, y1 = h * .17, y2 = y1 + alto + h * .06;
      return { x0: x0, celda: celda, alto: alto, ys: [y1, y2] };
    },
    color: function (db, on) {
      if (db < -5.5) return on ? '#62f2dc' : '#14302d';
      if (db < 0.5) return on ? '#ffc94d' : '#302812';
      return on ? '#ff4b3e' : '#341716';
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), g = VU_LED.geo(w, h);
      x.fillStyle = '#0d0f10'; redondo(x, 0, 0, w, h, 16); x.fill();
      x.strokeStyle = '#3a3d42'; x.lineWidth = 2; redondo(x, 6, 6, w - 12, h - 12, 14); x.stroke();
      x.fillStyle = '#8a8f96'; x.font = 'bold ' + Math.round(h * .055) + 'px Arial, sans-serif'; x.textAlign = 'left';
      x.fillStyle = '#e8f6f4'; x.font = Math.round(h * .14) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('L', g.x0 / 2 + 4, g.ys[0] + g.alto / 2); x.fillText('R', g.x0 / 2 + 4, g.ys[1] + g.alto / 2);
      for (var f = 0; f < 2; f++) for (var i = 0; i < VU_LED.N; i++) {
        x.fillStyle = VU_LED.color(VU_LED.db(i), false);
        redondo(x, g.x0 + i * g.celda + 2, g.ys[f], g.celda - 4, g.alto, 5); x.fill();
      }
      [-40, -30, -20, -10, -5, 0, 3].forEach(function (db) {
        var px = g.x0 + (db + 40) / 43 * g.celda * VU_LED.N, yy = g.ys[1] + g.alto + h * .06;
        x.strokeStyle = '#8a8f96'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, yy - h * .03); x.lineTo(px, yy); x.stroke();
        x.fillStyle = db < -5 ? '#62f2dc' : (db <= 0 ? '#ffc94d' : '#ff4b3e');
        x.font = Math.round(h * .07) + 'px Arial, sans-serif';
        x.fillText((db > 0 ? '+' : (db < 0 ? '−' : '')) + Math.abs(db), px, yy + h * .06);
      });
      x.fillStyle = '#8a8f96'; x.textAlign = 'left'; x.fillText('dB', g.x0 + g.celda * VU_LED.N + w * .022, g.ys[1] + g.alto + h * .12);
      return c;
    },
    dibujar: function (x, cara, dbL, dbR, pkL, pkR, pL, pR) {
      var w = x.canvas.width, h = x.canvas.height, g = VU_LED.geo(w, h);
      x.drawImage(cara, 0, 0);
      [[dbL, pL], [dbR, pR]].forEach(function (m, f) {
        for (var i = 0; i < VU_LED.N; i++) {
          var d = VU_LED.db(i), on = d <= m[0], esPico = Math.abs(d - m[1]) < 43 / VU_LED.N / 2 + .01;
          if (!on && !esPico) continue;
          var col = VU_LED.color(d, true);
          x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 10;
          redondo(x, g.x0 + i * g.celda + 2, g.ys[f], g.celda - 4, g.alto, 5); x.fill();
        }
      });
      x.shadowBlur = 0;
    }
  };

  // ================= ESPECTROS =================
  function geomS(w, h) {
    var x0 = 34, x1 = w - 30, y0 = 56, y1 = h - 34, paso = (x1 - x0) / NB;
    return { x0: x0, y0: y0, y1: y1, paso: paso, ancho: paso * .78, SEG: 26, segH: (y1 - y0) / 26 };
  }
  var ESP = {
    fl: {
      zona: function (s, SEG) { return s < SEG * .62 ? 0 : (s < SEG * .85 ? 1 : 2); },
      on: ['#2ee078', '#f4e046', '#ff5a46'], off: ['rgba(46,224,120,.07)', 'rgba(244,224,70,.07)', 'rgba(255,90,70,.08)'],
      pico: function () { return AMBAR; },
      cara: function (w, h) {
        var c = lienzo(w, h), x = c.getContext('2d'), g = geomS(w, h);
        metal(x, w, h, 10);
        x.fillStyle = '#0b0d0c'; redondo(x, 10, 10, w - 20, h - 20, 6); x.fill();
        x.strokeStyle = '#b8862e'; x.lineWidth = 1.5; redondo(x, 16, 16, w - 32, h - 32, 4); x.stroke();
        x.fillStyle = '#e9e2cf'; x.font = 'bold 15px "Courier New", monospace'; x.textBaseline = 'middle';
        x.textAlign = 'left'; x.fillText('FL SPECTRUM', 30, 34);
        x.textAlign = 'right'; x.fillText('PEAK HOLD', w - 30, 34);
        x.beginPath(); x.arc(w - 30 - x.measureText('PEAK HOLD').width - 12, 34, 5, 0, Math.PI * 2); x.fillStyle = AMBAR; x.fill();
        ESP.apagados(x, g, ESP.fl);
        ESP.rotulos(x, g, h, '#c9c4b3');
        return c;
      }
    },
    showroom: {
      zona: function (s, SEG) { return s < SEG * .58 ? 0 : (s < SEG * .8 ? 1 : 2); },
      on: ['#33e6d0', '#8fd3ff', '#ff6ad5'], off: ['rgba(51,230,208,.06)', 'rgba(143,211,255,.06)', 'rgba(255,106,213,.07)'],
      pico: function (z) { return ['#4ff0dc', '#9ed8ff', '#ff7ddc'][z]; },
      cara: function (w, h) {
        var c = lienzo(w, h), x = c.getContext('2d'), g = geomS(w, h);
        metal(x, w, h, 10);
        x.fillStyle = '#081013'; redondo(x, 10, 10, w - 20, h - 20, 6); x.fill();
        x.strokeStyle = '#b8862e'; x.lineWidth = 1.5; redondo(x, 16, 16, w - 32, h - 32, 4); x.stroke();
        x.strokeStyle = 'rgba(120,200,220,.08)'; x.lineWidth = 1;
        [-12, -24, -36, -48, -60, -72].forEach(function (db, i) {
          var y = g.y0 + (i + 1) * (g.y1 - g.y0) / 7;
          x.beginPath(); x.moveTo(g.x0, y); x.lineTo(w - 26, y); x.stroke();
          x.fillStyle = 'rgba(160,210,220,.45)'; x.font = '10px "Courier New", monospace'; x.textAlign = 'left';
          x.fillText(db + 'dB', 20, y - 4);
        });
        x.fillStyle = '#7fe8dc'; x.font = 'bold 14px "Courier New", monospace'; x.textBaseline = 'middle';
        x.textAlign = 'left'; x.fillText('FL SHOWROOM', 30, 32);
        x.textAlign = 'right'; x.fillText('DIGITAL SPECTRUM', w - 30, 50);
        var ley = [['#33e6d0', 'LOW'], ['#33e6d0', 'MID'], ['#33e6d0', 'HIGH'], ['#ff6ad5', 'PEAK']];
        x.font = '10px "Courier New", monospace';
        ley.forEach(function (l, i) {
          var lx = w - 330 + i * 80;
          x.beginPath(); x.arc(lx, 28, 4, 0, Math.PI * 2); x.fillStyle = l[0]; x.fill();
          x.fillStyle = '#9fd8d0'; x.textAlign = 'left'; x.fillText(l[1], lx + 9, 28);
        });
        ESP.apagados(x, g, ESP.showroom);
        ESP.rotulos(x, g, h, '#8fb9bd');
        return c;
      }
    },
    apagados: function (x, g, sk) {
      for (var b = 0; b < NB; b++) {
        var bx = g.x0 + b * g.paso + (g.paso - g.ancho) / 2;
        for (var s = 0; s < g.SEG; s++) {
          x.fillStyle = sk.off[sk.zona(s, g.SEG)];
          x.fillRect(bx, g.y1 - (s + 1) * g.segH + 1, g.ancho, g.segH - 2);
        }
      }
    },
    rotulos: function (x, g, h, col) {
      x.fillStyle = col; x.font = 'bold 12px "Courier New", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (var k = 0; k < NB; k += 2) x.fillText(ROT[k], g.x0 + k * g.paso + g.paso / 2, h - 20);
    },
    dibujar: function (x, cara, sk) {
      var w = x.canvas.width, h = x.canvas.height, g = geomS(w, h);
      x.drawImage(cara, 0, 0);
      for (var b = 0; b < NB; b++) {
        var bx = g.x0 + b * g.paso + (g.paso - g.ancho) / 2, n = Math.round(barras[b] * g.SEG);
        for (var s = 0; s < n; s++) {
          x.fillStyle = sk.on[sk.zona(s, g.SEG)];
          x.fillRect(bx, g.y1 - (s + 1) * g.segH + 1, g.ancho, g.segH - 2);
        }
        var p = Math.round(picos[b] * g.SEG);
        if (p > 0) {
          x.fillStyle = sk.pico(sk.zona(p - 1, g.SEG));
          x.fillRect(bx, g.y1 - p * g.segH - 1, g.ancho, Math.max(3, g.segH * .4));
        }
      }
    }
  };

  // ================= DECK 90 COMPLETOS v2 (con cache de graficos: fluido y nitido) =================
  var info = {}, infoT = 0, angReel = 0, angL = 0, angR = 0;
  var CACHE = {}, nCache = 0;
  function cache(clave, w, h, pintar) {
    var c = CACHE[clave];
    if (c) return c;
    if (++nCache > 400) { CACHE = {}; nCache = 1; }
    c = lienzo(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
    pintar(c.getContext('2d'), c.width, c.height);
    CACHE[clave] = c;
    return c;
  }
  function txtAjustado(x, t, maxW) {
    t = String(t || '');
    if (x.measureText(t).width <= maxW) return t;
    while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function mmss(seg) {
    seg = Math.max(0, Math.floor(seg || 0));
    var m = Math.floor(seg / 60) % 100, s = seg % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function transcurrido() {
    var s = (info.seek || 0) / 1000;
    if (info.estado === 'play') s += (Date.now() - infoT) / 1000;
    return s;
  }
  function tornillo(x, cx, cy, r) {
    var g = x.createRadialGradient(cx - r * .35, cy - r * .35, r * .1, cx, cy, r);
    g.addColorStop(0, '#f0f1f3'); g.addColorStop(.6, '#9a9da3'); g.addColorStop(1, '#4a4d52');
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.arc(cx + .6, cy + .8, r * 1.08, 0, Math.PI * 2); x.fill();
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(30,32,36,.9)'; x.lineWidth = Math.max(1, r * .28);
    x.beginPath(); x.moveTo(cx - r * .62, cy - r * .2); x.lineTo(cx + r * .62, cy + r * .2); x.stroke();
  }
  function cepillado(x, X, Y, W, H, c1, c2) {
    var g = x.createLinearGradient(0, Y, 0, Y + H); g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g; x.fillRect(X, Y, W, H);
    for (var yy = Y; yy < Y + H; yy += 1) {
      x.globalAlpha = .025 + ((yy * 7919) % 13) / 13 * .035;
      x.fillStyle = (yy % 2) ? '#fff' : '#000'; x.fillRect(X, yy, W, 1);
    }
    x.globalAlpha = 1;
  }
  function bisel(x, X, Y, W, H, R, claro) {
    x.strokeStyle = claro ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.07)'; x.lineWidth = 1;
    redondo(x, X + .5, Y + .5, W - 1, H - 1, R); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,.6)'; redondo(x, X - .5, Y - .5, W + 1, H + 1, R + 1); x.stroke();
  }
  function perilla(x, cx, cy, r) {
    x.fillStyle = 'rgba(0,0,0,.55)'; x.beginPath(); x.arc(cx + 2, cy + 4, r + 4, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#0b0c0e'; x.beginPath(); x.arc(cx, cy, r + 3, 0, Math.PI * 2); x.fill();
    var g = x.createConicGradient ? x.createConicGradient(0, cx, cy) : null;
    if (g) {
      [[0, '#2a2c30'], [.12, '#6b6f77'], [.25, '#2a2c30'], [.37, '#5d6169'], [.5, '#25272b'], [.62, '#686c74'], [.75, '#26282c'], [.87, '#5a5e66'], [1, '#2a2c30']]
        .forEach(function (p) { g.addColorStop(p[0], p[1]); });
      x.fillStyle = g;
    } else x.fillStyle = '#3a3c41';
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    var gt = x.createRadialGradient(cx - r * .3, cy - r * .35, r * .05, cx, cy, r * .78);
    gt.addColorStop(0, '#4a4d54'); gt.addColorStop(1, '#16171a');
    x.fillStyle = gt; x.beginPath(); x.arc(cx, cy, r * .74, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.1)'; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, r * .74, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = '#e8e9ec'; x.lineWidth = Math.max(2, r * .07); x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx + r * .2, cy - r * .3); x.lineTo(cx + r * .4, cy - r * .62); x.stroke();
  }
  // ---- iconos vectoriales de la botonera ----
  function icono(x, tipo, cx, cy, s, color) {
    x.fillStyle = color; x.beginPath();
    function tri(dx, dir) { x.moveTo(cx + dx - dir * s * .35, cy - s * .38); x.lineTo(cx + dx + dir * s * .35, cy); x.lineTo(cx + dx - dir * s * .35, cy + s * .38); x.closePath(); }
    if (tipo === 'play') tri(s * .05, 1);
    else if (tipo === 'rew') { tri(-s * .32, -1); tri(s * .32, -1); }
    else if (tipo === 'ffw') { tri(-s * .32, 1); tri(s * .32, 1); }
    else if (tipo === 'stop') x.rect(cx - s * .3, cy - s * .3, s * .6, s * .6);
    else if (tipo === 'pause') { x.rect(cx - s * .32, cy - s * .36, s * .22, s * .72); x.rect(cx + s * .1, cy - s * .36, s * .22, s * .72); }
    else if (tipo === 'rec') x.arc(cx, cy, s * .3, 0, Math.PI * 2);
    x.fill();
  }
  function boton(x, X, Y, W, H, tipo, encendido, color) {
    x.fillStyle = '#050506'; redondo(x, X - 2, Y - 2, W + 4, H + 4, 6); x.fill();
    var g = x.createLinearGradient(0, Y, 0, Y + H);
    g.addColorStop(0, encendido ? '#5c6066' : '#6a6e75'); g.addColorStop(.08, '#4a4d53'); g.addColorStop(.55, '#33363a'); g.addColorStop(1, '#25272b');
    x.fillStyle = g; redondo(x, X, Y, W, H, 5); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 1; x.beginPath(); x.moveTo(X + 5, Y + 1.5); x.lineTo(X + W - 5, Y + 1.5); x.stroke();
    var col = encendido ? color : '#c5c8ce';
    if (encendido) { x.shadowColor = color; x.shadowBlur = 12; }
    icono(x, tipo, X + W / 2, Y + H * .47, H * .42, col);
    x.shadowBlur = 0;
    if (encendido) {
      x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 8;
      x.fillRect(X + W * .32, Y + H - 6, W * .36, 2.5); x.shadowBlur = 0;
    }
  }
  function botonCache(tipo, W, H, on, color) {
    return cache('btn|' + tipo + '|' + W + '|' + H + '|' + on + '|' + color, W + 16, H + 16, function (x) {
      boton(x, 8, 8, W, H, tipo, on, color);
    });
  }
  // ---- LED: celdas encendidas pre-dibujadas con su brillo ----
  function colorLED(d) { return d < -6 ? '#6ff5e2' : (d < 0.5 ? '#ffc94d' : '#ff4b3e'); }
  function celdaOn(col, w, h) {
    return cache('led|' + col + '|' + w + '|' + h, w + 16, h + 16, function (x) {
      x.shadowColor = col; x.shadowBlur = 9; x.fillStyle = col; redondo(x, 8, 8, w, h, Math.min(2, h / 3)); x.fill();
      x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(9, 8.5, w - 2, Math.max(1, h * .22));
    });
  }
  function celdasApagadas(x, X, Y, W, H, n, gap) {
    var c = W / n;
    for (var i = 0; i < n; i++) {
      var d = -40 + 43 * (i + .5) / n;
      x.fillStyle = d < -6 ? 'rgba(111,245,226,.085)' : (d < 0.5 ? 'rgba(255,201,77,.11)' : 'rgba(255,75,62,.13)');
      redondo(x, X + i * c + gap / 2, Y, c - gap, H, Math.min(2, H / 3)); x.fill();
    }
  }
  function celdasEncendidas(x, X, Y, W, H, n, db, gap) {
    var c = W / n, cw = Math.round(c - gap), ch = Math.round(H);
    for (var i = 0; i < n; i++) {
      var d = -40 + 43 * (i + .5) / n;
      if (d > db) break;
      x.drawImage(celdaOn(colorLED(d), cw, ch), Math.round(X + i * c + gap / 2) - 8, Math.round(Y) - 8);
    }
  }
  // ---- 7 segmentos (VFD) con segmentos fantasma ----
  var SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd', '-': 'g', ' ': '' };
  function segmento(x, s, X, Y, w, h, t) {
    var hw = w, hh = h / 2, k = t * .5;
    function horiz(y) { x.beginPath(); x.moveTo(X + k, y); x.lineTo(X + k * 2, y - k); x.lineTo(X + hw - k * 2, y - k); x.lineTo(X + hw - k, y); x.lineTo(X + hw - k * 2, y + k); x.lineTo(X + k * 2, y + k); x.closePath(); x.fill(); }
    function vert(xx, y0, y1) { x.beginPath(); x.moveTo(xx, y0 + k); x.lineTo(xx + k, y0 + k * 2); x.lineTo(xx + k, y1 - k * 2); x.lineTo(xx, y1 - k); x.lineTo(xx - k, y1 - k * 2); x.lineTo(xx - k, y0 + k * 2); x.closePath(); x.fill(); }
    if (s === 'a') horiz(Y + k); if (s === 'g') horiz(Y + hh); if (s === 'd') horiz(Y + h - k);
    if (s === 'f') vert(X + k, Y, Y + hh); if (s === 'b') vert(X + hw - k, Y, Y + hh);
    if (s === 'e') vert(X + k, Y + hh, Y + h); if (s === 'c') vert(X + hw - k, Y + hh, Y + h);
  }
  function digitos(txt, alto, color) {
    var w = alto * .52, gap = alto * .16, t = Math.max(3, alto * .13), colon = alto * .28;
    var ancho = 0;
    for (var i = 0; i < txt.length; i++) ancho += txt[i] === ':' ? colon : w + gap;
    return cache('7s|' + txt + '|' + alto + '|' + color, ancho + 24, alto + 24, function (x) {
      var X = 12, Y = 12;
      for (var i = 0; i < txt.length; i++) {
        var ch = txt[i];
        if (ch === ':') {
          x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 10;
          x.beginPath(); x.arc(X + colon / 2 - gap / 2, Y + alto * .32, t * .55, 0, Math.PI * 2); x.arc(X + colon / 2 - gap / 2, Y + alto * .7, t * .55, 0, Math.PI * 2); x.fill();
          x.shadowBlur = 0; X += colon; continue;
        }
        var on = SEG[ch] || '';
        'abcdefg'.split('').forEach(function (s) {
          var lit = on.indexOf(s) >= 0;
          x.fillStyle = lit ? color : 'rgba(111,245,226,.06)';
          x.shadowColor = color; x.shadowBlur = lit ? 12 : 0;
          segmento(x, s, X, Y, w, alto, t);
        });
        x.shadowBlur = 0; X += w + gap;
      }
    });
  }
  var medidor = lienzo(4, 4).getContext('2d');
  function texto(txt, font, color, glow) {
    var clave = 'tx|' + txt + '|' + font + '|' + color + '|' + (glow ? 1 : 0);
    if (CACHE[clave]) return CACHE[clave];
    medidor.font = font;
    var w = Math.ceil(medidor.measureText(txt).width) + 20, h = Math.ceil(parseFloat(font.match(/(\d+)px/)[1]) * 1.5) + 12;
    return cache(clave, w, h, function (x) {
      x.font = font; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = color;
      if (glow) { x.shadowColor = color; x.shadowBlur = 8; }
      x.fillText(txt, 10, h / 2);
    });
  }
  function ponerTexto(x, img, X, Y, alinear) {   // Y = centro vertical
    var dx = alinear === 'right' ? X - img.width + 10 : (alinear === 'center' ? X - img.width / 2 : X - 10);
    x.drawImage(img, Math.round(dx), Math.round(Y - img.height / 2));
  }

  // ---------- Cassette compacto realista (proporcion 100,4 x 63,8 mm), base en cache ----------
  function cassetteBase(W, H, titulo, artista) {
    return cache('cas|' + W + '|' + H + '|' + titulo + '|' + artista, W, H, function (x) {
      var r = W * .035, X = 0, Y = 0;
      var gc = x.createLinearGradient(0, 0, 0, H);
      gc.addColorStop(0, '#3d3e42'); gc.addColorStop(.5, '#242528'); gc.addColorStop(1, '#2f3034');
      x.fillStyle = gc; redondo(x, 0, 0, W, H, r); x.fill();
      for (var yy = 3; yy < H - 2; yy += 2) { x.globalAlpha = .035; x.fillStyle = '#fff'; x.fillRect(4, yy, W - 8, 1); }
      x.globalAlpha = 1;
      x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 1.2; redondo(x, .6, .6, W - 1.2, H - 1.2, r); x.stroke();
      var lx = W * .065, ly = H * .075, lw = W * .87, lh = H * .56;
      var gl = x.createLinearGradient(0, ly, 0, ly + lh); gl.addColorStop(0, '#f6f1e4'); gl.addColorStop(1, '#e6dfcd');
      x.fillStyle = gl; redondo(x, lx, ly, lw, lh, W * .012); x.fill();
      x.fillStyle = '#d24b2a'; x.fillRect(lx, ly + lh * .80, lw, lh * .07);
      x.fillStyle = '#e9a13a'; x.fillRect(lx, ly + lh * .87, lw, lh * .05);
      x.strokeStyle = 'rgba(80,70,60,.35)'; x.lineWidth = 1;
      [.22, .37].forEach(function (f) { x.beginPath(); x.moveTo(lx + lw * .1, ly + lh * f); x.lineTo(lx + lw * .95, ly + lh * f); x.stroke(); });
      x.fillStyle = '#2b2620'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
      x.font = 'bold ' + Math.round(H * .078) + 'px "Comic Sans MS", "Segoe Print", cursive, sans-serif';
      x.fillText(txtAjustado(x, titulo || '', lw * .82), lx + lw * .11, ly + lh * .2);
      x.font = Math.round(H * .058) + 'px "Comic Sans MS", "Segoe Print", cursive, sans-serif';
      x.fillText(txtAjustado(x, artista || '', lw * .82), lx + lw * .11, ly + lh * .345);
      x.font = 'bold ' + Math.round(H * .11) + 'px Arial, sans-serif'; x.fillStyle = '#c23a1e';
      x.fillText('A', lx + lw * .025, ly + lh * .27);
      x.font = 'bold ' + Math.round(H * .055) + 'px Arial, sans-serif'; x.fillStyle = '#5a5248'; x.textAlign = 'right';
      x.fillText('C90', lx + lw * .97, ly + lh * .74);
      x.textAlign = 'left'; x.fillText('DECK 90  ·  TYPE IV', lx + lw * .03, ly + lh * .74);
      var wx = W * .27, wy = H * .305, ww = W * .46, wh = H * .215;
      x.fillStyle = '#efe9da'; redondo(x, wx - W * .015, wy - H * .02, ww + W * .03, wh + H * .04, W * .02); x.fill();
      var by = H * .7;
      x.fillStyle = '#1b1c1e';
      x.beginPath(); x.moveTo(W * .17, H); x.lineTo(W * .23, by); x.lineTo(W * .77, by); x.lineTo(W * .83, H); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.1)'; x.stroke();
      x.fillStyle = '#060606';
      [.31, .69].forEach(function (f) { x.beginPath(); x.arc(W * f, H * .86, W * .022, 0, Math.PI * 2); x.fill(); });
      [.39, .61].forEach(function (f) { x.fillRect(W * f - W * .018, H * .8, W * .036, H * .1); });
      x.fillRect(W * .46, H * .79, W * .08, H * .09);
      x.fillStyle = '#4a3324'; x.fillRect(W * .25, H * .955, W * .5, H * .018);
      [[W * .04, H * .07], [W * .96, H * .07], [W * .04, H * .93], [W * .96, H * .93], [W * .5, H * .73]]
        .forEach(function (p) { tornillo(x, p[0], p[1], W * .016); });
    });
  }
  function bobina(rad, hub) {
    rad = Math.round(rad);
    return cache('bob|' + rad + '|' + Math.round(hub), rad * 2 + 2, rad * 2 + 2, function (x, w) {
      var c = w / 2;
      var g = x.createRadialGradient(c, c, hub, c, c, rad);
      g.addColorStop(0, '#4c3526'); g.addColorStop(.7, '#3a281c'); g.addColorStop(1, '#271a11');
      x.fillStyle = g; x.beginPath(); x.arc(c, c, rad, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(255,220,180,.07)'; x.lineWidth = 1;
      for (var rr = hub + 2; rr < rad; rr += 2.2) { x.beginPath(); x.arc(c, c, rr, 0, Math.PI * 2); x.stroke(); }
      x.strokeStyle = 'rgba(255,235,210,.18)'; x.beginPath(); x.arc(c, c, rad - .5, Math.PI * 1.1, Math.PI * 1.6); x.stroke();
    });
  }
  function cassette(x, X, Y, W, H, prog, ang, titulo, artista) {
    W = Math.round(W); H = Math.round(H); X = Math.round(X); Y = Math.round(Y);
    x.drawImage(cassetteBase(W, H, titulo, artista), X, Y);
    var wx = X + W * .27, wy = Y + H * .305, ww = W * .46, wh = H * .215;
    x.save(); redondo(x, wx, wy, ww, wh, W * .018); x.clip();
    x.fillStyle = '#111113'; x.fillRect(wx, wy, ww, wh);
    var hub = W * .052, maxR = W * .155;
    var rL = hub + (maxR - hub) * Math.sqrt(Math.max(0, 1 - prog)), rR = hub + (maxR - hub) * Math.sqrt(Math.max(0, prog));
    var cy = Y + H * .41, cxL = X + W * .335, cxR = X + W * .665;
    var bL = bobina(rL, hub), bR = bobina(rR, hub);
    x.drawImage(bL, cxL - bL.width / 2, cy - bL.height / 2); x.drawImage(bR, cxR - bR.width / 2, cy - bR.height / 2);
    x.drawImage(cache('vidrio|' + Math.round(ww) + '|' + Math.round(wh), ww, wh, function (v, w, h) {
      var gv = v.createLinearGradient(0, 0, 0, h);
      gv.addColorStop(0, 'rgba(255,255,255,.18)'); gv.addColorStop(.45, 'rgba(255,255,255,.03)'); gv.addColorStop(1, 'rgba(0,0,0,.25)');
      v.fillStyle = gv; v.fillRect(0, 0, w, h);
      v.fillStyle = 'rgba(255,255,255,.06)'; v.beginPath(); v.moveTo(w * .1, 0); v.lineTo(w * .32, 0); v.lineTo(w * .18, h); v.lineTo(0, h); v.closePath(); v.fill();
    }), wx, wy);
    x.restore();
    x.strokeStyle = '#0b0b0c'; x.lineWidth = 1.5; redondo(x, wx, wy, ww, wh, W * .018); x.stroke();
    [cxL, cxR].forEach(function (cx, i) {
      x.save(); x.translate(cx, cy);
      x.drawImage(cache('hub|' + Math.round(hub), hub * 2 + 4, hub * 2 + 4, function (v, w) {
        var c = w / 2;
        var g = v.createRadialGradient(c - hub * .3, c - hub * .3, 1, c, c, hub);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#d9d4c9');
        v.fillStyle = g; v.beginPath(); v.arc(c, c, hub, 0, Math.PI * 2); v.fill();
        v.strokeStyle = '#9b958a'; v.lineWidth = 1; v.beginPath(); v.arc(c, c, hub, 0, Math.PI * 2); v.stroke();
        v.fillStyle = '#151515'; v.beginPath(); v.arc(c, c, hub * .62, 0, Math.PI * 2); v.fill();
      }), -hub - 2, -hub - 2);
      x.rotate(i ? angR : angL);
      x.fillStyle = '#f2efe8';
      for (var k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.fillRect(-hub * .1, hub * .3, hub * .2, hub * .34); }
      x.restore();
    });
  }

  // ---------- display VFD comun ----------
  function pintarDisplay(x, d) {
    x.fillStyle = '#000'; redondo(x, d.x - 3, d.y - 3, d.w + 6, d.h + 6, 10); x.fill();
    var g = x.createLinearGradient(0, d.y, 0, d.y + d.h);
    g.addColorStop(0, '#05110f'); g.addColorStop(.5, '#020807'); g.addColorStop(1, '#040b0a');
    x.fillStyle = g; redondo(x, d.x, d.y, d.w, d.h, 8); x.fill();
    x.save(); redondo(x, d.x, d.y, d.w, d.h, 8); x.clip();
    x.fillStyle = 'rgba(111,245,226,.025)';
    for (var yy = d.y + 2; yy < d.y + d.h; yy += 3) x.fillRect(d.x, yy, d.w, 1);
    var gl = x.createLinearGradient(d.x, d.y, d.x, d.y + d.h * .5);
    gl.addColorStop(0, 'rgba(255,255,255,.08)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gl; x.fillRect(d.x, d.y, d.w, d.h * .5);
    x.restore();
    x.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = 3; redondo(x, d.x + 1.5, d.y + 1.5, d.w - 3, d.h - 3, 7); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; redondo(x, d.x - 2.5, d.y - 2.5, d.w + 5, d.h + 5, 10); x.stroke();
  }
  var CYAN = '#6ff5e2';

  // ---------- Modelo A: DECK 90 negro ----------
  var DECK_NEGRO = {
    completo: true, rango: [-40, 3], curva: 0.8, tau: 0.04,
    geo: function (w, h) {
      var win = { x: 22, y: 38, w: Math.round(h * 1.28), h: h - 56 };
      var dx0 = win.x + win.w + 20, dx1 = w - Math.round(h * .82);
      return { win: win, disp: { x: dx0, y: 38, w: dx1 - dx0, h: Math.round(h * .52) },
               tr: { x: dx0 + 26, y: 38 + Math.round(h * .52) + 26, w: dx1 - dx0 - 52, h: Math.round(h * .18) }, der: dx1 };
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), g = DECK_NEGRO.geo(w, h), d = g.disp, v = g.win;
      x.fillStyle = '#08090a'; redondo(x, 0, 0, w, h, 10); x.fill();
      cepillado(x, 4, 4, w - 8, h - 8, '#303236', '#18191b');
      bisel(x, 4, 4, w - 8, h - 8, 8, true);
      [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]].forEach(function (p) { tornillo(x, p[0], p[1], 5.5); });
      x.fillStyle = '#d4d7dc'; x.font = '600 17px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillText('D E C K   9 0', 34, 21);
      x.fillStyle = '#90939a'; x.font = '11px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'right';
      x.fillText('SD-1A  ·  3-HEAD CASSETTE DECK  ·  DUAL CAPSTAN  ·  DOLBY B-C NR  ·  HX PRO', w - 34, 21);
      var ln = x.createLinearGradient(20, 0, w - 20, 0);
      ln.addColorStop(0, 'rgba(255,255,255,0)'); ln.addColorStop(.5, 'rgba(255,255,255,.12)'); ln.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = ln; x.fillRect(20, 31, w - 40, 1);
      x.fillStyle = '#050505'; redondo(x, v.x - 3, v.y - 3, v.w + 6, v.h + 6, 10); x.fill();
      x.fillStyle = '#0d0e0f'; redondo(x, v.x, v.y, v.w, v.h, 8); x.fill();
      bisel(x, v.x, v.y, v.w, v.h, 8, false);
      pintarDisplay(x, d);
      x.fillStyle = CYAN; x.font = 'bold ' + Math.round(d.h * .075) + 'px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'left';
      x.globalAlpha = .9;
      x.fillText('L', d.x + 20, d.y + d.h * .645); x.fillText('R', d.x + 20, d.y + d.h * .785);
      x.globalAlpha = 1;
      celdasApagadas(x, d.x + 42, d.y + d.h * .6, d.w - 66, d.h * .085, 56, 2.5);
      celdasApagadas(x, d.x + 42, d.y + d.h * .74, d.w - 66, d.h * .085, 56, 2.5);
      x.font = Math.round(d.h * .062) + 'px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'center';
      [-40, -30, -20, -10, -6, -3, 0, 3].forEach(function (db) {
        x.fillStyle = db < -6 ? 'rgba(111,245,226,.75)' : (db < 0.5 ? 'rgba(255,201,77,.85)' : 'rgba(255,75,62,.9)');
        x.fillText((db > 0 ? '+' : '') + db, d.x + 42 + (db + 40) / 43 * (d.w - 66), d.y + d.h * .9);
      });
      x.fillStyle = '#80838a'; x.font = 'bold 11px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'left';
      x.fillText('T R A N S P O R T', g.tr.x, g.tr.y - 12);
      var ln2 = x.createLinearGradient(g.tr.x + 130, 0, g.tr.x + g.tr.w, 0);
      ln2.addColorStop(0, 'rgba(255,255,255,.1)'); ln2.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = ln2; x.fillRect(g.tr.x + 130, g.tr.y - 12, g.tr.w - 130, 1);
      var cx = g.der + h * .26, cy = h * .36, r = h * .16;
      perilla(x, cx, cy, r); perilla(x, cx + h * .36, cy, r * .66);
      x.fillStyle = '#1e2023'; redondo(x, cx - r * .62, h * .72, r * 1.15, r * .68, 4); x.fill();
      bisel(x, cx - r * .62, h * .72, r * 1.15, r * .68, 4, true);
      var jx = cx + h * .36, jy = h * .755;
      var gj = x.createRadialGradient(jx, jy, 1, jx, jy, r * .42);
      gj.addColorStop(0, '#000'); gj.addColorStop(.55, '#111'); gj.addColorStop(.6, '#cfd2d7'); gj.addColorStop(.85, '#7d8086'); gj.addColorStop(1, '#2a2c30');
      x.fillStyle = gj; x.beginPath(); x.arc(jx, jy, r * .42, 0, Math.PI * 2); x.fill();
      return c;
    },
    dibujar: function (x, cara, dbL, dbR) {
      var w = x.canvas.width, h = x.canvas.height, g = DECK_NEGRO.geo(w, h), v = g.win, d = g.disp;
      x.drawImage(cara, 0, 0);
      var tocando = info.estado === 'play', t = transcurrido();
      var cw = Math.min(v.w - 18, (v.h - 14) * 1.574), ch = cw / 1.574;
      var prog = info.dur > 0 ? Math.min(1, t / info.dur) : ((Date.now() / 1000) % 2700) / 2700;
      cassette(x, v.x + (v.w - cw) / 2, v.y + (v.h - ch) / 2, cw, ch, prog, angReel, info.titulo || 'Deck 90', info.artista || '');
      x.drawImage(cache('vent|' + v.w + '|' + v.h, v.w, v.h, function (q, ww, hh) {
        var gv = q.createLinearGradient(0, 0, ww, hh);
        gv.addColorStop(0, 'rgba(255,255,255,.08)'); gv.addColorStop(.35, 'rgba(255,255,255,0)');
        q.fillStyle = gv; redondo(q, 0, 0, ww, hh, 8); q.fill();
      }), v.x, v.y);
      // display: contador 7 segmentos, estado, titulo, restante, niveles
      var dig = digitos(mmss(t), Math.round(d.h * .3), CYAN);
      x.drawImage(dig, d.x + 10, d.y + d.h * .02);
      var cx2 = d.x + 10 + dig.width + 6, fz = Math.round(d.h * .085);
      ponerTexto(x, texto(tocando ? 'PLAY ▶' : (info.estado === 'pause' ? 'PAUSE ❚❚' : 'STOP ■'), 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', CYAN, true), cx2, d.y + d.h * .17);
      ponerTexto(x, texto('METAL', 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', CYAN, true), cx2, d.y + d.h * .31);
      ponerTexto(x, texto(String(info.calidad || '').toUpperCase(), fz + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.7)', false), cx2, d.y + d.h * .44);
      var colT = cx2 + d.w * .15, maxT = d.x + d.w - colT - d.w * .2;
      var ft = 'bold ' + Math.round(d.h * .11) + 'px "DejaVu Sans", Arial, sans-serif', fa = Math.round(d.h * .085) + 'px "DejaVu Sans", Arial, sans-serif';
      var m = x.font; x.font = ft;
      var tt = txtAjustado(x, String(info.titulo || '').toUpperCase(), maxT); x.font = fa;
      var aa = txtAjustado(x, String(info.artista || '').toUpperCase(), maxT); x.font = m;
      ponerTexto(x, texto(tt, ft, CYAN, true), colT, d.y + d.h * .19);
      ponerTexto(x, texto(aa, fa, '#43cdb9', false), colT, d.y + d.h * .34);
      ponerTexto(x, texto('TYPE  I  II  IV', 'bold ' + Math.round(d.h * .068) + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.75)', false), d.x + 20, d.y + d.h * .51);
      ponerTexto(x, texto('NR OFF', 'bold ' + Math.round(d.h * .068) + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.75)', false), d.x + d.w * .62, d.y + d.h * .51, 'right');
      if (info.dur > 0 && info.dur > t) {
        var rem = digitos(mmss(info.dur - t), Math.round(d.h * .2), CYAN);
        x.drawImage(rem, d.x + d.w - rem.width - 4, d.y + d.h * .14);
        ponerTexto(x, texto('REMAIN', 'bold ' + Math.round(d.h * .07) + 'px "DejaVu Sans", Arial, sans-serif', CYAN, true), d.x + d.w - rem.width - 6, d.y + d.h * .26, 'right');
      }
      celdasEncendidas(x, d.x + 42, d.y + d.h * .6, d.w - 66, d.h * .085, 56, dbL, 2.5);
      celdasEncendidas(x, d.x + 42, d.y + d.h * .74, d.w - 66, d.h * .085, 56, dbR, 2.5);
      // botonera
      var tipos = ['rew', 'play', 'stop', 'ffw', 'pause', 'rec'], bw = g.tr.w / 6;
      tipos.forEach(function (tp, i) {
        var on = (i === 1 && tocando) || (i === 4 && info.estado === 'pause');
        var bW = Math.round(bw - 10), bH = g.tr.h;
        x.drawImage(botonCache(tp, bW, bH, on, i === 1 ? '#45ef74' : (i === 5 ? '#ff4b3e' : AMBAR)), Math.round(g.tr.x + i * bw + 5) - 8, g.tr.y - 8);
      });
      var cx = g.der + h * .26, r = h * .16;
      x.drawImage(cache('ledpw', 24, 24, function (q) { q.fillStyle = '#45ff74'; q.shadowColor = '#45ff74'; q.shadowBlur = 9; q.beginPath(); q.arc(12, 12, 4, 0, Math.PI * 2); q.fill(); }),
        cx + r * .78 - 12, h * .72 + r * .34 - 12);
    }
  };

  // ---------- Modelo B: DECK 90 REEL (cassette plateado, carretes dorados) ----------
  function carreteOro(r) {
    r = Math.round(r);
    return cache('oro|' + r, r * 2 + 4, r * 2 + 4, function (x, w) {
      var c = w / 2;
      x.translate(c, c);
      x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(1.5, 2, r, 0, Math.PI * 2); x.fill();
      var g = x.createConicGradient ? x.createConicGradient(-.4, 0, 0) : null;
      if (g) {
        [[0, '#b07a17'], [.12, '#ffe39a'], [.25, '#c8901f'], [.4, '#f7cf6a'], [.55, '#a8710f'], [.7, '#ffdf8a'], [.85, '#c48b1d'], [1, '#b07a17']]
          .forEach(function (p) { g.addColorStop(p[0], p[1]); });
        x.fillStyle = g;
      } else x.fillStyle = '#d9a43a';
      x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(90,55,5,.8)'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, r - .8, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = 'rgba(255,240,200,.5)'; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, r * .9, Math.PI * 1.05, Math.PI * 1.55); x.stroke();
      // ventanas: se ve la cinta oscura adentro
      for (var i = 0; i < 3; i++) {
        x.rotate(Math.PI * 2 / 3);
        x.beginPath(); x.arc(0, 0, r * .84, -0.52, 0.52); x.arc(0, 0, r * .4, 0.52, -0.52, true); x.closePath();
        var gt = x.createRadialGradient(0, 0, r * .4, 0, 0, r * .84);
        gt.addColorStop(0, '#3b2a1c'); gt.addColorStop(.6, '#22170f'); gt.addColorStop(1, '#0d0906');
        x.fillStyle = gt; x.fill();
        x.strokeStyle = 'rgba(70,40,5,.9)'; x.lineWidth = 1.2; x.stroke();
      }
      var gh = x.createRadialGradient(-r * .08, -r * .08, 1, 0, 0, r * .3);
      gh.addColorStop(0, '#fbf6ea'); gh.addColorStop(1, '#c9bfa6');
      x.fillStyle = gh; x.beginPath(); x.arc(0, 0, r * .3, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#6b5e45'; x.beginPath(); x.arc(0, 0, r * .11, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#efe8d6';
      for (var k = 0; k < 3; k++) { x.rotate(Math.PI * 2 / 3); x.fillRect(-r * .03, r * .11, r * .06, r * .09); }
    });
  }
  var DECK_REEL = {
    completo: true, rango: [-40, 3], curva: 0.8, tau: 0.04,
    geo: function (w, h) {
      var cas = { x: 24, y: 22, w: Math.round(h * 1.62), h: h - 44 };
      var dx0 = cas.x + cas.w + 24;
      return { cas: cas, disp: { x: dx0, y: 28, w: w - dx0 - 28, h: Math.round(h * .52) }, tr: { y: 28 + Math.round(h * .52) + 22, h: Math.round(h * .2) } };
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), g = DECK_REEL.geo(w, h), k = g.cas, d = g.disp;
      var gm = x.createLinearGradient(0, 0, 0, h);
      gm.addColorStop(0, '#e6e8eb'); gm.addColorStop(.48, '#a3a7ae'); gm.addColorStop(.52, '#b7bbc1'); gm.addColorStop(1, '#d3d6da');
      x.fillStyle = gm; redondo(x, 0, 0, w, h, 10); x.fill();
      cepillado(x, 9, 9, w - 18, h - 18, '#2c2e31', '#18191b');
      bisel(x, 9, 9, w - 18, h - 18, 6, true);
      // cassette plateado
      x.fillStyle = 'rgba(0,0,0,.5)'; redondo(x, k.x + 3, k.y + 5, k.w, k.h, 12); x.fill();
      var gs = x.createLinearGradient(0, k.y, 0, k.y + k.h);
      gs.addColorStop(0, '#f7f8fa'); gs.addColorStop(.35, '#d3d6db'); gs.addColorStop(.65, '#bfc3c9'); gs.addColorStop(1, '#e6e8eb');
      x.fillStyle = gs; redondo(x, k.x, k.y, k.w, k.h, 12); x.fill();
      for (var xx = k.x + 2; xx < k.x + k.w - 2; xx += 2) { x.globalAlpha = .05; x.fillStyle = (xx % 4) ? '#fff' : '#555'; x.fillRect(xx, k.y + 2, 1, k.h - 4); }
      x.globalAlpha = 1;
      x.strokeStyle = '#80838a'; x.lineWidth = 1.5; redondo(x, k.x, k.y, k.w, k.h, 12); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1; redondo(x, k.x + 1.5, k.y + 1.5, k.w - 3, k.h - 3, 11); x.stroke();
      [[k.x + 14, k.y + 14], [k.x + k.w - 14, k.y + 14], [k.x + 14, k.y + k.h - 14], [k.x + k.w - 14, k.y + k.h - 14]].forEach(function (p) { tornillo(x, p[0], p[1], 6); });
      // ventana negra de los carretes
      var wy = k.y + k.h * .2, wh = k.h * .52;
      x.fillStyle = '#070708'; redondo(x, k.x + 20, wy, k.w - 40, wh, 8); x.fill();
      var gv = x.createLinearGradient(0, wy, 0, wy + wh); gv.addColorStop(0, 'rgba(255,255,255,.1)'); gv.addColorStop(.4, 'rgba(255,255,255,0)');
      x.fillStyle = gv; redondo(x, k.x + 20, wy, k.w - 40, wh, 8); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.25)'; x.stroke();
      // detalles inferiores
      x.fillStyle = '#2a2b2e';
      [.3, .7].forEach(function (f) { x.beginPath(); x.arc(k.x + k.w * f, k.y + k.h * .86, 6, 0, Math.PI * 2); x.fill(); });
      [.42, .58].forEach(function (f) { x.fillRect(k.x + k.w * f - 5, k.y + k.h * .82, 10, 10); });
      var gg = x.createLinearGradient(0, k.y + k.h * .82, 0, k.y + k.h * .9); gg.addColorStop(0, '#f1cf72'); gg.addColorStop(1, '#a87b20');
      x.fillStyle = gg; x.fillRect(k.x + k.w * .46, k.y + k.h * .82, k.w * .08, k.h * .07);
      pintarDisplay(x, d);
      celdasApagadas(x, d.x + 22, d.y + d.h * .72, d.w - 44, d.h * .14, 24, 7);
      return c;
    },
    dibujar: function (x, cara, dbL, dbR) {
      var w = x.canvas.width, h = x.canvas.height, g = DECK_REEL.geo(w, h), k = g.cas, d = g.disp;
      x.drawImage(cara, 0, 0);
      var tocando = info.estado === 'play', t = transcurrido();
      var fl = 'bold ' + Math.round(h * .046) + 'px "DejaVu Sans", Arial, sans-serif';
      var m = x.font; x.font = fl;
      var et = txtAjustado(x, 'A  ·  ' + [info.artista, info.titulo].filter(Boolean).join(' – '), k.w * .7); x.font = m;
      ponerTexto(x, texto(et, fl, '#2b2d31', false), k.x + 26, k.y + k.h * .105);
      ponerTexto(x, texto('DECK 90 · REEL', 'bold ' + Math.round(h * .036) + 'px "DejaVu Sans", Arial, sans-serif', '#4a4d52', false), k.x + k.w - 26, k.y + k.h * .105, 'right');
      var rr = k.h * .235, cy = k.y + k.h * .46;
      [[k.x + k.w * .3, angL], [k.x + k.w * .7, angR + 1]].forEach(function (p) {
        var im = carreteOro(rr);
        x.save(); x.translate(p[0], cy); x.rotate(p[1]); x.drawImage(im, -im.width / 2, -im.height / 2); x.restore();
      });
      // display
      var dig = digitos(mmss(t), Math.round(d.h * .32), CYAN);
      x.drawImage(dig, d.x + 10, d.y + d.h * .06);
      var cx2 = d.x + 10 + dig.width + 6, fz = Math.round(d.h * .08);
      ponerTexto(x, texto(tocando ? 'PLAY ▶' : (info.estado === 'pause' ? 'PAUSE' : 'STOP'), 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', CYAN, true), cx2, d.y + d.h * .17);
      ponerTexto(x, texto('REEL · TYPE II', 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.75)', false), cx2, d.y + d.h * .31);
      if (info.dur > 0 && info.dur > t) {
        var rem = digitos('-' + mmss(info.dur - t), Math.round(d.h * .2), CYAN);
        x.drawImage(rem, d.x + d.w - rem.width - 4, d.y + d.h * .1);
      }
      var fx = 'bold ' + Math.round(d.h * .12) + 'px "DejaVu Sans Mono", monospace';
      m = x.font; x.font = fx;
      var lin = txtAjustado(x, [String(info.artista || '').toUpperCase(), info.titulo].filter(Boolean).join(' – '), d.w - 44); x.font = m;
      ponerTexto(x, texto(lin, fx, CYAN, true), d.x + 22, d.y + d.h * .56);
      celdasEncendidas(x, d.x + 22, d.y + d.h * .72, d.w - 44, d.h * .14, 24, Math.max(dbL, dbR), 7);
      var tipos = ['rew', 'play', 'stop', 'ffw', 'pause'], bw = Math.min(160, d.w / 6);
      var x0 = d.x + (d.w - bw * 5) / 2;
      tipos.forEach(function (tp, i) {
        var on = (i === 1 && tocando) || (i === 4 && info.estado === 'pause');
        x.drawImage(botonCache(tp, Math.round(bw - 12), g.tr.h, on, i === 1 ? '#45ef74' : AMBAR), Math.round(x0 + i * bw + 6) - 8, g.tr.y - 8);
      });
    }
  };


  // ---------- Modelo C: DECK 90 CLEAR (cassette transparente) ----------
  function packCinta(rad) {
    rad = Math.round(rad);
    return cache('pack|' + rad, rad * 2 + 4, rad * 2 + 4, function (x, w) {
      var c = w / 2;
      var g = x.createRadialGradient(c - rad * .25, c - rad * .3, rad * .1, c, c, rad);
      g.addColorStop(0, '#b07a4c'); g.addColorStop(.55, '#80522d'); g.addColorStop(1, '#4a2c16');
      x.fillStyle = g; x.beginPath(); x.arc(c, c, rad, 0, Math.PI * 2); x.fill();
      for (var r = rad * .3; r < rad; r += 1.6) {
        x.strokeStyle = 'rgba(' + (((r * 13) % 7) < 3 ? '255,220,180,.06' : '0,0,0,.08') + ')';
        x.lineWidth = 1; x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.stroke();
      }
      var gs = x.createLinearGradient(c - rad, c - rad, c + rad, c + rad);
      gs.addColorStop(0, 'rgba(255,230,200,.22)'); gs.addColorStop(.4, 'rgba(255,230,200,0)'); gs.addColorStop(1, 'rgba(0,0,0,.25)');
      x.fillStyle = gs; x.beginPath(); x.arc(c, c, rad, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(30,15,5,.7)'; x.lineWidth = 1.2; x.beginPath(); x.arc(c, c, rad - .6, 0, Math.PI * 2); x.stroke();
    });
  }
  function hubBlanco(r) {
    r = Math.round(r);
    return cache('hubw|' + r, r * 2 + 4, r * 2 + 4, function (x, w) {
      var c = w / 2;
      x.translate(c, c);
      var g = x.createRadialGradient(-r * .3, -r * .3, 1, 0, 0, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#d6d2c8');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill();
      x.strokeStyle = '#a8a397'; x.lineWidth = 1; x.stroke();
      x.fillStyle = '#2a2a2c';
      for (var k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.arc(0, r * .58, r * .17, 0, Math.PI * 2); x.fill(); }
      x.beginPath(); x.arc(0, 0, r * .36, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#f4f2ec';
      for (var j = 0; j < 6; j++) { x.rotate(Math.PI / 3); x.fillRect(-r * .06, r * .16, r * .12, r * .18); }
    });
  }
  function clearBase(W, H, linea) {
    return cache('clr|' + W + '|' + H + '|' + linea, W, H, function (x) {
      var r = W * .035;
      // plastico transparente (deja ver el fondo oscuro de atras)
      var gp = x.createLinearGradient(0, 0, W, H);
      gp.addColorStop(0, 'rgba(210,220,235,.16)'); gp.addColorStop(.5, 'rgba(160,170,185,.07)'); gp.addColorStop(1, 'rgba(210,220,235,.12)');
      x.fillStyle = gp; redondo(x, 0, 0, W, H, r); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 1.5; redondo(x, .8, .8, W - 1.6, H - 1.6, r); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; redondo(x, W * .03, H * .045, W * .94, H * .91, r * .7); x.stroke();
      // moldes internos: aros de los carretes y recorrido de cinta
      x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 1.2;
      [.3, .7].forEach(function (f) { x.beginPath(); x.arc(W * f, H * .5, W * .215, 0, Math.PI * 2); x.stroke(); });
      // etiqueta superior
      var lx = W * .07, ly = H * .065, lw = W * .86, lh = H * .135;
      var gl = x.createLinearGradient(0, ly, 0, ly + lh); gl.addColorStop(0, '#f4efe0'); gl.addColorStop(1, '#e2dbc8');
      x.fillStyle = gl; x.fillRect(lx, ly, lw, lh);
      x.fillStyle = '#e8a33a'; x.fillRect(lx, ly + lh - 3, lw, 3);
      x.fillStyle = '#2a2622'; x.font = 'bold ' + Math.round(lh * .62) + 'px "DejaVu Serif", Georgia, serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
      x.fillText('A', lx + lw * .02, ly + lh * .5);
      x.fillStyle = '#25389a'; x.font = 'italic ' + Math.round(lh * .55) + 'px "DejaVu Serif", Georgia, serif';
      x.fillText(txtAjustado(x, linea, lw * .68), lx + lw * .09, ly + lh * .52);
      x.fillStyle = '#6c665c'; x.font = 'bold ' + Math.round(lh * .36) + 'px "DejaVu Sans", Arial, sans-serif'; x.textAlign = 'right';
      x.fillText('CLEAR · 90', lx + lw * .98, ly + lh * .52);
      // zona inferior
      var by = H * .76;
      x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(W * .16, H * .985); x.lineTo(W * .22, by); x.lineTo(W * .78, by); x.lineTo(W * .84, H * .985); x.stroke();
      x.fillStyle = 'rgba(0,0,0,.55)';
      [.36, .64].forEach(function (f) { x.beginPath(); x.arc(W * f, H * .88, W * .014, 0, Math.PI * 2); x.fill(); });
      x.fillRect(W * .44, H * .855, W * .12, H * .05);
      x.fillStyle = '#d9b07a'; x.fillRect(W * .44, by + H * .04, W * .12, H * .012);
      // rodillos guia
      [.09, .91].forEach(function (f) {
        var g = x.createRadialGradient(W * f - 2, H * .84 - 2, 1, W * f, H * .84, W * .022);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bdb6a8');
        x.fillStyle = g; x.beginPath(); x.arc(W * f, H * .84, W * .022, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#6b5b45'; x.beginPath(); x.arc(W * f, H * .84, W * .007, 0, Math.PI * 2); x.fill();
      });
      [[W * .035, H * .055], [W * .965, H * .055], [W * .035, H * .945], [W * .965, H * .945], [W * .5, H * .03]]
        .forEach(function (p) { tornillo(x, p[0], p[1], W * .013); });
      // brillo del plastico
      var gb = x.createLinearGradient(0, 0, W * .6, H);
      gb.addColorStop(0, 'rgba(255,255,255,.12)'); gb.addColorStop(.3, 'rgba(255,255,255,0)');
      x.fillStyle = gb; redondo(x, 0, 0, W, H, r); x.fill();
    });
  }
  function cassetteClear(x, X, Y, W, H, prog, ang, linea) {
    W = Math.round(W); H = Math.round(H); X = Math.round(X); Y = Math.round(Y);
    var hub = W * .06, maxR = W * .205, cy = Y + H * .5, cL = X + W * .3, cR = X + W * .7;
    var rL = hub * 1.2 + (maxR - hub * 1.2) * Math.sqrt(Math.max(0, 1 - prog)), rR = hub * 1.2 + (maxR - hub * 1.2) * Math.sqrt(Math.max(0, prog));
    // cinta: de cada bobina al rodillo y entre rodillos
    x.drawImage(cache('clrf|' + W + '|' + H, W, H, function (q) {
      var g0 = q.createLinearGradient(0, 0, 0, H); g0.addColorStop(0, 'rgba(26,27,31,.92)'); g0.addColorStop(1, 'rgba(14,15,18,.92)');
      q.fillStyle = g0; redondo(q, 0, 0, W, H, W * .035); q.fill();
    }), X, Y);
    var rx1 = X + W * .09, rx2 = X + W * .91, ry = Y + H * .84;
    x.strokeStyle = '#5a3a20'; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(cL - rL * .98, cy + rL * .18); x.lineTo(rx1 - W * .02, ry); x.lineTo(rx1, ry + W * .022);
    x.lineTo(rx2, ry + W * .022); x.lineTo(rx2 + W * .02, ry); x.lineTo(cR + rR * .98, cy + rR * .18); x.stroke();
    var pL = packCinta(rL), pR = packCinta(rR);
    x.drawImage(pL, cL - pL.width / 2, cy - pL.height / 2); x.drawImage(pR, cR - pR.width / 2, cy - pR.height / 2);
    [[cL, angL], [cR, angR + .6]].forEach(function (p) {
      var hb = hubBlanco(hub);
      x.save(); x.translate(p[0], cy); x.rotate(p[1]); x.drawImage(hb, -hb.width / 2, -hb.height / 2); x.restore();
    });
    x.drawImage(clearBase(W, H, linea), X, Y);
  }
  var DECK_CLEAR = {
    completo: true, rango: [-40, 3], curva: 0.8, tau: 0.04,
    geo: function (w, h) {
      var ch = h - 48, cw = Math.round(ch * 1.574);
      var cas = { x: 34, y: 24, w: cw, h: ch };
      var dx0 = cas.x + cw + 34;
      return { cas: cas, disp: { x: dx0, y: 30, w: w - dx0 - 34, h: Math.round(h * .54) }, tr: { y: 30 + Math.round(h * .54) + 20, h: Math.round(h * .2) } };
    },
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d'), g = DECK_CLEAR.geo(w, h);
      var gm = x.createLinearGradient(0, 0, 0, h);
      gm.addColorStop(0, '#e9ebee'); gm.addColorStop(.48, '#a5a9b0'); gm.addColorStop(.52, '#b9bdc3'); gm.addColorStop(1, '#d6d9dd');
      x.fillStyle = gm; redondo(x, 0, 0, w, h, 10); x.fill();
      cepillado(x, 9, 9, w - 18, h - 18, '#24201c', '#100f0e');
      var gr = x.createRadialGradient(w * .3, h * .2, 10, w * .3, h * .4, w * .6);
      gr.addColorStop(0, 'rgba(120,90,60,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr; x.fillRect(9, 9, w - 18, h - 18);
      bisel(x, 9, 9, w - 18, h - 18, 6, true);
      var k = g.cas;
      x.fillStyle = 'rgba(0,0,0,.55)'; redondo(x, k.x + 4, k.y + 6, k.w, k.h, k.w * .035); x.fill();
      pintarDisplay(x, g.disp);
      var d = g.disp;
      celdasApagadas(x, d.x + 30, d.y + d.h * .7, d.w - 60, d.h * .075, 48, 2.5);
      celdasApagadas(x, d.x + 30, d.y + d.h * .81, d.w - 60, d.h * .075, 48, 2.5);
      return c;
    },
    dibujar: function (x, cara, dbL, dbR) {
      var w = x.canvas.width, h = x.canvas.height, g = DECK_CLEAR.geo(w, h), k = g.cas, d = g.disp;
      x.drawImage(cara, 0, 0);
      var tocando = info.estado === 'play', t = transcurrido();
      var prog = info.dur > 0 ? Math.min(1, t / info.dur) : ((Date.now() / 1000) % 2700) / 2700;
      var esRadio = /radio|80s80s|webradio|paradise/i.test(info.servicio || '') && / - /.test(info.titulo || '');
      var linea = (esRadio ? String(info.titulo).replace(' - ', ' — ') : [info.artista, info.titulo].filter(Boolean).join(' — ')) || 'Deck 90';
      cassetteClear(x, k.x, k.y, k.w, k.h, prog, angReel, linea);
      var dig = digitos(mmss(t), Math.round(d.h * .36), CYAN);
      x.drawImage(dig, d.x + 14, d.y + d.h * .02);
      var cx2 = d.x + 14 + dig.width + 8, fz = Math.round(d.h * .085);
      ponerTexto(x, texto(tocando ? 'PLAY ▶' : (info.estado === 'pause' ? 'PAUSE ❚❚' : 'STOP ■'), 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', CYAN, true), cx2, d.y + d.h * .19);
      ponerTexto(x, texto('CLEAR · TYPE II', 'bold ' + fz + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.72)', false), cx2, d.y + d.h * .33);
      ponerTexto(x, texto(String(info.calidad || '').toUpperCase(), fz + 'px "DejaVu Sans", Arial, sans-serif', 'rgba(111,245,226,.55)', false), cx2, d.y + d.h * .46);
      if (info.dur > 0 && info.dur > t) {
        var rem = digitos('-' + mmss(info.dur - t), Math.round(d.h * .2), CYAN);
        x.drawImage(rem, d.x + d.w - rem.width - 6, d.y + d.h * .06);
      }
      var fl = 'bold ' + Math.round(d.h * .12) + 'px "DejaVu Sans Condensed", "DejaVu Sans", Arial, sans-serif';
      var m = x.font; x.font = fl; var tl = txtAjustado(x, linea, d.w - 60); x.font = m;
      ponerTexto(x, texto(tl, fl, CYAN, true), d.x + 30, d.y + d.h * .59);
      celdasEncendidas(x, d.x + 30, d.y + d.h * .7, d.w - 60, d.h * .075, 48, dbL, 2.5);
      celdasEncendidas(x, d.x + 30, d.y + d.h * .81, d.w - 60, d.h * .075, 48, dbR, 2.5);
      var tipos = ['rew', 'play', 'stop', 'ffw', 'pause'], bw = d.w / 5;
      tipos.forEach(function (tp, i) {
        var on = (i === 1 && tocando) || (i === 4 && info.estado === 'pause');
        x.drawImage(botonCache(tp, Math.round(bw - 14), g.tr.h, on, i === 1 ? '#45ef74' : AMBAR), Math.round(d.x + i * bw + 7) - 8, g.tr.y - 8);
      });
    }
  };

  var barrasA = [], picosA = [], picoTA = [];
  ESP.analizador = {
    cara: function (w, h) {
      var c = lienzo(w, h), x = c.getContext('2d');
      x.fillStyle = '#000'; redondo(x, 0, 0, w, h, 6); x.fill();
      x.strokeStyle = '#c98a2c'; x.lineWidth = 2; redondo(x, 1, 1, w - 2, h - 2, 6); x.stroke();
      var X0 = 8, X1 = w - 46, Y0 = 10, Y1 = h - 26;
      x.font = '11px Arial, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
      for (var i = 0; i <= 6; i++) {
        var y = Y0 + (Y1 - Y0) * i / 6;
        x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 1;
        x.beginPath(); x.moveTo(X0, y + .5); x.lineTo(X1, y + .5); x.stroke();
        x.fillStyle = '#aab4c2'; x.fillText(i * 10 + 'dB', X1 + 6, y);
      }
      return c;
    },
    dibujar: function (x, cara) {
      var w = x.canvas.width, h = x.canvas.height, X0 = 8, X1 = w - 46, Y0 = 10, Y1 = h - 26;
      x.drawImage(cara, 0, 0);
      var n = barrasA.length; if (!n) return;
      var paso = (X1 - X0) / n, ancho = paso * .86;
      var g = x.createLinearGradient(0, Y0, 0, Y1);
      g.addColorStop(0, '#f4f8ff'); g.addColorStop(1, '#9ccaf5');
      for (var b = 0; b < n; b++) {
        var bx = X0 + b * paso + (paso - ancho) / 2, alto = barrasA[b] * (Y1 - Y0);
        x.fillStyle = g; x.fillRect(bx, Y1 - alto, ancho, alto);
        var py = Y1 - picosA[b] * (Y1 - Y0);
        x.fillStyle = 'rgba(230,235,245,.85)'; x.fillRect(bx, py - 1, ancho, 2);
      }
      x.font = '10px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      var saltoR = Math.max(1, Math.ceil(n * 34 / (X1 - X0)));
      for (var k = 0; k < n; k += saltoR) {
        var f = 20 * Math.pow(1000, (k + .5) / n), t = f >= 1000 ? (f / 1000).toFixed(f < 10000 ? 1 : 0).replace('.0', '') + 'K' : String(Math.round(f));
        x.fillStyle = ((k / saltoR) % 2) ? '#e3a64a' : '#9fc0e8';
        x.fillText(t, X0 + k * paso + paso / 2, h - 12);
      }
    }
  };
  var VUS = { azul: VU_AZUL, noche: VU_NOCHE, crema: VU_CREMA, deck90: VU_DECK, led: VU_LED, deckfull: DECK_NEGRO, deckreel: DECK_REEL, deckclear: DECK_CLEAR };

  // ================= armado =================
  function crear() {
    franja = document.createElement('div'); franja.id = 'vufl';
    cvV = document.createElement('canvas'); cvS = document.createElement('canvas');
    franja.appendChild(cvV); franja.appendChild(cvS);
    document.body.appendChild(franja);
    medir();
    window.addEventListener('resize', medir);
  }
  function medir() {
    var h = ALTO - 24, w = window.innerWidth - 36 - 16;
    var mv = VUS[cfg.vu] || VU_AZUL, sk = ESP[cfg.espectro] || ESP.fl;
    var wV, wS;
    if (mv.completo) { wV = w + 16; wS = 320; cvS.style.display = 'none'; }
    else { wV = Math.min(mv.ancho(h), Math.round(w * .55)); wS = Math.max(320, w - wV); cvS.style.display = 'block'; }
    cvV.width = wV; cvV.height = h; cvS.width = wS; cvS.height = h;
    ctxV = cvV.getContext('2d'); ctxS = cvS.getContext('2d');
    caraV = mv.cara(wV, h); caraS = sk.cara(wS, h);
    nivel.l = nivel.r = mv.rango[0]; pico.l = pico.r = mv.rango[0];
  }

  function agrupar(src) {
    var out = [], n = src.length;
    for (var k = 0; k < NB; k++) {
      if (!n) { out.push(0); continue; }
      var fA = FREQ[k] / Math.SQRT2, fB = FREQ[k] * Math.SQRT2;
      var iA = Math.floor(n * Math.log(Math.max(fA, 20) / 20) / Math.log(1000));
      var iB = Math.ceil(n * Math.log(Math.min(fB, 20000) / 20) / Math.log(1000));
      iA = Math.max(0, Math.min(n - 1, iA)); iB = Math.max(iA + 1, Math.min(n, iB));
      var m = 0; for (var j = iA; j < iB; j++) m = Math.max(m, src[j]);
      var e = ESC_ESP[cfg.sens] || ESC_ESP.intensa;
      out.push(Math.min(1, Math.max(0, (m - e[0]) / e[1])));
    }
    return out;
  }

  var tPrev = 0;
  function cuadro(t) {
    requestAnimationFrame(cuadro);
    if (!activo) return;
    if (window.__deck90Tapado) return;          // Deck 90 tapado por Spotless: no dibujar
    var dt = Math.min(0.1, (t - tPrev) / 1000 || 0.016); tPrev = t;
    var mv = VUS[cfg.vu] || VU_AZUL, sk = ESP[cfg.espectro] || ESP.fl;
    ['l', 'r'].forEach(function (c) {
      var db = aDb(obj[c], mv.rango[0], mv.rango[1], mv.curva);
      var fv = VEL_VU[cfg.vel] || VEL_VU.normal;
      var k = db > nivel[c] && mv === VU_LED ? 1 : 1 - Math.exp(-dt / (mv.tau * fv));
      if (mv === VU_LED && db < nivel[c]) k = 1 - Math.exp(-dt / (0.12 * fv));
      if (mv.completo && db < nivel[c]) k = 1 - Math.exp(-dt / (0.12 * fv));
      nivel[c] += (db - nivel[c]) * k;
      if (nivel[c] >= pico[c]) { pico[c] = nivel[c]; pico['t' + c] = t + 1200; }
      else if (t > pico['t' + c]) pico[c] = Math.max(nivel[c], pico[c] - dt * 12);
    });
    var dest = agrupar(obj.s || []);
    for (var b = 0; b < NB; b++) {
      if (barras[b] === undefined) { barras[b] = 0; picos[b] = 0; picoT[b] = 0; }
      if (dest[b] >= barras[b]) barras[b] += (dest[b] - barras[b]) * Math.min(1, dt * 14); else barras[b] = Math.max(dest[b], barras[b] - dt * 0.85);
      if (barras[b] >= picos[b]) { picos[b] = barras[b]; picoT[b] = t + 1300; }
      else if (t > picoT[b]) picos[b] = Math.max(barras[b], picos[b] - dt * 0.18);
    }
    var src = obj.s || [];
    for (var q = 0; q < src.length; q++) {
      var ea = ESC_ESP[cfg.sens] || ESC_ESP.intensa;
      var v = Math.min(1, Math.max(0, (src[q] - ea[0] + 2) / (ea[1] + 2)));
      if (barrasA[q] === undefined) { barrasA[q] = 0; picosA[q] = 0; picoTA[q] = 0; }
      barrasA[q] = v >= barrasA[q] ? barrasA[q] + (v - barrasA[q]) * Math.min(1, dt * 14) : Math.max(v, barrasA[q] - dt * 0.8);
      if (barrasA[q] >= picosA[q]) { picosA[q] = barrasA[q]; picoTA[q] = t + 1300; }
      else if (t > picoTA[q]) picosA[q] = Math.max(barrasA[q], picosA[q] - dt * 0.18);
    }
    if (info.estado === 'play') {
      angReel -= dt * 2.6;
      var pr = info.dur > 0 ? Math.min(1, transcurrido() / info.dur) : ((Date.now() / 1000) % 2700) / 2700;
      var rl = 0.34 + 0.66 * Math.sqrt(Math.max(0, 1 - pr)), rr = 0.34 + 0.66 * Math.sqrt(Math.max(0, pr));
      angL -= dt * 3.4 * 0.34 / rl; angR -= dt * 3.4 * 0.34 / rr;     // w = v / r (cinta a velocidad constante)
    }
    mv.dibujar(ctxV, caraV, nivel.l, nivel.r, nivel.l > 1, nivel.r > 1, pico.l, pico.r);
    if (!mv.completo) { if (sk === ESP.analizador) sk.dibujar(ctxS, caraS); else ESP.dibujar(ctxS, caraS, sk); }
  }

  function conectar() {
    var ws;
    try { ws = new WebSocket('ws://' + (location.hostname || 'localhost') + ':8765'); }
    catch (e) { return setTimeout(conectar, 3000); }
    ws.onmessage = function (m) {
      var d = JSON.parse(m.data);
      if (d.i) { info = d.i; infoT = Date.now(); }
      if (d.tipo === 'info') return;
      if (d.tipo === 'hola') {
        // cambio de modelo (a mano o por el shuffle): fundido corto para que no salte de golpe
        var cambia = (d.vu && d.vu !== cfg.vu) || (d.espectro && d.espectro !== cfg.espectro);
        var aplicar = function () {
          if (d.vu) cfg.vu = d.vu; if (d.espectro) cfg.espectro = d.espectro;
          if (d.sens) cfg.sens = d.sens; if (d.vel) cfg.vel = d.vel;
          medir();
        };
        if (cambia && activo && franja) {
          var fr = franja.getBoundingClientRect(), foto = document.createElement('canvas');
          foto.width = Math.round(fr.width); foto.height = Math.round(fr.height);
          var fx = foto.getContext('2d');
          [cvV, cvS].forEach(function (c) {
            if (!c || !c.width) return; var r = c.getBoundingClientRect(); if (!r.width) return;
            fx.drawImage(c, r.left - fr.left, r.top - fr.top, r.width, r.height);
          });
          var suave = 'opacity 1.1s cubic-bezier(.4,0,.2,1)';
          foto.style.cssText = 'position:fixed;left:' + fr.left + 'px;top:' + fr.top + 'px;width:' + fr.width + 'px;height:' + fr.height +
            'px;z-index:51;pointer-events:none;opacity:1;background:' + getComputedStyle(franja).backgroundImage + ';transition:' + suave;
          document.body.appendChild(foto);
          franja.style.transition = 'none'; franja.style.opacity = '0';
          aplicar();
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            franja.style.transition = suave; franja.style.opacity = '1'; foto.style.opacity = '0';
          }); });
          setTimeout(function () { foto.remove(); franja.style.transition = ''; }, 1300);
        } else aplicar();
        return;
      }
      obj = d;
      var hay = (d.l || 0) + (d.r || 0) > 0;
      if (hay) ultimaSenal = Date.now();
      var mostrar = Date.now() - ultimaSenal < 2500;
      if (mostrar !== activo) { activo = mostrar; document.documentElement.classList.toggle('vufl-on', mostrar); }
    };
    ws.onclose = function () { activo = false; document.documentElement.classList.remove('vufl-on'); setTimeout(conectar, 3000); };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }

  function iniciar() { crear(); requestAnimationFrame(cuadro); conectar(); }
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();
