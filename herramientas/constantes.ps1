# Regenera las constantes de Vulkan para Blood.
. "$PSScriptRoot\..\entorno.ps1"
$exe = Join-Path $env:TEMP "retina_constantes.exe"
clang -w -O0 -I "$Retina\.tools\vksdk\Include" "$PSScriptRoot\constantes.c" -o $exe
if ($LASTEXITCODE) { exit 1 }
& $exe | Set-Content "$Retina\src\motor\vk_const.blood"
