// Panel de arriba a la derecha y sus desplegables (clima, formato/calidad, volumen, monitor, reloj, ajustes).
import { $, esc, dos, texto, html, api, VOLUMIO, DIAS, DIAS_L, MESES, medidor, KIOSCO } from './util.js';
import { st, cola, on, acciones } from './volumio.js';
import { pr, onPrefs, setPref, ACENTOS, aparato, setAparato } from './prefs.js';
import { favorito } from './reproduciendo.js';
import { aviso } from './avisos.js';
import { entrar as entrarReposo } from './reposo.js';

const pop = $('pop'), panel = $('panel');
export let abierta = null;
let sis = null, cal = null, wx = null, confirmar = null;
let versionPantalla = '';
api('/version').then((j) => { versionPantalla = j.version || ''; }).catch(() => {});

const TRIANGULO = (col) => `<svg viewBox="0 0 24 24"><path fill="${col}" d="M12 2 1 21h22L12 2z"/><path fill="#111" d="M11 9h2v6h-2zm0 8h2v2h-2z"/></svg>`;
const COLOR_ALERTA = { amarillo: '#ffcc00', naranja: '#ff7a1a' };
// ---------- clima (Open-Meteo vía panel-api /clima; íconos Meteocons de Bas Milius, MIT) ----------
function nombreIcono(cod, dia) {
  const dn = dia ? 'day' : 'night';
  if (cod <= 1) return `clear-${dn}`;
  if (cod === 2) return `partly-cloudy-${dn}`;
  if (cod === 3) return `overcast-${dn}`;
  if (cod === 45 || cod === 48) return 'mist';
  if (cod >= 51 && cod <= 57) return `partly-cloudy-${dn}-drizzle`;
  if ((cod >= 61 && cod <= 67) || (cod >= 80 && cod <= 82)) return `partly-cloudy-${dn}-rain`;
  if ((cod >= 71 && cod <= 77) || cod === 85 || cod === 86) return `partly-cloudy-${dn}-snow`;
  if (cod >= 95) return `thunderstorms-${dn}`;
  return 'cloudy';
}
const icono = (cod, dia = 1) => `iconos/clima/${{ linea: 'linea', mono: 'mono' }[pr.iconos] || 'fill'}/${nombreIcono(cod, dia)}.svg`;
function condicion(c) {
  if (c <= 1) return 'Despejado'; if (c === 2) return 'Parcialmente nublado'; if (c === 3) return 'Cubierto';
  if (c === 45 || c === 48) return 'Niebla'; if (c >= 51 && c <= 57) return 'Llovizna';
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'Lluvia'; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'Nieve';
  if (c >= 95) return 'Tormenta'; return '';
}
export const datosClima = () => wx;
export const iconoClima = (c, d = 1) => icono(c, d);
export const condicionClima = (c) => condicion(c);
async function leerClima() {
  try { const j = await api('/clima', 15000); if (j.ok) wx = j; } catch (e) { /* sin internet */ }
  pintarClima();
}
function pintarClima() {
  if (!wx) return;
  const a = wx.ahora;
  texto('p-temp', `${a.temp}°`);
  texto('p-wxd', `${wx.lugar}  ↑${a.max}° ↓${a.min}°`);
  const ic = icono(a.cod, a.dia);
  if ($('p-wxi').getAttribute('src') !== ic) $('p-wxi').src = ic;
  const al = wx.alerta;
  $('p-alerta').classList.toggle('ver', !!al);
  html('p-alerta', al ? TRIANGULO(COLOR_ALERTA[al.nivel] || '#ffcc00') : '');
  $('p-alerta').title = al ? al.textos.join(' · ') : '';
  if (abierta === 'clima') refrescar();
}
function popClima() {
  if (!wx) return '<h3>Clima</h3><div class="t3">Cargando pronóstico…</div>';
  const a = wx.ahora;
  const hace = Math.round((Date.now() / 1000 - wx.t) / 60);
  const al = wx.alerta;
  let h = al ? `<div class="alerta ${al.nivel}">${TRIANGULO(COLOR_ALERTA[al.nivel] || '#ffcc00')}<div><b>${esc(al.textos.join(' · '))}</b><small>${esc(al.nota)}</small></div></div>` : '';
  h += `<div class="bloque"><div class="ahora"><img src="${icono(a.cod, a.dia)}"><div><div class="t1">${a.temp}°</div>` +
    `<div class="t2">${esc(condicion(a.cod))} · ${esc(wx.lugar)}</div>` +
    `<div class="t3">Máx ${a.max}° · Mín ${a.min}° · Humedad ${a.hum} % · Viento ${a.viento} km/h${hace > 30 ? ` · dato de hace ${hace} min` : ''}</div></div></div></div>`;
  h += '<div class="bloque"><h3>Próximas horas</h3><div class="fila">';
  for (const o of wx.horas) h += `<div class="celda"><b>${o.hora} h</b><img src="${icono(o.cod, o.dia)}"><span class="mx">${o.temp}°</span><span class="hu">${o.hum} %</span></div>`;
  h += '</div></div><div class="bloque"><h3>Próximos días</h3><div class="fila">';
  const hoy = new Date().toISOString().slice(0, 10);
  for (const o of wx.dias.slice(0, 5)) {
    const d = new Date(`${o.fecha}T12:00:00`);
    h += `<div class="celda"><b>${o.fecha === hoy ? 'hoy' : DIAS_L[d.getDay()]}</b><img src="${icono(o.cod)}"><span class="mx">${o.max}°</span>` +
      `<span class="mn">${o.min}°</span><span class="hu">${o.lluvia ? `lluvia ${o.lluvia} %` : esc(condicion(o.cod))}</span></div>`;
  }
  return `${h}</div></div>`;
}

// ---------- calidad / fuente ----------
const LOGOS = {
  tidal: 'music_service/tidal/icons/tidal-icon.png',
  soloist_connect: 'music_service/soloist_connect/assets/spotify.svg', spop: 'music_service/soloist_connect/assets/spotify.svg',
  jellyfin: 'music_service/jellyfin/dist/assets/images/jellyfin-mono.png',
  ytmusic: 'music_service/ytmusic/dist/assets/images/ytmusic-mono-s.png',
  webradio: 'music_service/webradio/icon.png', radio_browser: 'music_service/radio_browser/icon.png',
  radio_paradise: 'music_service/radio_paradise/rp.svg', '80s80s': 'music_service/80s80s/images/80s80s.svg',
  airplay_emulation: 'music_service/airplay_emulation/shairporticon.png', mpd: 'music_service/mpd/musiclibraryicon.png',
  cd_controller: 'music_service/cd_controller/cdicon.png',
};
const NIVEL = { hires: 'Hi-Res (mejor que CD)', cd: 'Calidad CD, sin pérdida', comp: 'Comprimido (con pérdida)' };
async function leerCalidad() {
  try { cal = await api('/calidad'); } catch (e) { return; }
  let ico = LOGOS[cal.servicio];
  const estilo = pr.fuente || 'logo';
  if (estilo === 'nombre') ico = null;
  if (cal.servicio === 'spotless' && estilo !== 'nombre') ico = 'spotless';
  const urlIco = ico === 'spotless' ? '/pantalla/iconos/spotless.png' : `${VOLUMIO}/albumart?sourceicon=${ico}`;
  const logo = ico ? `<i class="logo" style="background-image:url('${urlIco}')"></i>` : '';
  const txt = esc((cal.fuente || 'Audio').toUpperCase().slice(0, 16));
  html('p-badge', estilo === 'sololog' && ico ? logo : logo + txt);
  $('p-badge').className = `badge${cal.nivel === 'hires' ? ' hires' : ''}${ico ? ' conlogo' : ''}${ico && estilo === 'sololog' ? ' sololog' : ''}`;
  html('p-q', `<i class="nv nv-${esc(cal.nivel)}"></i>${esc(cal.corto || '—')}`);
  if (abierta === 'formato') refrescar();
}
function popFormato() {
  const c = cal || {};
  const det = [c.sr ? `${c.sr} kHz` : '', c.bits ? `${c.bits} bit` : '', c.kbps ? `${c.kbps} kbps` : ''].filter(Boolean).join(' · ');
  const pos = cola.length ? `${(st.position || 0) + 1} de ${cola.length}` : '—';
  const btn = (k, m, t, on) => `<button class="btn${on ? ' on' : ''}" data-a="pref" data-k="${k}" data-m="${m}">${t}</button>`;
  let h = `<h3>Reproduciendo</h3><table><tr><td>Tema</td><td>${esc(st.title || '—')}</td></tr>` +
    `<tr><td>Artista</td><td>${esc(st.artist || '—')}</td></tr>` +
    (st.album ? `<tr><td>Álbum</td><td>${esc(st.album)}</td></tr>` : '') +
    `<tr><td>En la cola</td><td>${esc(pos)}${st.random ? ' · aleatorio' : ''}${st.repeat ? ' · repetir' : ''}</td></tr></table>` +
    '<div class="bloque"><h3>Calidad</h3><table>' +
    `<tr><td>Fuente</td><td>${esc(c.fuente || st.service || '—')}</td></tr>` +
    `<tr><td>Formato</td><td>${esc(c.codec || '—')}${c.nota ? ` · ${esc(c.nota)}` : ''}</td></tr>` +
    `<tr><td>Detalle</td><td>${esc(det || '—')}</td></tr>` +
    `<tr><td>Nivel</td><td><i class="nv nv-${esc(c.nivel || 'comp')}"></i>${esc(NIVEL[c.nivel] || '—')}</td></tr>` +
    `<tr><td>Salida al DAC</td><td>${esc(c.salida || '—')}${c.dac ? ` · ${esc(c.dac)}` : ''}</td></tr>` +
    `<tr><td>Procesamiento</td><td>${esc((c.proceso || []).join(' · ') || 'ninguno (bit-perfect)')}</td></tr></table>` +
    `<div class="eqfila"><span>EQ</span>${btn('eq', 'si', 'Prendido', pr.eq)}${btn('eq', 'no', 'Apagado', !pr.eq)}</div>` +
    (pr.eq ? `<div class="eqfila"><span>Curva</span>${[['rock', 'Rock'], ['bajos', 'Más bajos'], ['voces', 'Voces'], ['calido', 'Cálido'], ['plano', 'Plano']]
      .map(([k, t]) => btn('eqcurva', k, t, pr.eqcurva === k)).join('')}</div>` : '') +
    '<div class="eqfila"><span>Favoritos</span><button class="btn" data-a="fav">♥ Guardar este tema</button></div>';
  if (c.servicio === 'soloist_connect' && c.nivel === 'comp' && c.kbps && c.kbps < 320) {
    h += `<div class="consejo">Spotify está mandando ${c.kbps} kbps. La calidad de un parlante Connect se elige aparte: en la app, mientras suena acá, ` +
      'tocá el ícono de dispositivos → <b>Volumio</b> → <b>Cambiar calidad</b>.</div>';
  }
  return `${h}</div>`;
}

// ---------- volumen ----------
const VOL_SVG = 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z';
const MUTE_SVG = 'M3 9v6h4l5 5V4L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z';
function pintarVolumen() {
  const v = Math.max(0, Math.min(100, st.volume || 0));
  $('p-volb').style.width = `${st.mute ? 0 : v}%`;
  texto('p-volt', st.mute ? 'Silencio' : `Volumen ${v}%`);
  $('p-volp').setAttribute('d', st.mute || v === 0 ? MUTE_SVG : VOL_SVG);
  panel.querySelector('[data-p=volumen]').classList.toggle('mute', !!st.mute);
}
function popVolumen() {
  const v = st.volume || 0;
  return '<h3>Volumen</h3><div class="fila" style="align-items:center;gap:14px">' +
    '<button class="btn" data-a="vol-">−</button>' +
    `<div style="font-size:40px;min-width:120px;text-align:center">${st.mute ? 'Mute' : `${v}%`}</div>` +
    '<button class="btn" data-a="vol+">+</button>' +
    `<button class="btn${st.mute ? ' on' : ''}" data-a="mute">Silencio</button></div>` +
    `<input type="range" class="deslizador" min="0" max="100" value="${v}" data-a="volrango">` +
    '<div class="pista">También con Vol+ / Vol− del control o L2 / R2 del joystick.</div>';
}

// ---------- reloj / sistema / monitor ----------
function reloj() {
  const d = new Date(), h = d.getHours();
  let t;
  if (pr.reloj === '12') t = `${(h % 12) || 12}:${dos(d.getMinutes())}<small> ${h < 12 ? 'am' : 'pm'}</small>`;
  else t = `${dos(h)}:${dos(d.getMinutes())}${pr.reloj === 'seg' ? `<small>:${dos(d.getSeconds())}</small>` : ''}`;
  html('p-hora', t);
  html('p-fecha', `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}${sis && sis.dormir ? ` <span class="zz">· zz ${Math.ceil(sis.dormir / 60)}'</span>` : ''}`);
}
const hm = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? `${h} h ` : ''}${m} min`; };
function wifiTxt(d) {
  if (d == null) return '—';
  return `${d} dBm (${d >= -55 ? 'excelente' : d >= -65 ? 'buena' : d >= -72 ? 'regular' : 'débil'})`;
}
const claseTemp = (t) => (t >= 70 ? 'temp caliente' : t >= 60 ? 'temp tibia' : 'temp');
async function leerSis() {
  try { sis = await api('/sis'); } catch (e) { return; }
  pintarMon(); reloj();
  if (abierta === 'sistema' || abierta === 'monitor') refrescar();
}
function pintarMon() {
  const s = sis || {};
  if (s.temp != null) { texto('p-temp2', `${Math.round(s.temp)}°`); $('p-temp2').className = claseTemp(s.temp); }
  const f = medidor.fps;
  html('p-cpu', `CPU ${s.cpu != null ? `${s.cpu} %` : '--'}${pr.fps !== 'no' ? ` · <span class="${f && f < 55 ? 'bajo' : ''}">${f || '--'} fps</span>` : ''}`);
}
function popDormir(s) {
  let h = `<div class="bloque"><h3>Apagar la música en…${s.dormir ? ` <span style="color:#f2f2f2">(faltan ${hm(s.dormir + 59)})</span>` : ''}</h3><div class="fila">`;
  for (const m of [15, 30, 45, 60, 90]) h += `<button class="btn" data-a="dormir" data-m="${m}">${m}'</button>`;
  return `${h}<button class="btn${s.dormir ? '' : ' on'}" data-a="dormir" data-m="0">${s.dormir ? 'Cancelar' : 'No'}</button></div>` +
    '<div class="pista">Baja el volumen de a poco los últimos 30 s y para.</div></div>';
}
// ---------- accesos directos ----------
let acc = null, accPidiendo = false;
function leerAccesos() {
  if (accPidiendo) return; accPidiendo = true;
  api('/accesos', 15000).then((j) => { acc = j; }).catch(() => {}).finally(() => { accPidiendo = false; if (abierta === 'accesos') refrescar(); });
}
const tapaAcc = (u) => (!u ? '' : u.startsWith('/') ? VOLUMIO + u : u);
function tono(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 360; return h; }
function marcaDe(t) {
  const limpio = String(t).replace(/\(.*?\)/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  const pal = limpio.split(/[^\p{L}]+/u).filter((w) => w.length > 1);
  if (!pal.length) return '♪';
  if (pal.length === 1 || (pal[0].length <= 6 && !pal[1])) return pal[0].slice(0, 7).toUpperCase();
  return pal.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}
function tapaFalsa(titulo, icono, tipo) {
  const h = tipo === 'spot' ? 95 + (tono(titulo) % 70) : tono(titulo);
  const m = marcaDe(titulo);
  return `<i class="m-ico m-fal" style="--h:${h}"><span class="l${Math.min(m.length, 7)}">${esc(m)}</span><em>${icono}</em></i>`;
}
window.d90SinTapa = (im) => { im.outerHTML = tapaFalsa(im.dataset.n, im.dataset.ico, im.dataset.t); };
function mosaico(tipo, i, img, titulo, sub, icono) {
  const cls = tipo === 'radio' ? 'm-img m-logo' : 'm-img';
  const fondo = img ? `<img class="${cls}" src="${esc(img)}" alt="" loading="lazy" data-ico="${icono}" data-t="${tipo}" data-n="${esc(titulo)}" onerror="d90SinTapa(this)">` : tapaFalsa(titulo, icono, tipo);
  return `<button class="btn mos" data-a="acc" data-t="${tipo}" data-i="${i}">${fondo}<b>${esc(titulo)}</b><small>${esc(sub || '')}</small></button>`;
}
const ICO_RADIO = '📻', ICO_SPOT = '🎧', ICO_FAV = '♥', ICO_LIB = '📚';
function popAccesos() {
  let h = `<div class="aj-cab"><h3>Accesos directos</h3>${MARCA}</div>`;
  if (!acc) return h + '<div class="pista">Cargando…</div>';
  const fila = (tit, html) => html ? `<h4 class="acc-t">${tit}</h4><div class="acc-fila">${html}</div>` : '';
  h += fila('Radios', acc.radios.map((r, i) => mosaico('radio', i, r.logo || tapaAcc(r.albumart), r.titulo, 'Radio', ICO_RADIO)).join(''));
  h += fila('Spotify · Spotless', acc.spotless.map((l, i) => mosaico('spot', i, '', l.nombre, `${l.temas} temas`, ICO_SPOT)).join(''));
  h += fila('Favoritos', acc.favoritos.map((f, i) => mosaico('fav', i, tapaAcc(f.albumart), f.titulo, f.artista, ICO_FAV)).join(''));
  h += fila('Bibliotecas', acc.bibliotecas.map((b, i) => mosaico('lib', i, tapaAcc(b.icono), b.nombre, '', ICO_LIB)).join(''));
  return h + '<div class="pista">OK elige · Atrás cierra. Las radios y favoritos suenan por Volumio; las listas de Spotify suenan por Spotless sin salir de acá.</div>';
}
function usarAcceso(b) {
  const t = b.dataset.t, i = Number(b.dataset.i);
  if (!acc) return;
  if (t === 'radio' || t === 'fav') {
    const it = (t === 'radio' ? acc.radios : acc.favoritos)[i]; if (!it) return;
    acciones.tocarItem(it); cerrar(false); aviso(it.titulo, t === 'radio' ? 'Radio' : 'Favorito', 2500, 'musica');
  } else if (t === 'spot') {
    const l = acc.spotless[i]; if (!l) return;
    api(`/spotless-lista?i=${l.i}`).catch(() => {}); cerrar(false); aviso(l.nombre, 'Spotify · empieza en unos segundos', 6000, 'musica');
  } else if (t === 'lib') {
    const l = acc.bibliotecas[i]; if (!l) return;
    location.href = `${VOLUMIO}/browse?d90uri=${encodeURIComponent(l.uri)}`;
  }
}
const ESTILOS_RELOJ = [['cielo', 'Cielo'], ['flip', 'Flip'], ['hifi', 'Hi-Fi'], ['simple', 'Simple']];
function lanzadorReposo() {
  // una miniatura por estilo, con la hora de ahora: tocar una abre el reloj con ese estilo
  const d = new Date(), hh = dos(d.getHours()), mm = dos(d.getMinutes()), t = `${hh}:${mm}`;
  const sel = ESTILOS_RELOJ.some((e) => e[0] === pr.reposo_estilo) ? pr.reposo_estilo : 'cielo';
  const mini = { cielo: `<b>${t}</b>`, flip: `<b>${hh}</b><b>${mm}</b>`, hifi: `<b>${t}</b>`, simple: `<b>${t}</b><s></s>` };
  return '<div class="rl-cab"><span>Reloj con clima</span><small>elegí uno · con ← → se cambia adentro</small></div><div class="rl-fila">' +
    ESTILOS_RELOJ.map(([k, n]) => `<button class="btn rl-b${k === sel ? ' si' : ''}" data-a="reposo" data-m="${k}">` +
      `<i class="rl-m rl-${k}">${mini[k]}</i><span>${n}</span></button>`).join('') + '</div>';
}
function popSistema() {
  const s = sis || {}, d = new Date();
  const h0 = `<div class="bloque"><h3>${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}</h3>${lanzadorReposo()}</div>`;
  if (pr.monitor !== 'no') return h0 + popDormir(s);
  return `${h0}<table><tr><td>Temperatura CPU</td><td>${s.temp != null ? `${s.temp} °C` : '—'}</td></tr>` +
    `<tr><td>WiFi</td><td>${wifiTxt(s.wifi)}</td></tr><tr><td>Dirección</td><td>${esc(s.ip || '—')}</td></tr>` +
    `<tr><td>Encendida hace</td><td>${s.uptime != null ? hm(s.uptime) : '—'}</td></tr></table>${popDormir(s)}`;
}
const barrita = (v) => `<span class="barrita"><b style="width:${Math.max(0, Math.min(100, v || 0))}%"></b></span>`;
function popMonitor() {
  const s = sis || {}, th = s.throttled;
  const lim = !th ? '—' : th === '0x0' ? 'Ninguna' : (parseInt(th, 16) & 0xF) ? `AHORA (${th})` : `Hubo (${th})`;
  const nuc = (s.nucleos || []).map((v, i) => `<i title="núcleo ${i + 1}"><b style="height:${v}%"></b></i>`).join('');
  return `<h3>Raspberry Pi 5</h3><table>` +
    `<tr><td>Temperatura</td><td><span class="${claseTemp(s.temp || 0)}" style="font-size:24px">${s.temp != null ? `${s.temp} °C` : '—'}</span></td></tr>` +
    `<tr><td>CPU</td><td>${s.cpu != null ? `${s.cpu} %` : '—'}${barrita(s.cpu)}${s.mhz ? ` &nbsp;${(s.mhz / 1000).toFixed(1)} GHz` : ''}</td></tr>` +
    `<tr><td>Núcleos</td><td><div class="nuc">${nuc}</div></td></tr>` +
    `<tr><td>Pantalla</td><td>${medidor.fps || '--'} fps</td></tr>` +
    `<tr><td>Consumo placa</td><td>${s.watts != null ? `≈ ${s.watts.toFixed(1)} W` : '—'}</td></tr>` +
    `<tr><td>Memoria · carga</td><td>${s.mem != null ? `${s.mem} % · ${s.carga.toFixed(2)}` : '—'}</td></tr>` +
    `<tr><td>Limitación</td><td>${lim}</td></tr><tr><td>WiFi</td><td>${wifiTxt(s.wifi)}</td></tr>` +
    `<tr><td>Dirección</td><td>${esc(s.ip || '—')}</td></tr><tr><td>Encendida hace</td><td>${s.uptime != null ? hm(s.uptime) : '—'}</td></tr></table>` +
    '<div class="pista">Se actualiza cada 3 s. El consumo es el de la placa (sin el SSD ni USB).</div>';
}

// ---------- ajustes ----------
export const OPCIONES = [
  ['eq', 'EQ', [['si', 'Prendido'], ['no', 'Apagado']]],
  ['eqcurva', 'Curva EQ', [['rock', 'Rock'], ['bajos', 'Más bajos'], ['voces', 'Voces'], ['calido', 'Cálido'], ['plano', 'Plano']]],
  ['vu', 'Vúmetro', [['azul', 'Azul'], ['noche', 'Noche'], ['crema', 'Crema'], ['deck90', 'Deck 90'], ['led', 'LED'],
    ['deckfull', 'Cassette'], ['deckreel', 'Reel'], ['deckclear', 'Clear']]],
  ['espectro', 'Espectro', [['fl', 'FL verde'], ['showroom', 'Showroom'], ['analizador', 'Analizador']]],
  ['sens', 'Sensibilidad', [['suave', 'Suave'], ['normal', 'Normal'], ['intensa', 'Intensa'], ['maxima', 'Máxima']]],
  ['vel', 'Aguja', [['lenta', 'Lenta'], ['normal', 'Normal'], ['rapida', 'Rápida']]],
  ['franja', 'Vúmetros', [['si', 'Mostrar'], ['no', 'Ocultar']]],
  ['rotar', 'Shuffle', [['no', 'No'], ['1', "Cada 1'"], ['2', "Cada 2'"], ['5', "Cada 5'"]]],
  ['mezcla_vu', 'Entran (VU)', null, 'vu'],
  ['mezcla_esp', 'Entran (espectro)', null, 'espectro'],
  ['modo', 'Modo de pantalla', [['clasico', 'Clásico'], ['rack', 'Rack (equipo a la derecha)']]],
  ['diseno', 'Forma de pantalla', [['auto', 'Automática'], ['tv', 'Tele'], ['barra', 'Barra'], ['compacto', 'Compacta 7"'], ['mini', 'Mini 3,5"']]],
  ['acento', 'Color', null],
  ['letra', 'Letra (karaoke)', [['si', 'Sí'], ['no', 'No']]],
  ['reposo', 'Reloj con clima (sin música)', [['1', 'Al minuto'], ['5', 'A los 5 min'], ['10', 'A los 10 min'], ['no', 'Nunca solo']]],
  ['reposo_estilo', 'Estilo del reloj', [['cielo', 'Cielo'], ['flip', 'Flip'], ['hifi', 'Hi-Fi'], ['simple', 'Simple']]],
  ['siguiente', 'Tema siguiente', [['si', 'Mostrar'], ['no', 'Ocultar']]],
  ['reloj', 'Reloj', [['24', '24 h'], ['12', '12 h'], ['seg', 'Con segundos']]],
  ['iconos', 'Íconos clima', [['color', 'Color'], ['linea', 'Línea'], ['mono', 'Mono']]],
  ['fondo', 'Fondo panel', [['normal', 'Normal'], ['solido', 'Sólido'], ['claro', 'Transparente']]],
  ['tamano', 'Tamaño panel', [['chico', 'Chico'], ['normal', 'Normal'], ['grande', 'Grande']]],
  ['disposicion', 'Panel', [['horizontal', 'Horizontal'], ['vertical', 'Vertical']]],
  ['monitor', 'Monitor sistema', [['si', 'Mostrar'], ['no', 'Ocultar']]],
  ['fps', 'Contador de fps', [['si', 'Mostrar'], ['no', 'Ocultar']]],
  ['fuente', 'Fuente', [['logo', 'Logo + nombre'], ['sololog', 'Solo logo'], ['nombre', 'Solo nombre']]],
];
const SECCIONES = [
  ['sonido', 'Sonido', ['eq', 'eqcurva']],
  ['vumetros', 'Vúmetros', ['franja', 'vu', 'espectro', 'sens', 'vel', 'rotar', 'mezcla_vu', 'mezcla_esp']],
  ['pantalla', 'Pantalla', ['modo', 'diseno', 'acento', 'letra', 'siguiente', 'fuente', 'reposo', 'reposo_estilo']],
  ['panel', 'Panel de arriba', ['disposicion', 'tamano', 'fondo', 'reloj', 'iconos', 'monitor', 'fps']],
  ['sistema', 'Sistema', []],
];
let seccion = 'sonido';
function filaOpcion(o) {
  const k = o[0], act = k === 'franja' ? (pr.franja ? 'si' : 'no') : k === 'eq' ? (pr.eq ? 'si' : 'no') : pr[k];
  const multi = !!o[3];
  if (multi && pr.rotar === 'no') return '';
  const ops = multi ? OPCIONES.find((x) => x[0] === o[3])[2]
    : o[2] || Object.keys(ACENTOS).map((c) => [c, `<i class="mu" style="background:${ACENTOS[c][0]}"></i>`]);
  let h = `<div class="op"><span>${o[1]}${!KIOSCO && (k === 'modo' || k === 'diseno') ? ' <small class="de-tele">(la tele)</small>' : ''}</span>`;
  for (const v of ops) {
    const encendido = multi ? (pr[k] || []).includes(v[0]) : v[0] === (act ?? (k === 'modo' ? 'clasico' : act));
    h += `<button class="btn${multi ? ' chk' : ''}${encendido ? ' on' : ''}" data-a="pref" data-k="${k}" data-m="${v[0]}">${v[1]}</button>`;
  }
  return `${h}</div>`;
}
// diseño propio de este aparato (tablet / celular / PC); la tele no cambia
const APARATO = [['', 'Automático'], ['compacto', 'Compacto táctil'], ['tv-clasico', 'Grande clásico'], ['tv-rack', 'Rack de equipo']];
function filaAparato() {
  const act = !aparato.diseno ? '' : aparato.diseno === 'tv' ? `tv-${aparato.modo || 'clasico'}` : aparato.diseno;
  return `<div class="op aparato"><span>En este aparato</span>${APARATO.map(([v, n]) => `<button class="btn${v === act ? ' on' : ''}" data-a="aparato" data-m="${v}">${n}</button>`).join('')}</div>` +
    '<div class="nota">Solo cambia esta tablet, celular o PC. La tele sigue igual.</div>';
}
function popAjustes() {
  let h = `<div class="aj-cab"><h3>Ajustes</h3>${MARCA}</div><div class="aj"><nav class="aj-sec">`;
  for (const [id, nom] of SECCIONES) h += `<button class="btn${id === seccion ? ' on' : ''}" data-a="sec" data-m="${id}">${nom}</button>`;
  h += '</nav><div class="aj-op">';
  const sec = SECCIONES.find((x) => x[0] === seccion);
  if (seccion === 'pantalla' && !KIOSCO) h += filaAparato();
  for (const k of sec[2]) { const o = OPCIONES.find((x) => x[0] === k); if (o) h += filaOpcion(o); }
  if (seccion === 'sistema') {
    h += bloqueQR();
    h += filaSpotless();
    h += filaTeleClave();
    h += `<div class="op"><span>Pantalla de la tele</span><button class="btn${tele !== 'apagada' ? ' on' : ''}" data-a="tele" data-m="prender">Prendida</button>` +
      `<button class="btn${tele === 'apagada' ? ' on' : ''}" data-a="tele" data-m="apagar">Apagada (usar solo la tablet)</button></div>`;
    h += `<div class="op"><span>Ir a Volumio</span>${botonesIr()}</div>`;
    h += '<div class="op"><span>Pantalla</span><button class="btn on" data-a="pantalla" data-m="nueva">Deck 90</button>' +
      '<button class="btn" data-a="pantalla" data-m="np">Volver a Now Playing</button></div>';
    h += `<div class="op"><span>Versión</span><span class="aj-ver">${esc(versionPantalla)}</span></div>`;
  }
  return `${h}</div></div><div class="pista">◀ ▶ entre secciones y opciones · OK elige · Atrás cierra. Los cambios se guardan solos.</div>`;
}

export const MARCA = '<span class="marca"><svg viewBox="0 0 30 20"><rect x="1" y="1" width="28" height="18" rx="3" fill="none" stroke="var(--ac)" stroke-width="1.6"/><circle cx="10" cy="9" r="3" fill="none" stroke="#c8ccd2" stroke-width="1.4"/><circle cx="20" cy="9" r="3" fill="none" stroke="#c8ccd2" stroke-width="1.4"/><path d="M7 19l2-4h12l2 4" fill="none" stroke="var(--ac)" stroke-width="1.4"/></svg><span class="d">DECK</span><span class="n">90</span></span>';
// ---------- Deck 90 en tablet / celular ----------
let tele = null, urlRemota = '';
let spot = { instalado: false, abierto: false };
let teleClave = null;
function leerTele() { api('/kiosco').then((j) => { tele = j.tele; urlRemota = j.url; refrescar(); }).catch(() => {});
  api('/spotless').then((j) => { spot = j; refrescar(); }).catch(() => {});
  api('/tele-clave').then((j) => { teleClave = j.tiene; refrescar(); }).catch(() => {}); }
const filaSpotless = () => !spot.instalado ? '' : `<div class="op"><span>Spotless</span>` +
  (spot.abierto ? (spot.visible ? `<button class="btn" data-a="spotless" data-m="esconder">Ver en Deck 90 (sigue sonando)</button>` : `<button class="btn" data-a="spotless" data-m="abrir">Mostrar Spotless</button>`) + `<button class="btn" data-a="spotless" data-m="cerrar">Cerrar Spotless</button>`
               : `<button class="btn" data-a="spotless" data-m="abrir">Abrir Spotless en la tele</button>`) +
  `<span class="nota">reproductor de Spotify de Nico (Premium)</span></div>`;
const filaTeleClave = () => teleClave === null ? '' :
  `<div class="op tclave"><span>Tele remota<small>manejar la tele desde la PC</small></span>` +
  (teleClave ? `<input type="password" id="tc-actual" placeholder="clave actual" autocomplete="current-password">` : '') +
  `<input type="password" id="tc-nueva" placeholder="${teleClave ? 'clave nueva (vacía = quitar)' : 'clave nueva (4 a 8)'}" maxlength="8" autocomplete="new-password">` +
  `<button class="btn" data-a="teleclave">${teleClave ? 'Cambiar' : 'Poner clave'}</button>` +
  `<span class="nota" id="tc-msj">${teleClave ? 'tiene clave' : 'SIN CLAVE: cualquiera en tu WiFi puede manejarla'}</span></div>`;
const bloqueQR = () => `<div class="qr"><img src="/qr" alt="QR"><div><b>Deck 90 en la tablet o el celular</b>` +
  `<span>Escaneá el código con la cámara (mismo WiFi que el equipo) o escribí:</span><code>${esc(urlRemota || '…')}</code>` +
  '<small>Para que quede como una app a pantalla completa: en el navegador de la tablet, menú → <b>Agregar a pantalla de inicio</b>.</small></div></div>';

// ---------- ir a Volumio (biblioteca, cola, configuración) y volver ----------
const DESTINOS = [['/browse', 'Biblioteca'], ['/queue', 'Cola'], ['/settings', 'Configuración'],
  ['/plugin/audio_interface-alsa_controller', 'Reproducción y volumen'], ['/plugin-manager', 'Complementos']];
const botonesIr = () => DESTINOS.map(([u, t]) => `<button class="btn" data-a="ir" data-m="${u}">${t}</button>`).join('');
function popSalir() {
  return '<h3>Ir a Volumio ' + MARCA + '</h3>' +
    `<div class="fila">${botonesIr()}</div>` +
    (spot.instalado ? `<div class="bloque">${filaSpotless()}</div>` : '') +
    `<div class="bloque">${bloqueQR()}</div>` +
    '<div class="bloque"><div class="fila"><button class="btn on" data-a="quedarme">Quedarme acá</button></div>' +
    '<div class="pista">Para volver a Deck 90 desde Volumio: botón <b>Home</b> del control o <b>PS</b> del joystick ' +
    '(o Volver hasta salir de la biblioteca).</div></div>';
}

// ---------- abrir / cerrar ----------
const ARMAR = { accesos: popAccesos, salir: popSalir, clima: popClima, formato: popFormato, volumen: popVolumen, sistema: popSistema, ajustes: popAjustes, monitor: popMonitor };
const claveDe = (b) => (b.dataset.a || '') + (b.dataset.k || '') + (b.dataset.m || '');
function ubicarPop() {
  if (pr.disposicion === 'vertical') {
    const r = panel.getBoundingClientRect();
    pop.style.top = `${Math.round(r.top)}px`; pop.style.right = `${Math.round(innerWidth - r.left + 14)}px`;
  } else {
    pop.style.top = `${Math.round(panel.getBoundingClientRect().bottom + 12)}px`; pop.style.right = '40px';
  }
}
export function refrescar() {
  if (!abierta) return;
  const f = document.activeElement;              // no se redibuja con un campo de texto en uso
  if (f && f.tagName === 'INPUT' && f.type !== 'range' && pop.contains(f)) return;
  const foco = document.activeElement, clave = foco && pop.contains(foco) ? claveDe(foco) : null;
  pop.innerHTML = ARMAR[abierta]();
  if (clave !== null) {
    const b = [...pop.querySelectorAll('.btn')].find((x) => claveDe(x) === clave);
    if (b) b.focus({ preventScroll: false });
  }
}
export function abrir(p) {
  if (abierta === p) { cerrar(true); return; }
  abierta = p;
  for (const s of panel.querySelectorAll('.sec')) s.classList.toggle('abierta', s.dataset.p === p);
  if (p === 'sistema' || p === 'monitor') leerSis();
  if (p === 'clima') leerClima();
  if (p === 'formato') leerCalidad();
  if (p === 'ajustes' || p === 'salir') leerTele();
  if (p === 'accesos') leerAccesos();
  pop.classList.toggle('completo', p === 'ajustes' || p === 'accesos');
  refrescar(); ubicarPop();
  pop.classList.add('ver'); pop.scrollTop = 0;
  const b = pop.querySelector('.rl-b.si') || pop.querySelector('.btn.on') || pop.querySelector('.btn');   // en el reloj: arriba, en el estilo elegido
  if (b) b.focus();
}
export function cerrar(enfocar) {
  if (!abierta) return;
  const sec = panel.querySelector(`.sec[data-p="${abierta}"]`);
  abierta = null; pop.classList.remove('ver'); pop.innerHTML = '';
  for (const s of panel.querySelectorAll('.sec')) s.classList.remove('abierta');
  if (enfocar) (sec || $('b-play')).focus();
}

async function clicPop(b) {
  const a = b.dataset.a;
  if (a === 'vol-' || a === 'vol+') acciones.volumen(a === 'vol+' ? '+' : '-');
  else if (a === 'mute') acciones.silencio();
  else if (a === 'sec') { b.focus(); seccion = b.dataset.m; refrescar(); }
  else if (a === 'tele') {
    const m = b.dataset.m;
    if (m === 'apagar' && confirmar !== 'tele') { confirmar = 'tele'; b.textContent = '¿Seguro? OK otra vez'; setTimeout(() => { confirmar = null; refrescar(); }, 6000); return; }
    confirmar = null; b.textContent = m === 'apagar' ? 'Apagando…' : 'Prendiendo…';
    api(`/kiosco?accion=${m}`, 45000).then((j) => { tele = j.tele; refrescar(); }).catch(() => {});
  }
  else if (a === 'acc') usarAcceso(b);
  else if (a === 'reposo') { if (b.dataset.m) setPref('reposo_estilo', b.dataset.m); cerrar(false); setTimeout(() => entrarReposo(true), 150); }
  else if (a === 'teleclave') {
    const act = (document.getElementById('tc-actual') || {}).value || '';
    const nue = (document.getElementById('tc-nueva') || {}).value || '';
    const msj = document.getElementById('tc-msj');
    if (msj) msj.textContent = 'Guardando…';
    fetch('/tele-clave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actual: act, nueva: nue }) })
      .then((r) => r.json()).then((j) => {
        if (j.ok) { teleClave = j.tiene; refrescar(); aviso(j.tiene ? 'Tele remota con clave' : 'Tele remota sin clave', j.tiene ? 'La PC la va a pedir al conectarse' : '', 3000); }
        else if (msj) msj.textContent = j.error || 'No se pudo';
      }).catch(() => { if (msj) msj.textContent = 'No se pudo'; });
  }
  else if (a === 'spotless') {
    b.textContent = { abrir: 'Abriendo…', cerrar: 'Cerrando…', esconder: 'Escondiendo…' }[b.dataset.m] || '…';
    api(`/spotless?accion=${b.dataset.m}`, 35000).then((j) => { spot = j; refrescar(); }).catch(() => {});
  }
  else if (a === 'fav') favorito();
  else if (a === 'ir') location.href = `${VOLUMIO}${b.dataset.m}`;
  else if (a === 'quedarme') cerrar(false);
  else if (a === 'pantalla' && b.dataset.m === 'np') {
    if (confirmar !== 'np') { confirmar = 'np'; b.textContent = '¿Seguro? OK otra vez'; setTimeout(() => { confirmar = null; refrescar(); }, 6000); return; }
    b.textContent = 'Cambiando…'; api('/pantalla-modo?v=np').catch(() => {});
  }
  else if (a === 'dormir') {
    try { sis = await api(`/dormir?min=${b.dataset.m}`); } catch (e) { /* nada */ }
    reloj(); refrescar();
  } else if (a === 'aparato') {
    const m = b.dataset.m;
    setAparato(m === '' ? {} : m === 'compacto' ? { diseno: 'compacto' } : { diseno: 'tv', modo: m.split('-')[1] });
    refrescar();
  } else if (a === 'pref') {
    const k = b.dataset.k, v = b.dataset.m;
    const p = setPref(k, v); refrescar();
    await p; refrescar();
    if (k === 'eq' || k === 'eqcurva' || k === 'fuente') setTimeout(leerCalidad, k === 'eq' ? 7000 : 600);
  }
}

export function iniciarPanel() {
  panel.addEventListener('click', (e) => { const s = e.target.closest('.sec'); if (s) abrir(s.dataset.p); });
  pop.addEventListener('click', (e) => { const b = e.target.closest('.btn'); if (b) clicPop(b); });
  pop.addEventListener('change', (e) => { if (e.target.dataset.a === 'volrango') acciones.volumen(Number(e.target.value)); });
  // en Ajustes, pararse sobre una sección ya muestra sus opciones (como en una tele)
  pop.addEventListener('focusin', (e) => { const b = e.target.closest('[data-a=sec]'); if (b && b.dataset.m !== seccion) { seccion = b.dataset.m; refrescar(); } });
  document.addEventListener('pointerdown', (e) => {          // mouse / táctil: tocar afuera cierra
    if (abierta && !panel.contains(e.target) && !pop.contains(e.target)) cerrar(false);
  }, true);
  on('estado', () => { pintarVolumen(); if (abierta === 'volumen' || abierta === 'formato') refrescar(); });
  onPrefs(() => { reloj(); pintarClima(); pintarMon(); leerCalidad(); ubicarPop(); if (abierta === 'ajustes') refrescar(); });
  setInterval(reloj, 1000);
  setInterval(() => { if (pr.monitor !== 'no' || abierta === 'sistema') leerSis(); else pintarMon(); }, 3000);
  setInterval(leerCalidad, 4000);
  setInterval(leerClima, 600000);
  reloj(); leerSis(); leerCalidad(); leerClima();
}
