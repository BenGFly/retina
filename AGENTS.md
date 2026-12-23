# Retina for agents

You are probably here to make or change a film, or to improve the engine. This page is all you need for the first one.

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

What you can change: `material` (color, roughness, metal, glass, ior, coat, translucency, emission, bump…), `object` (visible, material, move, rotate, scale), `camera` (eye, target, fov, lens, focus, roll), `grade`, `sky`, `fog`. `look material=wax` shows current values. The full dictionary is in [`herramientas/ingles.mjs`](herramientas/ingles.mjs).

`set` changes live on top of the animation and are lost when the scene closes. To keep one, write it in the film's `.blood` file.

## MCP

[`herramientas/mcp.mjs`](herramientas/mcp.mjs) offers the same commands as MCP tools and returns the rendered picture inside the answer. No dependencies:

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

## Sharing the GPU

`./gpu.ps1 '<command>'` waits for its turn. Use it for every long render, so several agents can work at once without spoiling each other's timings. The live session takes the same turn by itself.

## Changing the engine

`src/motor` is the engine and `shaders` runs on the GPU. Run `./t.ps1` and `./pruebas.ps1`, then prove the change with the Fair (see [CONTRIBUTING.md](CONTRIBUTING.md)): it compares time, error against a reference, flicker, memory and size shot by shot.
