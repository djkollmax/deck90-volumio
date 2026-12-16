// Utilidades comunes de la pantalla propia.
export const HOST = location.hostname || 'localhost';
export const VOLUMIO = `http://${HOST}:3000`;
export const KIOSCO = new URLSearchParams(location.search).has('kiosk');
export const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const dos = (n) => String(n).padStart(2, '0');
export const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function mmss(s) { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${dos(s % 60)}`; }

// escribe solo si cambió (evita repintados)
export function texto(el, v) { if (typeof el === 'string') el = $(el); if (el && el.textContent !== v) el.textContent = v; }
export function html(el, v) { if (typeof el === 'string') el = $(el); if (el && el._h !== v) { el.innerHTML = v; el._h = v; } }

export async function api(ruta, ms = 8000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(ruta, { cache: 'no-store', signal: c.signal }); return await r.json(); }
  finally { clearTimeout(t); }
}

let enviados = 0;
export function registrar(txt) {
  if (++enviados > 50) return;                       // no inundar el log si algo se repite
  try { fetch('/registro', { method: 'POST', body: String(txt).slice(0, 1800) }); } catch (e) { /* nada */ }
}

// fps reales de la página (requestAnimationFrame)
let cuadros = 0, t0 = performance.now();
export const medidor = { fps: 0 };
(function contar(t) {
  cuadros++;
  if (t - t0 >= 2000) { medidor.fps = Math.round(cuadros * 1000 / (t - t0)); cuadros = 0; t0 = t; }
  requestAnimationFrame(contar);
})(performance.now());
