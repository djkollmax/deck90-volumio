# Extras de Deck 90 (opcionales, instalación manual)

## control/ — control remoto infrarrojo y joystick
- `argon-ir-volumio.py` + `argon-ir.service`: control IR (probado con el control de Argon ONE; receptor en el GPIO 23 con `dtoverlay=gpio-ir,gpio_pin=23` en `/boot/userconfig.txt`).
- `dualsense-volumio.py` + `dualsense-volumio.service`: joystick DualSense (PS5) por USB: cruceta, X = OK, círculo = volver, PS = biblioteca, L2/R2 = volumen.
- `volumio_ctl.py` y `kiosk.js`: funciones comunes (Home = ida y vuelta a la biblioteca, Volver, etc.).

Instalar: copiar los dos `.py` de control a `/usr/local/bin/`, `volumio_ctl.py` y `kiosk.js` a `/usr/local/lib/volumio-ctl/`, los `.service` a `/etc/systemd/system/` y correr `sudo systemctl enable --now argon-ir dualsense-volumio`.

## eq/ — ecualizador con curvas
- `eq_rock/`: complemento de Volumio (audio_interface) que agrega un EQ de 10 bandas (caps Eq10 vía alsaequal) a la cadena de audio. Necesita `sudo apt-get install caps libasound2-plugin-equal`.
- `eq.sh`: aplica una curva a mano. Desde Deck 90 se elige en Ajustes → Sonido (Rock, Más bajos, Voces, Cálido, Plano); los cambios son en vivo, en 5 pasos, sin cortes.

## airplay/ — AirPlay sin silencios
- `airplay-antes.sh`: se engancha en `run_this_before_play_begins` de shairport-sync para esperar a que el DAC quede libre.
- En la plantilla `/volumio/app/plugins/music_service/airplay_emulation/shairport-sync.conf.tmpl` conviene poner `output_device = "postMultiRoom";` (sin el conmutador multiroom, que se traba con las llamadas) y `log_verbosity = 1;` (para el vigilante de AirPlay que trae panel-api).
