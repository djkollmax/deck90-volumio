// Reposo: reloj + clima cuando no suena nada (60 s detenido o 10 min en pausa, o a mano con R / el botón).
// Cuatro estilos: Cielo (el cielo de afuera, animado), Flip (reloj de tarjetas), Hi-Fi (display de equipo)
// y Simple. ← → cambian el estilo (queda guardado); cualquier otra tecla, un toque o que empiece a sonar
// algo lo saca (la tecla no hace nada más).
import { $, dos, esc, html, texto, DIAS_L } from './util.js';
import { st, on } from './volumio.js';
import { datosClima, iconoClima, condicionClima } from './panel.js';
import { artistaVisible } from './reproduciendo.js';
import { pr, setPref } from './prefs.js';

const ESTILOS = [['cielo', 'Cielo'], ['flip', 'Flip'], ['hifi', 'Hi-Fi'], ['simple', 'Simple']];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ESPERA_STOP = 60, ESPERA_PAUSA = 600;
let activo = false, manual = false, desde = Date.now(), estadoAnt = null;
let estilo = '', minAnt = '', climaAnt = '', tAviso = null;
export const enReposo = () => activo;

const estiloPref = () => (ESTILOS.some((e) => e[0] === pr.reposo_estilo) ? pr.reposo_estilo : 'cielo');
const nombreEstilo = (e) => (ESTILOS.find((x) => x[0] === e) || ESTILOS[0])[1];

function horaMin(d = new Date()) {
  let h = d.getHours();
  if (pr.reloj === '12') h = h % 12 || 12;
  return [pr.reloj === '12' ? String(h) : dos(h), dos(d.getMinutes())];
}
const fechaLarga = (d = new Date()) => `${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES_L[d.getMonth()]}`;

// ---------- números de trazo fino (dibujados: no hay letra fina instalada) ----------
const TRAZOS = {
  0: '<ellipse cx="30" cy="50" rx="25" ry="45"/>',
  1: '<path d="M17 19 L34 5 L34 95"/>',
  2: '<path d="M7 28 A23 23 0 1 1 47 44 L7 95 L54 95"/>',
  3: '<path d="M8 6 L52 6 L27 41 A27 27 0 1 1 5 83"/>',
  4: '<path d="M42 95 L42 5 L5 69 L57 69"/>',
  5: '<path d="M51 6 L15 6 L12 45 A28 28 0 1 1 6 84"/>',
  6: '<path d="M44 5 L13 54"/><circle cx="31" cy="68" r="26"/>',
  7: '<path d="M5 6 L55 6 L22 95"/>',
  8: '<circle cx="30" cy="27" r="21"/><circle cx="30" cy="71" r="24"/>',
  9: '<path d="M16 95 L47 46"/><circle cx="29" cy="32" r="26"/>',
};
function fino(txt, cls = '') {
  let h = `<span class="fino ${cls}">`;
  for (const c of String(txt)) {
    if (TRAZOS[c]) h += `<svg viewBox="-5 -5 70 110" class="dg"><g>${TRAZOS[c]}</g></svg>`;
    else if (c === ':') h += '<svg viewBox="0 0 26 110" class="dp"><circle cx="13" cy="36" r="5"/><circle cx="13" cy="76" r="5"/></svg>';
    else if (c === '°') h += '<svg viewBox="0 0 42 110" class="dg"><circle cx="18" cy="17" r="11"/></svg>';
    else if (c === '-') h += '<svg viewBox="0 0 46 110" class="dg"><path d="M6 56 L38 56"/></svg>';
  }
  return h + '</span>';
}

// ---------- 7 segmentos (display de equipo) ----------
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '', C: 'adef' };
const T = 11, W = 58, H = 100, G = 1.8;
const hz = (y, a, b) => `${a},${y} ${a + T / 2},${y - T / 2} ${b - T / 2},${y - T / 2} ${b},${y} ${b - T / 2},${y + T / 2} ${a + T / 2},${y + T / 2}`;
const vt = (x, a, b) => `${x},${a} ${x + T / 2},${a + T / 2} ${x + T / 2},${b - T / 2} ${x},${b} ${x - T / 2},${b - T / 2} ${x - T / 2},${a + T / 2}`;
const POL = { a: hz(T / 2, T / 2 + G, W - T / 2 - G), g: hz(H / 2, T / 2 + G, W - T / 2 - G), d: hz(H - T / 2, T / 2 + G, W - T / 2 - G),
  f: vt(T / 2, T / 2 + G, H / 2 - G), b: vt(W - T / 2, T / 2 + G, H / 2 - G), e: vt(T / 2, H / 2 + G, H - T / 2 - G), c: vt(W - T / 2, H / 2 + G, H - T / 2 - G) };
function seg7(txt, cls = '') {
  let h = `<span class="s7 ${cls}">`;
  for (const ch of String(txt)) {
    if (ch === ':') { h += '<svg viewBox="0 0 28 104" class="s7p"><rect x="9" y="26" width="11" height="11"/><rect x="9" y="66" width="11" height="11"/></svg>'; continue; }
    if (ch === '°') { h += '<svg viewBox="0 0 34 104"><rect class="on" x="6" y="5" width="18" height="18" fill="none" stroke-width="6"/></svg>'; continue; }
    const on = SEG[ch] ?? '';
    h += `<svg viewBox="-7 -3 ${W + 14} ${H + 6}">${'abcdefg'.split('').map((s) => `<polygon class="${on.includes(s) ? 'on' : 'off'}" points="${POL[s]}"/>`).join('')}</svg>`;
  }
  return h + '</span>';
}

// ---------- tarjetas del reloj flip ----------
const tarjeta = (id) => `<div class="flap" id="${id}"><div class="arr"><span></span></div><div class="aba"><span></span></div>` +
  '<div class="hoja h1"><span></span></div><div class="hoja h2"><span></span></div></div>';
function voltear(id, nuevo) {
  const el = $(id); if (!el) return;
  const viejo = el.dataset.v;
  if (viejo === nuevo) return;
  el.dataset.v = nuevo;
  const [arr, aba, h1, h2] = el.children;
  if (viejo === undefined) { arr.firstChild.textContent = aba.firstChild.textContent = nuevo; return; }
  arr.firstChild.textContent = nuevo; h1.firstChild.textContent = viejo; h2.firstChild.textContent = nuevo;
  el.classList.remove('gira'); void el.offsetWidth; el.classList.add('gira');
  setTimeout(() => { aba.firstChild.textContent = nuevo; el.classList.remove('gira'); }, 950);
}

// ---------- el cielo ----------
function grupoTiempo(c) {
  if (window.__tiempoPrueba) return window.__tiempoPrueba;   // solo para pruebas
  if (c >= 95) return 'tormenta';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'nieve';
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'lluvia';
  if (c >= 51 && c <= 57) return 'llovizna';
  if (c === 45 || c === 48) return 'niebla';
  if (c === 3) return 'cubierto';
  if (c === 2) return 'nubes';
  return 'despejado';
}
function fase(d = new Date()) {
  if (window.__fasePrueba) return window.__fasePrueba;       // solo para pruebas
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5.3 && h < 7.2) return 'amanecer';
  if (h >= 7.2 && h < 19.3) return 'dia';
  if (h >= 19.3 && h < 21) return 'atardecer';
  return 'noche';
}
const NUBES = { despejado: 0, nubes: 3, cubierto: 6, niebla: 4, llovizna: 5, lluvia: 6, tormenta: 6, nieve: 5 };
function armarCielo(wx) {
  const c = wx ? wx.ahora.cod : 0, g = grupoTiempo(c), f = fase();
  const r = $('reposo');
  r.dataset.fase = f; r.dataset.tiempo = g;
  particulas.parar();
  particulas.config(g, f);
  if (activo && estilo === 'cielo') particulas.andar();
}

// TODO el cielo (fondo, sol/luna, nubes, lluvia, nieve, estrellas) se dibuja en UN canvas opaco a media
// resolución: la tele del kiosco compone por software y cada capa extra a pantalla completa cuesta caro.
// Lluvia/nieve a 15 cuadros por segundo; nubes y estrellas a 8 (se mueven despacio). Sin nada que se mueva,
// se dibuja una vez y queda quieto.
const FONDOS = {
  dia: [[0, '#1a5aa3'], [0.5, '#3f8acb'], [1, '#9cc8ea']],
  amanecer: [[0, '#243463'], [0.42, '#7a5a86'], [0.72, '#d9806a'], [1, '#f3b77c']],
  atardecer: [[0, '#1b2552'], [0.38, '#5b3a72'], [0.68, '#c0566a'], [1, '#f2914f']],
  noche: [[0, '#02040b'], [0.5, '#08102a'], [1, '#16264a']],
};
const TINTES = {   // velo del tiempo: color de arriba, color de abajo
  nubes: ['rgba(90,104,122,.35)', 'rgba(150,160,172,.25)'],
  cubierto: ['rgba(70,80,94,.78)', 'rgba(128,138,150,.7)'], niebla: ['rgba(70,80,94,.78)', 'rgba(128,138,150,.7)'],
  llovizna: ['rgba(48,58,72,.8)', 'rgba(88,100,114,.72)'],
  lluvia: ['rgba(34,42,54,.86)', 'rgba(70,80,94,.8)'], nieve: ['rgba(34,42,54,.86)', 'rgba(70,80,94,.8)'],
  tormenta: ['rgba(14,18,26,.9)', 'rgba(44,50,64,.86)'],
};
const particulas = (() => {
  const W2 = 960, H2 = 540;
  let cv, cx, fondo, tipo = '', items = [], nubes = [], timer = 0, ultimo = 0, rayo = 0, periodo = 125;
  const sprites = {};
  function sprite(gris) {
    const k = gris ? 'g' : 'b';
    if (sprites[k]) return sprites[k];
    const c = document.createElement('canvas'); c.width = 460; c.height = 170;
    const x = c.getContext('2d'), col = gris ? '176,184,194' : '255,255,255';
    for (const [px, py, rx, ry, a] of [[120, 100, 110, 58, 0.75], [235, 78, 135, 74, 0.7], [338, 104, 110, 54, 0.6]]) {
      x.save(); x.translate(px, py); x.scale(1, ry / rx);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, 6.29); x.fill(); x.restore();
    }
    return (sprites[k] = c);
  }
  function pintarFondo(g, f) {
    fondo = fondo || document.createElement('canvas');
    fondo.width = W2; fondo.height = H2;
    const x = fondo.getContext('2d', { alpha: false });
    let gr = x.createLinearGradient(0, 0, 0, H2);
    for (const [o, c] of FONDOS[f] || FONDOS.dia) gr.addColorStop(o, c);
    x.fillStyle = gr; x.fillRect(0, 0, W2, H2);
    const malo = g !== 'despejado' && g !== 'nubes';
    // sol (día), luna (noche) o sol bajo (amanecer/atardecer)
    const [sx, sy, sr, stops] = f === 'noche'
      ? [760, 70, 130, [[0, 'rgba(235,240,255,.9)'], [0.07, 'rgba(235,240,255,.9)'], [0.09, 'rgba(200,215,255,.18)'], [0.5, 'rgba(160,180,255,0)']]]
      : f === 'dia' ? [825, 60, 225, [[0, 'rgba(255,244,214,.55)'], [0.22, 'rgba(255,230,170,.18)'], [0.6, 'rgba(255,220,150,0)']]]
        : [635, 575, 225, [[0, 'rgba(255,214,150,.8)'], [0.25, 'rgba(255,170,110,.3)'], [0.6, 'rgba(255,140,90,0)']]];
    x.globalAlpha = malo ? 0.15 : 1;
    gr = x.createRadialGradient(sx, sy, 0, sx, sy, sr);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    x.fillStyle = gr; x.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    x.globalAlpha = 1;
    const tinte = TINTES[g];
    if (tinte) {
      x.globalAlpha = f === 'noche' ? 0.55 : 1;
      gr = x.createLinearGradient(0, 0, 0, H2); gr.addColorStop(0, tinte[0]); gr.addColorStop(1, tinte[1]);
      x.fillStyle = gr; x.fillRect(0, 0, W2, H2);
      x.globalAlpha = 1;
    }
  }
  function config(g, f) {
    cv = $('r-lienzo'); if (!cv) return;
    cx = cv.getContext('2d', { alpha: false });
    pintarFondo(g, f);
    const t = ['llovizna', 'lluvia', 'tormenta'].includes(g) ? 'lluvia' : g === 'nieve' ? 'nieve' : (f === 'noche' && ['despejado', 'nubes'].includes(g)) ? 'estrellas' : '';
    const cant = { llovizna: 100, lluvia: 200, tormenta: 280, nieve: 140 }[g] || 160;
    tipo = t; items = [];
    for (let i = 0; i < (t ? cant : 0); i++) items.push(nueva(true));
    const gris = ['cubierto', 'llovizna', 'lluvia', 'tormenta', 'niebla', 'nieve'].includes(g);
    const alfa = f === 'noche' ? 0.18 : gris ? 0.45 : 0.6;
    nubes = [];
    for (let i = 0; i < NUBES[g]; i++) {
      nubes.push({ x: ((i * 397) % 1300) - 300, y: 8 + ((i * 37) % 46) * 3.6, e: 0.75 + ((i * 29) % 9) / 12,
        v: 3 + ((i * 53) % 5), a: alfa * (0.75 + ((i * 17) % 5) / 16), s: sprite(gris) });
    }
    rayo = g === 'tormenta' ? 1 : 0;
    periodo = t === 'lluvia' || t === 'nieve' ? 67 : 125;
  }
  function nueva(inicio) {
    if (tipo === 'lluvia') return { x: Math.random() * (W2 + 200), y: inicio ? Math.random() * H2 : -20, v: 14 + Math.random() * 9, l: 12 + Math.random() * 14, k: Math.floor(Math.random() * 3) };
    if (tipo === 'nieve') return { x: Math.random() * W2, y: inicio ? Math.random() * H2 : -10, v: 0.8 + Math.random() * 1.6, r: 0.8 + Math.random() * 2.2, f: Math.random() * 6.28 };
    return { x: Math.random() * W2, y: Math.random() * H2 * 0.75, r: 0.4 + Math.random() * 1.1, f: Math.random() * 6.28, s: 0.03 + Math.random() * 0.08 };
  }
  function dibujar(dt) {
    cx.drawImage(fondo, 0, 0);
    for (const n of nubes) {                     // nubes: pasan despacio (px por segundo a media resolución)
      n.x += n.v * dt;
      if (n.x > W2 + 20) n.x = -460 * n.e * 0.5 - 40;
      cx.globalAlpha = n.a;
      cx.drawImage(n.s, n.x, n.y, 460 * n.e * 0.5, 170 * n.e * 0.5);
    }
    cx.globalAlpha = 1;
    if (tipo === 'lluvia') {                     // tres tonos de gota: tres trazos en total
      cx.lineWidth = 1; cx.lineCap = 'round';
      for (const k of [0, 1, 2]) {
        cx.strokeStyle = `rgba(200,215,235,${0.14 + k * 0.1})`;
        cx.beginPath();
        for (const p of items) if (p.k === k) { cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.l * 0.25, p.y + p.l); }
        cx.stroke();
      }
      for (const p of items) { p.y += p.v; p.x -= p.v * 0.25; if (p.y > H2 + 20) Object.assign(p, nueva(false)); }
    } else if (tipo === 'nieve') {
      cx.fillStyle = 'rgba(255,255,255,.8)';
      cx.beginPath();
      for (const p of items) {
        p.f += 0.03; p.y += p.v; p.x += Math.sin(p.f) * 0.6;
        cx.moveTo(p.x + p.r, p.y); cx.arc(p.x, p.y, p.r, 0, 6.28);
        if (p.y > H2 + 10) Object.assign(p, nueva(false));
      }
      cx.fill();
    } else if (tipo === 'estrellas') {
      for (const p of items) {
        p.f += p.s;
        cx.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * (0.5 + 0.5 * Math.sin(p.f))})`;
        cx.fillRect(p.x, p.y, p.r * 1.6, p.r * 1.6);
      }
    }
  }
  function cuadro() {
    const t = performance.now(), dt = Math.min(0.3, (t - (ultimo || t)) / 1000);
    ultimo = t;
    dibujar(dt);
    if (rayo && Math.random() < 0.004) {
      const fl = $('r-rayo'); fl.classList.remove('ver'); void fl.offsetWidth; fl.classList.add('ver');
    }
    timer = tipo || rayo || nubes.length ? setTimeout(cuadro, periodo) : 0;
  }
  return {
    config,
    andar() { if (!timer && cv && fondo) { ultimo = 0; cuadro(); } },
    parar() { clearTimeout(timer); timer = 0; },
  };
})();

// ---------- armado de cada estilo ----------
function armar() {
  estilo = estiloPref();
  const r = $('reposo');
  r.dataset.estilo = estilo;
  minAnt = ''; climaAnt = '';
  let h = '';
  if (estilo === 'cielo') {
    h = '<div class="c-izq"><div id="r-hora"></div><div id="r-fecha"></div></div><div class="c-der" id="r-clima"></div>';
  } else if (estilo === 'flip') {
    h = `<div class="f-reloj">${tarjeta('f-h')}<div class="f-sep"></div>${tarjeta('f-m')}</div><div id="r-fecha"></div><div id="r-clima"></div>`;
  } else if (estilo === 'hifi') {
    h = '<div class="hf-placa"><div class="hf-vidrio">' +
      '<div class="hf-sup"><span class="hf-led"></span><span>STANDBY</span><span class="hf-esp"></span><span>DECK 90 · DIGITAL TIMER</span></div>' +
      '<div class="hf-medio"><div id="r-hora"></div><div class="hf-lado"><div id="hf-seg"></div><div class="hf-tag" id="hf-tag"></div></div></div>' +
      `<div class="hf-barra" id="hf-barra">${'<i></i>'.repeat(60)}</div>` +
      '<div class="hf-inf"><div id="r-fecha"></div><div id="r-clima"></div></div>' +
      '</div></div><div class="hf-tornillos"><b></b><b></b><b></b><b></b></div>';
  } else {
    h = '<div id="r-hora"></div><div id="r-fecha"></div><div id="r-clima"></div>';
  }
  html('r-cont', h);
  if (estilo === 'cielo') { armarCielo(datosClima()); particulas.andar(); } else particulas.parar();
  tic(); pintarClima(); pintarPausa(); mover();
}

function tic() {
  const d = new Date(), [hh, mm] = horaMin(d), clave = `${estilo}${hh}${mm}`;
  if (estilo === 'hifi') {
    html('hf-seg', seg7(dos(d.getSeconds()), 'chico'));
    const b = $('hf-barra');
    if (b) { const s = d.getSeconds(); b.style.setProperty('--s', s); [...b.children].forEach((i, n) => i.classList.toggle('on', n <= s)); }
    $('reposo').classList.toggle('par', d.getSeconds() % 2 === 0);
  }
  if (clave === minAnt) return;
  minAnt = clave;
  if (estilo === 'cielo' || estilo === 'simple') html('r-hora', fino(`${hh}:${mm}`));
  else if (estilo === 'flip') { voltear('f-h', hh); voltear('f-m', mm); }
  else if (estilo === 'hifi') {
    html('r-hora', seg7(`${hh.padStart(2, ' ')}:${mm}`, 'grande'));
    texto('hf-tag', pr.reloj === '12' ? (d.getHours() < 12 ? 'AM' : 'PM') : '24H');
  }
  const f = fechaLarga(d);
  texto('r-fecha', estilo === 'hifi' ? `${DIAS_L[d.getDay()].slice(0, 3)} ${d.getDate()} ${MESES_L[d.getMonth()].slice(0, 3)}`.toUpperCase() : f);
  if (estilo === 'cielo' && $('reposo').dataset.fase !== fase()) armarCielo(datosClima());
}

function pintarClima() {
  const wx = datosClima();
  const clave = `${estilo}${wx ? wx.t : 0}${pr.iconos}`;
  if (clave === climaAnt) return;
  climaAnt = clave;
  if (!wx) { html('r-clima', ''); return; }
  const a = wx.ahora, hoy = wx.dias[0] || {};
  const dias = wx.dias.slice(1, 6).map((o) => ({ ...o, d: DIAS_L[new Date(`${o.fecha}T12:00:00`).getDay()].slice(0, 3) }));
  const alerta = wx.alerta ? `<div class="r-alerta">⚠ ${esc(wx.alerta.textos.join(' · '))}</div>` : '';
  let h = '';
  if (estilo === 'cielo') {
    const det = [`Máx ${a.max ?? hoy.max}°`, `Mín ${a.min ?? hoy.min}°`, `Humedad ${a.hum}%`, `Viento ${a.viento} km/h`];
    if (hoy.lluvia) det.push(`Lluvia ${hoy.lluvia}%`);
    h = `<div class="c-ahora"><img src="${iconoClima(a.cod, a.dia)}"><div>${fino(`${a.temp}°`, 'temp')}` +
      `<span class="c-cond">${esc(condicionClima(a.cod))}</span><span class="c-lugar">${esc(wx.lugar)}</span></div></div>` +
      `<div class="c-det">${det.map(esc).join('<i>·</i>')}</div>` +
      `<div class="c-dias">${dias.map((o) => `<div><small>${o.d}</small><img src="${iconoClima(o.cod)}"><b>${o.max}°</b><span>${o.min}°</span></div>`).join('')}</div>${alerta}`;
    if ($('reposo').dataset.tiempo !== grupoTiempo(a.cod)) armarCielo(wx);
  } else if (estilo === 'flip') {
    h = `<div class="f-tira"><div class="f-ahora"><img src="${iconoClima(a.cod, a.dia)}"><b>${a.temp}°</b><span>${esc(condicionClima(a.cod))}<br>${esc(wx.lugar)}</span></div>` +
      `${dias.map((o) => `<div class="f-dia"><small>${o.d}</small><img src="${iconoClima(o.cod)}"><b>${o.max}°</b><span>${o.min}°</span></div>`).join('')}</div>${alerta}`;
  } else if (estilo === 'hifi') {
    h = `<div class="hf-temp">${seg7(String(a.temp).padStart(2, ' '), 'medio')}<span class="hf-u">°C</span></div>` +
      `<div class="hf-datos"><span>${esc(wx.lugar.toUpperCase())}</span><span>${esc(condicionClima(a.cod).toUpperCase())}</span><span>HUM ${a.hum}% · ${a.viento} KM/H</span></div>` +
      `<div class="hf-dias">${dias.map((o) => `<div><small>${o.d.toUpperCase()}</small><i class="hf-ic" style="--u:url('${iconoClima(o.cod)}')"></i><b>${o.max}°</b><span>${o.min}°</span></div>`).join('')}</div>`;
  } else {
    h = `<div class="r-ahora"><img src="${iconoClima(a.cod, a.dia)}"><div><b>${a.temp}°</b><span>${esc(condicionClima(a.cod))} · ${esc(wx.lugar)}</span></div></div>` +
      `<div class="r-dias">${dias.map((o) => `<div><small>${o.d}</small><img src="${iconoClima(o.cod)}"><b>${o.max}°</b><i>${o.min}°</i></div>`).join('')}</div>${alerta}`;
  }
  html('r-clima', h);
}

function pintarPausa() {
  texto('r-pausa', st.status === 'pause' && st.title ? `❚❚  En pausa: ${st.title}${artistaVisible() ? ` — ${artistaVisible()}` : ''}` : '');
}
function mover() {
  // se corre unos píxeles cada minuto para no marcar la tele
  const x = Math.round((Math.random() - 0.5) * 60), y = Math.round((Math.random() - 0.5) * 40);
  $('r-cont').style.transform = `translate(${x}px, ${y}px)`;
}
function avisarEstilo() {
  const i = ESTILOS.findIndex((e) => e[0] === estilo);
  html('r-estilo', `<span>◀</span>${ESTILOS.map((e, n) => `<b class="${n === i ? 'si' : ''}">${e[1]}</b>`).join('')}<span>▶</span>`);
  const el = $('r-estilo'); el.classList.add('ver');
  clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove('ver'), 3500);
}
function cambiarEstilo(paso) {
  const i = ESTILOS.findIndex((e) => e[0] === estilo);
  const nuevo = ESTILOS[(i + paso + ESTILOS.length) % ESTILOS.length][0];
  pr.reposo_estilo = nuevo;
  armar(); avisarEstilo();
  setPref('reposo_estilo', nuevo);
}

export function entrar(aMano = false) {
  if (activo) return;
  activo = true; manual = aMano === true;   // puesto a mano: se queda aunque suene musica
  window.__deck90Reposo = true; window.__deck90Tapado = true;   // los vúmetros de abajo descansan
  armar();
  $('reposo').classList.add('ver');
  avisarEstilo();
}
export function salir() {
  if (!activo) return;
  activo = false; desde = Date.now();
  window.__deck90Reposo = false; window.__deck90Tapado = false;
  particulas.parar();
  $('reposo').classList.remove('ver');
}

export function iniciarReposo() {
  on('estado', () => {
    if (st.status !== estadoAnt) { estadoAnt = st.status; desde = Date.now(); }
    if (st.status === 'play' && !manual) salir();
    if (activo) pintarPausa();
  });
  // tiene prioridad sobre la navegación: la tecla solo despierta (← → cambian el estilo)
  document.addEventListener('keydown', (e) => {
    if (!activo && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) { desde = Date.now(); return; }
    if (e.key === 'r' || e.key === 'R') { if (!activo) { e.preventDefault(); e.stopImmediatePropagation(); entrar(true); return; } }
    if (!activo) { desde = Date.now(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (!e.repeat) cambiarEstilo(e.key === 'ArrowRight' ? 1 : -1); return; }
    salir();
  }, true);
  document.addEventListener('pointerdown', (e) => { if (activo) { e.preventDefault(); e.stopPropagation(); salir(); } else desde = Date.now(); }, true);
  setInterval(() => {
    if (activo) { tic(); return; }
    const quieto = (Date.now() - desde) / 1000;
    const min = pr.reposo || '1';
    if (min === 'no') return;                        // Nunca solo: se pone a mano
    const espera = Math.max(ESPERA_STOP, Number(min) * 60);
    if ((st.status === 'stop' || !st.status) && quieto >= espera) entrar();
    else if (st.status === 'pause' && quieto >= Math.max(ESPERA_PAUSA, espera)) entrar();
  }, 1000);
  setInterval(() => { if (activo) { mover(); pintarClima(); } }, 60000);
}
