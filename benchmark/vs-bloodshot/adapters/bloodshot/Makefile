# Build in this directory. Sources, headers and embedded WGSL are read in place.
ROOT ?= $(abspath ..)
HOST := $(ROOT)/upstream/src/linux
WGPU_HOME ?= $(ROOT)/wgpu
CLANG ?= $(ROOT)/compilador/usr/bin/clang-20
export LD_LIBRARY_PATH := $(ROOT)/compilador/usr/lib/x86_64-linux-gnu:$(WGPU_HOME)/lib:$(LD_LIBRARY_PATH)
export TMPDIR := $(CURDIR)
CPPFLAGS := -I$(HOST) -isystem $(WGPU_HOME)/include -isystem headers/usr/include/x86_64-linux-gnu
CFLAGS := -std=c23 -O3 -Wall -Wextra -pthread -MMD -MP
LDFLAGS := -pthread -L$(WGPU_HOME)/lib -Wl,-rpath,'$$ORIGIN/../wgpu/lib' -Wl,--wrap=pt_filter,--wrap=bs_wgsl,--wrap=pt_gpu,--wrap=bs_read
LDLIBS := -lwgpu_native -l:libswscale.so.7 -l:libavcodec.so.60 -l:libavutil.so.58 -lpng -lm
SRC := $(wildcard $(HOST)/trace/*.c $(HOST)/trace/fire/*.c $(HOST)/trace/gpu/*.c) $(HOST)/compute.c $(HOST)/rows.c
OBJ := $(patsubst $(HOST)/%.c,obj/%.o,$(SRC))
ADAPTER := obj/duelo.o obj/scene_input.o obj/timing.o
.PHONY: all engine
all: duelo
engine: $(OBJ)
	@echo "engine_objects=$(words $(OBJ))"
duelo: $(OBJ) $(ADAPTER)
	$(CLANG) $(LDFLAGS) -o $@ $^ $(LDLIBS)

obj/%.o: $(HOST)/%.c Makefile
	@mkdir -p $(@D)
	$(CLANG) $(CPPFLAGS) $(CFLAGS) -c $< -o $@

obj/%.o: %.c Makefile
	@mkdir -p $(@D)
	$(CLANG) $(CPPFLAGS) $(CFLAGS) -Werror -c $< -o $@

-include $(OBJ:.o=.d) $(ADAPTER:.o=.d)
