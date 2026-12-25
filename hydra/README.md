# hdRetina: Retina as a Hydra render delegate

A C++ plugin that lets Hydra render USD stages with Retina, on top of the engine's C API
(`src/motor/c_api.blood`, built as `libretina.so`).

Status: early. So far it has only been driven by the test program in this folder (`render_usd`). usdview, usdrecord and `UsdImagingGL.Engine` have not been tried: they go
through Hydra's task controller, which this delegate has not met yet.

## Build

Needs Blood (the version the main README names), a C compiler, `glslang`, CMake and an OpenUSD build with imaging (developed against 26.03).

```sh
./c_api/build.sh                                   # libretina.so, retina.h, shaders -> salida/c_api
cmake -S hydra -B build -Dpxr_DIR=$USD -DCMAKE_PREFIX_PATH=$USD   # add -DCMAKE_NO_SYSTEM_FROM_IMPORTED=ON if
                                                                 # system headers such as stdlib.h go missing
cmake --build build -j
cmake --install build --prefix $WHERE
export PXR_PLUGINPATH_NAME=$WHERE/plugin/usd       # the renderer is then listed as "Retina"
```

`$WHERE/bin/render_usd <stage> <out.ppm> [width height] [camera path]` renders through Hydra without a
window or OpenGL. It is the test for this folder: it fails on an empty image and on any pixel that does
not match the `.expect` file next to the stage.

```sh
$WHERE/bin/render_usd hydra/test/assets/cubes.usda cubes.ppm 480 270
$WHERE/bin/render_usd hydra/test/assets/zup_cm.usda zup.ppm 480 270
$WHERE/bin/render_usd hydra/test/assets/textured.usda textured.ppm 480 270
$WHERE/bin/render_usd hydra/test/assets/triangles.usda triangles.ppm 480 270
$WHERE/bin/render_usd hydra/test/assets/offset.usda offset.ppm 480 270
$WHERE/bin/render_usd hydra/test/assets/lamps.usda lamps.ppm 480 360 /World/cam
$WHERE/bin/render_usd hydra/test/assets/shaped.usda shaped.ppm 480 360 /World/cam
```

On Windows, with the tools where [`entorno.ps1`](../entorno.ps1) looks for them (`.tools\blood`, `.tools\llvm`,
`glslang.exe` in `.tools\vksdk\Bin`) and from a Visual Studio developer prompt:

```bat
powershell -File c_api\build.ps1                    &:: retina.dll, retina.lib, retina.h, shaders -> salida\c_api_win
cmake -S hydra -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -Dpxr_DIR=%USD% -DCMAKE_PREFIX_PATH=%USD%
cmake --build build
cmake --install build --prefix %WHERE%
set PXR_PLUGINPATH_NAME=%WHERE%\plugin\usd
set PATH=%USD%\bin;%USD%\lib;%PATH%
```

It was built there with MSVC 14.44 against OpenUSD 26.03 and run on an RTX 4070.

The engine needs Vulkan with ray queries. Without a GPU, Mesa's lavapipe (24.1 or newer) runs it on the CPU.
Set `HDRETINA_TIMING=1` to see which GPU and tracer it runs on and where the build time goes.

## What works

- Meshes: any polygons (triangulated), vertex or face-varying normals and texture coordinates, smooth normals
  when there are none, left-handed orientation, geometry subsets with their own material, skinned meshes
  (points that a computation produces). The coordinate set is the one the material's reader names (`st`, `st0`...).
- UsdPreviewSurface: diffuseColor, emissiveColor, roughness, metallic, opacity and normal as values or as
  UsdUVTexture files (channel, scale, bias, sourceColorSpace; 8-bit, 16-bit and float files), opacityThreshold,
  ior, clearcoat. Meshes without a material use `displayColor`, or 0.8 grey as in hdCycles.
  A texture with no `sourceColorSpace` on roughness, metallic or opacity is decoded as sRGB when its file is
  8-bit RGB, as UsdUVTexture's `auto` says. A normal map is always read as raw 2 x - 1, whatever its scale, bias
  and colour space say. That departs from UsdUVTexture for assets that leave them out (the default is scale 1,
  bias 0): hdCycles follows the text there and tilts every normal.
- Rect, disk and sphere lights (size, intensity, exposure, normalize, colour temperature, any transform) as the
  engine's own lamps: the camera does not see them, mirrors do, they cast no shadow, and rect and disk lights
  shine from their front only. A sphere light with a shaping cone below 90 degrees is a spot, with the cone's
  softness as Cycles reads it. Within 1 to 4 % of hdCycles' brightness for each type.
  A cylinder light is a glowing tube that the camera does not see. Unlike the others it casts a shadow in the
  light of other lamps.
  A sphere light's radius follows its transform's scale.
  A shaping cone of 90 degrees or more is read as no cone.
- Distant lights (intensity, exposure, angle and normalize). The brightest is the engine's sun, which the sky
  shows; the others light the stage the same way and are not seen. Dome lights as a sky of
  one colour or with a latitude-longitude picture (resampled to at most 2048 x 1024). With no lights the engine's
  gradient sky lights the stage.
- Perspective cameras, including roll, the near clipping plane and aperture offsets (lens shift). Nothing nearer
  than the near plane is seen, so a camera can stand behind a wall; light, shadows and reflections still count the
  whole stage. A camera that leaves `clippingRange` out cuts at USD's default of 1 stage unit. The far plane does not cut.
- AOVs: `color` (linear float), `depth`, `primId`, `elementId` (the face) and `instanceId`. `normal` is written
  but has no test yet. The picture refines until `retina:passes`
  passes are traced. They are traced in growing batches (1, 1, 2, 4, 8...) because reading the picture back
  from the GPU costs more than tracing a pass: 64 passes are read back 7 times. The last batch is half of
  the whole render, so an interactive host waits that long for its final picture.
- Z-up stages and stages not in metres, through the render settings below.

## Render settings

| Setting | Default | |
|---|---|---|
| `retina:samplesPerPass` | 4 | Paths per pixel in each pass |
| `retina:passes` | 16 | Passes until the picture counts as converged |
| `retina:bounces` | 6 | |
| `retina:upAxis` | `Y` | Set to `Z` for Z-up stages: Hydra does not tell a delegate |
| `retina:metersPerUnit` | 1.0 | The stage's value; the engine works in metres |
| `retina:domePole` | `Y` | Axis of a dome light's poles in its own space. UsdLux says Y; `Z` matches hdCycles, Blender and Omniverse |
| `retina:tracer` | `auto` | `compute` (ray queries in a compute shader), `rays` (ray tracing pipeline), `ser` (the pipeline with shader execution reordering), or `auto` for the best the GPU offers |
| `retina:exact` | off | Turns every shortcut of the tracer off: slower, and the mode to compare with another renderer |
| `retina:maxTextureSize` | 2048 | Larger pictures are halved until they fit (the engine's own limit is 4096) |

`HDRETINA_SHADER_DIR` overrides where the compiled shaders are read from.

## Not there yet

- Any scene change rebuilds the whole engine scene. Only the camera changes cheaply.
- Instancers, curves, points, volumes, subdivision surfaces.
- Alpha. Depth and ids treat cut-out materials as solid.
- More than one dome light picture. The focus and IES profile of a light, and a cone on a rect, disk or
  cylinder light: it warns and shines evenly. Lights of no size (`treatAsPoint`, radius 0). The `diffuse` and
  `specular` multipliers.
- Textures on clearcoat, occlusion or specularColor. A texture on ior is folded into the metal and base colour
  pictures as a share of white mirror (the engine has one ior for a material): exact at the material's own ior and
  at 0, approximate between. The specular workflow; UsdTransform2d and wrap modes
  other than repeat; MaterialX.
- Depth of field, orthographic cameras, motion blur.
- The denoiser (it needs OIDN with CUDA; the delegate keeps it off).
- The engine's light cache. It is chosen when the engine opens, and the delegate opens it one pass at a time, which
  leaves it off.
- Light levels and materials were compared with Cycles (hdCycles, stock UsdLux units) on a chart of spheres and
  a handful of assets: most agree within a few percent. Known differences: very rough metals come out 10 to 20 %
  brighter here, and Cycles' Omniverse light mode has no equivalent.
- The `normal` AOV is in the engine's space (after the up-axis turn), not the stage's or the camera's.
