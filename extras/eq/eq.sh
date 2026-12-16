#!/bin/bash
# Ajusta la curva del EQ Rock. Uso:
#   eq.sh rock      -> curva rock (sonrisa suave, sin boost = sin saturar)
#   eq.sh plano     -> todo en 0 dB
#   eq.sh v1 ... v10  -> valores crudos 0-100 (67 = 0 dB, cada punto ~0,72 dB)
# Bandas: 31 63 125 250 500 1k 2k 4k 8k 16k
mkdir -p /data/INTERNAL/eq_rock
H=$(mktemp -d)
cat > "$H/.asoundrc" <<'EOF'
ctl.eqrock_set {
    type equal
    library "/usr/lib/ladspa/caps.so"
    module "Eq10"
    controls "/data/INTERNAL/eq_rock/alsaequal.bin"
}
EOF
case "$1" in
  rock)  V=(67 66 65 62 60 61 63 65 67 67) ;;
  plano) V=(67 67 67 67 67 67 67 67 67 67) ;;
  *)     V=("$@") ;;
esac
[ ${#V[@]} -eq 10 ] || { echo "Necesito 10 valores"; exit 1; }
for i in $(seq 1 10); do
  v=${V[$((i-1))]}
  HOME="$H" amixer -q -D eqrock_set cset numid=$i $v,$v
done
HOME="$H" amixer -D eqrock_set contents | grep ': values' | tr '\n' ' '; echo
rm -rf "$H"
chmod 666 /data/INTERNAL/eq_rock/alsaequal.bin 2>/dev/null
echo "Curva aplicada: ${V[*]}"
