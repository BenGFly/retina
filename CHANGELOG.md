# Changelog

What changes for someone who uses Retina, newest first.

| Version | Date | In one line |
|---|---|---|
| [Unreleased](#unreleased) | | Already on `main`, not in a version yet |
| [0.0.6](#006---2027-01-01) | 1 Jan 2027 | Hydra USD, animated GLBs, CPU path tracing, continuity checks and leaner hair |
| [0.0.5](#005---2026-12-27) | 27 Dec 2026 | A C API for rendering and picking, camera clipping and cleaner reflections |
| [0.0.4](#004---2026-12-25) | 25 Dec 2026 | Closer to Blender and Cycles: lamps, glass, metal |
| [0.0.3](#003---2026-12-24) | 24 Dec 2026 | Scenes open faster and movement is cleaner |
| [0.0.2](#002---2026-12-24) | 24 Dec 2026 | Much less noise, finer fur |
| [0.0.1](#001---2026-12-23) | 23 Dec 2026 | First upload |

These are early versions: you build them yourself. **0.1.0 will be the first one to download and use.**

A yellow **Warning** means that something of yours can stop working, or look different, when you update.

## [Unreleased]

> [!WARNING]
> **Before you update**
> - With Blood 0.0.30, regenerate `.crudo` (CNDL 3) and `.rcpu` (RCPU 2) frames before resuming. Retina rebuilds `.vkcache` automatically. ([#70])
> - JPEG 4:4:4 output can differ slightly because rounding changed in Blood 0.0.24. ([#70])
> - Rebuild the C library because the `std.hot` ABI changed. ([#70])

### Added

- An optional [Metal renderer](metal/README.md) for Apple Silicon supports stills, animation and live sessions. Thanks to @maxffarrell. ([#72])

### Changed

- Animated Vulkan frames reuse unchanged scene data and mesh lights. Retina skips or refits the top-level acceleration structure between shutter slices. ([#74])
- Build Retina with Blood 0.0.30. Thanks to @maxffarrell. ([#75], [#70])

## [0.0.6] - 2027-01-01

Retina now renders USD stages through Hydra, opens animated GLB scenes, runs an opt-in native Blood CPU tracer, checks motion and video continuity offline and ships five portable agent skills. Hair uses less GPU memory, batch cuts skip unrelated neighbours and exact mode keeps last-bounce light energy.

> [!WARNING]
> **Before you update**
> - C API version 4 keeps the existing function signatures. To use `retina_set_lens_shift`, build with the matching header, library and shaders. ([#51])
> - Raw frames saved before this no longer open: save them again. They now keep the near plane and the lens shift of their camera. ([#51])
> - Rebuild the shaders to use the memory savings. After that, render any saved raw frames again. ([#61])

### Added

- [Faro](c_api/faro/README.md) shows how to render a walk in eight directions with the C API and play it offline from one PNG. ([#57])
- `Camara.desvio_x` and `desvio_y` (`retina_set_lens_shift` in C) move the frame without turning the camera. Thanks to @alex-hughes-miris. ([#51])
- An experimental [Hydra delegate](hydra/README.md) renders USD stages with Retina through the C API. Thanks to @alex-hughes-miris. ([#59])
- [Check continuity](docs/continuity.md) in projected motion or video. The CLI and MCP flag jumps, flashes and framing issues without using the GPU. ([#64])
- Render animated GLBs from the CLI or live session with imported lights, a named camera or automatic framing. Thanks to @jlmarting. ([#65], [#49])
- Experimental native Blood path tracing with `--cpu`. Vulkan stays the default. Thanks to @maxffarrell. ([#66], [#21])
- Five portable agent skills cover scene editing, continuity, rendering and engine workflows. Thanks to @maxffarrell. ([#71])

### Changed

- GLB scenes with hair and many materials open faster. ([#58])
- Hair meshes with matching strand lengths share triangle indices, using less GPU memory on cards that render hair as tubes. ([#60])
- Animated hair tubes store skinning data once per point. For motion, neighbouring poses can keep just the vertex positions. ([#61])
- With `motor.lote`, independent renders can skip frames from other shots at the edges of a batch. The Fair uses it for a single range. ([#62])
- CI runs the Node continuity and Faro atlas suites, and the [security policy](SECURITY.md) uses blood-scanner 0.20.1. ([#63], [#69])
- Mesh lights can produce less noise in `exacto` mode, especially on untextured diffuse surfaces. ([#53])

### Fixed

- In `exacto` mode, lights keep their energy at the last bounce. Shadows through thin glass respect colour maps and vertex colours. ([#53])

## [0.0.5] - 2026-12-27

Applications can now render a scene from C, clip the view at a near plane and read depth and IDs for each pixel. Moving objects leave shorter trails in reflections.

> [!WARNING]
> **Before you update**
> - C API version 3 keeps the existing function signatures. To use the new calls, build with the matching header, library and shaders. ([#45])
> - Raw frames saved with different tracing shaders will not open. Use the original build and shaders, or render those frames again. ([#47])

### Added

- An experimental C library lets other programs render scenes. See [`c_api/example.c`](c_api/example.c). Thanks to @alex-hughes-miris. ([#32])
- `Camara.cerca` (`retina_set_near` in C) clips what lies in front of the camera's near plane. Thanks to @alex-hughes-miris. ([#47])
- `Render.primero` and `retina_read_first_hit` return depth, object ID and primitive ID per pixel. Thanks to @alex-hughes-miris. ([#45])
- [`auxiliares_nitidos`](README.md#sharper-edges-on-stills) sharpens opaque stills with zero `lente` and `obturador`. May add noise. Off by default. ([#54])
- The [Bloodshot comparison kit](benchmark/vs-bloodshot/README.md) includes scenes and scripts for repeating the published tests. ([#52])

### Changed

- Normal mode only pays for coating and subsurface scattering in scenes that use them. Frames trace 2.6 % faster on average. ([#46])
- Materials can gain a coat or subsurface scattering during a film, even in `exacto`. The first such frame takes 4 to 6 seconds longer. ([#46])
- Builds now select Blood 0.0.23, the same compiler used by the tests and the locked dependencies. ([#55])
- The project icon now shows the Retina iris and works without a system font. ([#56])

### Fixed

- A C engine handle now works across threads, one call at a time. Changing supported materials after opening a scene no longer breaks rendering. ([#43])
- Defocused lights now follow the camera while the shutter is open. Shots with moving cameras can change even at `cerca: 0.0`. ([#47])
- Partly metal materials (`metal` between 0 and 1) came out up to 29 % too dark. Thanks to @alex-hughes-miris. ([#34])
- With exposure at 0, the default, the light cache added noise to bounced light. Pictures are a little cleaner now, in the same time. ([#44])
- With `estabiliza`, something that moves leaves far less of a trail in the reflections of still mirrors, polished floors and glass. ([#48])
- In `exacto` mode with multiple importance sampling off, nearby panel and disc lights produce fewer bright specks at high sample counts. ([#50])

## [0.0.4] - 2026-12-25

Scenes from Blender now look closer to what Cycles makes of them: lamps, window glass, varnish and colored metals. Sunlight through glass is no longer too dim.

> [!WARNING]
> **Before you update**
> - Building Retina needs Blood 0.0.23, up from 0.0.19. The README has [every step](README.md#run-it). ([#39])
> - With `exacto`, a normal map read as Blender does no longer moves the coat. To keep that, set it as `mapa_normal_barniz` too. ([#24])
> - Raw frames saved with `muestras` above 16 are traced again. ([#22])
> - With `exacto`, a raw frame saved with `limpiar` on no longer opens with it off. ([#38])
> - Some pictures change: the sun through glass is brighter, rough colored metal and lamps behind thin glass are darker.

### Added

- Lamps follow Blender's settings: falloff, smoothing, bounces, no shadow, visible to the camera. Load them with `Shaders.lee_para`. ([#27])
- Glowing cards can shine from one side only, or take their colors from the viewing direction. ([#27])
- Window glass that reflects by angle and side, like a Fresnel node in Blender: `Material.reflejo_fresnel`. ([#33])
- A coat can have bumps of its own: `mapa_normal_barniz` and `escala_normal_barniz`. ([#24])
- `Render.cuenta` says how many pieces the last frame was traced in, and how long the longest one took. ([#22])

### Changed

- Rays are only reordered on cards like the RTX 50 series. On an L4, reordering took up to 4.2 times as long. ([#26])
- To reorder them anyway, set `camino: .Ser`. The picture is the same. ([#26])
- Heavy frames are traced in short pieces, so that Windows does not reset the graphics driver. They take about 3 % longer. ([#22])
- With `exacto`, fewer stray dots after denoising. ([#38])
- With `exacto`, a coat hides what is under it as in Cycles. Coated surfaces come out about 1 % darker. ([#24])
- With `exacto`, light inside a material (`translucido`) follows Cycles 5.2. It comes out 3 to 8 % darker. ([#25])
- On Windows, LLVM and the Vulkan SDK can be installed in their usual place. ([#39])

### Fixed

- The sun was too dim through glass and in reflections. A few glints now come out too strong. ([#35])
- A lamp behind a thin pane of glass lit up to twice as much as it should. ([#41])
- Rough gold, copper and other colored metals were too bright and too pale, by up to 20 %. ([#23])
- Rooms of very rough metal filled with bright dots. They now take longer to trace. ([#36])
- Large triangles cast shadows on themselves and left dark bands in glass. ([#37])
- Smoke behind a lamp dimmed its reflection by up to 73 %. ([#31])
- With `estabiliza`, dark gaps next to sunlit slats, as in a window blind, came out grey. ([#30])
- A cut left a mark on the frames next to it. `toma` tells Retina that a new shot starts. ([#29])
- Copies of Retina inside one another now share one turn on the graphics card. ([#40])

## [0.0.3] - 2026-12-24

GLB scenes open faster, two to four times in our tests, and a closed render gives its memory back. Fast fur and moving edges no longer leave trails, bands or flashing dots.

> [!WARNING]
> **Before you update: this breaks films written in code.** ([#7])
> - In your `main`, change `provide { std.Unsafe }` to `provide { std.Unsafe, std.tasks.PoolTasks }`.
> - Your own functions that call `Render.nuevo`, `Glb.lee`, `Glb.abre` or `Escena.glb` must add `std.tasks.Tasks` to their `needs`.
> - If the call is outside that block, wrap it and its `catch` in `provide { std.tasks.PoolTasks } { … }`.
> - Some pictures change: scenes full of matte surfaces come out darker, because they were too bright. ([#20])

### Added

- Hide an object only from the camera (`en_camara: false`), or stop it from casting shadows (`da_sombra: false`). ([#16])
- Read images the way Blender does: `Textura.texeles`. With `exacto`, normal maps read that way are lit as in Cycles. ([#18])
- `Glb.abre_con_mapas` ignores vertex colors in the materials you name, for exporters that also put them in an image. ([#18])
- `Render.avisos` warns about a camera angle under 2 degrees: `fov` is in degrees, `giro` in radians. ([#11])
- [Blender and Cycles steps](benchmark/SHOTS.md) to repeat the three shots of the comparison. ([#5])
- [`cortos.carga`](src/cortos/carga.blood) and [`benchmark/carga.py`](benchmark/carga.py) measure how long a GLB takes to open. ([#7])

### Changed

- Scenes open faster. On a T4, Blender's Classroom went from 2.6 to 0.6 seconds, and a chess set from 8.2 to 3.9. ([#7])
- With `detalle: 2`, fast fur and moving parts are smoother with the same rays. `entrelazar: false` turns it off. ([#6])
- Glossy, varnished and layered surfaces have less noise. ([#11])
- With `exacto`, 9 to 12 % less error in the same time. The same samples take 12 % longer. ([#11])
- With `exacto`, moving highlights smear less. ([#5])
- With `exacto`, `previos` is now 0 unless you set it. ([#5])

### Fixed

- Matte materials without metal still reflected at grazing angles. ([#20])
- Fur left a faint trace on the background after moving away. ([#6])
- A flash could stay on the background behind passing fur. ([#14])
- With `detalle: 2`, dark bands grew along fast fur in front of a plain sky. ([#15])
- With `estabiliza`, single dots flashed along moving edges, above all in grass. Frames take up to 1.8 % longer. ([#13])
- Every render kept its GPU memory. Write `defer r.cierra()` after `Render.nuevo` to give it back. ([#8])
- After waiting 20 seconds for the card, Retina could free memory that was still in use. ([#8], [#9])
- On meshes with several materials, a face that turned see-through during the film kept its shadow. ([#10])
- Changing only `semilla` gave back the previous picture. ([#12])
- A `semilla` of 65536 or more stopped the program. ([#17])
- Frame numbers and sample counts that are too large now give a clear error. The last frame is 10,000,000. ([#17])
- The same frame could change slightly between runs when the light cache was nearly full. It now takes more memory. ([#11])
- A live session in a copy inside another Retina folder now finds its tools and waits for its turn. ([#4])

## [0.0.2] - 2026-12-24

The picture is much cleaner in the same time, above all in dark rooms, glass and metal. Fur can be thinner than a pixel, and one switch, `exacto`, turns every shortcut off.

> [!WARNING]
> **Before you update**
> - Your own functions that call `Render.nuevo` must add `std.sys.Fs` and `std.sys.Env` to their `needs`.
> - Pictures change: reflections and light through glass are brighter, with a bit more grain. The old limits were `tope: 12.0, rebotes: 6`.

### Added

- Fine fur: `detalle: 2` keeps strands [thinner than a pixel](README.md#fine-fur). It more than doubles the memory. Off by default.
- `exacto: true` turns every approximation off.
- Caustics through solid glass and water: `causticas: 163840`. Off by default.
- A light cache for matte surfaces. It is an approximation, on by default. `cache: 0` turns it off.
- Neighbour frames are merged before denoising too (`previos`).
- The Vulkan ray tracing pipeline, on cards that have it.
- GLB: lights and more materials are read, and a scene can be saved as GLB.
- Compiled GPU programs are kept on disk, so scenes open faster the second time. `RETINA_CACHE_TUBERIAS=0` turns it off.
- [Thirteen small scenes](src/cortos/ruidos) to measure noise.
- [Three frames of the Fair as GLB](https://github.com/BenGFly/retina/releases/tag/fair-glb), to try them in another renderer.
- Checks on every pull request, and this changelog. ([#3])

### Changed

- Fast objects no longer look like a row of copies. Very fast fur still does.
- Bounced light goes further: 12 bounces instead of 6, and a brightness limit of 100 instead of 12.
- Better choice of lamps when there are many.
- Smoke has less noise and is faster.
- With `exacto`, rough plastic and glass follow Cycles more closely and small lamps cast exact shadows.
- The [comparison with Cycles](README.md#against-cycles) measures both against the same reference. The first speed table did not, and is gone.
- The engine is split into small modules, listed in [AGENTS.md](AGENTS.md).

### Fixed

- The sun of a sky photo was lost.
- Bright dots next to lamps in view.
- `cortos.comprueba`, which checks the engine against known answers, builds again. ([#2])

## [0.0.1] - 2026-12-23

The first upload: a path tracer for animated films that runs on the graphics card, written in Blood.

### Added

- Path tracing on the graphics card through Vulkan, with real motion blur and depth of field.
- Glass, metal, coated paint, cloth, skin, wax, scales, fur, smoke and flames, lit by thousands of small lights.
- Steady video: each frame is merged with its neighbours to calm the flicker.
- GLB import with textures, skinning and shape keys.
- A live session and an MCP server, so that an agent can change a scene and look at it in moments.
- The Fair, the ten-second film at the top of the README, written in [one file](src/cortos/feria.blood).

---

The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/): until 0.1.0, any of them can break your scenes. The [longer notes](https://github.com/BenGFly/retina/blob/8aee76a/CHANGELOG.md) up to 0.0.4 have every measurement.

[Unreleased]: https://github.com/BenGFly/retina/compare/v0.0.6...main
[0.0.6]: https://github.com/BenGFly/retina/compare/v0.0.5...v0.0.6
[0.0.5]: https://github.com/BenGFly/retina/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/BenGFly/retina/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/BenGFly/retina/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/BenGFly/retina/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/BenGFly/retina/tree/v0.0.1

[#75]: https://github.com/BenGFly/retina/pull/75
[#74]: https://github.com/BenGFly/retina/pull/74
[#72]: https://github.com/BenGFly/retina/pull/72
[#71]: https://github.com/BenGFly/retina/pull/71
[#70]: https://github.com/BenGFly/retina/pull/70
[#69]: https://github.com/BenGFly/retina/pull/69
[#66]: https://github.com/BenGFly/retina/pull/66
[#65]: https://github.com/BenGFly/retina/pull/65
[#64]: https://github.com/BenGFly/retina/pull/64
[#63]: https://github.com/BenGFly/retina/pull/63
[#62]: https://github.com/BenGFly/retina/pull/62
[#61]: https://github.com/BenGFly/retina/pull/61
[#60]: https://github.com/BenGFly/retina/pull/60
[#59]: https://github.com/BenGFly/retina/pull/59
[#58]: https://github.com/BenGFly/retina/pull/58
[#57]: https://github.com/BenGFly/retina/pull/57
[#56]: https://github.com/BenGFly/retina/pull/56
[#55]: https://github.com/BenGFly/retina/pull/55
[#54]: https://github.com/BenGFly/retina/pull/54
[#53]: https://github.com/BenGFly/retina/pull/53
[#52]: https://github.com/BenGFly/retina/pull/52
[#51]: https://github.com/BenGFly/retina/pull/51
[#50]: https://github.com/BenGFly/retina/pull/50
[#49]: https://github.com/BenGFly/retina/pull/49
[#48]: https://github.com/BenGFly/retina/pull/48
[#47]: https://github.com/BenGFly/retina/pull/47
[#46]: https://github.com/BenGFly/retina/pull/46
[#45]: https://github.com/BenGFly/retina/pull/45
[#44]: https://github.com/BenGFly/retina/pull/44
[#43]: https://github.com/BenGFly/retina/pull/43
[#41]: https://github.com/BenGFly/retina/pull/41
[#40]: https://github.com/BenGFly/retina/pull/40
[#39]: https://github.com/BenGFly/retina/pull/39
[#38]: https://github.com/BenGFly/retina/pull/38
[#37]: https://github.com/BenGFly/retina/pull/37
[#36]: https://github.com/BenGFly/retina/pull/36
[#35]: https://github.com/BenGFly/retina/pull/35
[#34]: https://github.com/BenGFly/retina/pull/34
[#33]: https://github.com/BenGFly/retina/pull/33
[#32]: https://github.com/BenGFly/retina/pull/32
[#31]: https://github.com/BenGFly/retina/pull/31
[#30]: https://github.com/BenGFly/retina/pull/30
[#29]: https://github.com/BenGFly/retina/pull/29
[#27]: https://github.com/BenGFly/retina/pull/27
[#26]: https://github.com/BenGFly/retina/pull/26
[#25]: https://github.com/BenGFly/retina/pull/25
[#24]: https://github.com/BenGFly/retina/pull/24
[#23]: https://github.com/BenGFly/retina/pull/23
[#22]: https://github.com/BenGFly/retina/pull/22
[#21]: https://github.com/BenGFly/retina/pull/21
[#20]: https://github.com/BenGFly/retina/pull/20
[#18]: https://github.com/BenGFly/retina/pull/18
[#17]: https://github.com/BenGFly/retina/pull/17
[#16]: https://github.com/BenGFly/retina/pull/16
[#15]: https://github.com/BenGFly/retina/pull/15
[#14]: https://github.com/BenGFly/retina/pull/14
[#13]: https://github.com/BenGFly/retina/pull/13
[#12]: https://github.com/BenGFly/retina/pull/12
[#11]: https://github.com/BenGFly/retina/pull/11
[#10]: https://github.com/BenGFly/retina/pull/10
[#9]: https://github.com/BenGFly/retina/pull/9
[#8]: https://github.com/BenGFly/retina/pull/8
[#7]: https://github.com/BenGFly/retina/pull/7
[#6]: https://github.com/BenGFly/retina/pull/6
[#5]: https://github.com/BenGFly/retina/pull/5
[#4]: https://github.com/BenGFly/retina/pull/4
[#3]: https://github.com/BenGFly/retina/pull/3
[#2]: https://github.com/BenGFly/retina/pull/2
