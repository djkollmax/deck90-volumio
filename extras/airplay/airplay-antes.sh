#!/bin/bash
# Lo corre shairport-sync ANTES de abrir la placa: avisa a Volumio (que para mpd / Spotify)
# y espera hasta 4 s a que la placa quede libre. Sin esto, shairport intentaba abrir la salida
# mientras mpd todavia la tenia -> "Device or resource busy" -> AirPlay conectado pero mudo (14-dic).
/usr/bin/curl -s -m 5 "http://127.0.0.1:3000/api/v1/commands/?cmd=startAirplayPlayback" >/dev/null
for i in $(seq 1 40); do
  grep -q RUNNING /proc/asound/card*/pcm0p/sub0/status 2>/dev/null || exit 0
  sleep 0.1
done
exit 0
