// Renders a USD file through hdRetina without a window or OpenGL, and writes a PPM.
//
//   render_usd <stage> <out.ppm> [width height] [camera prim path]
//
// Without a camera path it uses the first camera of the stage or, if there is none, frames the stage.
// It goes through Hydra the way a host application does: plugin registry, render index, scene
// delegate, task, render pass. It exits non-zero if the image comes out empty, or if a pixel
// listed in <stage>.expect is off. Each line there is "u v r g b tolerance": a point of the image
// (u to the right, v down, both 0 to 1) and the sRGB colour, 0 to 1, that a 5x5 window around it must average.
// "prim u v /path" checks the first hit and "normal u v x y z" its geometric normal in stage space.
#include "pxr/base/gf/camera.h"
#include "pxr/base/gf/frustum.h"
#include "pxr/base/gf/range3d.h"
#include "pxr/base/tf/errorMark.h"
#include "pxr/base/tf/token.h"
#include "pxr/imaging/cameraUtil/framing.h"
#include "pxr/imaging/hd/camera.h"
#include "pxr/imaging/hd/engine.h"
#include "pxr/imaging/hd/renderBuffer.h"
#include "pxr/imaging/hd/renderDelegate.h"
#include "pxr/imaging/hd/renderIndex.h"
#include "pxr/imaging/hd/renderPass.h"
#include "pxr/imaging/hd/renderPassState.h"
#include "pxr/imaging/hd/pluginRenderDelegateUniqueHandle.h"
#include "pxr/imaging/hd/rendererPluginRegistry.h"
#include "pxr/imaging/hd/rprimCollection.h"
#include "pxr/imaging/hd/task.h"
#include "pxr/imaging/hd/tokens.h"
#include "pxr/usd/usd/attribute.h"
#include "pxr/usd/usd/prim.h"
#include "pxr/usd/usd/primRange.h"
#include "pxr/usd/usd/stage.h"
#include "pxr/usd/usdGeom/bboxCache.h"
#include "pxr/usd/usdGeom/camera.h"
#include "pxr/usd/usdGeom/metrics.h"
#include "pxr/usd/usdGeom/tokens.h"
#include "pxr/usd/usdGeom/xformCommonAPI.h"
#include "pxr/usdImaging/usdImaging/delegate.h"

#include <algorithm>
#include <charconv>
#include <chrono>
#include <cstring>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <vector>
#include <memory>
#include <string>

PXR_NAMESPACE_USING_DIRECTIVE

namespace {

class DrawTask final : public HdTask {
public:
    DrawTask(HdRenderPassSharedPtr const &pass, HdRenderPassStateSharedPtr const &state)
        : HdTask(SdfPath::EmptyPath()), _pass(pass), _state(state)
    {
    }
    void Sync(HdSceneDelegate *, HdTaskContext *, HdDirtyBits *dirtyBits) override
    {
        _pass->Sync();
        *dirtyBits = HdChangeTracker::Clean;
    }
    void Prepare(HdTaskContext *, HdRenderIndex *renderIndex) override { _state->Prepare(renderIndex->GetResourceRegistry()); }
    void Execute(HdTaskContext *) override { _pass->Execute(_state, GetRenderTags()); }
    const TfTokenVector &GetRenderTags() const override { return tags; }
    TfTokenVector tags = {HdRenderTagTokens->geometry};

private:
    HdRenderPassSharedPtr _pass;
    HdRenderPassStateSharedPtr _state;
};

/// A camera in the session layer that sees the whole stage from a three-quarter view.
SdfPath FrameStage(UsdStageRefPtr const &stage, double aspect)
{
    const bool zUp = UsdGeomGetStageUpAxis(stage) == UsdGeomTokens->z;
    UsdGeomBBoxCache boxes(UsdTimeCode::Default(), {UsdGeomTokens->default_, UsdGeomTokens->render});
    const GfRange3d box = boxes.ComputeWorldBound(stage->GetPseudoRoot()).ComputeAlignedRange();
    const GfVec3d centre = box.IsEmpty() ? GfVec3d(0.0) : box.GetMidpoint();
    const double radius = box.IsEmpty() ? 1.0 : std::max(box.GetSize().GetLength() * 0.5, 1e-6);
    GfCamera camera;
    camera.SetPerspectiveFromAspectRatioAndFieldOfView(float(aspect), 35.0f, GfCamera::FOVVertical);
    // Fit the bounding sphere on the shorter axis, even for a portrait frame.
    const double vertical = 35.0 * 0.5 * M_PI / 180.0;
    const double halfAngle = aspect < 1.0 ? std::atan(aspect * std::tan(vertical)) : vertical;
    const double distance = radius / std::sin(halfAngle) * 1.1;
    const GfVec3d direction = (zUp ? GfVec3d(0.6, -0.7, 0.4) : GfVec3d(0.6, 0.4, 0.7)).GetNormalized();
    GfMatrix4d view;
    view.SetLookAt(centre + direction * distance, centre, zUp ? GfVec3d(0.0, 0.0, 1.0) : GfVec3d(0.0, 1.0, 0.0));
    camera.SetTransform(view.GetInverse());
    camera.SetClippingRange(GfRange1f(float(distance * 0.01), float(distance * 10.0)));
    stage->SetEditTarget(stage->GetSessionLayer());
    const SdfPath path("/hdRetinaTestCamera");
    UsdGeomCamera::Define(stage, path).SetFromCamera(camera, UsdTimeCode::Default());
    return path;
}

// Optional regression for offset.usda. Reuse the same render pass and buffers, as an editor does.
// The camera looks straight down -Z at four single-face tiles, 1000 cm away. No sky is visible.
bool CheckUpdates(HdRenderDelegate *delegate, UsdImagingDelegate *scene, HdRenderPassSharedPtr const &pass,
                  HdRenderPassStateSharedPtr const &state, HdRenderIndex *index, HdEngine &engine, HdTaskSharedPtrVector &tasks)
{
    auto bindings = state->GetAovBindings();
    const int w = int(bindings.front().renderBuffer->GetWidth()), h = int(bindings.front().renderBuffer->GetHeight());
    const GfVec3i size(w, h, 1);
    auto make = [&](TfToken const &name) {
        const auto desc = delegate->GetDefaultAovDescriptor(name);
        HdRenderPassAovBinding b;
        b.aovName = name;
        b.clearValue = desc.clearValue;
        b.renderBuffer = static_cast<HdRenderBuffer *>(
            delegate->CreateBprim(HdPrimTypeTokens->renderBuffer, SdfPath("/test_" + name.GetString())));
        if (b.renderBuffer && !b.renderBuffer->Allocate(size, desc.format, false)) {
            delegate->DestroyBprim(b.renderBuffer);
            b.renderBuffer = nullptr;
        }
        return b;
    };
    bool ok = true;
    auto check = [&](bool test, const char *what) {
        std::printf("update %s: %s\n", what, test ? "ok" : "FAILED");
        ok &= test;
    };
    auto draw = [&](bool repeat = false) {
        for (int n = 0; n < 8; ++n) {
            if (repeat) {
                delegate->SetRenderSetting(TfToken("retina:passes"), VtValue(4));
            }
            engine.Execute(index, &tasks);
            if (pass->IsConverged()) {
                return std::all_of(bindings.begin(), bindings.end(), [](auto const &b) { return b.renderBuffer->IsConverged(); });
            }
        }
        return false;
    };
    // Two pixels from opposite tiles check clearing as well as row order.
    bool cleared = false;
    auto sample = [&](int x, int y, const char *tile) {
        const size_t i = size_t(h - 1 - y) * w + x;
        const bool hit = tile != nullptr;
        bool good = true;
        for (auto const &b : bindings) {
            const void *p = b.renderBuffer->Map();
            if (!p || !b.renderBuffer->IsMapped()) {
                good = false;
            } else if (b.aovName == HdAovTokens->color) {
                const float *c = static_cast<const float *>(p) + 4 * i;
                good &= !cleared ? c[0] + c[1] + c[2] > 0 && c[3] == 1 : GfVec4f(c) == GfVec4f(0.0f);
            } else if (b.aovName == HdAovTokens->normal) {
                const GfVec3f n(static_cast<const float *>(p) + 3 * i);
                good &= (n - GfVec3f(0, 0, hit ? 1 : 0)).GetLength() < 0.0001f;
            } else if (b.aovName == HdAovTokens->depth) {
                // near = 250, far = 100000, z = 1000 in the stage's centimetres.
                good &= std::abs(static_cast<const float *>(p)[i] - (hit ? 0.7518797f : 1.0f)) < 0.00001f;
            } else {
                const int id = static_cast<const int32_t *>(p)[i];
                if (b.aovName == HdAovTokens->primId && hit) {
                    good &= id >= 0 && index->GetRprimPathFromPrimId(id) == SdfPath(tile);
                } else {
                    good &= id == (hit ? 0 : -1);
                }
            }
            b.renderBuffer->Unmap();
            good &= !b.renderBuffer->IsMapped();
        }
        return good;
    };
    auto tiles = [&](const char *left, const char *right) {
        return sample(w / 8, h / 8, left) && sample(w * 3 / 4, h * 3 / 4, right);
    };
    const char *left = "/World/UpLeft", *right = "/World/DownRight";
    const auto original = bindings;
    // The old AOVs are still alive. All the replacements have the same size.
    bindings.clear();
    for (TfToken const &name : {HdAovTokens->color, HdAovTokens->depth, HdAovTokens->primId,
                               HdAovTokens->instanceId, HdAovTokens->elementId, HdAovTokens->normal}) {
        auto b = make(name);
        if (!b.renderBuffer) {
            check(false, "allocate");
            break;
        }
        bindings.push_back(b);
    }
    if (ok) {
        state->SetAovBindings(bindings);
        check(draw() && tiles(left, right), "rebind");
        HdRenderBuffer *color = bindings.front().renderBuffer;
        check(color->Allocate(size, color->GetFormat(), false) && draw() && tiles(left, right), "reallocate");
        check(draw(true) && tiles(left, right), "repeat setting");
        const auto all = pass->GetRprimCollection();
        auto one = all;
        one.SetRootPath(SdfPath(left));
        pass->SetRprimCollection(one);
        check(draw() && tiles(left, nullptr), "root path");
        one = all;
        one.SetExcludePaths({SdfPath(left)});
        pass->SetRprimCollection(one);
        check(draw() && tiles(nullptr, right), "exclude path");
        pass->SetRprimCollection(all);
        auto *task = static_cast<DrawTask *>(tasks.front().get());
        task->tags = {HdRenderTagTokens->guide};
        cleared = true;
        check(draw() && tiles(nullptr, nullptr), "render tags");
        task->tags = {HdRenderTagTokens->geometry};
        cleared = false;
        check(draw() && tiles(left, right), "restore tags");
        scene->SetRootVisibility(false);
        cleared = true;
        check(draw() && tiles(nullptr, nullptr), "empty scene");
        scene->SetRootVisibility(true);
        cleared = false;
        check(draw() && tiles(left, right), "restore");
        // A rejected request must clear all six buffers. Consume only the expected error.
        auto rejected = [&](const char *message) {
            TfErrorMark mark;
            cleared = true;
            const bool empty = draw() && tiles(nullptr, nullptr);
            size_t count = 0;
            const auto first = mark.GetBegin(&count);
            const bool expected = count == 1 && first->GetCommentary().find(message) != std::string::npos;
            if (expected) {
                mark.Clear();
            }
            cleared = false;
            return empty && expected;
        };
        CameraUtilFraming framing = state->GetFraming();
        framing.pixelAspectRatio = 2.0f;
        state->SetFraming(framing);
        check(rejected("requires square pixels"), "reject non-square pixels");
        framing.pixelAspectRatio = 1.0f;
        state->SetFraming(framing);
        check(draw() && tiles(left, right), "restore square pixels");

        // A host can resize its buffers one by one. Do not mix the old and new frames.
        HdRenderBuffer *depth = bindings[1].renderBuffer;
        check(depth->Allocate(GfVec3i(w + 1, h, 1), depth->GetFormat(), false) &&
              rejected("incompatible size or format for depth"), "reject mixed sizes");
        check(depth->Allocate(size, depth->GetFormat(), false) && draw() && tiles(left, right), "restore sizes");

        const TfToken bounces("retina:bounces");
        const int before = delegate->GetRenderSetting<int>(bounces, 6);
        delegate->SetRenderSetting(bounces, VtValue(1025)); // RETINA_MAX_BOUNCES + 1 in API v4.
        check(rejected("retina_configure failed"), "clear on rebuild error");
        delegate->SetRenderSetting(bounces, VtValue(before));
        check(draw() && tiles(left, right), "recover");
        state->SetAovBindings(original);
    }
    for (auto const &b : bindings) {
        delegate->DestroyBprim(b.renderBuffer);
    }
    return ok;
}
} // namespace

int main(int argc, char **argv)
{
    if (argc != 3 && argc != 5 && argc != 6) {
        std::fprintf(stderr, "usage: %s <stage> <out.ppm> [width height] [camera prim path]\n", argv[0]);
        return 2;
    }
    auto dimension = [](const char *s) {
        const char *end = s + std::strlen(s);
        int n = 0;
        const auto parsed = std::from_chars(s, end, n);
        return parsed.ec == std::errc{} && parsed.ptr == end ? n : 0;
    };
    const int width = argc > 4 ? dimension(argv[3]) : 320;
    const int height = argc > 4 ? dimension(argv[4]) : 180;
    if (width < 5 || height < 5) {
        std::fprintf(stderr, "the 5x5 checks need an image at least 5 pixels on each side\n");
        return 2;
    }
    UsdStageRefPtr stage = UsdStage::Open(argv[1]);
    if (!stage) {
        std::fprintf(stderr, "cannot open %s\n", argv[1]);
        return 1;
    }
    SdfPath cameraPath = argc > 5 ? SdfPath(argv[5]) : SdfPath();
    if (cameraPath.IsEmpty()) {
        for (UsdPrim const &prim : stage->Traverse()) {
            if (prim.IsA<UsdGeomCamera>()) {
                cameraPath = prim.GetPath();
                break;
            }
        }
    }
    if (cameraPath.IsEmpty()) {
        cameraPath = FrameStage(stage, double(width) / height);
    }

    HdRenderSettingsMap settings;
    settings[TfToken("retina:upAxis")] = VtValue(std::string(UsdGeomGetStageUpAxis(stage) == UsdGeomTokens->z ? "Z" : "Y"));
    settings[TfToken("retina:metersPerUnit")] = VtValue(UsdGeomGetStageMetersPerUnit(stage));
    if (const char *pole = std::getenv("HDRETINA_TEST_DOME_POLE")) {
        settings[TfToken("retina:domePole")] = VtValue(std::string(pole));
    }
    if (const char *tracer = std::getenv("HDRETINA_TEST_TRACER")) {
        settings[TfToken("retina:tracer")] = VtValue(std::string(tracer));
    }
    if (const char *exact = std::getenv("HDRETINA_TEST_EXACT")) {
        settings[TfToken("retina:exact")] = VtValue(std::atoi(exact) != 0);
    }
    if (const char *passes = std::getenv("HDRETINA_TEST_PASSES")) {
        settings[TfToken("retina:passes")] = VtValue(std::atoi(passes));
    }
    auto delegate = HdRendererPluginRegistry::GetInstance().CreateRenderDelegate(TfToken("HdRetinaRendererPlugin"), settings);
    if (!delegate) {
        std::fprintf(stderr, "cannot create hdRetina: check PXR_PLUGINPATH_NAME and the installed libraries\n");
        return 1;
    }
    HdRenderDelegate *renderDelegate = delegate.Get();
    int failed = 1;
    {
        std::unique_ptr<HdRenderIndex> index(HdRenderIndex::New(renderDelegate, HdDriverVector()));
        auto sceneDelegate = std::make_unique<UsdImagingDelegate>(index.get(), SdfPath::AbsoluteRootPath());
        sceneDelegate->Populate(stage->GetPseudoRoot());
        sceneDelegate->SetTime(UsdTimeCode::Default());

        const HdCamera *camera = static_cast<const HdCamera *>(index->GetSprim(HdPrimTypeTokens->camera, cameraPath));
        if (!camera) {
            std::fprintf(stderr, "no camera at %s\n", cameraPath.GetText());
            return 1;
        }
        auto destroy = [renderDelegate](HdRenderBuffer *p) { renderDelegate->DestroyBprim(p); };
        auto buffer = [&](const char *path, HdFormat format) {
            std::unique_ptr<HdRenderBuffer, decltype(destroy)> b(static_cast<HdRenderBuffer *>(
                renderDelegate->CreateBprim(HdPrimTypeTokens->renderBuffer, SdfPath(path))), destroy);
            if (b && !b->Allocate(GfVec3i(width, height, 1), format, false)) {
                b.reset();
            }
            return b;
        };
        auto color = buffer("/colorBuffer", HdFormatFloat32Vec4);
        auto depth = buffer("/depthBuffer", HdFormatFloat32);
        auto primId = buffer("/primIdBuffer", HdFormatInt32);
        auto normal = buffer("/normalBuffer", HdFormatFloat32Vec3);
        if (!color || !depth || !primId || !normal) {
            std::fprintf(stderr, "cannot allocate render buffers\n");
            return 1;
        }
        HdRenderPassSharedPtr pass =
            renderDelegate->CreateRenderPass(index.get(), HdRprimCollection(HdTokens->geometry, HdReprSelector(HdReprTokens->smoothHull)));
        HdRenderPassStateSharedPtr state = renderDelegate->CreateRenderPassState();
        HdRenderPassAovBinding binding, depthBinding, primIdBinding, normalBinding;
        binding.aovName = HdAovTokens->color;
        binding.renderBuffer = color.get();
        depthBinding.aovName = HdAovTokens->depth;
        depthBinding.renderBuffer = depth.get();
        primIdBinding.aovName = HdAovTokens->primId;
        primIdBinding.renderBuffer = primId.get();
        normalBinding.aovName = HdAovTokens->normal;
        normalBinding.renderBuffer = normal.get();
        state->SetAovBindings({binding, depthBinding, primIdBinding, normalBinding});
        state->SetCamera(camera);
        state->SetFraming(CameraUtilFraming(GfRect2i(GfVec2i(0, 0), width, height)));
        state->SetOverrideWindowPolicy(CameraUtilFit);

        HdEngine engine;
        HdTaskSharedPtrVector tasks = {std::make_shared<DrawTask>(pass, state)};
        int passes = 0;
        // The first pass also syncs the scene and builds the engine, so it is timed apart.
        const auto begun = std::chrono::steady_clock::now();
        auto first = begun;
        do {
            engine.Execute(index.get(), &tasks);
            if (++passes == 1) {
                first = std::chrono::steady_clock::now();
            }
        } while (!pass->IsConverged() && passes < 100000);
        const auto done = std::chrono::steady_clock::now();
        std::printf("timing: first render (sync, build, 1 pass) %.2f s, %d more renders %.2f s\n",
                    std::chrono::duration<double>(first - begun).count(), passes - 1,
                    std::chrono::duration<double>(done - first).count());
        if (const char *linear = std::getenv("HDRETINA_TEST_PFM")) {
            // Linear light, as the colour buffer holds it: PFM rows run bottom-up, like the buffer.
            if (FILE *pfm = std::fopen(linear, "wb")) {
                std::fprintf(pfm, "PF\n%d %d\n-1.0\n", width, height);
                const float *raw = static_cast<const float *>(color->Map());
                for (size_t i = 0; i < size_t(width) * height; ++i) {
                    std::fwrite(raw + i * 4, sizeof(float), 3, pfm);
                }
                color->Unmap();
                const bool bad = std::ferror(pfm) != 0;
                if (std::fclose(pfm) != 0 || bad) {
                    std::fprintf(stderr, "could not write %s\n", linear);
                    return 1;
                }
            } else {
                std::perror(linear);
                return 1;
            }
        }

        const float *pixels = static_cast<const float *>(color->Map());
        FILE *f = std::fopen(argv[2], "wb");
        if (!f) {
            color->Unmap();
            std::perror(argv[2]);
            return 1;
        }
        std::fprintf(f, "P6\n%d %d\n255\n", width, height);
        std::vector<float> srgb(size_t(width) * height * 3);
        double sum = 0.0;
        for (int y = height - 1; y >= 0; --y) {
            for (int x = 0; x < width; ++x) {
                const float *p = pixels + (size_t(y) * width + x) * 4;
                unsigned char rgb[3];
                for (int c = 0; c < 3; ++c) {
                    sum += p[c];
                    // Plain sRGB curve: the buffer is linear light.
                    const float v = std::clamp(p[c], 0.0f, 1.0f);
                    const float s = v <= 0.0031308f ? v * 12.92f : 1.055f * std::pow(v, 1.0f / 2.4f) - 0.055f;
                    rgb[c] = static_cast<unsigned char>(std::lround(s * 255.0f));
                    srgb[(size_t(height - 1 - y) * width + x) * 3 + c] = s;
                }
                std::fwrite(rgb, 1, 3, f);
            }
        }
        color->Unmap();
        const bool bad = std::ferror(f) != 0;
        if (std::fclose(f) != 0 || bad) {
            std::fprintf(stderr, "could not write %s\n", argv[2]);
            return 1;
        }
        const double mean = sum / (double(width) * height * 3);
        std::printf("%dx%d, %d renders, mean linear light %.4f\n", width, height, passes, mean);
        failed = pass->IsConverged() && std::isfinite(mean) && mean > 0.0 ? 0 : 1;

        // All test stages place hits strictly between the clipping planes. Arbitrary stages
        // may also have hits right on a plane or beyond far, where the depth saturates.
        std::ifstream expect(std::string(argv[1]) + ".expect");
        const bool fixture = expect.is_open();
        const float *normals = static_cast<const float *>(normal->Map());
        const float *z = static_cast<const float *>(depth->Map());
        const int32_t *ids = static_cast<const int32_t *>(primId->Map());
        size_t seen = 0, wrong = 0;
        for (size_t i = 0; i < size_t(width) * height; ++i) {
            const bool hit = ids[i] >= 0;
            seen += hit;
            const bool valid = fixture ? z[i] > 0.0f && z[i] < 1.0f : z[i] >= 0.0f && z[i] <= 1.0f;
            wrong += hit ? !valid : z[i] != 1.0f;
        }
        auto primAt = [&](double u, double v) {
            const int x = std::clamp(int(u * width), 0, width - 1), y = std::clamp(int(v * height), 0, height - 1);
            const int32_t id = ids[size_t(height - 1 - y) * width + x];
            return id >= 0 ? index->GetRprimPathFromPrimId(id) : SdfPath();
        };
        std::printf("%zu pixels see a prim, %zu with a depth that does not fit; centre: %s\n", seen, wrong,
                    primAt(0.5, 0.5).GetText());
        if (seen == 0 || wrong != 0) {
            failed = 1;
        }

        std::string line;
        int checked = 0;
        while (std::getline(expect, line)) {
            std::istringstream in(line);
            double u, v, want[3], tolerance;
            auto inFrame = [&]() { return u >= 0.0 && u <= 1.0 && v >= 0.0 && v <= 1.0; };
            if (line.rfind("normal ", 0) == 0) {
                std::string word;
                GfVec3f n;
                if (!(in >> word >> u >> v >> n[0] >> n[1] >> n[2]) || !inFrame()) {
                    failed = 1;
                    continue;
                }
                ++checked;
                const int x = std::clamp(int(u * width), 0, width - 1), y = std::clamp(int(v * height), 0, height - 1);
                const GfVec3f got(normals + (size_t(height - 1 - y) * width + x) * 3);
                if (!((got - n).GetLength() < 0.0001f)) {
                    std::fprintf(stderr, "normal at (%.2f, %.2f): wanted %g %g %g, got %g %g %g\n", u, v,
                                 n[0], n[1], n[2], got[0], got[1], got[2]);
                    failed = 1;
                }
                continue;
            }
            // "prim u v /path": the prim that must be under that point ("-" for none).
            if (line.rfind("prim ", 0) == 0) {
                std::string word, path;
                if ((in >> word >> u >> v >> path) && inFrame()) {
                    ++checked;
                    const SdfPath got = primAt(u, v);
                    if (got != (path == "-" ? SdfPath() : SdfPath(path))) {
                        std::fprintf(stderr, "prim at (%.2f, %.2f): wanted %s, got %s\n", u, v, path.c_str(), got.GetText());
                        failed = 1;
                    }
                } else {
                    failed = 1;
                }
                continue;
            }
            in >> std::ws;
            if (in.eof() || in.peek() == '#') {
                continue;
            }
            if (!(in >> u >> v >> want[0] >> want[1] >> want[2] >> tolerance) || !inFrame() || !(tolerance >= 0.0 && tolerance <= 1.0)) {
                std::fprintf(stderr, "bad expectation: %s\n", line.c_str());
                failed = 1;
                continue;
            }
            const int cx = std::clamp(int(u * width), 2, width - 3), cy = std::clamp(int(v * height), 2, height - 3);
            double got[3] = {0.0, 0.0, 0.0};
            for (int dy = -2; dy <= 2; ++dy) {
                for (int dx = -2; dx <= 2; ++dx) {
                    for (int c = 0; c < 3; ++c) {
                        got[c] += srgb[(size_t(cy + dy) * width + cx + dx) * 3 + c] / 25.0;
                    }
                }
            }
            ++checked;
            for (int c = 0; c < 3; ++c) {
                if (std::abs(got[c] - want[c]) > tolerance) {
                    std::fprintf(stderr, "pixel (%.2f, %.2f): wanted %.2f %.2f %.2f, got %.2f %.2f %.2f\n", u, v, want[0], want[1],
                                 want[2], got[0], got[1], got[2]);
                    failed = 1;
                    break;
                }
            }
        }
        depth->Unmap();
        primId->Unmap();
        normal->Unmap();
        if (checked > 0) {
            std::printf("%d pixels checked: %s\n", checked, failed ? "FAILED" : "ok");
        } else if (fixture) {
            std::fprintf(stderr, "empty expectation file for %s\n", argv[1]);
            failed = 1;
        }
        if (std::getenv("HDRETINA_TEST_REUSE")) {
            failed |= !CheckUpdates(renderDelegate, sceneDelegate.get(), pass, state, index.get(), engine, tasks);
        }
        if (std::getenv("HDRETINA_TEST_UV")) {
            // panel.usda has a mirrored mask in st0. Only the material reader changes.
            stage->SetEditTarget(stage->GetSessionLayer());
            const auto reader = stage->GetAttributeAtPath(SdfPath("/Mat/St.inputs:varname"));
            for (std::string const &uv : {std::string("st0"), std::string("st")}) {
                if (!reader || !reader.Set(uv)) {
                    failed = 1;
                    break;
                }
                sceneDelegate->ApplyPendingUpdates();
                for (int n = 0; n < 8; ++n) {
                    engine.Execute(index.get(), &tasks);
                    if (pass->IsConverged()) {
                        break;
                    }
                }
                const float *data = static_cast<const float *>(color->Map());
                const float left = data[4 * (size_t(height / 2) * width + width / 4)];
                const float right = data[4 * (size_t(height / 2) * width + 3 * width / 4)];
                color->Unmap();
                const bool ok = pass->IsConverged() && (uv == "st0" ? left < 0.01f && right > 3.9f
                                                                       : left > 3.9f && right < 0.01f);
                std::printf("update UV %s: %s (%g, %g)\n", uv.c_str(), ok ? "ok" : "FAILED", left, right);
                failed |= !ok;
            }
        }
    }
    return failed;
}
