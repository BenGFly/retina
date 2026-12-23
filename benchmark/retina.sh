#!/bin/bash
# Mide Retina con los mismos fotogramas, tamaño y muestras que cycles.sh. Coge el turno de la gráfica por su cuenta.
# uso: retina.sh [texturas] [liso] [igual <muestras>]   (sin nada: texturas y liso)
set -eo pipefail
R="."; cd "$R"; mkdir -p salida/bench salida/bench_liso benchmark/datos
corre() {   # nombre, escena, plano, muestras por instante, carpeta
  local toma="Cam03 140 151 2592 16 $4 2.8 2.251 2.169"; [ "$3" = cara ] && toma="Cam06 340 351 2592 16 $4 4 0.9875 0.9586"
  # con montaje .txt, el foco, los objetos que entran y salen, las pupilas y el polvo van en el archivo
  [ -f "escenas/${2%.glb}.txt" ] && { toma="escenas/${2%.glb}.txt 140 151 2592 16 $4"; [ "$3" = cara ] && toma="escenas/${2%.glb}.txt 340 351 2592 16 $4"; }
  pwsh -NoProfile -File gpu.ps1 "./benchmark/vigila.ps1 -Exe ./salida/cortos.camaleon.exe -Lista 'escenas/$2 escenas/cielo.pan $toma $5' -Json benchmark/datos/retina_$1$3_memoria.json -Log benchmark/datos/retina_$1$3.txt" | tr -d '\n'; echo
  tail -1 "benchmark/datos/retina_$1$3.txt"
}
[ $# = 0 ] && set -- texturas liso
while [ $# -gt 0 ]; do case "$1" in
  texturas) for k in plano cara; do corre "" planos.glb $k 4 salida/bench; done ;;
  liso) for k in plano cara; do corre liso_ camaleon.glb $k 4 salida/bench_liso; done ;;
  igual) shift; corre igual_ camaleon.glb cara $(($1 / 16)) salida/bench_liso ;;
  *) echo "no conozco '$1'"; exit 2 ;;
esac; shift; done
