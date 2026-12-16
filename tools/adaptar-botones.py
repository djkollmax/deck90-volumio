#!/usr/bin/env python3
# Botonera de los cassettes clickeable (mouse / táctil): al dibujar cada botón se anota dónde quedó, y un clic sobre
# el lienzo avisa a la página Deck 90 (evento "deck90-boton"): REW = tema anterior, PLAY, STOP, FF = siguiente,
# PAUSA, REC = guardar en favoritos. Lo corre instalar-pantalla.sh sobre js/vumetros.js.
import re, sys
P = sys.argv[1]
s = open(P).read()
pat = re.compile(r"^(\s*)x\.drawImage\(botonCache\(tp, (.*?), (.*?), on, (.*?)\), (.*?), (.*?)\);$", re.M)
n = 0
def rep(m):
    global n; n += 1
    ind, W, H, col, X, Y = m.groups()
    return (f"{ind}x.drawImage(botonCache(tp, {W}, {H}, on, {col}), {X}, {Y});\n"
            f"{ind}(x.canvas._botones || (x.canvas._botones = []))[i] = {{ tp: tp, x: {X}, y: {Y}, w: {W} + 16, h: {H} + 16 }};")
s = pat.sub(rep, s)
assert n >= 3, 'esperaba 3 botoneras, encontre %d' % n
helper = """
  function clicDeck(e) {
    var c = e.currentTarget, b = c._botones; if (!b) return;
    var r = c.getBoundingClientRect(), k = c.width / r.width;
    var px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;
    for (var i = 0; i < b.length; i++) {
      var o = b[i];
      if (o && px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h) {
        window.dispatchEvent(new CustomEvent('deck90-boton', { detail: o.tp })); return;
      }
    }
  }
"""
v = "  function crear() {"
assert v in s
s = s.replace(v, helper + v, 1)
v2 = "    franja.appendChild(cvV); franja.appendChild(cvS);"
assert v2 in s
s = s.replace(v2, v2 + "\n    cvV.addEventListener('click', clicDeck);", 1)
v3 = "      u.appendChild(c); franja.appendChild(u);"
assert v3 in s
s = s.replace(v3, v3 + "\n      c.addEventListener('click', clicDeck);", 1)
open(P, 'w').write(s)
print('botoneras clickeables:', n)
