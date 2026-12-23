<p align="center"><img src="docs/feria.webp" width="100%" alt="Ten seconds of the Fair benchmark: a candle with eyes, a glass marble, a fur ball, a scaly caterpillar, smoke and a string of lights"></p>

<h1 align="center">Retina</h1>

<p align="center"><b>The organ that turns light into images.</b><br>
A GPU path tracer for animated films, written in <a href="https://github.com/anomalyco/blood">Blood</a>. The first one, as far as we know.</p>

---

Retina follows light ray by ray, like the renderers used for film, and does it on the graphics card with hardware ray tracing. The engine, the scenes and the animation are Blood. It talks to Vulkan directly, with no graphics library in between.

Every frame above comes from one file: [`src/cortos/feria.blood`](src/cortos/feria.blood). No Blender, no imported models, no texture files.

| | |
|---|---|
| ![Fur](docs/fur.jpg) | ![Glass](docs/glass.jpg) |
| ![Candle](docs/candle.jpg) | ![Everything](docs/fair.jpg) |

## What it does

- **Materials**: glass, metal, coated paint, cloth, skin and wax that let light through, procedural scales.
- **Fur and hair**, smoke and fog, flames, thousands of small lights.
- **Real motion blur and depth of field**, traced, not faked afterwards.
- **Steady video**: each frame is merged with its neighbours, so the noise does not shimmer.
- **glTF (GLB)** import with textures, skinning and shape keys.

## Built for agents

Most renderers were designed for a person looking at a window. Retina was designed for an agent in a loop: change something, get an answer it can read, go again.

<p align="center"><img src="docs/agent.webp" width="100%" alt="An agent turns a caterpillar into glass and a spinning top into brass; only those objects are traced again"></p>

```sh
./shaders.ps1; ./c.ps1 cortos.feria.main          # once, see "Run it"
node herramientas/retina.mjs open feria
node herramientas/retina.mjs set object.caterpillar.material=marble_glass
node herramientas/retina.mjs render frame=128 object=caterpillar out=a.png
```

- **The scene stays on the GPU.** It loads once. After that each try costs only the pixels it changes.
- **Re-render one object.** The rest of the frame is kept, and the answer says so when something outside may be out of date.
- **Answers are data.** One line of JSON: how much the picture changed, where, and how long it took. An agent knows whether its edit did anything before opening the image.
- **Flicker is a number.** A model that looks at stills cannot see a video shimmer. `strip` measures it, points to the worst regions and compares with the last try.
- **Mistakes are cheap.** A wrong field changes nothing and the error lists the valid ones. `undo` goes back.
- **Films are code.** Models, materials, animation and cuts live in one Blood file, with no binary project. Agents can write it, people can review the diff, and it recompiles in about two seconds.
- **Several agents, one GPU.** Jobs take turns, so nobody spoils anybody's timings.
- **MCP server included**, with the rendered picture inside the answer. No dependencies.

Point your agent at [AGENTS.md](AGENTS.md) and ask for a film.

## Numbers against Cycles

One animated character, 6.7 million triangles, 2592×1080, denoised, on the same RTX 5070. Seconds per frame with the PNG saved, median without the first frame. Cycles is the one in Blender 5.3, with OptiX.

| Same simplified materials in both | Cycles | Retina | |
|---|---|---|---|
| Medium shot, 64 samples each | 7.13 s | **0.42 s** | 17× |
| Face close-up, Cycles 64 samples, Retina 96 | 11.29 s | **2.39 s** | 4.7× |

The samples are chosen so that Retina leaves no more noise than Cycles. Error of the raw image against a 2,048-sample reference of the same engine: medium shot 4.1 for Retina and 5.2 for Cycles, close-up 7.0 and 7.9 (out of 255).

| With the full materials of the film | Blender | Retina |
|---|---|---|
| GPU memory, peak | 4390 MB | 3358 MB |
| PC memory, peak | 8920 MB | 2475 MB |
| Program on disk | 672 MB | 53 MB |

Read these with care. It is one scene, not every scene. With the same samples Retina is noisier on the close-up, which is why it gets 96 there. The full materials are close but not identical in both. Blender is a whole animation suite, not only a renderer. Method, limits and raw data are in [`benchmark/RESULTADOS.md`](benchmark/RESULTADOS.md) (in Spanish).

The [Fair benchmark](benchmark/feria.py) measures time, error, flicker, memory and size for seven hard cases, so nobody has to trust a claim about an improvement:

```sh
python benchmark/feria.py corre before
python benchmark/feria.py compara before after
```

## Run it

You need Blood 0.0.19, Clang 16 or newer, the Vulkan SDK, [Open Image Denoise](https://www.openimagedenoise.org/) 2.5 and a GPU with ray tracing (`VK_KHR_ray_query`). It has only been tested on NVIDIA: an RTX 5070 on Windows and a Tesla T4 on Linux.

On Windows, put the tools in `.tools/blood`, `.tools/llvm`, `.tools/vksdk` and `.tools/oidn` (see [`entorno.ps1`](entorno.ps1)), then:

```powershell
./shaders.ps1                                             # GPU programs
./c.ps1 cortos.vela.main                                  # the candle short
./salida/cortos.vela.exe 0 371 1 1920 16 2 salida/candle  # first, last, step, width, instants, samples, folder
./video.ps1 salida/candle salida/candle.mp4
```

On Linux, [`herramientas/colab/prepara.sh`](herramientas/colab/prepara.sh) installs what is needed on a clean Ubuntu machine.

## State

This is days old, on top of a language that is itself pre-alpha. It makes finished shots, and it will break. Only NVIDIA has been tried, there is no user interface, and scenes are written in code or exported from Blender.

The code and its comments are in Spanish. Issues and pull requests are welcome in English or Spanish.

## Contributing

Good places to start: other GPUs, better light sampling, more materials, a scene of your own. See [CONTRIBUTING.md](CONTRIBUTING.md).

## What is not Blood

GPU programs are GLSL, because Blood does not generate GPU code. Noise removal is Intel's Open Image Denoise. Linux needs one small C file to load system libraries. Benchmark and export scripts are Python, JavaScript and shell.

[MIT](LICENSE)
