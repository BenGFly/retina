#!/bin/sh
# Builds libretina.so, retina.h, the shaders, the C example and its check into ./salida/c_api.
# Needs blood, a C compiler, glslang, spirv-opt and spirv-val on the PATH. Run from anywhere.
set -eu
raiz=$(cd "$(dirname "$0")/.." && pwd)
sal="$raiz/salida/c_api"
cc=${CC:-${BLOOD_CC:-clang}}
mkdir -p "$sal"
cd "$raiz"
sh shaders/compile.sh "$sal/shaders"
blood pkg fetch
blood build . --emit cdylib --emit-header "$sal/retina.h" -o "$sal/libretina.so"
"$cc" -O2 -Wall -Wextra -I"$sal" c_api/example.c -L"$sal" -lretina -Wl,-rpath,"$sal" -o "$sal/example"
"$cc" -O2 -Wall -Wextra -I"$sal" c_api/check.c -L"$sal" -lretina -lpthread -Wl,-rpath,"$sal" -o "$sal/check"
echo "built $sal; try: $sal/example $sal/shaders $sal/out.ppm"
