#!/bin/bash
# Retina en las gráficas de Google Colab. Todo pasa por aquí:
#   colab.sh abre [G4 L4 T4]        abre una sesión con la primera de esas gráficas que esté libre y la deja lista
#   colab.sh compila                sube el código de aquí y lo compila allí (guarda los programas en .tools/colab/linux)
#   colab.sh escena planos caida    sube esas escenas y el cielo en un solo paquete
#   colab.sh render planos 345-352 carpeta [ancho trozos muestras]   renderiza allí y trae los PNG a carpeta
#   colab.sh orden 'nvidia-smi'     ejecuta algo allí, en la carpeta de Retina
#   colab.sh saldo | cierra         unidades que quedan | suelta la máquina (abierta gasta aunque no haga nada)
export MSYS_NO_PATHCONV=1 PYTHONUTF8=1 COLUMNS=200
A=$(cd "$(dirname "$0")" && pwd); D=$(cd "$A/../.." && pwd); T="$D/.tools/colab"; C="$T/cli/Scripts/colab.exe"; S=${SESION:-retina}; cd "$D"
[ -x "$C" ] || { echo "Falta el CLI de Colab: mira herramientas/colab/LEEME.md"; exit 1; }
alli() { "$C" ssh -s "$S" -i "$(cygpath -w "$T/clave")" -- "$1"; }
falla() { echo "$1" >&2; exit 1; }
[ -f "$T/clave" ] || ssh-keygen -q -t ed25519 -N '' -C retina-colab -f "$T/clave"

case "$1" in
abre) shift
  for g in ${@:-G4 L4 T4}; do
    COLAB_CLI_ASSIGN_RETRIES=0 "$C" new -s "$S" --gpu "$g" >"$T/abre.log" 2>&1 && { echo "Abierta una $g"; break; }
    grep -q 503 "$T/abre.log" && echo "No hay ninguna $g libre" || cut -c1-300 "$T/abre.log" | tail -2; g=
  done
  [ -n "$g" ] || falla "Google no tiene ahora ninguna de esas gráficas"
  alli 'cat > /content/prepara.sh; bash /content/prepara.sh' < "$A/prepara.sh" || falla "No se ha podido preparar la máquina: cierra la sesión con «cierra»"
  [ ! -f "$T/linux/retina_linux.tgz" ] || alli 'tar xzf - -C /content/retina' < "$T/linux/retina_linux.tgz";;
compila)
  alli 'cat > /content/prepara.sh; bash /content/prepara.sh taller' < "$A/prepara.sh" || exit 1
  # el registro de dependencias se verifica contra una copia local que en esa máquina hay que bajar primero
  tar czf - src shaders package.blood package.lock | alli 'tar xzf - -C /content/retina; . /content/t/entorno.sh; mkdir -p salida; blood pkg fetch >&2
    for p in '"${PROGRAMAS:-cortos.comprueba cortos.camaleon cortos.vela}"'; do blood --color never build $p.main -o salida/$p >&2 || exit 1; done; tar czf - shaders/*.spv salida/cortos.*' > "$T/linux/nuevo.tgz" || falla "No ha compilado"
  mv "$T/linux/nuevo.tgz" "$T/linux/retina_linux.tgz";;
escena) shift; [ -n "$1" ] || falla "escena planos [caida…]"
  # Las escenas del corto comparten casi todo: juntas pesan poco más que una. El paquete se guarda y se rehace si cambia alguna.
  z="salida/viaje_$(IFS=_; echo "$*").zip"; f="escenas/cielo.pan"; for e in "$@"; do f="$f escenas/$e.glb escenas/$e.txt"; done
  for x in $f; do [ -f "$x" ] || falla "No existe $x"; [ "$x" -nt "$z" ] && rm -f "$z"; done
  [ -f "$z" ] || python herramientas/viaje.py crea "$z" $f || exit 1
  alli 'mkdir -p /content/retina/escenas; cat > /content/viaje.py' < herramientas/viaje.py || exit 1
  alli "cat > /content/viaje.zip && cd /content/retina && rm -f $f && python3 /content/viaje.py abre /content/viaje.zip escenas && rm /content/viaje.zip" < "$z" || falla "No se ha podido subir";;
render) [ -n "$4" ] || falla "render escena primero-ultimo carpeta [ancho trozos muestras]"
  mkdir -p "$4"; a=${3%-*} b=${3#*-}
  alli ". /content/t/entorno.sh; rm -rf fotos; mkdir fotos; ./salida/cortos.camaleon escenas/$2.glb escenas/cielo.pan escenas/$2.txt $a $b ${5:-2592} ${6:-16} ${7:-4} fotos >&2; tar cf - -C fotos ." </dev/null | tar xf - -C "$4" || falla "Ha fallado el render";;
orden) alli ". /content/t/entorno.sh; $2" </dev/null;;
saldo) "$C" usage;;
cierra) "$C" stop -s "$S";;
*) sed -n 2,8p "$0";;
esac
