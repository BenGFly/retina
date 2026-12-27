"""Analiza E10 (galería de 24 luces): Retina vs Bloodshot frente a referencia Mitsuba A/B."""
from pathlib import Path
import csv, json, math, re, statistics, sys
import numpy as np

HERE = Path(__file__).resolve().parent
REF = HERE / 'ref'
RES = HERE / 'resultados'
W, H = 640, 360
HEADER = f'PF\n{W} {H}\n-1.0\n'.encode('ascii')
Y_W = np.array([0.2126, 0.7152, 0.0722], dtype='f8')

META_PATH = (HERE / 'galeria.json') if (HERE / 'galeria.json').exists() else (HERE.parent / 'scenes' / 'galeria.json')
META = json.loads(META_PATH.read_text(encoding='ascii'))
REGIONS = {
    'todo': (0, 0, W, H),
    'detalle': tuple(META['detalle']),
    'arco': tuple(META['arco']),
}

def read_pfm(path: Path) -> np.ndarray:
    raw = path.read_bytes()
    assert raw.startswith(HEADER), f'bad PFM header in {path}'
    arr = np.frombuffer(raw, dtype='<f4', offset=len(HEADER)).reshape(H, W, 3)[::-1].astype('f8')
    assert np.isfinite(arr).all(), f'non-finite in {path}'
    return arr

def lum(arr: np.ndarray) -> np.ndarray:
    return arr @ Y_W

def crop(img: np.ndarray, box) -> np.ndarray:
    x0, y0, x1, y1 = box
    return img[y0:y1, x0:x1]

def load_ref(depth_mi: int):
    for spp in (2048, 1024):
        ja = REF / f'galeria_d{depth_mi}_{spp}.json'
        if ja.exists():
            a = lum(read_pfm(REF / f'galeria_d{depth_mi}_{spp}_a.pfm'))
            b = lum(read_pfm(REF / f'galeria_d{depth_mi}_{spp}_b.pfm'))
            return spp, a, b
    raise FileNotFoundError(f'No reference found for depth={depth_mi}')

def parse_bs_log(log_path: Path):
    """Returns dict[id] -> list of warm total_ms."""
    out = {}
    cur = None
    for line in log_path.read_text(encoding='utf-8', errors='replace').splitlines():
        if line.startswith('phase=config '):
            m = re.search(r'\bid=(\S+)', line)
            cur = m.group(1) if m else None
            if cur:
                out.setdefault(cur, [])
        elif line.startswith('phase=warm ') and cur:
            m = re.search(r'\btotal_ms=([0-9.]+)', line)
            if m:
                out[cur].append(float(m.group(1)))
    return out

def parse_rt_log(log_path: Path):
    """Returns list of warm total_ms from Retina duelo JSONL log (i >= 1)."""
    txt = log_path.read_text(encoding='utf-8', errors='replace')
    times = []
    for line in txt.splitlines():
        s = line.strip()
        if s.startswith('{') and s.endswith('}'):
            try:
                obj = json.loads(s)
                if obj.get('i', 0) >= 1 and 'total_ms' in obj:
                    times.append(float(obj['total_ms']))
            except Exception:
                pass
    return times

def eval_mode(label: str, bs_dir: Path, rt_dir: Path, depth_mi: int):
    ref_spp, ref_a, ref_b = load_ref(depth_mi)
    ref_m = 0.5 * (ref_a + ref_b)
    seeds = [173, 284]

    bs_times_all = {}
    for s in seeds:
        lp = bs_dir / f'{s}.log'
        if lp.exists():
            for k, vs in parse_bs_log(lp).items():
                bs_times_all.setdefault(k, []).extend(vs)

    rows = []
    # Evaluate Bloodshot variants
    for vid in sorted(bs_times_all.keys()):
        imgs = []
        for s in seeds:
            p = bs_dir / f'{vid}_{s}.pfm'
            if p.exists():
                imgs.append(lum(read_pfm(p)))
        if not imgs:
            continue
        ms = statistics.median(bs_times_all[vid])
        rec = {'modo': label, 'motor': 'bs', 'id': vid, 'ms': ms, 'n_seeds': len(imgs), 'ref_spp': ref_spp}
        for rname, box in REGIONS.items():
            ra, rb, rm = crop(ref_a, box), crop(ref_b, box), crop(ref_m, box)
            sq_list = []
            means = []
            for im in imgs:
                c = crop(im, box)
                sq_list.append(float(np.mean((c - ra) * (c - rb))))
                means.append(float(c.mean()))
            mse_corr = float(np.mean(sq_list))
            rec[f'rmse_{rname}'] = math.sqrt(max(mse_corr, 0.0))
            rec[f'bias_pct_{rname}'] = 100.0 * (float(np.mean(means)) - float(rm.mean())) / float(rm.mean())
        rows.append(rec)

    # Evaluate Retina spp variants
    rt_spps = sorted({int(p.stem.split('_')[1]) for p in rt_dir.glob('rt_*_*.pfm')})
    for spp in rt_spps:
        imgs = []
        times = []
        for s in seeds:
            p = rt_dir / f'rt_{spp}_{s}.pfm'
            lp = rt_dir / f'rt_{spp}_{s}.log'
            if p.exists():
                imgs.append(lum(read_pfm(p)))
            if lp.exists():
                times.extend(parse_rt_log(lp))
        if not imgs:
            continue
        ms = statistics.median(times) if times else float('nan')
        rec = {'modo': label, 'motor': 'rt', 'id': f'rt_{spp}', 'ms': ms, 'n_seeds': len(imgs), 'ref_spp': ref_spp}
        for rname, box in REGIONS.items():
            ra, rb, rm = crop(ref_a, box), crop(ref_b, box), crop(ref_m, box)
            sq_list = []
            means = []
            for im in imgs:
                c = crop(im, box)
                sq_list.append(float(np.mean((c - ra) * (c - rb))))
                means.append(float(c.mean()))
            mse_corr = float(np.mean(sq_list))
            rec[f'rmse_{rname}'] = math.sqrt(max(mse_corr, 0.0))
            rec[f'bias_pct_{rname}'] = 100.0 * (float(np.mean(means)) - float(rm.mean())) / float(rm.mean())
        rows.append(rec)

    rows.sort(key=lambda r: (r['motor'], r['ms']))
    return rows

def main():
    all_rows = []
    for label, bsd, rtd, dmi in [
        ('directa', RES / 'bs_d1', RES / 'rt_d1', 2),
        ('completa', RES / 'bs_d4', RES / 'rt_d4', 5),
    ]:
        if bsd.exists() and rtd.exists():
            rows = eval_mode(label, bsd, rtd, dmi)
            all_rows.extend(rows)
            print(f'\n=== E10 {label.upper()} (ref Mitsuba d={dmi}, {rows[0]["ref_spp"]} spp) ===')
            print(f'{"motor":5s} {"id":12s} {"ms":8s} {"rmse_todo":10s} {"rmse_det":10s} {"rmse_arco":10s} {"bias_todo%":10s}')
            for r in rows:
                print(f'{r["motor"]:5s} {r["id"]:12s} {r["ms"]:8.2f} {r["rmse_todo"]:10.6f} {r["rmse_detalle"]:10.6f} {r["rmse_arco"]:10.6f} {r["bias_pct_todo"]:+9.3f}%')

    if all_rows:
        out_csv = HERE / 'medidas_E10.csv'
        with out_csv.open('w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=list(all_rows[0].keys()))
            w.writeheader()
            w.writerows(all_rows)
        (HERE / 'medidas_E10.json').write_text(json.dumps(all_rows, indent=2) + '\n', encoding='utf-8')
        print(f'\nSaved {out_csv} ({len(all_rows)} rows)')

if __name__ == '__main__':
    main()
