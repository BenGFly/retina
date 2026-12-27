// Scene3D ABI matching src/scene/scene3d{,_abi,_lights}.blood and Mesh3D.panel.
#define _POSIX_C_SOURCE 200809L
#include "duelo.h"
#include <errno.h>
#include <ctype.h>

typedef struct {
    FILE *file;
    char *buf, *next;
    size_t cap, line;
} Reader;

static void row(Reader *r) {
    r->line++;
    ssize_t n = getline(&r->buf, &r->cap, r->file);
    if (n <= 0 || memchr(r->buf, 0, (size_t)n)) fail("fila %zu ausente o inválida", r->line);
    r->next = r->buf;
}

static void end_row(Reader *r) {
    while (isspace((unsigned char)*r->next)) r->next++;
    if (*r->next) fail("datos inesperados en fila %zu", r->line);
}

static unsigned natural(Reader *r) {
    while (isspace((unsigned char)*r->next)) r->next++;
    if (!isdigit((unsigned char)*r->next)) fail("entero esperado en fila %zu", r->line);
    errno = 0;
    unsigned long value = strtoul(r->next, &r->next, 10);
    if (errno || value > UINT32_MAX || (*r->next && !isspace((unsigned char)*r->next)))
        fail("entero inválido en fila %zu", r->line);
    return (unsigned)value;
}

static float number(Reader *r) {
    char *start = r->next;
    float v = strtof(start, &r->next);
    if (r->next == start || !isfinite(v) || (*r->next && !isspace((unsigned char)*r->next)))
        fail("float inválido en fila %zu", r->line);
    return v;
}

static V vector(Reader *r) {
    float x = number(r), y = number(r), z = number(r);
    return v3(x, y, z);
}

static V4 four(V v, float w) { return (V4){v.x,v.y,v.z,w}; }

static void camera(Reader *r, float *c, const Options *o) {
    row(r);
    V eye = vector(r), aim = vector(r), up = vector(r);
    float fov = number(r), focus = norm(aim-eye);
    end_row(r);
    if (norm(up-v3(0,1,0)) > 1e-6f || !(fov > 0 && fov < 180 && focus > 0))
        fail("cámara no válida, se requiere +Y arriba y campo vertical en grados");
    memcpy(c + BS_CAM_EYE_X, &eye, 3 * sizeof(float));
    memcpy(c + BS_CAM_TARGET_X, &aim, 3 * sizeof(float));
    c[BS_CAM_TAN_HALF_FOV] = tanf(fov * PI / 360.f);
    c[BS_CAM_FOCUS] = focus;
    c[BS_CAM_SPP] = o->spp;
    c[BS_CAM_BOUNCES] = o->bounces;
    c[BS_CAM_DENOISE_PASSES] = o->passes;
    c[BS_CAM_EXPOSURE] = 1;
    c[BS_CAM_MIN_SPP] = lo(8, o->spp);
    c[BS_CAM_PHI_N] = .095f;
    c[BS_CAM_PHI_Z] = .004f;
    c[BS_CAM_DOME_POWER] = 1;
    c[BS_CAM_AIR_DISTANCE] = 40;
    c[BS_CAM_AIR_STEPS] = 32;
    c[BS_CAM_AIR_FREQUENCY] = 1;
    c[BS_CAM_HDRI_STRENGTH] = 1;
    c[BS_CAM_HDRI_PROB] = .30f;
    c[BS_CAM_DI_NEIGHBOURS] = 4;
    c[BS_CAM_AIR_BILATERAL] = c[BS_CAM_AIR_EQUIANGULAR] = 1;
    memcpy(c + BS_CAM_CLOSE_EYE_X, &eye, 3 * sizeof(float));
    memcpy(c + BS_CAM_CLOSE_TARGET_X, &aim, 3 * sizeof(float));
    c[BS_CAM_CLOSE_FOCUS] = focus;
    c[BS_CAM_PROBE_SPACING] = 1;
    c[BS_CAM_PROBE_W] = c[BS_CAM_PROBE_H] = c[BS_CAM_PROBE_D] = 2;
    c[BS_CAM_SAMPLE_TICK] = o->seed % 16777216u;
    // The remaining zero fields disable aperture, shutter, sky, ambient air,
    // firefly clipping, adaptive caps, photon/DI reuse, history and grading.
}

static Material draw_record(unsigned mesh, V origin, V x, V y, V z) {
    return (Material){
        .x=four(x,0), .y=four(y,0), .z=four(z,0), .origin=four(origin,1),
        .base={.5f,.5f,.5f,.55f}, .finish={0,0,(float)mesh,0},
        .optic={0,.187f,0,0}, .detail={1,1,0,0}, .maps={0,0,0,1}, .pbr={0,0,0,1},
        .coat={1,1,1,1.5f}, .film={0,1.38f,0,1.5f},
        .close_x=four(x,0), .close_y=four(y,0), .close_z=four(z,0),
        .close_origin=four(origin,0), .lamp={0,0,0,1}
    };
}

static void reserve_mesh(Stage *s, unsigned mesh, uint32_t nv, uint32_t nt) {
    Input *in = &s->input;
    uint64_t end_v = in->nv + 8ull * nv, end_i = in->ni + 3ull * nt;
    if (!nv || !nt || nv > CountMask || end_v > UINT32_MAX || end_i > UINT32_MAX)
        fail("malla %u vacía o fuera de los límites de Scene3D", mesh);
    s->vertices = realloc(s->vertices, end_v * sizeof(float));
    s->indices = realloc(s->indices, end_i * sizeof(uint32_t));
    if (!s->vertices || !s->indices) fail("sin memoria para la malla %u", mesh);
    uint32_t *span = s->spans + 4ull * mesh;
    span[0] = in->nv / 8;
    span[1] = nv;
    span[2] = in->ni;
    span[3] = 3 * nt;
    in->nv = end_v;
    in->ni = end_i;
}

static void mesh(Reader *r, Stage *s, unsigned id) {
    row(r);
    unsigned nv = natural(r), nt = natural(r);
    V color = vector(r);
    float rough = number(r), metal = number(r), transmission = number(r), ior = number(r);
    end_row(r);
    if (peak(color)>1 || peak(-color)>0 || rough!=sat(rough) || metal!=sat(metal) ||
        transmission!=sat(transmission) || ior<1 || ior>3 || (transmission>0 && ior<=1))
        fail("material no representable en malla %u", id);
    Material m = draw_record(id, rgb(0), v3(1,0,0), v3(0,1,0), v3(0,0,1));
    m.base = four(color, rough);
    m.emit.w = metal;
    m.film.w = ior;                         // base_ior, no specular at IOR 1
    m.medium.w = transmission > 0 ? ior : 0; // only closed solid transmission
    m.lamp.w = transmission;
    m.fuzz = (V4){1,1,1,0};
    m.surface = (V4){.5f,0,1,1};
    m.spec_tint = (V4){1,1,1,1};
    s->transmitting += transmission > 0;
    s->metals += metal > 0;
    s->matte += transmission == 0 && metal == 0 && ior == 1;
    memcpy(s->packet + CameraWords + (size_t)id*DrawWords, &m, sizeof m);
    size_t v = s->input.nv, i = s->input.ni;
    reserve_mesh(s,id,nv,nt);
    for (unsigned j=0; j<nv; j++) {
        row(r);
        for (int k=0; k<6; k++) s->vertices[v+k] = number(r);
        end_row(r);
        V normal = load3(s->vertices+v+3);
        if (fabsf(dot(normal,normal)-1) > .001f) fail("normal no unitaria en fila %zu",r->line);
        s->vertices[v+6] = s->vertices[v+7] = 0;
        v += 8;
    }
    for (unsigned j=0; j<nt; j++) {
        row(r);
        for (int k=0; k<3; k++) {
            unsigned index = natural(r);
            if (index >= nv) fail("índice fuera de la malla en fila %zu",r->line);
            s->indices[i++] = index;
        }
        end_row(r);
    }
}

void read_stage(Stage *s, const Options *o) {
    Reader reader = {.file=fopen(o->path,"rb")};
    Reader *r = &reader;
    if (!r->file) fail("no se pudo leer %s (%s)",o->path,strerror(errno));
    row(r);
    s->meshes = natural(r);
    end_row(r);
    if (s->meshes > 16777215u) fail("demasiadas mallas");
    size_t draws = s->meshes+1u;
    s->input.np = CameraWords + draws * DrawWords;
    s->input.ns = draws * 4;
    s->packet = calloc(s->input.np,sizeof(float));
    s->spans = calloc(s->input.ns,sizeof(uint32_t));
    if (!s->packet || !s->spans) fail("sin memoria para Scene3D");
    camera(r,s->packet,o);
    row(r);
    V center = vector(r), u = vector(r), v = vector(r), radiance = vector(r);
    end_row(r);
    if (norm(cross(u,v))<=1e-10f || peak(-radiance)>0) fail("softbox inválida");
    Material panel = draw_record(s->meshes,center,u,v,unit(cross(u,v)));
    panel.finish.w = BS_DRAW_SOFTBOX;
    panel.emit = four(radiance,0);
    panel.lamp.x = 1;
    memcpy(s->packet+CameraWords+(size_t)s->meshes*DrawWords,&panel,sizeof panel);
    for (unsigned j=0; j<s->meshes; j++) mesh(r,s,j);
    if (fgetc(r->file)!=EOF || ferror(r->file)) fail("datos sobrantes o error al final de %s",o->path);
    free(r->buf);
    if (fclose(r->file)) fail("error al cerrar %s",o->path);
    size_t vi = s->input.nv, ii = s->input.ni;
    reserve_mesh(s,s->meshes,4,2);
    const float xy[] = {
        -.5f,-.5f,0, 0,0,1, 0,0,    .5f,-.5f,0, 0,0,1, 1,0,
        -.5f, .5f,0, 0,0,1, 0,1,    .5f, .5f,0, 0,0,1, 1,1
    };
    const uint32_t triangles[] = {0,1,2,2,1,3};
    memcpy(s->vertices+vi,xy,sizeof xy);
    memcpy(s->indices+ii,triangles,sizeof triangles);
    s->input.v = s->vertices;
    s->input.i = s->indices;
    s->input.s = s->spans;
    s->input.p = s->packet;
}

void free_stage(Stage *stage) {
    free(stage->packet);
    free(stage->vertices);
    free(stage->indices);
    free(stage->spans);
    *stage = (Stage){0};
}
