# Builds retina.dll, retina.lib, retina.h, the shaders, the C example and its check into .\salida\c_api_win.
# Needs the tools of entorno.ps1 (.tools\blood, .tools\llvm, glslang in .tools\vksdk\Bin). Run from anywhere.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\entorno.ps1"
$raiz = Split-Path $PSScriptRoot
$sal = "$raiz\salida\c_api_win"
New-Item -ItemType Directory -Force "$sal\shaders" | Out-Null
function Paso { param([scriptblock]$orden) & $orden; if ($LASTEXITCODE) { throw "failed: $orden" } }
Push-Location $raiz
try {
    Paso { & "$raiz\shaders.ps1" }
    Copy-Item "$raiz\shaders\*.spv" "$sal\shaders" -Force
    Paso { blood pkg fetch }
    Paso { blood --color never build . --emit cdylib --emit-header "$sal\retina.h" -o "$sal\retina.dll" }
    if (-not (Test-Path "$sal\retina.lib")) { throw "blood left no import library next to retina.dll" }
    foreach ($p in 'example', 'check') { Paso { clang -O2 -Wall -Wextra "-I$sal" "c_api\$p.c" "$sal\retina.lib" -o "$sal\$p.exe" } }
} finally { Pop-Location }
"built $sal; try: $sal\example.exe $sal\shaders $sal\out.ppm"
