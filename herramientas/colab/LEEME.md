# Retina en las gráficas de Google Colab

Las sesiones salen del saldo mensual de tu suscripción de Google. Todo va por `colab.sh` (Git Bash):

```
bash herramientas/colab/colab.sh abre              # la primera libre de G4, L4 y T4
bash herramientas/colab/colab.sh escena planos caida   # las sube juntas
bash herramientas/colab/colab.sh render planos 345-352 salida/nube
bash herramientas/colab/colab.sh cierra            # siempre: abierta gasta aunque no haga nada
```

`compila` hace falta solo si ha cambiado el código desde la última vez. `saldo` dice las unidades que quedan. `SESION=otro` delante permite tener dos abiertas.

## Lo que hay que saber

- **Qué gráfica.** Hacen falta núcleos de trazado: G4 (RTX PRO 6000), L4 o T4. A100 y H100 no los tienen. La G4 y la L4 no siempre están libres; Google contesta con un error 503.
- **No se miden mejoras de velocidad aquí.** Las comparaciones de antes y después se hacen en la 5070, siempre en la misma máquina.
- Colab trae el controlador de NVIDIA, pero Vulkan no lo encuentra. `prepara.sh` escribe el archivo que falta y apunta a `libEGL_nvidia.so.0` (con `libGLX_nvidia.so.0` no arranca sin pantalla).
- Solo se admite una conexión SSH a la vez por sesión. Con `colab exec` se corta si el programa calla 30 s; por eso se usa SSH.
- Lo que hay en la máquina se pierde al cerrarla. `render` trae los PNG al acabar cada tanda: mejor tandas de pocos minutos.
- `mira.py` enseña qué admite una máquina: `colab exec -s retina -f herramientas/colab/mira.py`.

## Instalación (ya hecha en este PC)

El CLI es el oficial de Google, `google-colab-cli` 0.8.1, con su Python 3.12 en `.tools/colab/cli`. Google solo lo da por bueno en Linux y Mac; en Windows funciona todo lo que se usa aquí. La sesión de Google queda en el almacén de credenciales de Windows y se quita con `.tools/colab/cli/Scripts/colab.exe logout`. `.tools/colab/clave` es una clave SSH solo para esto.
