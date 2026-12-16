// Avisos: nunca tapan la pantalla.
//  - volumen: se resalta el bloque de volumen del panel (no hay cartel en el medio).
//  - todo lo demás (favorito, letra, vúmetro, mensajes de Volumio como "Scrobble"): una línea fina arriba a la
//    izquierda, en la franja libre que queda sobre la tapa; se va sola.
import { $, esc } from './util.js';

const ICONOS = {
  ok: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
  error: '<svg viewBox="0 0 24 24"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/></svg>',
  musica: '<svg viewBox="0 0 24 24"><path d="M12 3v10.6A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>',
  corazon: '<svg viewBox="0 0 24 24"><path d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1A6 6 0 0 1 16.5 3C19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5L12 21.4Z"/></svg>',
  vumetro: '<svg viewBox="0 0 24 24"><path d="M4 20h3V10H4v10zm6.5 0h3V4h-3v16zM17 20h3v-7h-3v7z"/></svg>',
};

const cola = [];
let mostrando = false, actual = null, reloj = null;

function poner(t) {
  const el = $('toast');
  el.className = `t-${t.tipo}`;
  el.innerHTML = `<i>${ICONOS[t.icono] || ICONOS.info}</i><b>${esc(t.tit)}</b>${t.msg ? `<span>${esc(t.msg)}</span>` : ''}`;
  requestAnimationFrame(() => el.classList.add('ver'));
}
function siguiente() {
  const t = cola.shift();
  if (!t) { mostrando = false; actual = null; $('toast').classList.remove('ver'); return; }
  mostrando = true; actual = t;
  poner(t);
  clearTimeout(reloj);
  reloj = setTimeout(() => { $('toast').classList.remove('ver'); setTimeout(siguiente, 380); }, t.ms);
}
function encolar(t) {
  // un aviso nuevo del mismo tipo reemplaza al que se está viendo (p. ej. cambiar de vúmetro varias veces)
  if (actual && actual.grupo && actual.grupo === t.grupo) { actual = t; poner(t); clearTimeout(reloj); reloj = setTimeout(() => { $('toast').classList.remove('ver'); setTimeout(siguiente, 380); }, t.ms); return; }
  if (cola.some((x) => x.tit === t.tit && x.msg === t.msg)) return;
  cola.push(t);
  if (!mostrando) siguiente();
}

// avisos propios (favorito, letra, vúmetro…)
export function aviso(titulo, detalle = '', ms = 2200, icono = 'ok') {
  encolar({ tit: titulo, msg: detalle, ms, tipo: 'ok', icono, grupo: icono });
}

// mensajes de Volumio
export function toast(m) {
  const tit = String(m.title || '').trim(), msg = String(m.message || '').trim();
  if (!tit && !msg) return;
  const scrobble = /scrobbl/i.test(`${tit} ${msg}`);
  const tipo = scrobble ? 'musica' : m.type === 'error' ? 'error' : m.type === 'success' ? 'ok' : 'info';
  encolar({
    tit: scrobble ? 'Scrobble' : tit || msg,
    msg: scrobble ? (msg && !/scrobbl/i.test(msg) ? msg : 'Last.fm') : (tit ? msg : ''),
    ms: tipo === 'error' ? 6000 : 3500, tipo, icono: tipo,
  });
}

// volumen: resalta el bloque del panel un momento
let relojVol = null;
export function avisoVolumen() {
  const s = document.querySelector('#panel .sec[data-p=volumen]');
  if (!s) return;
  s.classList.add('cambio');
  clearTimeout(relojVol);
  relojVol = setTimeout(() => s.classList.remove('cambio'), 1600);
}
