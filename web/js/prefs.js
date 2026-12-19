// Preferencias (las guarda panel-api en el Pi: /prefs y /set).
import { api, KIOSCO } from './util.js';

export let pr = { acento: 'ambar', reloj: '24', iconos: 'color', fondo: 'normal', tamano: 'normal', disposicion: 'horizontal',
  monitor: 'si', letra: 'si', fps: 'si', siguiente: 'si', fuente: 'logo', reposo: '1', reposo_estilo: 'cielo' };
const oyentes = [];
export const onPrefs = (f) => oyentes.push(f);

export const ACENTOS = { ambar: ['#f5a623', '#ffd27a'], cian: ['#2ad4c8', '#8ff0e6'], rojo: ['#ff4b3e', '#ff9a8a'],
  verde: ['#35d07f', '#a3f0c4'], azul: ['#4a9bff', '#a6cdff'], blanco: ['#e8e8e8', '#ffffff'] };
const FONDOS = { normal: ['rgba(28,29,33,.78)', 'rgba(12,12,14,.72)'], solido: ['#1c1d21', '#0c0c0e'], claro: ['rgba(28,29,33,.45)', 'rgba(12,12,14,.35)'] };

// lo que vale solo para este aparato (tablet, celular, PC): queda en su navegador, no en el Pi; la tele no lo usa
const CLAVE_APARATO = 'deck90.aparato';
export let aparato = {};
if (!KIOSCO) { try { aparato = JSON.parse(localStorage.getItem(CLAVE_APARATO) || '{}') || {}; } catch (e) { aparato = {}; } }
export function setAparato(v) {
  aparato = v || {};
  try { localStorage.setItem(CLAVE_APARATO, JSON.stringify(aparato)); } catch (e) { /* navegador sin almacenamiento */ }
  aplicar();
}
export const disenoPedido = () => aparato.diseno || pr.diseno;
export const modoPedido = () => (aparato.diseno ? aparato.modo || 'clasico' : pr.modo);

export function aplicar() {
  const a = ACENTOS[pr.acento] || ACENTOS.ambar, f = FONDOS[pr.fondo] || FONDOS.normal;
  const r = document.documentElement, s = r.style;
  s.setProperty('--ac', a[0]); s.setProperty('--ac2', a[1]);
  const n = parseInt(a[0].slice(1), 16);
  s.setProperty('--acf', `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},.15)`);
  s.setProperty('--bg1', f[0]); s.setProperty('--bg2', f[1]);
  r.classList.toggle('p-chico', pr.tamano === 'chico');
  r.classList.toggle('p-grande', pr.tamano === 'grande');
  r.classList.toggle('p-vertical', pr.disposicion === 'vertical');
  r.classList.toggle('sin-monitor', pr.monitor === 'no');
  r.classList.toggle('sin-letra', pr.letra === 'no');
  const rack = modoPedido() === 'rack' && (window.__diseno || 'tv') === 'tv';   // el rack es para la tele
  if (r.classList.contains('modo-rack') !== rack) { r.classList.toggle('modo-rack', rack); setTimeout(() => window.dispatchEvent(new Event('resize')), 50); }
  for (const f2 of oyentes) { try { f2(); } catch (e) { console.error(e); } }
}

export async function leerPrefs() {
  try { pr = await api('/prefs'); } catch (e) { /* quedan las anteriores */ }
  aplicar();
}

export async function setPref(k, v) {
  if (k === 'franja') pr.franja = v === 'si';
  else if (k === 'eq') pr.eq = v === 'si';
  else if (!k.startsWith('mezcla')) pr[k] = v;
  aplicar();
  try { pr = await api(`/set?k=${encodeURIComponent(k)}&v=${encodeURIComponent(v)}`, 20000); } catch (e) { /* nada */ }
  aplicar();
}
