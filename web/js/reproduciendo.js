// Pantalla de reproducción: tapa, fondo, textos, letra, controles, barra, "Siguiente", radios.
import { $, texto, html, esc, mmss, api, VOLUMIO } from './util.js';
import { st, cola, on, enVivo, segundos, acciones } from './volumio.js';
import { pr, onPrefs } from './prefs.js';
import { aviso } from './avisos.js';

const RADIO_SVG = '<svg viewBox="0 0 24 24"><path d="M3.24 6.15C2.51 6.43 2 7.17 2 8v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8c0-1.11-.89-2-2-2H8.3l8.26-3.34-.37-.92L3.24 6.15zM7 20a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm13-8h-2v-2h-2v2H4V8h16v4z"/></svg>';
const esAirplay = () => st.service === 'airplay_emulation' || st.trackType === 'airplay';
const esRadio = () => !esAirplay() && (enVivo() || st.service === 'webradio' || st.trackType === 'webradio');
const AIRPLAY_SVG = '<svg viewBox="0 0 24 24"><path d="M6 22h12l-6-6-6 6zM21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4v-2H3V5h18v12h-4v2h4a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/></svg>';
const basura = (a) => /^[a-z0-9]{8,}$/i.test(a || '') && /[0-9]/.test(a) && /[a-z]/i.test(a);
function emisora(uri) {
  const h = String(uri || '').replace(/^[a-z]+:\/\//i, '').split(/[/:]/)[0].split('.');
  const n = h.filter((x) => !/^(www|stream|streams|streaming|live|radio|icecast|shoutcast|edge|cdn|listen|audio|ice|s\d+|\d+)$/i.test(x))[0] || h[0] || 'Radio';
  return n.charAt(0).toUpperCase() + n.slice(1);
}
export function artistaVisible() {
  if (esRadio() && basura(st.artist)) return `Radio · ${emisora(st.uri)}`;
  return st.artist || '';
}

// ---------- tapa ----------
const urlTapa = (a) => (!a ? `${VOLUMIO}/albumart` : a.startsWith('/') ? VOLUMIO + a : a);
const tamanos = {};
async function tamano(url) {
  if (tamanos[url] !== undefined) return tamanos[url];
  try { tamanos[url] = (await (await fetch(url, { cache: 'force-cache' })).blob()).size; } catch (e) { falloRed = true; return -1; }
  return tamanos[url];
}
async function esGenerica(url) {
  if (!url.startsWith(`${VOLUMIO}/albumart`)) return false;
  const [g, t] = await Promise.all([tamano(`${VOLUMIO}/albumart`), tamano(url)]);
  return g > 0 && g === t;
}
const portadas = {}, emisoras = {};
let falloRed = false;            // algo no se pudo bajar: reintentar la tapa mas tarde
async function portada(titulo) {
  if (portadas[titulo] === undefined) {
    portadas[titulo] = '';
    try {
      const j = await api(`/tapa?q=${encodeURIComponent(titulo)}`);
      if (j.error) { delete portadas[titulo]; falloRed = true; return ''; }
      portadas[titulo] = j.url || '';
    } catch (e) { delete portadas[titulo]; falloRed = true; return ''; }
  }
  return portadas[titulo];
}
async function datosEmisora(uri) {
  if (!emisoras[uri]) {
    try {
      const j = await api(`/emisora?uri=${encodeURIComponent(uri)}`);
      if (j.error) { falloRed = true; return {}; }
      emisoras[uri] = j;
    } catch (e) { falloRed = true; return {}; }
  }
  return emisoras[uri] || {};
}

let claveTapa = '', mostrada = '', imgA = true;
function fondoDesde(img) {
  const x = $('fondo').getContext('2d');
  x.filter = 'blur(3px)';
  if (!img) { x.fillStyle = '#15161a'; x.fillRect(0, 0, 64, 36); return; }
  try {
    const w = 64 * 1.25, h = w * (img.naturalHeight || 1) / (img.naturalWidth || 1);
    x.drawImage(img, (64 - w) / 2, (36 - h) / 2, w, h);
  } catch (e) { x.fillStyle = '#15161a'; x.fillRect(0, 0, 64, 36); }
}
function mostrarImagen(url) {
  $('tarjeta').classList.remove('ver');
  if (url === mostrada) return;
  const img = new Image(); img.crossOrigin = null; img.src = url;
  img.decode().then(() => {
    if (claveTapa !== claveActual()) return;
    mostrada = url;
    const nueva = imgA ? $('img-b') : $('img-a'), vieja = imgA ? $('img-a') : $('img-b');
    nueva.src = url; nueva.classList.add('ver'); vieja.classList.remove('ver'); imgA = !imgA;
    fondoDesde(img);
  }).catch(() => { falloRed = true; mostrarTarjeta(); });
}
async function mostrarTarjeta() {
  mostrada = '';
  $('img-a').classList.remove('ver'); $('img-b').classList.remove('ver');
  fondoDesde(null);
  const d = esRadio() && st.uri ? await datosEmisora(st.uri) : {};
  const ap = esAirplay();
  const nom = ap ? (st.artist || 'AirPlay') : d.nombre || (esRadio() ? emisora(st.uri) : (st.album || st.title || ''));
  const det = ap ? `AirPlay${st.album ? ` · ${st.album}` : ''}` : [d.pais, d.estilos, st.bitrate].filter(Boolean).join(' · ') || (esRadio() ? 'Radio por internet' : '');
  html('tarjeta', (d.logo ? `<div class="logo" style="background-image:url('${esc(d.logo)}')"></div>` : `<div class="ico">${ap ? AIRPLAY_SVG : RADIO_SVG}</div>`) +
    `<div class="nom">${esc(nom)}</div><div class="det">${esc(det)}</div>${esRadio() ? '<div class="ondas"></div>' : ''}`);
  $('tarjeta').classList.add('ver');
  if (falloRed) reintentarTapa();
}
let relojReintento = null;
function reintentarTapa() {                      // mismo tema, otra vez dentro de 20 s
  clearTimeout(relojReintento);
  const clave = claveTapa;
  relojReintento = setTimeout(() => { if (claveTapa === clave) { falloRed = false; claveTapa = ''; resolverTapa(); } }, 20000);
}
window.addEventListener('online', () => { if (falloRed) { falloRed = false; claveTapa = ''; resolverTapa(); } });
const claveActual = () => `${st.albumart}|${st.title}|${st.uri}`;
async function resolverTapa() {
  const clave = claveActual();
  if (clave === claveTapa) return;
  claveTapa = clave;
  falloRed = false;
  const url = urlTapa(st.albumart);
  const gen = await esGenerica(url);
  if (claveTapa !== clave) return;
  if (!gen) return mostrarImagen(url);
  const t = st.title || '';
  const q = t.includes(' - ') ? t : (esAirplay() && st.artist && t ? `${st.artist} - ${t}` : '');
  const p = q ? await portada(q) : '';
  if (claveTapa !== clave) return;
  if (p) mostrarImagen(p); else mostrarTarjeta();
}

// ---------- textos ----------
function ajustarTitulo() {
  const t = $('titulo'); t.classList.remove('m', 's');
  if (t.scrollHeight > t.clientHeight + 2) t.classList.add('m');
  if (t.scrollHeight > t.clientHeight + 2) { t.classList.remove('m'); t.classList.add('s'); }
}
let temaAnt = null;
function fundidoTexto() {
  const k = `${st.title}|${st.artist}`;
  if (temaAnt !== null && k !== temaAnt) $('texto').animate([{ opacity: 0.1 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
  temaAnt = k;
}

// ---------- letra ----------
let letra = null, claveLetra = '';
async function buscarLetra() {
  const clave = `${st.artist}|${st.title}`;
  if (clave === claveLetra) return;
  claveLetra = clave; letra = null; pintarLetra();
  if (enVivo() || !st.title || pr.letra === 'no') return;
  try {
    const q = new URLSearchParams({ artista: st.artist || '', tema: st.title || '', album: st.album || '', dur: st.duration || 0 });
    const r = await api(`/letra?${q}`, 15000);
    if (claveLetra === clave && r.sync && r.sync.length) letra = r.sync;
  } catch (e) { /* sin letra */ }
}
function pintarLetra() {
  const ya = document.querySelector('#letra .ya'), sig = document.querySelector('#letra .sig');
  if (!letra) { texto(ya, ''); texto(sig, ''); return; }
  const t = segundos() + 0.25;
  let i = -1;
  for (let k = 0; k < letra.length; k++) { if (letra[k][0] <= t) i = k; else break; }
  texto(ya, i >= 0 ? letra[i][1] : '');
  texto(sig, letra[i + 1] ? letra[i + 1][1] : '');
}

// ---------- siguiente ----------
function pintarSiguiente() {
  let t = '';
  if (pr.siguiente !== 'no' && !enVivo() && !st.random && !st.volatile && cola.length) {
    const s = cola[(st.position ?? -1) + 1];
    if (s) t = `Siguiente: ${s.name || s.title || ''}${s.artist ? ` — ${s.artist}` : ''}`;
  }
  texto('siguiente', t);
}

// ---------- estado ----------
let favDe = '';
function pintarEstado() {
  const vivo = enVivo();
  if ($('titulo').dataset.t !== (st.title || '')) { $('titulo').dataset.t = st.title || ''; texto('titulo', st.title || ''); ajustarTitulo(); }
  texto('artista', artistaVisible());
  texto('album', [st.album, st.year].filter(Boolean).join(' · '));
  fundidoTexto();
  resolverTapa();
  $('vivo').classList.toggle('ver', esRadio() && st.status === 'play' && !$('tarjeta').classList.contains('ver'));
  $('pausa').classList.toggle('ver', st.status === 'pause');
  $('ico-play').setAttribute('d', st.status === 'play' ? (vivo ? 'M6 6h12v12H6z' : 'M6 5h4v14H6zm8 0h4v14h-4z') : 'M8 5v14l11-7z');
  $('b-aleatorio').classList.toggle('on', !!st.random);
  $('b-repetir').classList.toggle('on', !!st.repeat);
  $('rep1').classList.toggle('ver', !!st.repeatSingle);
  $('b-fav').classList.toggle('on', favDe === claveActual());
  $('barra').classList.toggle('vivo', vivo);
  texto('t-total', vivo ? '' : mmss(st.duration));
  pintarSiguiente();
  buscarLetra();
  tic();
}

// reloj interno: barra y letra 4 veces por segundo
function tic() {
  if (!enVivo()) {
    const s = Math.min(segundos(), st.duration || 0);
    texto('t-ya', mmss(s));
    $('progreso').style.transform = `scaleX(${st.duration ? s / st.duration : 0})`;
  } else texto('t-ya', st.status === 'play' ? (esAirplay() ? 'AirPlay' : '● EN VIVO') : '');
  pintarLetra();
}

export async function favorito() {
  if (st.service === 'spotless') { aviso('Favoritos de Spotless', 'Usá el corazón de Spotless (se guarda en ListenBrainz)', 3000, 'corazon'); return; }
  aviso('Guardando en Favoritos…', '', 1500, 'corazon');
  try {
    const j = await api('/fav', 15000);
    if (j.ok) { favDe = claveActual(); $('b-fav').classList.add('on'); }
    aviso(j.ok ? (j.radio ? 'Radio guardada en Favoritos' : 'Guardado en Favoritos') : 'No se pudo guardar', j.ok ? (st.title || '') : '', 2500, 'corazon');
  } catch (e) { aviso('No se pudo guardar', '', 2500, 'corazon'); }
}

export function iniciarReproduciendo() {
  on('estado', pintarEstado);
  on('cola', pintarSiguiente);
  onPrefs(() => { claveLetra = ''; if (st.title) buscarLetra(); pintarSiguiente(); });
  setInterval(tic, 250);
  const C = { play: acciones.playPausa, anterior: acciones.anterior, siguiente: acciones.siguiente,
    aleatorio: acciones.aleatorio, repetir: acciones.repetir, favorito };
  document.querySelectorAll('#controles button').forEach((b) => b.addEventListener('click', () => C[b.dataset.cmd]()));
  // mouse / táctil: tocar la barra lleva a ese punto
  $('barra').querySelector('.pista').addEventListener('pointerdown', (e) => {
    if (enVivo()) return;
    const r = e.currentTarget.getBoundingClientRect();
    acciones.irA(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * st.duration);
  });
}
