#!/bin/bash
# Corre como root ANTES de cada arranque del kiosco (ExecStartPre del servicio volumio-kiosk).
# Repone lo nuestro si el plugin touch_display reescribio /opt/volumiokiosk.sh. Idempotente.
K=/opt/volumiokiosk.sh
J=/data/configuration/user_interface/vu_fl/pantalla.json
LOG=/data/INTERNAL/pantalla/registro.log
mkdir -p "$(dirname $LOG)"
anotar() { echo "$(date '+%F %T') asegurar-kiosk: $*" >> "$LOG"; }
[ -f "$K" ] || exit 0
now_playing_activo() { python3 -c "import json,sys; d=json.load(open('/data/configuration/plugins.json')); sys.exit(0 if d.get('user_interface',{}).get('now_playing',{}).get('enabled',{}).get('value') else 1)" 2>/dev/null; }
modo=$(python3 -c "import json; print(json.load(open('$J')).get('modo', 'np'))" 2>/dev/null || echo np)
if [ "$modo" = nueva ]; then url='http://localhost:8766/pantalla/?kiosk=1'; elif now_playing_activo; then url='http://localhost:4004'; else url='http://localhost:3000'; fi
if ! grep -qF " $url" "$K"; then
  sed -i -E "s#http://localhost:(3000|4004|8766/pantalla/\?kiosk=1)/?\s*\$#${url}#" "$K"
  if grep -qF "$url" "$K"; then anotar "URL de la pantalla -> $url"; else anotar "OJO: no pude poner la URL $url"; fi
fi
if ! grep -q 'xset -dpms' "$K"; then
  sed -i 's#^openbox-session &$#openbox-session \&\n(sleep 2; xset s off; xset s noblank; xset -dpms) \&#' "$K"
  anotar "DPMS apagado repuesto"
fi
grep -q 'load-extension=/home/volumio/kiosk-ext' "$K" || anotar "OJO: falta --load-extension (control.js de la biblioteca no va a andar)"
grep -q 'remote-debugging-port=9222' "$K" || anotar "OJO: falta --remote-debugging-port=9222 (kiosk.js no va a andar)"
# Mosaico Deck 90 en la Biblioteca para cualquier navegador (se repone tras actualizar Volumio)
[ -x /usr/local/lib/volumio-ctl/deck90-biblioteca.sh ] && /usr/local/lib/volumio-ctl/deck90-biblioteca.sh
# Tele remota (noVNC :6080) para ver y manejar la tele desde la PC
systemctl is-active --quiet tele-remota || systemd-run --quiet --unit=tele-remota --uid=volumio -p Restart=always -p RestartSec=5 /usr/local/lib/volumio-ctl/tele-remota.sh
# la tele se prende sola cuando arranca la Raspberry (HDMI-CEC), solo la primera vez despues de prenderla
/usr/local/lib/volumio-ctl/cec-tele.sh arranque 2>/dev/null || true
exit 0
