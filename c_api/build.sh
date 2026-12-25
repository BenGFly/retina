#!/bin/sh
# Builds libretina.so, retina.h, the shaders and the C example into ./salida/c_api.
# Needs blood, a C compiler, glslang and spirv-opt on the PATH. Run from anywhere.
set -eu
raiz=$(cd "$(dirname "$0")/.." && pwd)
sal="$raiz/salida/c_api"
cc=${CC:-${BLOOD_CC:-clang}}
mkdir -p "$sal/shaders"
cd "$raiz"
# As shaders.ps1 does: everything but the path tracer goes through spirv-opt.
for f in shaders/*.comp; do
    n=$(basename "$f" .comp)
    glslang --quiet -V -g0 --target-env vulkan1.3 -Ishaders -o "$sal/shaders/$n.spv" "$f"
    [ "$n" = trazador ] || spirv-opt -O "$sal/shaders/$n.spv" -o "$sal/shaders/$n.spv"
done
glslang --quiet -V -g0 --target-env vulkan1.3 -Ishaders -S rgen -DRAYOS -o "$sal/shaders/trazador_rayos.spv" shaders/trazador.comp
glslang --quiet -V -g0 --target-env vulkan1.3 -Ishaders -S rgen -DRAYOS -DSER -o "$sal/shaders/trazador_ser.spv" shaders/trazador.comp
blood pkg fetch
blood build . --emit cdylib --emit-header "$sal/retina.h" -o "$sal/libretina.so"
"$cc" -O2 -Wall -Wextra -I"$sal" c_api/example.c -L"$sal" -lretina -Wl,-rpath,"$sal" -o "$sal/example"
echo "built $sal; try: $sal/example $sal/shaders $sal/out.ppm"
