#!/usr/bin/python3
"""VU FL - servidor de niveles para la pantalla Now Playing (version liviana en Python, sin librerias).
Lee los FIFOs del plugin ALSA peppyalsa y manda {l, r, s} por WebSocket (puerto 8765) a 60 Hz.
  vumetro:  /tmp/basic_peppy_meter_fifo -> pares (L,R) uint16 LE, 0..100
  espectro: /tmp/peppy_spectrum_fifo    -> N uint32 LE (spectrum_size), 0..100
"""
import asyncio, base64, hashlib, json, os, re, struct, time, urllib.request

METER, SPECT = '/tmp/basic_peppy_meter_fifo', '/tmp/peppy_spectrum_fifo'
CONF = '/data/configuration/user_interface/vu_fl/config.json'
PUERTO, HZ = 8765, 60

nb = 55
try:
    m = re.search(r'spectrum_size\s+(\d+)', open('/etc/asound.conf').read())
    if m: nb = int(m.group(1))
except Exception:
    pass

estado = {'l': 0, 'r': 0, 's': [], 't': 0.0, 'sonido': time.monotonic()}
ultimo_rescate = [0.0]
restos = {METER: b'', SPECT: b''}
clientes = set()
info = {}


def modelos():
    try:
        c = json.load(open(CONF))
        return {'vu': c.get('vu', {}).get('value') or 'azul', 'espectro': c.get('espectro', {}).get('value') or 'fl',
                'sens': c.get('sens', {}).get('value') or 'intensa', 'vel': c.get('vel', {}).get('value') or 'normal'}
    except Exception:
        return {'vu': 'azul', 'espectro': 'fl', 'sens': 'intensa', 'vel': 'normal'}


def hola():
    d = {'tipo': 'hola', 'bandas': nb, 'i': info}; d.update(modelos()); return json.dumps(d)


def abrir(ruta):
    # O_RDWR: nunca EOF, y el plugin ALSA nunca recibe EPIPE
    # Si no existe lo crea; siempre 666 para que mpd (otro usuario) pueda escribir
    if not os.path.exists(ruta):
        try:
            os.mkfifo(ruta, 0o666)
        except FileExistsError:
            pass
    try:
        os.chmod(ruta, 0o666)
    except OSError:
        pass
    return os.open(ruta, os.O_RDWR | os.O_NONBLOCK)


def rellenar(v):
    """Bandas que peppyalsa deja muertas (en 0 con vecinas encendidas): promedio de las vecinas."""
    for i in range(1, len(v) - 1):
        if v[i] == 0:
            a = v[i - 1]
            j = i + 1
            while j < len(v) - 1 and v[j] == 0 and j - i < 3: j += 1
            b = v[j]
            if a > 0 and b > 0:
                v[i] = (a + b) // 2
    return v


PROM_ESP = {'p': [], 'n': 0, 'k': 0, 'd': 0.0}   # promedio largo por banda y escalon detectado

def corregir(v):
    """Espectro parejo: sin el escalon de peppyalsa (~2 kHz) y sin las dos bandas muertas de las puntas."""
    n = len(v)
    if n > 2:
        k = next((j for j in range(min(4, n)) if v[j] > 0), None)   # primeras bandas muertas (1 o 2)
        if k: 
            for j in range(k - 1, -1, -1): v[j] = max(0, v[j + 1] - 3)
        if v[-1] == 0 and v[-2] > 0: v[-1] = max(0, v[-2] - 6)
    if n != 55:
        return v
    pe = PROM_ESP
    if len(pe['p']) != n: pe['p'] = [float(x) for x in v]; pe['n'] = 0
    if sum(v) > n * 5:                          # solo con musica (no con silencio)
        p = pe['p']
        for i in range(n): p[i] += (v[i] - p[i]) * 0.002
        pe['n'] += 1
        if pe['n'] % 30 == 0 and pe['n'] > 400:
            mejor, kk = 0.0, 0
            for k in range(31, 43):
                d = (p[k] + p[k + 1] + p[k + 2]) / 3 - (p[k - 3] + p[k - 2] + p[k - 1]) / 3
                if d > mejor: mejor, kk = d, k
            if mejor > 6:
                if kk != pe['k']: pe['k'], pe['d'] = kk, mejor - 2
                else: pe['d'] += (mejor - 2 - pe['d']) * 0.3
            else:
                pe['d'] *= 0.7
    if pe['k'] and pe['d'] > 1:
        baja = int(round(pe['d']))
        for i in range(pe['k'], n): v[i] = max(0, v[i] - baja)
    return v


def leer(fd, ruta):
    try:
        datos = os.read(fd, 65536)
    except BlockingIOError:
        return
    buf = restos[ruta] + datos
    if ruta == METER:
        n = len(buf) // 4
        if n:
            l, r = struct.unpack_from('<HH', buf, (n - 1) * 4)
            estado['l'], estado['r'] = l, r
            if l or r: estado['sonido'] = time.monotonic()
            estado['t'] = time.monotonic()
        restos[ruta] = buf[n * 4:]
    else:
        tam = nb * 4
        n = len(buf) // tam
        if n:
            estado['s'] = corregir(rellenar(list(struct.unpack_from('<%dI' % nb, buf, (n - 1) * tam))))
            estado['t'] = time.monotonic()
        restos[ruta] = buf[n * tam:]


def trama(texto):
    b = texto.encode()
    n = len(b)
    if n < 126: cab = struct.pack('!BB', 0x81, n)
    elif n < 65536: cab = struct.pack('!BBH', 0x81, 126, n)
    else: cab = struct.pack('!BBQ', 0x81, 127, n)
    return cab + b


async def atender(reader, writer):
    try:
        pedido = (await reader.readuntil(b'\r\n\r\n')).decode(errors='ignore')
        clave = re.search(r'Sec-WebSocket-Key:\s*(\S+)', pedido, re.I).group(1)
        acc = base64.b64encode(hashlib.sha1((clave + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        writer.write(('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                      'Sec-WebSocket-Accept: %s\r\n\r\n' % acc).encode())
        writer.write(trama(hola()))
        await writer.drain()
    except Exception:
        writer.close(); return
    clientes.add(writer)
    try:
        while True:
            d = await reader.read(1024)       # solo detectamos el cierre
            if not d or (d[0] & 0x0F) == 0x8:
                break
    except Exception:
        pass
    clientes.discard(writer)
    try: writer.close()
    except Exception: pass


async def difundir():
    ultimo_conf = 0
    while True:
        await asyncio.sleep(1 / HZ)
        try:
            mt = os.path.getmtime(CONF)
            if mt != ultimo_conf:
                if ultimo_conf:
                    for w in list(clientes): w.write(trama(hola()))
                ultimo_conf = mt
        except OSError:
            pass
        if not clientes:
            continue
        callado = time.monotonic() - estado['t'] > 0.4
        msg = trama(json.dumps({'l': 0 if callado else estado['l'], 'r': 0 if callado else estado['r'],
                                's': [] if callado else estado['s']}, separators=(',', ':')))
        for w in list(clientes):
            try:
                if w.transport.get_write_buffer_size() < 200000:
                    w.write(msg)
            except Exception:
                clientes.discard(w)


def _estado_spotless(vol):
    """Spotless (puente MPRIS en 127.0.0.1:8767). None si no esta abierto o esta parado."""
    try:
        j = json.load(urllib.request.urlopen('http://127.0.0.1:8767/ahora', timeout=0.6))
    except Exception:
        return None
    if not j.get('ok') or j.get('estado') not in ('Playing', 'Paused'):
        return None
    return {'titulo': j.get('titulo') or '', 'artista': j.get('artista') or '', 'album': j.get('album') or '',
            'seek': j.get('pos_ms') or 0, 'dur': round((j.get('largo_ms') or 0) / 1000),
            'estado': 'play' if j.get('estado') == 'Playing' else 'pause',
            'calidad': 'OGG 320 kbps', 'servicio': 'spotless', 'vol': vol}


def _estado_volumio():
    try:
        st = json.load(urllib.request.urlopen('http://127.0.0.1:3000/api/v1/getState', timeout=2))
        if st.get('status') != 'play':
            sp = _estado_spotless(st.get('volume'))
            if sp: return sp
        art = st.get('artist') or ''
        if st.get('service') == 'webradio' and re.fullmatch(r'[A-Za-z0-9]{8,}', art) and re.search(r'\d', art) and re.search(r'[A-Za-z]', art):
            host = re.sub(r'^[a-z]+://', '', st.get('uri') or '', flags=re.I).split('/')[0].split(':')[0].split('.')
            limpio = [x for x in host if not re.fullmatch(r'(www|stream|streams|streaming|live|radio|icecast|shoutcast|edge|cdn|listen|audio|ice|s\d+|\d+)', x, re.I)]
            art = ((limpio or host or ['Radio'])[0]).capitalize()
        return {'titulo': st.get('title') or '', 'artista': art, 'album': st.get('album') or '',
                'seek': st.get('seek') or 0, 'dur': st.get('duration') or 0, 'estado': st.get('status') or '',
                'calidad': ' '.join(x for x in (st.get('samplerate'), st.get('bitdepth')) if x),
                'servicio': st.get('service') or '', 'vol': st.get('volume')}
    except Exception:
        return None


async def info_volumio():
    global info
    loop = asyncio.get_running_loop()
    while True:
        nuevo = await loop.run_in_executor(None, _estado_volumio)
        if nuevo:
            cambio = {k: v for k, v in nuevo.items() if k != 'seek'} != {k: v for k, v in info.items() if k != 'seek'}
            info = nuevo
            msg = trama(json.dumps({'tipo': 'info', 'i': info}))
            for w in list(clientes):
                try: w.write(msg)
                except Exception: clientes.discard(w)
        await asyncio.sleep(1.0)


RADIOS = ('webradio', 'radio_paradise', 'radio_browser', '80s80s', 'rp2', 'personal_radio', 'radio_fip', 'radio_france')

def _rescatar():
    for c in ('stop', 'play'):
        try: urllib.request.urlopen('http://127.0.0.1:3000/api/v1/commands/?cmd=' + c, timeout=5).read()
        except Exception: pass
        time.sleep(2)

async def guardian():
    """Reconecta radios que quedaron mudas (stream colgado tras un corte de red)."""
    loop = asyncio.get_running_loop()
    while True:
        await asyncio.sleep(3)
        ahora = time.monotonic()
        if info.get('estado') != 'play' or info.get('servicio') not in RADIOS:
            estado['sonido'] = ahora
            continue
        if ahora - estado['sonido'] > 12 and ahora - ultimo_rescate[0] > 60:
            ultimo_rescate[0] = ahora
            print('guardian: radio muda hace %d s, reconectando' % (ahora - estado['sonido']), flush=True)
            await loop.run_in_executor(None, _rescatar)
            estado['sonido'] = time.monotonic()


async def main():
    loop = asyncio.get_running_loop()
    for ruta in (METER, SPECT):
        fd = abrir(ruta)
        loop.add_reader(fd, leer, fd, ruta)
    await asyncio.start_server(atender, '0.0.0.0', PUERTO)
    print('VU FL (python) en ws://0.0.0.0:%d - bandas %d' % (PUERTO, nb), flush=True)
    asyncio.ensure_future(info_volumio())
    asyncio.ensure_future(guardian())
    await difundir()

asyncio.run(main())
