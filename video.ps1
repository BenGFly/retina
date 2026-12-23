# Une los fotogramas de una carpeta en un MP4.   ./video.ps1 salida/vela salida/lumbre.mp4 [fps]
param([Parameter(Mandatory)][string]$Carpeta, [Parameter(Mandatory)][string]$Salida, [int]$Fps = 24)
$primero = (Get-ChildItem "$Carpeta/1*.png" | Sort-Object Name | Select-Object -First 1).BaseName
if (-not $primero) { throw "No hay fotogramas en $Carpeta" }
ffmpeg -v error -y -framerate $Fps -start_number $primero -i "$Carpeta/%05d.png" -vf "crop=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart $Salida
if ($LASTEXITCODE) { throw "ffmpeg ha fallado" }
Get-Item $Salida | Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
