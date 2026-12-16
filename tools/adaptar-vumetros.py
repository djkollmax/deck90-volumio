#!/usr/bin/env python3
# Adapta la copia de vu-overlay.js para la pantalla Deck 90 (lo corre instalar-pantalla.sh):
#  - ancho lógico de la "hoja" (1920) aunque la pantalla real sea otra (se escala con zoom).
#  - MODO RACK: un equipo apilado a la derecha con TODAS las unidades juntas, como un rack de hi-fi:
#      cassette (deck) · vúmetros de aguja · vúmetro LED · espectro de 10 bandas anchas.
#    El shuffle cambia el modelo de cassette / de agujas / de espectro dentro del rack.
import sys
P = sys.argv[1]
s = open(P).read()

v = """  function medir() {
    var h = ALTO - 24, w = window.innerWidth - 36 - 16;"""
assert v in s, 'no encontre medir()'
n = """  // ===== modo rack (Deck 90) =====
  var esRack = false, unidades = [];
  var NB_CLASICO = NB, FREQ_CLASICO = FREQ.slice(), ROT_CLASICO = ROT.slice();
  function bandas(nb) {
    if (NB === nb) return;
    NB = nb;
    if (nb === 10) { FREQ = []; for (var q = 0; q < 10; q++) FREQ.push(32 * Math.pow(2, q)); ROT = ['32', '63', '125', '250', '500', '1k', '2k', '4k', '8k', '16k']; }
    else { FREQ = FREQ_CLASICO.slice(); ROT = ROT_CLASICO.slice(); }
    barras = []; picos = []; picoT = [];
  }
  function armarRack() {
    [].forEach.call(franja.querySelectorAll('.rack-u'), function (e) { e.remove(); });
    unidades = [];
    if (!esRack) { cvV.style.display = ''; return; }
    cvV.style.display = 'none'; cvS.style.display = 'none';
    var W = 748, H = (franja.clientHeight || 936) - 24 - 4 * 14 - 3 * 12;
    var deck = VUS[cfg.vu] && VUS[cfg.vu].completo ? cfg.vu : 'deckclear';
    var aguja = ['azul', 'noche', 'crema', 'deck90'].indexOf(cfg.vu) >= 0 ? cfg.vu : 'crema';
    var hD = 204, hL = 124, hA = 240;
    while (hA > 110 && VUS[aguja].ancho(hA) > W) hA -= 4;
    var plan = [['vu', deck, hD, W], ['vu', aguja, hA, Math.min(W, VUS[aguja].ancho(hA))], ['vu', 'led', hL, W], ['esp', cfg.espectro, Math.max(200, H - hD - hA - hL), W]];
    plan.forEach(function (p) {
      var u = document.createElement('div'); u.className = 'rack-u rack-' + p[0];
      var c = document.createElement('canvas'); c.width = p[3]; c.height = p[2];
      u.appendChild(c); franja.appendChild(u);
      var mv = p[0] === 'vu' ? VUS[p[1]] : null, sk = p[0] === 'esp' ? (ESP[p[1]] || ESP.fl) : null;
      var r0 = mv ? mv.rango[0] : 0;
      unidades.push({ tipo: p[0], mv: mv, sk: sk, ctx: c.getContext('2d'), cara: mv ? mv.cara(p[3], p[2]) : sk.cara(p[3], p[2]),
        n: { l: r0, r: r0 }, p: { l: r0, r: r0, tl: 0, tr: 0 } });
    });
  }
  function dibujarRack(t, dt) {
    var fv = VEL_VU[cfg.vel] || VEL_VU.normal;
    unidades.forEach(function (u) {
      if (u.tipo === 'vu') {
        var m = u.mv;
        ['l', 'r'].forEach(function (c) {
          var db = aDb(obj[c], m.rango[0], m.rango[1], m.curva);
          var k = db > u.n[c] && m === VU_LED ? 1 : 1 - Math.exp(-dt / (m.tau * fv));
          if ((m === VU_LED || m.completo) && db < u.n[c]) k = 1 - Math.exp(-dt / (0.12 * fv));
          u.n[c] += (db - u.n[c]) * k;
          if (u.n[c] >= u.p[c]) { u.p[c] = u.n[c]; u.p['t' + c] = t + 1200; }
          else if (t > u.p['t' + c]) u.p[c] = Math.max(u.n[c], u.p[c] - dt * 12);
        });
        m.dibujar(u.ctx, u.cara, u.n.l, u.n.r, u.n.l > 1, u.n.r > 1, u.p.l, u.p.r);
      } else if (u.sk === ESP.analizador) u.sk.dibujar(u.ctx, u.cara);
      else ESP.dibujar(u.ctx, u.cara, u.sk);
    });
  }
  function medir() {
    var rack = document.documentElement.classList.contains('modo-rack');
    esRack = rack; bandas(rack ? 10 : NB_CLASICO);
    armarRack();
    if (esRack) { nivel.l = nivel.r = -40; pico.l = pico.r = -40; return; }
    var h = ALTO - 24, w = (window.__hojaAncho || window.innerWidth) - 36 - 16;"""
s = s.replace(v, n, 1)

v2 = "    mv.dibujar(ctxV, caraV, nivel.l, nivel.r, nivel.l > 1, nivel.r > 1, pico.l, pico.r);"
assert v2 in s, 'no encontre el dibujo del vumetro'
s = s.replace(v2, "    if (esRack) { dibujarRack(t, dt); return; }\n" + v2, 1)
open(P, 'w').write(s)
print('vumetros adaptados (rack de 4 unidades)')

# en el rack el display del cassette es angosto: el tiempo restante se encimaba con PLAY / CLEAR -> no se dibuja ahi
s = s.replace("if (info.dur > 0 && info.dur > t) {", "if (info.dur > 0 && info.dur > t && !(esRack && d.w < 560)) {")
open(P, "w").write(s)
print("display del deck ajustado para el rack")

# vumetro LED en el rack (unidad baja): numeros de la escala y rotulos con un minimo legible
s = s.replace("x.font = Math.round(h * .07) + 'px Arial, sans-serif';", "x.font = Math.max(14, Math.round(h * .07)) + 'px Arial, sans-serif';")
s = s.replace("x.font = 'bold ' + Math.round(h * .055) + 'px Arial, sans-serif'; x.textAlign = 'left';", "x.font = 'bold ' + Math.max(12, Math.round(h * .055)) + 'px Arial, sans-serif'; x.textAlign = 'left';")
open(P, "w").write(s)
print("rotulos del LED legibles")

# cassette negro (deckfull) en el rack: sin la columna de perillas -> display mas ancho; titulo solo si entra
v = "      var dx0 = win.x + win.w + 20, dx1 = w - Math.round(h * .82);"
assert v in s
s = s.replace(v, "      var dx0 = win.x + win.w + 20, dx1 = esRack ? w - 22 : w - Math.round(h * .82);")
v = "      ponerTexto(x, texto(tt, ft, CYAN, true), colT, d.y + d.h * .19);\n      ponerTexto(x, texto(aa, fa, '#43cdb9', false), colT, d.y + d.h * .34);"
assert v in s
s = s.replace(v, '      if (d.w >= 420) {\n' + v + '\n      }')
open(P, "w").write(s)
print("deck negro ajustado para el rack")

# LED del rack: celdas un poco mas arriba para que los numeros de la escala no toquen el borde
s = s.replace("var alto = h * .2, y1 = h * .36,", "var alto = h * .2, y1 = h * (esRack ? .27 : .36),")
s = s.replace("x.fillText('DECK 90', g.x0, h * .25);", "x.fillText('DECK 90', g.x0, h * (esRack ? .15 : .25));")
open(P, "w").write(s)
print("LED del rack: escala adentro")

# LED del rack: el "+3 dB" se pasaba del borde derecho
s = s.replace("var x0 = w * .085, x1 = w * .955,", "var x0 = w * .085, x1 = w * (esRack ? .9 : .955),")
open(P, "w").write(s)
print("LED del rack: margen derecho")

# Reel en el rack: cassette mas cuadrado (proporcion real 1,5) y display mas grande
v = "      var cas = { x: 24, y: 22, w: Math.round(h * 1.62), h: h - 44 };"
assert v in s
s = s.replace(v, "      var cas = { x: 24, y: 22, w: esRack ? Math.round((h - 44) * 1.5) : Math.round(h * 1.62), h: h - 44 };")
v = "      return { cas: cas, disp: { x: dx0, y: 28, w: w - dx0 - 28, h: Math.round(h * .52) }, tr: { y: 28 + Math.round(h * .52) + 22, h: Math.round(h * .2) } };"
assert v in s
s = s.replace(v, "      var dh = Math.round(h * (esRack ? .56 : .52)), sep = esRack ? 16 : 22;\n      return { cas: cas, disp: { x: dx0, y: 28, w: w - dx0 - 28, h: dh }, tr: { y: 28 + dh + sep, h: Math.round(h * (esRack ? .19 : .2)) } };")
open(P, "w").write(s)
print("reel del rack: mas cuadrado")

# espectro en el rack: las barras arrancan despues de los rotulos de dB (Showroom los tiene a la izquierda)
v = "    var x0 = 34, x1 = w - 30, y0 = 56, y1 = h - 34, paso = (x1 - x0) / NB;"
assert v in s
s = s.replace(v, "    var x0 = esRack ? 70 : 34, x1 = esRack ? w - 58 : w - 30, y0 = 56, y1 = h - 34, paso = (x1 - x0) / NB;")
open(P, "w").write(s)
print("espectro del rack: lugar para los rotulos")

# fundido cruzado al cambiar de modelo: en el rack la foto incluye las 4 unidades (antes quedaba un velo oscuro)
s = s.replace('[cvV, cvS].forEach(function (c) {', '[cvV, cvS].concat(esRack ? unidades.map(function (u) { return u.ctx.canvas; }) : []).forEach(function (c) {')
open(P, "w").write(s)
print("fundido del rack con foto completa")


# espectro en el rack: mas barra y menos rotulos (sin leyenda LOW/MID/HIGH ni "DIGITAL SPECTRUM"),
# barras mas anchas y el area de barras empieza mas arriba
v = "    var x0 = esRack ? 70 : 34, x1 = esRack ? w - 58 : w - 30, y0 = 56, y1 = h - 34, paso = (x1 - x0) / NB;\n    return { x0: x0, y0: y0, y1: y1, paso: paso, ancho: paso * .78, SEG: 26, segH: (y1 - y0) / 26 };"
assert v in s, 'geomS'
s = s.replace(v, "    var x0 = esRack ? 66 : 34, x1 = esRack ? w - 30 : w - 30, y0 = esRack ? 46 : 56, y1 = esRack ? h - 30 : h - 34, paso = (x1 - x0) / NB;\n    return { x0: x0, y0: y0, y1: y1, paso: paso, ancho: paso * (esRack ? .86 : .78), SEG: 26, segH: (y1 - y0) / 26 };")
v = "        x.textAlign = 'right'; x.fillText('DIGITAL SPECTRUM', w - 30, 50);\n        var ley = [['#33e6d0', 'LOW'], ['#33e6d0', 'MID'], ['#33e6d0', 'HIGH'], ['#ff6ad5', 'PEAK']];"
assert v in s, 'leyenda'
s = s.replace(v, "        if (!esRack) { x.textAlign = 'right'; x.fillText('DIGITAL SPECTRUM', w - 30, 50); }\n        var ley = esRack ? [] : [['#33e6d0', 'LOW'], ['#33e6d0', 'MID'], ['#33e6d0', 'HIGH'], ['#ff6ad5', 'PEAK']];")
open(P, 'w').write(s)
print('espectro del rack: mas grande')


# diseños de pantalla (Deck 90): barra = 2 unidades a la derecha (vumetro elegido + espectro); compacto/mini = franja mas baja
v = "    var plan = [['vu', deck, hD, W],"
assert v in s, 'plan del rack'
s = s.replace(v, """    if (document.documentElement.classList.contains('d-barra')) {
      var Wb = (franja.clientWidth || 960) - 32 - 36, Hb = (franja.clientHeight || 400) - 20 - 2 * 14 - 10;
      var mv0 = VUS[cfg.vu] || VU_AZUL, h1 = Math.round(Hb * .54), w1 = mv0.completo ? Wb : Math.min(Wb, mv0.ancho(h1));
      var planB = [['vu', VUS[cfg.vu] ? cfg.vu : 'azul', h1, w1], ['esp', cfg.espectro, Hb - h1, Wb]];
    }
""" + v, 1)
v = "    plan.forEach(function (p) {"
assert v in s, 'plan.forEach'
s = s.replace(v, "    if (planB) plan = planB;\n" + v, 1)
v = "    var rack = document.documentElement.classList.contains('modo-rack');"
assert v in s, 'rack en medir'
s = s.replace(v, "    var rack = document.documentElement.classList.contains('modo-rack') || document.documentElement.classList.contains('d-barra');", 1)
v = "    var h = ALTO - 24, w = (window.__hojaAncho || window.innerWidth) - 36 - 16;"
if v in s:
    s = s.replace(v, "    var h = (window.__vuAlto || ALTO) - 24, w = (window.__hojaAncho || window.innerWidth) - 36 - 16;", 1)
s = s.replace("      var h = ALTO - 24, w2 = W - 36 - 16;", "      var h = (window.__vuAlto || ALTO) - 24, w2 = W - 36 - 16;", 1)
open(P, 'w').write(s)
print('disenos de pantalla en los vumetros')


# mini (3,5"): en la franja solo el espectro, a todo el ancho
v = "    if (mv.completo) { wV = w + 16; wS = 320; cvS.style.display = 'none'; }"
assert v in s, 'rama clasica de medir'
s = s.replace(v, "      if (document.documentElement.classList.contains('d-mini')) { wV = 1; wS = w + 16; cvV.style.display = 'none'; cvS.style.display = 'block'; }\n    else " + v.strip(), 1)
s = s.replace("    if (!mv.completo || esRack) { if (sk === ESP.analizador)", "    if (!mv.completo || esRack || document.documentElement.classList.contains('d-mini')) { if (sk === ESP.analizador)", 1)
open(P, 'w').write(s)
print('mini: solo espectro')


# espectros en franjas bajas (mini, alto < 140): sin titulos ni leyenda y barras desde arriba
v = "y0 = esRack ? 46 : 56, y1 = esRack ? h - 30 : h - 34"
assert v in s, 'geomS alturas'
s = s.replace(v, "y0 = h < 140 ? 10 : (esRack ? 46 : 56), y1 = h < 140 ? h - 16 : (esRack ? h - 30 : h - 34)", 1)
v = """        x.textAlign = 'left'; x.fillText('FL SPECTRUM', 30, 34);
        x.textAlign = 'right'; x.fillText('PEAK HOLD', w - 30, 34);
        x.beginPath(); x.arc(w - 30 - x.measureText('PEAK HOLD').width - 12, 34, 5, 0, Math.PI * 2); x.fillStyle = AMBAR; x.fill();"""
assert v in s, 'titulos FL'
s = s.replace(v, "        if (h >= 140) {\n" + v + "\n        }", 1)
v = "        x.textAlign = 'left'; x.fillText('FL SHOWROOM', 30, 32);"
assert v in s, 'titulo showroom'
s = s.replace(v, "        if (h >= 140) { x.textAlign = 'left'; x.fillText('FL SHOWROOM', 30, 32); }", 1)
s = s.replace("        if (!esRack) { x.textAlign = 'right'; x.fillText('DIGITAL SPECTRUM', w - 30, 50); }", "        if (!esRack && h >= 140) { x.textAlign = 'right'; x.fillText('DIGITAL SPECTRUM', w - 30, 50); }", 1)
s = s.replace("        var ley = esRack ? [] :", "        var ley = (esRack || h < 140) ? [] :", 1)
# deck90: radios seguros
GUARDA = "(function(){var P=CanvasRenderingContext2D.prototype,o=P.createRadialGradient;if(o.__d90)return;P.createRadialGradient=function(a,b,r0,c,d,r1){r0=Math.max(0,r0||0);r1=Math.max(0,r1||0);return o.call(this,a,b,r0,c,d,r1)};P.createRadialGradient.__d90=1})();\n"
if 'P.createRadialGradient.__d90' not in s:
    s = GUARDA + s
open(P, 'w').write(s)
print('espectros en franjas bajas')
