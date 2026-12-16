#!/bin/bash
# Deck 90 - desinstalador (ALFA): devuelve la tele a la pantalla de Volumio (o a Now Playing si está instalado).
set -e
[ "$(id -u)" = 0 ] || { echo "Correlo con sudo:  sudo bash uninstall.sh"; exit 1; }
CONF=/data/configuration/user_interface/vu_fl
echo '{"modo": "np"}' > "$CONF/pantalla.json"          # asegurar-kiosk pone Now Playing o la UI de Volumio
systemctl restart volumio-kiosk 2>/dev/null || true
sleep 3
systemctl disable --now vu-fl.service volumio-panel-api.service 2>/dev/null || true
rm -f /etc/systemd/system/vu-fl.service /etc/systemd/system/volumio-panel-api.service
rm -rf /etc/systemd/system/volumio-kiosk.service.d/pantalla.conf
systemctl daemon-reload
python3 - <<'EOF'
import json
f = '/data/configuration/plugins.json'
d = json.load(open(f))
d.get('user_interface', {}).pop('vu_fl', None)
json.dump(d, open(f, 'w'), indent=2)
EOF
rm -rf /data/plugins/user_interface/vu_fl /usr/local/lib/volumio-ctl/pantalla
# saca el mosaico "Deck 90" de la Biblioteca de Volumio
for UI in /volumio/http/www3 /volumio/http/www4; do
  [ -f "$UI/index.html" ] && sed -i 's#<script src="deck90-tarjeta.js" defer></script>##' "$UI/index.html"
  rm -f "$UI/deck90-tarjeta.js" "$UI/index.html.antes-deck90"
done
rm -f /usr/local/lib/volumio-ctl/deck90-biblioteca.sh /usr/local/lib/volumio-ctl/deck90-tarjeta.js
echo "Deck 90 desinstalado. (Quedan las opciones en $CONF por si lo volves a instalar.)"
echo "Reinicia Volumio para que vuelva la cadena de audio original:  sudo systemctl restart volumio"
