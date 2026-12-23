#!/bin/bash
# Ruido que deja cada motor sin limpiar, contra su propia referencia de 2.048 muestras. A 1296x540.
# uso: calidad.sh retina | calidad.sh cycles carpeta_con_las_copias
set -eo pipefail
R="./"; C="${ESCENA:?carpeta de la escena de Blender}"; O="$R/salida/calidad"; mkdir -p "$O"/{c64,c80,c96,c112,c128,cref,y64,yref}; cd "$R"
if [ "$1" = retina ]; then
  rm -f "$O"/c*/*.png
  toma() { echo "./salida/cortos.camaleon.exe escenas/camaleon.glb escenas/cielo.pan $1 1296 $2 $3 $4 salida/calidad/$5 crudo; if (\$LASTEXITCODE) { exit 1 };"; }
  A="Cam03 145 145"; B="Cam06 345 345"; a="2.8 2.21 2.21"; b="4 0.972 0.972"
  pwsh -NoProfile -File gpu.ps1 "$(toma "$A" 16 4 "$a" c64) $(toma "$A" 64 32 "$a" cref) $(for m in 4 5 6 7 8; do toma "$B" 16 $m "$b" c$((m * 16)); done) $(toma "$B" 64 32 "$b" cref)" | grep ^F
  node benchmark/ruido.mjs "$O"/c64/10145.png "$O"/cref/10145.png "$O"/c64/10345.png "$O"/cref/10345.png | tee benchmark/datos/ruido_retina.txt
  # con cuántas muestras deja la cara como Cycles
  meta=$(tail -1 benchmark/datos/ruido_cycles.txt | awk '{print $NF}')
  for m in 64 80 96 112 128; do v=$(node benchmark/ruido.mjs "$O"/c$m/10345.png "$O"/cref/10345.png | awk '{print $NF}'); echo "$m muestras: $v"
    if awk "BEGIN{exit !($v <= $meta)}"; then echo "$m $v $meta" > benchmark/datos/igual_ruido.txt; exit 0; fi; done
  echo "ni con 128 muestras baja a $meta"; exit 1
else
  cd "$C"; ./ba.sh --session medir session.open --path "$2/copia_simple.blend" > /dev/null
  for x in "64 y64" "2048 yref"; do set -- $x; for y in "145 Cam03" "345 Cam06"; do f=${y% *}; k=${y#* }
    ./r.sh src/x_bench.js "{\"a\":$f,\"b\":$f,\"cam\":\"$k\",\"w\":1296,\"h\":540,\"spp\":$1,\"crudo\":true,\"sal\":\"$R/salida/calidad/$2\"}" 300 medir; done; done
  ./ba.sh --session medir session.shutdown > /dev/null; cd "$R"; node benchmark/ruido.mjs "$O"/y64/10145.png "$O"/yref/10145.png "$O"/y64/10345.png "$O"/yref/10345.png | tee benchmark/datos/ruido_cycles.txt
fi
