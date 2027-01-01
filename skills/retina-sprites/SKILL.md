---
name: retina-sprites
description: Create, inspect and integrate Retina Faro character sprite sheets for games using the C API and offline atlas tools.
---

# retina-sprites

Run from a [Retina](https://github.com/BenGFly/retina) checkout. See [AGENTS.md](https://github.com/BenGFly/retina/blob/main/AGENTS.md) for the canonical workflow and [Blood v0.0.23](https://github.com/anomalyco/blood/blob/v0.0.23/skills/blood/SKILL.md) for language guidance. Match the tag to package.blood if the checkout differs.

With Node 22.15+ run the bundled control from the checkout:

```sh
node c_api/faro/atlas.mjs --check
```

Expect ok and 64 unique frames. Open c_api/faro/index.html offline. Pause on the last and first frames and check foot contact against both backdrops.

To change the walk, edit paints or pose in [faro.c](https://github.com/BenGFly/retina/blob/main/c_api/faro/faro.c). Keep mesh order, dimensions and materials stable across poses. Follow the [platform build and preview commands](https://github.com/BenGFly/retina/blob/main/c_api/faro/README.md) with Vulkan. Use an empty directory for each attempt so the packer cannot combine runs. Check antenna clearance and the ground anchor in the preview before rendering eight directions.

```sh
node c_api/faro/atlas.mjs --check salida/faro/faro.png
```

Verify the new sheet in a copy of the viewer beside the new PNG. At 100 ms per frame, anchor each 192 × 192 crop at (96,164). Inspect front, side and rear loops for sliding or clipping. Report which PNG was checked, coverage and directions reviewed. Keep the bundled example intact unless replacement was requested.
