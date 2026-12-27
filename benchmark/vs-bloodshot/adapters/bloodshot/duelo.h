#pragma once
#include "trace/transport.h"
#include "compute.h"
#include <stdio.h>

typedef struct {
    unsigned width, height, spp, bounces, repeats, passes, seed;
    const char *path, *prefix;
    bool gpu;
} Options;

typedef struct {
    Input input;
    float *vertices, *packet;
    uint32_t *indices, *spans;
    unsigned meshes, transmitting, metals, matte;
} Stage;

typedef struct {
    uint64_t wgsl_ns, filter_ns, gpu_ns, submit_wait_read_ns;
    unsigned wgsl_calls, filter_calls, readbacks;
    bool dispatched;
} Timing;

extern Timing timing;
uint64_t clock_ns(void);
static inline double millis(uint64_t ns) { return ns * 1.0e-6; }
[[noreturn]] void fail(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
void read_stage(Stage *stage, const Options *options);
void free_stage(Stage *stage);
