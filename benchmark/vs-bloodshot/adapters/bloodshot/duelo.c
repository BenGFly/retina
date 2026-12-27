#define _POSIX_C_SOURCE 200809L
#include "duelo.h"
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

static Options options(int argc, char **argv) {
    if (argc != 10)
        fail("uso: BLOODSHOT_TRACE=wgpu ./duelo RUTA.esc ANCHO ALTO SPP REBOTES REPETICIONES PREFIJO LIMPIAR SEMILLA");
    const char *mode = getenv("BLOODSHOT_TRACE");
    if (!mode || (strcmp(mode,"wgpu") && strcmp(mode,"cpu")))
        fail("elige BLOODSHOT_TRACE=wgpu o BLOODSHOT_TRACE=cpu de forma explícita");
    Options o = {
        .path=argv[1], .width=argument(argv[2],1,65535*8,"ancho"),
        .height=argument(argv[3],1,33554432,"alto"),
        .spp=argument(argv[4],1,1024,"spp"), .bounces=argument(argv[5],1,32,"rebotes"),
        .repeats=argument(argv[6],1,UINT32_MAX-1,"repeticiones"), .prefix=argv[7],
        .passes=3*argument(argv[8],0,1,"limpiar"), .seed=argument(argv[9],0,UINT32_MAX,"semilla"),
        .gpu=!strcmp(mode,"wgpu")
    };
    if ((uint64_t)o.width*o.height>33554432 || !*o.prefix) fail("dimensiones o prefijo no válidos");
    return o;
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

int main(int argc, char **argv) {
    setvbuf(stdout,NULL,_IOLBF,0);
    Options o = options(argc,argv);
    Stage stage = {0};
    Scene sensor = {0};
    uint64_t start = clock_ns();
    read_stage(&stage,&o);
    uint64_t parsed = clock_ns();
    const char *error = pt_prepare(&sensor,stage.input,NULL,0);
    if (error) fail("pt_prepare (%s)",error);
    uint64_t prepared = clock_ns();
    if (o.gpu) {
        Compute *g = bs_compute();
        if (!g || !g->device) fail("bs_compute (%s)",g ? g->error : "sin dispositivo");
        if (g->software || !strstr(g->adapter,"L4")) fail("se esperaba una L4 (%s)",g->adapter);
        fprintf(stderr,"duelo: GPU comprobada %s\n",g->adapter);
    }
    uint64_t device = clock_ns();
    size_t pixels = (size_t)o.width*o.height, bytes = 4*pixels*sizeof(float);
    float *scratch = malloc(bytes), *first = malloc(bytes);
    if (!scratch || !first) fail("sin memoria para los fotogramas");
    memset(scratch,0xff,bytes);
    memset(first,0xff,bytes);
    uint64_t ready = clock_ns();
    printf("phase=load load_ms=%.6f parse_ms=%.6f prepare_ms=%.6f device_ms=%.6f buffers_ms=%.6f\n",
           millis(ready-start),millis(parsed-start),millis(prepared-parsed),millis(device-prepared),millis(ready-device));
    printf("phase=config backend=%s width=%u height=%u spp=%u bounces=%u repeats=%u seed=%u tick=%u "
           "denoise_passes=%u meshes=%u triangles=%llu light_triangles=2 matte=%u metals=%u transmitting=%u\n",
           o.gpu?"wgpu":"cpu",o.width,o.height,o.spp,o.bounces,o.repeats,o.seed,o.seed%16777216u,
           o.passes,stage.meshes,(unsigned long long)stage.input.ni/3-2,stage.matte,stage.metals,stage.transmitting);
    free_stage(&stage);
    unsigned mismatches = 0;
    for (unsigned rep=0; rep<=o.repeats; rep++) {
        float *dest = rep==1 ? first : scratch;
        timing = (Timing){0};
        uint64_t before = clock_ns();
        error = pt_render(&sensor,o.width,o.height,NULL,dest);
        uint64_t total = clock_ns()-before;
        if (error) fail("pt_render rep=%u (%s)",rep,error);
        if (timing.dispatched!=o.gpu || (o.gpu && !timing.readbacks))
            fail("backend de trazado inesperado en repetición %u",rep);
        if (timing.filter_calls!=(unsigned)(o.passes!=0)) fail("cantidad de llamadas a pt_filter inesperada");
        if (o.gpu && !rep && !timing.wgsl_calls) fail("no se observó la creación del pipeline wgpu");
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
    uint64_t saving = clock_ns();
    save(&o,first);
    printf("phase=save save_ms=%.6f saved_rep=1\n",millis(clock_ns()-saving));
    free(scratch);
    free(first);
    return 0;
}
