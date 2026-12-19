#!/usr/bin/env python3
# Joystick PS5 (DualSense por USB) -> Volumio. Corre como root (uinput).
#  Cruceta ......... moverse (si esta el vumetro en pantalla, el 1er toque lo saca)
#  X ............... aceptar           Circulo ..... volver
#  Triangulo ....... play / pausa      Cuadrado .... cambiar vista (tapa / vumetros / espectro)
#  PS .............. Reproduciendo <-> Biblioteca
#  L1 / R1 ......... tema anterior / siguiente
#  L2 / R2 ......... bajar / subir volumen (mantener = sigue)
#  Options ......... silencio          Create ...... Esc (cerrar ventanas)
import fcntl, glob, os, select, struct, sys, time
sys.path.insert(0, "/usr/local/lib/volumio-ctl")
import volumio_ctl as V

EV = struct.Struct("llHHi")
REPETIR = 0.18
K_ESC, K_ENTER, K_LEFT, K_RIGHT, K_UP, K_DOWN = 1, 28, 105, 106, 103, 108
K_SPACE, K_Z, K_B = 57, 44, 48   # Spotless
K_TAB, K_R = 15, 19              # Montezuma: mapa, rebobinar
K_CTRL, K_PGUP, K_PGDN, K_F10 = 29, 104, 109, 68   # atajos de Spotless

def crear_teclado():
    fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
    fcntl.ioctl(fd, 0x40045564, 1)
    for k in (K_ESC, K_ENTER, K_LEFT, K_RIGHT, K_UP, K_DOWN, K_SPACE, K_Z, K_B, K_TAB, K_R, K_CTRL, K_PGUP, K_PGDN, K_F10):
        fcntl.ioctl(fd, 0x40045565, k)
    fcntl.ioctl(fd, 0x405c5503, struct.pack("HHHH80sI", 3, 0x1209, 0x5005, 1, b"DualSense-Volumio", 0))
    fcntl.ioctl(fd, 0x5501)
    time.sleep(0.5)
    return fd

KB = None
def tecla(code, val):
    os.write(KB, EV.pack(0, 0, 1, code, val) + EV.pack(0, 0, 0, 0, 0))
def pulsar(code):
    tecla(code, 1); tecla(code, 0)

# ---------- Montezuma: el DualSense como teclado (mismas funciones que el joystick en Windows) ----------
#  Cruceta o palanca izq. = flechas   X / Circulo / Cuadrado / Triangulo = saltar (Espacio)
#  Options o Create = pausa / atras (Esc)   L1 / R1 = mapa (Tab)   L2 mantenido = rebobinar (R)   PS = salir
J_MANTENER = {304: K_SPACE, 305: K_SPACE, 307: K_SPACE, 308: K_SPACE, 312: K_R}
J_TOCAR = {315: K_ESC, 314: K_ESC, 310: K_TAB, 311: K_TAB}
ps_spot = [0]
jst = {"hx": 0, "hy": 0, "sx": 0, "sy": 0, "abajo": set()}
def _flechas():
    x = jst["hx"] or jst["sx"]; y = jst["hy"] or jst["sy"]
    quiero = set()
    if x < 0: quiero.add(K_LEFT)
    if x > 0: quiero.add(K_RIGHT)
    if y < 0: quiero.add(K_UP)
    if y > 0: quiero.add(K_DOWN)
    for k in (K_LEFT, K_RIGHT, K_UP, K_DOWN):
        if k in quiero and k not in jst["abajo"]: tecla(k, 1); jst["abajo"].add(k)
        elif k not in quiero and k in jst["abajo"]: tecla(k, 0); jst["abajo"].discard(k)
def soltar_todo():
    for k in list(jst["abajo"]): tecla(k, 0)
    jst["abajo"].clear(); jst.update(hx=0, hy=0, sx=0, sy=0)
def juego_evento(typ, code, val):
    if typ == 1:
        if code == 316:
            if val == 1: soltar_todo(); V.juego_salir("lib")
            return
        if code in J_MANTENER:
            k = J_MANTENER[code]
            if val and k not in jst["abajo"]: tecla(k, 1); jst["abajo"].add(k)
            elif not val and k in jst["abajo"]: tecla(k, 0); jst["abajo"].discard(k)
        elif code in J_TOCAR and val == 1:
            pulsar(J_TOCAR[code])
    elif typ == 3:
        if code == 16: jst["hx"] = val
        elif code == 17: jst["hy"] = val
        elif code == 0: jst["sx"] = -1 if val < 64 else (1 if val > 192 else 0)
        elif code == 1: jst["sy"] = -1 if val < 64 else (1 if val > 192 else 0)
        else: return
        _flechas()

def combo(mod, code):
    tecla(mod, 1); pulsar(code); tecla(mod, 0)

def navegar(code):
    if V.juego_abierto(): return          # la cruceta es del juego
    if not V.tocar(): pulsar(code)

def atras():
    if V.tocar(): return
    if V.kiosk("atras") == "np": pulsar(K_ESC)

def home():
    V.tocar(); V.kiosk("alternar")

# Con Spotless abierto en la tele: X aceptar, Circulo = cerrar y Biblioteca, Triangulo play/pausa,
# L1/R1 tema anterior/siguiente, PS = esconderlo (sigue sonando y se ve en Deck 90). El resto (cruceta, volumen, silencio) igual.
BOTON_SPOTLESS = {
    304: lambda: pulsar(K_ENTER),                 # X: tocar / abrir
    305: lambda: pulsar(K_ESC),                   # Circulo: atras (cerrar busqueda, Browse, ajustes)
    307: lambda: V.spotless_cmd("PlayPause"),     # Triangulo
    308: lambda: pulsar(K_TAB),                   # Cuadrado: otra zona (Browse, ajustes)
    310: lambda: combo(K_CTRL, K_PGUP),           # L1: playlist / pestaña anterior
    311: lambda: combo(K_CTRL, K_PGDN),           # R1: playlist / pestaña siguiente
    315: lambda: pulsar(K_F10),                   # Options: ajustes de Spotless
    314: lambda: combo(K_CTRL, K_B),              # Create: Browse <-> listas
    316: lambda: None,                            # PS: se decide al soltar / mantener (ver bucle)
}

# Spotless escondido (sonando, se ve Deck 90): Triangulo / L1 / R1 siguen manejando Spotless.
SPOT_SIEMPRE = {
    307: lambda: V.spotless_cmd("PlayPause"),
    310: lambda: V.spotless_cmd("Previous"),
    311: lambda: V.spotless_cmd("Next"),
}

def boton(code):
    if V.juego_abierto():                 # el juego lee el joystick solo; PS = salir a la Biblioteca
        if code == 316: V.juego_salir("lib")
        return
    if V.spotless_visible(): f = BOTON_SPOTLESS.get(code, BOTON[code])
    elif code in SPOT_SIEMPRE and V.spotless_abierto(): f = SPOT_SIEMPRE[code]
    else: f = BOTON[code]
    f()

BOTON = {
    304: lambda: navegar(K_ENTER),       # X
    305: atras,                          # Circulo
    307: lambda: V.api("toggle"),        # Triangulo
    308: V.cambiar_vista,                # Cuadrado
    310: lambda: V.api("prev"),          # L1
    311: lambda: V.api("next"),          # R1
    315: lambda: V.api("mute"),          # Options
    314: lambda: pulsar(K_ESC),          # Create
    316: home,                           # PS
}

def buscar():
    while True:
        d = glob.glob("/dev/input/by-id/*DualSense*event-joystick")
        if d: return d[0]
        V.vigilar(); time.sleep(1)

def main():
    global KB
    KB = crear_teclado()
    while True:
        path = buscar()
        print("DualSense en", path, flush=True)
        fd = None
        try:
            fd = os.open(path, os.O_RDONLY)
            vol = 0; prox = 0; hdir = None; hprox = 0
            while True:
                r, _, _ = select.select([fd], [], [], 0.05)
                ahora = time.time()
                if vol and ahora >= prox:
                    V.api("volume&volume=" + ("plus" if vol > 0 else "minus")); prox = ahora + REPETIR
                if hdir and ahora >= hprox:
                    pulsar(hdir); hprox = ahora + 0.09
                V.vigilar()
                if not r: continue
                data = os.read(fd, EV.size * 64)
                for i in range(0, len(data) - EV.size + 1, EV.size):
                    _, _, typ, code, val = EV.unpack_from(data, i)
                    if typ == 1 and code == 316 and not V.juego_abierto():
                        if val == 1 and V.spotless_visible():
                            ps_spot[0] = ahora; continue          # PS con Spotless a la vista: esperar
                        if val == 0 and ps_spot[0]:
                            if ahora - ps_spot[0] >= 0.8: V.spotless_salir("lib")   # mantenido: cerrar
                            else: V.spotless_esconder()                              # corto: esconder
                            ps_spot[0] = 0; continue
                    if V.juego_abierto():                     # Montezuma: joystick -> teclado
                        juego_evento(typ, code, val); continue
                    elif jst["abajo"]:
                        soltar_todo()
                    if typ == 1 and code in (312, 313):          # L2 / R2
                        vol = (-1 if code == 312 else 1) if val and not V.juego_abierto() else 0   # en el juego L2 = rebobinar
                        if vol:
                            V.api("volume&volume=" + ("plus" if vol > 0 else "minus")); prox = ahora + 0.45
                    elif typ == 1 and code == 316 and (val == 0 or V.spotless_visible()) and ps_spot[0]:
                        pass                                       # (lo maneja el bloque de abajo)
                    elif typ == 1 and val == 1 and code in BOTON:
                        print("boton", code, flush=True)
                        boton(code)
                    elif typ == 3 and code in (16, 17):          # cruceta
                        if val == 0:
                            hdir = None
                        else:
                            k = (K_LEFT if val < 0 else K_RIGHT) if code == 16 else (K_UP if val < 0 else K_DOWN)
                            if V.juego_abierto(): hdir = None; continue   # la cruceta es del juego
                            print("cruceta", code, val, flush=True); navegar(k); hdir = k; hprox = ahora + 0.32
        except OSError as e:
            print("desconectado:", e, flush=True)
            if fd is not None:
                try: os.close(fd)
                except Exception: pass
            time.sleep(2)

if __name__ == "__main__":
    main()
