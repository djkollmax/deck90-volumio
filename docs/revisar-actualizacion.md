# Qué revisar después de actualizar Volumio

Una actualización de Volumio (o de un complemento) puede pisar algunos cambios. Después de actualizar, corré:

```bash
sudo bash /home/volumio/vu-fl/revisar-actualizacion.sh
```

Dice OK o FALTA en cada punto. Si algo falta, volvé a correr `sudo bash install.sh` desde la carpeta del repositorio.

## Qué revisa
1. **Archivos de Deck 90**: servicio (`/usr/local/lib/volumio-ctl/`), pantalla, extensión del kiosco.
2. **Servicios** activos: volumio, mpd, volumio-kiosk, vu-fl, volumio-panel-api, shairport-sync.
3. **Kiosco** (`/opt/volumiokiosk.sh`, lo regenera el complemento Touch Display): la URL de la pantalla y la tele sin apagarse se reponen solas en cada arranque (asegurar-kiosk); los flags `--load-extension`, `DisableLoadExtensionCommandLineSwitch` y `--remote-debugging-port=9222` hay que reponerlos con `install.sh` si faltan.
4. **AirPlay**: la plantilla de shairport-sync (ver `extras/airplay/`).
5. **Audio**: la cadena con la toma de vúmetros (`vufl_in` en `/etc/asound.conf`) y el complemento Deck 90 habilitado.
6. **Parches dentro de complementos** de terceros (se pierden si el complemento se actualiza).
