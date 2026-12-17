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

def crear_teclado():
    fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
    fcntl.ioctl(fd, 0x40045564, 1)
    for k in (K_ESC, K_ENTER, K_LEFT, K_RIGHT, K_UP, K_DOWN, K_SPACE, K_Z, K_B):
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

def navegar(code):
    if not V.tocar(): pulsar(code)

def atras():
    if V.tocar(): return
    if V.kiosk("atras") == "np": pulsar(K_ESC)

def home():
    V.tocar(); V.kiosk("alternar")

# Con Spotless abierto en la tele: X aceptar, Circulo = cerrar y Biblioteca, Triangulo play/pausa,
# L1/R1 tema anterior/siguiente, PS = esconderlo (sigue sonando y se ve en Deck 90). El resto (cruceta, volumen, silencio) igual.
BOTON_SPOTLESS = {
    304: lambda: pulsar(K_ENTER),
    305: lambda: V.spotless_salir("lib"),
    307: lambda: V.spotless_cmd("PlayPause"),
    310: lambda: V.spotless_cmd("Previous"),
    311: lambda: V.spotless_cmd("Next"),
    316: V.spotless_esconder,
    308: lambda: None,
}

# Spotless escondido (sonando, se ve Deck 90): Triangulo / L1 / R1 siguen manejando Spotless.
SPOT_SIEMPRE = {
    307: lambda: V.spotless_cmd("PlayPause"),
    310: lambda: V.spotless_cmd("Previous"),
    311: lambda: V.spotless_cmd("Next"),
}

def boton(code):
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
                    if typ == 1 and code in (312, 313):          # L2 / R2
                        vol = (-1 if code == 312 else 1) if val else 0
                        if vol:
                            V.api("volume&volume=" + ("plus" if vol > 0 else "minus")); prox = ahora + 0.45
                    elif typ == 1 and val == 1 and code in BOTON:
                        print("boton", code, flush=True)
                        boton(code)
                    elif typ == 3 and code in (16, 17):          # cruceta
                        if val == 0:
                            hdir = None
                        else:
                            k = (K_LEFT if val < 0 else K_RIGHT) if code == 16 else (K_UP if val < 0 else K_DOWN)
                            print("cruceta", code, val, flush=True); navegar(k); hdir = k; hprox = ahora + 0.32
        except OSError as e:
            print("desconectado:", e, flush=True)
            if fd is not None:
                try: os.close(fd)
                except Exception: pass
            time.sleep(2)

if __name__ == "__main__":
    main()
