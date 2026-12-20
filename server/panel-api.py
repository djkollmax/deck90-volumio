#!/usr/bin/python3
"""Deck 90 - servicio de la pantalla (panel-api). Puerto 8766. Autor: Damian (con Claude).
  GET /sis              -> temperatura CPU, carga, memoria, uptime, IP, senal WiFi, temporizador
  GET /dormir?min=30    -> temporizador: a los N minutos baja el volumen de a poco y para la musica
  GET /dormir?min=0     -> cancela el temporizador
  GET /prefs            -> ajustes rapidos (vumetro, espectro, sensibilidad, velocidad, estilo del panel)
  GET /set?k=clave&v=valor -> cambia un ajuste
"""
import glob, json, os, re, socket, subprocess, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

API = 'http://127.0.0.1:3000/api/v1/'
dormir = {'fin': 0.0, 'hilo': None, 'gen': 0}

VUCONF = '/data/configuration/user_interface/vu_fl/config.json'
PANELCONF = '/data/configuration/user_interface/vu_fl/panel.json'
OPC_VU = {'vu': ['azul', 'noche', 'crema', 'deck90', 'led', 'deckfull', 'deckreel', 'deckclear'],
          'espectro': ['fl', 'showroom', 'analizador'],
          'sens': ['suave', 'normal', 'intensa', 'maxima'],
          'vel': ['lenta', 'normal', 'rapida']}
OPC_PANEL = {'acento': ['ambar', 'cian', 'rojo', 'verde', 'azul', 'blanco'],
             'reloj': ['24', '12', 'seg'],
             'iconos': ['color', 'linea', 'mono'],
             'fondo': ['normal', 'solido', 'claro'],
             'tamano': ['normal', 'chico', 'grande'],
             'fuente': ['logo', 'sololog', 'nombre'],
             'letra': ['si', 'no'],
             'rotar': ['no', '1', '2', '5'],
             'disposicion': ['horizontal', 'vertical'],
             'monitor': ['si', 'no'],
             'eqcurva': ['rock', 'bajos', 'voces', 'calido', 'plano'],
             'fps': ['si', 'no'], 'siguiente': ['si', 'no'], 'modo': ['clasico', 'rack'],
             'diseno': ['auto', 'tv', 'barra', 'compacto', 'mini'],
             'reposo': ['1', '5', '10', 'no'],
             'reposo_estilo': ['cielo', 'flip', 'hifi', 'simple']}
# Curvas del EQ (caps Eq10: 31 63 125 250 500 1k 2k 4k 8k 16k; 67 = 0 dB, ~0,72 dB por punto).
# Todas <= 67: solo recortan, nunca suben -> no saturan.
CURVAS_EQ = {
    'rock':   [67, 66, 65, 62, 60, 61, 63, 65, 67, 67],   # sonrisa: graves y agudos adelante
    'bajos':  [67, 67, 66, 64, 62, 62, 62, 62, 62, 62],   # mas graves (todo lo demas -3,6 dB)
    'voces':  [60, 61, 62, 64, 67, 67, 67, 65, 62, 60],   # medios y voces adelante
    'calido': [67, 67, 66, 65, 64, 63, 62, 60, 58, 56],   # agudos suaves, para escuchar fuerte/largo
    'plano':  [67] * 10,
}
DEF_PANEL = {'acento': 'ambar', 'reloj': '24', 'iconos': 'color', 'fondo': 'normal', 'tamano': 'normal',
             'rotar': 'no', 'disposicion': 'horizontal', 'monitor': 'si', 'eqcurva': 'rock', 'fuente': 'logo', 'letra': 'si', 'fps': 'si', 'siguiente': 'si', 'modo': 'clasico', 'diseno': 'auto', 'reposo': '1', 'reposo_estilo': 'cielo',
             'mezcla_vu': list(OPC_VU['vu']), 'mezcla_esp': list(OPC_VU['espectro'])}
rot = {'ultimo': time.time()}


def leer_json(ruta, defecto):
    try:
        return json.load(open(ruta))
    except Exception:
        return defecto


def prefs():
    vc = leer_json(VUCONF, {})
    pc = dict(DEF_PANEL); pc.update(leer_json(PANELCONF, {}))
    d = {k: (vc.get(k) or {}).get('value') for k in OPC_VU}
    d.update(pc)
    d['eq'] = eq_activo() and pc.get('eq_on', True)
    d['franja'] = subprocess.run(['systemctl', 'is-active', '--quiet', 'vu-fl.service']).returncode == 0
    return d


def guardar_panel(pc):
    tmp = PANELCONF + '.tmp'; json.dump(pc, open(tmp, 'w')); os.replace(tmp, PANELCONF)


def poner_modelo(cambios):
    vc = leer_json(VUCONF, {})
    for k, v in cambios.items():
        vc[k] = {'type': 'string', 'value': v}
    tmp = VUCONF + '.tmp'; json.dump(vc, open(tmp, 'w')); os.replace(tmp, VUCONF)


def rotador():
    """Shuffle: cada N minutos (solo mientras suena y con la franja visible) cambia vumetro y espectro."""
    import random
    while True:
        time.sleep(5)
        try:
            pr = prefs()
            n = pr.get('rotar', 'no')
            if n == 'no' or not pr.get('franja'):
                rot['ultimo'] = time.time(); continue
            if time.time() - rot['ultimo'] < int(n) * 60:
                continue
            if (api('getState') or {}).get('status') != 'play':
                continue
            cambios = {}
            for k, lista in (('vu', 'mezcla_vu'), ('espectro', 'mezcla_esp')):
                op = [x for x in pr.get(lista) or [] if x in OPC_VU[k] and x != pr.get(k)]
                if op:
                    cambios[k] = random.choice(op)
            if cambios:
                poner_modelo(cambios)
            rot['ultimo'] = time.time()
        except Exception as e:
            print('rotador', e, flush=True)


def eq_activo():
    try:
        return bool(leer_json('/data/configuration/plugins.json', {})['audio_interface']['eq_rock']['enabled']['value'])
    except Exception:
        return False


def cambiar_eq(prender):
    """Prende/apaga el complemento EQ Rock y reengancha mpd (mpd guarda la cadena ALSA al abrirla)."""
    if eq_activo() == prender:
        return
    subprocess.run(['node', '/home/volumio/vu-fl/plugin-onoff.js', 'audio_interface', 'eq_rock',
                    'enable' if prender else 'disable'], timeout=20)
    antes = os.path.getmtime('/etc/asound.conf') if os.path.exists('/etc/asound.conf') else 0
    def reenganchar():
        fin = time.time() + 5                           # Volumio rearma /etc/asound.conf: espero a que cambie
        while time.time() < fin and (os.path.getmtime('/etc/asound.conf') if os.path.exists('/etc/asound.conf') else 0) == antes:
            time.sleep(0.15)
        time.sleep(0.3)
        st = (api('getState') or {})
        sonando = st.get('status') == 'play' and st.get('service') not in ('soloist_connect', 'airplay_emulation')
        subprocess.run(['sudo', '-n', 'systemctl', 'restart', 'mpd'], timeout=30)
        time.sleep(0.6)
        if sonando:
            api('commands/?cmd=play')
    threading.Thread(target=reenganchar, daemon=True).start()

EQ_HOME = '/data/INTERNAL/eq_rock/home'
eq_mem = {'actual': None}
eq_lock = threading.Lock()


def _amixer_eq(valores):
    os.makedirs(EQ_HOME, exist_ok=True)
    rc = os.path.join(EQ_HOME, '.asoundrc')
    if not os.path.exists(rc):
        open(rc, 'w').write('ctl.eqrock_set {\n type equal\n library "/usr/lib/ladspa/caps.so"\n module "Eq10"\n'
                            ' controls "/data/INTERNAL/eq_rock/alsaequal.bin"\n}\n')
    cmds = ''.join('cset numid=%d %d,%d\n' % (i + 1, v, v) for i, v in enumerate(valores))
    subprocess.run(['amixer', '-q', '-s', '-D', 'eqrock_set'], input=cmds, text=True, timeout=5,
                   env=dict(os.environ, HOME=EQ_HOME), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def curva_suave(destino):
    with eq_lock:
        ini = eq_mem['actual'] or destino
        pasos = 5 if ini != destino else 1
        for p in range(1, pasos + 1):
            _amixer_eq([round(a + (b - a) * p / pasos) for a, b in zip(ini, destino)])
            if p < pasos:
                time.sleep(0.04)
        eq_mem['actual'] = list(destino)



def cambiar(k, v):
    if k == 'eq' and v in ('si', 'no'):
        pc = leer_json(PANELCONF, {})
        pc['eq_on'] = v == 'si'; guardar_panel(pc)   # eq-suave2
        if v == 'no':
            if eq_activo():
                curva_suave(CURVAS_EQ['plano'])          # se oye plano ya
                cambiar_eq(False)                        # y despues el bypass real (bit-perfect)
        else:
            curva_suave(CURVAS_EQ[pc.get('eqcurva', 'rock')])
            if not eq_activo():
                cambiar_eq(True)
        p = prefs(); p['eq'] = v == 'si'
        return p
    if k in ('mezcla_vu', 'mezcla_esp'):
        base = OPC_VU['vu' if k == 'mezcla_vu' else 'espectro']
        if v in base:
            pc = leer_json(PANELCONF, {})
            l = [x for x in (pc.get(k) or list(base)) if x in base]
            if v in l:
                if len(l) > 1: l.remove(v)
            else:
                l.append(v)
            pc[k] = [x for x in base if x in l]
            guardar_panel(pc)
        return prefs()
    if k in OPC_VU and v in OPC_VU[k]:
        rot['ultimo'] = time.time()
        vc = leer_json(VUCONF, {})
        vc[k] = {'type': 'string', 'value': v}
        tmp = VUCONF + '.tmp'; json.dump(vc, open(tmp, 'w')); os.replace(tmp, VUCONF)
    elif k == 'eqcurva' and v in CURVAS_EQ:
        pc = leer_json(PANELCONF, {}); pc[k] = v; pc['eq_on'] = True; guardar_panel(pc)
        curva_suave(CURVAS_EQ[v])
        if not eq_activo():
            cambiar_eq(True)
    elif k in OPC_PANEL and v in OPC_PANEL[k]:
        pc = leer_json(PANELCONF, {}); pc[k] = v
        tmp = PANELCONF + '.tmp'; json.dump(pc, open(tmp, 'w')); os.replace(tmp, PANELCONF)
    elif k == 'franja' and v in ('si', 'no'):
        subprocess.run(['sudo', '-n', 'systemctl', 'start' if v == 'si' else 'stop', 'vu-fl.service'], timeout=20)
    return prefs()


def api(cmd):
    try:
        return json.load(urllib.request.urlopen(API + cmd, timeout=3))
    except Exception:
        return None


def leer(ruta, defecto=''):
    try:
        return open(ruta).read().strip()
    except OSError:
        return defecto


def ip_local():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1)); return s.getsockname()[0]
    except OSError:
        return ''
    finally:
        s.close()


def wifi():
    for l in leer('/proc/net/wireless').splitlines()[2:]:
        p = l.split()
        if len(p) > 3:
            try: return int(float(p[3]))
            except ValueError: pass
    return None


# ---------- monitor liviano: solo mide si alguien lo esta mirando (pedido en los ultimos 30 s) ----------
mon = {'cpu': None, 'nucleos': [], 'gpu': None, 'mhz': None, 'watts': None, 'throttled': None, 'visto': 0.0}
GPU_STATS = '/sys/devices/platform/axi/1002000000.v3d/gpu_stats'


def _cpu_tiempos():
    out = []
    for l in leer('/proc/stat').splitlines():
        if not l.startswith('cpu'): break
        v = [int(x) for x in l.split()[1:9]]
        ocioso = v[3] + v[4]
        out.append((sum(v), ocioso))
    return out


def _gpu_tiempo():
    t = r = 0
    for l in leer(GPU_STATS).splitlines()[1:]:
        p = l.split()
        if len(p) >= 4 and p[0] in ('render', 'bin', 'tfu', 'csd'):
            t = int(p[1]); r = max(r, int(p[3]))
    return t, r


def _pmic():
    try:
        txt = subprocess.run(['vcgencmd', 'pmic_read_adc'], capture_output=True, text=True, timeout=3).stdout
    except Exception:
        return None
    amp, volt = {}, {}
    for l in txt.splitlines():
        l = l.strip()
        if ' current(' in l:
            amp[l.split()[0][:-2]] = float(l.split('=')[1].rstrip('A'))
        elif ' volt(' in l:
            volt[l.split()[0][:-2]] = float(l.split('=')[1].rstrip('V'))
    w = sum(a * volt.get(k, 0) for k, a in amp.items())
    return round(w, 1) if w else None


def monitor_hilo():
    prev_c, prev_g, n = _cpu_tiempos(), _gpu_tiempo(), 0
    while True:
        time.sleep(2)
        if time.time() - mon['visto'] > 30:
            prev_c, prev_g = _cpu_tiempos(), _gpu_tiempo(); continue
        c, g = _cpu_tiempos(), _gpu_tiempo()
        pct = []
        for (t1, o1), (t0, o0) in zip(c, prev_c):
            dt = t1 - t0
            pct.append(round(100 * (1 - (o1 - o0) / dt)) if dt > 0 else 0)
        if pct:
            mon['cpu'], mon['nucleos'] = pct[0], pct[1:]
        if g[0] > prev_g[0]:
            mon['gpu'] = min(100, round(100 * (g[1] - prev_g[1]) / (g[0] - prev_g[0])))
        prev_c, prev_g = c, g
        try: mon['mhz'] = round(int(leer('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq', '0')) / 1000)
        except ValueError: pass
        n += 1
        if n % 3 == 1:          # consumo y limitacion cada ~6 s (vcgencmd tarda ~20 ms)
            mon['watts'] = _pmic()
            try:
                t = subprocess.run(['vcgencmd', 'get_throttled'], capture_output=True, text=True, timeout=3).stdout
                mon['throttled'] = t.strip().split('=')[-1]
            except Exception:
                pass


def rescate_hilo():
    """Si mpd se cae por un corte de la placa ("Broken pipe" / "Failed to open audio output"),
    Volumio queda en PAUSA solo. Mira el final de /var/log/mpd.log cada 3 s y vuelve a dar play."""
    ruta = '/var/log/mpd.log'
    try: pos = os.path.getsize(ruta)
    except OSError: pos = 0
    ultimo = 0.0
    while True:
        time.sleep(3)
        try:
            if not os.path.exists(ruta):
                pos = 0; continue
            tam = os.path.getsize(ruta)
            if tam < pos: pos = 0
            if tam == pos: continue
            with open(ruta, 'rb') as f:
                f.seek(pos); nuevo = f.read(65536).decode('utf-8', 'ignore')
            pos = tam
            if 'Failed to open audio output' not in nuevo and 'Broken pipe' not in nuevo:
                continue
            if time.time() - ultimo < 30:
                continue
            time.sleep(2)
            if (api('getState') or {}).get('status') == 'pause':
                ultimo = time.time()
                print('rescate: mpd se cayo (Broken pipe), vuelvo a dar play', flush=True)
                api('commands/?cmd=play')
        except Exception as e:
            print('rescate', e, flush=True)


EMICACHE = '/data/configuration/user_interface/vu_fl/emisoras.json'
emisoras = leer_json(EMICACHE, {})


def emisora(uri):
    """Busca la radio por la direccion del stream en radio-browser.info (nombre, logo, pais, estilos). Con cache."""
    from urllib.parse import quote
    if not uri: return {}
    if uri in emisoras: return emisoras[uri]
    dato = {}
    respondio = False
    for srv in ('de1', 'de2', 'fi1', 'at1'):
        try:
            req = urllib.request.Request('https://%s.api.radio-browser.info/json/stations/byurl?url=%s' % (srv, quote(uri, safe='')),
                                         headers={'User-Agent': 'Deck90/0.1 (Volumio)'})
            l = json.load(urllib.request.urlopen(req, timeout=4))
            if l:
                e = l[0]
                dato = {'nombre': e.get('name', '').strip(), 'logo': e.get('favicon', '').strip(),
                        'pais': e.get('country', ''), 'estilos': ', '.join(e.get('tags', '').split(',')[:3])}
            respondio = True
            break
        except Exception:
            continue
    if not respondio:
        return {'error': 'red'}                     # sin internet: no se guarda, se reintenta despues
    emisoras[uri] = dato
    try:
        tmp = EMICACHE + '.tmp'; json.dump(emisoras, open(tmp, 'w')); os.replace(tmp, EMICACHE)
    except OSError:
        pass
    return dato


FUENTES = {'tidal': 'Tidal', 'soloist_connect': 'Spotify', 'spop': 'Spotify', 'webradio': 'Radio', 'radio_browser': 'Radio',
           'radio_paradise': 'Radio Paradise', '80s80s': '80s80s', 'jellyfin': 'Jellyfin', 'mpd': 'Biblioteca',
           'ytmusic': 'YouTube Music', 'ytcr': 'YouTube', 'airplay_emulation': 'AirPlay', 'upnp': 'UPnP',
           'cd_controller': 'CD'}
SPOTIFY_TIER = {'Lossless': ('FLAC', None, 'Sin pérdida'), 'Very High': ('OGG Vorbis', 320, 'Muy alta'),
                'High': ('OGG Vorbis', 160, 'Alta'), 'Normal': ('OGG Vorbis', 96, 'Normal'), 'Low': ('OGG Vorbis', 24, 'Baja')}


def mpd_status():
    import socket as so
    d = {}
    try:
        c = so.create_connection(('127.0.0.1', 6600), timeout=1)
        c.recv(64)
        c.sendall(b'status\ncurrentsong\nclose\n')
        buf = b''
        while True:
            x = c.recv(4096)
            if not x: break
            buf += x
        c.close()
        for l in buf.decode('utf-8', 'ignore').splitlines():
            if ': ' in l:
                k, v = l.split(': ', 1); d.setdefault(k.lower(), v)
    except Exception:
        pass
    return d


NO_DAC = ('loopback', 'vc4hdmi', 'controller', 'dummy')


def dac_activo():
    """(ruta, nombre) de la placa de audio real: la que está sonando, si no la primera que no sea Loopback/HDMI."""
    cands = []
    for card in sorted(glob.glob('/proc/asound/card*')):
        try:
            cid = open(card + '/id').read().strip()
            if cid.lower().startswith(NO_DAC):
                continue
            nombre = (leer(card + '/../cards') and cid) or cid
            est = leer(card + '/pcm0p/sub0/status')
            cands.append((0 if 'RUNNING' in est else 1, card, cid))
        except Exception:
            pass
    if not cands:
        return None, ''
    cands.sort()
    return cands[0][1], cands[0][2]


def salida_dac():
    card, _ = dac_activo()
    if not card:
        return None
    try:
        hp = leer(card + '/pcm0p/sub0/hw_params')
        if not hp or hp == 'closed':
            return None
        kv = dict(l.split(': ', 1) for l in hp.splitlines() if ': ' in l)
        rate = int(kv.get('rate', '0').split()[0])
        bits = re.search(r'(\d+)', kv.get('format', '')).group(1)
        return '%s kHz · %s bit' % (('%g' % (rate / 1000)), bits)
    except Exception:
        return None


def khz(v):
    try:
        f = float(str(v).lower().replace('khz', '').strip()) if 'khz' in str(v).lower() else int(v) / 1000
        return '%g' % f
    except Exception:
        return ''


def spotless_ahora():
    """Lo que suena en Spotless (puente MPRIS dentro del Debian arm64). {'ok': False} si no esta abierto."""
    try:
        with urllib.request.urlopen('http://127.0.0.1:8767/ahora', timeout=0.8) as r:
            return json.loads(r.read().decode())
    except Exception:
        return {'ok': False}


JUEGO = '/usr/local/lib/volumio-ctl/montezuma.sh'


def juego_abierto():
    return subprocess.run(['pgrep', '-f', r'^\./montezuma( |$)'], capture_output=True).returncode == 0


def juego(accion):
    instalado = os.path.exists('/data/spotless/root/opt/Montezuma/montezuma') and os.path.exists(JUEGO)
    if instalado and accion in ('abrir', 'cerrar'):
        subprocess.run(['sudo', '-n', JUEGO, accion], timeout=30, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pant_registrar('Montezuma: ' + accion)
    return {'instalado': instalado, 'abierto': instalado and juego_abierto()}


SPL_LISTAS = '/data/spotless/root/home/volumio/.config/spotless/playlists.json'
BIBLIO_FUERA = {'artists://', 'albums://', 'genres://'}


def accesos():
    """Todo lo que muestra la pantalla de Accesos directos de Deck 90."""
    r = {'radios': [], 'favoritos': [], 'spotless': [], 'bibliotecas': []}
    vistos = set()
    j = api('browse?uri=radio/favourites') or {}
    for l in (j.get('navigation') or {}).get('lists', []):
        for i in l.get('items', []):
            u = i.get('uri') or ''
            if not u or u in vistos: continue
            t = i.get('title') or ''
            if ' - ' in t and any(x.get('uri') == u and ' - ' not in (x.get('title') or '') for x in l.get('items', [])):
                continue                                   # "Artista - Tema" guardado al vuelo: queda la emisora
            vistos.add(u)
            logo = (emisoras.get(u) or {}).get('logo') or ''
            r['radios'].append({'titulo': t, 'uri': u, 'service': i.get('service') or 'webradio',
                                'albumart': i.get('albumart') or '', 'logo': logo})
    faltan = [x['uri'] for x in r['radios'] if not x['logo'] and not (emisoras.get(x['uri']) or {}).get('porNombre')]
    if faltan:                                             # logos: se buscan de fondo, aparecen la proxima vez
        nombres = {x['uri']: x['titulo'] for x in r['radios']}
        def buscar_logos(us):
            from urllib.parse import quote
            for u in us:
                try:
                    d = emisora(u)
                    if d.get('error') or d.get('logo'): continue
                    nom = re.sub(r'\s*\(.*?\)', '', nombres.get(u, '')).strip()
                    if not nom: continue
                    req = urllib.request.Request('https://de1.api.radio-browser.info/json/stations/byname/%s?limit=5&order=votes&reverse=true&hidebroken=true' % quote(nom),
                                                 headers={'User-Agent': 'Deck90/0.1 (Volumio)'})
                    l = [e for e in json.load(urllib.request.urlopen(req, timeout=5)) if (e.get('favicon') or '').startswith('http')]
                    if l:
                        d = dict(d); d['logo'] = l[0]['favicon'].strip(); emisoras[u] = d
                    else:
                        d = dict(d); d['porNombre'] = 1; emisoras[u] = d
                    tmp = EMICACHE + '.tmp'; json.dump(emisoras, open(tmp, 'w')); os.replace(tmp, EMICACHE)
                except Exception:
                    pass
        threading.Thread(target=buscar_logos, args=(faltan[:30],), daemon=True).start()
    j = api('browse?uri=favourites') or {}
    for l in (j.get('navigation') or {}).get('lists', []):
        for i in l.get('items', []):
            if i.get('service') in ('spop',): continue        # complemento quitado
            r['favoritos'].append({'titulo': i.get('title') or '', 'artista': i.get('artist') or '', 'uri': i.get('uri') or '',
                                   'service': i.get('service') or 'mpd', 'type': i.get('type') or 'song', 'albumart': i.get('albumart') or ''})
    if os.path.exists(SPL_LISTAS) and os.path.exists('/data/spotless/root/opt/Spotless/spotless'):
        try:
            for n, pl in enumerate(json.load(open(SPL_LISTAS)).get('playlists', [])):
                temas = len(pl.get('entries') or [])
                if temas: r['spotless'].append({'i': n, 'nombre': pl.get('name') or 'Lista', 'temas': temas})
        except Exception:
            pass
    j = api('browse') or {}
    for i in (j.get('navigation') or {}).get('lists', []):
        u = i.get('uri') or ''
        if u in BIBLIO_FUERA: continue
        r['bibliotecas'].append({'nombre': i.get('name') or '', 'uri': u, 'icono': i.get('albumart') or ''})
    return r


def spotless_lista(n):
    """Toca la lista n de Spotless (n = lugar en playlists.json) sin mostrar Spotless: Deck 90 queda al frente.
    Spotless retoma esa lista donde habia quedado (su 'playing' + el cursor de la lista). Si ya estaba abierto
    con otra lista se cierra y vuelve a arrancar en el fondo: sin mostrarlo no acepta teclas."""
    def esperar(cond, seg):
        fin = time.time() + seg
        while time.time() < fin:
            a = spotless_ahora()
            if cond(a): return a
            time.sleep(0.5)
        return spotless_ahora()

    def hacer():
        try:
            d = leer_json(SPL_LISTAS, {})
            pid = d['playlists'][n]['id']
            nombre = d['playlists'][n].get('name', '')
        except Exception:
            pant_registrar('spotless_lista: no hay lista %s' % n); return
        abierto = subprocess.run(['pgrep', '-f', '^/opt/Spotless/spotless'], capture_output=True).returncode == 0
        if abierto and d.get('playing') == pid:            # ya es la lista de ahora: solo que suene
            spotless_cmd('Play'); pant_registrar('Spotless: sigue la lista %s' % nombre); return
        if abierto:
            subprocess.run(['sudo', '-n', SPOTLESS, 'cerrar'], capture_output=True, timeout=20)
        r = subprocess.run(['sudo', '-n', SPOTLESS, 'lista', str(pid)], capture_output=True, text=True, timeout=20)
        if r.returncode != 0:
            pant_registrar('spotless_lista: ' + (r.stdout + r.stderr).strip()[:120]); return
        subprocess.run(['sudo', '-n', SPOTLESS, 'fondo'], capture_output=True, timeout=40)
        esperar(lambda a: a.get('ok'), 20)                   # puente MPRIS listo
        spotless_cmd('Play')                               # Spotify tarda en conectar: el Play queda pedido
        a = esperar(lambda a: a.get('estado') == 'Playing' and a.get('titulo'), 30)
        if a.get('estado') != 'Playing':
            spotless_cmd('Play')
        pant_registrar('Spotless: lista %s (%s)' % (nombre, a.get('estado')))
    threading.Thread(target=hacer, daemon=True).start()
    return {'ok': True}


def spotless_cmd(c):
    from urllib.parse import quote
    try:
        with urllib.request.urlopen('http://127.0.0.1:8767/cmd?c=' + quote(c), timeout=3) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        return {'ok': False, 'error': str(e)[:80]}


def calidad():
    sp = spotless_ahora()
    if sp.get('ok') and sp.get('estado') in ('Playing', 'Paused'):
        return {'fuente': 'Spotless', 'codec': 'OGG Vorbis', 'sr': '44.1 kHz', 'bits': '', 'kbps': 320,
                'nota': 'Spotify por Spotless (reproductor de Nico)', 'nivel': 'comp', 'corto': 'OGG 320 kbps',
                'salida': salida_dac(), 'proceso': ['Spotless: sin el EQ de Volumio'], 'servicio': 'spotless',
                'dac': (leer_json(PANELCONF, {}) or {}).get('dac_nombre') or dac_activo()[1]}
    st = api('getState') or {}
    srv = st.get('service') or ''
    tt = (st.get('trackType') or '').lower()
    uri = (st.get('uri') or '').lower()
    fuente = FUENTES.get(srv, srv.capitalize() or '—')
    codec, sr, bits, kbps, nota = '', khz(st.get('samplerate') or ''), '', None, ''
    bd = str(st.get('bitdepth') or '')
    m = re.search(r'(\d+)', bd)
    if m and 'bit' in bd.lower(): bits = m.group(1)
    br = re.search(r'(\d+)', str(st.get('bitrate') or ''))
    if br: kbps = int(br.group(1))
    if srv in ('soloist_connect', 'spop'):
        t = SPOTIFY_TIER.get(bd)
        if t:
            codec, kbps, nota = t[0], t[1], t[2]
            if codec == 'FLAC': bits = bits or '16'
        else:
            codec, nota = 'OGG Vorbis', 'midiendo…'
        sr = sr or '44.1'
    else:
        mp = mpd_status() if st.get('status') == 'play' else {}
        au = mp.get('audio', '')                      # ej. 44100:16:2  (f = flotante)
        if au and not sr:
            p = au.split(':'); sr = khz(p[0])
        if au and not bits:
            b = au.split(':')[1] if ':' in au else ''
            bits = b if b.isdigit() else ''
        if mp.get('bitrate') and not kbps:
            try: kbps = int(mp['bitrate'])
            except ValueError: pass
        ext = re.search(r'\.(flac|mp3|aac|m4a|ogg|opus|wav|dsf|dff|alac|aiff?)(\?|$)', uri)
        if srv == 'cd_controller' or uri.startswith(('cdda:', 'cdaudio')):   # CD de audio: PCM sin comprimir
            codec, sr, bits, kbps, nota = 'WAV', sr or '44.1', bits or '16', kbps or 1411, 'CD de audio (PCM)'
        elif srv == 'tidal' or tt in ('flac', 'tidal'): codec = 'FLAC'
        elif ext: codec = {'m4a': 'AAC', 'aif': 'AIFF', 'aiff': 'AIFF', 'dsf': 'DSD', 'dff': 'DSD'}.get(ext.group(1), ext.group(1).upper())
        elif tt in ('mp3', 'aac', 'ogg', 'opus', 'wav', 'alac', 'dsd'): codec = tt.upper()
        elif srv == 'airplay_emulation': codec = 'ALAC'
        elif srv in ('ytmusic', 'ytcr'): codec = 'Opus/AAC'
        elif 'aac' in uri: codec = 'AAC'
        elif 'flac' in uri: codec = 'FLAC'
        elif 'mp3' in uri: codec = 'MP3'
        elif tt == 'webradio' or 'radio' in srv: codec = 'MP3/AAC' if (kbps or 0) < 600 else 'FLAC'
    perdida = codec in ('FLAC', 'ALAC', 'WAV', 'AIFF', 'DSD')
    try: hires = perdida and (float(sr or 0) > 48 or int(bits or 0) > 16)
    except ValueError: hires = False
    nivel = 'hires' if hires else ('cd' if perdida else 'comp')
    if perdida:
        corto = '%s %s/%s' % ('CD' if srv == 'cd_controller' else 'FLAC' if codec == 'FLAC' else codec, sr or '?', bits or '?')
    else:
        corto = '%s %s' % (codec.split('/')[0].replace('OGG Vorbis', 'OGG') or 'Audio', ('%d kbps' % kbps) if kbps else '')
    sal = salida_dac()
    proc = []
    if os.path.isdir('/data/plugins/audio_interface/eq_rock'):
        try:
            if leer_json('/data/configuration/plugins.json', {}).get('audio_interface', {}).get('eq_rock', {}).get('enabled', {}).get('value'):
                nom = {'rock': 'rock', 'bajos': 'más bajos', 'voces': 'voces', 'calido': 'cálido', 'plano': 'plano'}
                _pc = leer_json(PANELCONF, {})
                proc.append(('EQ %s (a 44.1 kHz)' % nom.get(_pc.get('eqcurva', 'rock'), 'rock')) if _pc.get('eq_on', True)
                            else 'EQ apagado (plano, a 44.1 kHz)')
        except Exception:
            pass
    if srv in ('soloist_connect',) and leer_json('/data/configuration/music_service/soloist_connect/config.json', {}).get('loudness_normalization', {}).get('value'):
        proc.append('normalización de volumen de Spotify')
    return {'fuente': fuente, 'codec': codec, 'sr': sr, 'bits': bits, 'kbps': kbps, 'nota': nota,
            'nivel': nivel, 'corto': corto.strip(), 'salida': sal, 'proceso': proc, 'servicio': srv,
            'dac': (leer_json(PANELCONF, {}) or {}).get('dac_nombre') or dac_activo()[1]}


# ---------- selector de sistema: "pasaje de ida" (la vuelta a Volumio es automatica) ----------
# El numero va como argumento de reboot: la Pi 5 arranca UNA vez desde esa particion del SSD.
# Recalbox: particion 4 = no existe / sin sistema -> el bootloader sigue de largo (BOOT_ORDER 0xf614:
# USB, despues SD) y arranca la microSD. Al reiniciar Recalbox ya no hay nota -> vuelve Volumio.
# Pi 5: el numero de particion como argumento NO llega (arg1=0). Se usa tryboot: /boot/autoboot.txt
# tiene [tryboot] boot_partition=4 y se reinicia con "0 tryboot" (vale una sola vez).
SISTEMAS = {}   # desactivado 13-dic: el salto a Recalbox dejo la Pi en loop


def arrancar(so):
    if so not in SISTEMAS:
        return {'ok': False, 'error': 'sistema desconocido'}
    arg = SISTEMAS[so]
    def hacer():
        time.sleep(1.5)
        cmd = ['sudo', '-n', 'systemctl', 'reboot'] + ([arg] if arg else [])
        print('arrancar:', so, cmd, flush=True)
        subprocess.run(cmd)
    threading.Thread(target=hacer, daemon=True).start()
    return {'ok': True, 'so': so}


TAPACACHE = '/data/configuration/user_interface/vu_fl/tapas.json'
tapas = leer_json(TAPACACHE, {})


def buscar_tapa(q):
    """Radios que mandan "Artista - Tema" sin imagen: busca la tapa en el catalogo de iTunes (sin clave).
    Devuelve {'url': ...} o {} si no la encuentra. Con cache en disco."""
    from urllib.parse import quote
    q = (q or '').strip()
    if ' - ' not in q or len(q) > 200:
        return {}
    clave = q.lower()
    if clave in tapas:
        return tapas[clave]
    art, tema = [x.strip() for x in q.split(' - ', 1)]
    tema = re.sub(r'\s*[\(\[].*?[\)\]]', '', tema).strip()          # saca (Remix), [Live], etc.
    dato = {}
    try:
        u = 'https://itunes.apple.com/search?entity=song&limit=5&term=' + quote(art + ' ' + tema)
        l = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'VolumioPanel/1.0'}), timeout=6)).get('results', [])
        def norm(x): return re.sub(r'[^a-z0-9]', '', (x or '').lower())
        mejor = next((r for r in l if norm(art)[:6] in norm(r.get('artistName'))), l[0] if l else None)
        if mejor and mejor.get('artworkUrl100'):
            dato = {'url': mejor['artworkUrl100'].replace('100x100bb', '600x600bb'),
                    'album': mejor.get('collectionName', ''), 'artista': mejor.get('artistName', '')}
    except Exception:
        return {'error': 'red'}                     # error de red: no se guarda, se reintenta despues
    tapas[clave] = dato
    if len(tapas) > 3000:
        for k in list(tapas)[:1000]: tapas.pop(k, None)
    try:
        tmp = TAPACACHE + '.tmp'; json.dump(tapas, open(tmp, 'w')); os.replace(tmp, TAPACACHE)
    except OSError:
        pass
    return dato


LETRACACHE = '/data/configuration/user_interface/vu_fl/letras.json'
letras = leer_json(LETRACACHE, {})


def _lrc(txt):
    """'[01:23.45] linea' -> [[83.45, 'linea'], ...]"""
    out = []
    for l in (txt or '').splitlines():
        for m in re.finditer(r'\[(\d+):(\d+(?:\.\d+)?)\]', l):
            pass
        tiempos = re.findall(r'\[(\d+):(\d+(?:\.\d+)?)\]', l)
        texto = re.sub(r'\[[^\]]*\]', '', l).strip()
        for mm, ss in tiempos:
            out.append([round(int(mm) * 60 + float(ss), 2), texto])
    out.sort(key=lambda x: x[0])
    return out


def buscar_letra(artista, tema, album='', dur=0):
    """Letra sincronizada de LRCLIB (gratis, sin clave). {'sync': [[seg, linea]...]} | {'instrumental': True} | {}"""
    from urllib.parse import urlencode
    artista, tema = (artista or '').strip(), re.sub(r'\s*[\(\[](feat|ft|with|remaster|live|en vivo|version)[^\)\]]*[\)\]]', '', (tema or ''), flags=re.I).strip()
    if not artista or not tema:
        return {}
    clave = (artista + '|' + tema).lower()
    if clave in letras:
        return letras[clave]
    ua = {'User-Agent': 'Deck90/0.1 (Volumio; https://github.com/)'}
    dato = {}
    try:
        q = {'artist_name': artista, 'track_name': tema}
        if album: q['album_name'] = album
        if dur: q['duration'] = int(dur)
        r = None
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request('https://lrclib.net/api/get?' + urlencode(q), headers=ua), timeout=8))
        except Exception:
            r = None
        if not r or not (r.get('syncedLyrics') or r.get('instrumental')):
            l = json.load(urllib.request.urlopen(urllib.request.Request(
                'https://lrclib.net/api/search?' + urlencode({'artist_name': artista, 'track_name': tema}), headers=ua), timeout=8))
            l = [x for x in l if x.get('syncedLyrics')] or l
            if dur:
                l.sort(key=lambda x: abs((x.get('duration') or 0) - dur))
            r = l[0] if l else None
        if r:
            if r.get('instrumental'):
                dato = {'instrumental': True}
            elif r.get('syncedLyrics'):
                dato = {'sync': _lrc(r['syncedLyrics'])}
    except Exception:
        return {}                                    # error de red: no se guarda
    letras[clave] = dato
    if len(letras) > 1500:
        for k in list(letras)[:500]: letras.pop(k, None)
    try:
        tmp = LETRACACHE + '.tmp'; json.dump(letras, open(tmp, 'w')); os.replace(tmp, LETRACACHE)
    except OSError:
        pass
    return dato


def sis():
    mon['visto'] = time.time()
    up = float(leer('/proc/uptime', '0').split()[0] or 0)
    mem = {}
    for l in leer('/proc/meminfo').splitlines():
        k, v = l.split(':', 1); mem[k] = int(v.split()[0])
    usada = 100 - round(100 * mem.get('MemAvailable', 0) / max(1, mem.get('MemTotal', 1)))
    resta = max(0, int(dormir['fin'] - time.time())) if dormir['fin'] else 0
    return {
        'temp': round(int(leer('/sys/class/thermal/thermal_zone0/temp', '0')) / 1000, 1),
        'carga': os.getloadavg()[0], 'mem': usada, 'uptime': int(up),
        'ip': ip_local(), 'wifi': wifi(), 'host': socket.gethostname(),
        'dormir': resta,
        'cpu': mon['cpu'], 'nucleos': mon['nucleos'], 'gpu': mon['gpu'], 'mhz': mon['mhz'],
        'watts': mon['watts'], 'throttled': mon['throttled'],
    }


def temporizador(gen, minutos):
    fin = time.time() + minutos * 60
    while time.time() < fin - 30:
        time.sleep(1)
        if dormir['gen'] != gen: return
    st = api('getState') or {}
    vol0 = int(st.get('volume') or 0)
    # ultimos 30 s: baja el volumen suave
    for i in range(30):
        if dormir['gen'] != gen:
            api('commands/?cmd=volume&volume=%d' % vol0); return
        api('commands/?cmd=volume&volume=%d' % max(0, round(vol0 * (1 - (i + 1) / 30))))
        time.sleep(1)
    api('commands/?cmd=stop')
    time.sleep(1.5)
    api('commands/?cmd=volume&volume=%d' % vol0)   # queda listo para la proxima
    dormir['fin'] = 0.0



# --- pantalla propia ---
PANT_DIR = '/usr/local/lib/volumio-ctl/pantalla'
PANT_LOG = '/data/INTERNAL/pantalla/registro.log'
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
        '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
        '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'}
latido = {'t': 0.0, 'fps': 0, 'listo': False}
captura_lock = threading.Lock()


def pant_registrar(linea):
    try:
        os.makedirs(os.path.dirname(PANT_LOG), exist_ok=True)
        if os.path.exists(PANT_LOG) and os.path.getsize(PANT_LOG) > 1000000:
            os.replace(PANT_LOG, PANT_LOG + '.1')
        with open(PANT_LOG, 'a') as f:
            f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + linea.replace('\n', ' | ')[:2000] + '\n')
    except Exception:
        pass


def pant_archivo(rel):
    base = os.path.realpath(PANT_DIR)
    ruta = os.path.realpath(os.path.join(base, rel))
    if ruta != base and not ruta.startswith(base + os.sep):
        return None
    if os.path.isdir(ruta):
        ruta = os.path.join(ruta, 'index.html')
    return ruta if os.path.isfile(ruta) else None


def pant_version():
    return leer(os.path.join(PANT_DIR, 'version.txt'), '0')


captura_mem = {'t': 0.0, 'w': 0, 'b': None}


def captura(ancho=0):
    with captura_lock:
        if captura_mem['b'] and captura_mem['w'] == ancho and time.time() - captura_mem['t'] < 0.7:
            return captura_mem['b']
        destino = '/tmp/pantalla-captura.jpg'
        env = dict(os.environ, DISPLAY=':0', HOME='/home/volumio')
        r = subprocess.run(['scrot', '-o', '-q', '80', destino], env=env, capture_output=True, timeout=10)
        if r.returncode != 0:
            return None
        b = open(destino, 'rb').read()
        if 160 <= ancho < 1920:
            try:
                import io
                from PIL import Image
                im = Image.open(io.BytesIO(b)); alto = round(im.height * ancho / im.width)
                out = io.BytesIO(); im.resize((ancho, alto), Image.BILINEAR).save(out, 'JPEG', quality=78); b = out.getvalue()
            except Exception:
                pass
        captura_mem.update(t=time.time(), w=ancho, b=b)
        return b


# --- clima propio ---
CLIMA_CACHE = '/data/configuration/user_interface/vu_fl/clima.json'
clima_mem = {'t': 0.0, 'dato': None}
clima_lock = threading.Lock()
def lugar_clima():
    l = (leer_json(PANELCONF, {}) or {}).get('lugar') or {}
    return l if l.get('lat') is not None and l.get('lon') is not None else None


def alerta_clima(h, i0, dias):
    """Aviso por pronóstico (no es el alerta oficial del SMN): tormentas, ráfagas, lluvia fuerte, calor, frío."""
    rango = range(i0, min(i0 + 24, len(h['time'])))
    cods = [h['weather_code'][i] for i in rango]
    rafaga = max([h.get('wind_gusts_10m', [0] * len(h['time']))[i] or 0 for i in rango] or [0])
    lluvia = sum([h.get('precipitation', [0] * len(h['time']))[i] or 0 for i in rango])
    avisos = []
    if any(c in (96, 99) for c in cods): avisos.append((2, 'Tormentas con granizo'))
    elif any(c >= 95 for c in cods): avisos.append((1, 'Tormentas'))
    if rafaga >= 70: avisos.append((2, 'Ráfagas de %d km/h' % rafaga))
    elif rafaga >= 50: avisos.append((1, 'Ráfagas de %d km/h' % rafaga))
    if lluvia >= 40: avisos.append((2, 'Lluvia fuerte (%d mm)' % lluvia))
    elif lluvia >= 20: avisos.append((1, 'Lluvia abundante (%d mm)' % lluvia))
    if dias:
        mx, mn = dias[0]['max'], dias[0]['min']
        if mx >= 37: avisos.append((2, 'Calor extremo (%d°)' % mx))
        elif mx >= 34: avisos.append((1, 'Mucho calor (%d°)' % mx))
        if mn <= -2: avisos.append((1, 'Heladas (%d°)' % mn))
    if not avisos:
        return None
    nivel = max(a[0] for a in avisos)
    return {'nivel': 'naranja' if nivel >= 2 else 'amarillo', 'textos': [a[1] for a in sorted(avisos, reverse=True)],
            'nota': 'Próximas 24 h, según el pronóstico (no es el alerta oficial del SMN)'}


def clima_propio(forzar=False):
    with clima_lock:
        if clima_mem['dato'] and not forzar and time.time() - clima_mem['t'] < 600:
            return clima_mem['dato']
        lugar = lugar_clima()
        if not lugar:
            return {'ok': False, 'error': 'Falta configurar el lugar del clima (panel.json -> lugar)'}
        url = ('https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s'
               '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day'
               '&hourly=temperature_2m,weather_code,relative_humidity_2m,is_day,wind_gusts_10m,precipitation'
               '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
               '&timezone=America%%2FArgentina%%2FBuenos_Aires&forecast_days=6') % (lugar['lat'], lugar['lon'])
        try:
            r = json.load(urllib.request.urlopen(url, timeout=8))
            c, h, d = r['current'], r['hourly'], r['daily']
            ahora = c['time'][:13]
            i0 = next((i for i, t in enumerate(h['time']) if t[:13] >= ahora), 0)
            horas = [{'hora': h['time'][i][11:13], 'temp': round(h['temperature_2m'][i]), 'cod': h['weather_code'][i],
                      'dia': h['is_day'][i], 'hum': h['relative_humidity_2m'][i]}
                     for i in range(i0 + 3, min(i0 + 27, len(h['time'])), 3)]
            dias = [{'fecha': d['time'][i], 'max': round(d['temperature_2m_max'][i]), 'min': round(d['temperature_2m_min'][i]),
                     'cod': d['weather_code'][i], 'lluvia': d['precipitation_probability_max'][i]} for i in range(len(d['time']))]
            dato = {'ok': True, 'lugar': lugar['nombre'], 't': int(time.time()),
                    'ahora': {'temp': round(c['temperature_2m']), 'cod': c['weather_code'], 'dia': c['is_day'],
                              'hum': c['relative_humidity_2m'], 'viento': round(c['wind_speed_10m']),
                              'max': dias[0]['max'] if dias else None, 'min': dias[0]['min'] if dias else None},
                    'horas': horas, 'dias': dias[:6], 'alerta': alerta_clima(h, i0, dias)}
            clima_mem.update(t=time.time(), dato=dato)
            try:
                tmp = CLIMA_CACHE + '.tmp'; json.dump(dato, open(tmp, 'w')); os.replace(tmp, CLIMA_CACHE)
            except OSError:
                pass
            return dato
        except Exception as e:
            viejo = clima_mem['dato'] or leer_json(CLIMA_CACHE, None)
            if viejo:
                clima_mem.update(t=time.time() - 480, dato=viejo)   # reintenta en 2 min
                return viejo
            return {'ok': False, 'error': str(e)[:200]}


# --- cambio seguro de pantalla ---
PANT_JSON = '/data/configuration/user_interface/vu_fl/pantalla.json'


def pant_modo():
    return (leer_json(PANT_JSON, {}) or {}).get('modo', 'np')


def reiniciar_kiosco():
    subprocess.run(['sudo', '-n', 'systemctl', 'restart', 'volumio-kiosk'], timeout=40)


def url_kiosco():
    try:
        return subprocess.run(['node', '/usr/local/lib/volumio-ctl/kiosk.js', 'url'], capture_output=True,
                              text=True, timeout=10).stdout.strip()
    except Exception:
        return ''


def cambiar_pantalla(modo):
    if modo not in ('nueva', 'np'):
        return {'ok': False, 'modo': pant_modo()}
    tmp = PANT_JSON + '.tmp'
    json.dump({'modo': modo, 'desde': int(time.time())}, open(tmp, 'w')); os.replace(tmp, PANT_JSON)
    latido['listo'] = False; latido['t'] = 0.0
    pant_registrar('cambio de pantalla -> ' + modo)
    threading.Thread(target=reiniciar_kiosco, daemon=True).start()
    if modo == 'nueva':
        threading.Thread(target=hombre_muerto, daemon=True).start()
    return {'ok': True, 'modo': modo}


def hombre_muerto():
    time.sleep(90)
    if pant_modo() == 'nueva' and not latido['listo']:
        pant_registrar('la pantalla nueva no aviso que estaba lista en 90 s -> vuelvo a Now Playing')
        cambiar_pantalla('np')


def vigilante():
    reinicios = []
    while True:
        time.sleep(30)
        try:
            if pant_modo() != 'nueva' or not latido['t'] or time.time() - latido['t'] < 150:
                continue
            if ':8766/pantalla' not in url_kiosco():
                continue                                   # esta en la biblioteca: no hay latido y esta bien
            ahora = time.time()
            reinicios = [t for t in reinicios if ahora - t < 3600]
            if len(reinicios) >= 3:
                continue
            reinicios.append(ahora); latido['t'] = ahora
            pant_registrar('sin latido de la pantalla hace mas de 150 s -> reinicio el kiosco')
            reiniciar_kiosco()
        except Exception as e:
            pant_registrar('vigilante: ' + str(e)[:200])


# --- guardián de AirPlay ---
aviso_pantalla = {'texto': '', 't': 0.0}


def _dac_estado():
    try:
        txt = open('/proc/asound/card2/pcm0p/sub0/status').read()
        est = re.search(r'state:\s*(\S+)', txt); ptr = re.search(r'hw_ptr\s*:\s*(\d+)', txt)
        return (est.group(1) if est else 'closed'), (int(ptr.group(1)) if ptr else -1)
    except OSError:
        return 'closed', -1


def _shairport_trabado():
    try:
        r = subprocess.run(['sudo', '-n', 'journalctl', '-u', 'shairport-sync', '--since', '-10s', '--no-pager', '-o', 'cat'],
                           capture_output=True, text=True, timeout=5).stdout
        return r.count('fault status -32') >= 10
    except Exception:
        return False


def volumio_play_de_nuevo():
    """Play a Volumio despues de cerrar Spotless. Lo que es en vivo (radio) se reengancha con stop + play."""
    st = api('getState') or {}
    if st.get('status') == 'play':
        return
    if not st.get('duration') or str(st.get('uri') or '').startswith(('http://', 'https://')):
        api('commands/?cmd=stop'); time.sleep(0.8)
    api('commands/?cmd=play')


VNC_DIR = '/home/volumio/.vnc'
VNC_PASS, VNC_SHA = VNC_DIR + '/passwd', VNC_DIR + '/clave.sha'


def _sha(sal, clave):
    import hashlib
    return hashlib.sha256((sal + clave).encode()).hexdigest()


def tele_clave_tiene():
    return os.path.exists(VNC_PASS) and os.path.exists(VNC_SHA)


def tele_clave(actual, nueva):
    """Pone, cambia o quita la clave de la tele remota. Devuelve {'ok', 'tiene', 'error'?}."""
    import secrets, hmac
    if tele_clave_tiene():
        try: sal, h = open(VNC_SHA).read().split(':', 1)
        except Exception: sal, h = '', ''
        if not hmac.compare_digest(_sha(sal, actual or ''), h.strip()):
            return {'ok': False, 'tiene': True, 'error': 'La clave actual no es correcta'}
    if nueva:
        if not (4 <= len(nueva) <= 8):
            return {'ok': False, 'tiene': tele_clave_tiene(), 'error': 'La clave tiene que tener de 4 a 8 caracteres (asi es VNC)'}
        os.makedirs(VNC_DIR, exist_ok=True)
        r = subprocess.run(['x11vnc', '-storepasswd', nueva, VNC_PASS], capture_output=True, timeout=10)
        if r.returncode != 0 or not os.path.exists(VNC_PASS):
            return {'ok': False, 'tiene': tele_clave_tiene(), 'error': 'No se pudo guardar la clave'}
        sal = secrets.token_hex(8)
        with open(VNC_SHA, 'w') as f: f.write(sal + ':' + _sha(sal, nueva))
        for x in (VNC_PASS, VNC_SHA): os.chmod(x, 0o600)
        pant_registrar('tele remota: clave puesta/cambiada')
    else:
        for x in (VNC_PASS, VNC_SHA):
            try: os.remove(x)
            except OSError: pass
        pant_registrar('tele remota: clave quitada')
    # reinicia la tele remota del todo para que tome la clave
    subprocess.run(['sudo', '-n', '/usr/local/lib/volumio-ctl/tele-remota-reiniciar.sh'], capture_output=True, timeout=40)
    return {'ok': True, 'tiene': tele_clave_tiene()}


def guardian_spotless():
    """Spotless y Volumio comparten el DAC: si Volumio arranca a tocar (radio, Spotify Connect, AirPlay, el
    celular...) con Spotless abierto, Spotless se cierra y se le vuelve a dar play a Volumio."""
    while True:
        time.sleep(1.5)
        try:
            if subprocess.run(['pgrep', '-f', '^/opt/Spotless/spotless'], capture_output=True).returncode != 0:
                continue
            st = api('getState') or {}
            if st.get('status') != 'play':
                continue
            pant_registrar('Volumio empezo a tocar (%s) con Spotless abierto -> cierro Spotless' % (st.get('service') or '?'))
            subprocess.run(['sudo', '-n', SPOTLESS, 'cerrar'], capture_output=True, timeout=20)
            time.sleep(1.5)
            volumio_play_de_nuevo()
        except Exception as e:
            pant_registrar('guardian_spotless: %s' % e)
            time.sleep(5)


PEDIDO_PLAY = re.compile(r'Client requests Volumio (play|toggle|next|previous|prev)\b|CoreCommandRouter::volumioReplaceandPlay|CoreCommandRouter::volumioPlay\b|playItemsList|addPlay')


def vigia_pedidos_volumio():
    """Pedidos de reproducir a Volumio con Spotless abierto -> cierra Spotless y vuelve a dar play."""
    while True:
        try:
            pr = subprocess.Popen(['sudo', '-n', 'journalctl', '-u', 'volumio', '-f', '-n', '0', '-o', 'cat'],
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
            ultimo = 0.0
            for linea in pr.stdout:
                if not PEDIDO_PLAY.search(linea) or time.time() - ultimo < 4:
                    continue
                sp = subprocess.run(['pgrep', '-f', '^/opt/Spotless/spotless'], capture_output=True).returncode == 0
                if not sp and not juego_abierto():
                    continue
                if not sp:
                    ultimo = time.time()
                    pant_registrar('pedido de reproducir a Volumio con Montezuma abierto -> cierro el juego')
                    subprocess.run(['sudo', '-n', JUEGO, 'cerrar'], capture_output=True, timeout=20)
                    time.sleep(1.2); volumio_play_de_nuevo(); continue
                ultimo = time.time()
                pant_registrar('pedido de reproducir a Volumio con Spotless abierto -> cierro Spotless (%s)' % linea.strip()[:60])
                subprocess.run(['sudo', '-n', SPOTLESS, 'cerrar'], capture_output=True, timeout=20)
                time.sleep(1.2)
                volumio_play_de_nuevo()
        except Exception as e:
            pant_registrar('vigia_pedidos_volumio: %s' % e)
        time.sleep(5)


def guardian_airplay():
    trabado, ptr_ant, ultimo = 0, None, 0.0
    while True:
        time.sleep(5)
        try:
            st = api('getState') or {}
            if st.get('service') != 'airplay_emulation' or st.get('status') != 'play':
                trabado, ptr_ant = 0, None; continue
            est, ptr = _dac_estado()
            if est == 'XRUN' and ptr == ptr_ant and _shairport_trabado():   # error -32 repetido: no es una pausa
                trabado += 1
            else:
                trabado = 0
            ptr_ant = ptr
            if trabado >= 2 and time.time() - ultimo > 60:
                ultimo = time.time(); trabado = 0
                pant_registrar('AirPlay trabado (DAC en XRUN sin avanzar) -> reinicio shairport-sync')
                subprocess.run(['sudo', '-n', 'systemctl', 'restart', 'shairport-sync'], timeout=30)
                aviso_pantalla.update(texto='AirPlay se trabó y lo reinicié: volvé a elegir Volumio en el iPhone', t=time.time())
        except Exception as e:
            pant_registrar('guardian_airplay: ' + str(e)[:200])


# --- seguridad ---
import ipaddress
CAMBIAN = ('/set', '/dormir', '/fav', '/pantalla-modo', '/registro', '/kiosco', '/spotless', '/spotless-cmd', '/juego', '/spotless-lista',
           '/tocar', '/tele-cec')


def red_local(ip):
    try:
        a = ipaddress.ip_address(ip.split('%')[0])
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        return a.is_loopback or a.is_private or a.is_link_local
    except ValueError:
        return False


def tocar_acceso(tipo, i):
    """Panel de la PC: toca una radio o un favorito de la lista de Accesos (replaceAndPlay de Volumio)."""
    try:
        lista = accesos().get('radios' if tipo == 'radio' else 'favoritos', [])
        it = lista[int(i)]
    except (ValueError, IndexError, TypeError):
        return {'ok': False, 'error': 'no existe'}
    item = {'service': it.get('service') or 'webradio', 'uri': it.get('uri'), 'title': it.get('titulo'),
            'albumart': it.get('albumart') or it.get('logo') or '', 'type': 'webradio' if tipo == 'radio' else 'song'}
    try:
        req = urllib.request.Request('http://127.0.0.1:3000/api/v1/replaceAndPlay', data=json.dumps(item).encode(),
                                     headers={'Content-Type': 'application/json'})
        urllib.request.urlopen(req, timeout=10).read()
        pant_registrar('panel PC: toca %s' % it.get('titulo'))
        return {'ok': True, 'titulo': it.get('titulo')}
    except Exception as e:
        return {'ok': False, 'error': str(e)[:80]}


def tele_cec(accion):
    """La tele por el cable HDMI: estado, prender (y poner la entrada de la Raspberry) o apagar."""
    sh = '/usr/local/lib/volumio-ctl/cec-tele.sh'
    if not os.path.exists(sh):
        return {'ok': False, 'error': 'sin cec'}
    try:
        if accion == 'prender':
            r = subprocess.run([sh, 'prender'], capture_output=True, text=True, timeout=45)
        elif accion == 'apagar':
            subprocess.run(['cec-ctl', '-d', '/dev/cec0', '--to', '0', '--standby'], capture_output=True, timeout=10)
        time.sleep(2 if accion in ('prender', 'apagar') else 0)
        e = subprocess.run([sh, 'estado'], capture_output=True, text=True, timeout=15).stdout.strip()
        return {'ok': True, 'estado': e or 'no contesta'}
    except Exception as ex:
        return {'ok': False, 'error': str(ex)[:80]}


def mismo_sitio(handler):
    """True si el pedido no viene de otra página web (sin Referer/Origin, o de esta misma)."""
    from urllib.parse import urlparse as _up
    propios = {(handler.headers.get('Host') or '').lower(), 'localhost:8766', '127.0.0.1:8766', 'localhost:4004', '127.0.0.1:4004'}
    # la interfaz de Volumio de este mismo equipo (biblioteca: mosaico Spotless)
    equipo = (handler.headers.get('Host') or '').lower().split(':')[0]
    for n in {equipo, 'localhost', '127.0.0.1', 'volumio.local', socket.gethostname().lower() + '.local'}:
        if n:
            propios |= {n, n + ':3000', n + ':80'}
    for h in ('Origin', 'Referer'):
        v = handler.headers.get(h)
        if v and v != 'null':
            if _up(v).netloc.lower() not in propios:
                return False
    return True


# --- Deck 90 en tablet / celular ---
qr_mem = {'url': '', 'svg': b''}


def url_remota():
    return 'http://%s:8766/pantalla/' % (ip_local() or 'volumio.local')


def qr_pantalla():
    u = url_remota()
    if qr_mem['url'] != u:
        import io, qrcode, qrcode.image.svg
        img = qrcode.make(u, image_factory=qrcode.image.svg.SvgPathImage, border=4, box_size=12)
        b = io.BytesIO(); img.save(b)
        qr_mem.update(url=u, svg=b.getvalue())
    return qr_mem['svg']


def kiosco(accion):
    if accion in ('apagar', 'prender'):
        subprocess.run(['sudo', '-n', 'systemctl', 'stop' if accion == 'apagar' else 'start', 'volumio-kiosk'], timeout=40)
        pant_registrar('pantalla de la tele: ' + accion)
    activo = subprocess.run(['systemctl', 'is-active', '--quiet', 'volumio-kiosk']).returncode == 0
    return {'tele': 'prendida' if activo else 'apagada', 'url': url_remota()}


SPOTLESS = '/usr/local/lib/volumio-ctl/spotless.sh'


def spotless(accion):
    instalado = os.path.exists('/data/spotless/root/opt/Spotless/spotless') and os.path.exists(SPOTLESS)
    if instalado and accion in ('abrir', 'cerrar', 'esconder'):
        subprocess.run(['sudo', '-n', SPOTLESS, accion], timeout=30,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pant_registrar('Spotless: ' + accion)
    abierto = instalado and subprocess.run(['sudo', '-n', SPOTLESS, 'estado'], capture_output=True,
                                           text=True, timeout=10).stdout.strip() == 'abierto'
    visible = abierto and subprocess.run(['sudo', '-n', SPOTLESS, 'visible'], capture_output=True,
                                         text=True, timeout=10).stdout.strip() == 'si'
    return {'instalado': instalado, 'abierto': abierto, 'visible': visible}

PANEL_PC = ('/sis', '/calidad', '/accesos', '/tele-cec', '/tocar', '/spotless-lista', '/spotless-cmd', '/clima')


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def responder(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        if (self.headers.get('Origin') or '') in ('http://localhost:4004', 'http://127.0.0.1:4004'):   # Now Playing (respaldo)
            self.send_header('Access-Control-Allow-Origin', self.headers.get('Origin'))
        elif urlparse(self.path).path == '/spotless-ahora':      # solo lectura: tema de Spotless para el Panel de la PC
            self.send_header('Access-Control-Allow-Origin', '*')
        elif (self.headers.get('Origin') or '') == 'null' and urlparse(self.path).path in PANEL_PC:   # Panel-Volumio.html (archivo en la PC)
            self.send_header('Access-Control-Allow-Origin', 'null')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def enviar(self, b, tipo, cache='no-store'):
        self.send_response(200)
        self.send_header('Content-Type', tipo)
        self.send_header('Cache-Control', cache)
        self.send_header('Content-Length', str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def prohibido(self):
        self.send_response(403); self.send_header('Content-Length', '0'); self.end_headers()

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if not red_local(self.client_address[0]):
            return self.prohibido()
        if (u.path in CAMBIAN or (u.path == '/clima' and 'forzar' in q)) and not mismo_sitio(self):
            pant_registrar('rechazado (otro sitio): %s %s' % (u.path, self.headers.get('Referer') or self.headers.get('Origin')))
            return self.prohibido()
        if u.path == '/sis':
            return self.responder(sis())
        if u.path == '/dormir':
            try: m = max(0, min(240, int(q.get('min', ['0'])[0])))
            except ValueError: m = 0
            dormir['gen'] += 1
            if m:
                dormir['fin'] = time.time() + m * 60
                threading.Thread(target=temporizador, args=(dormir['gen'], m), daemon=True).start()
            else:
                dormir['fin'] = 0.0
            return self.responder(sis())
        if u.path == '/letra':
            g = lambda k: q.get(k, [''])[0]
            try: d = float(g('dur') or 0)
            except ValueError: d = 0
            return self.responder(buscar_letra(g('artista'), g('tema'), g('album'), d))
        if u.path == '/tapa':
            return self.responder(buscar_tapa(q.get('q', [''])[0]))
        if u.path == '/fav':
            try:
                r = subprocess.run(['node', '/home/volumio/vu-fl/fav.js'], capture_output=True, text=True, timeout=12)
                return self.responder(json.loads(r.stdout.strip().splitlines()[-1]))
            except Exception as e:
                return self.responder({'ok': False, 'error': str(e)})
        if u.path == '/arrancar':
            return self.responder(arrancar(q.get('so', [''])[0]))
        if u.path == '/calidad':
            return self.responder(calidad())
        if u.path == '/emisora':
            return self.responder(emisora(q.get('uri', [''])[0]))
        if u.path == '/prefs':
            return self.responder(prefs())
        if u.path == '/set':
            return self.responder(cambiar(q.get('k', [''])[0], q.get('v', [''])[0]))
        if u.path == '/pantalla':
            self.send_response(301); self.send_header('Location', '/pantalla/'); self.end_headers(); return
        if u.path.startswith('/pantalla/'):
            from urllib.parse import unquote
            ruta = pant_archivo(unquote(u.path[len('/pantalla/'):]))
            if not ruta:
                self.send_response(404); self.end_headers(); return
            ext = os.path.splitext(ruta)[1].lower()
            cache = 'no-cache' if ext in ('.html', '.js', '.css', '.json', '.txt') else 'max-age=86400'
            return self.enviar(open(ruta, 'rb').read(), MIME.get(ext, 'application/octet-stream'), cache)
        if u.path == '/latido':
            latido['t'] = time.time()
            try: latido['fps'] = int(float(q.get('fps', ['0'])[0]))
            except ValueError: pass
            if q.get('listo', ['0'])[0] == '1': latido['listo'] = True
            av = aviso_pantalla['texto'] if time.time() - aviso_pantalla['t'] < 90 else ''
            aviso_pantalla['texto'] = ''
            return self.responder({'ok': True, 'version': pant_version(), 'aviso': av})
        if u.path == '/latido-estado':
            return self.responder(dict(latido, edad=round(time.time() - latido['t'], 1) if latido['t'] else None))
        if u.path == '/clima':
            return self.responder(clima_propio(q.get('forzar', ['0'])[0] == '1'))
        if u.path == '/pantalla-modo':
            v = q.get('v', [''])[0]
            if v and self.client_address[0] in ('127.0.0.1', '::1', '::ffff:127.0.0.1'):
                return self.responder(cambiar_pantalla(v))
            return self.responder({'modo': pant_modo(), 'cambio_solo_local': True})
        if u.path == '/qr':
            return self.enviar(qr_pantalla(), 'image/svg+xml', 'no-cache')
        if u.path == '/kiosco':
            return self.responder(kiosco(q.get('accion', [''])[0]))
        if u.path == '/tele-clave':
            return self.responder({'tiene': tele_clave_tiene()})
        if u.path == '/spotless-ahora':
            r = spotless_ahora(); r['tapado'] = bool(r.get('visible')) or juego_abierto()
            return self.responder(r)
        if u.path == '/accesos':
            return self.responder(accesos())
        if u.path == '/tocar':
            return self.responder(tocar_acceso(q.get('t', [''])[0], q.get('i', ['-1'])[0]))
        if u.path == '/tele-cec':
            return self.responder(tele_cec(q.get('accion', ['estado'])[0]))
        if u.path == '/spotless-lista':
            try: n = max(0, min(60, int(q.get('i', ['0'])[0])))
            except ValueError: n = 0
            return self.responder(spotless_lista(n))
        if u.path == '/juego':
            return self.responder(juego(q.get('accion', [''])[0]))
        if u.path == '/spotless-cmd':
            return self.responder(spotless_cmd(q.get('c', [''])[0]))
        if u.path == '/spotless':
            return self.responder(spotless(q.get('accion', [''])[0]))
        if u.path == '/version':
            return self.responder({'version': pant_version()})
        if u.path == '/captura':
            try: ancho = int(q.get('w', ['0'])[0])
            except ValueError: ancho = 0
            b = captura(ancho)
            if not b:
                self.send_response(503); self.end_headers(); return
            self.send_response(200)
            self.send_header('Content-Type', 'image/jpeg'); self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(b)))
            self.end_headers(); self.wfile.write(b); return
        self.send_response(404); self.end_headers()

    def do_POST(self):
        u = urlparse(self.path)
        if not red_local(self.client_address[0]) or not mismo_sitio(self):
            return self.prohibido()
        if u.path == '/tele-clave':
            try: n = min(int(self.headers.get('Content-Length') or 0), 2000)
            except ValueError: n = 0
            try: d = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
            except Exception: d = {}
            return self.responder(tele_clave(str(d.get('actual') or ''), str(d.get('nueva') or '')))
        if u.path == '/registro':
            try: n = min(int(self.headers.get('Content-Length') or 0), 8000)
            except ValueError: n = 0
            pant_registrar(self.client_address[0] + ' ' + self.rfile.read(n).decode('utf-8', 'replace'))
            return self.responder({'ok': True})
        self.send_response(404); self.end_headers()


threading.Thread(target=rotador, daemon=True).start()
threading.Thread(target=monitor_hilo, daemon=True).start()
threading.Thread(target=rescate_hilo, daemon=True).start()
threading.Thread(target=vigilante, daemon=True).start()
threading.Thread(target=guardian_airplay, daemon=True).start()
threading.Thread(target=guardian_spotless, daemon=True).start()
threading.Thread(target=vigia_pedidos_volumio, daemon=True).start()
ThreadingHTTPServer(('0.0.0.0', 8766), H).serve_forever()
