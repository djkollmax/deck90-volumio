#!/bin/bash
# Tele remota: ver y manejar la pantalla de la tele (X :0) desde el navegador de la PC (noVNC).
#   http://<ip>:6080/vnc.html?autoconnect=1&resize=scale
# x11vnc escucha solo en la Pi (localhost:5900); websockify lo pasa a la red local por el puerto 6080.
export DISPLAY=:0 XAUTHORITY=/home/volumio/.Xauthority
until xdpyinfo >/dev/null 2>&1; do sleep 3; done
# con clave (Deck 90 > Ajustes > Sistema > Tele remota) pide clave; si no, entra directo
if [ -f /home/volumio/.vnc/passwd ]; then CLAVE="-rfbauth /home/volumio/.vnc/passwd"; else CLAVE="-nopw"; fi
x11vnc -display :0 -auth /home/volumio/.Xauthority -localhost -rfbport 5900 -forever -shared $CLAVE \
  -noxdamage -noxrecord -quiet -bg -o /tmp/x11vnc.log
exec websockify --web /usr/share/novnc 6080 localhost:5900
