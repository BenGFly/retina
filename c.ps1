# Compila un programa de Retina:  .\c.ps1 cortos.vela.main [nombre]  -> salida\cortos.vela.exe o salida\nombre.exe
param([string]$entrada = 'cortos.vela.main', [string]$nombre = "", [int]$lineas = 60)
. "$PSScriptRoot\entorno.ps1"
Push-Location $PSScriptRoot
$exe = "salida\" + ($entrada -replace '\.main$', '') + ".exe"
if ($nombre) { $exe = "salida\$nombre.exe" }
$todo = blood --all-errors --color never build $entrada -o $exe 2>&1
$c = $LASTEXITCODE
$todo | ForEach-Object { "$_" -replace "\x1b\[[0-9;]*m", '' } | Select-Object -First $lineas
Pop-Location
exit $c
