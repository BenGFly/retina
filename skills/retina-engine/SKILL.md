---
name: retina-engine
description: Modify Retina rendering code or shaders, diagnose regressions, and benchmark speed, noise and quality.
---

# retina-engine

Run from a [Retina](https://github.com/BenGFly/retina) checkout. See [AGENTS.md](https://github.com/BenGFly/retina/blob/main/AGENTS.md) for the canonical workflow and [Blood v0.0.23](https://github.com/anomalyco/blood/blob/v0.0.23/skills/blood/SKILL.md) for language guidance. Match the tag to package.blood if the checkout differs.

Read [contribution requirements](https://github.com/BenGFly/retina/blob/main/CONTRIBUTING.md) and locate the subsystem on the agent guide’s engine map. Record the revision, Blood version, GPU, driver, scene, seeds and settings. Install NumPy and Pillow with `python -m pip install numpy Pillow`. Build the shaders and `cortos.feria.main` before each measurement (on Windows, `./shaders.ps1` then `./c.ps1 cortos.feria.main`). Reserve the GPU exclusively for both runs. Capture the baseline before editing.

`chispa` times one frame per shot. For flicker, use `rapida` for both runs (five consecutive frames per shot). For error, run `python benchmark/feria.py referencia` once for the matching scene version and width before measuring.

```sh
python benchmark/feria.py corre before chispa
```

Keep shaders/comun.glsl aligned with src/motor/instante.blood. Rebuild coupled motion, skinning and stabilization shaders together. Add a focused regression covering the failing case. Run blood test on Linux or ./t.ps1 on Windows. For GPU changes run `./shaders.ps1`, build the executables listed in `pruebas.ps1` with `./c.ps1`, then run `./pruebas.ps1` on the Vulkan test machine. Rebuild the candidate before measuring on the same GPU.

```sh
python benchmark/feria.py corre after chispa
python benchmark/feria.py compara before after
```

For noise, isolate the symptom in [the noise suite](https://github.com/BenGFly/retina/blob/main/src/cortos/ruidos.blood). For example, on PowerShell:

```powershell
./c.ps1 cortos.ruidos.main
$env:RUIDOS_SEMILLA = '17'
./gpu.ps1 './salida/cortos.ruidos.exe ventana 0-6 960 8 2 salida/ventana17'
```

Repeat with a second seed in its own folder and compare both against a high-sample reference. Report per-shot time, error, flicker, memory and size. Compare error at equal time or time at equal error. Name any untested devices or paths.
