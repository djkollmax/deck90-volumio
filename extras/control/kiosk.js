// Control del kiosk (Chromium con --remote-debugging-port=9222)
// node kiosk.js url        -> muestra la URL actual
// node kiosk.js np         -> pantalla Reproduciendo (Now Playing)
// node kiosk.js lib        -> Biblioteca de Volumio
// node kiosk.js alternar   -> Reproduciendo <-> Biblioteca
// node kiosk.js atras      -> en la Biblioteca sube una carpeta (boton "atras" de Volumio);
//                             en la raiz vuelve a Reproduciendo; en Reproduciendo imprime "np"
const http = require('http');
const WebSocket = require('/volumio/node_modules/ws');
const LIB = 'http://localhost:3000/browse';
let NP = 'http://localhost:4004/';
try { const pl = JSON.parse(require('fs').readFileSync('/data/configuration/plugins.json'));
  if (!(((pl.user_interface || {}).now_playing || {}).enabled || {}).value) NP = 'http://localhost:3000/playback'; } catch (e) {}
try { if (JSON.parse(require('fs').readFileSync('/data/configuration/user_interface/vu_fl/pantalla.json')).modo === 'nueva')
  NP = 'http://localhost:8766/pantalla/?kiosk=1'; } catch (e) {}
const esPantalla = u => u.includes(':4004') || u.includes(':8766/pantalla');
const fin = (m, c = 0) => { if (m) console.log(m); process.exit(c); };

const ATRAS = `(() => {
  if (location.port === '4004' || location.pathname.indexOf('/pantalla') === 0) return 'np';
  // menú lateral (hamburguesa) abierto: Atrás lo cierra
  const ml = [...document.querySelectorAll('[ng-click^="sideMenu.itemClick"]')].some(e => e.getClientRects().length && e.getBoundingClientRect().width > 4);
  if (ml) { const hb = document.querySelector('button[ng-click="sideMenu.toggleMenu()"]'); if (hb) { hb.click(); hb.focus(); } return 'cerrado'; }
  // primero cierra lo que este abierto: desplegable de opciones o ventana emergente
  const us = document.querySelector('.ui-select-container.open');
  if (us && window.angular) {
    try { const c = angular.element(us).controller('uiSelect'); angular.element(us).scope().$apply(() => c.close()); } catch (e) {}
    const f = (us.querySelector('span.btn') || us.querySelector('.ui-select-toggle, .ui-select-match')); if (f) { f.tabIndex = 0; f.focus(); }
    return 'cerrado';
  }
  const md = [...document.querySelectorAll('.modal.in, .modal.show')].find(e => e.offsetParent || e.getClientRects().length);
  if (md) {
    const x = md.querySelector('button.close, [data-dismiss=modal], .modal-footer button.btn-default, .modal-footer button');
    if (x) { x.click(); return 'cerrado'; }
  }
  const enfocar = () => setTimeout(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.offsetParent) return;
    const p = [...document.querySelectorAll('.music-item, .music-card')].find(e => e.offsetParent);
    if (p) { p.tabIndex = 0; p.focus(); p.scrollIntoView({block: 'nearest'}); }
  }, 900);
  if (location.pathname.indexOf('/browse') === 0) {
    const s = window.angular && angular.element('#browse-page').scope();
    const b = s && s.browse;
    const h = (b && b.historyUri) || [];
    const hs = (b && b.browseService && b.browseService.historyUri) || [];
    const btn = document.querySelector('button.backButton');
    const vis = sel => [...document.querySelectorAll(sel)].some(e => e.offsetParent);
    const enRaiz = vis('.music-card') && !vis('.music-item') && !(h.length || hs.length);
    if (!enRaiz && btn) { btn.click(); enfocar(); return 'atras'; }
    return 'raiz';
  }
  history.back(); enfocar(); return 'atras';
})()`;

function enviar(p, msg, cb) {
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  ws.on('open', () => ws.send(JSON.stringify(Object.assign({ id: 1 }, msg))));
  ws.on('message', m => { const r = JSON.parse(m); if (r.id === 1) { ws.close(); cb(r.result); } });
}
const navegar = (p, url) => enviar(p, { method: 'Page.navigate', params: { url } }, () => fin(url));

http.get('http://127.0.0.1:9222/json', res => {
  let b = ''; res.on('data', d => b += d); res.on('end', () => {
    const p = JSON.parse(b).find(x => x.type === 'page');
    if (!p) fin('sin pagina', 2);
    const cmd = process.argv[2] || 'url';
    const enNP = esPantalla(p.url);
    if (cmd === 'url') fin(p.url);
    else if (cmd === 'np') navegar(p, NP);
    else if (cmd === 'lib') navegar(p, LIB);
    else if (cmd === 'alternar') navegar(p, enNP ? LIB : NP);
    else if (cmd === 'sistema') {
      const abrir = `(() => { const g = document.getElementById('vi-gear'); if (!g) return 'sin panel';
        const pop = document.getElementById('vipop');
        if (!(pop && pop.classList.contains('ver') && pop.querySelector('[data-k=sistema]'))) g.click();
        setTimeout(() => { const b = document.querySelector('#vipop [data-k=sistema][data-m=recalbox]') || document.querySelector('#vipop [data-k=sistema]');
          if (b) { b.focus(); b.scrollIntoView({block: 'nearest'}); } }, 900);
        return 'ok'; })()`;
      const ir = () => enviar(p, { method: 'Runtime.evaluate', params: { expression: abrir, returnByValue: true } }, r => fin((r && r.result && r.result.value) || 'ok'));
      if (enNP) ir(); else enviar(p, { method: 'Page.navigate', params: { url: NP } }, () => setTimeout(ir, 3500));
    }
    else if (cmd === 'atras') {
      enviar(p, { method: 'Runtime.evaluate', params: { expression: ATRAS, returnByValue: true } }, r => {
        const v = r && r.result && r.result.value;
        if (v === 'raiz') navegar(p, NP); else fin(v || 'atras');
      });
    } else fin('comando desconocido', 1);
  });
}).on('error', () => fin('sin kiosk', 3));
setTimeout(() => fin('timeout', 4), 6000);
