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

## Where things are

| Folder | What |
|---|---|
| `src/motor` | The engine: Vulkan, scenes, glTF, denoising, video stability |
| `src/cortos` | Films and test scenes |
| `shaders` | GPU programs |
| `benchmark` | Measurements |
| `herramientas` | Tools: live session for agents, Blender export, Colab |

Names and comments in the code are in Spanish. Follow the file you are in.
