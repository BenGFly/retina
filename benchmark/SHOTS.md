# Three short shots against Cycles

With the same **512 samples and two neighbours per side** on each shot, Retina had lower linear RGB error and less flicker than both Cycles settings in the second trial. The two interiors already did well. The change is on Spheres, where following a moving object used to drag its reflections along. The new weighting cuts the measured error there by 50.5% and flicker by 48.9%.

This is a test of denoised video at a similar frame time on **one Tesla T4**, with eight output frames per shot. It says little about raw ray quality, arbitrary materials, long sequences or newer GPUs. In a separate [19-scene test](datos/shots/unfiltered.json) with both renderers at 4,096 samples per pixel and **no denoising**, Cycles had lower error in **all 19**. The median of Retina's error divided by Cycles' error was 1.97. The three highest ratios were 6.5 on `piel`, 8.2 on `metal07` and 20.2 on `textura`. A sample can cost different amounts of work in the two engines.

## Reproduce the tables

From the repository root, with Python 3.10 or later and its standard library, run

```sh
python benchmark/shots.py
```

This checks the per-frame records and prints both seed tables, the controls and the GPU timings. It checks the tables in this document and [the README](../README.md#against-cycles) against the numbers in [resultados.json](resultados.json). Add `--write` to refresh them, preserving other sections of the JSON. No Blender, Retina, network or GPU is needed. The records contain per-frame errors and image hashes. Checking those records does not remeasure pixels.

## Render and measure

The [scene builder](shot_scenes.py) creates the Blender scenes from scratch. The [runner](render_shots.py) uses Blender's bundled Python and NumPy. Its default run needs Blender 5.3.1 with an OptiX GPU. This command renders the 4,096-sample references, renders both Cycles settings for the second seed and measures the results.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python benchmark/render_shots.py -- --output runs/cycles
```

Use a new output directory each time. The runner replaces the current Blender scene. Launch a separate background process as shown. It saves linear EXRs, the results per shot, frame times and SHA-256 hashes in the output directory. It takes the published sample counts as given. A different machine can take very different times at those counts. The script does not use a time from this machine to claim equal time on yours.

- For a quick pipeline check, add `--shots spheres --smoke`. This uses a small sample count even for the reference. Its numbers are unsuitable for comparisons.
- Add `--cpu` to use the CPU for Cycles and its denoiser. This also works without OptiX.
- Add `--both-seeds` to render both trials and `--save-blend` to keep the scenes. Use `--shots corridor gallery` to select shots.
- An optional `--archived-references DIRECTORY` accepts the original reference EXRs under `DIRECTORY/<shot>/reference/<frame>-<block>.exr` with frames starting at 1 and blocks at 0. The runner checks each file against the recorded SHA-256. These large EXRs are omitted here. The default renders new ones.

**The Retina CLI and Blender add-on are awaiting release. The Retina side can be rerun when the CLI ships with 0.1.** The five exported GLBs are included so that the comparison needs no private add-on. When the CLI is available, pass its path to the same runner. This also runs both controls and the 768-sample alternatives.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python benchmark/render_shots.py -- --output runs/both --retina /path/to/retina --both-seeds
```

The runner reports the time for each Retina frame from a supplied GLB. The JSON gives a separate estimate, `ms_with_archived_export`, with the original export time added. It does not measure a new export.

## Second seed

We fixed the reflection thresholds on **Spheres with Retina seed 3319** before testing seed 7757. The seed change tests another draw of the paths on the same scenes. The second trial uses Retina 7757 and Cycles base seed 5741. Lower error and flicker are better. Adaptive counts are upper limits.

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

Compared with the **lower error** and **lower flicker** of the two Cycles runs, Retina reduced those quantities by 31.7% and 31.2% on Corridor, 26.5% and 26.2% on Gallery and 22.5% and 21.5% on Spheres. The largest time difference in this table was 4.52% more per frame for fixed-sample Cycles on Corridor.

Each timing is the mean of a single eight-frame run. The matching is approximate. In the [Spheres calibration](datos/shots/spheres/cycles.json) for Cycles seed 353, an adaptive limit of 128 samples took 84 ms per frame and a limit of 130 took 165 ms. Differences of a fraction of a millisecond in the selected runs do not establish a speed advantage.

## First seed, used during development

Retina used 3319 and Cycles used 353. These numbers include the shot used to choose the thresholds.

<!-- development -->
| Shot | Engine | Samples | ms/frame | Error | Flicker |
|---|---|---:|---:|---:|---:|
| Corridor 512 × 288 | Retina | 512 | 970.90 | 0.02031666 | 0.02066663 |
|  | Cycles fixed | 79 | 990.01 | 0.02927986 | 0.02918124 |
|  | Cycles adaptive | 77 | 985.88 | 0.02960379 | 0.02950875 |
| Gallery 512 × 288 | Retina | 512 | 472.53 | 0.00371383 | 0.00361309 |
|  | Cycles fixed | 77 | 476.44 | 0.00491404 | 0.00477683 |
|  | Cycles adaptive | 68 | 475.98 | 0.00507539 | 0.00493011 |
| Spheres 160 × 100 | Retina | 512 | 95.00 | 0.00079142 | 0.00064523 |
|  | Cycles fixed | 168 | 102.30† | 0.00101905 | 0.00082170 |
|  | Cycles adaptive | 128 | 84.01† | 0.00118337 | 0.00100396 |
<!-- /development -->

† We kept the two first-seed Spheres trials outside the 5% time window. Cycles fixed took 7.7% more time than Retina and adaptive took 11.6% less. Neither is used in the second-seed comparison.

## What changed

A motion vector locates the same surface on a neighbouring frame. It can miss the reflection on that surface. The new rule reduces the weight of neighbours when a glossy surface moves on screen or turns. It also checks whether the proposed colour shift follows a nearby colour gradient on the same surface. It only changes temporal weights. It never substitutes the neighbouring spatial pixels for the result.

The test uses the motion of the reflecting surface. If that surface and the camera stay still and only the reflected object moves, the test misses it. It skips glass with transmission above 0.5 when the material casts shadows. Very small triangles far from the origin can show a spurious turn from rounding, even at rest. A CPU simulation with 1 mm triangles about 10 m from the origin flagged roughly 9% of them. That figure describes this synthetic test.

The rule applies in `exacto` mode only. At low sample counts, suppressing neighbours can make noise and flicker worse. When tried in normal mode at 16 samples, the rule raised flicker by 9.2% on Metal, 12.1% on Window and 19.4% on Dark in a separate PNG test. We left normal mode unchanged, including for people who run it at high sample counts. A better decision would compare reflection travel with remaining noise per pixel.

The two new controls are 192 × 108. Moving has a coated moving sphere, a metallic blue sphere and an animated camera. Static freezes the same scene. In both, we used seed 7757. Below, `512 + 2` means 512 samples with up to two denoised neighbours on each side. `768 + 0` spends 24 samples at each of the same 32 shutter times and combines no neighbours.

<!-- controls -->
| Shot | Retina variant | ms/frame | Error | Flicker |
|---|---|---:|---:|---:|
| Spheres | Before, 512 + 2 | 78.79 | 0.00159881 | 0.00126807 |
|  | After, 512 + 2 | 81.15 | 0.00079174 | 0.00064808 |
|  | 768 + 0 | 81.21 | 0.00081595 | 0.00065459 |
| Moving | Before, 512 + 2 | 91.99 | 0.00559635 | 0.00481718 |
|  | After, 512 + 2 | 93.55 | 0.00543678 | 0.00461414 |
|  | 768 + 0 | 90.60 | 0.00514309 | 0.00438491 |
| Static | Before, 512 + 2 | 87.31 | 0.00551964 | 0.00093798 |
|  | After, 512 + 2 | 84.55 | 0.00551964 | 0.00093798 |
<!-- /controls -->

These times omit export. The Moving and Static after runs used Vulkan validation. They test image quality and are not matched-time claims. On **Moving**, 768 without neighbours still has lower error and less flicker. The new rule helped 512 on that shot, but it did not close the gap. All eight Static PFM files and all sixteen interior PFM files were identical before and after the change on the second seed.

## Measurement details

- **Hardware and versions.** Linux on a Tesla T4, driver 580.82.07. Blender 5.3.1 (build `6dba84d904e6`) ran Cycles with OptiX. Retina used Vulkan. All headline times come from the same card with exclusive GPU access. A separate T4 ran the repeatability checks.
- **Shots.** Corridor has forty emissive meshes. Gallery has a side window. Both interiors have diffuse surfaces, a moving camera and a moving box. Spheres has a moving camera, depth of field and a moving dielectric sphere. The default Spheres materials have no extra clearcoat. The inputs are deliberately small and use materials the exporter handles. Other scenes can lose features in translation.
- **Sampling.** Frames 1 through 8 at 24 fps, a centred half-frame shutter, a Blackman–Harris filter of width 1.5, up to 16 bounces and no effective energy clamp. Retina used `exacto: true`, 32 shutter times × 16 samples, no Russian roulette, no light cache, zero neighbours before denoising and two per side afterwards. In the logs `previos: -1` records an omitted setting. In Blood, omit `previos` or use `motor.PREVIOS_AUTO`. At render creation that selects zero in exact mode and one in normal mode. An explicit count overrides the default. Pre-denoising neighbours can smear moving highlights even in exact mode. They require `estabiliza` and are disabled when archiving. Both stages together use at most four neighbours per side. Motion inside the shutter is sampled at discrete poses.
- **Cycles.** The light tree was enabled. Minimum light bounces were 0 for the interiors and 16 for Spheres. Fixed sampling uses the listed count. Adaptive sampling uses threshold 0.01 and automatic minimum (0). In both modes the frame seed is the base seed plus `1009 × frame`, with automatic seed animation disabled.
- **Denoising.** Both engines used Open Image Denoise on the GPU with albedo and normal guides. Cycles requested High quality, Accurate prefiltering and `RGB_ALBEDO_NORMAL` for one frame at a time. Retina used the CUDA device, Medium prefiltering on the two guides and a High quality HDR RT filter with `cleanAux`, then merged denoised frames.
- **Time.** Mean wall time for eight outputs, including frame preparation, tracing, denoising and writing. Retina also pays for neighbour preparation on its first output. Eleven frames were traced to produce eight with neighbours. We spread a single GLB export over the eight frames, adding 30.02 ms per frame on Corridor, 19.87 ms on Gallery and 12.05 ms on Spheres. Cycles used persistent data. Process startup, initial upload, shader loading, warm-up, sample calibration and shutdown are excluded. Loading and shutdown cost about 30 seconds in an earlier Corridor run.
- **Picking sample counts.** We sampled frames 1 and 5 at 8 and 128 samples (512 instead of 128 for Spheres) to estimate the Cycles budget. We then timed complete eight-frame trials and kept the closest by time, independently for each mode and seed. The second-seed adaptive Gallery retry required at least the Retina time. The 69-sample run at 461.30 ms fell short of 478.03 ms. We retained all trials in the three `cycles.json` files. We never interpolated an image error or used one to pick a trial.

### Reference and metrics

All engines were measured against the same **undenoised, non-adaptive Cycles reference** for each frame. We apply no view transform, exposure correction, clipping or PNG conversion to the measured linear RGB values. Each reference has 4,096 samples per pixel.

| Shot | Reference blocks | Seed for frame i, starting at 1 |
|---|---|---|
| Corridor and Gallery | Average of two 2,048-sample EXRs in double precision | 29011 + 1009i and 49022 + 1009i |
| Spheres | One 4,096-sample EXR | 1187 + 97(i − 1) |
| Moving and Static | One 4,096-sample EXR | 27013 + 1009i |

Let `e[i] = render[i] − reference[i]`. **Error** is the root mean square of `e` across all eight frames, pixels and channels. **Flicker** is the root mean square of `e[i] − e[i−1]` across the seven transitions, divided by √2. This measures changes in error at the same pixel without motion compensation. The seven transitions are correlated. The reference itself is noisy. The two independent halves put its estimated noise at 0.004166 in Corridor and 0.003192 in Gallery. Small differences deserve caution, especially in Gallery.

### GPU timestamps

These are GPU milliseconds per dispatch before and after the reflection change, measured separately from the wall times. The Motion and Store columns average 11 dispatches per shot, Merge averages eight. The first output includes four Motion and Store dispatches, then there is one of each per output. The timestamp runs reproduced all 80 PFM hashes across both variants and all five shots. The small differences between single runs do not establish a speed change.

<!-- gpu -->
| Shot | Motion, ms | Store, ms | Merge, ms |
|---|---:|---:|---:|
| Corridor | 0.08565 → 0.08282 | 0.34779 → 0.34359 | 0.58754 → 0.59578 |
| Gallery | 0.10003 → 0.09640 | 0.39283 → 0.38292 | 0.64237 → 0.63639 |
| Spheres | 0.01707 → 0.01747 | 0.06443 → 0.06465 | 0.07449 → 0.06458 |
| Moving | 0.02120 → 0.02070 | 0.07467 → 0.07387 | 0.09309 → 0.08511 |
| Static | 0.02142 → 0.02121 | 0.07337 → 0.07291 | 0.10154 → 0.10145 |
<!-- /gpu -->

## What the records cover

Each [shot directory](datos/shots) contains a GLB, reference settings and hashes, per-frame measurements and build hashes. `before` is the old rule. `retina` is the build timed for the comparison. `exact` is the build that limits the change to exact mode. The latter reproduced the 64 tested 512-sample PFM files byte for byte. Integrating a separate hair change reproduced the 48 files checked for the three main shots and two seeds. The timings above remain those of the measured builds.

The [normal-mode check](datos/shots/normal) uses 13 scenes, two frames and two seeds at 8 × 2 samples with one neighbour before denoising and two afterwards. It uses 8-bit PNG values and a different scale from the linear RGB comparison. Limiting the rule to exact mode kept 52 of 52 PNGs byte-identical to the previous version. The [integration check](datos/shots/merged-normal) independently kept 52 of 52 unchanged against the version with the hair work.

### Independent replay

The [replay records](datos/shots/replay.json) are from another T4 using the original EXRs. All 80 Retina PFM hashes matched, including both seeds on the three main shots and two 768-sample controls on the second seed. For Cycles, the largest absolute relative changes across the six second-seed rows were **0.094% in error and 0.101% in flicker**. Across the six first-seed rows they were 0.118% and 0.090%. This GPU was shared, so the repeat times are excluded from the comparison.

We saw larger changes in Cycles when we skipped the pilot renders, even at the same seed. The runner rebuilds the scene after rendering references, includes calibration frames and restarts the two second-seed adaptive interior trials as in the original runs. A replay can still vary with the hardware, denoiser and reference noise.
