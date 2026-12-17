// Deck 90: mosaico propio en la portada de la Biblioteca de Volumio (como un complemento más) para volver a la
// pantalla Deck 90 con mouse, táctil, control o joystick. Lo agrega la extensión del kiosco.
(function () {
  if (location.port !== '3000' && location.port !== '') return;
  var DESTINO = 'http://' + (location.hostname || 'localhost') + ':8766/pantalla/' + (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '?kiosk=1' : '');
  var ICONO = 'http://' + (location.hostname || 'localhost') + ':8766/pantalla/iconos/deck90.svg';
  function ir() { location.href = DESTINO; }
  function poner() {
    var cards = document.querySelectorAll('.music-card__wrapper');
    if (!cards.length) return;
    var yaD = document.getElementById('deck90-tarjeta');
    if (yaD) { if (!document.getElementById('spotless-tarjeta') && location.pathname.indexOf('/browse') === 0 && !document.querySelector('.music-item')) ponerSpotless(cards[0], yaD); return; }
    var base = cards[0];
    if (!base.querySelector('.music-card') || location.pathname.indexOf('/browse') !== 0) return;
    // solo en la portada (mosaicos de fuentes, sin lista de temas)
    if (document.querySelector('.music-item')) return;
    var w = base.cloneNode(true);
    w.id = 'deck90-tarjeta';
    [].forEach.call(w.querySelectorAll('[ng-click],[data-ng-click],[onclick]'), function (e) { e.removeAttribute('ng-click'); e.removeAttribute('data-ng-click'); e.removeAttribute('onclick'); });
    var img = w.querySelector('img'); if (img) { img.removeAttribute('ng-src'); img.src = ICONO; img.style.objectFit = 'cover'; img.style.background = '#111'; }
    var lab = w.querySelector('.music-card__label'); if (lab) lab.textContent = 'Deck 90';
    var meta = w.querySelector('.music-card__meta'); if (meta) meta.textContent = 'Pantalla de reproducción';
    var g = w.querySelector('.meta__genre'); if (g) g.textContent = '';
    var c = w.querySelector('.music-card') || w;
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); ir(); }, true);
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); ir(); } }, true);
    base.parentElement.insertBefore(w, base);
    ponerSpotless(base, w);
  }
  // Mosaico "Spotless" (solo si esta instalado: el icono existe). Abre Spotless en la tele.
  var SP_ICONO = 'http://' + (location.hostname || 'localhost') + ':8766/pantalla/iconos/spotless.png';
  var SP_ABRIR = 'http://' + (location.hostname || 'localhost') + ':8766/spotless?accion=abrir';
  var spHay = null;
  function ponerSpotless(base, despuesDe) {
    if (document.getElementById('spotless-tarjeta')) return;
    if (spHay === false) return;
    if (spHay === null) {
      var prueba = new Image();
      prueba.onload = function () { spHay = true; poner(); };
      prueba.onerror = function () { spHay = false; };
      prueba.src = SP_ICONO + '?p=' + Date.now(); spHay = 'probando'; return;
    }
    if (spHay !== true) return;
    var w = base.cloneNode(true);
    w.id = 'spotless-tarjeta';
    [].forEach.call(w.querySelectorAll('[ng-click],[data-ng-click],[onclick]'), function (e) { e.removeAttribute('ng-click'); e.removeAttribute('data-ng-click'); e.removeAttribute('onclick'); });
    var img = w.querySelector('img'); if (img) { img.removeAttribute('ng-src'); img.src = SP_ICONO; img.style.objectFit = 'contain'; img.style.background = '#111'; }
    var lab = w.querySelector('.music-card__label'); if (lab) lab.textContent = 'Spotless';
    var meta = w.querySelector('.music-card__meta'); if (meta) meta.textContent = 'Spotify de Nico · se abre en la tele';
    var g = w.querySelector('.meta__genre'); if (g) g.textContent = '';
    var c = w.querySelector('.music-card') || w;
    c.tabIndex = 0; c.setAttribute('role', 'button');
    function abrir(e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      if (lab) lab.textContent = 'Abriendo Spotless…';
      fetch(SP_ABRIR, { mode: 'no-cors', cache: 'no-store' }).catch(function () {})
        .then(function () { setTimeout(function () { if (lab) lab.textContent = 'Spotless'; }, 4000); });
    }
    c.addEventListener('click', abrir, true);
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') abrir(e); }, true);
    despuesDe.parentElement.insertBefore(w, despuesDe.nextSibling);
  }
  var pend = false;
  new MutationObserver(function () {
    if (pend) return; pend = true;
    setTimeout(function () { pend = false; poner(); }, 120);
  }).observe(document.documentElement, { childList: true, subtree: true });
  poner();
})();
