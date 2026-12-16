// Guarda en Favoritos de Volumio lo que esta sonando (lo llama panel-api /fav). Imprime JSON.
const s = require('/volumio/node_modules/socket.io-client').connect('http://127.0.0.1:3000');
const fin = (o, c = 0) => { console.log(JSON.stringify(o)); process.exit(c); };
s.on('connect', () => s.emit('getState'));
s.once('pushState', st => {
  if (!st || !st.uri) return fin({ ok: false, error: 'nada sonando' });
  const radio = st.stream === true || ['webradio', 'radio_browser', 'radio_paradise', '80s80s'].includes(st.service) || st.trackType === 'webradio';
  const d = { uri: st.uri, service: st.service, title: radio ? (st.artist && !/^[a-z0-9]{8,}$/i.test(st.artist) ? st.artist : st.title) : st.title,
              artist: st.artist, album: st.album, albumart: st.albumart };
  s.emit(radio ? 'addToRadioFavourites' : 'addToFavourites', d);
  setTimeout(() => fin({ ok: true, titulo: st.title, radio }), 1500);
});
setTimeout(() => fin({ ok: false, error: 'sin respuesta' }, 1), 8000);
