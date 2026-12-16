#!/usr/bin/env python3
# Contador del display del cassette: tocándolo (mouse / táctil) pasa a cuenta regresiva (lo que falta del tema) y
# tocándolo de nuevo vuelve a lo transcurrido. Se recuerda en el navegador. Lo corre instalar-pantalla.sh.
import re, sys
P = sys.argv[1]
s = open(P).read()
n = s.count('var dig = digitos(mmss(t),')
assert n >= 3, 'esperaba 3 contadores, hay %d' % n
s = re.sub(r"^(\s*)var dig = digitos\(mmss\(t\),(.*)$",
           lambda m: f"{m.group(1)}var dig = digitos(contador(t),{m.group(2)}\n{m.group(1)}x.canvas._display = d;", s, flags=re.M)
helper = """
  var regresiva = false;
  try { regresiva = localStorage.getItem('deck90-regresiva') === '1'; } catch (e) {}
  function contador(t) { return regresiva && info.dur > 0 && info.dur > t ? '-' + mmss(info.dur - t) : mmss(t); }
"""
v = "  function clicDeck(e) {"
assert v in s
s = s.replace(v, helper + v, 1)
v2 = "    var px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;"
assert v2 in s
s = s.replace(v2, v2 + """
    var dd = c._display, enBoton = (b || []).some(function (o) { return o && px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h; });
    if (dd && !enBoton && px >= dd.x && px <= dd.x + dd.w && py >= dd.y && py <= dd.y + dd.h) {
      regresiva = !regresiva;
      try { localStorage.setItem('deck90-regresiva', regresiva ? '1' : '0'); } catch (e2) {}
      return;
    }""", 1)
s = s.replace("    var c = e.currentTarget, b = c._botones; if (!b) return;", "    var c = e.currentTarget, b = c._botones || [];", 1)
open(P, 'w').write(s)
print('contador tocable:', n)
