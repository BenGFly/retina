// Checks the C library on a real graphics card: what changes while the scene is open must give the same picture as opening
// it that way, and any thread can render and free. Usage: check <shader folder>. It exits non-zero if something is wrong.
#include "retina.h"
#include <stdio.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#else
#include <pthread.h>
#endif

enum { SIDE = 64, FLOATS = SIDE * SIDE * 3 };
static const char *shaders;
static int bad;

static void report(int ok, const char *what) {
    printf("%s %s\n", ok ? "ok  " : "BAD ", what);
    if (!ok) bad = 1;
}

// A red material with `count` numbers from `at` set to `x`.
static void red_with(float *m, uint64_t at, int count, float x) {
    memset(m, 0, RETINA_MATERIAL_FLOATS * sizeof *m);
    m[RETINA_MATERIAL_BASE_COLOR] = .8f;
    m[RETINA_MATERIAL_ROUGHNESS] = .4f;
    for (int i = 0; i < 3; i++) m[RETINA_MATERIAL_SUBSURFACE_RADIUS + i] = .05f;
    m[RETINA_MATERIAL_IOR] = 1.5f;
    m[RETINA_MATERIAL_OPACITY] = 1;
    m[RETINA_MATERIAL_ALPHA_CUTOFF] = .5f;
    m[RETINA_MATERIAL_COAT_ROUGHNESS] = .05f;
    m[RETINA_MATERIAL_SHEEN_ROUGHNESS] = .5f;
    for (int i = 0; i < count; i++) m[at + i] = x;
}

// A square plate in the sun, open with that material. 0 if anything fails.
static uint64_t open_plate(const float *material, uint32_t exact) {
    const float p[12] = {-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0}, n[12] = {0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1};
    const float t[12] = {1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0}, eye[3] = {.5f, .5f, 3}, target[3] = {0}, to_sun[3] = {.5f, .5f, 1}, light[3] = {3, 3, 3};
    const uint32_t tri[6] = {0, 1, 2, 0, 2, 3};
    uint64_t e = 0, mesh = 0, object = 0;
    uint32_t id = 0;
    if (retina_new(&e) != RETINA_OK) return 0;
    if (retina_add_material(e, material, RETINA_MATERIAL_FLOATS, &id) == RETINA_OK
        && retina_add_mesh(e, p, 12, n, 12, NULL, 0, tri, 6, NULL, 0, &mesh) == RETINA_OK
        && retina_add_object(e, mesh, id, t, 12, &object) == RETINA_OK
        && retina_set_camera(e, eye, 3, target, 3, 0, 40, 0, 0) == RETINA_OK
        && retina_set_sun(e, to_sun, 3, light, 3, .5f) == RETINA_OK
        && retina_configure(e, SIDE, SIDE, 1, 4, 4, 0) == RETINA_OK
        && retina_set_exact(e, exact) == RETINA_OK
        && retina_open(e, (const uint8_t *)shaders, strlen(shaders)) == RETINA_OK) return e;
    char text[300] = {0};
    retina_error(e, (uint8_t *)text, sizeof text - 1);
    fprintf(stderr, "could not open the scene: %s\n", text);
    retina_free(e);
    return 0;
}

static int render(uint64_t e, float *light) {
    return retina_render(e, 0) == RETINA_OK && retina_read_plane(e, RETINA_PLANE_LIGHT, light, FLOATS) == RETINA_OK;
}

// Nothing but rounding between them.
static int alike(const float *a, const float *b) {
    for (int i = 0; i < FLOATS; i++) if (!(a[i] - b[i] <= 1e-5f && b[i] - a[i] <= 1e-5f)) return 0;
    return 1;
}

typedef struct { uint64_t e; int rendered, freed; float light[FLOATS]; } Job;
static void work(Job *j) {
    blood_thread_enter();
    j->rendered = render(j->e, j->light);
    j->freed = retina_free(j->e) == RETINA_OK;
    blood_thread_leave();
}
#ifdef _WIN32
static DWORD WINAPI entry(void *j) { work(j); return 0; }
static int on_another_thread(Job *j) {
    HANDLE t = CreateThread(NULL, 0, entry, j, 0, NULL);
    if (!t) return 0;
    WaitForSingleObject(t, INFINITE);
    CloseHandle(t);
    return 1;
}
#else
static void *entry(void *j) { work(j); return NULL; }
static int on_another_thread(Job *j) {
    pthread_t t;
    return pthread_create(&t, NULL, entry, j) == 0 && pthread_join(t, NULL) == 0;
}
#endif

int main(int argc, char **argv) {
    static const struct { const char *name; uint64_t at; int count; uint32_t exact; } turns[] = {
        {"sheen turned on later", RETINA_MATERIAL_SHEEN_COLOR, 3, 0}, {"thin turned on later", RETINA_MATERIAL_THIN, 1, 0},
        {"coat turned on later", RETINA_MATERIAL_COAT, 1, 0}, {"subsurface turned on later", RETINA_MATERIAL_SUBSURFACE, 1, 0},
        {"sheen turned on later, exact", RETINA_MATERIAL_SHEEN_COLOR, 3, 1}, {"coat turned on later, exact", RETINA_MATERIAL_COAT, 1, 1},
        {"subsurface turned on later, exact", RETINA_MATERIAL_SUBSURFACE, 1, 1}};
    static float before[FLOATS], after[FLOATS], back[FLOATS], direct[FLOATS];
    static Job job;
    float plain[RETINA_MATERIAL_FLOATS], changed[RETINA_MATERIAL_FLOATS];
    if (argc != 2) { fprintf(stderr, "usage: %s <shader folder>\n", argv[0]); return 2; }
    shaders = argv[1];
    blood_thread_enter();
    report(retina_api_version() == RETINA_API_VERSION, "the library and the header are the same version");
    red_with(plain, 0, 0, 0);
    for (size_t i = 0; i < sizeof turns / sizeof *turns; i++) {
        red_with(changed, turns[i].at, turns[i].count, 1);
        uint64_t e = open_plate(plain, turns[i].exact);
        int ok = render(e, before) && retina_set_material(e, 0, changed, RETINA_MATERIAL_FLOATS) == RETINA_OK && render(e, after)
            && retina_set_material(e, 0, plain, RETINA_MATERIAL_FLOATS) == RETINA_OK && render(e, back);
        ok = retina_free(e) == RETINA_OK && ok;
        e = open_plate(changed, turns[i].exact);
        ok = render(e, direct) && ok;
        ok = retina_free(e) == RETINA_OK && ok;
        // Going back keeps the larger tracer, and some cards round it another way in the last digit.
        report(ok && !alike(before, after) && !memcmp(after, direct, sizeof after) && alike(before, back), turns[i].name);
    }
    // Alpha needs room reserved at open: the change is refused and the scene renders as before.
    uint64_t e = open_plate(plain, 0);
    report(retina_read_plane(e, RETINA_PLANE_LIGHT, before, FLOATS) == RETINA_BAD_STATE, "nothing to read before the first render");
    red_with(changed, RETINA_MATERIAL_OPACITY, 1, .5f);
    int ok = render(e, before) && retina_set_material(e, 0, changed, RETINA_MATERIAL_FLOATS) == RETINA_BAD_STATE && render(e, after);
    report(ok && !memcmp(before, after, sizeof before), "alpha turned on later is refused and changes nothing");
    job.e = e;
    ok = on_another_thread(&job);
    report(ok && job.rendered && !memcmp(before, job.light, sizeof before), "another thread renders the same picture");
    report(ok && job.freed && retina_free(e) == RETINA_BAD_HANDLE, "another thread frees the engine");
    blood_thread_leave();
    return bad;
}
