// En Linux y macOS, las funciones de Windows que usa `nativo.blood`, con el mismo nombre y el mismo resultado.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <unistd.h>
#include <stdint.h>
#include <stdlib.h>

uint64_t LoadLibraryA(const char *nombre) { return (uint64_t)dlopen(nombre, RTLD_NOW | RTLD_LOCAL); }
uint64_t GetProcAddress(uint64_t biblioteca, const char *nombre) { return (uint64_t)dlsym((void *)biblioteca, nombre); }
// La memoria llega a cero, igual que en Windows.
uint64_t VirtualAlloc(uint64_t donde, uint64_t tam, uint32_t tipo, uint32_t permiso) {
  void *p = mmap(0, tam, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  return p == MAP_FAILED ? 0 : (uint64_t)p;
}
int32_t VirtualFree(uint64_t donde, uint64_t tam, uint32_t tipo) { return munmap((void *)donde, tam) == 0; }
// Solo para el turno de la gráfica: abre el archivo sin compartirlo con nadie, o falla si ya lo tiene otro.
uint64_t CreateFileA(const char *ruta, uint32_t acceso, uint32_t comparte, uint64_t seguridad, uint32_t modo, uint32_t marcas, uint64_t plantilla) {
  int f = open(ruta, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
  if (f >= 0 && flock(f, LOCK_EX | LOCK_NB)) { close(f); f = -1; }
  return (uint64_t)(int64_t)f;
}
int32_t CloseHandle(uint64_t asa) { return close((int)asa) == 0; }
void Sleep(uint32_t ms) { usleep(ms * 1000u); }
