#define _POSIX_C_SOURCE 200809L
// Preserve the E7 parser, transforms, materials and mesh layout verbatim.
// This TU replaces scene_input.o. Never link the old reader a second time.
#include "scene_input.c"
#include <errno.h>
#include <stdarg.h>
#include <unistd.h>

static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__ && sizeof(float) == 4);

[[noreturn]] void fail(const char *fmt, ...) {
    va_list ap;
    va_start(ap,fmt);
    fprintf(stderr,"duelo: ");
    vfprintf(stderr,fmt,ap);
    fputc('\n',stderr);
    va_end(ap);
    exit(EXIT_FAILURE);
}

static unsigned argument(const char *s, unsigned low, unsigned high, const char *name) {
    char *end;
    errno = 0;
    unsigned long v = strtoul(s,&end,10);
    if (errno || *s<'0' || *s>'9' || *end || v<low || v>high)
        fail("%s debe estar entre %u y %u",name,low,high);
    return (unsigned)v;
}

static void save(const Options *o, const float *rgba) {
    size_t len = strlen(o->prefix)+32;
    char *path = malloc(len), *temp = malloc(len);
    float *row = malloc(3ull*o->width*sizeof(float));
    if (!path || !temp || !row) fail("sin memoria para guardar");
    snprintf(path,len,"%s.pfm",o->prefix);
    snprintf(temp,len,"%s.pfm.tmp.XXXXXX",o->prefix);
    int fd = mkstemp(temp);
    if (fd<0) fail("no se pudo crear %s (%s)",path,strerror(errno));
    FILE *f = fdopen(fd,"wb");
    if (!f) { close(fd); unlink(temp); fail("no se pudo abrir %s",temp); }
    bool ok = fprintf(f,"PF\n%u %u\n-1.0\n",o->width,o->height)>0;
    for (unsigned y=o->height; ok && y>0; y--) {
        const float *src = rgba + 4ull*(y-1)*o->width;
        for (size_t x=0; x<o->width; x++) memcpy(row+3*x,src+4*x,3*sizeof(float));
        ok = fwrite(row,3*sizeof(float),o->width,f)==o->width;
    }
    if (fclose(f)) ok = false;
    if (!ok || rename(temp,path)) { unlink(temp); fail("fallo al guardar %s",path); }
    free(path);
    free(temp);
    free(row);
}

// Same timed interval, link wrappers, repetition checks and PFM writer as E7.
static void capture(Scene *sensor, Options o, float *first, float *scratch, unsigned expected_wgsl) {
    size_t pixels=(size_t)o.width*o.height, bytes=4*pixels*sizeof(float);
    memset(scratch,0xff,bytes);
    memset(first,0xff,bytes);
    unsigned mismatches = 0;
    for (unsigned rep=0; rep<=o.repeats; rep++) {
        float *dest = rep==1 ? first : scratch;
        timing = (Timing){0};
        uint64_t before = clock_ns();
        const char *error = pt_render(sensor,o.width,o.height,NULL,dest);
        uint64_t total = clock_ns()-before;
        if (error) fail("pt_render rep=%u (%s)",rep,error);
        if (timing.dispatched!=o.gpu || timing.readbacks!=(o.gpu ? 1u : 0u))
            fail("backend de trazado inesperado en repetición %u",rep);
        if (timing.filter_calls!=(unsigned)(o.passes!=0)) fail("cantidad de llamadas a pt_filter inesperada");
        if (timing.wgsl_calls!=(rep ? 0u : expected_wgsl)) fail("compilación inesperada en rep=%u",rep);
        if (sensor->history) fail("historial temporal inesperado");
        bool same = !rep || !memcmp(first,scratch,bytes);
        mismatches += !same;
        if (!rep) printf("phase=cold rep=0 first_ms=%.6f ",millis(total));
        else printf("phase=warm rep=%u ",rep);
        printf("trace_read_ms=%.6f filter_ms=%.6f total_ms=%.6f wgsl_ms=%.6f wgsl_calls=%u "
               "gpu_path_ms=%.6f submit_wait_read_ms=%.6f readbacks=%u identical=%u\n",
               millis(total-timing.filter_ns),millis(timing.filter_ns),millis(total),
               millis(timing.wgsl_ns),timing.wgsl_calls,o.gpu?millis(timing.gpu_ns):0.0,
               millis(timing.submit_wait_read_ns),timing.readbacks,same);
    }
    const float *center = first + 4ull*((o.height/2)*o.width + o.width/2);
    double sum = 0;
    float maximum = 0;
    size_t clipped = 0;
    for (size_t j=0; j<pixels; j++) {
        V value = load3(first+4*j);
        if (!finite3(value)) fail("RGB no finito en píxel %zu",j);
        sum += lum(value);
        maximum = hi(maximum,peak(value));
        clipped += peak(value)>=65000;
    }
    printf("phase=check mismatches=%u center_r=%.9g center_g=%.9g center_b=%.9g mean_y=%.9g max_rgb=%.9g clipped_pixels=%zu\n",
           mismatches,center[0],center[1],center[2],sum/pixels,maximum,clipped);
    if (mismatches || clipped) fail("tomas incoherentes o saturación");
    uint64_t saving = clock_ns();
    save(&o,first);
    printf("phase=save save_ms=%.6f saved_rep=1\n",millis(clock_ns()-saving));
}

// E10: N P, camera, P two-sided softboxes, then N meshes. One native
// softbox draw and one matching unit quad per panel, in the supplied order.
static unsigned read_gallery(Stage *s, const Options *o) {
    Reader reader = {.file=fopen(o->path,"rb")};
    Reader *r = &reader;
    if (!r->file) fail("no se pudo leer %s (%s)",o->path,strerror(errno));
    row(r);
    s->meshes = natural(r);
    unsigned panels = natural(r);
    end_row(r);
    if (!panels || panels>64 || s->meshes>16777216u-panels)
        fail("se esperaban N mallas y entre 1 y 64 paneles");
    size_t draws = s->meshes+panels;
    s->input.np = CameraWords + draws * DrawWords;
    s->input.ns = draws * 4;
    s->packet = calloc(s->input.np,sizeof(float));
    s->spans = calloc(s->input.ns,sizeof(uint32_t));
    if (!s->packet || !s->spans) fail("sin memoria para Scene3D");
    camera(r,s->packet,o);
    for (unsigned j=s->meshes; j<draws; j++) {
        row(r);
        V center=vector(r), u=vector(r), v=vector(r), radiance=vector(r);
        end_row(r);
        V normal=cross(u,v);
        if (!isfinite(norm(normal)) || norm(normal)<=1e-10f || peak(-radiance)>0 || peak(radiance)<=0)
            fail("panel de área o radiancia inválida en fila %zu",r->line);
        Material panel=draw_record(j,center,u,v,unit(normal));
        panel.finish.w=BS_DRAW_SOFTBOX;
        panel.emit=four(radiance,0);
        panel.lamp.x=1;
        memcpy(s->packet+CameraWords+(size_t)j*DrawWords,&panel,sizeof panel);
    }
    for (unsigned j=0; j<s->meshes; j++) {
        mesh(r,s,j);
        Material m;
        memcpy(&m,s->packet+CameraWords+(size_t)j*DrawWords,sizeof m);
        // Only the original single-panel CPU control retains its roughness.
        if (m.base.w!=0 && (o->gpu || panels!=1))
            fail("se esperaba rugosidad de brillo cero en malla %u",j);
    }
    if (s->matte!=s->meshes || s->metals || s->transmitting)
        fail("se esperaban mallas mate sin metal ni transmisión, IOR 1");
    if (fgetc(r->file)!=EOF || ferror(r->file)) fail("datos sobrantes o error al final de %s",o->path);
    free(r->buf);
    if (fclose(r->file)) fail("error al cerrar %s",o->path);
    const float xy[] = {
        -.5f,-.5f,0, 0,0,1, 0,0,    .5f,-.5f,0, 0,0,1, 1,0,
        -.5f, .5f,0, 0,0,1, 0,1,    .5f, .5f,0, 0,0,1, 1,1
    };
    const uint32_t triangles[] = {0,1,2,2,1,3};
    for (unsigned j=s->meshes; j<draws; j++) {
        size_t vi=s->input.nv, ii=s->input.ni;
        reserve_mesh(s,j,4,2);
        memcpy(s->vertices+vi,xy,sizeof xy);
        memcpy(s->indices+ii,triangles,sizeof triangles);
    }
    s->input.v=s->vertices;
    s->input.i=s->indices;
    s->input.s=s->spans;
    s->input.p=s->packet;
    return panels;
}

// Outside the timed interval. Check how the actual Linux light sampler sees
// the panel table, including the last entry and each emitter's CDF interval.
static void check_lights(Scene *sensor,unsigned meshes,unsigned panels) {
    World world={0};
    const char *error=pt_world(&world,sensor,sensor->packet);
    if (error) fail("pt_world (%s)",error);
    if (world.light_count!=panels || world.count!=meshes+panels || world.dome)
        fail("número de luces o fondo inesperado");
    float last=0;
    for (unsigned j=0;j<panels;j++) {
        unsigned id=world.lights[j];
        const Object *light=world.objects+id;
        if (id!=meshes+j || light->mesh!=id || light->m.finish.w!=BS_DRAW_SOFTBOX ||
            !(light->area>0 && light->pmf>0 && light->cdf>last && light->cdf<=1))
            fail("panel %u sin intervalo de muestreo válido",j);
        last=light->cdf;
    }
    if (last!=1) fail("distribución de luz incompleta");
    pt_release(&world);
}

static Options setup(int argc, char **argv) {
    if (argc!=3) fail("uso: ./e10 SEMILLA DIRECTORIO < variantes.tsv");
    if (!*argv[2]) fail("directorio de salida vacío");
    const char *b=getenv("E10_BOUNCES");
    Options o={.path="../galeria.esc", .width=640, .height=360, .spp=16,
               .bounces=b ? argument(b,1,4,"E10_BOUNCES") : 4,
               .passes=0, .seed=argument(argv[1],0,16777215,"semilla")};
    if (o.bounces!=1 && o.bounces!=4) fail("E10_BOUNCES debe ser 1 o 4");
    const char *mode=getenv("BLOODSHOT_TRACE");
#ifdef E10_CPU_TEST
    if (!mode || strcmp(mode,"cpu")) fail("el control requiere BLOODSHOT_TRACE=cpu");
    const char *scene=getenv("E10_CPU_SCENE");
    if (scene) o.path=scene;
    o.gpu=false;
    o.repeats=1;
#else
    if (mode && strcmp(mode,"wgpu")) fail("e10 exige BLOODSHOT_TRACE=wgpu");
    if (setenv("BLOODSHOT_TRACE","wgpu",1) || setenv("WGPU_BACKEND","vulkan",1) ||
        setenv("BLOODSHOT_GPU_INFO","1",1)) fail("no se pudo fijar el backend");
    o.gpu=true;
    o.repeats=5;
#endif
    return o;
}

int main(int argc, char **argv) {
    setvbuf(stdout,NULL,_IOLBF,0);
    Options o=setup(argc,argv);
    Stage stage={0};
    Scene sensor={0};
    unsigned panels=read_gallery(&stage,&o);
    size_t bytes=4ull*o.width*o.height*sizeof(float);
    float *first=malloc(bytes), *scratch=malloc(bytes);
    if (!scratch || !first) fail("sin memoria para la placa");
    unsigned k=0, line_no=0;
    bool seen[2]={false,false};
    char line[256];
    while (fgets(line,sizeof line,stdin)) {
        line_no++;
        if (!strchr(line,'\n') && !feof(stdin)) fail("fila de rejilla demasiado larga");
        line[strcspn(line,"\r\n")]=0;
        if (line_no==1 && !strcmp(line,"id\tspp\tmin_spp\tadaptive_error\tcandidates\tneighbours")) continue;
        char id[48],spp[24],min_s[24],tol[48],cand[24],nearby[24],tail,prefix[1024],output[1030];
        if (sscanf(line,"%47[A-Za-z0-9_-] %23s %23s %47s %23s %23s %c",
                   id,spp,min_s,tol,cand,nearby,&tail)!=6)
            fail("fila de rejilla no válida: %u",line_no);
        o.spp=argument(spp,1,1024,"spp");
        unsigned min_spp=argument(min_s,1,1024,"min_spp");
        unsigned candidates=argument(cand,0,64,"candidates"), neighbours=argument(nearby,0,8,"neighbours");
        char *end;
        errno=0;
        float adaptive=strtof(tol,&end);
        if (errno || *end || !isfinite(adaptive) || adaptive<0 || (adaptive>0 && min_spp>o.spp))
            fail("adaptive_error o min_spp no válido en fila %u",line_no);
        int n=snprintf(prefix,sizeof prefix,"%s/%s_%u",argv[2],id,o.seed);
        if (n<0 || (size_t)n>=sizeof prefix) fail("prefijo demasiado largo");
        snprintf(output,sizeof output,"%s.pfm",prefix);
        if (!access(output,F_OK)) fail("el PFM ya existe: %s",output);
        o.prefix=prefix;
        float *c=stage.packet;
        c[BS_CAM_SPP]=o.spp;
        c[BS_CAM_MIN_SPP]=min_spp;
        c[BS_CAM_ADAPTIVE_ERROR]=adaptive;
        c[BS_CAM_DI_CANDIDATES]=candidates;
        c[BS_CAM_DI_NEIGHBOURS]=neighbours;
        const char *error=pt_prepare(&sensor,stage.input,NULL,0);
        if (error) fail("pt_prepare (%s)",error);
        if (!k) check_lights(&sensor,stage.meshes,panels);
        if (!k && o.gpu) {
            Compute *g=bs_compute();
            if (!g || !g->device) fail("bs_compute (%s)",g ? g->error : "sin dispositivo");
            if (g->software || !strstr(g->adapter,"Vulkan NVIDIA L4 (580.82.07)"))
                fail("se esperaba la L4 de E7 (%s)",g->adapter);
            fprintf(stderr,"duelo: GPU comprobada %s\n",g->adapter);
        }
        const float *p=sensor.packet;
        if (memcmp(c,p,CameraWords*sizeof(float)) || p[BS_CAM_HISTORY_COUNT] || p[BS_CAM_HISTORY_EXTRA] ||
            p[BS_CAM_DENOISE_PASSES] || p[BS_CAM_FIREFLY_LIMIT] || p[BS_CAM_OPAQUE_SPP] ||
            p[BS_CAM_PHOTONS] || p[BS_CAM_PROBE_ITERS] || p[BS_CAM_LENS_RADIUS] ||
            p[BS_CAM_CLOSE_TAN_HALF_FOV] || p[BS_CAM_BOUNCES]!=o.bounces)
            fail("la cámara preparada difiere de E10 o de la rejilla");
        printf("phase=config id=%s backend=%s width=%u height=%u spp=%u bounces=%u repeats=%u seed=%u tick=%.0f "
               "denoise_passes=0 history=0 firefly_limit=0 meshes=%u triangles=%llu light_triangles=%u matte=%u "
               "metals=%u transmitting=%u min_spp=%.0f adaptive_error=%.9g candidates=%.0f neighbours=%.0f panels=%u\n",
               id,o.gpu?"wgpu":"cpu",o.width,o.height,o.spp,o.bounces,o.repeats,o.seed,p[BS_CAM_SAMPLE_TICK],
               stage.meshes,(unsigned long long)stage.input.ni/3-2u*panels,2u*panels,stage.matte,stage.metals,
               stage.transmitting,p[BS_CAM_MIN_SPP],p[BS_CAM_ADAPTIVE_ERROR],p[BS_CAM_DI_CANDIDATES],
               p[BS_CAM_DI_NEIGHBOURS],panels);
        bool di=candidates!=0;
        unsigned wgsl=!o.gpu || seen[di] ? 0u : (di ? 2u : 1u);
        capture(&sensor,o,first,scratch,wgsl);
        seen[di]=true;
        k++;
    }
    if (!k || ferror(stdin)) fail("rejilla vacía o incompleta");
    free_stage(&stage);
    free(first);
    free(scratch);
    return 0;
}
