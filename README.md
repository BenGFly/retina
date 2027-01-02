<p align="center"><img src="docs/feria.webp" width="100%" alt="Ten seconds of the Fair benchmark: a candle with eyes, a glass marble, a fur ball, a scaly caterpillar, smoke and a string of lights"></p>

<h1 align="center">Retina</h1>

<p align="center"><b>The organ that turns light into images.</b><br>
A GPU path tracer for animated films, written in <a href="https://github.com/anomalyco/blood">Blood</a>. The first one, as far as we know.</p>

<p align="center"><a href="CHANGELOG.md"><b>What's new, version by version</b></a> · <a href="#run-it">Run it</a></p>

---

Retina follows light ray by ray, like the renderers used for film, and does it on the graphics card with hardware ray tracing. The engine, the scenes and the animation are Blood. It talks to Vulkan directly, with no graphics library in between.

Every frame above comes from one file: [`src/cortos/feria.blood`](src/cortos/feria.blood). No Blender, no imported models, no texture files. To try it in another renderer, there are [three frames as GLB](https://github.com/BenGFly/retina/releases/tag/fair-glb), simplified.

| | |
|---|---|
| ![Fur](docs/fur.jpg) | ![Glass](docs/glass.jpg) |
| ![Candle](docs/candle.jpg) | ![Everything](docs/fair.jpg) |

## What it does

- **Materials**: glass, metal, coated paint, cloth, skin and wax that let light through, procedural scales.
- **Fur and hair**, smoke and fog, flames, thousands of small lights. Strands [thinner than a pixel](#fine-fur) keep most of their detail.
- **Real motion blur and depth of field**, traced, not faked afterwards.
- **Steady video**: each frame is merged with its neighbours, before and after denoising, to calm the [noise and the flicker](#noise).
- **glTF (GLB)** import with textures, skinning and shape keys.

## Noise

An engine that is fast and noisy is just fast at making noise. Every change is judged on the finished picture, after denoising, at **equal time**: what it gains in quality cannot be paid for with milliseconds, or the other way round.

<p align="center"><img src="docs/noise.jpg" width="100%" alt="Four crops, three times each: the previous version, this one with the same rays, and the reference. Wood by a window, a candle, lights on water, and a terrace whose sun was missing before"></p>

Thirteen small scenes, each built around one thing that usually goes wrong ([`src/cortos/ruidos`](src/cortos/ruidos)). This version against the previous one (`eb66b1a`), same time per frame, 960 pixels wide, two seeds, Tesla T4. The reference takes 2,048 rays per pixel, 24 bounces and no brightness limit:

| Scene | Error | Flicker |
|---|---|---|
| Terrace under a sky photo | −95 % | −64 % |
| Dark room, one candle | −43 % | −3 % |
| Glass on a table | −41 % | −10 % |
| Brushed and polished metal | −36 % | −12 % |
| Room lit by a side window | −25 % | −20 % |
| Fur | −24 % | 0 % |
| 300 small lights over water | −23 % | −13 % |
| Wires and nets thinner than a pixel | −17 % | −15 % |
| Leaves and grass | −13 % | −12 % |
| Skin and wax | −12 % | −6 % |
| Smoke | −4 % | −5 % |
| Water drops | −2 % | −2 % |
| Fast motion | −1 % | −2 % |

What changed:

- **The sun of a sky photo was being lost.** That is a bug fix, and the reason for the −95 %.
- **Merging before denoising** (`previos`) gives the denoiser less noise without tracing more rays per frame. Pixels next to a visible lamp skip this step to avoid stray bright dots. With temporal filtering enabled, `Render.nuevo` defaults to one neighbour per side in normal mode and zero with `exacto: true`. You can override either default, for example with `previos: 1`.
- **A light cache** (`cache`): bounced rays read the light that other rays of the same frame already found on matte surfaces. It pays in interiors. In cheap scenes it costs a little more than it gives back, and it is an approximation: `cache: 0` or `exacto: true` turns it off.
- **Real light is no longer cut off.** The limit for bright bounced light was so low that reflections and light through glass came out dull. It went from 12 to 100, and bounces from 6 to 12. The glass, the candle and the terrace have some more grain of their own in exchange (between 17 % and 37 %, already counted in the table).
- **Better choice of lamps** when there are many, and cheaper denoiser guides (17 ms less per frame).

Added after that table, also at equal time:

- **Fast objects leave fewer repeated edges.** Objects move in steps inside the shutter, and each step now fills its own stretch of the path. In the fast scene, error drops another 21 % and flicker another 23 %. Blending the outer edge with the background and keeping the shadow from running ahead cuts error by another 9 % and flicker by 10 %. [Fast fur and moving parts](#fast-fur-and-moving-parts) can also use more poses with the same rays.
- **Smoke** has 7 % less noise and 3 % less error.

Not about noise: compiled GPU programs are now kept on disk. On a cloud T4, opening a scene again went from 8-14 seconds to under one. On a PC where NVIDIA's driver already does this, it changes nothing. After that, loading itself got faster too: on that T4, opening Blender's Classroom again went from 2.6 to 0.6 seconds, and a chess set with 33 textures from 8.2 to 3.9.

**New, and optional: caustics.** The bright patterns that glass and water throw were mostly missing. `causticas: 163840` sends that many photons per step from the lights through the glass. In the same time, error drops another 38 % on the water drops and 37 % on the glass. It is off by default because the drops flicker 6 % more, and the patterns are still softer than they should be.

<p align="center"><img src="docs/caustics.jpg" width="100%" alt="A water drop on a leaf and a glass ball, three times each: without photons, with photons, and the reference"></p>
<p align="center"><sub>Without photons, with photons, reference.</sub></p>

### Independent frame ranges

When splitting a film between workers, compute `let lote = motor.lote(first, last, shot)` once per inclusive range. Pass it to `r.fotograma(mut e, n, pose, lote)` for each output frame. The pure function `shot(n: u32) -> u32` must match `Camara.toma` throughout that frame, including up to four frames beyond the range. Leave out the argument if a cut falls inside the shutter or the shot is unknown.

The stabilizer can then skip neighbours from other shots at the two ends of the range. It still prepares the next shot on a continuous run. Raw frame storage, region renders and interlaced detail 2 keep the full window. See [the Fair](src/cortos/feria.blood) for an example.

### Sharper edges on stills

In Blood, set `auxiliares_nitidos: true` in `Ajustes` for an opaque scene with `obturador: 0.0` and `lente: 0.0`. Retina averages the surface normal at the centre of each pixel with the normal from all its samples, giving each half the weight. It still filters the material colour and skips the normal filter. This can save time and bring out corners. Fine edges may show more noise or shimmer in motion.

The option is off by default. The usual filters stay in place with depth of field, an open shutter, fog, smoke, hair, transparency, glass, sharp metal, neighbouring frames or raw frame storage. It has no effect with `limpiar: false`.

## Fine fur

Strands thinner than a pixel came out smeared, however many samples they got: the denoiser took them for noise. With `detalle: 2` Retina traces and cleans at twice the size, keeps the width and energy of each strand, and follows the fur as one object from frame to frame.

<p align="center"><img src="docs/fine_fur.jpg" width="100%" alt="The same crop of fur three times: before, with strands smeared; after, in the same time, with most strands visible; and the reference with 2,048 rays per pixel, still sharper"></p>

Fur shot of the Fair, 960 pixels wide, four frames against a reference with 2,048 rays per pixel, RTX 5070:

| Fur only | Before | Twice the rays | `detalle: 2` |
|---|---|---|---|
| Rays per pixel | 32 | 64 | 32 |
| Time per frame | 353 ms | 661 ms | 359 ms |
| Fine detail kept | 44 % | 48 % | **68 %** |
| Error (RMS, of 255) | 6.2 | 5.5 | 5.7 |
| Flicker | 5.9 | 5.3 | 5.3 |
| GPU memory | 259 MB | 259 MB | 595 MB |

The limits: it more than doubles the memory, and it only pays off when strands are thinner than a pixel. In the same shot at 1920 it takes 27 % longer and gains almost nothing, so it is off by default. The reference also uses `detalle: 2`. To repeat it:

```powershell
$env:FERIA_DETALLE=2; ./salida/cortos.feria.exe 92-99 960 8 1 salida/fur 3 8
```

### Fast fur and moving parts

When a fox shakes its head, the tips of its ears can cross dozens of pixels between two poses. With `detalle: 2`, Retina can spread each pixel's four subpixels over two or four poses per step. This makes the individual copies of a strand harder to see. The ray count stays the same, but preparing the extra poses takes time.

Retina checks the motion of visible meshes, including strand tips, roots and centres. A jump of more than five output pixels per step can trigger the extra poses. The test accounts for focus and the size of the moving part. When fur triggers it, only the tiles swept by moving fur and a margin around them use those poses. Elsewhere all four subpixels still see the middle of the step. A separate fix keeps neighbouring frames from leaving a trace of fur on the background it just uncovered.

This runs automatically with an open shutter, `detalle: 2` and 2–15 steps (`trozos`, normally 16). Set `entrelazar: false` to turn it off. Retina skips it in live sessions, in exact mode (`exacto: true`), when saving or reusing raw frames, with `reparto` or `cristal` above 1, and when `guia`, `ruleta` or photon caustics are active.

## Built for agents

[Agent skills](skills/) include runnable examples for scenes, continuity, GLB imports, sprite sheets and engine changes.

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
- **Check a cut before rendering.** [`continuity`](docs/continuity.md) (`node herramientas/retina.mjs continuity tracks=...`, Spanish alias `continuidad`, plus the MCP `continuity` tool) follows projected points from a Blood scene on the CPU. With FFmpeg it can also flag unexpected cuts and holds in a finished video and return the frames around them.
- **Mistakes are cheap.** A wrong field changes nothing and the error lists the valid ones. `undo` goes back.
- **Films are code.** Models, materials, animation and cuts live in one Blood file, with no binary project. Agents can write it, people can review the diff, and it recompiles in about two seconds.
- **Several agents, one GPU.** Jobs take turns, so nobody spoils anybody's timings.
- **MCP server included**, with the rendered picture inside the answer. No dependencies.

Point your agent at [AGENTS.md](AGENTS.md) and ask for a film. For a game, try [Faro](c_api/faro/README.md), a robot with a pre-rendered walk in eight directions. You can play it offline from a single sprite sheet.

## Against Cycles

We rendered three eight-frame shots on a Tesla T4. Both engines used the same scene and the same reference for each frame, a 4,096-sample Cycles render without denoising. We set the reflection thresholds on the **first** Spheres seed. This table uses the **second** seed for all three shots, Retina 7757 and Cycles 5741.

Retina used `exacto: true`, 512 samples and two neighbours on each side in all three shots. Both engines used Open Image Denoise on the GPU. Retina combined frames only after denoising. Blender 5.3.1 ran Cycles with OptiX and denoised each frame separately. We chose the Cycles sample counts by time alone. Each row is one eight-frame run. Average frame times varied between runs. In this table Cycles took up to 4.52% longer per frame. Adaptive counts are limits. Lower error and flicker are better.

<!-- held-out -->
| Shot | Engine | Samples | ms/frame | Error | Flicker |
|---|---|---:|---:|---:|---:|
| Corridor 512 × 288 | Retina | 512 | 947.14 | 0.02024372 | 0.02052207 |
|  | Cycles fixed | 71 | 989.96 | 0.03003800 | 0.03024906 |
|  | Cycles adaptive | 74 | 953.87 | 0.02963248 | 0.02982289 |
| Gallery 512 × 288 | Retina | 512 | 478.03 | 0.00369475 | 0.00360488 |
|  | Cycles fixed | 71 | 496.08 | 0.00502980 | 0.00488171 |
|  | Cycles adaptive | 71 | 496.30 | 0.00512453 | 0.00495821 |
| Spheres 160 × 100 | Retina | 512 | 93.20 | 0.00079174 | 0.00064808 |
|  | Cycles fixed | 165 | 93.84 | 0.00102099 | 0.00082536 |
|  | Cycles adaptive | 146 | 93.21 | 0.00116566 | 0.00098823 |
<!-- /held-out -->

The previous table had Retina behind on Spheres. Tracking a surface across frames can smear a reflection that moves across it. In exact mode Retina now gives neighbours less weight when a glossy surface moves or turns relative to the camera. On this seed the error fell from 0.00159881 to 0.00079174 and flicker from 0.00126807 to 0.00064808. Both interiors kept the same pixels.

This comparison covers three short shots on one older card. **It does not make Retina a faster Cycles.** In Blender's Classroom, 70 of 78 materials lost features on export.

- In a separate shot with moving clearcoat and metal reflections, **768 samples without neighbours still gave less error and flicker**. The static version stayed identical.
- That rule misses a reflection that changes only because the reflected object moves while the camera and the reflecting surface stay still, and it skips ordinary glass with transmission above 0.5. Since [#48](https://github.com/BenGFly/retina/pull/48) Retina looks for those reflections with one more ray per pixel, also outside exact mode.
- A separate [test without denoising](benchmark/datos/shots/unfiltered.json) gave Cycles lower error in all 19 scenes at the same 4,096 samples per pixel. The median Retina-to-Cycles error ratio was 1.97. It reached 6.5 on `piel`, 8.2 on `metal07` and a maximum of 20.2 on `textura`.
- The timings include one GLB export spread over eight frames. Startup and loading are excluded. In an earlier Corridor run, loading and shutdown took about 30 seconds.

[Method, both seeds, controls and GPU timings](benchmark/SHOTS.md) · [Per-frame data](benchmark/datos/shots) · [Earlier tests in Spanish](benchmark/RESULTADOS.md)

Run `python benchmark/shots.py` to check the records and rebuild the tables in memory. The [Blender script](benchmark/render_shots.py) can regenerate the scenes, render Cycles and measure its results today. The Retina CLI and Blender add-on are awaiting release. The Retina side can be rerun when the CLI ships with 0.1.

The [Fair benchmark](benchmark/feria.py) measures time, error, flicker, memory and size for seven hard cases, so nobody has to trust a claim about an improvement:

```sh
python benchmark/feria.py corre before
python benchmark/feria.py compara before after
```

[`benchmark/carga.py`](benchmark/carga.py) compares how long two versions take to open a GLB, and checks that the picture is the same:

```sh
python benchmark/carga.py 5 ../before . scene.glb --imagen
```

The first run warms up each build. The table shows median load time and peak GPU memory for the remaining runs. A change of GPU, mesh count, object count or image count stops the comparison. With `--imagen`, each run must write a fresh PNG and every PNG for the same scene must match byte for byte.

## Run it

On Apple Silicon, the optional [native Metal renderer](metal/README.md) has a separate build and command line. Vulkan remains the default.

The GPU remains the default. For the experimental [CPU renderer](#cpu-renderer), skip the GPU setup below.

You need [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30), Clang 16 or newer, the [Vulkan SDK](https://vulkan.lunarg.com/sdk/home), [Open Image Denoise](https://www.openimagedenoise.org/) 2.5, [Node.js](https://nodejs.org/) 22+ for the CLI/MCP/continuity tools, [FFmpeg](https://ffmpeg.org/) for the videos and a GPU with ray tracing (`VK_KHR_ray_query`). It has only been tested on NVIDIA: an RTX 5070 on Windows and a Tesla T4 on Linux.

### Windows 10 or 11

Install the tools. The second line is Microsoft's C++ tools and the Windows SDK, several GB that Blood needs to link:

```powershell
winget install Git.Git Microsoft.PowerShell LLVM.LLVM KhronosGroup.VulkanSDK Gyan.FFmpeg
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Open a new PowerShell 7 window (`pwsh`). Blood and Open Image Denoise go inside the project:

```powershell
git clone https://github.com/BenGFly/retina.git
cd retina
mkdir .tools/blood, .tools/oidn
curl.exe -Lo .tools/blood.zip https://github.com/anomalyco/blood/releases/download/v0.0.30/blood-0.0.30-windows-x86_64.zip
curl.exe -Lo .tools/oidn.zip https://github.com/RenderKit/oidn/releases/download/v2.5.1/oidn-2.5.1.x64.windows.zip
tar -xf .tools/blood.zip -C .tools/blood
tar -xf .tools/oidn.zip -C .tools/oidn --strip-components 1
```

Then compile and render the candle short:

```powershell
. ./entorno.ps1                                           # finds the tools, once per window
blood pkg fetch                                           # two Blood packages, only the first time
./shaders.ps1                                             # GPU programs
./c.ps1 cortos.vela.main                                  # the candle short
./salida/cortos.vela.exe 0 371 1 1920 16 2 salida/candle  # first, last, step, width, instants, samples, folder
./video.ps1 salida/candle salida/candle.mp4
```

To keep LLVM and the Vulkan SDK out of the system, put them in `.tools/llvm` and `.tools/vksdk`: those come first.

### Linux

[`herramientas/colab/prepara.sh`](herramientas/colab/prepara.sh) installs what is needed on a clean Ubuntu machine.

### Render a GLB

Build [the generic short](src/cortos/glb.blood) after compiling the shaders. This example writes frames 0, 6 and 12 to `salida/glb`.

```powershell
./c.ps1 cortos.glb.main
./gpu.ps1 './salida/cortos.glb.exe benchmark/datos/shots/moving/scene.glb salida/glb 0 12 6 640 4 4 0 Camera'
```

The arguments are `file.glb [folder] [first] [last] [step] [width] [shutter steps] [samples per step] [neighbours] [camera]`. The range is inclusive. Defaults are the full animation at 24 fps (frame 0 for a still), step 1, width 960 (64–1920), 8 steps and 16 samples (1–64 each), and 0 neighbours (0–4). Frame 0 is `10000.png`.

Retina uses the first perspective camera unless you name one. A missing named camera fails. With no camera it fits one view to up to 49 poses across the animation, including skin and shape keys. Fast motion between samples can still leave the frame. The studio sky and sun stay on. Imported punctual lights follow their nodes. Without them, an emissive sphere adds direct light and reflections while staying hidden from the camera.

For a live session, set `GLB_FILE` and optionally `GLB_CAMARA` in the environment, then run `node herramientas/retina.mjs open glb`. Check the import warnings for skipped features. `cortos.glb` supports Vulkan only; for a CPU still of a GLB, use `cortos.carga scene.glb --cpu frame.png ...`.

### CPU renderer

On x86-64 Linux, install Blood 0.0.30, Clang 16 or later, LLD and Git. From the repository root:

```sh
blood pkg fetch
mkdir -p salida
blood build cortos.prueba.main --release -o salida/prueba
blood build cortos.carga.main --release -o salida/carga
salida/prueba --cpu salida/prueba.png 320 8 4 simd
salida/carga benchmark/datos/shots/spheres/scene.glb --cpu salida/spheres.png
blood test
python3 benchmark/cpu.py
```

For long CPU renders, build the loader with full link-time optimization. It takes longer to compile but lets the compiler inline vector math across packages. The render arguments are the same.

```sh
blood build cortos.carga.main --release --opt 3 --lto full -o salida/carga
```

The material demo and GLB loader accept `--cpu output.png [width] [samples] [workers] [simd|scalar] [oidn] [roulette]`. The defaults are 320 pixels wide, 8 samples per pixel, 4 workers and SIMD. Height is floor(width × 9/16). Both trace one pose with up to five bounces. The CPU path honors camera lens shift and the near plane. Omit the switch for the original GPU behavior. CPU runs need no Vulkan loader, driver, shaders or external denoiser.

For stills, append `roulette` after the mode or after `oidn` to stop low-energy paths probabilistically. For example, run `salida/carga scene.glb --cpu frame.png 2048 14 8 simd oidn roulette`. This keeps the requested number of camera samples and the five-bounce limit. It rescales surviving paths to compensate for early termination. It can add noise in indirectly lit areas, especially at low sample counts. Omit `roulette` for the original sampling policy. Compare timings with the same scene, sample count, worker count and denoiser.

From a film, call `motor.cpu.fotograma(e, a, motor.cpu.Opciones { hilos: 4, vectorial: true })` inside `provide { std.tasks.PoolTasks }`. Pass a posed `motor.Escena` with valid indices and positive dimensions and sample count. The result is opaque RGBA8 for `motor.png.codifica_rgb`. The still path uses `ancho`, `alto`, `muestras`, `rebotes`, `rebotes_humo`, `semilla`, `busca_cielo`, `filtro_pixel`, `ancho_filtro`, `detalle`, `tope` and `causticas`. Set `limpiar: false` or `exacto: true` to bypass the CPU bilateral filter. Each call expands instances into world-space geometry and gives workers interleaved rows with per-pixel random streams. On triangle-only scenes with at least 32 triangles, SIMD uses a binned surface-area heuristic to group triangles and tests four child bounds at once, visiting the nearest first. It keeps the scalar face order for sampling lights and breaking ties. Axis-parallel rays and full traversal stacks use the binary traversal. Small scenes and scenes with swept curves keep the original binary builder. SIMD still tests up to four triangles per triangle-only leaf. The wide tree uses extra memory and build time, which can outweigh the savings on very small renders.

For animated shots, pass `--cpu frame output.png [width] [shutter steps] [samples per step] [neighbors] [adaptive limit] [oidn]` to the Fair or Candle. Defaults are 320, 1, 2, 0 and 1. These use four workers, SIMD and the film aspect ratio. Each step calls the original pose function and rebuilds the BVH. `motor.cpu.animado` uses `fps`, `obturador`, `trozos` and `semilla_fija`, accumulating linear light before grading.

```sh
blood build cortos.feria.main --release -o salida/feria
blood build cortos.vela.main --release -o salida/vela
salida/feria --cpu 95 salida/fur.png 120 1 2
salida/vela --cpu 130 salida/candle.png 120 2 2
```

Append `oidn` after all numeric and mode arguments for guided CPU denoising. For example, `salida/prueba --cpu salida/clean.png 320 8 4 simd oidn`. Install Open Image Denoise and put its libraries on the loader path (`LD_LIBRARY_PATH` on Linux). The explicit option fails if the library is missing. The default bilateral filter needs no external library.

With at least eight shutter steps, `reparto` (1–16) allocates additional samples to noisy 2×2 blocks using variance from previous steps. `cristal` can increase sampling behind glass. Set `estabiliza` (0–4) for neighboring frames and `Opciones.ultimo` to the last valid frame of the film. Neighbors are retraced for every output frame. `causticas` sets the number of photons per step for solid glass, disabled by default and in exact mode.

For animated renders with at least four shutter steps, enable `guia` for learned diffuse and glossy directions and emissive triangle selection or `ruleta` for variance-based path termination. Both default off in `Ajustes`. With eight or fewer samples across the shutter, roulette preserves the first five bounces. At that budget the directional guide has to beat the material sampling estimate before it can steer paths. The indirect light cache learns between steps. Set `cache: 0` to disable reuse. Exact mode disables all three. These techniques can increase error. Compare the two configurations on the noise suite with `python3 benchmark/cpu_ruido.py` (NumPy and Pillow).

With stabilization enabled, `previos` sets the radius before denoising (automatic uses one frame outside exact and archive modes). The combined radius is capped at four. Motion tracking uses a deterministic center ray, triangle coordinates across rigid transforms, morphs and skinning, and segment coordinates on swept strands. Transparent layers with less than half coverage are skipped. For moving hair, `entrelazar` can split pixels across shutter phases at detail 2 with 2–15 steps. It requires a nonzero shutter, fixed sampling, no guiding, adaptive roulette or caustics, and neither exact nor archive mode.

For the Fair and Candle, use `abierta WIDTH --cpu` for a persistent JSON session. With the binaries above:

```sh
node herramientas/retina.mjs open vela width=96 exe=salida/vela --cpu
node herramientas/retina.mjs render frame=130 out=salida/live.png
node herramientas/retina.mjs close
python3 benchmark/cpu_sesion.py
```

Live sessions retain filtered linear RGB before grading (up to twelve frames, with a soft 256 MiB budget). Grading edits reuse these pixels. A region update after a scene edit can leave the rest stale. Check `aproximada` and request `entera: true` to refresh. Only complete frames can be saved. Example JSON commands for an open Candle session:

```json
{"orden":"guarda","n":130,"sale":"salida/vela.rcpu"}
{"orden":"recupera","n":130,"de":"salida/vela.rcpu"}
```

Use the same scene, edits and sampling settings for recovery. RCPU files use Zstandard by default and contain no GPU guides. They cannot be exchanged with GPU archives. Recreate them after changing film code, assets or animation because the key does not cover every change.

Build other programs with the same `blood build cortos.NAME.main --release -o salida/NAME` command. Prepend `--cpu` to the usual batch arguments for Camaleon and the noise suite. The hair and texture demos write to their usual PNG paths.

```sh
salida/ruidos --cpu ventana 0-1 96 1 2 salida/ventana
salida/pelo --cpu 0 64 1 1
salida/texturas --cpu 0 2 64
```

| Area | CPU implementation | Differences from GPU |
|---|---|---|
| Geometry | Smooth normals, UVs, morphs, skinning, tapered swept spheres by default or explicit `GeometriaPelo.Tubos` | Dense fur and repeated instances can use substantial memory. |
| Materials | Trilinear mipmaps, 16-bit and float originals, alpha, normal maps, rough reflections, refraction, thin sheets, coat, skin random walk, cloth sheen and fiber scattering | Layered GGX and four-lobe fiber scattering use different sample sequences. Texture footprints, bump mapping and fine-strand sunlight can differ. |
| Lighting | Five lamp shapes, specular lamp hits, mesh emission, shadows, HDR panorama importance sampling, fog, smoke scattering and solid-glass photon mapping | CPU samples each lamp separately. Photon placement, offsets and subsurface gathering use CPU geometry and sampling. Cache updates use a deterministic pixel order. |
| Sampling and output | Scrambled Sobol pixel and lens samples, adaptive sampling, shutter averaging, guided OIDN or bilateral filtering, bloom, AgX, vignette and grain | Different random streams after camera sampling. Reprojection follows the front glass surface. Explicit polygon tubes only track rigid motion. |
| Live sessions | List, inspect, edit, undo, render, crop and measure strips in the Fair and Candle | CPU-only frame archives. Partial renders are approximate. History and object bounds span the strip. |

CPU and Vulkan image quality and temporal stability have not been validated against each other. To check for regressions, build the eight programs on the base and candidate revisions using the same compiler. Put each set in its own directory under the short names above. Run from the project root with compiled shaders:

```sh
python3 benchmark/cpu_compat.py salida/base salida shaders
```

This compares exit status and output without `--cpu`, with and without shader files, using a Vulkan loader with drivers disabled. It verifies that GPU startup failures cannot silently select CPU. To additionally compare rendered frames, append `--gpu` on a Vulkan ray tracing machine with NumPy and Pillow. The test checks identical base and candidate GPU RGB pixels on three frames per noise scene and prints CPU vs GPU RGB and frame-difference RMSE. It uses fixed seeds, 32 samples per pixel and no denoising. Sampling noise contributes to both errors.

`benchmark/cpu.py` checks identical PNG bytes across both kernels and worker counts for each scene. It reports the median of five runs after one warm-up per configuration. Timing includes BVH construction, tracing and conversion to RGBA8, excluding scene loading, PNG compression and disk I/O.

## State

This is days old, on top of a language that is itself pre-alpha. It makes finished shots, and it will break. **It cannot replace Cycles today.** What is missing, in the order we are working on it:

- **Materials**: only part of Blender's Principled BSDF is covered. Node graphs have to be baked to textures or rewritten.
- **Scenes**: write them in Blood or [render a GLB](#render-a-glb). A Blender add-on is in development.
- **Caustics** are optional, a bit soft, and flicker slightly.
- **Motion blur** is continuous for the camera. Objects move in steps inside the shutter. Smoothing between those steps needs at least one neighbour frame. The fastest fur can still leave fine lines, and moving patterns in the same tiles can lose some detail.
- **Shortcuts**: films use a few to save time (the light cache, a brightness limit, scales without fine relief on bounced light). `exacto: true` turns all of them off, and anything that renders Blender scenes will use it by default.
- **Long submissions**: Windows resets the graphics driver when one submission takes about two seconds, so heavy frames are traced in shorter ones. Something very expensive that enters the picture halfway through a frame, in a very fast pan at 4K with 128 samples per step or on a card much slower than a Tesla T4, can still go over.
- **Hardware**: only NVIDIA has been tried, and there is no user interface.

The rule from here on: quality and compatibility first, speed after.

The code and its comments are in Spanish. Issues and pull requests are welcome in English or Spanish.

## Contributing

Good places to start: a material that does not match Cycles, other GPUs, better light sampling, a scene of your own. See [CONTRIBUTING.md](CONTRIBUTING.md).

## What is not Blood

GPU programs are GLSL, because Blood does not generate GPU code. Noise removal is Intel's Open Image Denoise. Linux needs one small C file to load system libraries. Benchmark and export scripts are Python, JavaScript and shell.

[MIT](LICENSE). A few shading rules are adapted from Cycles and keep their own notices: see [THIRD_PARTY.md](THIRD_PARTY.md).
