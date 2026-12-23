# Compila los shaders a SPIR-V. Cada archivo aparece en `shaders` solo cuando está acabado, por si otro lo copia mientras tanto.
#   ./shaders.ps1              todos
#   ./shaders.ps1 estabiliza   solo ese: el trazador tarda medio minuto en optimizarse
param([Parameter(ValueFromRemainingArguments)][string[]]$solo = @('trazador', 'piel', 'revelado', 'movimiento', 'estabiliza'))
. "$PSScriptRoot\entorno.ps1"
$mal = 0
foreach ($s in $solo) {
    $a_medias = "$PSScriptRoot\shaders\$s.$PID.tmp"
    glslang --quiet -V -g0 --target-env vulkan1.3 -I"$PSScriptRoot\shaders" -o $a_medias "$PSScriptRoot\shaders\$s.comp"
    if (!$LASTEXITCODE) { spirv-opt -O $a_medias -o $a_medias }
    if ($LASTEXITCODE) { $mal = 1; Remove-Item $a_medias -ErrorAction Ignore; continue }
    Move-Item -Force $a_medias "$PSScriptRoot\shaders\$s.spv"
}
exit $mal
