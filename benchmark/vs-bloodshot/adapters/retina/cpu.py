"""Control E10 sin abrir Vulkan. Ejecutar python3 -B cpu.py desde luces/rt."""
import argparse
from hashlib import sha256
import json
from math import isclose, sqrt
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
SALA = "42d05286b85cfc642b83d6d0ade75d4e51fe0fb9ae14b5ede0ca77258886cfb7"
ENV = dict(os.environ, DUELO_SOLO_CPU="1", VK_ICD_FILENAMES=os.devnull, VK_DRIVER_FILES=os.devnull,
           CUDA_VISIBLE_DEVICES="-1", PYTHONDONTWRITEBYTECODE="1")

def igual(a, b):
    return len(a) == len(b) and all(isclose(s, t, abs_tol=2e-6, rel_tol=2e-6) for s,t in zip(a, b))

def panel(real, fila):
    x = list(map(float, fila.split()))
    assert len(x) == 12
    c, u, v, rgb = [x[i:i+3] for i in range(0,12,3)]
    cr = [u[(i+1)%3]*v[(i+2)%3] - u[(i+2)%3]*v[(i+1)%3] for i in range(3)]
    area = sqrt(sum(a*a for a in cr))
    normal = [a/area for a in cr]
    assert real["ambas"] and igual(real["rgb"], rgb) and real["t"] == [0,1,2,0,2,3], real
    assert len(real["v"]) == 32
    for i, (a,b) in enumerate([(-1,-1),(1,-1),(1,1),(-1,1)]):
        p = [c[k] + (a*u[k]+b*v[k])/2 for k in range(3)]
        assert igual(real["v"][8*i:8*i+8], [*p, 0, *normal, 0]), (i, p, real)
    return area

def inspeccion(ruta, datos):
    lineas = ruta.read_bytes().decode("ascii").splitlines()
    n,p = map(int,lineas[0].split())
    assert datos["solo_cpu"] and datos["paneles"] == p == len(datos["emisores"])
    assert datos["mallas_con_panel"] == n+p and 1 <= p <= 64
    assert isclose(datos["fov"], float(lineas[1].split()[-1]), abs_tol=2e-5)
    area = sum(panel(g,f) for g,f in zip(datos["emisores"],lineas[2:2+p]))
    assert igual(datos["panel"], list(map(float,lineas[1+p].split()[-3:])))
    i,nv,nt = 2+p,4*p,2*p
    for _ in range(n):
        q = lineas[i].split()
        a,b = map(int,q[:2])
        assert len(q) == 9 and list(map(float,q[-3:])) == [0,0,1]
        i += a+b+1
        nv += a
        nt += b
    assert i == len(lineas) and (datos["vertices"], datos["triangulos"]) == (nv, nt)
    return n,p,nv,nt,area

def ejecutar(exe, ruta, tmp, error=False, spp=16, reb=3, rep=1, semilla=11, limpiar=0, ancho=640, alto=360):
    pref = tmp / "sin_imagen"
    cmd = [exe,ruta,ancho,alto,spp,reb,rep,pref,limpiar,semilla]
    proc = subprocess.run(list(map(str,cmd)), cwd=ROOT, env=ENV, capture_output=True, timeout=30,
                          creationflags=getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0))
    assert not pref.with_suffix(".pfm").exists()
    if error:
        assert proc.returncode == 2, (ruta.name,proc.returncode,proc.stdout[:200],proc.stderr[:200])
        return
    assert proc.returncode == 0, (ruta.name,proc.returncode,proc.stderr[:300])
    d = json.loads(proc.stdout)
    assert (d["spp"], d["rebotes"], d["semilla"], d["limpiar"]) == (spp,reb,semilla,limpiar)
    n,p,nv,nt,area = inspeccion(ruta,d)
    print(f"{ruta.name} sha256={sha256(ruta.read_bytes()).hexdigest()} mallas={n} paneles={p} vertices={nv} triangulos={nt} area={area:.7f} spp={spp} rebotes={reb} semilla={semilla}")
    return d

def main():
    if not __debug__:
        raise SystemExit("Ejecutar sin -O")
    opt = argparse.ArgumentParser(description=__doc__)
    opt.add_argument("--exe", type=Path, default=ROOT / ("duelo.exe" if os.name == "nt" else "duelo"))
    opt.add_argument("--sala1", type=Path, default=ROOT.parents[1] / "scenes" / "sala1.esc")
    opt.add_argument("--galeria", type=Path, default=ROOT.parents[1] / "scenes" / "galeria.esc")
    opt.add_argument("--sin-galeria", action="store_true", help="Sólo al probar el adaptador aislado")
    a = opt.parse_args()
    exe = a.exe.resolve(strict=True)
    manifest = ROOT / "shaders.sha256"
    if manifest.is_file():
        shaders = manifest.read_text(encoding="ascii").splitlines()
        assert len(shaders) >= 17
        for linea in shaders:
            h, rel = linea.split()
            assert sha256((ROOT / rel).read_bytes()).hexdigest() == h, rel
        print(f"{len(shaders)} SPIR-V verificados contra shaders.sha256.")
    else:
        spvs = sorted((ROOT / "shaders").glob("*.spv")) if (ROOT / "shaders").is_dir() else []
        assert len(spvs) >= 17, f"Faltan shaders compilados (.spv) en {ROOT / 'shaders'}"
        print(f"{len(spvs)} SPIR-V encontrados en shaders/ (sin shaders.sha256 fijado).")
    control = a.sala1.resolve(strict=True)
    cab, resto = control.read_bytes().split(b"\n",1)
    assert cab == b"9 1"
    original = b"9\n" + resto
    assert sha256(original).hexdigest() == SALA
    sala = control.parent / "sala.esc"
    if sala.exists():
        assert sala.read_bytes() == original
    print("Sala original reconstruida exactamente.")
    with TemporaryDirectory(dir=ROOT) as folder:
        tmp = Path(folder)
        base = ejecutar(exe, control, tmp)
        assert base["triangulos"] == 4452 and base["mallas_con_panel"] == 10
        if not a.sin_galeria:
            ruta = a.galeria.resolve(strict=True)
            d = ejecutar(exe,ruta,tmp)
            directo = ejecutar(exe,ruta,tmp,reb=0,semilla=0)
            assert d["emisores"] == directo["emisores"]
            meta = ruta.with_suffix(".json")
            if meta.is_file():
                m = json.loads(meta.read_bytes())
                assert m["sha256"] == sha256(ruta.read_bytes()).hexdigest()
                assert m["mallas"] + m["paneles"] == d["mallas_con_panel"]
                assert m["paneles"] == d["paneles"] and m["emisores"] == 2*d["paneles"]
                assert m["triangulos"] + m["emisores"] == d["triangulos"]
        camara = "0 0 5 0 0 0 0 1 0 32"
        malla = ["3 1 0.6 0.2 0.3 0 0 0 1", "-1 -1 0 0 0 1", "1 -1 0 0 0 1", "0 1 0 0 0 1", "0 1 2"]
        luces = [f"{i} 3 {-i} 0.4 0 0 0 0 0.7 {i+1} {i+2} {i+3}" for i in range(65)]
        luces[1] = "1.25 1 3 0.3 0.4 0 0 0 -0.75 0.1 3 12"
        luces[2] = "0 7 0 1 2 3 3 0 -1 9 0 2"
        def escribe(nombre, lineas):
            path = tmp / nombre
            path.write_bytes(("\n".join(lineas)+"\n").encode("ascii"))
            return path
        tope = escribe("64.esc",["1 64",camara,*luces[:64],*malla])
        ejecutar(exe,tope,tmp,spp=4096,semilla=4294967295,limpiar=1)
        for kwargs in [{"spp":0},{"spp":257},{"ancho":0},{"alto":0},{"reb":-1},{"rep":0},{"limpiar":2},{"semilla":4294967296}]:
            ejecutar(exe,tope,tmp,error=True,**kwargs)
        malas = [
            ["1",camara,luces[0],*malla], ["1 0",camara,*malla], ["1 65",camara,*luces,*malla],
            ["1 2",camara,luces[0],*malla], ["1 1",camara,luces[0],luces[1],*malla],
            ["1 2",camara,luces[0],"0 0 0 1 0 0 2 0 0 1 1 1",*malla],
            ["1 2",camara,luces[0],"0 0 0 1 0 0 0 0 1 -1 1 1",*malla],
            ["1 2",camara,luces[0],"0 0 0 1 0 0 0 0 1 1 1",*malla],
            ["1 1",camara,luces[0],*malla[:-1]], ["1 1",camara,luces[0],*malla[:-1],"0 1 3"],
            ["1 1",camara,luces[0],*malla,"1 1 1"], ["1 1",camara,luces[0],*malla[:-2],"0 1 0 0 0 0","0 1 2"],
        ]
        for lineas in malas:
            ejecutar(exe,escribe("invalida.esc",lineas),tmp,error=True)
        print(f"CPU_OK 8 argumentos invalidos y {len(malas)} escenas mal formadas rechazados. Sin Vulkan ni PFM.")

if __name__ == "__main__":
    main()
