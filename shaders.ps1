# Compila los tres caminos del trazador juntos para que una edición no deje uno atrasado.
#   ./shaders.ps1              todos
#   ./shaders.ps1 trazador     cálculo, rayos y rayos con reordenación
#   ./shaders.ps1 estabiliza   solo ese
param([Parameter(ValueFromRemainingArguments)][string[]]$solo = @('trazador', 'piel', 'revelado', 'movimiento', 'estabiliza', 'reparte', 'ruleta', 'guia', 'cache', 'fotones'))
. "$PSScriptRoot\entorno.ps1"
$mal = 0
$programas = foreach ($s in $solo) {
    if ($s -eq 'trazador') { 'trazador', 'trazador_rayos', 'trazador_ser' } else { $s }
}
foreach ($s in ($programas | Select-Object -Unique)) {
    $a_medias = "$PSScriptRoot\shaders\$s.$PID.tmp"
    $trazador = $s -in 'trazador', 'trazador_rayos', 'trazador_ser'
    $extra = @()
    if ($s -in 'trazador_rayos', 'trazador_ser') { $extra += '-S', 'rgen', '-DRAYOS' }
    if ($s -eq 'trazador_ser') { $extra += '-DSER' }
    $fuente = if ($trazador) { 'trazador' } else { $s }
    glslang --quiet -V -g0 --target-env vulkan1.3 -I"$PSScriptRoot\shaders" -o $a_medias @extra "$PSScriptRoot\shaders\$fuente.comp"
    # En SER, spirv-opt -O deja a cero las lecturas de fotos en la 5070.
    # El controlador optimiza el trazador al crear la tubería.
    if (!$LASTEXITCODE -and !$trazador) { spirv-opt -O $a_medias -o $a_medias }
    if (!$LASTEXITCODE) { spirv-val --target-env vulkan1.3 --scalar-block-layout $a_medias }
    if ($LASTEXITCODE) { $mal = 1; Remove-Item -LiteralPath $a_medias -ErrorAction Ignore; continue }
    Move-Item -Force -LiteralPath $a_medias -Destination "$PSScriptRoot\shaders\$s.spv"
}
exit $mal
