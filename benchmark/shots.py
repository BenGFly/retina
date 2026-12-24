"""Rebuild the eight-frame benchmark from the per-frame records, with Python 3.10+."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import sys
from statistics import mean, median

HERE = Path(__file__).resolve().parent
DATA = HERE / "datos/shots"
REPORT = HERE / "SHOTS.md"
RESULTS = HERE / "resultados.json"
SECTION = HERE.parent / "README.md"
SHOTS = {"corridor": "pasillo", "gallery": "ventana", "spheres": "esferas"}
CONTROLS = {"moving": "n13_reflejos", "static": "n13_quieto"}
PAIRS = ((3319, 353), (7757, 5741))
FRAMES = list(range(1, 9))
MODES = {"fijo": "fixed", "adaptativo": "adaptive"}
BANK = ("cielo_sol", "oscuro", "cristal", "metal", "ventana", "pelo", "luces",
        "fino", "hojas", "piel", "humo", "gotas", "rapido")


def check(ok, where):
    if not ok:
        raise ValueError(f"Inconsistent benchmark data in {where}")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def record_hash(path):
    # The hashed records came from Linux. A Git checkout may have changed LF to CRLF.
    return hashlib.sha256(path.read_text(encoding="utf-8").encode("utf-8")).hexdigest()


def close(a, b):
    return math.isfinite(a) and math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-12)


def check_hashes(seq, n, where):
    check(len(seq) == n and all(re.fullmatch("[0-9a-f]{64}", s) for s in seq), where)


def metrics(take, where):
    frames, errors = take["filas"], take["lineal"]["fotogramas"]
    check([f["n"] for f in frames] == [f["n"] for f in errors] == FRAMES, where)
    check(all(f["fotograma_ms"] > 0 for f in frames), where)
    ms = mean(f["fotograma_ms"] for f in frames)
    err = math.sqrt(mean(f["rmse"] ** 2 for f in errors))
    flicker = math.sqrt(mean(f["cambio"] ** 2 for f in errors[1:]) / 2)
    check(close(ms, take["ms"]) and close(err, take["lineal"]["rmse"])
          and close(flicker, take["lineal"]["temblor"]), where)
    return dict(ms=ms, error=err, flicker=flicker)


def reference(shot):
    r = read(DATA / shot / "reference.json")
    check(r["blender"] == "5.3.1" and r["optix"] == ["Tesla T4"] and r["shot"] == shot, shot)
    glb = DATA / shot / "scene.glb"
    check(hashlib.sha256(glb.read_bytes()).hexdigest() == r["glb"], glb)
    blocks = r["blocks"]
    halves = shot in ("corridor", "gallery")
    check_hashes([b["exr"] for b in blocks], 16 if halves else 8, shot)
    for i in FRAMES:
        rows = [b["settings"] for b in blocks if b["frame"] == i]
        if halves:
            seeds = [29011 + 1009 * i, 49022 + 1009 * i]
        else:
            seeds = [1187 + 97 * (i - 1) if shot == "spheres" else 27013 + 1009 * i]
        check([a["seed"] for a in rows] == seeds and sum(a["samples"] for a in rows) == 4096, shot)
        check(all(not a["use_denoising"] and not a["use_adaptive_sampling"]
                  and a["device"] == "GPU" and a["max_bounces"] == 16 for a in rows), shot)
    return r


def retina(shot, ref, version, seed):
    path = DATA / shot / f"{version}-{seed}.json"
    r = read(path)
    cfg = r["ajustes"]
    check(r["glb"] == ref["glb"] and r["blender"] == ref["blender"]
          and r["gpu"] == "Tesla T4, 580.82.07" and r["optix_referencia"] == ref["optix"], path)
    expected = dict(exacto=True, instantes=32, muestras=16, vecinos=2, semilla=seed, limpiar=True,
                    rebotes=16, ruleta=False, obturador=.5, filtro="BLACKMAN_HARRIS", ancho_filtro=1.5)
    check(all(cfg[k] == v for k, v in expected.items()) and cfg.get("previos", 0) == 0, path)
    rows = {}
    for t in r["tomas"]:
        check(t["previos"] in (-1, 0) and all(f["limpieza"] > 0 for f in t["filas"]), path)
        check_hashes(t["pfm"], 8, path)
        key = (t["muestras"], t["vecinos"])
        check(key not in rows, path)
        rows[key] = dict(metrics(t, path), samples=key[0], neighbours=key[1], pfm=t["pfm"])
    return r, rows


def cycles(shot, series, mode, seed, budget):
    where = f"{shot}, {mode}, Cycles seed {seed}"
    q, = [v for v in series["modos"][mode]["semillas"] if v["semilla"] == seed]
    check(close(budget, q["ms_objetivo"]), where)
    attempts = q["pasadas"]
    rows = {}
    for trial in attempts:
        n = trial["muestras"]
        check(n not in rows and n > 0, where)
        for f in trial["filas"]:
            a = f["ajustes"]
            check(a["use_adaptive_sampling"] == (mode == "adaptativo") and a["samples"] == n
                  and a["use_denoising"] and a["denoiser"] == "OPENIMAGEDENOISE"
                  and a["denoising_quality"] == "HIGH" and a["denoising_prefilter"] == "ACCURATE"
                  and a["denoising_input_passes"] == "RGB_ALBEDO_NORMAL" and a["denoising_use_gpu"]
                  and a["device"] == "GPU" and a["seed"] == seed + f["n"] * 1009
                  and not a["use_animated_seed"] and a["max_bounces"] == 16 and a["use_light_tree"]
                  and a["sample_clamp_direct"] == a["sample_clamp_indirect"] == a["blur_glossy"] == 0
                  and a["pixel_filter_type"] == "BLACKMAN_HARRIS" and a["filter_width"] == 1.5
                  and f["cabecera"]["Software"] == "Blender 5.3.1", where)
        check_hashes(trial["exr"], 8, where)
        rows[n] = dict(metrics(trial, where), samples=n)
    # The gallery adaptive rerun gave Cycles at least the Retina time. Keep
    # every trial, including the earlier one below budget, in cycles.json.
    candidates = [v for v in rows.values() if mode not in series.get("por_encima", []) or v["ms"] >= budget]
    chosen = min(candidates, key=lambda v: abs(v["ms"] - budget))
    delta = chosen["ms"] / budget - 1
    check(chosen["samples"] == q["elegida"] and close(delta, q["diferencia"]), where)
    if seed == PAIRS[1][1]:
        check(0 <= delta <= .05, where)
    return dict(chosen, relative_time=delta, trials=len(attempts))


def stamps(r, record, images):
    check(r["motor"] == record["motor"] and r["semilla"] == 7757
          and r["glb"] == record["glb"] and r["pfm"] == images, "timestamp controls")
    frames = r["filas"]
    check([f["n"] for f in frames] == FRAMES and [f["medidos"] for f in frames] == [4] + [1] * 7,
          "timestamp counts")
    out = {}
    for name, key, count in (("motion", "viaje", 11), ("store", "guarda", 11), ("merge", "junta", 8)):
        # Python 3.12 changed how sum accumulates floats. Use the same
        # compensated reduction in every version before checking the log.
        ms = math.fsum(f[key + "_ms"] for f in frames) / count
        check(ms > 0 and close(ms, r[key]), key)
        out[name] = r[key]
    return out


def pngs(run):
    check(run["previos"] == 1, "raw temporal pass")
    t, = run["tomas"]
    check(t["muestras"] == 2 and [s["semilla"] for s in t["semillas"]] == [1, 2], "normal settings")
    hashes = [h for s in t["semillas"] for h in s["png"]]
    check_hashes(hashes, 4, "PNG")
    return hashes


def normal_bank():
    changes = {}
    for name in BANK:
        old = read(DATA / "normal" / f"{name}.json")
        new = read(DATA / "merged-normal" / f"{name}.json")
        check(old["referencia"] == new["referencia"], name)
        for d, key, base, final in ((old, "final", "7935a7c", "f72fde1"), (new, "cambio", "ef1d0f5", "d1f3eb5")):
            check((d["escena"], d["instantes"], d["vecinos"], d["muestras"]) == (name, 8, 2, 2), name)
            a, b = d["base"], d[key]
            check(a["revision"].startswith(base) and b["revision"].startswith(final)
                  and a["motor"] == b["motor"] and pngs(a) == pngs(b), name)
            for k in ("error", "temblor", "ruido", "azar"):
                check(a["tomas"][0][k] == b["tomas"][0][k], name)
        check(old["cambio"]["revision"].startswith("4e286fd"), name)
        a, b = (old[k]["tomas"][0] for k in ("base", "cambio"))
        changes[name] = {"error": b["error"] / a["error"] - 1, "flicker": b["temblor"] / a["temblor"] - 1}
    return dict(scenes=len(BANK), same_png_per_comparison=4 * len(BANK), rejected_change=changes)


def compact(row):
    return {k: v for k, v in row.items() if k != "pfm"}


def check_replay(main, targets):
    """The replay ran on a shared T4. Only compare pixels, never wall time."""
    run = read(DATA / "replay.json")
    check(run["mode"] == "shared" and run["gpu"] == "Tesla T4" and run["blender"] == "5.3.1"
          and not run["smoke"] and run["original_references"], "replay environment")
    check(run["shots"].keys() == (SHOTS | CONTROLS).keys(), "replay shots")
    drift = {str(seed): dict(error=0., flicker=0.) for _, seed in PAIRS}
    expected = dict(targets)
    for name in SHOTS:
        for i, (_, seed) in enumerate(PAIRS):
            for mode in MODES.values():
                expected[name, seed, mode] = main[name]["seeds"][i][mode]
    for name, result in run["shots"].items():
        ref = reference(name)
        blocks = [dict(frame=b["frame"], samples=b["settings"]["samples"], seed=b["settings"]["seed"],
                       exr=b["exr"]) for b in ref["blocks"]]
        check(result["devices"] == ref["optix"] and result["reference"] == blocks, name)
        for row in result["rows"]:
            seed = row["seed"]
            is_retina = row["engine"] == "Retina"
            key = (name, seed, row["neighbours"] if is_retina else row["mode"])
            check(row["engine"] in ("Retina", "Cycles") and key in expected, key)
            goal = expected.pop(key)
            check_hashes(row["hashes"], 8, key)
            check(row["samples"] == goal["samples"] and len(row["frame_ms"]) == 8
                  and min(row["frame_ms"]) > 0 and close(mean(row["frame_ms"]), row["ms"]), key)
            if is_retina:
                check(row["hashes"] == goal["pfm"] and all(close(row[k], goal[k])
                      for k in ("error", "flicker")), key)
            else:
                changes = drift[str(seed)]
                for k in changes:
                    check(math.isfinite(row[k]) and row[k] > 0, key)
                    changes[k] = max(changes[k], abs(row[k] / goal[k] - 1))
    check(not expected, "missing replay rows")
    return dict(identical_pfm=8 * len(targets), cycles_max_relative_change=drift)


def summary():
    clocks = read(DATA / "timestamps.json")
    merge = read(DATA / "merge.json")
    main, controls, timings = {}, {}, {}
    binaries, targets = {}, {}
    exact_count = merged_count = 0

    def load(shot, ref, variant, seed):
        r, rows = retina(shot, ref, variant, seed)
        identity = (r["motor"], r["fuentes"], r["programas"])
        check(binaries.setdefault(variant, identity) == identity, f"{shot} {variant} build")
        return r, rows

    for shot, name in (SHOTS | CONTROLS).items():
        ref = reference(shot)
        if shot in SHOTS:
            series = read(DATA / shot / "cycles.json")
            check(series["caso"] == name and series["completo"] and series["glb"] == ref["glb"]
                  and series["optix"] == ref["optix"] and series["blender"] == ref["blender"], shot)
            main[shot] = dict(export_ms=series["exportacion"]["ms"], seeds=[])
        for seed, other in (PAIRS if shot in SHOTS else PAIRS[1:]):
            r, rows = load(shot, ref, "retina", seed)
            release, rerun = load(shot, ref, "exact", seed)
            t = rows[512, 2]
            targets[shot, seed, 2] = t
            check(release["validar"] == (seed == 7757) and release["ajustes"] == r["ajustes"]
                  and rerun[512, 2]["pfm"] == t["pfm"], shot)
            exact_count += 8
            if shot in SHOTS:
                run = merge[f"{name}_{seed}"]
                check(run["antes"] == run["pfm"] == t["pfm"] and run["glb"] == ref["glb"]
                      and run["semilla"] == seed, f"{shot} merge")
                merged_count += 8
                cfg = r["ajustes"]
                main[shot]["size"] = [cfg["ancho"], cfg["alto"]]
                ms = t["ms"] + main[shot]["export_ms"] / len(FRAMES)
                target, = [v for v in series["objetivos"] if v["semilla"] == seed]
                check(close(ms, target["ms"]) and target["registro"] == record_hash(DATA / shot / f"retina-{seed}.json")
                      and target["motor"] == r["motor"] and target["semilla_cycles"] == other and not r["validar"], shot)
                point = dict(retina_seed=seed, cycles_seed=other, retina=dict(compact(t), ms=ms))
                for mode, label in MODES.items():
                    point[label] = cycles(shot, series, mode, other, ms)
                main[shot]["seeds"].append(point)
            if seed == 7757:
                prev, before = load(shot, ref, "before", seed)
                old = before[512, 2]
                controls[shot] = dict(before=compact(old), after=compact(t), same_pfm=sum(
                    a == b for a, b in zip(old["pfm"], t["pfm"])))
                if (768, 0) in rows:
                    controls[shot]["no_neighbours"] = compact(rows[768, 0])
                    targets[shot, seed, 0] = rows[768, 0]
                timings[shot] = dict(before=stamps(clocks[name]["final793"], prev, old["pfm"]),
                                     after=stamps(clocks[name]["reflejo4e"], r, t["pfm"]))
            elif shot == "spheres":
                _, dev = load(shot, ref, "before", seed)
                main[shot]["development_before"] = compact(dev[512, 2])
    raw = read(DATA / "unfiltered.json")
    check(raw["samples"] == 4096 and not raw["denoised"] and len(raw["casos"]) == 19, "unfiltered")
    lower = sum(r["error"]["Total"]["cycles"] < r["error"]["Total"]["retina"]
                for r in raw["casos"].values())
    ratios = [r["error"]["Total"]["retina"] / r["error"]["Total"]["cycles"] for r in raw["casos"].values()]
    return dict(blender="5.3.1", gpu="Tesla T4", frames=8, reference_samples=4096,
                replay=check_replay(main, targets), unfiltered_median_error_ratio=median(ratios),
                unfiltered_scenes=len(raw["casos"]), lower_cycles_error=lower,
                development_seeds=list(PAIRS[0]), held_out_seeds=list(PAIRS[1]),
                builds={k: v[0] for k, v in binaries.items()}, shots=main, controls=controls,
                gpu_ms=timings, identical_pfm_exact=exact_count, identical_pfm_merge=merged_count,
                normal_bank=normal_bank())


def tables(data):
    for index, key in ((1, "held-out"), (0, "development")):
        lines = ["| Shot | Engine | Samples | ms/frame | Error | Flicker |",
                 "|---|---|---:|---:|---:|---:|"]
        for shot, d in data["shots"].items():
            w, h = d["size"]
            group = d["seeds"][index]
            for mode, label in (("retina", "Retina"), ("fixed", "Cycles fixed"), ("adaptive", "Cycles adaptive")):
                v = group[mode]
                title = f"{shot.title()} {w} × {h}" if mode == "retina" else ""
                mark = "†" if abs(v.get("relative_time", 0)) > .05 else ""
                lines.append(f"| {title} | {label} | {v['samples']} | {v['ms']:.2f}{mark} "
                             f"| {v['error']:.8f} | {v['flicker']:.8f} |")
        yield key, "\n".join(lines)
    lines = ["| Shot | Retina variant | ms/frame | Error | Flicker |", "|---|---|---:|---:|---:|"]
    for shot in ("spheres", "moving", "static"):
        for key, label in (("before", "Before, 512 + 2"), ("after", "After, 512 + 2"),
                           ("no_neighbours", "768 + 0")):
            v = data["controls"][shot].get(key)
            if v:
                title = shot.title() if key == "before" else ""
                lines.append(f"| {title} | {label} | {v['ms']:.2f} | {v['error']:.8f} | {v['flicker']:.8f} |")
    yield "controls", "\n".join(lines)
    lines = ["| Shot | Motion, ms | Store, ms | Merge, ms |", "|---|---:|---:|---:|"]
    for shot, d in data["gpu_ms"].items():
        cells = [f"{d['before'][key]:.5f} → {d['after'][key]:.5f}" for key in ("motion", "store", "merge")]
        lines.append(f"| {shot.title()} | " + " | ".join(cells) + " |")
    yield "gpu", "\n".join(lines)


def report(data, original, only_main=False):
    for key, table in tables(data):
        if only_main and key != "held-out":
            continue
        start, end = f"<!-- {key} -->", f"<!-- /{key} -->"
        check(original.count(start) == original.count(end) == 1 and original.find(start) < original.find(end), f"{key} markers")
        left, right = original.split(start)
        original = left + start + "\n" + table + "\n" + end + right.split(end)[1]
    return original


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Update the tables and the shots section of resultados.json")
    args = parser.parse_args()
    data = summary()
    current = REPORT.read_text(encoding="utf-8")
    updated = report(data, current)
    intro = SECTION.read_text(encoding="utf-8")
    new_intro = report(data, intro, only_main=True)
    all_results = read(RESULTS) if RESULTS.exists() else {}
    if args.write:
        all_results["shots"] = data
        RESULTS.write_text(json.dumps(all_results, indent=1, ensure_ascii=False, allow_nan=False), encoding="utf-8", newline="\n")
        REPORT.write_text(updated, encoding="utf-8", newline="\n")
        SECTION.write_text(new_intro, encoding="utf-8", newline="\n")
    else:
        check(current == updated and intro == new_intro and all_results.get("shots") == data,
              "published tables. Run with --write to update")
    for name, table in tables(data):
        print(f"\n## {name}\n\n{table}")
    print(f"\nWithout denoising at 4096 spp, Cycles had lower error in "
          f"{data['lower_cycles_error']}/{data['unfiltered_scenes']} scenes.")
    print(f"\nChecked {data['identical_pfm_exact']} exact-mode PFM files, "
          f"{data['identical_pfm_merge']} after integration and two comparisons of "
          f"{data['normal_bank']['same_png_per_comparison']} normal-mode PNG files each. "
          f"The repeat run matched {data['replay']['identical_pfm']} Retina PFM hashes.")


if __name__ == "__main__":
    # Windows pipes can default to an encoding without the table symbols.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
