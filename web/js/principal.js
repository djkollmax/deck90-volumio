// Arranque de la pantalla propia.
import { $, KIOSCO, registrar, medidor, api } from './util.js';
import { conectar, on, st, cmd, acciones } from './volumio.js';
import { favorito } from './reproduciendo.js';
import { leerPrefs, pr, aplicar, onPrefs, disenoPedido } from './prefs.js';
import { iniciarReproduciendo } from './reproduciendo.js';
import { iniciarPanel, abierta } from './panel.js';
import { iniciarNavegacion } from './navegacion.js';
import { toast, avisoVolumen } from './avisos.js';
import { iniciarReposo } from './reposo.js';
import { iniciarCola } from './cola.js';
import { MARCA } from './panel.js';
import { cerrar } from './panel.js';

window.addEventListener('error', (e) => registrar(`error: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => registrar(`promesa: ${e.reason}`));

// la pantalla se diseña sobre una "hoja" según la forma de la pantalla real, y se escala entera a la resolución
const HOJAS = { tv: [1920, 1080], barra: [1920, 480], compacto: [1024, 600], mini: [480, 320] };
const VU_ALTO = { tv: 300, barra: 300, compacto: 220, mini: 124 };
function disenoAuto() {
  const a = innerWidth / innerHeight;
  if (a >= 2.6) return 'barra';                                  // 1280x400, 1920x480, 1920x440...
  // tablets y celulares (táctiles, fuera del kiosco): diseño compacto, con botones grandes para el dedo
  if (!KIOSCO && matchMedia('(pointer: coarse)').matches && innerWidth < 1400) return innerWidth <= 520 ? 'mini' : 'compacto';
  if (innerWidth <= 520 || innerHeight <= 340) return 'mini';    // 480x320, 320x240
  if (innerWidth <= 1100) return 'compacto';                     // 800x480, 1024x600
  return 'tv';
}
function escalar() {
  const dz = disenoPedido();
  const pedido = dz && dz !== 'auto' ? dz : disenoAuto();
  const d = HOJAS[pedido] ? pedido : 'tv';
  const raiz = document.documentElement;
  let [W, H] = HOJAS[d];
  if (d === 'barra') W = Math.round(Math.min(1920, Math.max(1280, H * innerWidth / innerHeight)));
  raiz.classList.toggle('barra-angosta', d === 'barra' && W < 1800);
  const r = raiz.style;
  for (const n of Object.keys(HOJAS)) raiz.classList.toggle(`d-${n}`, n === d);
  const cambio = window.__diseno !== d;
  window.__diseno = d; window.__hojaAncho = W; window.__hojaAlto = H; window.__vuAlto = VU_ALTO[d];
  r.setProperty('--hoja-w', `${W}px`); r.setProperty('--hoja-h', `${H}px`);
  const k = Math.min(innerWidth / W, innerHeight / H), igual = Math.abs(k - 1) < 0.01;
  r.zoom = igual ? '' : String(k);
  // centrada si la pantalla no tiene justo esa forma (bandas negras a los costados o arriba/abajo)
  const dx = (innerWidth - W * k) / (2 * k), dy = (innerHeight - H * k) / (2 * k);
  r.transform = igual || (dx < 1 && dy < 1) ? '' : `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
  if (cambio) { aplicar(); setTimeout(() => window.dispatchEvent(new Event('resize')), 60); }
}
escalar();
window.addEventListener('resize', escalar);
onPrefs(() => escalar());

iniciarReproduciendo();
iniciarPanel();
iniciarReposo();
iniciarCola();
iniciarNavegacion();
$('r-marca').innerHTML = MARCA;
leerPrefs();

let primera = true, volAnt = null;
on('conexion', (ok) => {
  $('conexion').textContent = ok ? '' : (primera ? 'Conectando con Volumio…' : 'Reconectando…');
  $('conexion').classList.toggle('ver', !ok);
  if (ok && primera) { primera = false; latido(true); }
});
on('estado', (ant) => {
  // aviso de volumen, venga el cambio de donde venga (control, joystick, celular)
  if (volAnt !== null && (st.volume !== volAnt.v || st.mute !== volAnt.m) && ant.status !== undefined) {
    avisoVolumen();
  }
  volAnt = { v: st.volume, m: st.mute };
});
on('aviso', (m) => { if (m) toast(m); });

// latido: avisa al Pi que la pantalla está viva; si cambió la versión instalada, se recarga sola
let version = null;
async function latido(listo = false) {
  if (!KIOSCO) return;
  try {
    const j = await api(`/latido?fps=${medidor.fps}${listo ? '&listo=1' : ''}`);
    if (version && j.version !== version && !abierta) location.reload();
    version = j.version;
    if (j.aviso) toast({ type: 'error', title: 'AirPlay', message: j.aviso });
  } catch (e) { /* panel-api caído: la pantalla sigue igual */ }
}
setInterval(latido, 30000);
if (!KIOSCO) api('/version').then((j) => { version = j.version; }).catch(() => {});

// al volver de Volumio con Atrás, Chromium puede restaurar la página congelada: cerrar menús y reconectar
window.addEventListener('pageshow', (e) => { if (e.persisted) { cerrar(false); location.reload(); } });

// recarga de mantenimiento a las 04:30 si no está sonando nada (evita que se degrade tras muchas horas)
setInterval(() => { const d = new Date(); if (d.getHours() === 4 && d.getMinutes() === 30 && st.status !== 'play') location.reload(); }, 50000);

// botonera del cassette (mouse / táctil)
window.addEventListener('deck90-boton', (e) => {
  const b = e.detail;
  if (b === 'rew') acciones.anterior(); else if (b === 'ffw') acciones.siguiente();
  else if (b === 'play') { if (st.status !== 'play') cmd('play'); } else if (b === 'stop') cmd('stop');
  else if (b === 'pause') { if (st.status === 'play') cmd('pause'); else cmd('play'); }
  else if (b === 'rec') favorito();
});

conectar();

// Deck 90: pantalla completa al tocar (tablet/celular, fuera de la tele)
if (!KIOSCO && matchMedia('(pointer: coarse)').matches) {
  const completa = () => {
    const d = document, e = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    if (matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) return;
    try {
      const r = e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : (e.webkitRequestFullscreen && e.webkitRequestFullscreen());
      if (r && r.then) r.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => {});
    } catch (_) {}
  };
  document.addEventListener('pointerup', completa, true);
}
