#!/bin/bash
# Deck 90: pone el mosaico "Deck 90" en la Biblioteca de Volumio para CUALQUIER navegador (tablet, celular, PC),
# no solo en el kiosco de la tele. Inyecta un <script> en la interfaz web de Volumio. Idempotente.
# Una actualizacion de Volumio pisa index.html: asegurar-kiosk.sh vuelve a correr esto en cada arranque del kiosco.
SRC=/home/volumio/kiosk-ext/deck90-tarjeta.js
[ -f "$SRC" ] || SRC=/usr/local/lib/volumio-ctl/deck90-tarjeta.js
[ -f "$SRC" ] || exit 0
for UI in /volumio/http/www3 /volumio/http/www4; do
  I="$UI/index.html"
  [ -f "$I" ] || continue
  if ! cmp -s "$SRC" "$UI/deck90-tarjeta.js"; then install -m 644 "$SRC" "$UI/deck90-tarjeta.js"; fi
  if ! grep -q 'deck90-tarjeta.js' "$I"; then
    cp -n "$I" "$I.antes-deck90"
    sed -i 's#</body>#<script src="deck90-tarjeta.js" defer></script></body>#' "$I"
    grep -q 'deck90-tarjeta.js' "$I" && echo "$(date '+%F %T') deck90-biblioteca: mosaico agregado en $I" >> /data/INTERNAL/pantalla/registro.log
  fi
done
exit 0
