// Conexión con Volumio por socket.io (1.7.4: hay que usar el cliente que sirve el propio Volumio).
import { VOLUMIO } from './util.js';

export let st = {};
export let cola = [];
let sock = null, base = { seek: 0, t: 0 };
const oyentes = { estado: [], cola: [], aviso: [], conexion: [] };
export const on = (ev, fn) => oyentes[ev].push(fn);
function emitir(ev, d) { for (const f of oyentes[ev]) { try { f(d); } catch (e) { console.error(e); } } }

export const enVivo = () => !st.duration || st.duration <= 0;
export function segundos() {
  if (st.status !== 'play') return base.seek;
  return base.seek + (performance.now() - base.t) / 1000;
}
export const conectado = () => !!(sock && sock.connected);
export function cmd(ev, dato) { if (conectado()) { if (dato === undefined) sock.emit(ev); else sock.emit(ev, dato); } }

// comandos de alto nivel
export const acciones = {
  playPausa() { cmd(st.status === 'play' ? (enVivo() ? 'stop' : 'pause') : 'play'); },
  anterior() { cmd('prev'); },
  siguiente() { cmd('next'); },
  aleatorio() { cmd('setRandom', { value: !st.random }); },
  repetir() {                                        // apagado → todo → un tema → apagado
    if (!st.repeat) cmd('setRepeat', { value: true, repeatSingle: false });
    else if (!st.repeatSingle) cmd('setRepeat', { value: true, repeatSingle: true });
    else cmd('setRepeat', { value: false, repeatSingle: false });
  },
  adelantar(seg) {
    if (enVivo()) return;
    const n = Math.max(0, Math.min((st.duration || 0) - 1, segundos() + seg));
    base = { seek: n, t: performance.now() };
    cmd('seek', Math.round(n));
  },
  irA(n) { if (enVivo()) return; base = { seek: n, t: performance.now() }; cmd('seek', Math.round(n)); },
  volumen(v) { cmd('volume', v); },                  // número, '+' o '-'
  silencio() { cmd(st.mute ? 'unmute' : 'mute'); },
  tocarCola(i) { cmd('play', { value: i }); },
};

function cargarCliente() {
  return new Promise((ok, mal) => {
    if (window.io) return ok();
    const s = document.createElement('script');
    s.src = `${VOLUMIO}/socket.io/socket.io.js`; s.onload = ok; s.onerror = () => { s.remove(); mal(); };
    document.head.appendChild(s);
  });
}

export function conectar() {
  cargarCliente().then(() => {
    sock = window.io(VOLUMIO, { transports: ['websocket', 'polling'], reconnectionDelay: 2000 });
    sock.on('connect', () => { emitir('conexion', true); sock.emit('getState'); sock.emit('getQueue'); });
    sock.on('disconnect', () => emitir('conexion', false));
    sock.on('pushState', (s) => {
      const ant = st; st = s || {};
      base = { seek: (st.seek || 0) / 1000, t: performance.now() };
      if (ant.position !== st.position || ant.uri !== st.uri) sock.emit('getQueue');
      emitir('estado', ant);
    });
    sock.on('pushQueue', (q) => { cola = Array.isArray(q) ? q : []; emitir('cola'); });
    sock.on('pushToastMessage', (m) => emitir('aviso', m));
  }).catch(() => { emitir('conexion', false); setTimeout(conectar, 2000); });
}
