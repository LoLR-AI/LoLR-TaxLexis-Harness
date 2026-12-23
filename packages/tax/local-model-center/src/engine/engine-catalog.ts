/**
 * Engine catalog: inlined list of llama.cpp engine variants for matching
 * against the current platform. Each entry carries download metadata for
 * the Huawei OBS bucket so the Host can stream the zip with Range support.
 *
 * @module @deepseek-ai/dsh-local-model-center/engine-catalog
 */

/** One engine variant from the catalog. */
export interface EngineCatalogEntry {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly os: 'macos' | 'windows' | 'linux'
  readonly arch: 'x64' | 'arm64'
  readonly backend: string
  readonly fileName: string
  readonly downloadUrl: string
  readonly size: string
  readonly priority: number
  readonly recommended: boolean
  readonly backendDesc: string
  readonly binaries: { readonly server: string; readonly quantize?: string }
  readonly capabilities: readonly string[]
}

/** The full engine catalog. */
export interface EngineCatalog {
  readonly version: string
  readonly source: string
  readonly downloadBase: string
  readonly engines: readonly EngineCatalogEntry[]
}

/** Inline catalog data (kept in sync with bundled-engines/engine-catalog.json). */
const INLINE_CATALOG: EngineCatalog = {
  version: 'b13122',
  source: 'https://github.com/ggml-org/llama.cpp/releases/tag/b13122',
  downloadBase: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp',
  engines: [
    {
      id: 'macos-arm64',
      name: 'llama.cpp macOS Apple Silicon',
      description: '适用于 M1/M2/M3/M4 芯片的 Mac，自带 Metal GPU 加速',
      os: 'macos',
      arch: 'arm64',
      backend: 'metal',
      fileName: 'macos-arm64.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/macos-arm64.zip',
      size: '86 MB',
      priority: 100,
      recommended: true,
      backendDesc: 'Apple Metal 性能最佳，GPU+CPU 统一内存',
      binaries: { server: 'bin/llama-server', quantize: 'bin/llama-quantize' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用', 'Metal GPU 加速'],
    },
    {
      id: 'macos-x64',
      name: 'llama.cpp macOS Intel',
      description: '适用于 Intel 芯片的 Mac，纯 CPU 推理',
      os: 'macos',
      arch: 'x64',
      backend: 'cpu',
      fileName: 'macos-x64.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/macos-x64.zip',
      size: '30 MB',
      priority: 10,
      recommended: false,
      backendDesc: 'Intel Mac 无 Metal，仅 CPU 保底',
      binaries: { server: 'bin/llama-server', quantize: 'bin/llama-quantize' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用'],
    },
    {
      id: 'win-x64-cpu',
      name: 'llama.cpp Windows x64 CPU',
      description: '适用于 Windows x64 的通用 CPU 版本，无需 GPU',
      os: 'windows',
      arch: 'x64',
      backend: 'cpu',
      fileName: 'win-x64-cpu.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-x64-cpu.zip',
      size: '129 MB',
      priority: 10,
      recommended: false,
      backendDesc: '通用版本，所有 Windows x64 均可运行',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用'],
    },
    {
      id: 'win-x64-vulkan',
      name: 'llama.cpp Windows x64 Vulkan',
      description: '适用于 Windows x64 的 Vulkan GPU 加速版本，支持 NVIDIA/AMD/Intel 显卡',
      os: 'windows',
      arch: 'x64',
      backend: 'vulkan',
      fileName: 'win-x64-vulkan.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-x64-vulkan.zip',
      size: '106 MB',
      priority: 60,
      recommended: true,
      backendDesc: '通用 GPU 加速，支持 NVIDIA/AMD/Intel',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用', 'Vulkan GPU 加速'],
    },
    {
      id: 'win-arm64-cpu',
      name: 'llama.cpp Windows ARM64 CPU',
      description: '适用于 Windows ARM64 设备（如 Surface Pro X）的 CPU 版本',
      os: 'windows',
      arch: 'arm64',
      backend: 'cpu',
      fileName: 'win-arm64-cpu.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-arm64-cpu.zip',
      size: '30 MB',
      priority: 10,
      recommended: false,
      backendDesc: 'ARM64 Windows 专用',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用'],
    },
    {
      id: 'win-arm64-vulkan',
      name: 'llama.cpp Windows ARM64 Vulkan',
      description: '适用于 Windows ARM64 设备的 Vulkan GPU 加速版本',
      os: 'windows',
      arch: 'arm64',
      backend: 'vulkan',
      fileName: 'win-arm64-vulkan.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-arm64-vulkan.zip',
      size: '71 MB',
      priority: 40,
      recommended: false,
      backendDesc: 'ARM64 Windows + GPU 加速',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用', 'Vulkan GPU 加速'],
    },
    {
      id: 'win-x64-cuda12',
      name: 'llama.cpp Windows x64 CUDA 12',
      description: '适用于 Windows x64 + NVIDIA 显卡的 CUDA 12.4 加速版本',
      os: 'windows',
      arch: 'x64',
      backend: 'cuda12',
      fileName: 'win-x64-cuda12.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-x64-cuda12.zip',
      size: '137 MB',
      priority: 80,
      recommended: true,
      backendDesc: 'NVIDIA 显卡专用，驱动 ≥ 450',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用', 'CUDA GPU 加速'],
    },
    {
      id: 'win-x64-cuda13',
      name: 'llama.cpp Windows x64 CUDA 13',
      description: '适用于 Windows x64 + NVIDIA 显卡（新驱动）的 CUDA 13.5 加速版本',
      os: 'windows',
      arch: 'x64',
      backend: 'cuda13',
      fileName: 'win-x64-cuda13.zip',
      downloadUrl: 'https://orion-public.obs.cn-north-4.myhuaweicloud.com/llama-cpp/win-x64-cuda13.zip',
      size: '112 MB',
      priority: 85,
      recommended: false,
      backendDesc: 'NVIDIA 新驱动专用，驱动 ≥ 530',
      binaries: { server: 'bin/llama-server.exe', quantize: 'bin/llama-quantize.exe' },
      capabilities: ['server', 'GGUF', 'mmproj', '工具调用', 'CUDA GPU 加速'],
    },
  ],
}

/**
 * Get engines that match the current platform, sorted by priority with
 * backend-matched engines first.
 */
export function getEnginesForPlatform(
  os: 'macos' | 'windows' | 'linux',
  arch: 'x64' | 'arm64',
  availableBackends: readonly string[],
): EngineCatalogEntry[] {
  const matched = INLINE_CATALOG.engines.filter(e => e.os === os && e.arch === arch)
  matched.sort((a, b) => {
    const aMatched = availableBackends.includes(a.backend) ? 1 : 0
    const bMatched = availableBackends.includes(b.backend) ? 1 : 0
    if (aMatched !== bMatched) return bMatched - aMatched
    return b.priority - a.priority
  })
  return matched
}

/** Get the full catalog. */
export function getCatalog(): EngineCatalog {
  return INLINE_CATALOG
}
