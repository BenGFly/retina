# Mira qué da de sí la gráfica de una sesión de Colab: Vulkan, trazado de rayos, OptiX, procesador y red.
#   colab exec -s <sesion> -f mira.py
import subprocess, os, glob, re, time

def sh(o, t=240):
    r = subprocess.run(o, shell=True, capture_output=True, text=True, timeout=t)
    return (r.stdout + r.stderr).strip()

print(sh("nvidia-smi --query-gpu=name,driver_version,memory.total,power.limit --format=csv,noheader"))
print(sh("lscpu | grep -E 'Model name|^CPU\\(s\\)'; free -g | sed -n 2p; df -h /content | tail -1; ldd --version | head -1; clang --version | head -1; . /etc/os-release; echo $PRETTY_NAME"))
print("ICD:", glob.glob("/usr/share/vulkan/icd.d/*") + glob.glob("/etc/vulkan/icd.d/*"))
print(sh("ldconfig -p | grep -E 'nvoptix|GLX_nvidia|EGL_nvidia|glvkspirv|rtcore|libvulkan|libcuda.so'"))
sh("(apt-get -qq update; apt-get -qq install -y vulkan-tools libvulkan1) >/dev/null 2>&1")
# Colab trae el controlador pero no le dice a Vulkan dónde está. Se escribe ese archivo y se elige con VK_ICD_FILENAMES.
for so in ["libGLX_nvidia.so.0", "libEGL_nvidia.so.0"]:
    p = "/content/icd_%s.json" % so[3:6]
    open(p, "w").write('{"file_format_version":"1.0.1","ICD":{"library_path":"/usr/lib64-nvidia/%s","api_version":"1.4.312"}}' % so)
    os.environ["VK_ICD_FILENAMES"] = p
    os.environ["LD_LIBRARY_PATH"] = "/usr/lib64-nvidia"
    r = sh("vulkaninfo --summary 2>&1 | grep -vE '^VK_|^=|^-|^$' | tail -22")
    print("##", so, "\n" + r)
    if "deviceName" in r: break
print(sh("ls /usr/lib64-nvidia | grep -iE 'rt|optix|spirv|glcore|gpucomp|tls|ptx' | tr '\n' ' '"))
v = sh("vulkaninfo 2>/dev/null")
for e in ["VK_KHR_ray_query", "VK_KHR_acceleration_structure", "VK_KHR_external_memory_fd", "VK_NV_ray_tracing_linear_swept_spheres", "VK_KHR_buffer_device_address"]:
    print(e, "SI" if re.search(e + r"\b", v) else "no")
