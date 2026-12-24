// Genera src/motor/vk_const.blood a partir de las cabeceras oficiales de Vulkan.
// Uso: herramientas\constantes.ps1
#include <stdio.h>
#include <stddef.h>
#include <windows.h>
#define VK_USE_PLATFORM_WIN32_KHR
#define VK_NO_PROTOTYPES
#include <vulkan/vulkan.h>
#define C(n) printf("pub const %s: u32 = %llu\n", #n + 3, (unsigned long long)(n));
#define T(n) printf("pub const TAM_%s: u64 = %zu\n", #n + 2, sizeof(n));
int main(void) {
  printf("// Generado por herramientas/constantes.c con las cabeceras de Vulkan %d. No editar a mano.\nnamespace motor.vk\n\n", VK_HEADER_VERSION);
#define ST(n) printf("pub const ST_%s: u32 = %u\n", #n, (unsigned)VK_STRUCTURE_TYPE_##n);
  ST(APPLICATION_INFO) ST(INSTANCE_CREATE_INFO) ST(DEVICE_QUEUE_CREATE_INFO) ST(DEVICE_CREATE_INFO) ST(BUFFER_CREATE_INFO)
  ST(MEMORY_ALLOCATE_INFO) ST(MEMORY_ALLOCATE_FLAGS_INFO) ST(COMMAND_POOL_CREATE_INFO) ST(COMMAND_BUFFER_ALLOCATE_INFO)
  ST(COMMAND_BUFFER_BEGIN_INFO) ST(SUBMIT_INFO) ST(FENCE_CREATE_INFO) ST(SHADER_MODULE_CREATE_INFO) ST(PIPELINE_LAYOUT_CREATE_INFO)
  ST(PIPELINE_SHADER_STAGE_CREATE_INFO) ST(COMPUTE_PIPELINE_CREATE_INFO) ST(PIPELINE_CACHE_CREATE_INFO) ST(MEMORY_BARRIER) ST(BUFFER_DEVICE_ADDRESS_INFO)
  ST(ACCELERATION_STRUCTURE_CREATE_INFO_KHR) ST(ACCELERATION_STRUCTURE_BUILD_GEOMETRY_INFO_KHR) ST(ACCELERATION_STRUCTURE_GEOMETRY_KHR)
  ST(ACCELERATION_STRUCTURE_GEOMETRY_TRIANGLES_DATA_KHR) ST(ACCELERATION_STRUCTURE_GEOMETRY_INSTANCES_DATA_KHR)
  ST(ACCELERATION_STRUCTURE_BUILD_SIZES_INFO_KHR) ST(ACCELERATION_STRUCTURE_DEVICE_ADDRESS_INFO_KHR)
  ST(PHYSICAL_DEVICE_ACCELERATION_STRUCTURE_FEATURES_KHR) ST(PHYSICAL_DEVICE_RAY_QUERY_FEATURES_KHR)
  ST(PHYSICAL_DEVICE_VULKAN_1_2_FEATURES) ST(PHYSICAL_DEVICE_FEATURES_2) ST(PHYSICAL_DEVICE_PROPERTIES_2) ST(QUERY_POOL_CREATE_INFO)
  ST(EXTERNAL_MEMORY_BUFFER_CREATE_INFO) ST(EXPORT_MEMORY_ALLOCATE_INFO) ST(MEMORY_DEDICATED_ALLOCATE_INFO) ST(MEMORY_GET_WIN32_HANDLE_INFO_KHR)
  C(VK_API_VERSION_1_3)
  C(VK_BUFFER_USAGE_TRANSFER_SRC_BIT) C(VK_BUFFER_USAGE_TRANSFER_DST_BIT) C(VK_BUFFER_USAGE_STORAGE_BUFFER_BIT)
  C(VK_BUFFER_USAGE_SHADER_DEVICE_ADDRESS_BIT) C(VK_BUFFER_USAGE_ACCELERATION_STRUCTURE_BUILD_INPUT_READ_ONLY_BIT_KHR)
  C(VK_BUFFER_USAGE_ACCELERATION_STRUCTURE_STORAGE_BIT_KHR)
  C(VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) C(VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT) C(VK_MEMORY_PROPERTY_HOST_COHERENT_BIT) C(VK_MEMORY_PROPERTY_HOST_CACHED_BIT)
  C(VK_MEMORY_ALLOCATE_DEVICE_ADDRESS_BIT) C(VK_EXTERNAL_MEMORY_HANDLE_TYPE_OPAQUE_WIN32_BIT)
  C(VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT) C(VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT)
  C(VK_SHADER_STAGE_COMPUTE_BIT) C(VK_PIPELINE_BIND_POINT_COMPUTE) C(VK_QUEUE_COMPUTE_BIT) C(VK_QUEUE_GRAPHICS_BIT)
  C(VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT) C(VK_PIPELINE_STAGE_TRANSFER_BIT) C(VK_PIPELINE_STAGE_ACCELERATION_STRUCTURE_BUILD_BIT_KHR) C(VK_PIPELINE_STAGE_ALL_COMMANDS_BIT)
  C(VK_ACCESS_MEMORY_READ_BIT) C(VK_ACCESS_MEMORY_WRITE_BIT)
  C(VK_ACCELERATION_STRUCTURE_TYPE_TOP_LEVEL_KHR) C(VK_ACCELERATION_STRUCTURE_TYPE_BOTTOM_LEVEL_KHR)
  C(VK_BUILD_ACCELERATION_STRUCTURE_MODE_BUILD_KHR) C(VK_BUILD_ACCELERATION_STRUCTURE_MODE_UPDATE_KHR)
  C(VK_BUILD_ACCELERATION_STRUCTURE_ALLOW_UPDATE_BIT_KHR) C(VK_BUILD_ACCELERATION_STRUCTURE_PREFER_FAST_TRACE_BIT_KHR) C(VK_BUILD_ACCELERATION_STRUCTURE_PREFER_FAST_BUILD_BIT_KHR)
  C(VK_ACCELERATION_STRUCTURE_BUILD_TYPE_DEVICE_KHR) C(VK_GEOMETRY_TYPE_TRIANGLES_KHR) C(VK_GEOMETRY_TYPE_INSTANCES_KHR) C(VK_GEOMETRY_OPAQUE_BIT_KHR)
  C(VK_FORMAT_R32G32B32_SFLOAT) C(VK_INDEX_TYPE_UINT32) C(VK_QUERY_TYPE_TIMESTAMP)
  C(VK_GEOMETRY_INSTANCE_TRIANGLE_FACING_CULL_DISABLE_BIT_KHR)
  T(VkInstanceCreateInfo) T(VkDeviceCreateInfo) T(VkBufferCreateInfo) T(VkMemoryAllocateInfo) T(VkComputePipelineCreateInfo) T(VkPipelineCacheCreateInfo)
  T(VkAccelerationStructureBuildGeometryInfoKHR) T(VkAccelerationStructureGeometryKHR) T(VkAccelerationStructureBuildSizesInfoKHR)
  T(VkAccelerationStructureCreateInfoKHR) T(VkPhysicalDeviceVulkan12Features) T(VkPhysicalDeviceFeatures2) T(VkSubmitInfo) T(VkPhysicalDeviceProperties2) T(VkPhysicalDeviceMemoryProperties)
  printf("// Posiciones (en bytes) dentro de estructuras que devuelve el controlador\n");
#define O(s,f) printf("pub const POS_%s_%s: u64 = %zu\n", #s + 2, #f, offsetof(s,f));
  O(VkPhysicalDeviceVulkan12Features, bufferDeviceAddress) O(VkPhysicalDeviceVulkan12Features, scalarBlockLayout) O(VkPhysicalDeviceVulkan12Features, shaderInt8) O(VkPhysicalDeviceVulkan12Features, storageBuffer8BitAccess)
  printf("pub const POS_shaderInt64: u64 = %zu\n", offsetof(VkPhysicalDeviceFeatures2, features) + offsetof(VkPhysicalDeviceFeatures, shaderInt64));
  printf("pub const POS_driverVersion: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, driverVersion));
  printf("pub const POS_vendorID: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, vendorID));
  printf("pub const POS_deviceID: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, deviceID));
  printf("pub const POS_deviceName: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, deviceName));
  printf("pub const POS_pipelineCacheUUID: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, pipelineCacheUUID));
  printf("pub const POS_timestampPeriod: u64 = %zu\n", offsetof(VkPhysicalDeviceProperties2, properties) + offsetof(VkPhysicalDeviceProperties, limits) + offsetof(VkPhysicalDeviceLimits, timestampPeriod));
  return 0;
}
