#include "rendererPlugin.h"
#include "renderDelegate.h"

#include "pxr/imaging/hd/rendererCreateArgs.h"
#include "pxr/imaging/hd/rendererPluginRegistry.h"

PXR_NAMESPACE_OPEN_SCOPE

TF_REGISTRY_FUNCTION(TfType)
{
    HdRendererPluginRegistry::Define<HdRetinaRendererPlugin>();
}

HdRenderDelegate *HdRetinaRendererPlugin::CreateRenderDelegate()
{
    return new HdRetinaRenderDelegate();
}

HdRenderDelegate *HdRetinaRendererPlugin::CreateRenderDelegate(HdRenderSettingsMap const &settingsMap)
{
    return new HdRetinaRenderDelegate(settingsMap);
}

void HdRetinaRendererPlugin::DeleteRenderDelegate(HdRenderDelegate *renderDelegate)
{
    delete renderDelegate;
}

bool HdRetinaRendererPlugin::IsSupported(HdRendererCreateArgs const &args, std::string *reasonWhyNot) const
{
    // The delegate opens Vulkan itself. It cannot guarantee a CPU-only device for this request.
    if (!args.gpuEnabled) {
        if (reasonWhyNot) {
            *reasonWhyNot = "Retina needs permission to use a Vulkan device";
        }
        return false;
    }
    // Whether the GPU can trace rays is only known when the engine opens it.
    return true;
}

PXR_NAMESPACE_CLOSE_SCOPE
