// Control remoto / joystick en la Biblioteca de Volumio (puerto 3000) - Damian + Claude
// - Todo lo clickeable se puede enfocar (las filas y mosaicos eran <div onclick> sin foco).
// - Los botoncitos internos (play rapido, "...", favorito) no se enfocan: asi OK ENTRA a la carpeta.
// - Flechas: navegacion propia por cercania en pantalla (la de Chromium se trababa en los mosaicos).
// - OK/Enter sobre un elemento que no es boton ni link = clic.
(function () {
  if (location.port !== '3000' && location.port !== '') return;
  var INTERNOS = '.item__play, .item__play *, .item__actions, .item__actions *, .item__favorite, .item__favorite *';
  var CLICK = '[onclick],[ng-click],[data-ng-click],[ui-sref]';

  function nativo(el) { return /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable; }

  function preparar() {
    var c = document.querySelectorAll(CLICK);
    for (var i = 0; i < c.length; i++) {
      var el = c[i];
      if (el.matches(INTERNOS)) { el.tabIndex = -1; continue; }
      if (!nativo(el) && el.tabIndex < 0) el.tabIndex = 0;
    }
    var b = document.querySelectorAll(INTERNOS);
    for (var j = 0; j < b.length; j++) b[j].tabIndex = -1;
  }
  var pend = false;
  new MutationObserver(function () {
    if (pend) return; pend = true;
    requestAnimationFrame(function () { pend = false; preparar(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  preparar();

  function visible(el) {
    if (!el.getClientRects().length && el.tagName !== 'BODY') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity || '1') > 0.05;
  }
  // desplegable de opciones de Volumio (ui-select) abierto: moverse solo entre sus opciones
  function desplegable() {
    var d = document.querySelector('.ui-select-container.open .ui-select-choices');
    return d && visible(d) ? d : null;
  }
  function candidatos() {
    var dd = desplegable();
    if (dd) {
      var rows = [].slice.call(dd.querySelectorAll('.ui-select-choices-row')).filter(visible);
      rows.forEach(function (r) { if (r.tabIndex < 0) r.tabIndex = 0; });
      if (rows.length) return rows;
    }
    var l = document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]');
    var out = [];
    for (var i = 0; i < l.length; i++) {
      var e = l[i];
      if (e.tabIndex < 0 || e.disabled || !visible(e)) continue;
      if (e.closest('#toast-container, .toast')) continue;      // avisos emergentes (scrobble, etc.)
      out.push(e);
    }
    // menú lateral (hamburguesa) abierto: solo sus opciones y el botón que lo cierra
    var ml = menuLateral();
    if (ml.length) return ml.concat(document.querySelector('button[ng-click="sideMenu.toggleMenu()"]') || []).filter(visible);
    // si hay un modal/menu abierto, quedarse adentro de el
    var modal = document.querySelector('.modal.in, .modal.show, .dropdown-menu:not(.ng-hide)[style*="block"], .modal-dialog');
    if (modal && visible(modal)) out = out.filter(function (e) { return modal.contains(e); });
    return out;
  }
  function menuLateral() {
    return [].slice.call(document.querySelectorAll('[ng-click^="sideMenu.itemClick"]')).filter(function (e) {
      return e.getClientRects().length && e.getBoundingClientRect().width > 4; });
  }
  // al abrir el menú hamburguesa, el foco entra a su primera opción
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('button[ng-click="sideMenu.toggleMenu()"]')) return;
    setTimeout(function () { var m = menuLateral(); if (m.length) m[0].focus(); }, 450);
  }, true);
  function primerContenido() {
    var l = document.querySelectorAll('.music-item, .music-card, .list-item');
    for (var i = 0; i < l.length; i++) if (visible(l[i]) && l[i].tabIndex >= 0) return l[i];
    return null;
  }
  function reenfocar() {
    var n = 0;
    setTimeout(function otra() {
      var a = document.activeElement;
      if (a && a !== document.body && visible(a) && document.contains(a)) return;
      var p = primerContenido();
      if (p) { p.focus({ preventScroll: true }); p.scrollIntoView({ block: 'nearest' }); return; }
      if (++n < 12) setTimeout(otra, 400);
    }, 700);
  }
  function centro(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  function mover(dir) {
    var act = document.activeElement;
    var cands = candidatos();
    if (!cands.length) return false;
    var dd = desplegable();
    if (dd && cands.indexOf(act) < 0) {
      var cont = dd.closest('.ui-select-container'), m = cont && cont.querySelector('.ui-select-match');
      var actual = m ? (m.innerText || '').trim() : '';
      var sel = cands.filter(function (r) { var tx = (r.innerText || '').trim(); return tx && actual.indexOf(tx) >= 0; })[0] || dd.querySelector('.ui-select-choices-row.active') || cands[0];
      sel.focus({ preventScroll: true }); sel.scrollIntoView({ block: 'nearest' }); return true;
    }
    if (!act || act === document.body || cands.indexOf(act) < 0 && !visible(act)) {
      // primero lo del medio de la pantalla (no la barra de reproduccion de abajo)
      var pri = primerContenido() || cands.filter(function (e) { return e.getBoundingClientRect().top < innerHeight * 0.82; })[0] || cands[0];
      pri.focus(); pri.scrollIntoView({ block: 'nearest' }); return true;
    }
    var ra = act.getBoundingClientRect(), ca = centro(ra);
    var mejor = null, pmejor = Infinity;
    for (var i = 0; i < cands.length; i++) {
      var e = cands[i];
      if (e === act || act.contains(e) || e.contains(act)) continue;
      var r = e.getBoundingClientRect(), c = centro(r);
      var dx = c.x - ca.x, dy = c.y - ca.y, prim, sec;
      if (dir === 'down')  { if (r.top < ra.bottom - 4 && dy <= 8) continue; prim = dy; sec = Math.abs(dx); }
      if (dir === 'up')    { if (r.bottom > ra.top + 4 && dy >= -8) continue; prim = -dy; sec = Math.abs(dx); }
      if (dir === 'right') { if (r.left < ra.right - 4 && dx <= 8) continue; prim = dx; sec = Math.abs(dy); }
      if (dir === 'left')  { if (r.right > ra.left + 4 && dx >= -8) continue; prim = -dx; sec = Math.abs(dy); }
      if (prim <= 0) continue;
      // arriba/abajo: la fila mas cercana y ahi el mas cercano en horizontal.
      // izquierda/derecha: primero la misma fila (antes saltaba a la barra de abajo o a la de arriba).
      var mismaFila = r.top < ra.bottom - 2 && r.bottom > ra.top + 2;
      var p = (dir === 'up' || dir === 'down') ? Math.round(prim / 24) * 100000 + sec : (mismaFila ? 0 : 1000000) + prim + sec * 2.5;
      if (p < pmejor) { pmejor = p; mejor = e; }
    }
    if (mejor && (dir === 'left' || dir === 'right') && pmejor >= 1000000) mejor = null;
    if (mejor) {
      mejor.focus({ preventScroll: true });
      mejor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    }
    return false;
  }

  document.addEventListener('keydown', function (e) {
    var dirs = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' };
    var t = document.activeElement;
    var escribiendo = t && (t.tagName === 'INPUT' && /text|search|password|email|number/.test(t.type || 'text') || t.tagName === 'TEXTAREA');
    if (dirs[e.key] && !e.altKey && !e.ctrlKey) {
      if (escribiendo && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      e.preventDefault(); e.stopPropagation();
      mover(dirs[e.key]);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && t && t !== document.body && !nativo(t)) {
      e.preventDefault(); e.stopPropagation();
      var cont = t.classList.contains('ui-select-choices-row') && t.closest('.ui-select-container');
      t.click();
      if (cont) {   // eligio una opcion: el foco vuelve a ese mismo campo
        setTimeout(function () { var b = cont.querySelector('span.btn') || cont.querySelector('.ui-select-match'); if (b) { b.tabIndex = 0; b.focus(); } }, 150);
        return;
      }
      reenfocar();
      return;
    }
    if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) reenfocar();
  }, true);

  // Al cambiar de carpeta, foco en el primer elemento del contenido
  var ultima = location.href;
  setInterval(function () {
    if (location.href === ultima) return;
    ultima = location.href;
    // la carpeta puede tardar en cargar (Tidal, Jellyfin...): reintenta hasta 6 s
    var intentos = 0;
    (function enfocarCarpeta() {
      var a = document.activeElement;
      if (a && a !== document.body && visible(a) && document.contains(a) && !/backButton|gridButton/.test(a.className)) return;
      var l = document.querySelectorAll('.music-item, .music-card, .list-item'), p = null;
      for (var i = 0; i < l.length; i++) if (visible(l[i])) { p = l[i]; break; }
      if (p) { if (p.tabIndex < 0) p.tabIndex = 0; p.focus({ preventScroll: true }); p.scrollIntoView({ block: 'nearest' }); return; }
      if (++intentos < 15) setTimeout(enfocarCarpeta, 400);
    })();
  }, 300);
})();
