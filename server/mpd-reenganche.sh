#!/bin/bash
# mpd lee la configuracion ALSA una sola vez al arrancar. Si arranco antes de que los complementos
# (EQ Rock, VU FL) agregaran su parte, la cadena queda vieja: lo reiniciamos y retomamos la musica.
sleep 4
P=$(pidof mpd) || exit 0
if grep -q libpeppyalsa /proc/$P/maps 2>/dev/null && grep -q pcm_equal /proc/$P/maps 2>/dev/null; then
  exit 0
fi
# si mpd todavia no abrio la salida no tiene las librerias cargadas: revisamos que la config las pida
grep -q RUNNING /proc/asound/card2/pcm0p/sub0/status 2>/dev/null || exit 0   # mpd todavia no abrio la salida: la va a abrir con la config nueva
grep -q 'vufl_scope\|eqrock' /etc/asound.conf || exit 0
EST=$(curl -s -m 5 http://127.0.0.1:3000/api/v1/getState | python3 -c "import json,sys;print(json.load(sys.stdin).get('status',''))" 2>/dev/null)
systemctl restart mpd
sleep 3
if [ "$EST" = "play" ]; then curl -s -m 10 'http://127.0.0.1:3000/api/v1/commands/?cmd=stop' >/dev/null; sleep 2; curl -s -m 10 'http://127.0.0.1:3000/api/v1/commands/?cmd=play' >/dev/null; fi
logger -t vu-fl "mpd reenganchado a la cadena ALSA (estado previo: $EST)"
