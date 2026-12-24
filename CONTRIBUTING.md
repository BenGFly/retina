# Contributing to Retina

Thanks for looking. Issues and pull requests are welcome in English or Spanish.

## Before you open a pull request

1. Run the tests: `./t.ps1` (Windows) or `blood test` (Linux).
2. If you touched the GPU side, compile the shaders and run `./pruebas.ps1`.
3. If the change affects speed or image quality, measure it with the Fair and paste the table:

   ```sh
   python benchmark/feria.py corre before chispa      # one frame per shot, quick
   python benchmark/feria.py corre after chispa
   python benchmark/feria.py compara before after
   ```

   Compare only on the same GPU, one run right after the other.

If it is about noise, also render the scenes of `cortos.ruidos` it affects, with two seeds (`RUIDOS_SEMILLA`), against a reference with many more rays.

Quality and compatibility come first. An improvement is less error **at the same time**, or less time for the same error. A shortcut that changes the picture has to be optional and off by default.

## Branches, checks and versions

`main` only changes through pull requests. Work on a branch, in your fork if you cannot push here, and open one. It is merged after a review and when the checks pass.

The checks compile the GPU programs and the engine and run `blood test`, on Linux. You can run the same thing with `bash .github/checks.sh`. GitHub's machines have no graphics card, so nothing there looks at the picture: `./pruebas.ps1` and the measurements are still up to you. Say which card you used.

Versions follow [Semantic Versioning](https://semver.org/). While they start with 0, a minor version (0.1 to 0.2) can break scenes, settings or files. If your change does, write it in the [changelog](CHANGELOG.md).

## Where things are

| Folder | What |
|---|---|
| `src/motor` | The engine: Vulkan, scenes, glTF, denoising, video stability |
| `src/cortos` | Films and test scenes |
| `shaders` | GPU programs |
| `benchmark` | Measurements |
| `herramientas` | Tools: live session for agents, Blender export, Colab |

Names and comments in the code are in Spanish. Follow the file you are in.
