// GNU ld --wrap only observes calls crossing translation units. Each call
// forwards the original arguments exactly once and returns the original result.
#include "duelo.h"
#include <time.h>

Timing timing;

uint64_t clock_ns(void) {
    struct timespec value;
    if (clock_gettime(CLOCK_MONOTONIC, &value) != 0) fail("clock_gettime");
    return (uint64_t)value.tv_sec * 1000000000 + (uint64_t)value.tv_nsec;
}

extern __typeof__(pt_filter) __real_pt_filter;
extern __typeof__(bs_wgsl) __real_bs_wgsl;
extern __typeof__(pt_gpu) __real_pt_gpu;
extern __typeof__(bs_read) __real_bs_read;

void __wrap_pt_filter(const Exposure *exp, V4 *tmp) {
    uint64_t t = clock_ns();
    __real_pt_filter(exp, tmp);
    timing.filter_ns += clock_ns() - t;
    timing.filter_calls++;
}

WGPUComputePipeline __wrap_bs_wgsl(Compute *device, const char *source, const char *entry) {
    uint64_t t = clock_ns();
    WGPUComputePipeline pipe = __real_bs_wgsl(device, source, entry);
    timing.wgsl_ns += clock_ns() - t;
    timing.wgsl_calls++;
    return pipe;
}

const char *__wrap_pt_gpu(Scene *scene, Exposure *exp, bool *active) {
    uint64_t t = clock_ns();
    const char *err = __real_pt_gpu(scene, exp, active);
    timing.gpu_ns += clock_ns() - t;
    timing.dispatched = *active;
    return err;
}

bool __wrap_bs_read(Compute *device, WGPUCommandEncoder enc, Storage from, Storage staging,
                    void *result, size_t n) {
    uint64_t t = clock_ns();
    bool ok = __real_bs_read(device, enc, from, staging, result, n);
    timing.submit_wait_read_ns += clock_ns() - t;
    timing.readbacks++;
    return ok;
}
