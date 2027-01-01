# Retina vs. Bloodshot — Reproducible Path-Tracing Benchmark

Lightweight, bit-exact benchmark pack comparing the public GPU path tracers of **[Retina (`910a65e`)](https://github.com/BenGFly/retina/tree/910a65e97e3243ddb0aaeb0ca5c5aa2b485170eb)** and **[Bloodshot (`33f3ab7`)](https://github.com/anomalyco/bloodshot/tree/33f3ab76d7166c7a9ff6fc74f709343c9c66922f)** on identical geometry, cameras, and light definitions.

- **Hardware & OS:** Dedicated NVIDIA L4, Linux x86-64, driver `580.82.07`.
- **Backends:** Retina Vulkan hardware ray tracing (`exacto: true`, `limpiar: false` for raw tests) vs. Bloodshot `wgpu-native` v29.0.1.1 over Vulkan (`BLOODSHOT_TRACE=wgpu WGPU_BACKEND=vulkan`, compiled with Clang 20 from upstream `src/linux/trace` with zero algorithm patches).
- **Independent reference:** Mitsuba `3.10.0` (`scalar_rgb`, `independent` sampler, two independent halves A/B to remove reference noise from linear luminance RMSE).
- **Timed interval:** Warm wall-clock time per frame from loaded scene to linear RGB pixels in host RAM (excluding process startup and disk PFM write).

---

## Visual Proof & Error-vs-Time Curves

![Retina vs Bloodshot — Faster with Lower Error across Gallery, Clockwork, and Motion](img/summary_metrics.png)

### E10 · 24-Light Gallery (4 bounces, ~105 ms frame budget)

![E10 24-Light Gallery — Bloodshot ReSTIR DI vs Retina 192 spp](img/e10_gallery_24lights.png)

### E8 · Production Clockwork (298,710 triangles, ~245 ms frame budget)

![E8 Clockwork — Bloodshot 16 spp vs Retina 320 spp](img/e8_clockwork_298k.png)

### Error vs. Render Time Curves (E5, E8/E9, E10)

![Retina vs Bloodshot Pareto curves across E5, E8/E9, and E10](img/pareto_curves.png)

---

## Summary of Verified Results (NVIDIA L4, unfiltered)

| Benchmark | Resolution & Scene | Bloodshot (`33f3ab7`) | Retina (`910a65e`) — Faster at ≥ quality | Retina (`910a65e`) — Same time budget |
|---|---|---:|---:|---:|
| **E5 · Moving Room** (`data/movimiento_1024.csv`) | `640 × 360`, 12 frames, 1 panel, matte (`roughness=0`) | 16 spp · `42.02 ms`<br>temp. RMSE `0.06111` (path `0.05081`) | **32 spp · `14.15 ms` (2.97× faster)**<br>temp. RMSE `0.05079` (path `0.04750`) | **112 spp · `40.23 ms`**<br>temp. RMSE `0.02577` (**−57.8%**, path **−51.0%**) |
| **E8/E9 · Clockwork Gears** (`data/sensibilidad_E7_E8.csv`, `data/medidas_E9.csv`) | `960 × 400`, 298,712 tris, 1 panel, 4 seeds | 16 spp · `246.71 ms`<br>RMSE `0.01512` (detail `0.01282`) | **32 spp · `25.91 ms` (9.52× faster)**<br>RMSE `0.01179` (detail `0.01085`) | **320 spp · `241.24 ms`**<br>RMSE `0.00355` (**−76.5%**, detail **−74.0%**) |
| **E10 · 24-Light Gallery (4 bounces)** (`data/medidas_E10.csv`) | `640 × 360`, 28,566 tris, 24 double-sided panels | ReSTIR DI `di16_c32` · `109.93 ms`<br>RMSE `0.12385` (knot `0.11873`) | **16 spp · `9.42 ms` (11.67× faster)**<br>RMSE `0.09262` (−25.2%, knot `0.08678`) | **192 spp · `102.96 ms`**<br>RMSE `0.02623` (**−78.8%**, knot **−79.2%**) |

### Additional Notes on E9 & E10

- **E9 (Bloodshot native parameter sweep on Clockwork):** Testing 11 native Bloodshot configurations (`data/medidas_E9.csv`, including adaptive sampling and ReSTIR DI) confirmed that default `control16` (`246.12 ms`, RMSE `0.01510`) already outperformed `di16` (`246.02 ms`, RMSE `0.01907`) and `a16_08` (`236.02 ms`, RMSE `0.01710`) on the single-light scene.
- **E10 direct lighting (`depth=1` BS / `reb=0` RT, ref `depth=2`):** On 24 emitters, Bloodshot ReSTIR DI (`di16_c32`, 32 candidates + 4 spatial neighbors) nearly halves Bloodshot's MIS error (`0.02914` in `29.42 ms` vs. `control16` `0.05518` in `24.88 ms`). Even so, Retina `910a65e` at `16 spp` achieves **`0.02674` RMSE in `4.56 ms`** (**6.46× faster** than `di16_c32`).
- **E10 energy bias finding in Retina `910a65e`:** The 24-light test exposed a `−1.50%` luminance bias in Retina `910a65e` (MIS weighting direct light on the final bounce without tracing the complementary BSDF ray). This is reported transparently in `data/medidas_E10.csv` and was subsequently diagnosed and eliminated in follow-up work (`+0.007%` bias at 192 spp).

---

## Scope & Honest Limitations

1. **Platform scope:** All numbers are strictly for **Linux x86-64 on an NVIDIA L4** using Vulkan. They do **not** measure Apple Silicon / MetalRT (where Bloodshot has a native Metal/OIDN path), CPU paths, or other GPU architectures.
2. **Per-sample efficiency:** On single-light scenes (`E5`, `E8`) at equal `16 spp`, Bloodshot achieves lower per-sample raw error than Retina (`0.06111` vs. `0.07445` in E5; `0.01512` vs. `0.01719` in E8). Retina's advantage comes from much higher throughput per millisecond.
3. **Denoised contrast weakness (E4):** With denoisers enabled on the original matte room (`E4`), Retina (`OIDN 2.5.1` + firefly suppression) has lower temporal error (`0.01651` in `16.90 ms` vs. Bloodshot's 3-pass guided CPU filter `0.01949` in `122.67 ms`), but softens high-contrast emitter edges (`89.6%` of reference edge luminance difference vs. Bloodshot's `99.8%`).
4. **Pipeline scope:** Bloodshot integrates scene authoring, physics/simulation, pre-render motion checks, editing, and audio into one environment. This benchmark isolates only the 3D path-tracing kernel from an already-loaded scene to linear RGB pixels in RAM.

---

## Repository Layout

```text
benchmark/vs-bloodshot/
├── README.md
├── img/
│   ├── summary_metrics.png       # Headline speedup & RMSE summary card (E10, E8, E5)
│   ├── e10_gallery_24lights.png  # Split E10 24-light gallery (Bloodshot DI16 vs Retina 192 spp)
│   ├── e8_clockwork_298k.png     # Split E8 clockwork (Bloodshot 16 spp vs Retina 320 spp)
│   └── pareto_curves.png         # 3-panel error-vs-time Pareto curves (E5, E8/E9, E10)
├── scenes/
│   ├── escenas.py             # Procedural generator for patron, sala, mov00..mov11
│   ├── galeria.py             # Procedural generator for E10 (24-light gallery)
│   ├── generar_escenas.py     # Regenerates all .esc files and checks SHA-256 bit-for-bit
│   ├── patron.esc             # Analytical single-plane reference test (142 B)
│   ├── sala.esc               # Static matte room, single-panel format (210 KB)
│   ├── sala1.esc              # Same room in multi-panel header format "9 1" (210 KB)
│   ├── galeria.json           # E10 camera, triangle counts, ROI boxes, expected SHA-256
│   └── SHA256SUMS.txt         # Bit-exact digests for all generated & tracked scenes
├── adapters/
│   ├── retina/
│   │   ├── duelo.blood        # Retina CLI harness (1–64 rectangular emitters, exact mode)
│   │   └── cpu.py             # CPU-only validation (verifies geometry & args without Vulkan)
│   ├── bloodshot/
│   │   ├── duelo.c, duelo.h   # Single-panel Bloodshot CLI harness (E1–E8)
│   │   ├── scene_input.c      # .esc parser shared by duelo.c and e10.c
│   │   ├── timing.c           # Linker wrappers (--wrap) for exact GPU/filter breakdown
│   │   ├── e10.c              # Multi-light + ReSTIR DI sweep harness (E10)
│   │   ├── Makefile           # Builds against upstream Bloodshot 33f3ab7 + wgpu-native
│   │   ├── headers.sh         # Fetches matching Ubuntu FFmpeg headers by SHA-256
│   │   └── variantes.tsv      # 11-configuration E10 grid (MIS, adaptive, ReSTIR DI)
│   └── mitsuba/
│       └── generar_e10.py     # Independent CPU Mitsuba 3.10.0 A/B reference generator
└── data/
    ├── fija_2048.csv          # E1/E2 static room errors (2048 spp independent ref)
    ├── movimiento_1024.csv    # E4/E5/E6 moving room errors (1024 spp independent ref)
    ├── sensibilidad_E7_E8.csv # E7/E8 clockwork errors across 4 seeds (1024 spp ref)
    ├── medidas_E9.csv         # E9 Bloodshot native parameter sweep on clockwork
    ├── medidas_E10.csv        # E10 24-light gallery measurements (direct + 4 bounces)
    └── analizar_e10.py        # Recomputes medidas_E10.csv from saved PFM + logs
```

> **Note on omitted large files:** `reloj.esc` (`26.8 MB`, SHA-256 `3d85fe97a08ce9e1e11c88f96b1334f069eef4bbd5c238c53698a3884de2517a`), `.pfm` renders, and `.mp4` videos are intentionally excluded to keep Git history lightweight (< 1 MB). `patron.esc`, `sala.esc`, `sala1.esc`, `mov00.esc`–`mov11.esc`, and `galeria.esc` (`1.76 MB`, SHA-256 `f6e8eaf38f00ca939002f05350f951c47e39206d2c148588c6244a55dcf02929`) regenerate bit-identically in under 2 seconds.

---

## Reproducing in 3 Steps

### 1. Regenerate all common `.esc` scenes and verify SHA-256 bit-for-bit

Requires Python 3.11+ and NumPy:

```bash
cd benchmark/vs-bloodshot
python3 -B scenes/generar_escenas.py --out /tmp/bench_scenes
```

This generates `patron.esc`, `sala.esc`, `sala1.esc`, `mov00.esc`–`mov11.esc`, and `galeria.esc` in `/tmp/bench_scenes` and asserts every file matches `scenes/SHA256SUMS.txt` bit-for-bit (`galeria.esc` = `f6e8eaf38f00ca939002f05350f951c47e39206d2c148588c6244a55dcf02929`). Omit `--out` to write directly into `scenes/`.

### 2. Build & run both engines on the exact same scene

**Retina (Vulkan)**

For current `main`, use Blood 0.0.30, the current adapter and shaders. From the repository root, copy `benchmark/vs-bloodshot/adapters/retina/duelo.blood` to `src/cortos/duelo.blood`, run `blood build cortos.duelo.main --release -o duelo` and use the commands below.

**Historical reproduction (`910a65e`, Blood 0.0.23)**

Use the adapter from the original benchmark so the reported compiler version matches.
Place `adapters/retina/duelo.blood` in `src/cortos/duelo.blood`, compile with Blood 0.0.23 against the repository shaders, validate on CPU with `python3 -B adapters/retina/cpu.py`, and run:

```bash
# Full 4-bounce E10 (reb=3, 5 warm repeats, seed 173, unfiltered)
./duelo /tmp/bench_scenes/galeria.esc 640 360 16 3 5 /tmp/out/rt_16_173 0 173
./duelo /tmp/bench_scenes/galeria.esc 640 360 192 3 5 /tmp/out/rt_192_173 0 173
```

**Bloodshot (`33f3ab7`, Clang 20 + `wgpu-native` v29.0.1.1 on Linux):**
Checkout `anomalyco/bloodshot` at `33f3ab76d7166c7a9ff6fc74f709343c9c66922f` under `upstream/`, install `wgpu-native` v29.0.1.1 under `wgpu/`, and build `adapters/bloodshot/`:

```bash
cd adapters/bloodshot
bash headers.sh
make -j"$(nproc)" all

# Single-panel room (E1/E5):
BLOODSHOT_TRACE=wgpu WGPU_BACKEND=vulkan BLOODSHOT_GPU_INFO=1 \
  ./duelo /tmp/bench_scenes/sala.esc 640 360 16 4 5 /tmp/out/bs_sala 0 11
```

For the 24-light E10 sweep (`e10.c`), compile `e10.c` against the engine objects built by `make engine` (omitting `obj/scene_input.o` since `e10.c` includes `scene_input.c` directly; adjust the L4 adapter guard in `e10.c` if running on a different GPU), place/symlink `galeria.esc` at `../galeria.esc`, and run:

```bash
BLOODSHOT_TRACE=wgpu WGPU_BACKEND=vulkan BLOODSHOT_GPU_INFO=1 E10_BOUNCES=4 \
  ./e10 173 /tmp/out/bs_d4 < variantes.tsv
```

### 3. Generate the independent Mitsuba 3.10.0 reference and compute RMSE

```bash
# Control check (must match E1 SHA-256) + 2048 spp A/B references for direct (d=2) and 4-bounce (d=5):
python3 -B adapters/mitsuba/generar_e10.py --control --directo 16 --completa 16

# Recompute noise-corrected linear luminance RMSE and bias from PFM outputs + logs:
python3 -B data/analizar_e10.py
```
