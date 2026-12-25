#!/bin/sh
# Compiles every GPU program into a folder, with the same options as shaders.ps1. .github/checks.sh and c_api/build.sh use it.
#   sh shaders/compile.sh FOLDER
# Needs glslang, spirv-opt and spirv-val on the PATH.
set -eu
mkdir -p "$1"
to=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
bad=0

# The path tracer goes without spirv-opt: it breaks the version with reordering.
compile() {
    out="$to/$1.spv" source=$2; shift 2
    glslang --quiet -V -g0 --target-env vulkan1.3 -Ishaders "$@" -o "$out" "shaders/$source.comp" || return 1
    if [ "$source" != trazador ]; then spirv-opt -O "$out" -o "$out" || return 1; fi
    spirv-val --target-env vulkan1.3 --scalar-block-layout "$out"
}
shader() { if compile "$@"; then echo "ok   $1"; else echo "BAD  $1"; bad=1; fi; }

for file in shaders/*.comp; do name=$(basename "$file" .comp); shader "$name" "$name"; done
# The path tracer again, for the ray tracing pipeline, without and with reordering.
shader trazador_rayos trazador -S rgen -DRAYOS
shader trazador_ser trazador -S rgen -DRAYOS -DSER
# And the programs that also read the lights of Blender.
shader trazador_luces trazador -DLUCES_BLENDER
shader trazador_rayos_luces trazador -DLUCES_BLENDER -S rgen -DRAYOS
shader trazador_ser_luces trazador -DLUCES_BLENDER -S rgen -DRAYOS -DSER
shader fotones_luces fotones -DLUCES_BLENDER
shader movimiento_luces movimiento -DLUCES_BLENDER
exit $bad
