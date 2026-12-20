# Extras de Deck 90 (opcionales, instalación manual)

## control/ — control remoto infrarrojo y joystick
- `argon-ir-volumio.py` + `argon-ir.service`: control IR (probado con el control de Argon ONE; receptor en el GPIO 23 con `dtoverlay=gpio-ir,gpio_pin=23` en `/boot/userconfig.txt`).
- `dualsense-volumio.py` + `dualsense-volumio.service`: joystick DualSense (PS5) por USB: cruceta, X = OK, círculo = volver, PS = biblioteca, L2/R2 = volumen.
- **Control de la tele por HDMI-CEC** (opcional, dentro de `argon-ir-volumio.py`): con `sudo apt-get install v4l-utils`, el control remoto de la tele maneja Volumio y Deck 90: flechas, OK, volver, play/pausa, siguiente/anterior, volumen de a 4; rojo = Deck 90 (mantenido 2 s = reloj), verde = reproductor externo, amarillo/azul = volumen. Probado con Samsung (Anynet+); otras marcas pueden mandar otros códigos.
- `cec-tele.sh`: prende la tele y la pone en la entrada de la Raspberry (`prender`), dice si está prendida (`estado`). Copiado en `/usr/local/lib/volumio-ctl/`, `asegurar-kiosk.sh` prende la tele sola al arrancar la Pi. Si la tele se apaga, la música sigue.
- `volumio_ctl.py` y `kiosk.js`: funciones comunes (Home = ida y vuelta a la biblioteca, Volver, etc.).

Instalar: copiar los dos `.py` de control a `/usr/local/bin/`, `volumio_ctl.py`, `kiosk.js` y `cec-tele.sh` a `/usr/local/lib/volumio-ctl/`, los `.service` a `/etc/systemd/system/` y correr `sudo systemctl enable --now argon-ir dualsense-volumio`.

## eq/ — ecualizador con curvas
- `eq_rock/`: complemento de Volumio (audio_interface) que agrega un EQ de 10 bandas (caps Eq10 vía alsaequal) a la cadena de audio. Necesita `sudo apt-get install caps libasound2-plugin-equal`.
- `eq.sh`: aplica una curva a mano. Desde Deck 90 se elige en Ajustes → Sonido (Rock, Más bajos, Voces, Cálido, Plano); los cambios son en vivo, en 5 pasos, sin cortes.

## airplay/ — AirPlay sin silencios
- `airplay-antes.sh`: se engancha en `run_this_before_play_begins` de shairport-sync para esperar a que el DAC quede libre.
- En la plantilla `/volumio/app/plugins/music_service/airplay_emulation/shairport-sync.conf.tmpl` conviene poner `output_device = "postMultiRoom";` (sin el conmutador multiroom, que se traba con las llamadas) y `log_verbosity = 1;` (para el vigilante de AirPlay que trae panel-api).

## tele-remota/ — ver y manejar la tele desde la PC
- `tele-remota.sh`: x11vnc (solo en la Pi, puerto 5900) + websockify/noVNC en el puerto 6080 para la red de la casa.
  Abrir `http://<ip-de-la-pi>:6080/vnc.html?autoconnect=1&resize=scale` desde la PC: mouse y teclado van a la tele.
- Clave: Deck 90 → Ajustes → Sistema → Tele remota (de 4 a 8 caracteres, la escribe el usuario). Sin clave, cualquiera en el WiFi puede manejarla.
- Instalar: `sudo apt-get install x11vnc novnc python3-websockify`, copiar `tele-remota.sh` a `/usr/local/lib/volumio-ctl/`,
  `volumio-tele-remota.service` a `/etc/systemd/system/` y `sudo systemctl enable --now volumio-tele-remota`.
