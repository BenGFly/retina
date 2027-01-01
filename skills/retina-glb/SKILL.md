---
name: retina-glb
description: Import Blender GLB assets into Retina, check a CPU still, or render an animated camera range on Vulkan.
---

# retina-glb

Run from a [Retina](https://github.com/BenGFly/retina) checkout. See [AGENTS.md](https://github.com/BenGFly/retina/blob/main/AGENTS.md) for the canonical workflow and [Blood v0.0.23](https://github.com/anomalyco/blood/blob/v0.0.23/skills/blood/SKILL.md) for language guidance. Match the tag to package.blood if the checkout differs.

Preserve the source asset. Start with a bundled control to separate setup failures from import failures. On Linux:

```sh
mkdir -p salida
blood build cortos.carga.main --release -o salida/carga
salida/carga benchmark/datos/shots/spheres/scene.glb --cpu salida/spheres.png 96 2 4 simd
```

Expect a 96 × 54 PNG. Substitute the absolute asset path and a new output. Review import warnings before changing materials. Check silhouette, texture orientation, lighting and camera against the source.

For animation use Vulkan and [the GLB film](https://github.com/BenGFly/retina/blob/main/src/cortos/glb.blood). With shaders ready in PowerShell:

```powershell
./c.ps1 cortos.glb.main
./gpu.ps1 './salida/cortos.glb.exe benchmark/datos/shots/moving/scene.glb salida/glb 0 12 6 640 4 4 0 Camera'
```

Check frames 0, 6 and 12 (10000.png, 10006.png, 10012.png). Confirm camera name, scale and motion before reducing the stride to one. For live edits set GLB_FILE and optionally GLB_CAMARA before opening glb with herramientas/retina.mjs. Close it after review. Report skipped features alongside the rendered paths.
