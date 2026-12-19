// Conexión con Volumio por socket.io (1.7.4: hay que usar el cliente que sirve el propio Volumio).
import { VOLUMIO } from './util.js';

export let st = {};
export let cola = [];
let sock = null, base = { seek: 0, t: 0 };
let stVol = {}, spot = null;              // estado de Volumio / de Spotless (si esta sonando)
export const esSpotless = () => !!spot;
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
const NO_SPOT = () => !!spot;                     // con Spotless: no mandar esto a Volumio
export const acciones = {
  playPausa() { if (spot) return spCmd('PlayPause'); cmd(st.status === 'play' ? (enVivo() ? 'stop' : 'pause') : 'play'); },
  anterior() { if (spot) return spCmd('Previous'); cmd('prev'); },
  siguiente() { if (spot) return spCmd('Next'); cmd('next'); },
  aleatorio() { if (NO_SPOT()) return spCmd('Shuffle'); cmd('setRandom', { value: !st.random }); },
  repetir() {                                        // apagado → todo → un tema → apagado
    if (NO_SPOT()) return spCmd('Loop');
    if (!st.repeat) cmd('setRepeat', { value: true, repeatSingle: false });
    else if (!st.repeatSingle) cmd('setRepeat', { value: true, repeatSingle: true });
    else cmd('setRepeat', { value: false, repeatSingle: false });
  },
  adelantar(seg) {
    if (enVivo() || NO_SPOT()) return;
    const n = Math.max(0, Math.min((st.duration || 0) - 1, segundos() + seg));
    base = { seek: n, t: performance.now() };
    cmd('seek', Math.round(n));
  },
  irA(n) { if (enVivo() || NO_SPOT()) return; base = { seek: n, t: performance.now() }; cmd('seek', Math.round(n)); },
  volumen(v) { cmd('volume', v); },                  // número, '+' o '-'
  silencio() { cmd(st.mute ? 'unmute' : 'mute'); },
  tocarItem(it) { cmd('replaceAndPlay', { service: it.service, uri: it.uri, title: it.titulo || it.title, albumart: it.albumart || '', type: it.type || (it.service === 'webradio' ? 'webradio' : 'song') }); },
  tocarCola(i) { if (NO_SPOT()) return; cmd('play', { value: i }); },
};

// ---------- Spotless (Spotify de Nico, dentro de Volumio): si suena, Deck 90 muestra lo suyo ----------
function spCmd(c) {
  fetch(`/spotless-cmd?c=${c}`, { cache: 'no-store' }).catch(() => {}).then(() => setTimeout(mirarSpotless, 350));
}
function deSpotless(j) {
  const est = j.estado === 'Playing' ? 'play' : j.estado === 'Paused' ? 'pause' : 'stop';
  return {
    status: est, title: j.titulo || 'Spotless', artist: j.artista || '', album: j.album || '',
    albumart: j.tapa || `${location.origin}/pantalla/iconos/spotless.png`,
    duration: Math.max(1, Math.round((j.largo_ms || 0) / 1000)), seek: j.pos_ms || 0,
    uri: j.uri || '', service: 'spotless', trackType: 'spotify', volatile: true,
    random: !!j.aleatorio, repeat: !!(j.repetir && j.repetir !== 'None'), repeatSingle: j.repetir === 'Track',
    volume: stVol.volume, mute: stVol.mute, disableVolumeControl: stVol.disableVolumeControl,
  };
}
let relojSp = null;
async function mirarSpotless() {
  clearTimeout(relojSp);
  let j = null;
  try { j = await (await fetch('/spotless-ahora', { cache: 'no-store' })).json(); } catch (e) { j = null; }
  const activo = !!(j && j.ok && j.estado !== 'Stopped' && stVol.status !== 'play');
  window.__deck90Tapado = !!(j && (j.tapado || (j.ok && j.visible))) || !!window.__deck90Reposo;   // Spotless o un juego tapan Deck 90
  if (activo) {
    const ant = st, n = deSpotless(j);
    const cambio = !spot || ant.title !== n.title || ant.artist !== n.artist || ant.status !== n.status ||
      ant.albumart !== n.albumart || ant.volume !== n.volume || Math.abs(segundos() - n.seek / 1000) > 2.5;
    spot = j; st = n;
    if (cambio) { base = { seek: n.seek / 1000, t: performance.now() }; emitir('estado', ant); }
  } else if (spot) {
    spot = null;
    const ant = st; st = stVol;
    base = { seek: (st.seek || 0) / 1000, t: performance.now() };
    emitir('estado', ant);
  }
  relojSp = setTimeout(mirarSpotless, activo || window.__deck90Tapado ? 1000 : 3000);
}

function cargarCliente() {
  return new Promise((ok, mal) => {
    if (window.io) return ok();
    const s = document.createElement('script');
    s.src = `${VOLUMIO}/socket.io/socket.io.js`; s.onload = ok; s.onerror = () => { s.remove(); mal(); };
    document.head.appendChild(s);
  });
}

export function conectar() {
  if (!relojSp) relojSp = setTimeout(mirarSpotless, 500);
  cargarCliente().then(() => {
    sock = window.io(VOLUMIO, { transports: ['websocket', 'polling'], reconnectionDelay: 2000 });
    sock.on('connect', () => { emitir('conexion', true); sock.emit('getState'); sock.emit('getQueue'); });
    sock.on('disconnect', () => emitir('conexion', false));
    sock.on('pushState', (s) => {
      const ant = st; stVol = s || {};
      if (spot && stVol.status !== 'play') { st = Object.assign({}, st, { volume: stVol.volume, mute: stVol.mute }); emitir('estado', ant); return; }
      st = stVol;
      base = { seek: (st.seek || 0) / 1000, t: performance.now() };
      if (ant.position !== st.position || ant.uri !== st.uri) sock.emit('getQueue');
      emitir('estado', ant);
    });
    sock.on('pushQueue', (q) => { cola = Array.isArray(q) ? q : []; emitir('cola'); });
    sock.on('pushToastMessage', (m) => emitir('aviso', m));
  }).catch(() => { emitir('conexion', false); setTimeout(conectar, 2000); });
}
