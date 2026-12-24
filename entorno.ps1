# Prepara la consola para trabajar con Retina:  . .\entorno.ps1
# Todo vive dentro de .tools; no se instala nada en el sistema.
$Retina = $PSScriptRoot
# Una rama de trabajo no lleva herramientas: usa las del Retina que la contiene, y su mismo turno de gráfica
$RetinaRaiz = $Retina; while (-not (Test-Path "$RetinaRaiz\.tools\blood")) { $RetinaRaiz = Split-Path $RetinaRaiz; if (!$RetinaRaiz) { throw 'No encuentro .tools\blood' } }
$T = Join-Path $RetinaRaiz '.tools'
$env:PATH = "$T\blood\bin;$T\llvm\bin;$T\vksdk\Bin;$T\oidn\bin;$env:PATH"
$env:BLOOD_CC = "$T\llvm\bin\clang.exe"
$env:VK_LAYER_PATH = "$T\vksdk\Bin"
