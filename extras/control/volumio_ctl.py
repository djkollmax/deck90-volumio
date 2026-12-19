"""Funciones comunes para el control remoto Argon y el joystick PS5 en Volumio."""
import json, os, subprocess, time, urllib.request

API = "http://127.0.0.1:3000/api/v1/"
KIOSK = ["node", "/usr/local/lib/volumio-ctl/kiosk.js"]
TOGGLE = ["runuser", "-u", "volumio", "--", "node", "/home/volumio/visual-toggle.js"]
MARCA = "/run/volumio-ctl-ultima-tecla"      # compartido entre control y joystick
OCULTO = "/run/volumio-ctl-peppy-oculto"
SVCS = {"peppymeterbasic": "peppymeterbasic.service", "peppyspectrum": "peppyspectrum.service"}
INACTIVO = 75                                # segundos sin tocar nada -> vuelve todo solo

def api(c):
    try:
        if c == "mute":
            st = json.load(urllib.request.urlopen(API + "getState", timeout=3))
            c = "volume&volume=" + ("unmute" if st.get("mute") else "mute")
        urllib.request.urlopen(API + "commands/?cmd=" + c, timeout=3).read()
    except Exception as e:
        print("api error", c, e, flush=True)

def estado():
    try: return json.load(urllib.request.urlopen(API + "getState", timeout=3)).get("status")
    except Exception: return None

def _url_rapida():
    try:
        for p in json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=1)):
            if p.get("type") == "page":
                return p.get("url", "")
    except Exception:
        pass
    return ""

def kiosk(cmd):
    if cmd in ("atras", "url"):
        u = _url_rapida()
        if u and (":8766/pantalla" in u or ":4004" in u):
            return "np" if cmd == "atras" else u
    try: return subprocess.run(KIOSK + [cmd], capture_output=True, text=True, timeout=8).stdout.strip()
    except Exception: return ""

_cache_act = [0.0, []]
def _activos():
    ahora = time.time()
    if ahora - _cache_act[0] < 2.0:
        return _cache_act[1]
    r = [s for s in SVCS.values()
         if subprocess.run(["systemctl", "is-active", "--quiet", s]).returncode == 0]
    _cache_act[0] = ahora; _cache_act[1] = r
    return r

def peppy_visible():
    return bool(_activos())

def _parar(svcs):
    _cache_act[0] = 0.0
    for s in svcs:
        subprocess.run(["systemctl", "stop", s])

def ocultar_peppy():
    """Saca el vumetro/espectro y no lo deja volver hasta que no se toque nada por un rato."""
    open(OCULTO, "w").close()
    _parar(_activos())

def _plugin_activo():
    try:
        ui = json.load(open("/data/configuration/plugins.json"))["user_interface"]
        for n in SVCS:
            if ui.get(n, {}).get("enabled", {}).get("value"):
                return n
    except Exception:
        pass
    return None

def restaurar_peppy():
    try: os.remove(OCULTO)
    except OSError: pass
    p = _plugin_activo()
    if p and estado() == "play":
        subprocess.run(["systemctl", "start", SVCS[p]])

def tocar():
    """Llamar en cada boton de navegacion. True = el toque se uso para sacar el vumetro."""
    open(MARCA, "w").close()
    visible = peppy_visible()
    ocultar_peppy()
    return visible

def vigilar(ultimo=[0.0]):
    """Llamar seguido. Mientras esta oculto, no deja que el vumetro vuelva a aparecer.
    Si no se toca nada por INACTIVO s: vuelve a Reproduciendo y al vumetro."""
    ahora = time.time()
    if ahora - ultimo[0] < 1.5: return
    ultimo[0] = ahora
    if spotless_visible() or juego_abierto(): return
    if not os.path.exists(OCULTO): return
    try: quieto = ahora - os.path.getmtime(MARCA)
    except OSError: quieto = INACTIVO + 1
    if quieto < INACTIVO:
        a = _activos()
        if a: _parar(a)        # el plugin lo relanzo (cambio de tema): lo vuelvo a sacar
        return
    u = kiosk("url")
    if ":4004" not in u and ":8766/pantalla" not in u:
        kiosk("np"); time.sleep(2)
    restaurar_peppy()

VISTA_MARCA = "/run/volumio-ctl-vista"

def _vufl_activo():
    try:
        ui = json.load(open("/data/configuration/plugins.json"))["user_interface"]
        return bool(ui.get("vu_fl", {}).get("enabled", {}).get("value"))
    except Exception:
        return False

def cambiar_vista():
    # Con el complemento VU FL activo, el boton de vista solo muestra/oculta la franja de vumetro+espectro
    if _vufl_activo():
        activo = subprocess.run(["systemctl", "is-active", "--quiet", "vu-fl.service"]).returncode == 0
        subprocess.run(["systemctl", "stop" if activo else "start", "vu-fl.service"])
        return
    # evita cambios superpuestos (si se aprieta dos veces seguidas quedaban los dos plugins prendidos)
    try:
        if time.time() - os.path.getmtime(VISTA_MARCA) < 12: return
    except OSError:
        pass
    open(VISTA_MARCA, "w").close()
    try: os.remove(OCULTO)
    except OSError: pass
    subprocess.Popen(TOGGLE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


# ---------- Spotless (reproductor de Nico, dentro de Volumio) ----------
SPOTLESS = "/usr/local/lib/volumio-ctl/spotless.sh"
_cache_sp = [0.0, False]
def spotless_abierto():
    """True si Spotless esta abierto en la tele (cache de 1 s)."""
    ahora = time.time()
    if ahora - _cache_sp[0] < 1.0:
        return _cache_sp[1]
    r = subprocess.run(["pgrep", "-f", "^/opt/Spotless/spotless"], capture_output=True).returncode == 0
    _cache_sp[0] = ahora; _cache_sp[1] = r
    return r

def spotless_salir(destino="lib"):
    """Cierra Spotless del todo (no queda nada corriendo) y deja la tele en la biblioteca o en Deck 90."""
    subprocess.run([SPOTLESS, "cerrar"], capture_output=True, timeout=20)
    _cache_sp[0] = 0.0
    _cache_vis[0] = 0.0
    kiosk(destino)

_cache_vis = [0.0, False]
def spotless_visible():
    """True si Spotless esta a la vista en la tele (no escondido). Cache de 1 s."""
    if not spotless_abierto():
        return False
    ahora = time.time()
    if ahora - _cache_vis[0] < 1.0:
        return _cache_vis[1]
    r = subprocess.run([SPOTLESS, "visible"], capture_output=True, text=True, timeout=5).stdout.strip() == "si"
    _cache_vis[0] = ahora; _cache_vis[1] = r
    return r

def spotless_cmd(c):
    """PlayPause / Next / Previous a Spotless por MPRIS (ande a la vista o escondido)."""
    try: urllib.request.urlopen("http://127.0.0.1:8767/cmd?c=" + c, timeout=3).read()
    except Exception as e: print("spotless cmd error", c, e, flush=True)

def spotless_esconder():
    """Saca Spotless de la vista (sigue sonando) y deja Deck 90 al frente."""
    subprocess.run([SPOTLESS, "esconder"], capture_output=True, timeout=10)
    _cache_vis[0] = 0.0
    kiosk("np")


# ---------- juegos dentro de Volumio (Montezuma) ----------
JUEGO = "/usr/local/lib/volumio-ctl/montezuma.sh"
_cache_j = [0.0, False]
def juego_abierto():
    """True si Montezuma esta abierto en la tele (cache de 1 s)."""
    ahora = time.time()
    if ahora - _cache_j[0] < 1.0:
        return _cache_j[1]
    r = subprocess.run(["pgrep", "-f", r"^\./montezuma( |$)"], capture_output=True).returncode == 0
    _cache_j[0] = ahora; _cache_j[1] = r
    return r

def juego_salir(destino="lib"):
    """Cierra el juego del todo y deja la tele en la biblioteca o en Deck 90."""
    subprocess.run([JUEGO, "cerrar"], capture_output=True, timeout=20)
    _cache_j[0] = 0.0
    kiosk(destino)
