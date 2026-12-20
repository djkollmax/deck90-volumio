# Cambios

## 0.5.1-alpha — 20-dic-2026
- **Reloj Cielo mucho más liviano**: todo el cielo (fondo, sol/luna, nubes, lluvia, nieve, estrellas) se dibuja en un solo lienzo. Pasa de ~8 a ~45-50 cuadros por segundo y usa casi la mitad de CPU. Los otros estilos también bajaron (sin desenfoques ni sombras por segmento).
- **Lanzador del reloj**: el desplegable del reloj muestra las 4 miniaturas (Cielo, Flip, Hi-Fi, Simple) y abre directo el elegido; el control remoto arranca en el estilo actual.
- **Hi-Fi**: íconos del clima teñidos con el color de Deck 90 y fecha corta ("VIE 18 DIC").
- **Espectro más prolijo**: se completan las bandas muertas de los extremos (según la frecuencia de muestreo) y se corrige el escalón que aparecía cerca de 2 kHz.
- **Sin el complemento Now Playing**: si está desactivado, el kiosco vuelve a la pantalla normal de Volumio en lugar de quedar en una página que no carga.
- **Extra: control de la tele por HDMI-CEC** (`extras/control/`): el control remoto de la tele maneja Volumio y Deck 90 (flechas, OK, volver, play, pausa, siguiente, volumen de a 4), botones de colores como accesos (rojo = Deck 90, mantenido 2 s = reloj; amarillo/azul = volumen) y la tele se prende sola al prender la Raspberry (`cec-tele.sh`). Probado con Samsung (Anynet+).

## 0.5.0-alpha — 19-dic-2026
- **Reloj con clima nuevo, con 4 estilos** (cuando no suena nada, o a mano):
  - **Cielo**: el cielo de afuera, animado según la hora (amanecer, día, atardecer, noche) y el tiempo real: nubes que pasan, lluvia, estrellas y luna, relámpagos con tormenta. Reloj de trazo fino, temperatura, datos del día y 5 días.
  - **Flip**: reloj de tarjetas que giran cuando cambia el minuto.
  - **Hi-Fi**: display de equipo de los 90, de 7 segmentos con el color de Deck 90, segundos y barra que avanza.
  - **Simple**: el de siempre, más prolijo.
  - Se eligen con las miniaturas del desplegable del reloj, en Ajustes → Pantalla → Estilo del reloj, o con ← → mientras se ve. Mientras está el reloj, los vúmetros descansan (menos CPU).
- **Accesos directos** (★ en el panel o tecla A): radios favoritas con su logo, favoritos, listas de un reproductor externo (si hay) y bibliotecas de Volumio, en mosaicos. Lo que no tiene imagen se ve con su nombre sobre color.
- **Diseño propio en cada aparato**: la tablet, el celular o la PC pueden usar *Compacto táctil*, *Grande clásico* o *Rack de equipo* sin cambiar la tele (Ajustes → Pantalla → En este aparato; queda guardado en ese navegador).
- **CD**: con el complemento de CD de Volumio y una lectora USB, Deck 90 muestra la fuente "CD" con su ícono y la calidad (PCM 44.1/16, 1411 kbps).
- **Radio**: se recupera sola después de un corte de internet (antes la tarjeta quedaba trabada).
- Arreglos: el control remoto arranca arriba al abrir el desplegable del reloj; campos de texto usables con el control; no se cae con eventos de teclado sin tecla.

## 0.4.0-alpha — 16-dic-2026
- **Tele remota (extra opcional):** ver y manejar la pantalla de la tele desde el navegador de la PC (noVNC), con mouse y teclado. Con clave opcional que se pone en Deck 90 → Ajustes → Sistema → Tele remota (la escribe el usuario; si se cambia, pide la actual). Ver `extras/tele-remota/`.
- **Menos CPU cuando otra ventana tapa a Deck 90:** los vúmetros dejan de dibujarse mientras están tapados (en la Pi 5, el navegador pasa de ~95 % a ~3 %).
- **Reproductores externos (opcional):** Deck 90 puede mostrar lo que suena en un reproductor externo que exponga MPRIS a través de un puente local, con sus vúmetros, letra y tapa; los botones de Deck 90, el control remoto y el joystick lo manejan. Si no hay ninguno instalado, no cambia nada.
- **Vúmetros más robustos:** protección contra gradientes con radio negativo en ventanas muy chicas.
- **panel-api:** acepta pedidos de la interfaz de Volumio del mismo equipo (mosaicos de la Biblioteca); vigila que dos reproductores no se peleen por el DAC.
- **Respaldo y chequeo de actualización:** más puntos revisados después de actualizar Volumio.

## 0.3.1-alpha — 16-dic-2026
- **Pantalla completa en la tablet o el celular**: al primer toque Deck 90 oculta las barras del navegador (Chrome por http no abre la app a pantalla completa desde el ícono). En la tele no cambia nada.
- **Mosaico "Deck 90" en la Biblioteca de Volumio desde cualquier navegador** (tablet, celular, PC), no solo en la tele. Se repone solo si una actualización de Volumio lo borra; `uninstall.sh` lo saca.
- **QR más fácil de leer**: más grande en la tele, con el margen blanco que pide la norma y sin esquinas redondeadas.
- Arreglo: error de dibujo (`createRadialGradient` con radio negativo) en ventanas muy chicas que podía trabar un vúmetro.
- `revisar-actualizacion.sh` controla también el mosaico de la Biblioteca.

## 0.3.0-alpha — 16-dic-2026
- **Deck 90 en la tablet o el celular**: QR en Ajustes → Sistema y en "Ir a Volumio". Se escanea con la cámara (mismo WiFi) y se abre Deck 90 con diseño táctil (compacto en tablet, mini en celular).
- **App a pantalla completa**: manifest e íconos propios; con "Agregar a pantalla de inicio" queda como una app.
- **Apagar la pantalla de la tele** desde Ajustes → Sistema (pide confirmación con dos toques); la música sigue y se vuelve a prender desde la tablet.
- **Deslizador de volumen** en el desplegable de volumen, cómodo con el dedo o el mouse.
- Arreglo: al tocar una sección de Ajustes con mouse o dedo, el foco ya no vuelve a la primera.
- `install.sh` instala `python3-qrcode` (necesario para el QR).

## 0.2.0-alpha — 16-dic-2026
- **Diseños según la forma de la pantalla** (automático, o a mano en Ajustes → Pantalla → Forma de pantalla):
  - **Barra "estéreo"** (1280×400, 1920×480…): tapa | info | equipo con vúmetro y espectro, como el frente de un equipo de música.
  - **Compacta** (5"–7", 800×480 / 1024×600): textos y botones grandes para el dedo y franja de vúmetros.
  - **Mini** (3,5", 480×320): tapa, título, controles básicos y espectro.
  - **Tele** (16:9): clásico o rack, como antes.
- Vúmetros y espectro más grandes en pantallas chicas; espectros sin rótulos en franjas bajas.
- Rack: unidades centradas en su proporción real, espectro de 10 bandas más grande, LED más legible, cassette Reel más cuadrado.
- Cassettes: giro real de los carretes, botonera clickeable y cuenta regresiva tocando el display.
- Página de prueba `web/prueba-tamanos.html` para ver los tres tamaños a la vez desde la PC.

## 0.1.0-alpha — 15-dic-2026
Primera versión pública de prueba.
- Pantalla Deck 90 completa (reproduciendo, panel, ajustes a pantalla completa, reposo, cola).
- Vúmetros y espectro en vivo con shuffle y fundido cruzado; modo Rack de 4 unidades.
- Cassettes con cinta y giro reales, botonera clickeable, cuenta regresiva.
- Letra karaoke, tapas para radios y AirPlay, alerta de tiempo, calidad real hasta el DAC, contador de fps.
- Navegación con control remoto, joystick, teclado, mouse y táctil.
- Cambio seguro de pantalla, vigilante, asegurar-kiosk, guardián de AirPlay.
- Seguridad: solo red local, anti-CSRF en lo que cambia cosas, sin CORS abierto.
