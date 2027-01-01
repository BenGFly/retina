# Retina for agents

You are probably here to make or change a film, or to improve the engine. This page is all you need for the first one.

Using Retina from another project? [Portable skills](skills/) cover live scenes, continuity, GLB imports, sprite sheets and engine work.

## The loop

A scene takes seconds to load and stays on the GPU afterwards. Open it once, then iterate:

```sh
./shaders.ps1; ./c.ps1 cortos.feria.main                                  # the first time only (README, "Run it")
node herramientas/retina.mjs open feria                                   # the Fair; `vela` is the candle short
node herramientas/retina.mjs list                                         # names you can change
node herramientas/retina.mjs set object.caterpillar.material=marble_glass
node herramientas/retina.mjs render frame=128 object=caterpillar out=a.png   # traces only the caterpillar
node herramientas/retina.mjs undo
node herramientas/retina.mjs close
```

Every command prints one line of JSON and exits with 0 when `ok` is true. Commands also work in Spanish (`abre`, `cambia`, `imagen`…); the answer comes back in the language you used.

1. **Explore with `quality=draft`**, or with `object=` or `region=[x0,y0,x1,y1]` so only that part is traced.
2. **Read the answer before you look at the picture.** `changed` says how much moved and where. If it is close to zero, your change did nothing visible.
3. `approximate: true` means the rest of the picture is older than your last change: its reflection or shadow somewhere else may be stale. Add `full=true` before you call it done.
4. **You cannot see flicker in a still. Measure it**: `strip frame=30 count=5 object=flask out=s.png` returns a number, the worst regions and the value of your previous measurement.
5. Grade changes (`grade.exposure`, `contrast`, `bloom`…) cost no rays. Try as many as you like.
6. A wrong field changes nothing and the error lists the valid ones. `undo` drops everything.
7. Close scenes you are not using: each one holds 1 GB or more of GPU memory. They also close after 10 idle minutes.

What you can change: `material` (color, roughness, metal, glass, ior, coat, translucency, emission, bump…), `object` (visible, on_camera, casts_shadow, material, move, rotate, scale), `camera` (eye, target, fov, lens, focus, near, shift_x, shift_y, roll), `grade`, `sky`, `fog`. `look material=wax` shows current values. The full dictionary is in [`herramientas/ingles.mjs`](herramientas/ingles.mjs).

`set` changes live on top of the animation and are lost when the scene closes. To keep one, write it in the film's `.blood` file.

## Check a cut before spending GPU time

Run `node herramientas/retina.mjs continuity tracks=poses.json` on projected positions from [a Blood scene](src/cortos/pistas_vela.blood). For an existing edit, run `node herramientas/retina.mjs continuity video=film.mp4 frame=120 count=48 out=review.png` with FFmpeg on PATH. Neither command opens a scene.

Read `total`, `omitted` and `findings`. Even a successful run can find jumps. A `lighting` hint on `possible_cut` means the brightness changed while detail stayed aligned. Check both lighting and editing. Inspect the indicated frames at normal speed and declare planned cuts and holds. Use `before=` to check the revision. For two videos add `'align=[[198,232]]' out=impact.png` to see five frames around the earlier and current impacts. To measure how long a tracked landing point stays in frame before impact, try `'cues=[["floor",null,70,12]]'` and inspect `leads`. To keep a tracked wingtip in frame, use `'margins=[["wingtip",0]]'` and inspect `motion[].minMargin`. For two outlines at risk of touching on screen, follow a point on each and try `'gaps=[["tip","rim",15]]'`. Check `gaps` for the closest approach.

To match a point at a planned cut, try `'cuts=[24]' 'matches=[["eye",24,40]]'`. Check `dx`, `dy` and `scaleChange` between frames 23 and 24. With tracks, add `sheetVideo=clip.mp4 sheetStart=120 out=review.png` to see the flagged frames when the clip starts at frame 120 of the film. [Input formats, thresholds and limits](docs/continuity.md).

## MCP

[`herramientas/mcp.mjs`](herramientas/mcp.mjs) offers the same commands as MCP tools and can return the picture inside the answer. The offline video check needs FFmpeg and ffprobe.

```json
{ "mcpServers": { "retina": { "command": "node", "args": ["/path/to/retina/herramientas/mcp.mjs"] } } }
```

## A new film

A film is one Blood file in `src/cortos/`: geometry, materials, animation, camera and cuts. There is no binary project file, so a film can be read, diffed and reviewed like any other code. Copy the smallest one that looks like what you want:

| File | Shows |
|---|---|
| `vela.blood` | a character with a face, a flame, smoke, a glass flask |
| `feria.blood` | seven shots with fur, glass, skin, textures, smoke and many lights |
| `pelo.blood` | only fur |
| `camaleon.blood` | a GLB exported from Blender |

`./c.ps1 cortos.<film>.main` compiles it. Render a range with `./salida/cortos.<film>.exe <first-last> <width> <steps> <samples> <folder>`; the header of each `main` lists its arguments.

Right after `let r = motor.Render.nuevo(…)?`, write `defer r.cierra()`. It gives the GPU memory back when that block ends, also after an error. Without it nothing breaks, but the card keeps that memory until the program ends: with several renders in one program, it fills up. Closing twice, using `r` after closing it or copying it does not compile, and Blood points at the line.

## A character for a game

Start with [Faro](c_api/faro/README.md) for a pre-rendered walk. Give the game the PNG. The [viewer](c_api/faro/index.html) uses Canvas 2D and works offline.

- Without a GPU, run `node c_api/faro/atlas.mjs --check` from the repository root. Read the JSON and check the exit code. This verifies the bundled sheet, not a new render.
- To change the robot, edit `paints` or `pose` in [faro.c](c_api/faro/faro.c). Render the small preview first. Keep the camera and foot anchor fixed. Look at the side and back as well as the front.
- Write the full walk under `salida/faro`, run `node c_api/faro/atlas.mjs --check salida/faro/faro.png` and play it before replacing the example. Report the file, number of frames, checks and any directions you could not verify.

## If it looks noisy

Settings live in `motor.Ajustes` ([`render.blood`](src/motor/render.blood) explains each one). Try them in this order, and measure with `strip` instead of trusting your eyes:

1. `estabiliza: 2` or `3` merges that many neighbours on each side. It is off by default because a single frame then has to trace its neighbours too; in a video they are already there. `previos` (1) also merges before denoising and only counts with `estabiliza` on.
2. Fur, grass or wires thinner than a pixel: `detalle: 2` with a quarter of `muestras`. Same time, four times the memory.
3. Small highlights inside solid glass: `cristal: 3`.
4. Sun through glass or water drops: `causticas: 163840` (off by default).
5. A few noisy zones in a clean picture: `reparto: 4` sends the extra rays there (needs 8 steps or more).
6. Only then, more `muestras`. Four times the rays halve the noise.

Do not lower `tope` to hide bright dots: it removes real light. `exacto: true` turns every shortcut off; use it to compare with another renderer.

## Sharing the GPU

`./gpu.ps1 '<command>'` waits for its turn. Use it for every long render, so several agents can work at once without spoiling each other's timings. The live session takes the same turn by itself.

## Changing the engine

`src/motor` is the engine and `shaders` runs on the GPU. Run `./t.ps1` and `./pruebas.ps1`, then prove the change with the Fair (see [CONTRIBUTING.md](CONTRIBUTING.md)): it compares time, error against a reference, flicker, memory and size shot by shot. For noise, `cortos.ruidos` has thirteen small scenes with one difficulty each; `RUIDOS_*` variables change one setting without recompiling.

The engine is split so several agents can work on it without touching the same file (`src/motor`, unless noted):

| What | Where |
|---|---|
| Vulkan device | `gpu` (opening), `cierre` (closing: note there whatever you create, right after creating it), `simula_fallos` (fakes Vulkan errors, only for `comprueba_cierre`), `equipo` (capabilities, which tracer to use), `vk_funciones`, `vk_const` (generated), `nativo` |
| GPU memory and work | `bufer`, `cola`, `tuberias` (programs), `acel` (acceleration structures), `gpu_rayos` (ray tracing pipeline) |
| Scene, as a film sees it | `escena`, `formas` |
| From scene to frame | `render` (settings), `carga` (upload), `fotograma` (shutter), `instante` (data per step), `envio` (commands), `losas` (splits a heavy step into several submissions), `crudos` |
| Denoise, steady video, final colour | `limpia`, `estabiliza` (before and after denoising), `revela` |
| GLB import | `glb`, `glb_json`, `glb_datos`, `glb_mallas`, `glb_materiales`, `glb_luces`, `glb_animacion`, `glb_tandas` (how much is read at once) |
| GLB export | `saca_glb` and `saca_glb_*` |
| Live session | `abierto`, `ordenes`, `cambios`, `zona`, `capturas`, `guardado`, `clave` |
| Light on the GPU | `shaders/trazador.comp` (the path of a ray) and its parts: `azar`, `geometria`, `cielo`, `lamparas`, `lamparas_blender` (settings of the lights of Blender, only in the programs that end in `_luces`), `reflejo`, `luz_directa`, `piel_luz`, `volumen`, `cache` (light shared between rays), `fotones` (caustics) |
| Materials on the GPU | `shaders/materiales/`: `base` (shared), `patrones` (dispatch), one file per special material |

The structures in `shaders/comun.glsl` and what `instante.blood` writes follow the same order: change both or neither. `movimiento.spv` and `estabiliza.spv` always travel together. Rebuild `piel.spv`, `movimiento.spv` and `movimiento_luces.spv` together. The skinning and motion shaders share the vertex layout of neighbouring poses. Deformed vertices use 12 bytes there. They keep the full 32 bytes when either shader uses the older layout or when the scene uses swept spheres.
