# Turno para la gráfica: ejecuta una orden cuando nadie más la está usando.
#   ./gpu.ps1 './salida/cortos.comprueba.exe'
# Úsalo siempre que lances un render o midas tiempos: dos a la vez falsean las medidas de los dos.
param([Parameter(Mandatory)][string]$Orden, [int]$EsperaMax = 1800)
. "$PSScriptRoot\entorno.ps1"
New-Item -ItemType Directory -Force "$PSScriptRoot\salida" | Out-Null
# Si alguien está usando el PC para otra cosa, aquí no se lanza nada: `salida\pc_ocupado.txt` lleva desde qué hora. Usa Colab.
function Test-Ocupado { $f = "$PSScriptRoot\salida\pc_ocupado.txt"; (Test-Path $f) -and (Get-Date) -ge [datetime](Get-Content $f -TotalCount 1) }
$t = [Diagnostics.Stopwatch]::StartNew(); $cerrojo = $null
while (-not $cerrojo) {
  if (Test-Ocupado) { throw 'Alguien está usando la gráfica (salida\pc_ocupado.txt): hazlo en Colab, herramientas\colab\LEEME.md' }
  try { $cerrojo = [IO.File]::Open("$PSScriptRoot\salida\gpu.turno", 'OpenOrCreate', 'ReadWrite', 'None') }
  catch { if ($t.Elapsed.TotalSeconds -gt $EsperaMax) { throw 'La gráfica sigue ocupada' }; Start-Sleep -Milliseconds 500 }
}
Push-Location $PSScriptRoot
try { Invoke-Expression $Orden; $c = $LASTEXITCODE } finally { Pop-Location; $cerrojo.Close() }
# Si detrás viene otra orden de la misma tanda, deja pasar antes a quien estuviera esperando
Start-Sleep -Milliseconds 700
exit $c
