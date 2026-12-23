# Mide el pico de memoria de la gráfica y del PC mientras trabaja un programa.
#   ./vigila.ps1 -Exe ruta -Lista "a b c" -Json salida.json          lanza el programa y lo mide
#   ./vigila.ps1 -Proceso ba-daemon -Fin parar.txt -Json salida.json  mide uno ya abierto hasta que exista parar.txt
param([string]$Exe, [string]$Lista, [string]$Proceso, [string]$Fin, [string]$Json, [string]$Log)
function Lee-Grafica { ((nvidia-smi --query-gpu=memory.used,power.draw,temperature.gpu --format=csv,noheader,nounits) -split ',') | ForEach-Object { [double]$_.Trim() } }
$ini = 1..5 | ForEach-Object { (Lee-Grafica)[0]; Start-Sleep -Milliseconds 150 }
$base = ($ini | Measure-Object -Minimum).Minimum
$pg = $base; [double]$ram = 0; $vatios = @(); $grados = 0; $reloj = [Diagnostics.Stopwatch]::StartNew()
if ($Exe) { $p = Start-Process $Exe -ArgumentList $Lista -PassThru -NoNewWindow -RedirectStandardOutput $Log; $null = $p.Handle }
while ($true) {
  $g = Lee-Grafica; $pg = [math]::Max($pg, $g[0]); $vatios += $g[1]; $grados = [math]::Max($grados, $g[2])
  if ($Exe) { $p.Refresh(); if ($p.HasExited) { break }; $ram = [math]::Max($ram, [double]$p.PeakWorkingSet64) }
  else { $s = (Get-Process $Proceso -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum; $ram = [math]::Max($ram, [double]$s); if (Test-Path $Fin) { break } }
  Start-Sleep -Milliseconds 100
}
[ordered]@{ segundos = [math]::Round($reloj.Elapsed.TotalSeconds, 2); vram_antes_mb = $base; vram_pico_mb = $pg; vram_suya_mb = $pg - $base; ram_pico_mb = [math]::Round($ram / 1MB); vatios_medios = [math]::Round(($vatios | Measure-Object -Average).Average); grados_max = $grados; salida = $(if ($Exe) { $p.ExitCode } else { 0 }) } | ConvertTo-Json | Tee-Object $Json
