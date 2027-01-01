# Security

## Reporting a problem

Please keep technical details, sample files and logs private. If GitHub shows
**Report a vulnerability** on [Retina’s security page](https://github.com/BenGFly/retina/security),
use that form. Otherwise, [open an issue](https://github.com/BenGFly/retina/issues/new)
asking @BenGFly for a private contact. Put only that request in the issue.

Once you have a private channel, include the commit or tag, OS, Blood version,
GPU and driver, what happened and the smallest steps that reproduce it. Remove
credentials, personal paths and private scene data first.

## Running Retina

Use trusted builds, scenes, shaders and native libraries. A scene written in
Blood runs as part of your program. Native code has the permissions of that
process. Run it as an ordinary user and keep untrusted directories out of the
library search path.

### Metal on macOS

Only use RTM1 snapshots and sidecars from the same trusted build. They contain
offsets that the host turns into GPU addresses. Validation does not make them
a safe interchange format. Keep the working directory private and never modify
snapshots during rendering.

The Metal loader opens compiled `.metallib` files from the library directory
passed to the host. Build them from trusted shader sources. Denoising also
loads native code through the system loader or Homebrew. If you override
`METAL_OIDN`, use an absolute path to a trusted OIDN 2 library.

## Blood scanner findings

### UNSAFE_CODE

Retina uses `std.Unsafe` to call native functions and read or write memory
through addresses. A `needs` clause declares that a function requires the
capability. A `provide` block grants it, including in examples, benchmarks
and tests that render a frame. A finding at a call site can therefore lead
to the same native operation as a finding inside the engine.

- The [Metal exporter](metal/exporta.blood), session and scene entry points
  use the same native buffers to serialize RTM1. The shared camera writer
  in [instante.blood](src/motor/instante.blood) writes the shutter endpoints.
  Check buffer sizes against both the shader layout and the Metal reader.
- [Native helpers](src/motor/nativo.blood) call function pointers and copy
  bytes between Blood slices and native buffers. [Vulkan](src/motor/gpu.blood)
  supplies driver entry points. The engine [maps buffers](src/motor/bufer.blood)
  and [reads uploaded frame data](src/motor/clave.blood) for cache keys.
- [Open Image Denoise](src/motor/limpia.blood) uses shared GPU memory. The
  driver and the denoiser must agree on the allocation, format and lifetime.
- The optional [CPU denoiser loader](src/motor/cpu/oidn.blood) and
  [CPU archive reader](src/motor/cpu/archivo.blood) call native OIDN symbols
  and host memory helpers, and scene entry points such as
  [`src/cortos/glb.blood`](src/cortos/glb.blood) provide `std.Unsafe` to run
  the renderer.
- The [C API](src/motor/c_api.blood) accepts buffers owned by its caller.
  Supply valid pointers for the stated lengths and keep them alive during the
  call. Keep mutable output buffers disjoint. Make one call at a time per
  engine, including when freeing it.

Review changes here for matching native signatures, sizes, alignment and
ownership. Keep allocations alive until the last GPU or host access finishes.
Blood cannot establish those properties for arbitrary native addresses.

### FFI_SELF

[The package manifest](package.blood) declares the native symbols. On Windows,
Retina uses Kernel32. On Linux and macOS, [a small adapter](src/motor/linux.c) supplies
the corresponding loader, memory, file locking and sleep functions. The
`@indirect` calls reach Vulkan and Open Image Denoise at run time. The
`retina_*` and `RETINA_*` names belong to the C interface.

These findings are intentional and remain visible. The manual [Blood scan](https://github.com/BenGFly/retina/actions/workflows/blood-scan.yml)
checks the selected branch or tag and attaches the full JSON report. Check the
commit, coverage and gate. A completed scan can still require manual review.
To reproduce a run, check out its commit in a clean directory and run
`blood-scanner scan . --format json` with version 0.20.1.
