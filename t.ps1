# Pasa las pruebas del proyecto.
. "$PSScriptRoot\entorno.ps1"
Push-Location $PSScriptRoot
blood --color never test @args 2>&1 | ForEach-Object { "$_" -replace "\x1b\[[0-9;]*m", '' } | Select-Object -Last 40
$c = $LASTEXITCODE
Pop-Location
exit $c
