"""Run in Blender with --factory-startup. See SHOTS.md for full and short runs."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shot_scenes import scene
from shots import CONTROLS, DATA, FRAMES, PAIRS, SHOTS, check, read, reference


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_exr(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        w, h = image.size
        pixels = np.empty(h * w * image.channels, dtype="f4")
        image.pixels.foreach_get(pixels)
        return pixels.reshape(h, w, image.channels)[..., :3].copy()
    finally:
        bpy.data.images.remove(image)


def read_pfm(path, w, h):
    # Both Blender and PFM start with the bottom row.
    with path.open("rb") as f:
        check(f.readline().strip() == b"PF" and f.readline().split() == [str(w).encode(), str(h).encode()]
              and f.readline().strip() == b"-1.0", path)
        pixels = np.fromfile(f, dtype="<f4")
    check(pixels.size == w * h * 3, path)
    return pixels.reshape(h, w, 3)


def measure(images, ref):
    check(len(images) == len(ref) == 8, "eight frames")
    check(all(a.shape == b.shape == ref[0].shape and np.isfinite(a).all() and np.isfinite(b).all()
              for a, b in zip(images, ref)), "RGB image sequence")
    diff = np.stack(images) - np.stack(ref)

    def rms(x):
        return math.sqrt(float(np.mean(np.square(x, dtype="f8"))))

    return dict(error=rms(diff), flicker=rms(np.diff(diff, axis=0)) / math.sqrt(2))


def configure(sc, w, h, settings, cpu):
    sc.render.engine = "CYCLES"
    rr = sc.render
    rr.resolution_x, rr.resolution_y, rr.resolution_percentage = w, h, 100
    rr.pixel_aspect_x = rr.pixel_aspect_y = 1
    rr.use_persistent_data = True
    rr.use_compositing = rr.use_sequencer = False
    rr.film_transparent = rr.use_border = rr.use_multiview = False
    rr.image_settings.file_format = "OPEN_EXR"
    rr.image_settings.color_mode = "RGB"
    rr.image_settings.color_depth = "32"
    rr.image_settings.exr_codec = "NONE"
    rr.use_file_extension = True
    for key, value in settings.items():
        setattr(sc.cycles, key, value)
    sc.cycles.adaptive_threshold = .01
    sc.cycles.adaptive_min_samples = 0
    sc.view_layers[0].cycles.use_denoising = True
    if cpu:
        sc.cycles.device = "CPU"
        sc.cycles.denoising_use_gpu = False
    bpy.context.view_layer.update()


def optix():
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    names = []
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
        if device.use:
            names.append(device.name)
    if not names:
        raise RuntimeError("No OptiX device. Use --cpu for a CPU-only Cycles run.")
    return names


def render(sc, path, frame, samples, seed, denoise=False, adaptive=False):
    c = sc.cycles
    c.samples, c.seed, c.use_denoising, c.use_adaptive_sampling = samples, seed, denoise, adaptive
    sc.render.filepath = str(path)
    start = time.perf_counter()
    sc.frame_set(frame)
    state = bpy.ops.render.render(write_still=True)
    ms = 1000 * (time.perf_counter() - start)
    check("FINISHED" in state and path.is_file() and c.seed == seed and c.samples == samples
          and c.use_denoising == denoise and c.use_adaptive_sampling == adaptive, path)
    return ms


def make_reference(args, sc, shot, folder, blocks):
    out = folder / "reference"
    out.mkdir()
    images, info = [], []
    for i in FRAMES:
        pieces = []
        for j, b in enumerate(x for x in blocks if x["frame"] == i):
            path = out / f"{i}-{j}.exr"
            seed = b["settings"]["seed"]
            samples = b["settings"]["samples"] if not args.smoke else 4
            if args.references:
                path = args.references / shot / "reference" / path.name
                check(digest(path) == b["exr"], path)
            else:
                render(sc, path, i, samples, seed)
            pieces.append(read_exr(path))
            info.append(dict(frame=i, samples=samples, seed=seed, exr=digest(path)))
        # The interiors were stored as two independent 2,048-sample blocks.
        images.append(np.mean(pieces, axis=0, dtype="f8") if len(pieces) == 2 else pieces[0])
    return images, info


def cycles_run(sc, folder, mode, seed, samples, ref):
    out = folder / f"{mode}-{seed}"
    out.mkdir()
    paths = [out / f"{i}.exr" for i in FRAMES]
    times = [render(sc, path, i, samples, seed + 1009 * i, True, mode == "adaptive")
             for i, path in zip(FRAMES, paths)]
    return dict(engine="Cycles", mode=mode, seed=seed, samples=samples, ms=sum(times) / 8,
                frame_ms=times, hashes=[digest(p) for p in paths], **measure([read_exr(p) for p in paths], ref))


def retina_run(args, shot, folder, seed, neighbours, samples):
    source = DATA / shot
    cfg = read(source / f"retina-{seed}.json")["ajustes"]
    cfg.update(previos=0, vecinos=neighbours, muestras=samples // cfg["instantes"])
    out = folder / f"retina-{seed}-{neighbours}"
    out.mkdir()
    settings = out / "settings.json"
    settings.write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    cmd = [args.retina, source / "scene.glb", "--ajustes", settings, "--fotogramas", "1-8",
           "--sal", out, "--lineal"]
    p = subprocess.run(cmd, check=True, capture_output=True, encoding="utf-8")
    if p.stderr.strip():
        raise RuntimeError(p.stderr)
    frames = [json.loads(line) for line in p.stdout.splitlines() if line.startswith("{")]
    check([f["n"] for f in frames] == FRAMES and all(f["limpieza"] > 0 for f in frames), shot)
    times = [f["fotograma_ms"] for f in frames]
    paths = [out / f"{i}.pfm" for i in FRAMES]
    row = dict(engine="Retina", seed=seed, samples=samples, neighbours=neighbours,
               ms=sum(times) / 8, frame_ms=times, hashes=[digest(p) for p in paths])
    return row, [read_pfm(path, cfg["ancho"], cfg["alto"]) for path in paths]


def build_scene(args, shot, cfg, ref):
    sc = scene(shot)
    configure(sc, cfg["ancho"], cfg["alto"], ref["blocks"][0]["settings"], args.cpu)
    if shot != "spheres":
        sc.view_settings.view_transform = "Standard"
        sc.view_settings.look = "None"
    return sc, ["CPU"] if args.cpu else optix()


# These selected adaptive trials ran in a second Blender process. The Gallery
# retry tested 72 and 73 samples before 71. Restore that history from the records.
RETRIES = {("corridor", "adaptive", 5741): 3, ("gallery", "adaptive", 5741): 1}


def replay(args, shot):
    folder = args.output / shot
    folder.mkdir()
    ref = reference(shot)
    cfg = read(DATA / shot / "retina-7757.json")["ajustes"]
    sc, devices = build_scene(args, shot, cfg, ref)
    if args.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(folder / f"{shot}.blend"), copy=True)
    pairs = PAIRS if args.both_seeds and shot in SHOTS else PAIRS[1:]
    retina = []
    if args.retina:
        for seed, _ in pairs:
            retina.append(retina_run(args, shot, folder, seed, 2, 32 if args.smoke else 512))
        if shot in ("spheres", "moving"):
            retina.append(retina_run(args, shot, folder, 7757, 0, 32 if args.smoke else 768))

    images, info = make_reference(args, sc, shot, folder, ref["blocks"])
    rows = [dict(row, **measure(frames, images)) for row, frames in retina]
    if shot in SHOTS:
        cycles = read(DATA / shot / "cycles.json")
        # With persistent data a previous render can change the next sample sequence.
        # Start a new scene after the reference and replay the recorded calibration frames.
        if not args.references:
            sc, devices = build_scene(args, shot, cfg, ref)
        render(sc, folder / "warm-up.exr", 1, 8, 1820, True)
        for key, mode in (("fijo", "fixed"), ("adaptativo", "adaptive")):
            runs = cycles["modos"][key]["semillas"]
            if not args.smoke and any((shot, mode, seed) not in RETRIES for _, seed in pairs):
                for n, _ in cycles["modos"][key]["pilotos"]:
                    for i in (1, 5):
                        render(sc, folder / f"pilot-{mode}-{n}-{i}.exr", i, n, 16111 + 1009 * i,
                               True, mode == "adaptive")
            for _, seed in pairs:
                series, = [d for d in runs if d["semilla"] == seed]
                samples = series["elegida"]
                start = RETRIES.get((shot, mode, seed))
                if start is not None and not args.smoke:
                    sc, devices = build_scene(args, shot, cfg, ref)
                    render(sc, folder / "retry-warm-up.exr", 1, 8, 1820, True)
                    for trial in series["pasadas"][start:]:
                        n = trial["muestras"]
                        if n == samples:
                            break
                        for i in FRAMES:
                            render(sc, folder / f"retry-{n}-{i}.exr", i, n, seed + 1009 * i, True, True)
                rows.append(cycles_run(sc, folder, mode, seed, 8 if args.smoke else samples, images))
        for row in rows:
            if row["engine"] == "Retina":
                # Replaying a supplied GLB measures no fresh export. Keep the actual time separate.
                row["ms_with_archived_export"] = row["ms"] + cycles["exportacion"]["ms"] / 8

    for row in rows:
        mode = row.get("mode", f"{row.get('neighbours')} neighbours")
        print(f"RESULT {shot} {row['engine']} {mode} seed {row['seed']}, {row['samples']} spp, "
              f"{row['ms']:.2f} ms, error {row['error']:.8f}, flicker {row['flicker']:.8f}", flush=True)
    return dict(devices=devices, reference=info, rows=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="New directory for renders and results")
    parser.add_argument("--retina", type=Path, help="Path to the optional Retina CLI")
    parser.add_argument("--shots", choices=list(SHOTS | CONTROLS), nargs="+",
                        help="Default: the three shots. With --retina also run the two controls.")
    parser.add_argument("--both-seeds", action="store_true", help="Also replay the development seed")
    parser.add_argument("--cpu", action="store_true", help="Use the CPU for Cycles and its denoiser")
    parser.add_argument("--save-blend", action="store_true", help="Save the Blender scenes too")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--smoke", action="store_true", help="Tiny sample counts to test the pipeline only")
    source.add_argument("--archived-references", dest="references", type=Path,
                        help="Use original, SHA-256-verified reference EXRs instead of rendering them")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    args.output = args.output.resolve()
    if args.retina:
        args.retina = args.retina.resolve(strict=True)
    if args.references:
        args.references = args.references.resolve(strict=True)
    selected = args.shots or list(SHOTS | CONTROLS if args.retina else SHOTS)
    if not args.retina and set(selected) & set(CONTROLS):
        parser.error("The controls compare Retina configurations. Supply --retina to run them.")
    if len(selected) != len(set(selected)):
        parser.error("A shot was requested twice.")
    args.output.mkdir(parents=True, exist_ok=False)
    results = dict(blender=bpy.app.version_string, smoke=args.smoke, shots={})
    if bpy.app.version_string != "5.3.1":
        print("The published runs used Blender 5.3.1. Results may differ on this version.")
    if args.smoke:
        print("Smoke test only. Sample counts differ from the benchmark.")
    for shot in selected:
        results["shots"][shot] = replay(args, shot)
        output = args.output / "results.json"
        output.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Saved {len(selected)} shot(s). Times exclude loading and GLB export.", flush=True)


if __name__ == "__main__":
    main()
