#!/bin/bash
# Revisa, después de una actualización de Volumio (o de un complemento), que sigan en su lugar todos los
# cambios propios de Deck 90 / control / AirPlay. No cambia nada: solo informa OK / FALTA.
# Uso: sudo bash /home/volumio/vu-fl/revisar-actualizacion.sh
ok=0; mal=0
chk() { if eval "$2" >/dev/null 2>&1; then echo "  OK    $1"; ok=$((ok+1)); else echo "  FALTA $1"; mal=$((mal+1)); fi; }
echo "== Volumio $(grep VOLUMIO_VERSION /etc/os-release | cut -d'"' -f2)   $(date '+%F %T')"

echo "== Archivos propios (si faltan: restaurar de /data/respaldos/ultimo.tgz)"
chk "panel-api, vu-server, kiosk.js, respaldo.sh"   "[ -f /usr/local/lib/volumio-ctl/panel-api.py ] && [ -f /usr/local/lib/volumio-ctl/vu-server.py ] && [ -f /usr/local/lib/volumio-ctl/kiosk.js ] && [ -f /usr/local/lib/volumio-ctl/respaldo.sh ]"
chk "pantalla Deck 90 instalada"                     "[ -f /usr/local/lib/volumio-ctl/pantalla/index.html ]"
chk "servicios control/joystick/ventilador"          "[ -f /usr/local/bin/argon-ir-volumio.py ] && [ -f /usr/local/bin/dualsense-volumio.py ] && [ -f /usr/local/bin/argon-fan.py ]"
chk "extension del kiosco (control.js + mosaico)"    "[ -f /home/volumio/kiosk-ext/control.js ] && grep -q deck90-tarjeta /home/volumio/kiosk-ext/manifest.json"
chk "permisos sudo propios"                          "[ -f /etc/sudoers.d/zz-volumio-claude ]"

echo "== Servicios"
for s in volumio mpd volumio-kiosk vu-fl volumio-panel-api argon-ir dualsense-volumio argon-fan shairport-sync; do
  chk "$s activo" "systemctl is-active --quiet $s"
done
chk "respaldo diario programado" "systemctl is-enabled --quiet volumio-respaldo.timer"

echo "== Kiosco (/opt/volumiokiosk.sh, lo reescribe el complemento touch_display)"
chk "agregado asegurar-kiosk (ExecStartPre)"         "systemctl cat volumio-kiosk | grep -q asegurar-kiosk"
chk "tele por HDMI-CEC (cec-ctl + cec-tele.sh + aviso al arrancar)" "command -v cec-ctl && [ -x /usr/local/lib/volumio-ctl/cec-tele.sh ] && grep -q cec-tele /usr/local/lib/volumio-ctl/asegurar-kiosk.sh"
chk "control de la Samsung por CEC (argon-ir)"   "grep -q cec_play_pausa /usr/local/bin/argon-ir-volumio.py"
chk "enlace libxcb-present bien (si falla, Chromium no arranca)" "[ \"$(readlink /lib/arm-linux-gnueabihf/libxcb-present.so.0)\" = libxcb-present.so.0.0.0 ]"
chk "URL = pantalla elegida"                         "grep -Eq 'localhost:(8766/pantalla|4004)' /opt/volumiokiosk.sh"
chk "--load-extension (control en la biblioteca)"    "grep -q 'load-extension=/home/volumio/kiosk-ext' /opt/volumiokiosk.sh"
chk "flag DisableLoadExtensionCommandLineSwitch"     "grep -q DisableLoadExtensionCommandLineSwitch /opt/volumiokiosk.sh"
chk "mosaico Deck 90 en la Biblioteca (tablet/PC)"   "grep -q deck90-tarjeta.js /volumio/http/www4/index.html || grep -q deck90-tarjeta.js /volumio/http/www3/index.html"
chk "Spotless (si esta instalado)"     "[ ! -d /data/spotless ] || { [ -x /data/spotless/root/opt/Spotless/spotless ] && [ -x /usr/local/lib/volumio-ctl/spotless.sh ]; }"
chk "tele remota (si esta instalada)"            "[ ! -e /usr/local/lib/volumio-ctl/tele-remota.sh ] || command -v x11vnc"
chk "control/joystick saben de Spotless"            "grep -q spotless_abierto /usr/local/lib/volumio-ctl/volumio_ctl.py"
chk "Spotless en Deck 90 (si esta instalado)"  "[ ! -d /data/spotless ] || { [ -x /data/spotless/root/usr/local/bin/spotless-puente.py ] && [ -x /usr/local/lib/volumio-ctl/spotless-medidor.py ] && grep -q spotless-medidor /usr/local/lib/volumio-ctl/spotless.sh; }"
chk "Montezuma (si esta instalado)"                  "[ ! -d /data/spotless/root/opt/Montezuma ] || { [ -x /data/spotless/root/opt/Montezuma/montezuma ] && [ -x /usr/local/lib/volumio-ctl/montezuma.sh ]; }"
chk "vu-server con info de Spotless"                "grep -q _estado_spotless /usr/local/lib/volumio-ctl/vu-server.py"
chk "panel-api: guardian Spotless/Volumio"           "grep -q guardian_spotless /usr/local/lib/volumio-ctl/panel-api.py"
chk "--remote-debugging-port=9222 (kiosk.js)"        "grep -q 'remote-debugging-port=9222' /opt/volumiokiosk.sh"
chk "--enable-spatial-navigation"                    "grep -q 'enable-spatial-navigation' /opt/volumiokiosk.sh"
chk "tele sin apagarse (xset -dpms)"                 "grep -q 'xset -dpms' /opt/volumiokiosk.sh"
chk "kiosco muestra la pantalla"                     "curl -s 127.0.0.1:9222/json | grep -Eq '8766/pantalla|4004'"
chk "Deck 90 con latido (<90 s)"                     "python3 -c \"import json,urllib.request as u;d=json.load(u.urlopen('http://127.0.0.1:8766/latido-estado'));exit(0 if d.get('edad') is not None and d['edad']<90 else 1)\""

echo "== AirPlay (plantilla del complemento airplay_emulation de Volumio)"
T=/volumio/app/plugins/music_service/airplay_emulation/shairport-sync.conf.tmpl
chk "sale por postMultiRoom (no se traba)"           "grep -q 'output_device = \"postMultiRoom\"' $T"
chk "airplay-antes.sh (DAC ocupado al arrancar)"     "grep -q airplay-antes.sh $T && grep -q 'wait_for_completion = \"yes\"' $T"
chk "registro nivel 1 (para el guardian)"            "grep -q 'log_verbosity = 1' $T"
chk "config activa coincide"                         "grep -q postMultiRoom /tmp/shairport-sync.conf"

echo "== Audio"
chk "cadena con toma de vumetros (vufl_in)"          "grep -q vufl_in /etc/asound.conf"
chk "FIFOs de vumetros 0666"                         "[ \$(stat -c %a /tmp/basic_peppy_meter_fifo 2>/dev/null) = 666 ]"
chk "complemento vu_fl (Deck 90) habilitado"         "python3 -c \"import json;exit(0 if json.load(open('/data/configuration/plugins.json'))['user_interface']['vu_fl']['enabled']['value'] else 1)\""
chk "complemento eq_rock instalado"                  "[ -d /data/plugins/audio_interface/eq_rock ]"
chk "DAC Argon BLSTR presente (card hifiberry)"      "grep -q hifiberry /proc/asound/cards"

echo "== Arranque (/boot/userconfig.txt)"
chk "boton de encendido (gpio-shutdown pin 4)"       "grep -q 'gpio-shutdown' /boot/userconfig.txt"
chk "receptor IR (gpio-ir pin 23)"                   "grep -q 'gpio-ir' /boot/userconfig.txt"

echo "== Parches dentro de complementos (se pierden si el complemento se actualiza)"
chk "radio_paradise: no se cae con uri vieja"        "grep -q 'defer.resolve(\[\]); return defer.promise;' /data/plugins/music_service/radio_paradise/index.js"

echo "== Resultado: $ok OK, $mal FALTA"
[ $mal -eq 0 ]
