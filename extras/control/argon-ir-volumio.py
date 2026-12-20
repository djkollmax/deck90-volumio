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
Control de la TELE (HDMI-CEC, Samsung Anynet+), con la tele en la entrada de la Raspberry:
  flechas, OK y Volver = igual que el Argon; EXIT = Deck 90 <-> Biblioteca (como Home del Argon); Play/Pausa = play/pausa; >> / << = siguiente / anterior;
  Stop = parar; A rojo = ir a Deck 90 desde donde sea (mantenido 2 s = reloj con clima); B verde = abrir Spotless;
  C amarillo / D azul = bajar / subir el volumen de la Raspberry (los botones de volumen son de la tele).
Uso: argon-ir-volumio.py [test]
"""
import fcntl, glob, json, os, re, select, struct, subprocess, sys, time, urllib.request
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
# control de la tele por HDMI-CEC: codigos 'ui-cmd' de la norma CEC
K_A, K_R = 30, 19                                   # Deck 90: A = accesos directos, R = reloj con clima
CEC_A_BOTON = {0x01: B_UP, 0x02: B_DOWN, 0x03: B_LEFT, 0x04: B_RIGHT, 0x00: B_OK, 0x2b: B_OK,
               0x0d: B_BACK, 0x2c: B_HOME, 0x09: B_HOME, 0x61: B_MENU,
               0x74: B_VDN, 0x71: B_VUP}                    # C amarillo = volumen -, D azul = volumen +          # 0x61 = tecla unica play/pausa: alterna
CEC_DIRECTO = {0x44: 'play', 0x46: 'pause', 0x4b: 'next', 0x49: 'next', 0x4c: 'prev', 0x48: 'prev', 0x45: 'stop', 0x72: 'deck90', 0x73: 'spotless', 0x35: 'reloj'}

def teclado():
    fd = os.open('/dev/uinput', os.O_WRONLY | os.O_NONBLOCK)
    fcntl.ioctl(fd, 0x40045564, EV_KEY)
    for c in (K_UP, K_DOWN, K_LEFT, K_RIGHT, K_ENTER, K_ESC, K_SPACE, K_Z, K_B, K_CTRL, K_PGUP, K_PGDN, K_TAB, K_F10, K_A, K_R):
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

PASO_TELE = 4                 # volumen con el control de la tele: de a 4 por toque
DESDE_TELE = False            # el boton que se esta manejando vino de la tele (CEC)

def mover_volumen(d):
    try:
        v = int(json.load(urllib.request.urlopen('http://127.0.0.1:3000/api/v1/getState', timeout=3)).get('volume') or 0)
    except Exception:
        V.api('volume&volume=' + ('plus' if d > 0 else 'minus')); return
    V.api('volume&volume=%d' % max(0, min(100, v + d)))

def presion(cod, repeticion=False):
    """Primer toque (o repeticion) de un boton."""
    if cod in (B_VUP, B_VDN):
        if DESDE_TELE: mover_volumen(PASO_TELE if cod == B_VUP else -PASO_TELE)
        else: V.api("volume&volume=" + ("plus" if cod == B_VUP else "minus"))
        return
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

def abrir_cec():
    """cec-ctl en modo monitor: una linea por mensaje; devuelve el proceso (o None si no hay CEC)."""
    try:
        subprocess.run(['cec-ctl', '-d', '/dev/cec0', '--playback', '--osd-name', 'Deck 90'],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        p = subprocess.Popen(['cec-ctl', '-d', '/dev/cec0', '-m'], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, bufsize=0)
        os.set_blocking(p.stdout.fileno(), False)
        print('Control de la tele (CEC) escuchando', flush=True)
        return p
    except (OSError, subprocess.SubprocessError):
        return None

def cec_play_pausa(accion):
    """Play solo reproduce y Pausa solo pausa (nunca alternan)."""
    if V.juego_abierto():
        pulsar(K_ESC); return                       # Montezuma: menu de pausa del juego
    if V.spotless_abierto():
        V.spotless_cmd('Play' if accion == 'play' else 'Pause'); return
    try:
        st = json.load(urllib.request.urlopen('http://127.0.0.1:3000/api/v1/getState', timeout=3))
    except Exception:
        st = {}
    est = st.get('status')
    vivo = st.get('trackType') == 'webradio' or str(st.get('uri', '')).startswith('http') or not st.get('duration')
    if accion == 'pause':
        if est == 'play': V.api('stop' if vivo else 'pause')
    elif est != 'play':
        V.api('play')

def ir_a(destino):
    """A rojo = Deck 90 desde donde sea; B verde = Spotless a la vista (lo abre si estaba cerrado)."""
    if destino == 'deck90':
        if V.juego_abierto(): V.juego_salir('np')
        elif V.spotless_visible(): V.spotless_esconder()          # sigue sonando, al frente Deck 90
        else: V.kiosk('np')
    else:
        if V.juego_abierto(): V.juego_salir('np')
        if not V.spotless_visible():
            subprocess.Popen(['/usr/local/lib/volumio-ctl/spotless.sh', 'abrir'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def reloj_tele():
    """INFO: el reloj con clima de Deck 90 (si ya esta, la misma tecla lo saca)."""
    if V.juego_abierto():
        return
    if V.spotless_visible():
        V.spotless_esconder(); time.sleep(1.5)
    elif ':8766/pantalla' not in (V.kiosk('url') or ''):
        V.kiosk('np'); time.sleep(3)
    pulsar(K_R)

def cec_direccion_ok():
    """True si la Raspberry tiene su direccion CEC (sin ella la tele no le manda las teclas)."""
    try:
        s = subprocess.run(['cec-ctl', '-d', '/dev/cec0'], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return True
    return 'Not Allocated' not in s

def cec_pedir_direccion():
    for a in (['--clear'], ['--playback', '--osd-name', 'Deck 90']):
        subprocess.run(['cec-ctl', '-d', '/dev/cec0'] + a, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)

CEC_PA = {'pa': ''}

def cec_mi_direccion():
    try:
        s = subprocess.run(['cec-ctl', '-d', '/dev/cec0'], capture_output=True, text=True, timeout=5).stdout
        m = re.search(r'Physical Address\s*:\s*([0-9a-f.]+)', s)
        if m and m.group(1) != 'f.f.f.f': CEC_PA['pa'] = m.group(1)
    except (OSError, subprocess.SubprocessError):
        pass
    return CEC_PA['pa']

def cec_responder(*args):
    subprocess.Popen(['cec-ctl', '-d', '/dev/cec0'] + list(args), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def cec_soy_activa():
    pa = CEC_PA['pa'] or cec_mi_direccion()
    if pa: cec_responder('--to', '15', '--active-source', 'phys-addr=' + pa); print('tele: soy la entrada activa', pa, flush=True)

def cec_directo(accion):
    if accion == 'reloj':
        reloj_tele(); return
    if accion in ('deck90', 'spotless'):
        ir_a(accion); return
    if accion in ('play', 'pause'):
        cec_play_pausa(accion); return
    if accion in ('a', 'r'):
        if not V.juego_abierto() and not V.spotless_visible(): pulsar(K_A if accion == 'a' else K_R)
    elif V.spotless_abierto() and accion != 'stop':
        V.spotless_cmd('Next' if accion == 'next' else 'Previous')
    elif V.spotless_abierto():
        V.spotless_cmd('Pause')
    else:
        V.api(accion)

def correr(mostrar=False):
    global KB, DESDE_TELE
    dev = None
    while not dev:
        dev = receptor()
        if not dev: time.sleep(3)
    if not mostrar: KB = teclado()
    f = open(dev, 'rb', buffering=0)
    print("Control Argon en", dev, flush=True)
    pc, pc_prueba, resto, apretado = (None if mostrar else abrir_cec()), time.time(), b'', False
    ult_cec = {}                                   # tecla de la tele -> cuando llego (contra el doble toque)
    cec_revisado = time.time()                     # cada 30 s: tiene la Raspberry su direccion CEC?
    cec_espera, cec_elegida = '', False            # mensaje de la tele que espera la direccion en la linea siguiente
    cec_mi_direccion()
    a_ini, a_ult, a_suelta, a_apretado, a_hecho = 0.0, 0.0, 0.0, False, False   # A rojo: corto / mantenido
    actual, ultimo, desde, rep, menu_hecho = None, 0.0, 0.0, 0.0, False
    while True:
        if not mostrar and (pc is None or pc.poll() is not None) and time.time() - pc_prueba > 10:
            pc, pc_prueba = abrir_cec(), time.time()
        vivo = pc is not None and pc.poll() is None
        r = select.select([f] + ([pc.stdout] if vivo else []), [], [], 0.05)[0]
        ahora = time.time()
        if vivo and pc.stdout in r:
            try:
                resto += pc.stdout.read() or b''
            except (OSError, TypeError):
                pass
            *lineas, resto = resto.split(b'\n')
            for ln in lineas:
                ln = ln.decode('utf-8', 'replace')
                if 'Received from' in ln:            # mensajes de la tele que hay que contestar
                    cec_espera = ''
                    if 'SET_STREAM_PATH' in ln or 'ROUTING_CHANGE' in ln: cec_espera = 'ruta'
                    elif 'ACTIVE_SOURCE' in ln and 'REQUEST' not in ln: cec_elegida = False
                    elif 'REQUEST_ACTIVE_SOURCE' in ln:
                        if cec_elegida: cec_soy_activa()
                    elif 'GIVE_DEVICE_POWER_STATUS' in ln: cec_responder('--to', '0', '--report-power-status', 'pwr-state=0')
                    elif 'MENU_REQUEST' in ln: cec_responder('--to', '0', '--menu-status', 'menu-state=0')
                elif cec_espera == 'ruta' and 'phys-addr' in ln:
                    pa = ln.split(':', 1)[1].strip()
                    if 'orig-phys-addr' in ln: continue
                    cec_espera = ''
                    mia = pa == (CEC_PA['pa'] or cec_mi_direccion())
                    if mia and not cec_elegida: cec_soy_activa()
                    cec_elegida = mia
                    continue
                if 'USER_CONTROL_RELEASED' in ln:
                    if a_ini and a_apretado: a_apretado, a_suelta = False, ahora
                    apretado = False
                    if actual is not None: ultimo = ahora - 1          # se solto: lo resuelve el bloque de abajo
                    continue
                m = re.search(r'ui-cmd: .*\(0x([0-9a-f]+)\)', ln)
                if not m: continue
                c = int(m.group(1), 16)
                if c == 0x72:                                   # A rojo: se decide al soltar o a los 2 s
                    if not a_ini or (not a_apretado and ahora - a_suelta > 0.7):
                        a_ini, a_hecho = ahora, False
                        print('tele: A rojo', flush=True)
                    a_apretado, a_ult = True, ahora
                    continue
                if c in CEC_DIRECTO or CEC_A_BOTON.get(c) in (B_MENU, B_BACK, B_HOME):
                    if ahora - ult_cec.get(c, 0) < 0.8 and not (CEC_A_BOTON.get(c) == actual and apretado):
                        continue                    # el mismo toque repetido por la tele
                    ult_cec[c] = ahora
                elif CEC_A_BOTON.get(c) in (B_VUP, B_VDN) and not (CEC_A_BOTON.get(c) == actual and apretado):
                    if ahora - ult_cec.get(c, 0) < 0.3:
                        continue                    # volumen: doble envio de la tele
                    ult_cec[c] = ahora
                if c in CEC_DIRECTO:
                    print('tele: tecla 0x%02x' % c, flush=True); cec_directo(CEC_DIRECTO[c]); continue
                cod = CEC_A_BOTON.get(c)
                if cod is None:
                    print('tele: tecla sin asignar 0x%02x' % c, flush=True); continue
                if cod == actual and apretado:
                    ultimo = ahora                                       # la tele repite mientras se mantiene
                else:
                    actual, desde, rep, menu_hecho, ultimo, apretado = cod, ahora, ahora, False, ahora, True
                    DESDE_TELE = True
                    print('tele: boton 0x%x' % cod, flush=True); presion(cod)
            r = [x for x in r if x is f]
        if not mostrar and time.time() - cec_revisado > 60:
            cec_revisado = time.time()
            if not cec_direccion_ok():
                cec_pedir_direccion(); cec_mi_direccion()
                if cec_direccion_ok(): print('tele: direccion CEC recuperada', flush=True)
        if a_ini:
            if a_apretado and not a_hecho and ahora - a_ini >= 2.0:
                print('tele: A mantenido -> reloj', flush=True); reloj_tele(); a_hecho = True
            if (not a_apretado and ahora - a_suelta > 0.7) or (a_apretado and ahora - a_ult > 4):
                if not a_hecho: ir_a('deck90')
                a_ini, a_apretado = 0.0, False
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
                    DESDE_TELE = False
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
