# Third-party notices

## Cycles in Blender 5.3.1

Retina uses its own GLSL implementations of the following parts of Cycles. The notices below apply to those parts. Keep this file and both license texts with the source, and with any binary distribution that includes them.

### Apache License 2.0

Copyright 2011–2022 Blender Foundation.

- [Bump shadowing](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/kernel/closure/bsdf.h#L86-L140). Retina adapts the hemisphere check and the diffuse GGX shadow term to its local shading frame, in `sombra_relieve` and `evalua_capas` in [reflejo.glsl](shaders/reflejo.glsl).
- [Tangent normal strength](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/kernel/svm/tex_coord.h#L278-L287). Retina applies the normal strength rule in [texturas.glsl](shaders/materiales/texturas.glsl), using the current triangle and its UVs for the tangent frame.

The [Apache License 2.0](LICENSES/Apache-2.0.txt) applies to these upstream portions.

### BSD 3-Clause License

Copyright 2009–2010 Sony Pictures Imageworks Inc., et al. All Rights Reserved.

Copyright 2011–2022 Blender Foundation.

The [specular correction](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/kernel/closure/bsdf_util.h#L292-L376) comes from a Cycles header that credits Open Shading Language. Retina adapts the quadratic solution to GLSL in `normal_espejo` in [reflejo.glsl](shaders/reflejo.glsl), with a reduced discriminant, explicit degenerate cases and a separate frame for glossy sampling.

The color that light picks up when it bounces several times inside a rough metal follows `microfacet_ggx_preserve_energy`, from [bsdf_microfacet.h](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/kernel/closure/bsdf_microfacet.h), which is also adapted from Open Shading Language. Retina writes the formula in `capas` in [reflejo.glsl](shaders/reflejo.glsl).

The [BSD 3-Clause License](LICENSES/BSD-3-Clause.txt) applies to these upstream portions.
