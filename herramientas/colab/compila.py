# Compila Retina para Linux en la máquina de Colab y lo deja empaquetado en /content/retina_linux.tgz.
import os, subprocess, time
os.makedirs("/content/retina", exist_ok=True); os.chdir("/content/retina")
subprocess.run("tar xzf /content/retina_src.tgz && mkdir -p salida", shell=True, check=True)
e = dict(os.environ, PATH=os.path.expanduser("~/.blood/bin:") + os.environ["PATH"], BLOOD_CC="/usr/bin/clang")
subprocess.run(["blood", "pkg", "fetch"], env=e, check=True)
bien = []
for p in ["cortos.comprueba", "cortos.camaleon"]:   # de uno en uno: dos a la vez en la misma carpeta fallan
    t0 = time.time()
    r = subprocess.run(["blood", "--all-errors", "--color", "never", "build", p + ".main", "-o", "salida/" + p], env=e, capture_output=True, text=True)
    print(f"{p}: {r.returncode} en {time.time() - t0:.0f} s", (r.stdout + r.stderr)[-1800:], flush=True)
    if r.returncode == 0: bien.append("salida/" + p)
if bien: subprocess.run("tar czf /content/retina_linux.tgz shaders/*.spv " + " ".join(bien) + "; ls -la /content/retina_linux.tgz", shell=True)
