// Arranque de la pantalla propia.
import { $, KIOSCO, registrar, medidor, api } from './util.js';
import { conectar, on, st, cmd, acciones } from './volumio.js';
import { favorito } from './reproduciendo.js';
import { leerPrefs } from './prefs.js';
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

// la pantalla está diseñada sobre una hoja de 1920x1080: en otras resoluciones se escala entera
function escalar() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  window.__hojaAncho = 1920;
  const r = document.documentElement.style, igual = Math.abs(k - 1) < 0.01;
  r.zoom = igual ? '' : String(k);
  // centrada si la pantalla no es 16:9 (bandas negras a los costados o arriba/abajo)
  const dx = (innerWidth - 1920 * k) / (2 * k), dy = (innerHeight - 1080 * k) / (2 * k);
  r.transform = igual || (dx < 1 && dy < 1) ? '' : `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
}
escalar();
window.addEventListener('resize', escalar);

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
