# Faro · a walk in 64 frames

Open [index.html](index.html) in a browser with [faro.png](faro.png) beside it. Choose a direction and click a frame to pause. Switch the backdrop to check the edges.

Retina renders the robot **offline**. The browser only draws a rectangle from the PNG using Canvas 2D. Playback works without a server, a build or WebGPU.

## Use it in a game

The sheet is 1536 × 1536, RGBA, with no gaps. Each row has eight 192 × 192 frames. Rows 0 to 7 face down, down left, left, up left, up, up right, right and down right. The walk loops every 800 ms. Place the same point in every frame at the character’s ground position so the body can bob without shifting the whole sprite.

```js
// sheet is a loaded Image. (x, y) is the ground position in canvas pixels.
function walk(ctx, sheet, row, elapsedMs, x, y) {
  const size = 192
  const frame = Math.floor(elapsedMs / 100) % 8
  ctx.drawImage(sheet, frame * size, row * size, size, size,
                x - 96, y - 164, size, size)
}
```

A WebGPU game can use the same source rectangle as texture coordinates on a quad. Lighting, reflections and the camera angle are baked in. The viewer adds a separate shadow under the feet. To change the lighting or get a new view, render another sheet.

## Check the sheet without a GPU

Run the commands on this page from the repository root. The JavaScript tools need Node.js 22.15 or newer, with no packages to install.

```sh
node c_api/faro/atlas.mjs --check
```

Expect one JSON line with `"ok":true`, `"unique":64` and the range of frame coverage. A failed check exits nonzero. This checks the PNG layout and checksums written by this example, the size, coverage, distinct frames and clear borders. It cannot tell if a leg moves naturally. Play the walk from the front, side and back too.

## Change the model

1. Edit `paints` in [faro.c](faro.c) for colours or `pose` for movement. Faro has 55 rigid parts. The first call creates the meshes. Subsequent calls update only their transforms, so keep part order, material and dimensions constant across frames.
2. Build the [C API](../../src/motor/c_api.blood) from this checkout with the [Retina build tools](../../README.md#run-it). Rendering needs a compatible Vulkan GPU. Use an empty output folder each time. If the renderer fails, stop and start again in a fresh folder. The packer cannot distinguish frames from different runs.
3. Try a small pass first. Check the feet and the antenna before spending time on the full walk.

### Linux

```sh
sh c_api/build.sh
lib="$PWD/salida/c_api"
cc -std=c11 -O2 -Wall -Wextra -I"$lib" c_api/faro/faro.c -L"$lib" -lretina -Wl,-rpath,"$lib" -lm -o "$lib/faro"
mkdir -p salida/faro && mkdir salida/faro/preview &&
"$lib/faro" "$lib/shaders" salida/faro/preview 384 4 4 2 &&
node c_api/faro/atlas.mjs salida/faro/preview 384 192 salida/faro/preview.png 4 2
```

### Windows · PowerShell 7

```powershell
./c_api/build.ps1
. ./entorno.ps1
$lib = "$PWD/salida/c_api_win"
clang -std=c11 -O2 -Wall -Wextra "-I$lib" c_api/faro/faro.c "$lib/retina.lib" -o "$lib/faro.exe"
New-Item -ItemType Directory -Force salida/faro | Out-Null
New-Item -ItemType Directory -ErrorAction Stop salida/faro/preview | Out-Null
& "$lib/faro.exe" "$lib/shaders" salida/faro/preview 384 4 4 2 &&
node c_api/faro/atlas.mjs salida/faro/preview 384 192 salida/faro/preview.png 4 2
```

Open `salida/faro/preview.png` as an image. This pass uses four headings and two poses, so it will not fit the viewer.

### Render the full sheet

Keep the same shell and `lib` from above. On Linux run

```sh
mkdir -p salida/faro && mkdir salida/faro/full &&
"$lib/faro" "$lib/shaders" salida/faro/full 768 32 8 8 &&
cp c_api/faro/index.html salida/faro/
```

On Windows run

```powershell
New-Item -ItemType Directory -ErrorAction Stop salida/faro/full | Out-Null
& "$lib/faro.exe" "$lib/shaders" salida/faro/full 768 32 8 8 &&
Copy-Item c_api/faro/index.html salida/faro/
```

On either platform, after a successful render, run

```sh
node c_api/faro/atlas.mjs salida/faro/full 768 192 salida/faro/faro.png &&
node c_api/faro/atlas.mjs --check salida/faro/faro.png
```

Open `salida/faro/index.html`. The original example stays intact.

The last four renderer arguments are the side in pixels, samples per pixel, directions and frames per direction. Each count of directions or frames must be 1, 2, 4 or 8. The renderer spaces them evenly over the cycle. For instance, four directions give rows 0, 2, 4 and 6. The two digits of `24.rgba` mean direction 2, pose 4. Pass matching counts to [atlas.mjs](atlas.mjs) after the output filename, or omit both for 8 × 8.

## Where the transparency comes from

The scene contains only an opaque character and the sky. `retina_read_rgba8` supplies colour. `retina_read_first_hit` supplies the object ID at the pixel centre. A sky miss (`UINT32_MAX`) gets zero alpha. When reducing 768 to 192, the packer averages just the foreground colours in linear light and stores coverage out of 16 samples in alpha.

If you add a floor or scenery, select only the character’s object IDs. This mask treats cutout textures as solid and cannot represent transmission through glass or motion blur.

The original sheet was rendered on a Tesla T4 with three bounces. Thanks to [Alex Hughes](https://github.com/alex-hughes-miris) for the [C API](https://github.com/BenGFly/retina/pull/32) and [first-hit queries](https://github.com/BenGFly/retina/pull/45).
