#!/bin/bash
# Hornea los atlas de textura sobre copia_horneada.blend y la guarda con ellos dentro.   hornea.sh [grupo...]
cd ${ESCENA:?carpeta de la escena de Blender}; X="${ESCENA:?carpeta de la escena de Blender}/.tools/exporta"; O=$(mktemp)
p() { export P_JS="$1" P_ARG="$2" P_T="$3"; echo "== $(date +%T) $1 $(echo "$2" | cut -c1-60)"; pwsh -NoProfile -File ../retina/gpu.ps1 "& 'C:/Program Files/Git/bin/bash.exe' '$PWD_W/paso.sh'" > "$O"; cut -c1-420 "$O"; grep -q '^RESULT' "$O" || { echo "FALLO en $1"; exit 1; }; }
PWD_W="${ESCENA:?carpeta de la escena de Blender}"
M='["Star","Gun_Metal","Belt_Buckle","Belt_Rounds","Spur_Arm.L","Spur_Arm.R","Spur_Rowel.L","Spur_Rowel.R"]'
declare -A G=(
 [ropa]='"tam":4096,"hueco":0.0015,"reusa":1,"obs":["Cloth_Vest","Cloth_Shirt","Collar","Scarf","Scarf_Knot","Hat","Hat_Band"]'
 [cartel]='"tam":2048,"hueco":0.004,"reusa":1,"obs":["Saloon_Sign"]'
 [lata]='"tam":4096,"hueco":0.002,"reusa":1,"obs":["Can_Body"]'
 [madera]='"tam":4096,"hueco":0.0003,"margen":2,"reusa":1,"obs":["Saloon_Wood"]'
 [metales]='"tam":2048,"hueco":0.002,"separa":1,"spp":16,"obs":'"$M"
 [cuero]='"tam":2048,"hueco":0.002,"obs":["Belt","Holster","Gun_Grip"]'
 [botas]='"tam":2048,"hueco":0.002,"obs":["Boot_Upper.L","Boot_Upper.R","Boot_Sole.L","Boot_Sole.R","Cloth_Trousers"]'
 [tapa]='"tam":2048,"hueco":0.002,"obs":["Can_Rivets","Can_Top"]'
 [ventanas]='"tam":1024,"hueco":0.004,"obs":["Saloon_Win","ShackA_Win","ShackB_Win","ShackC_Win","ShackD_Win","ShackE_Win","ShackF_Win","ShackG_Win"]'
 [dedal]='"tam":4096,"hueco":0.002,"obs":["Thimble"]'
 [mosca]='"tam":2048,"hueco":0.002,"obs":["Fly_Body","Fly_Head"]'
 [alas]='"tam":1024,"hueco":0.01,"opaca":"Math.008","obs":["Fly_Wing.L","Fly_Wing.R"]'
 [valla]='"tam":2048,"hueco":0.001,"margen":2,"obs":["Fence_Wood","Post_Wood"]'
 [chozas]='"tam":4096,"hueco":0.0003,"margen":2,"obs":["ShackA_Wood","ShackB_Wood","ShackC_Wood","ShackD_Wood","ShackE_Wood","ShackF_Wood","ShackG_Wood","ShackA_Roof","ShackC_Roof","ShackE_Roof","ShackG_Roof"]' )
[ $# = 0 ] && set -- ropa cartel lata madera metales cuero botas tapa ventanas dedal mosca alas valla chozas
./ba.sh --session exporta session.open --path "$X/copia_horneada.blend" | head -c 90; echo
for g in "$@"; do [ $g = metales ] && p x_normales.js "{\"obs\":$M}" 60; p x_texturas.js "{\"nom\":\"$g\",${G[$g]}}" 300; done
./ba.sh --session exporta session.save --path "$X/copia_horneada.blend" | head -c 120; rm -f "$X/copia_horneada.blend1"; echo; echo "HECHO $(date +%T)"
