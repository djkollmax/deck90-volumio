#!/bin/bash
# La tele por el cable HDMI (HDMI-CEC; en Samsung se llama Anynet+). Necesita cec-ctl (paquete v4l-utils).
# Uso (como root o usuario del grupo video):
#   prender   prende la tele y la pone en la entrada de la Raspberry
#   estado    dice si la tele esta prendida o en espera
#   arranque  lo llama asegurar-kiosk.sh: solo la primera vez despues de prender la Pi, prende la tele
# Si la tele se apaga, la Raspberry sigue sonando. La Pi 5 apagada no se puede prender desde la tele.
D=/dev/cec0
LOG=/data/INTERNAL/pantalla/registro.log
anotar() { echo "$(date '+%F %T') cec-tele: $*" >> "$LOG"; }
config() { cec-ctl -d $D --playback --osd-name "Deck 90" >/dev/null 2>&1; }
dir_fisica() { cec-ctl -d $D 2>/dev/null | awk -F': ' '/Physical Address/{gsub(/ /, "", $2); print $2; exit}'; }
command -v cec-ctl >/dev/null || { echo "falta cec-ctl (sudo apt-get install v4l-utils)"; exit 1; }
case "$1" in
  prender)
    config
    pa=$(dir_fisica)
    for i in $(seq 1 15); do [ -n "$pa" ] && [ "$pa" != "f.f.f.f" ] && break; sleep 2; config; pa=$(dir_fisica); done
    if [ -z "$pa" ] || [ "$pa" = "f.f.f.f" ]; then anotar "sin tele por HDMI (direccion $pa)"; echo "no veo la tele"; exit 1; fi
    cec-ctl -d $D --to 0 --image-view-on >/dev/null 2>&1
    sleep 2
    cec-ctl -d $D --to 15 --active-source phys-addr=$pa >/dev/null 2>&1
    anotar "tele prendida, entrada $pa"; echo "tele prendida, entrada $pa"
    ;;
  estado)
    config
    r=$(cec-ctl -d $D --to 0 --give-device-power-status 2>&1 | grep -oiE "pwr-state: [a-z-]+" | head -1)
    case "$r" in *": on"*) echo prendida ;; *standby*) echo "en espera" ;; *to-on*) echo prendiendo ;; *) echo "no contesta" ;; esac
    ;;
  arranque)
    [ -e /run/deck90-cec-ok ] && exit 0
    touch /run/deck90-cec-ok
    systemd-run --quiet --collect --unit=deck90-tele-prender --on-active=6 /usr/local/lib/volumio-ctl/cec-tele.sh prender
    ;;
  *) echo "uso: $0 prender|estado|arranque"; exit 2 ;;
esac
