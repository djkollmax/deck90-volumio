#!/usr/bin/python3
"""
Control remoto Argon -> Volumio (receptor IR del case en GPIO23, NEC).
  Flechas ......... moverse (si esta el vumetro en pantalla, el 1er toque lo saca)
  OK .............. aceptar
  Atras ........... volver (en la Biblioteca sube una carpeta; en la raiz vuelve a Reproduciendo)
  Home ............ Reproduciendo <-> Biblioteca (radios, Spotify, YouTube, Jellyfin...)
  Menu ............ play / pausa      (mantener 1 s = cambiar vista: tapa / vumetros / espectro)
  Vol+ / Vol- ..... volumen (mantener = sigue)
  Power ........... lo maneja el case
Con Spotless abierto: flechas/OK lo manejan, Menu = play/pausa (mantener = siguiente),
  arriba/abajo = lista, izq/der = playlist, OK = Enter, Atras = Esc (mantenido 1 s = cerrar Spotless),
  Home = esconderlo (sigue sonando en Deck 90), Menu = play/pausa (mantenido = Browse <-> listas).
Con Montezuma: flechas = mover, OK = saltar, Menu = pausa, Atras = salir a la Biblioteca, Home = salir a Deck 90.
Si no se toca nada 75 s, vuelve solo a Reproduciendo y al vumetro.
Uso: argon-ir-volumio.py [test]
"""
import fcntl, glob, os, select, struct, sys, time
sys.path.insert(0, "/usr/local/lib/volumio-ctl")
import volumio_ctl as V

EV_SYN, EV_KEY, EV_MSC, MSC_SCAN = 0, 1, 4, 4
K_UP, K_DOWN, K_LEFT, K_RIGHT, K_ENTER, K_ESC = 103, 108, 105, 106, 28, 1
K_SPACE, K_Z, K_B = 57, 44, 48   # Spotless: play/pausa, anterior, siguiente
K_CTRL, K_PGUP, K_PGDN, K_TAB, K_F10 = 29, 104, 109, 15, 68   # atajos de Spotless
B_UP, B_DOWN, B_LEFT, B_RIGHT, B_OK, B_BACK, B_HOME, B_MENU, B_VUP, B_VDN = \
    0xca, 0xd2, 0x99, 0xc1, 0xce, 0x90, 0xcb, 0x9d, 0x80, 0x81
FLECHA = {B_UP: K_UP, B_DOWN: K_DOWN, B_LEFT: K_LEFT, B_RIGHT: K_RIGHT}
CONOCIDOS = set(FLECHA) | {B_OK, B_BACK, B_HOME, B_MENU, B_VUP, B_VDN}
REPITE = set(FLECHA) | {B_VUP, B_VDN}
EVF = 'llHHi'; EVS = struct.calcsize(EVF)

def teclado():
    fd = os.open('/dev/uinput', os.O_WRONLY | os.O_NONBLOCK)
    fcntl.ioctl(fd, 0x40045564, EV_KEY)
    for c in (K_UP, K_DOWN, K_LEFT, K_RIGHT, K_ENTER, K_ESC, K_SPACE, K_Z, K_B, K_CTRL, K_PGUP, K_PGDN, K_TAB, K_F10):
        fcntl.ioctl(fd, 0x40045565, c)
    fcntl.ioctl(fd, 0x405c5503, struct.pack('HHHH80sI', 0x06, 0x1234, 0x5679, 1, b'Argon IR Volumio', 0))
    fcntl.ioctl(fd, 0x5501)
    time.sleep(0.5)
    return fd

KB = None
def pulsar(code):
    for v in (1, 0):
        os.write(KB, struct.pack(EVF, 0, 0, EV_KEY, code, v) + struct.pack(EVF, 0, 0, EV_SYN, 0, 0))

def combo(mod, code):
    os.write(KB, struct.pack(EVF, 0, 0, EV_KEY, mod, 1) + struct.pack(EVF, 0, 0, EV_SYN, 0, 0))
    pulsar(code)
    os.write(KB, struct.pack(EVF, 0, 0, EV_KEY, mod, 0) + struct.pack(EVF, 0, 0, EV_SYN, 0, 0))

def receptor():
    for d in glob.glob('/sys/class/rc/rc*'):
        try:
            if 'gpio_ir_recv' in open(d + '/uevent').read():
                try: open(d + '/protocols', 'w').write('+nec')
                except OSError: pass
                ev = glob.glob(d + '/input*/event*')
                if ev: return '/dev/input/' + os.path.basename(ev[0])
        except OSError: pass
    return None

def presion(cod, repeticion=False):
    """Primer toque (o repeticion) de un boton."""
    if cod in (B_VUP, B_VDN):
        V.api("volume&volume=" + ("plus" if cod == B_VUP else "minus")); return
    if cod == B_MENU:
        return                                    # se decide al soltar / mantener
    if V.juego_abierto():                         # Montezuma: flechas = joystick, OK = saltar
        if cod in FLECHA: pulsar(FLECHA[cod])
        elif cod == B_OK: pulsar(K_SPACE)
        elif cod == B_BACK and not repeticion: V.juego_salir("lib")
        elif cod == B_HOME and not repeticion: V.juego_salir("np")
        return
    if V.spotless_visible():                      # Spotless a la vista en la tele
        if cod in (B_UP, B_DOWN): pulsar(FLECHA[cod])
        elif cod == B_LEFT and not repeticion: combo(K_CTRL, K_PGUP)    # playlist / pestaña anterior
        elif cod == B_RIGHT and not repeticion: combo(K_CTRL, K_PGDN)   # playlist / pestaña siguiente
        elif cod == B_OK: pulsar(K_ENTER)
        elif cod == B_HOME and not repeticion: V.spotless_esconder()   # sigue sonando, se ve en Deck 90
        # Atras: se decide al soltar (Esc) o al mantenerlo 1 s (cerrar Spotless)
        return
    gastado = V.tocar() if not repeticion else False
    if gastado: return
    if cod in FLECHA: pulsar(FLECHA[cod])
    elif cod == B_OK: pulsar(K_ENTER)
    elif cod == B_BACK:
        if V.kiosk("atras") == "np": pulsar(K_ESC)
    elif cod == B_HOME: V.kiosk("alternar")

def correr(mostrar=False):
    global KB
    dev = None
    while not dev:
        dev = receptor()
        if not dev: time.sleep(3)
    if not mostrar: KB = teclado()
    f = open(dev, 'rb', buffering=0)
    print("Control Argon en", dev, flush=True)
    actual, ultimo, desde, rep, menu_hecho = None, 0.0, 0.0, 0.0, False
    while True:
        r = select.select([f], [], [], 0.05)[0]
        ahora = time.time()
        if r:
            data = f.read(EVS * 32)
            for i in range(0, len(data) - EVS + 1, EVS):
                _, _, t, c, v = struct.unpack(EVF, data[i:i + EVS])
                if t != EV_MSC or c != MSC_SCAN: continue
                cod = v & 0xff
                if cod not in CONOCIDOS:
                    if mostrar: print('codigo sin asignar: 0x%x' % v, flush=True)
                    continue
                if cod != actual:
                    actual, desde, rep, menu_hecho = cod, ahora, ahora, False
                    if mostrar: print('boton 0x%x' % cod, flush=True)
                    else:
                        print('boton 0x%x (completo 0x%x)' % (cod, v), flush=True); presion(cod)
                ultimo = ahora
        if actual is not None and not mostrar:
            if ahora - ultimo > 0.18:                         # se solto
                if actual == B_BACK and not menu_hecho and V.spotless_visible():
                    pulsar(K_ESC)                                   # Spotless: atras = Esc
                if actual == B_MENU and not menu_hecho:
                    if V.juego_abierto(): pulsar(K_ESC)            # Montezuma: menu de pausa
                    elif V.spotless_abierto(): V.spotless_cmd("PlayPause")
                    else: V.api("toggle")
                actual = None
            elif actual == B_BACK and not menu_hecho and ahora - desde > 0.9 and V.spotless_visible():
                V.spotless_salir("lib"); menu_hecho = True        # Spotless: mantener Atras = cerrarlo
            elif actual == B_MENU and not menu_hecho and ahora - desde > 0.9:
                if V.juego_abierto(): pass
                elif V.spotless_visible(): combo(K_CTRL, K_B)      # Spotless a la vista: Browse <-> listas
                elif V.spotless_abierto(): V.spotless_cmd("Next")   # Spotless escondido: siguiente
                else: V.cambiar_vista()
                menu_hecho = True
            elif actual in REPITE and ahora - desde > 0.32 and ahora - rep > 0.10:
                presion(actual, repeticion=True); rep = ahora
        elif actual is not None and ahora - ultimo > 0.18:
            actual = None
        if not mostrar:
            V.vigilar()

if __name__ == '__main__':
    correr(mostrar=(len(sys.argv) > 1 and sys.argv[1] == 'test'))
