# Deck 90 para Volumio

**Pantalla de reproducción para la tele del living, pensada para manejarse con control remoto.**
Reemplaza la pantalla de Volumio en la tele por una más linda y liviana, con vúmetros y espectro en vivo,
letra karaoke, clima, calidad real hasta el DAC y un modo "rack" que parece un equipo de música.

> ⚠️ **Versión ALFA (0.5.1).** Probada solo en el equipo del autor: Raspberry Pi 5 + Volumio 4.264 + tele por HDMI.
> Puede tener errores. Antes de instalar, hacé un respaldo de tu Volumio.

*English version: [README.en.md](README.en.md)*

![Deck 90 en modo rack](docs/capturas/deck90-rack.jpg)

## Qué trae

- **Tele remota** (extra): ver y manejar la tele desde el navegador de la PC, con clave opcional.
- **CD** con la lectora USB y el complemento de CD de Volumio: fuente y calidad en el panel.
- **En la tablet o el celular**: escaneás el QR de Ajustes → Sistema y lo manejás con el dedo, como un estéreo chiquito; hasta podés apagar la pantalla de la tele. Cada aparato puede tener su propio diseño (por ejemplo, Rack en la tablet y Clásico en la tele).
- **Se adapta a la pantalla**: tele 16:9, barras tipo frente de equipo (1280×400, 1920×480), táctiles de 7" y mini de 3,5", cada una con su propio diseño.
- **Pantalla Reproduciendo** a 1920×1080 (se escala sola a otras resoluciones): tapa grande, fondo desenfocado, título, artista, álbum, barra de tiempo y "tema siguiente".
- **Vúmetros y espectro en vivo** (8 vúmetros: agujas azul / noche / crema / Deck 90, LED, y tres cassetteras animadas; 3 espectros) con **shuffle** automático y fundido suave entre modelos.
- **Modo Rack**: el equipo apilado a la derecha (cassette, agujas, LED y espectro de 10 bandas) y la info a la izquierda.
- **Cassettes realistas**: la cinta pasa según lo que falta del tema, los carretes giran como en una casetera real, la botonera funciona con el mouse y tocando el display se cambia a cuenta regresiva.
- **Letra karaoke** sincronizada (LRCLIB).
- **Radios**: tapa real del tema que suena (iTunes) o tarjeta con el logo de la emisora.
- **Panel de arriba**: clima con pronóstico y **alerta de tiempo peligroso**, fuente con su logo y **calidad real hasta el DAC**, volumen, monitor del sistema (temperatura, CPU, **fps**), reloj y temporizador para dormir.
- **Ajustes a pantalla completa** con secciones (Sonido, Vúmetros, Pantalla, Panel de arriba, Sistema).
- **Reloj con clima** cuando no suena nada, en 4 estilos: **Cielo** animado con el tiempo real, **Flip**, **Hi-Fi** (display de 7 segmentos) y **Simple**; **vista de la cola**.
- **Accesos directos** (★): radios favoritas con logo, favoritos y bibliotecas en mosaicos.
- **Para todos los controles**: control remoto, joystick, teclado, mouse y pantalla táctil.
- **Robusto**: si la pantalla no arranca vuelve sola a la anterior; se repone sola si Volumio reescribe la configuración del kiosco; vigilante de AirPlay.
- **Mosaico "Deck 90"** en la Biblioteca de Volumio para volver a la pantalla con un toque.

## Requisitos

- Volumio 4 (Debian Bookworm) en Raspberry Pi (probado en Pi 5).
- Complemento **Touch Display** de Volumio activado (es el que muestra Volumio en la tele por HDMI).
- Complemento **PeppyMeter Basic** instalado (de ahí se toma `libpeppyalsa.so` para los vúmetros; puede quedar desactivado).
- Conexión a internet para clima, letras y tapas (sin internet la pantalla funciona igual).

## Instalación (alfa)

Por SSH en el equipo con Volumio:

```bash
git clone https://github.com/djkollmax/deck90-volumio.git
cd deck90-volumio
sudo bash install.sh --ciudad "Buenos Aires" --lat -34.60 --lon -58.38
```

Las coordenadas de tu ciudad las sacás de Google Maps (clic derecho sobre el mapa).
Para desinstalar: `sudo bash uninstall.sh`.

## Uso

| Tecla / botón | Qué hace |
|---|---|
| Flechas | moverse |
| OK / Enter | elegir |
| Volver / Esc | cerrar; en la pantalla principal abre "Ir a Volumio" |
| M | Ajustes |
| Espacio | play / pausa |
| N / P | tema siguiente / anterior |
| F | guardar en Favoritos |
| L | letra sí / no |
| V | vúmetros sí / no |
| Q | cola |
| R | reposo |

Desde la PC o el celular: `http://<ip-de-tu-volumio>:8766/pantalla/`

## Extras (opcionales, en `extras/`)

- `control/`: control remoto infrarrojo (Argon IR) y joystick DualSense por USB.
- `eq/`: ecualizador con curvas Rock / Más bajos / Voces / Cálido, que cambian en vivo y sin cortes.
- `airplay/`: arreglo para que AirPlay no quede mudo al arrancar.
Ver [extras/README.md](extras/README.md).

## Después de actualizar Volumio

Corré `sudo bash /home/volumio/vu-fl/revisar-actualizacion.sh`: revisa que todo siga en su lugar y dice OK o FALTA en cada punto.
Ver [docs/revisar-actualizacion.md](docs/revisar-actualizacion.md).

## Licencia

MIT. Ver [LICENSE](LICENSE) y [THIRD_PARTY.md](THIRD_PARTY.md).
Deck 90 es un proyecto de Damián, hecho con la ayuda de Claude.
