#!/bin/bash
# Mide Cycles con las dos versiones de la escena: la del corto y la simplificada (los mismos materiales que ve Retina).
# uso: cycles.sh carpeta_con_las_copias [original|simple]   (con el turno de la gráfica: gpu.ps1)
set -o pipefail
S="$1"; C="${ESCENA:?carpeta de la escena de Blender}"; R="./benchmark"; O="$C/.tools/bench"; mkdir -p "$O" "$R/datos"; cd "$C"
for V in ${2:-original simple}; do
  F="$S/copia.blend"; [ $V = simple ] && F="$S/copia_simple.blend"
  rm -f "$O/fin"; mkdir -p "$O/$V"
  pwsh -NoProfile -File "$R/vigila.ps1" -Proceso ba-daemon -Fin "$O/fin" -Json "$R/datos/cycles_${V}_memoria.json" > /dev/null & W=$!
  sleep 3; T0=$(date +%s%3N); ./ba.sh --session medir session.open --path "$F" > /dev/null 2>&1 || { echo "no se pudo abrir $F"; exit 1; }; echo $(( $(date +%s%3N) - T0 )) | tee "$R/datos/cycles_${V}_abrir.txt"
  ./r.sh src/x_bench.js "{\"a\":140,\"b\":151,\"cam\":\"Cam03\",\"spp\":64,\"w\":2592,\"h\":1080,\"sal\":\"$O/$V\"}" 900 medir | tee "$R/datos/cycles_${V}_plano.txt"
  ./r.sh src/x_bench.js "{\"a\":340,\"b\":351,\"cam\":\"Cam06\",\"spp\":64,\"w\":2592,\"h\":1080,\"sal\":\"$O/$V\"}" 900 medir | tee "$R/datos/cycles_${V}_cara.txt"
  touch "$O/fin"; wait $W; ./ba.sh --session medir session.shutdown > /dev/null 2>&1; sleep 4
done
echo TERMINADO
