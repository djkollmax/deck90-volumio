// Vista de la cola: lista a pantalla completa, solo se dibujan las filas visibles.
// Se abre con Q, tocando / OK sobre "Siguiente", o desde "Ir a Volumio". OK = tocar ese tema; Volver = cerrar.
import { $, esc, mmss, VOLUMIO } from './util.js';
import { st, cola, on, acciones } from './volumio.js';

const FILAS = 9, ALTO = 84;
let abierta = false, sel = 0;
export const colaAbierta = () => abierta;
const tapa = (a) => (!a ? `${VOLUMIO}/albumart` : a.startsWith('/') ? VOLUMIO + a : a);

function pintar() {
  const lista = $('c-lista');
  if (st.volatile || !cola.length) {
    lista.innerHTML = `<div class="c-vacia">${st.volatile ? 'La cola la maneja la app que está mandando la música (Spotify, AirPlay…).' : 'La cola está vacía.'}</div>`;
    $('c-pie').textContent = '';
    return;
  }
  sel = Math.max(0, Math.min(cola.length - 1, sel));
  const desde = Math.max(0, Math.min(cola.length - FILAS, sel - Math.floor(FILAS / 2)));
  let h = '';
  for (let i = desde; i < Math.min(cola.length, desde + FILAS); i++) {
    const t = cola[i];
    h += `<div class="c-fila${i === sel ? ' sel' : ''}${i === st.position ? ' suena' : ''}" data-i="${i}">` +
      `<span class="c-n">${i === st.position ? '▶' : i + 1}</span><img loading="lazy" src="${esc(tapa(t.albumart))}">` +
      `<div class="c-t"><b>${esc(t.name || t.title || '')}</b><span>${esc([t.artist, t.album].filter(Boolean).join(' · '))}</span></div>` +
      `<span class="c-d">${t.duration ? mmss(t.duration) : ''}</span></div>`;
  }
  lista.innerHTML = h;
  $('c-pie').textContent = `${sel + 1} de ${cola.length}${st.random ? ' · aleatorio' : ''}  ·  OK reproduce · Volver cierra`;
}
export function abrirCola() {
  abierta = true; sel = Math.max(0, st.position || 0);
  $('cola').classList.add('ver'); pintar();
}
export function cerrarCola() { abierta = false; $('cola').classList.remove('ver'); $('b-play').focus(); }

export function iniciarCola() {
  on('cola', () => { if (abierta) pintar(); });
  on('estado', () => { if (abierta) pintar(); });
  document.addEventListener('keydown', (e) => {
    if (!abierta) {
      if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); e.stopImmediatePropagation(); abrirCola(); }
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { sel += (k === 'ArrowDown' ? 1 : -1) * (e.repeat ? 3 : 1); pintar(); }
    else if (k === 'PageDown' || k === 'ArrowRight') { sel += FILAS; pintar(); }
    else if (k === 'PageUp' || k === 'ArrowLeft') { sel -= FILAS; pintar(); }
    else if (k === 'Enter' || k === ' ') { if (cola[sel]) { acciones.tocarCola(sel); cerrarCola(); } }
    else if (k === 'Escape' || k === 'Backspace' || k === 'q' || k === 'Q') cerrarCola();
  }, true);
  $('c-lista').addEventListener('click', (e) => {
    const f = e.target.closest('.c-fila'); if (!f) return;
    acciones.tocarCola(Number(f.dataset.i)); cerrarCola();
  });
  $('c-cerrar').addEventListener('click', cerrarCola);
  $('c-lista').addEventListener('wheel', (e) => { sel += e.deltaY > 0 ? 3 : -3; pintar(); }, { passive: true });
  $('siguiente').addEventListener('click', abrirCola);
}
