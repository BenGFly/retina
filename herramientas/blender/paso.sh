#!/bin/bash
# un paso de Baku con los datos en P_JS, P_ARG y P_T (para poder pasarlo por gpu.ps1 sin líos de comillas)
cd ${ESCENA:?carpeta de la escena de Blender} && ./r.sh "src/$P_JS" "$P_ARG" "$P_T" exporta
