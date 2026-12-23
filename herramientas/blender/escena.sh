#!/bin/bash
# (nada de esto usa la gráfica: no coge turno)
# De copia_horneada.blend a la escena GLB con texturas y su lista de cámaras.   escena.sh primero ultimo salida Cam03 Cam04 ...
cd ${ESCENA:?carpeta de la escena de Blender}; X="${ESCENA:?carpeta de la escena de Blender}/.tools/exporta"; A=$1 B=$2 SAL="$X/$3"; shift 3; O=$(mktemp)
W="${ESCENA:?carpeta de la escena de Blender}"; CAMS=$(printf '"%s",' "$@"); CAMS="[${CAMS%,}]"
p() { export P_JS="$1" P_ARG="$2" P_T="$3" R_MAX=6000; echo "== $(date +%T) $1"; ./paso.sh > "$O"; cut -c1-700 "$O"; grep -q '^RESULT' "$O" || { echo "FALLO en $1"; exit 1; }; }
G=$(sed -n '/^declare -A G/,/)$/p' hornea.sh | sed 's/"\$M"$/&/'); M=$(sed -n "s/^M='\(.*\)'$/\1/p" hornea.sh); eval "$G"
GR=""; for g in ropa cartel lata madera metales cuero botas tapa ventanas dedal mosca alas valla chozas; do o="${G[$g]}"; GR="$GR\"$g\":${o##*\"obs\":},"; done
echo "{${GR%,}}" | node -e 'JSON.parse(require("fs").readFileSync(0,"utf8"))' || { echo "FALLO en los grupos"; exit 1; }
[ "$SECO" ] && { echo "{${GR%,}}"; echo "$CAMS $A $B $SAL"; exit 0; }
./ba.sh --session exporta session.open --path "$X/copia_horneada.blend" | head -c 90; echo
p x_curvas.js "{\"a\":$A,\"b\":$B}" 200
p x_simple.js "{\"sal\":\"$X/copia_simple.blend\"}" 100
p x_met.js "{\"sal\":\"$X/copia_simple.blend\"}" 60
p x_mascaras.js '{}' 60
p x_tex_mat.js "{\"grupos\":{${GR%,}},\"alfa\":[\"alas\"]}" 60
p x_camaras.js "{\"a\":$A,\"b\":$B,\"sal\":\"${SAL%.glb}.txt\"}" 200
p x_visibles.js "{\"a\":$A,\"b\":$B,\"sal\":\"${SAL%.glb}.txt\"}" 300
p x_glb.js "{\"a\":$A,\"b\":$B,\"tex\":1,\"cam\":$CAMS,\"sal\":\"$SAL\"}" 1500
./ba.sh --session exporta session.shutdown | head -c 60; echo; ls -la "$SAL" "${SAL%.glb}.txt"; rm -f "$X"/copia_simple.blend1; echo "HECHO $(date +%T)"
