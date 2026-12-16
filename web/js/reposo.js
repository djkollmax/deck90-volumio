// Reposo: reloj grande + clima cuando no suena nada (60 s detenido o 10 min en pausa).
// Cualquier tecla, toque o que empiece a sonar algo lo saca (la tecla no hace nada más).
import { $, dos, esc, html, texto, DIAS_L, MESES } from './util.js';
import { st, on } from './volumio.js';
import { datosClima, iconoClima, condicionClima } from './panel.js';
import { artistaVisible } from './reproduciendo.js';

const ESPERA_STOP = 60, ESPERA_PAUSA = 600;
let activo = false, desde = Date.now(), estadoAnt = null;
export const enReposo = () => activo;

function pintarReloj() {
  const d = new Date();
  texto('r-hora', `${dos(d.getHours())}:${dos(d.getMinutes())}`);
  texto('r-fecha', `${DIAS_L[d.getDay()]} ${d.getDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()]}`);
  void MESES;
}
function pintarClima() {
  const wx = datosClima();
  if (!wx) { html('r-clima', ''); return; }
  const a = wx.ahora;
  let h = `<div class="r-ahora"><img src="${iconoClima(a.cod, a.dia)}"><div><b>${a.temp}°</b><span>${esc(condicionClima(a.cod))} · ${esc(wx.lugar)}</span></div></div><div class="r-dias">`;
  const hoy = new Date().toISOString().slice(0, 10);
  for (const o of wx.dias.slice(1, 6)) {
    const d = new Date(`${o.fecha}T12:00:00`);
    h += `<div><small>${o.fecha === hoy ? 'hoy' : DIAS_L[d.getDay()].slice(0, 3)}</small><img src="${iconoClima(o.cod)}"><b>${o.max}°</b><i>${o.min}°</i></div>`;
  }
  html('r-clima', `${h}</div>${wx.alerta ? `<div class="r-alerta">⚠ ${esc(wx.alerta.textos.join(' · '))}</div>` : ''}`);
}
function pintarPausa() {
  texto('r-pausa', st.status === 'pause' && st.title ? `❚❚  En pausa: ${st.title}${artistaVisible() ? ` — ${artistaVisible()}` : ''}` : '');
}
function mover() {
  // se corre unos píxeles por minuto para no marcar la tele
  const x = Math.round((Math.random() - 0.5) * 80), y = Math.round((Math.random() - 0.5) * 60);
  $('r-centro').style.transform = `translate(${x}px, ${y}px)`;
}
export function entrar() {
  if (activo) return;
  activo = true;
  pintarReloj(); pintarClima(); pintarPausa(); mover();
  $('reposo').classList.add('ver');
}
export function salir() {
  if (!activo) return;
  activo = false; desde = Date.now();
  $('reposo').classList.remove('ver');
}

export function iniciarReposo() {
  on('estado', () => {
    if (st.status !== estadoAnt) { estadoAnt = st.status; desde = Date.now(); }
    if (st.status === 'play') salir();
    if (activo) pintarPausa();
  });
  // tiene prioridad sobre la navegación: la tecla solo despierta
  document.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') { if (!activo) { e.preventDefault(); e.stopImmediatePropagation(); entrar(); return; } }
    if (!activo) { desde = Date.now(); return; }
    e.preventDefault(); e.stopImmediatePropagation(); salir();
  }, true);
  document.addEventListener('pointerdown', (e) => { if (activo) { e.preventDefault(); e.stopPropagation(); salir(); } else desde = Date.now(); }, true);
  setInterval(() => {
    if (activo) { pintarReloj(); return; }
    const quieto = (Date.now() - desde) / 1000;
    if ((st.status === 'stop' || !st.status) && quieto >= ESPERA_STOP) entrar();
    else if (st.status === 'pause' && quieto >= ESPERA_PAUSA) entrar();
  }, 1000);
  setInterval(() => { if (activo) { mover(); pintarClima(); } }, 60000);
}
