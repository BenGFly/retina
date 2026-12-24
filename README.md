<p align="center"><img src="docs/feria.webp" width="100%" alt="Ten seconds of the Fair benchmark: a candle with eyes, a glass marble, a fur ball, a scaly caterpillar, smoke and a string of lights"></p>

<h1 align="center">Retina</h1>

<p align="center"><b>The organ that turns light into images.</b><br>
A GPU path tracer for animated films, written in <a href="https://github.com/anomalyco/blood">Blood</a>. The first one, as far as we know.</p>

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
- **Neighbour frames are merged before denoising too** (`previos`), so the denoiser gets less noise without tracing more rays. Next to a lamp in view this used to leave stray bright dots, so those pixels now skip it. Off with `exacto: true`.
- **A light cache** (`cache`): bounced rays read the light that other rays of the same frame already found on matte surfaces. It pays in interiors. In cheap scenes it costs a little more than it gives back, and it is an approximation: `cache: 0` or `exacto: true` turns it off.
- **Real light is no longer cut off.** The limit for bright bounced light was so low that reflections and light through glass came out dull. It went from 12 to 100, and bounces from 6 to 12. The glass, the candle and the terrace have some more grain of their own in exchange (between 17 % and 37 %, already counted in the table).
- **Better choice of lamps** when there are many, and cheaper denoiser guides (17 ms less per frame).

Added after that table, also at equal time:

- **Fast objects no longer look like a row of copies.** Objects move in steps inside the shutter, and each step now fills its own stretch of the path. In the fast scene, error drops another 21 % and flicker another 23 %. Their outer edge now blends with the background too, and their shadow no longer runs ahead of them: another 9 % less error and 10 % less flicker. Fur that moves very fast still shows copies.
- **Smoke** has 7 % less noise and 3 % less error.

Not about noise: compiled GPU programs are now kept on disk. On a cloud T4, opening a scene again went from 8-14 seconds to under one. On a PC where NVIDIA's driver already does this, it changes nothing.

**New, and optional: caustics.** The bright patterns that glass and water throw were mostly missing. `causticas: 163840` sends that many photons per step from the lights through the glass. In the same time, error drops another 38 % on the water drops and 37 % on the glass. It is off by default because the drops flicker 6 % more, and the patterns are still softer than they should be.

<p align="center"><img src="docs/caustics.jpg" width="100%" alt="A water drop on a leaf and a glass ball, three times each: without photons, with photons, and the reference"></p>
<p align="center"><sub>Without photons, with photons, reference.</sub></p>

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

## Against Cycles

There used to be a speed table here. We took it down: each engine had been measured against its own reference, on simplified materials, so it said nothing about whether both reach the same picture.

This is the honest version. Same `.blend`, same Tesla T4, both cleaned with Open Image Denoise, and both measured against the same Cycles render (4,096 samples, not denoised). Eight frames with the camera moving; the Cycles setting is the one that takes closest to the same time. Lower is better:

| Shot | Engine | Time per frame | Error | Flicker |
|---|---|---|---|---|
| Corridor, 40 light bulbs | Retina | 870 ms | **0.0203** | **0.0207** |
| | Cycles, adaptive | 839 ms | 0.0299 | 0.0299 |
| Gallery, side window | Retina | 501 ms | **0.0037** | **0.0036** |
| | Cycles, fixed | 506 ms | 0.0049 | 0.0047 |
| Glossy spheres | Retina | 106 ms | 0.0016 | 0.0013 |
| | Cycles, fixed | 103 ms | **0.0010** | **0.0008** |

Retina uses the same settings in the three shots: `exacto: true`, 512 samples and two neighbour frames on each side. So: in those two diffuse interiors it gives a cleaner, steadier video in the same time. On the spheres it loses, because merging neighbour frames smears reflections that move. Without neighbours, and with the time they cost spent on rays, it wins there too (103 ms, 0.0008 and 0.0006), but you would have to know that beforehand. Other things to know before quoting this:

- It is three short shots on one card. **It does not make Retina a faster Cycles.**
- Without denoising and with the same number of samples, Cycles has less error in all 19 of our test scenes. Retina traces more samples in the same time and merges neighbour frames; Cycles denoises each frame on its own.
- Loading is not counted, and Retina needed 30 seconds for the corridor.
- Materials are limited: in Blender's Classroom, 70 of the 78 lose something on the way.
- The Blender side of this test is not in the repo yet, so for now you have to take our word for it.

The older measurements stay in [`benchmark/RESULTADOS.md`](benchmark/RESULTADOS.md) (in Spanish).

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

This is days old, on top of a language that is itself pre-alpha. It makes finished shots, and it will break. **It cannot replace Cycles today.** What is missing, in the order we are working on it:

- **Materials**: only part of Blender's Principled BSDF is covered. Node graphs have to be baked to textures or rewritten.
- **Scenes**: they are written in code or brought in as GLB from code. A program that renders any GLB and a Blender add-on are being built.
- **Caustics** are optional, a bit soft, and flicker slightly.
- **Motion blur** is continuous for the camera. Objects still move in steps inside the shutter, and hiding them needs at least one neighbour frame; it does not cover fur yet.
- **Shortcuts**: films use a few to save time (the light cache, a brightness limit, scales without fine relief on bounced light). `exacto: true` turns all of them off, and anything that renders Blender scenes will use it by default.
- **Hardware**: only NVIDIA has been tried, and there is no user interface.

The rule from here on: quality and compatibility first, speed after.

The code and its comments are in Spanish. Issues and pull requests are welcome in English or Spanish.

## Contributing

Good places to start: a material that does not match Cycles, other GPUs, better light sampling, a scene of your own. See [CONTRIBUTING.md](CONTRIBUTING.md).

## What is not Blood

GPU programs are GLSL, because Blood does not generate GPU code. Noise removal is Intel's Open Image Denoise. Linux needs one small C file to load system libraries. Benchmark and export scripts are Python, JavaScript and shell.

[MIT](LICENSE)
