#include "renderBuffer.h"

#include "pxr/base/gf/vec3f.h"
#include "pxr/base/gf/vec3i.h"
#include "pxr/base/gf/vec4f.h"

#include <algorithm>
#include <cmath>
#include <cstring>

PXR_NAMESPACE_OPEN_SCOPE

HdRetinaRenderBuffer::HdRetinaRenderBuffer(SdfPath const &id) : HdRenderBuffer(id)
{
}

bool HdRetinaRenderBuffer::Allocate(GfVec3i const &dimensions, HdFormat format, bool)
{
    _Deallocate();
    if (dimensions[2] != 1) {
        TF_WARN("hdRetina: render buffers are flat images; depth %d was asked for", dimensions[2]);
        return false;
    }
    const HdFormat component = HdGetComponentFormat(format);
    if (component != HdFormatFloat32 && component != HdFormatUNorm8 && component != HdFormatFloat16 && format != HdFormatInt32) {
        TF_WARN("hdRetina: render buffer format %d is not supported", int(format));
        return false;
    }
    _width = unsigned(std::max(dimensions[0], 0));
    _height = unsigned(std::max(dimensions[1], 0));
    _format = format;
    _data.assign(size_t(_width) * _height * HdDataSizeOfFormat(format), 0);
    return true;
}

void *HdRetinaRenderBuffer::Map()
{
    ++_mappers;
    return _data.data();
}

void HdRetinaRenderBuffer::Unmap()
{
    --_mappers;
}

void HdRetinaRenderBuffer::_Deallocate()
{
    _width = 0;
    _height = 0;
    _format = HdFormatInvalid;
    _writeId = 0;
    _data.clear();
    _data.shrink_to_fit();
    _converged.store(false);
}

namespace {

std::atomic<uint64_t> nextWriteId{0};

// IEEE half from float, round to nearest; enough for image data.
uint16_t ToHalf(float f)
{
    uint32_t x;
    std::memcpy(&x, &f, 4);
    const uint32_t sign = (x >> 16) & 0x8000u;
    const int exponent = int((x >> 23) & 0xff) - 127 + 15;
    uint32_t mantissa = x & 0x7fffffu;
    if (exponent <= 0) {
        if (exponent < -10) {
            return uint16_t(sign);
        }
        mantissa = (mantissa | 0x800000u) >> (1 - exponent);
        return uint16_t(sign | ((mantissa + 0x1000u) >> 13));
    }
    if (exponent >= 31) {
        return uint16_t(sign | 0x7c00u | (((x >> 23) & 0xff) == 0xff && mantissa ? 0x200u : 0u));
    }
    return uint16_t((sign | (uint32_t(exponent) << 10) | (mantissa >> 13)) + ((mantissa >> 12) & 1u));
}

inline void StorePixel(uint8_t *to, HdFormat component, int count, const float *from, int channels, float scale)
{
    for (int c = 0; c < count; ++c) {
        const float v = c < channels ? from[c] * scale : (c == 3 ? 1.0f : 0.0f);
        if (component == HdFormatFloat32) {
            std::memcpy(to + c * 4, &v, 4);
        } else if (component == HdFormatFloat16) {
            const uint16_t h = ToHalf(v);
            std::memcpy(to + c * 2, &h, 2);
        } else {
            to[c] = uint8_t(std::lround(std::clamp(v, 0.0f, 1.0f) * 255.0f));
        }
    }
}

} // namespace

void HdRetinaRenderBuffer::Clear(VtValue const &value)
{
    _writeId = 0;
    if (_data.empty()) {
        return;
    }
    // Convert one pixel exactly as Write does, including the clear colour's alpha.
    if (_format == HdFormatInt32) {
        const int32_t id = value.GetWithDefault(-1);
        std::memcpy(_data.data(), &id, sizeof(id));
    } else {
        GfVec4f pixel(0.0f);
        if (value.IsHolding<GfVec4f>()) {
            pixel = value.UncheckedGet<GfVec4f>();
        } else if (value.IsHolding<GfVec3f>()) {
            const GfVec3f &v = value.UncheckedGet<GfVec3f>();
            pixel = GfVec4f(v[0], v[1], v[2], 0.0f);
        } else {
            pixel[0] = value.GetWithDefault(1.0f);
        }
        StorePixel(_data.data(), HdGetComponentFormat(_format), int(HdGetComponentCount(_format)), &pixel[0], 4, 1.0f);
    }
    // Duplicate the filled prefix, without allocating a second image.
    for (size_t n = HdDataSizeOfFormat(_format); n < _data.size(); n *= 2) {
        std::memcpy(_data.data() + n, _data.data(), std::min(n, _data.size() - n));
    }
}

void HdRetinaRenderBuffer::Write(const float *topDown, unsigned int width, unsigned int height, int channels, float scale)
{
    if (width != _width || height != _height || _data.empty() || _format == HdFormatInt32) {
        return;
    }
    const HdFormat component = HdGetComponentFormat(_format);
    const int count = int(HdGetComponentCount(_format));
    const size_t pixel = HdDataSizeOfFormat(_format);
    for (unsigned int y = 0; y < height; ++y) {
        const float *from = topDown + size_t(height - 1 - y) * width * channels;
        uint8_t *to = _data.data() + size_t(y) * width * pixel;
        for (unsigned int x = 0; x < width; ++x, from += channels, to += pixel) {
            StorePixel(to, component, count, from, channels, scale);
        }
    }
    _writeId = ++nextWriteId;
}

void HdRetinaRenderBuffer::WriteInt(const int32_t *topDown, unsigned int width, unsigned int height)
{
    if (width != _width || height != _height || _data.empty() || _format != HdFormatInt32) {
        return;
    }
    for (unsigned int y = 0; y < height; ++y) {
        std::memcpy(_data.data() + size_t(y) * width * 4, topDown + size_t(height - 1 - y) * width, size_t(width) * 4);
    }
    _writeId = ++nextWriteId;
}

PXR_NAMESPACE_CLOSE_SCOPE
