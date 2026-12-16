#!/bin/bash
# Deck 90 para Volumio - instalador (versión ALFA).
# Uso:   sudo bash install.sh --ciudad "Buenos Aires" --lat -34.60 --lon -58.38
# Probado solo en: Raspberry Pi 5 + Volumio 4.262 + pantalla por HDMI con el complemento "Touch Display".
set -e
[ "$(id -u)" = 0 ] || { echo "Correlo con sudo:  sudo bash install.sh"; exit 1; }
[ -d /volumio ] || { echo "Esto es para un equipo con Volumio."; exit 1; }
AQUI=$(cd "$(dirname "$0")" && pwd)
CIUDAD=""; LAT=""; LON=""
while [ $# -gt 0 ]; do
  case "$1" in
    --ciudad) CIUDAD=$2; shift 2 ;;
    --lat) LAT=$2; shift 2 ;;
    --lon) LON=$2; shift 2 ;;
    *) shift ;;
  esac
done
D=/usr/local/lib/volumio-ctl
CONF=/data/configuration/user_interface/vu_fl
paso() { echo; echo "==> $*"; }

paso "1/7 Servicio de la pantalla (panel-api) y de los vumetros (vu-server)"
mkdir -p "$D" "$CONF" /data/INTERNAL/pantalla /home/volumio/vu-fl
dpkg -s python3-qrcode >/dev/null 2>&1 || apt-get install -y python3-qrcode >/dev/null 2>&1 || echo "   (aviso: no se pudo instalar python3-qrcode; el QR para la tablet no va a aparecer)"
install -m 755 "$AQUI"/server/panel-api.py "$AQUI"/server/vu-server.py "$AQUI"/server/asegurar-kiosk.sh "$AQUI"/server/mpd-reenganche.sh "$D"/
install -m 644 "$AQUI"/server/fav.js "$AQUI"/server/plugin-onoff.js /home/volumio/vu-fl/
install -m 755 "$AQUI"/server/revisar-actualizacion.sh /home/volumio/vu-fl/
install -m 755 "$AQUI"/server/deck90-biblioteca.sh "$D"/
install -m 644 "$AQUI"/kiosk-ext/deck90-tarjeta.js "$D"/
chown -R volumio:volumio /home/volumio/vu-fl /data/INTERNAL/pantalla "$CONF"

paso "2/7 Pantalla Deck 90"
mkdir -p "$D/pantalla"
rsync -a --delete --exclude version.txt "$AQUI"/web/ "$D"/pantalla/
sed "s/if (location.port !== '4004') return;/\/\/ Deck 90/" "$AQUI"/web/js/vumetros-base.js > "$D"/pantalla/js/vumetros.js
for t in vumetros botones contador; do python3 "$AQUI"/tools/adaptar-$t.py "$D"/pantalla/js/vumetros.js; done
date +%Y%m%d-%H%M%S > "$D"/pantalla/version.txt
chmod -R a+rX "$D"/pantalla

paso "3/7 Complemento de Volumio 'Deck 90' (toma de audio para los vumetros)"
P=/data/plugins/user_interface/vu_fl
mkdir -p "$P"; cp -r "$AQUI"/plugin/vu_fl/. "$P"/
if [ ! -f "$P/libpeppyalsa.so" ]; then
  L=$(find /data/plugins -name libpeppyalsa.so 2>/dev/null | grep -v "$P" | head -1)
  if [ -n "$L" ]; then cp "$L" "$P"/; else
    echo "AVISO: falta libpeppyalsa.so. Instala el complemento 'PeppyMeter Basic' desde Volumio (Complementos)"
    echo "       y volve a correr este instalador. Sin eso la pantalla anda pero los vumetros no se mueven."
  fi
fi
chown -R volumio:volumio "$P"
python3 - <<'EOF'
import json
f = '/data/configuration/plugins.json'
d = json.load(open(f))
ui = d.setdefault('user_interface', {})
ui.setdefault('vu_fl', {'enabled': {'type': 'boolean', 'value': True}, 'status': {'type': 'string', 'value': 'STARTED'}})
json.dump(d, open(f, 'w'), indent=2)
EOF

paso "4/7 Servicios del sistema"
cp "$AQUI"/systemd/vu-fl.service "$AQUI"/systemd/volumio-panel-api.service /etc/systemd/system/
mkdir -p /etc/systemd/system/volumio-kiosk.service.d
cp "$AQUI"/systemd/volumio-kiosk.service.d/pantalla.conf /etc/systemd/system/volumio-kiosk.service.d/
systemctl daemon-reload
systemctl enable --now vu-fl.service volumio-panel-api.service

paso "5/7 Kiosco (pantalla de la tele)"
mkdir -p /home/volumio/kiosk-ext
cp "$AQUI"/kiosk-ext/* /home/volumio/kiosk-ext/
chown -R volumio:volumio /home/volumio/kiosk-ext
K=/opt/volumiokiosk.sh
if [ -f "$K" ]; then
  grep -q 'load-extension=/home/volumio/kiosk-ext' "$K" || sed -i 's#^\(\s*/usr/bin/chromium-browser \\\)$#\1\n    --load-extension=/home/volumio/kiosk-ext --disable-features=DisableLoadExtensionCommandLineSwitch \\#' "$K"
  grep -q 'remote-debugging-port=9222' "$K" || sed -i 's#^\(\s*/usr/bin/chromium-browser \\\)$#\1\n    --remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1 \\#' "$K"
else
  echo "AVISO: no encontre /opt/volumiokiosk.sh. Instala y activa el complemento 'Touch Display' de Volumio"
  echo "       para ver Deck 90 en la tele, y volve a correr este instalador."
fi

# mosaico "Deck 90" en la Biblioteca de Volumio para cualquier navegador (tablet, celular, PC)
"$D"/deck90-biblioteca.sh || true

paso "6/7 Lugar del clima"
python3 - "$CIUDAD" "$LAT" "$LON" <<'EOF'
import json, sys
f = '/data/configuration/user_interface/vu_fl/panel.json'
try: d = json.load(open(f))
except Exception: d = {}
ciudad, lat, lon = sys.argv[1:4]
if lat and lon:
    d['lugar'] = {'nombre': ciudad or 'Mi ciudad', 'lat': float(lat), 'lon': float(lon)}
    print('Clima de', d['lugar']['nombre'])
elif 'lugar' not in d:
    print('Sin lugar del clima: volve a correr con --ciudad "..." --lat ... --lon ...')
json.dump(d, open(f, 'w'))
EOF
echo '{"modo": "nueva"}' > "$CONF/pantalla.json"
chown -R volumio:volumio "$CONF"

paso "7/7 Reiniciando Volumio y la pantalla"
systemctl restart volumio
sleep 8
systemctl restart volumio-kiosk 2>/dev/null || true
echo
echo "Listo. Deck 90 deberia aparecer en la tele en unos segundos."
echo "Desde la PC o el celular:  http://$(hostname -I | awk '{print $1}'):8766/pantalla/"
echo "Para volver a la pantalla de antes: sudo bash uninstall.sh"
