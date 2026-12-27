"""E10. Referencia Mitsuba de luces rectangulares en CPU, sin posprocesado del PFM."""
from pathlib import Path
import argparse, ctypes, hashlib, json, os, sys, time
from math import tan, radians

HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1]
SCENES = HERE.parents[1] / 'scenes'
GALLERY = SCENES / 'galeria.esc'
GAL_SHA = 'f6e8eaf38f00ca939002f05350f951c47e39206d2c148588c6244a55dcf02929'
ROOM_SHA = '42d05286b85cfc642b83d6d0ade75d4e51fe0fb9ae14b5ede0ca77258886cfb7'
ROOM_PFM = '8238c3321bd33e3a50e3b903415e2d5172591c296d6ae355b176468b26394222'
W, H, SAMPLES = 640, 360, 64
HEADER = f'PF\n{W} {H}\n-1.0\n'.encode('ascii')

if not __debug__ or not sys.dont_write_bytecode:
    raise SystemExit('Ejecutar con python -B y sin -O')
if os.name != 'nt':
    raise SystemExit('Este perfil de CPU verifica la ausencia de controladores cargados en Windows.')
os.chdir(HERE)
k = ctypes.windll.kernel32
k.GetCurrentProcess.restype = k.GetModuleHandleW.restype = ctypes.c_void_p
proc = ctypes.c_void_p(k.GetCurrentProcess())

def affinity():
    current, system = ctypes.c_size_t(), ctypes.c_size_t()
    if not k.GetProcessAffinityMask(proc, ctypes.byref(current), ctypes.byref(system)):
        raise ctypes.WinError()
    return current.value

allowed = affinity()
available = [i for i in range(64) if allowed & (1 << i)]
THREADS = int(os.environ.get('E10_REF_THREADS', '4'))
THREADS = max(1, min(THREADS, len(available)))
step = max(1, len(available) // THREADS)
chosen = (available[::2] if len(available) >= THREADS * 2 else available)[:THREADS]
mask = sum(1 << i for i in chosen)
if not (k.SetPriorityClass(proc, 0x4000) and k.SetProcessAffinityMask(proc, ctypes.c_size_t(mask))):
    raise ctypes.WinError()
for folder, names in [('.tmp','TMP TEMP TMPDIR'), ('.local','HOME USERPROFILE APPDATA LOCALAPPDATA'),
                      ('.cache','DRJIT_CACHE_DIR XDG_CACHE_HOME')]:
    (HERE / folder).mkdir(exist_ok=True)
    for name in names.split():
        os.environ[name] = str(HERE / folder)
for name in 'OMP_NUM_THREADS OPENBLAS_NUM_THREADS MKL_NUM_THREADS NUMEXPR_NUM_THREADS'.split():
    os.environ[name] = '1'
os.environ.update(DRJIT_NUM_THREADS=str(THREADS), MI_DEFAULT_VARIANT='scalar_rgb', CUDA_VISIBLE_DEVICES='-1')
for lib in ['CUDA', 'OPTIX', 'LLVM']:
    disabled = HERE / '.cache' / ('no_' + lib.lower() + '.dll')
    assert not disabled.exists()
    os.environ['DRJIT_LIB' + lib + '_PATH'] = str(disabled)

import drjit as dr
dr.set_thread_count(THREADS)
import mitsuba as mi
mi.set_variant('scalar_rgb')
import numpy as np
Y = np.array([.2126,.7152,.0722])

def check():
    assert dr.thread_count() == THREADS and mi.variant() == 'scalar_rgb'
    assert k.GetPriorityClass(proc) == 0x4000 and affinity() == mask and mask.bit_count() <= THREADS
    assert k.GetModuleHandleW('embree3.dll')
    assert not any(k.GetModuleHandleW(lib) for lib in ('nvcuda.dll','nvoptix.dll','vulkan-1.dll'))
    assert not (dr.has_backend(dr.JitBackend.CUDA) or dr.has_backend(dr.JitBackend.LLVM))

check()

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read(raw):
    rows = iter(raw.splitlines())
    count, lights = map(int, next(rows).split())
    assert count > 0 and 1 <= lights <= 64
    camera = np.array(next(rows).split(), dtype='f8')
    panels = np.array([next(rows).split() for _ in range(lights)], dtype='f8').reshape(lights,4,3)
    assert camera.shape == (10,) and np.isfinite(camera).all() and 0 < camera[-1] < 180
    assert np.isfinite(panels).all() and (panels[:,3] >= 0).all()
    parts = []
    for _ in range(count):
        nv, nt, *mat = next(rows).split()
        nv, nt = int(nv), int(nt)
        base = np.array(mat, dtype='f8')
        assert base.shape == (7,) and np.isfinite(base).all()
        assert (base[:3] >= 0).all() and (base[:3] <= 1).all() and list(base[4:]) == [0,0,1]
        v = np.array([next(rows).split() for _ in range(nv)], dtype='f4')
        f = np.array([next(rows).split() for _ in range(nt)], dtype='u4')
        assert v.shape == (nv,6) and f.shape == (nt,3) and f.max() < nv and np.isfinite(v).all()
        assert np.allclose(np.linalg.norm(v[:,3:],axis=-1),1)
        parts.append((base[:3],v,f))
    assert next(rows,None) is None
    return camera, panels, parts

def rgb(a):
    return dict(type='rgb', value=list(map(float,a)))

def make(raw, depth=5, spp=SAMPLES):
    c, panels, parts = read(raw)
    film = dict(type='hdrfilm', width=W, height=H, pixel_format='rgb',
                component_format='float32', rfilter=dict(type='box'))
    sensor = dict(type='perspective', fov_axis='y', fov=float(c[-1]),
                  to_world=mi.ScalarTransform4f.look_at(c[:3],c[3:6],c[6:9]),
                  near_clip=.001, far_clip=1000., film=film,
                  sampler=dict(type='independent',sample_count=spp))
    d = dict(type='scene', sensor=sensor,
             integrator=dict(type='path',max_depth=depth,rr_depth=64,
                             clamp_direct=0.,clamp_indirect=0.))
    # Todas las caras conservan probabilidad de selección, incluso por detrás.
    if len(panels) > 1:
        d['emitter_tree'] = False
    for i, (cen,u,v,le) in enumerate(panels):
        n = np.cross(u,v)
        area = np.linalg.norm(n)
        assert area > 0 and abs(u@v) < 1e-6 * area
        m = np.eye(4)
        m[:3] = np.column_stack((u/2, v/2, n/area, cen))
        d[f'panel_{i:02}'] = dict(type='rectangle',to_world=mi.ScalarTransform4f(m),
            emitter=dict(type='area',radiance=rgb(le),twosided=True),
            bsdf=dict(type='diffuse',reflectance=0.))
    for i,(base,vtx,faces) in enumerate(parts):
        shape = mi.Mesh('mate_%02d'%i, mi.TensorXu(faces),
                        mi.TensorXf(vtx[:,:3].copy()), mi.TensorXf(vtx[:,3:].copy()),
                        mi.TensorXf(np.zeros((len(vtx),2),'f4')))
        shape.set_bsdf(mi.load_dict(dict(type='twosided',bsdf=dict(type='diffuse',
                                      reflectance=rgb(base))),parallel=False))
        d['mate_%02d'%i] = shape
    sc = mi.load_dict(d, parallel=False, optimize=False)
    assert len(sc.shapes()) == len(panels)+len(parts) and len(sc.emitters()) == len(panels)
    check()
    return sc, c, panels, parts

def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)

def dump(path, obj):
    save(path,(json.dumps(obj,indent=2,allow_nan=False)+'\n').encode('utf-8'))

def writepfm(path,a):
    assert a.shape == (H,W,3) and np.isfinite(a).all() and a.min() >= 0
    data = HEADER + a[::-1].astype('<f4').tobytes()
    save(path,data)
    return digest(data)

def render(sc,seed):
    start = time.perf_counter()
    a = np.array(sc.integrator().render(sc, sensor=0, seed=seed), dtype='f8')
    check()
    dt = time.perf_counter() - start
    print(f'{seed=} {dt=:.4f}s meanY={(a@Y).mean():.8f} max={a.max():.6f}',flush=True)
    return a,dt

def preview():
    raw = GALLERY.read_bytes()
    assert digest(raw) == GAL_SHA
    sc,*_ = make(raw,spp=16)
    a,sec = render(sc, 71000009)
    sha = writepfm(HERE/'galeria_16.pfm',a)
    # Solo para comprobar visualmente la luz, sRGB sin ajustar exposición.
    b = mi.Bitmap(a.astype('f4')).convert(mi.Bitmap.PixelFormat.RGB,mi.Struct.Type.UInt8,True)
    b.write(str(HERE/'galeria_16.png'))
    dump(HERE/'galeria_16.json',dict(esc=GAL_SHA,seed=71000009,spp=16,depth=5,
            time=sec,mean=float((a@Y).mean()),digest=sha))
    check()

def readpfm(path):
    raw = path.read_bytes()
    assert raw.startswith(HEADER)
    a = np.frombuffer(raw, dtype='<f4', offset=len(HEADER)).reshape(H, W, 3)[::-1].astype('f8')
    assert np.isfinite(a).all() and a.min() >= 0
    return a

def control():
    room_path = SCENES / 'sala1.esc'
    raw = room_path.read_bytes()
    head, rest = raw.split(b'\n', 1)
    assert head == b'9 1' and digest(b'9\n' + rest) == ROOM_SHA
    sc, *_ = make(raw, depth=5, spp=64)
    a, sec = render(sc, 31000003)
    sha = writepfm(HERE / 'control_sala_64.pfm', a)
    assert sha == ROOM_PFM, f'control mismatch: {sha} != {ROOM_PFM}'
    dump(HERE / 'control_sala_64.json', dict(
        esc=ROOM_SHA, seed=31000003, spp=64, depth=5,
        time=sec, mean=float((a @ Y).mean()), digest=sha, matches_e1=True))
    print('CONTROL_OK', sha, flush=True)
    check()

def series(depth, pairs, start_seed):
    raw = GALLERY.read_bytes()
    assert digest(raw) == GAL_SHA
    lotes = HERE / 'lotes'
    lotes.mkdir(exist_ok=True)
    sc = None
    accum = np.zeros((2, H, W, 3), 'f8')
    times, seeds = [], []
    tag_prefix = f'galeria_d{depth}'
    for k in range(pairs * 2):
        seed = start_seed + 135721 * k
        base = lotes / f'{tag_prefix}_{seed}'
        pfm_path = base.with_suffix('.pfm')
        js_path = base.with_suffix('.json')
        if js_path.exists() and pfm_path.exists():
            obj = json.loads(js_path.read_text(encoding='utf-8'))
            assert obj['esc'] == GAL_SHA and obj['spp'] == SAMPLES and obj['depth'] == depth and obj['seed'] == seed
            assert digest(pfm_path.read_bytes()) == obj['digest']
            a, sec = readpfm(pfm_path), obj['time']
            print(f'cached {pfm_path.name} meanY={(a@Y).mean():.8f}', flush=True)
        else:
            if sc is None:
                sc, *_ = make(raw, depth=depth, spp=SAMPLES)
            a, sec = render(sc, seed)
            sha = writepfm(pfm_path, a)
            dump(js_path, dict(esc=GAL_SHA, depth=depth, spp=SAMPLES, seed=seed,
                               time=sec, mean=float((a @ Y).mean()), digest=sha))
        accum[k % 2] += a
        times.append(sec)
        seeds.append(seed)
    mean = accum / pairs
    total = pairs * 2 * SAMPLES
    stem = f'{tag_prefix}_{total}'
    files = {}
    for label, img in zip('ab', mean):
        fname = f'{stem}_{label}.pfm'
        files[fname] = writepfm(HERE / fname, img)
    ref_rms = float(np.mean(((mean[0] - mean[1]) @ Y) ** 2) ** 0.5 / 2)
    meta = dict(
        motor=mi.__version__, backend=mi.variant(), version_drjit=dr.__version__,
        sampler='independent', esc=GAL_SHA, depth=depth, rr_depth=64,
        spp_batch=SAMPLES, spp=total, seeds=seeds, time=times, files=files,
        mean=float((mean @ Y).mean()), ref_rms=ref_rms,
    )
    dump(HERE / f'{stem}.json', meta)
    print(f'{stem} meanY={meta["mean"]:.8f} ref_rms={ref_rms:.8f}', flush=True)
    check()

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--preview', action='store_true')
    p.add_argument('--control', action='store_true')
    p.add_argument('--directo', type=int, default=0, help='pares de lotes 64 spp para depth=2')
    p.add_argument('--completa', type=int, default=0, help='pares de lotes 64 spp para depth=5')
    args = p.parse_args()
    if args.preview:
        preview()
    if args.control:
        control()
    if args.directo > 0:
        series(depth=2, pairs=args.directo, start_seed=81000003)
    if args.completa > 0:
        series(depth=5, pairs=args.completa, start_seed=71000003)

if __name__ == '__main__':
    main()
