// Faro. A small rigid character rendered offline with the Retina C API.
// Build against the header and library from the same commit, see the README.
#define _CRT_SECURE_NO_WARNINGS
#include "retina.h"
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

static uint64_t rt, parts[96];
static uint32_t ivory, mango, iron, rubber, visor, cyan, blue, amber, silver;
static int total, pos;
static float rot;
static const float pi = 3.14159265359f;
static void close_engine(void) {
    if (rt)
        retina_free(rt);
    blood_thread_leave();
}
static void fail(const char *reason) {
    fprintf(stderr, "Faro: %s\n", reason);
    exit(1);
}
static void check(int32_t rc, const char *call) {
    if (rc == RETINA_OK)
        return;
    uint8_t message[512] = {0};
    retina_error(rt, message, sizeof message - 1);
    fprintf(stderr, "%s failed (%d): %s\n", call, rc, (char *)message);
    exit(1);
}
#define TRY(call) check((call), #call)
static uint32_t shade(float r, float g, float b, float rough, float metal, float gain) {
    float m[RETINA_MATERIAL_FLOATS];
    memset(m, 0, sizeof m);
    m[RETINA_MATERIAL_BASE_COLOR] = r;
    m[RETINA_MATERIAL_BASE_COLOR + 1] = g;
    m[RETINA_MATERIAL_BASE_COLOR + 2] = b;
    for (int k = 0; k < 3; k++) {
        m[RETINA_MATERIAL_SUBSURFACE_RADIUS + k] = .01f;
        m[RETINA_MATERIAL_EMISSION + k] = m[RETINA_MATERIAL_BASE_COLOR + k] * gain;
    }
    m[RETINA_MATERIAL_IOR] = 1.5f;
    m[RETINA_MATERIAL_OPACITY] = 1.f;
    m[RETINA_MATERIAL_ROUGHNESS] = rough;
    m[RETINA_MATERIAL_METALLIC] = metal;
    m[RETINA_MATERIAL_ALPHA_CUTOFF] = .5f;
    m[RETINA_MATERIAL_SHEEN_ROUGHNESS] = .5f;
    m[RETINA_MATERIAL_COAT_ROUGHNESS] = .12f;
    uint32_t id = 0;
    TRY(retina_add_material(rt, m, RETINA_MATERIAL_FLOATS, &id));
    return id;
}
static void paints(void) {
    ivory = shade(.91, .814, .623, .26, .12, 0);
    mango = shade(.97, .175, .016, .26, .21, 0);
    rubber = shade(.009, .015, .029, .42, .18, 0);
    iron = shade(.042, .083, .115, .26, .72, 0);
    silver = shade(.48, .53, .52, .24, .84, 0);
    blue = shade(.026, .255, .296, .26, .38, 0);
    visor = shade(.005, .017, .024, .18, .62, 0);
    cyan = shade(.092, .96, .96, .27, 0, 1.9);
    amber = shade(1, .27, .014, .27, 0, 2.1);
}
// Six patches with extra vertices around the fillets. Box corners are
// projected onto a sphere. The same topology also makes joint covers.
#define SIDE 12
static uint64_t round_box(float x, float y, float z, float radius) {
    float h[3] = {x, y, z};
    radius = fminf(radius, .99999f * fminf(x, fminf(y, z)));
    float p[18 * SIDE * SIDE], n[18 * SIDE * SIDE];
    uint32_t ix[36 * (SIDE - 1) * (SIDE - 1)];
    int verts = 0, ni = 0;
    for (int f = 0; f < 6; f++) {
        int a = f / 2, b = (a + 1) % 3, c = (a + 2) % 3;
        float sign = (f % 2 == 0 ? 1.f : -1.f);
        for (int j = 0; j < SIDE; j++)
            for (int i = 0; i < SIDE; i++) {
                // 5 steps per bevel, with one long straight span in the centre
                float q[3], base[3], out[3], r2 = 0;
                q[a] = sign * h[a];
                q[b] = sign * ((i < 6) ? -h[b] + i * radius / 5 : h[b] - (11 - i) * radius / 5);
                q[c] = (j < 6) ? -h[c] + j * radius / 5 : h[c] - (11 - j) * radius / 5;
                for (int k = 0; k < 3; k++) {
                    base[k] = fminf(h[k] - radius, fmaxf(-h[k] + radius, q[k]));
                    out[k] = q[k] - base[k];
                    r2 += out[k] * out[k];
                }
                for (int k = 0; k < 3; k++) {
                    n[3 * verts + k] = out[k] / sqrtf(r2);
                    p[3 * verts + k] = base[k] + radius * n[3 * verts + k];
                }
                if (i && j) {
                    ix[ni++] = verts - SIDE - 1;
                    ix[ni++] = verts - SIDE;
                    ix[ni++] = verts;
                    ix[ni++] = verts - SIDE - 1;
                    ix[ni++] = verts;
                    ix[ni++] = verts - 1;
                }
                verts++;
            }
    }
    uint64_t mesh = 0;
    TRY(retina_add_mesh(rt, p, 3 * verts, n, 3 * verts, NULL, 0, ix, ni, NULL, 0, &mesh));
    return mesh;
}
// Rotate the model around Y. The light is fixed in world space.
static void part(uint32_t paint, float x, float y, float z, float dx, float dy, float dz, float r,
                 float pitch) {
    float c = cosf(rot), s = sinf(rot), a = cosf(pitch), b = sinf(pitch);
    float t[12] = {c, 0, -s, s * b, a, c * b, s * a, -b, c * a, c * x + s * z, y, c * z - s * x};
    if (pos >= 96)
        fail("too many parts for the parts array");
    if (!total) {
        uint64_t mesh = round_box(dx, dy, dz, r);
        TRY(retina_add_object(rt, mesh, paint, t, 12, &parts[pos]));
    } else {
        if (pos >= total)
            fail("the number of parts changed between poses");
        TRY(retina_set_transform(rt, parts[pos], t, 12));
    }
    pos++;
}
static void bead(uint32_t paint, float x, float y, float z, float r) { part(paint, x, y, z, r, r, r, r, 0); }
static void rod(uint32_t paint, float x, float y0, float z0, float y1, float z1, float w) {
    float dy = y1 - y0, dz = z1 - z0;
    part(paint, x, (y0 + y1) / 2, (z0 + z1) / 2, w, hypotf(dy, dz) * .5f + .026f, w, w * .64f,
         atan2f(dz, dy));
}
static void pose(int angle, int phase) {
    pos = 0;
    rot = -angle * pi / 4;
    float f = phase * pi / 4, p = sinf(f), h = .71f - .034f * cosf(2 * f), sway = .032f * p;
    // Sea-green battery and two crossed service bands on the back
    part(iron, sway, h + .30f, -.245f, .293f, .305f, .115f, .080f, 0);
    part(blue, sway, h + .325f, -.345f, .257f, .28f, .105f, .088f, 0);
    part(ivory, sway, h + .34f, -.454f, .115f, .034f, .015f, .012f, 0);
    part(ivory, sway, h + .34f, -.455f, .034f, .115f, .016f, .012f, 0);
    part(rubber, sway, h, .005f, .266f, .115f, .193f, .09f, 0);
    part(mango, sway, h + .31f, 0, .341f, .304f, .258f, .141f, 0);
    part(iron, sway, h + .634f, 0, .215f, .106f, .179f, .073f, 0);
    // Heart panel and two recessed lamps
    part(iron, sway, h + .336f, .248f, .197f, .138f, .043f, .040f, 0);
    part(ivory, sway - .079f, h + .336f, .290f, .065f, .075f, .014f, .014f, 0);
    for (int k = 0; k < 3; k++)
        part(k < 2 ? cyan : blue, sway + .069f, h + .390f - .054f * k, .294f, .056f, .015f, .010f, .008f, 0);
    float hy = h + 1.008f + .015f * sinf(2 * f - .3f);
    part(ivory, sway, hy, 0, .54f, .411f, .424f, .209f, 0);
    part(iron, sway, hy + .014f, .236f, .493f, .326f, .237f, .178f, 0);
    part(visor, sway, hy + .015f, .279f, .462f, .296f, .221f, .175f, 0);
    part(iron, sway + .012f, hy - .088f, -.422f, .198f, .092f, .014f, .012f, 0);
    for (int k = -1; k <= 1; k++)
        part(blue, sway + .012f, hy - .088f + k * .045f, -.437f, .145f, .008f, .009f, .006f, 0);
    for (int side = -1; side <= 1; side += 2) {
        float s = (float)side;
        part(cyan, sway + s * .176f, hy + .029f, .495f, .057f, .114f, .041f, .041f, 0);
        part(iron, sway + s * .524f, hy - .008f, -.040f, .073f, .203f, .189f, .072f, 0);
        part(mango, sway + s * .590f, hy - .008f, -.040f, .052f, .161f, .145f, .049f, 0);
        part(ivory, sway + s * .641f, hy - .008f, -.040f, .012f, .064f, .052f, .012f, 0);
        // An articulated two-link leg. Stance slides straight back at a
        // constant speed in model space. The swing toe lifts clear.
        float a = (float)((phase + (side > 0 ? 4 : 0)) % 8) / 8;
        float u = a * 2 - 1;
        float ankleZ = (a < .5f) ? .289f * (1.f - 4.f * a) : -.289f * cosf(pi * u);
        float lift = (a < .5f) ? 0 : .142f * sinf(pi * u);
        float ankleY = .156f + lift, x = .176f * s + .35f * sway;
        float d = hypotf(h - ankleY, ankleZ);
        float offset = sqrtf(fmaxf(0, .334f * .334f - d * d * .25f));
        float ky = (h + ankleY) / 2 + offset * ankleZ / d, kz = ankleZ / 2 + offset * (h - ankleY) / d;
        rod(iron, x, h, 0, ky, kz, .094f);
        bead(rubber, x, ky, kz, .112f);
        rod(ivory, x, ky, kz, ankleY, ankleZ, .111f);
        part(blue, x, ankleY + .034f, ankleZ, .127f, .090f, .139f, .064f, 0);
        part(rubber, x, .047f + lift, ankleZ + .048f, .150f, .047f, .206f, .046f, 0);
        part(mango, x, .122f + lift, ankleZ + .072f, .145f, .084f, .185f, .074f, 0);
        // Shoulder and elbow rotate in opposition to the same-side foot
        float ax = s * .437f + sway, sy = h + .421f;
        float arm = .69f * s * cosf(f - .08f), fore = arm + .39f;
        float ey = sy - .274f * cosf(arm), ez = .274f * sinf(arm);
        float wy = ey - .238f * cosf(fore), wz = ez + .238f * sinf(fore);
        bead(iron, ax, sy, 0, .126f);
        rod(ivory, ax, sy, 0, ey, ez, .111f);
        bead(rubber, ax, ey, ez, .104f);
        rod(blue, ax, ey, ez, wy, wz, .117f);
        bead(iron, ax, wy - .042f, wz, .132f);
        bead(silver, ax - s * .083f, wy - .063f, wz + .046f, .061f);
    }
    // A springy radio beacon
    float ax = sway - .231f;
    part(iron, ax, hy + .409f, -.068f, .087f, .058f, .082f, .045f, 0);
    float tip = -.126f + .045f * sinf(2 * f - .52f);
    rod(silver, ax, hy + .424f, -.068f, hy + .636f, tip, .023f);
    bead(mango, ax, hy + .660f, tip, .101f);
    bead(amber, ax, hy + .680f, tip + .034f, .077f);
    if (!total)
        total = pos;
    if (total != pos)
        fail("the number of parts changed between poses");
}

static int number(const char *arg, int low, int high) {
    char *end;
    long v = strtol(arg, &end, 10);
    if (!*arg || *end || v < low || v > high)
        return 0;
    return (int)v;
}

static void write_frame(const char *folder, int view, int frame, const uint8_t *rgba, size_t count) {
    char path[512];
    int len = snprintf(path, sizeof path, "%s/%d%d.rgba", folder, view, frame);
    if (len < 0 || len >= (int)sizeof path)
        fail("output path too long");
    FILE *file = fopen(path, "wb");
    if (!file) {
        perror(path);
        exit(1);
    }
    size_t written = fwrite(rgba, 4, count, file);
    if (fclose(file) != 0 || written != count)
        fail("could not write the whole frame");
}

int main(int argc, char **argv) {
    if (argc != 7) {
        fprintf(stderr, "Usage: faro shader_folder output_folder side samples directions frames\n");
        return 2;
    }
    int w = number(argv[3], 64, 2048), spp = number(argv[4], 1, 1024);
    int directions = number(argv[5], 1, 8), frames = number(argv[6], 1, 8);
    if (!w || !spp || !directions || !frames || 8 % directions || 8 % frames) {
        fprintf(stderr, "Use side 64..2048, samples 1..1024 and 1, 2, 4 or 8 directions and frames.\n");
        return 2;
    }
    blood_thread_enter();
    if (atexit(close_engine) != 0)
        fail("could not register cleanup");
    if (retina_api_version() != RETINA_API_VERSION)
        fail("header and library versions differ");
    TRY(retina_new(&rt));
    paints();
    pose(0, 0);
    float eye[] = {0, 9.3f, 21.2f}, target[] = {0, 1.172f, 0};
    float zen[] = {.39f, .66f, 1.09f}, horizon[] = {.39f, .445f, .51f}, floor[] = {.084f, .065f, .043f};
    float sun[] = {-.60f, .84f, .48f}, irradiance[] = {3.58f, 3.01f, 2.52f};
    TRY(retina_set_camera(rt, eye, 3, target, 3, 0, 7.44f, 0, 0));
    TRY(retina_set_sky(rt, zen, 3, horizon, 3, floor, 3));
    TRY(retina_set_sun(rt, sun, 3, irradiance, 3, 11.0f));
    TRY(retina_set_exact(rt, 1));
    TRY(retina_configure(rt, w, w, 1, spp, 3, 0));
    TRY(retina_open(rt, (const uint8_t *)argv[1], strlen(argv[1])));
    size_t n = (size_t)w * w;
    uint8_t *rgba = malloc(4 * n);
    float *depth = malloc(n * sizeof(float));
    uint32_t *id = malloc(n * sizeof(uint32_t)), *prim = malloc(n * sizeof(uint32_t));
    if (!rgba || !depth || !id || !prim)
        fail("unable to allocate the frame buffers");
    for (int a = 0; a < directions; a++)
        for (int k = 0; k < frames; k++) {
            int view = a * 8 / directions, frame = k * 8 / frames;
            pose(view, frame);
            TRY(retina_render(rt, 73));
            TRY(retina_read_rgba8(rt, rgba, n * 4));
            TRY(retina_read_first_hit(rt, depth, n, id, n, prim, n));
            // All the objects are opaque parts of Faro. Only the sky is transparent.
            size_t hit = 0;
            for (size_t i = 0; i < n; i++) {
                int sky = id[i] == UINT32_MAX;
                if (!isfinite(depth[i]) || (depth[i] < 0) != sky || (prim[i] == UINT32_MAX) != sky ||
                    (!sky && id[i] >= (uint32_t)total))
                    fail("inconsistent first hit");
                if (!sky && (i % w <= 1 || i % w >= (size_t)w - 2 || i / w <= 1 || i / w >= (size_t)w - 2))
                    fail("character too close to the edge, pull the camera back");
                rgba[i * 4 + 3] = sky ? 0 : 255;
                hit += !sky;
            }
            if (hit < n / 10 || hit > n * 2 / 3)
                fail("unexpected character size, check the camera");
            write_frame(argv[2], view, frame, rgba, n);
        }
    free(prim);
    free(id);
    free(depth);
    free(rgba);
    TRY(retina_free(rt));
    rt = 0;
    printf("{\"ok\":true,\"parts\":%d,\"side\":%d,\"directions\":%d,\"frames\":%d}\n", total, w, directions,
           frames);
    return 0;
}
