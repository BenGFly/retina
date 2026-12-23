# Prepara la consola para trabajar con Retina:  . .\entorno.ps1
# Todo vive dentro de .tools; no se instala nada en el sistema.
$Retina = $PSScriptRoot
$T = Join-Path $Retina '.tools'
$env:PATH = "$T\blood\bin;$T\llvm\bin;$T\vksdk\Bin;$T\oidn\bin;$env:PATH"
$env:BLOOD_CC = "$T\llvm\bin\clang.exe"
$env:VK_LAYER_PATH = "$T\vksdk\Bin"
