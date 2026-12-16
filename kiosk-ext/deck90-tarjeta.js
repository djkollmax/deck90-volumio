// Deck 90: mosaico propio en la portada de la Biblioteca de Volumio (como un complemento más) para volver a la
// pantalla Deck 90 con mouse, táctil, control o joystick. Lo agrega la extensión del kiosco.
(function () {
  if (location.port !== '3000' && location.port !== '') return;
  var DESTINO = 'http://' + (location.hostname || 'localhost') + ':8766/pantalla/' + (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '?kiosk=1' : '');
  var ICONO = 'http://' + (location.hostname || 'localhost') + ':8766/pantalla/iconos/deck90.svg';
  function ir() { location.href = DESTINO; }
  function poner() {
    var cards = document.querySelectorAll('.music-card__wrapper');
    if (!cards.length || document.getElementById('deck90-tarjeta')) return;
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
  }
  var pend = false;
  new MutationObserver(function () {
    if (pend) return; pend = true;
    setTimeout(function () { pend = false; poner(); }, 120);
  }).observe(document.documentElement, { childList: true, subtree: true });
  poner();
})();
