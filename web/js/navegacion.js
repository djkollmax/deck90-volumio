// Navegación para control remoto (Argon), joystick (DualSense), teclado, mouse y táctil.
// Teclas: flechas, Enter, Escape/Retroceso (volver), Espacio/MediaPlayPause, N/P o MediaTrackNext/Previous,
// F favorito, L letra, V franja, M o ContextMenu ajustes.
import { $ } from './util.js';
import { st, enVivo, acciones } from './volumio.js';
import { pr, setPref } from './prefs.js';
import { abierta, abrir, cerrar, OPCIONES } from './panel.js';
import { favorito } from './reproduciendo.js';
import { aviso } from './avisos.js';
import { abrirCola } from './cola.js';

const raiz = document.documentElement;
let adelantar = false, quieto = null;

function visible(e) {
  if (!e) return false;
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const cs = getComputedStyle(e);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}
function candidatos() {
  if (abierta) return [...$('pop').querySelectorAll('.btn')].filter(visible);
  const l = [...document.querySelectorAll('#panel .sec, #controles button, #barra')];
  if ($('siguiente').textContent) l.push($('siguiente'));
  if (raiz.classList.contains('vufl-on')) l.push($('franja-foco'));
  return l.filter(visible);
}
const centro = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

// elige el elemento más cercano en esa dirección (prefiere los que están "en la misma fila/columna")
function mover(dir) {
  // desplegable solo informativo (clima, monitor): ← → pasan al botón vecino del panel; ↑ ↓ desplazan
  if (abierta && !$('pop').querySelector('.btn')) {
    if (dir === 'ArrowLeft' || dir === 'ArrowRight') cerrar(true);
    else { $('pop').scrollBy(0, dir === 'ArrowDown' ? 140 : -140); return; }
  }
  const lista = candidatos();
  let act = document.activeElement;
  if (!lista.includes(act)) { const d = abierta ? lista[0] : $('b-play'); if (d) d.focus(); else $('pop').scrollBy(0, dir === 'ArrowDown' ? 140 : dir === 'ArrowUp' ? -140 : 0); return; }
  const a = act.getBoundingClientRect(), ca = centro(a);
  const horiz = dir === 'ArrowLeft' || dir === 'ArrowRight';
  const signo = dir === 'ArrowRight' || dir === 'ArrowDown' ? 1 : -1;
  let mejor = null, ms = Infinity;
  for (const e of lista) {
    if (e === act) continue;
    const r = e.getBoundingClientRect(), c = centro(r);
    if ((horiz ? c.x - ca.x : c.y - ca.y) * signo <= 4) continue;
    const gap = horiz ? (signo > 0 ? r.left - a.right : a.left - r.right) : (signo > 0 ? r.top - a.bottom : a.top - r.bottom);
    if (gap < -12) continue;
    const dp = Math.max(0, gap);
    const ds = Math.abs(horiz ? c.y - ca.y : c.x - ca.x);
    const solapa = horiz ? r.top < a.bottom && r.bottom > a.top : r.left < a.right && r.right > a.left;
    const s = dp + ds * (solapa ? 0.08 : 2.5) + (solapa ? 0 : 400);
    if (s < ms) { ms = s; mejor = e; }
  }
  if (mejor) { mejor.focus({ preventScroll: false }); if (abierta) mejor.scrollIntoView({ block: 'nearest' }); }
  else if (abierta && abierta !== 'ajustes' && dir === 'ArrowUp') cerrar(true);         // ↑ arriba de todo: sale del desplegable al panel
}

function salirAdelantar() { adelantar = false; $('barra').classList.remove('adelantar'); }

function cambiarModelo(paso) {
  const vus = OPCIONES.find((o) => o[0] === 'vu')[2];
  const i = vus.findIndex((v) => v[0] === pr.vu);
  const n = vus[(i + paso + vus.length) % vus.length];
  setPref('vu', n[0]);
  aviso(`Vúmetro: ${n[1]}`, '◀ ▶ cambia · OK shuffle', 1800, 'vumetro');
}

function despertar() {
  raiz.classList.remove('sin-foco');
  clearTimeout(quieto);
  quieto = setTimeout(() => { if (!abierta && !adelantar) raiz.classList.add('sin-foco'); }, 10000);
}

const enCampo = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
function tecla(e) {
  if (!e.key) return;                            // eventos sin tecla (autocompletar del navegador)
  const k = e.key;
  if (enCampo(e.target)) {                       // escribiendo: las teclas son del campo
    if (k === 'Enter') {                         // Enter = el boton de la misma fila
      e.preventDefault();
      const b = e.target.closest('.op, .fila') && e.target.closest('.op, .fila').querySelector('button');
      if (b) b.click();
    } else if (k === 'Escape') { e.preventDefault(); e.target.blur(); }
    return;
  }
  const dormido = raiz.classList.contains('sin-foco');
  despertar();
  // --- atajos que funcionan siempre ---
  if (k === 'MediaPlayPause' || (k === ' ' && !abierta)) { e.preventDefault(); acciones.playPausa(); return; }
  if (k === 'MediaTrackNext' || k === 'n' || k === 'N') { e.preventDefault(); acciones.siguiente(); return; }
  if (k === 'MediaTrackPrevious' || k === 'p' || k === 'P') { e.preventDefault(); acciones.anterior(); return; }
  if (k === 'f' || k === 'F') { e.preventDefault(); favorito(); return; }
  if (k === 'l' || k === 'L') { e.preventDefault(); setPref('letra', pr.letra === 'no' ? 'si' : 'no'); aviso(pr.letra === 'no' ? 'Letra oculta' : 'Letra visible', '', 1800, 'musica'); return; }
  if (k === 'v' || k === 'V') { e.preventDefault(); setPref('franja', pr.franja ? 'no' : 'si'); aviso(pr.franja ? 'Vúmetros visibles' : 'Vúmetros ocultos', '', 1800, 'vumetro'); return; }
  if (k === 'm' || k === 'M' || k === 'ContextMenu') { e.preventDefault(); abrir('ajustes'); return; }
  if (k === 'a' || k === 'A') { e.preventDefault(); abrir('accesos'); return; }
  // --- volver ---
  if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
    e.preventDefault();
    if (abierta) cerrar(true); else if (adelantar) salirAdelantar(); else abrir('salir');
    return;
  }
  // --- modo adelantar (barra) ---
  if (adelantar) {
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); acciones.adelantar((k === 'ArrowRight' ? 1 : -1) * (e.repeat ? 30 : 10)); return; }
    if (k === 'Enter' || k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); salirAdelantar(); if (k !== 'Enter') mover(k); return; }
  }
  if (k.startsWith('Arrow')) {
    e.preventDefault();
    void dormido;
    const a = document.activeElement;
    if (a === $('franja-foco') && (k === 'ArrowLeft' || k === 'ArrowRight')) { cambiarModelo(k === 'ArrowRight' ? 1 : -1); return; }
    mover(k);
    return;
  }
  if (k === 'Enter') {
    const a = document.activeElement;
    if (a === $('barra')) { e.preventDefault(); if (!enVivo()) { adelantar = true; $('barra').classList.add('adelantar'); } return; }
    if (a === $('franja-foco')) {
      e.preventDefault();
      setPref('rotar', pr.rotar === 'no' ? '1' : 'no');
      aviso(pr.rotar === 'no' ? 'Shuffle de vúmetros apagado' : 'Shuffle de vúmetros: cada 1 minuto', '', 2000, 'vumetro');
      return;
    }
    if (a === $('siguiente')) { e.preventDefault(); abrirCola(); return; }
    if (!a || a === document.body) { e.preventDefault(); $('b-play').focus(); acciones.playPausa(); }
    // los botones se activan solos con Enter (click nativo)
  }
}

export function iniciarNavegacion() {
  document.addEventListener('keydown', tecla, true);
  document.addEventListener('pointermove', despertar, { passive: true });
  $('b-play').focus({ preventScroll: true });
  despertar();
  // si el foco se pierde (p. ej. se cerró algo), vuelve a play
  setInterval(() => {
    if (!abierta && (document.activeElement === document.body || !visible(document.activeElement))) $('b-play').focus({ preventScroll: true });
  }, 1500);
  void st;
}
