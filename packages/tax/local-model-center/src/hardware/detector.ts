/**
 * Hardware detector: collects real CPU, memory, GPU, and disk information
 * for the current machine using Node.js built-in APIs and platform-specific
 * shell commands. Also detects the inference engine variant that matches
 * the host platform for llama.cpp backend selection.
 *
 * Platform coverage:
 * - macOS: `sysctl`, `system_profiler`, `df`
 * - Linux: `/proc/cpuinfo`, `/proc/meminfo`, `lspci`, `df`
 * - Windows: `wmic` (or PowerShell `Get-CimInstance`)
 *
 * @module @deepseek-ai/dsh-local-model-center/hardware-detector
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { platform, arch, release, cpus, totalmem } from 'node:os'
import { statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import type { HardwareInfo, EngineConfig, DetectedPlatform } from '../core/types.ts'

const execFileAsync = promisify(execFile)

/** Maximum shell command timeout (ms). */
const CMD_TIMEOUT_MS = 10_000

/**
 * Run a shell command and return its stdout, or empty string on failure.
 * @param cmd - the executable name.
 * @param args - arguments to pass.
 * @returns trimmed stdout, or empty string if the command fails.
 */
async function run(cmd: string, args: readonly string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, args as string[], { timeout: CMD_TIMEOUT_MS, maxBuffer: 1024 * 1024 })
    return stdout.replace(/^\uFEFF/, '').trim()
  } catch {
    return ''
  }
}

/**
 * PowerShell timeout (ms). The first `powershell.exe` invocation on a
 * machine pays a cold-start cost (process startup + WMI/CIM provider
 * initialization) that can exceed the default command timeout on slow or
 * low-memory hosts, so PowerShell gets a more generous budget.
 */
const PS_TIMEOUT_MS = 30_000

/**
 * Run a Windows PowerShell script and return its stdout as UTF-8.
 *
 * Windows PowerShell 5.1 pipes stdout using the console OEM code page
 * (e.g. CP936 on Chinese Windows), which Node decodes as UTF-8 — producing
 * mojibake for localized hardware names. Forcing
 * `[Console]::OutputEncoding` to UTF-8 inside the script makes the pipe
 * encoding deterministic regardless of the system locale.
 * @param script - the PowerShell command text to execute.
 * @returns trimmed UTF-8 stdout, or empty string if the command fails.
 */
async function runPowerShell(script: string): Promise<string> {
  const prefixed = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; ${script}`
  try {
    const { stdout } = await execFileAsync(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', prefixed],
      { timeout: PS_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
    )
    return stdout.replace(/^\uFEFF/, '').trim()
  } catch {
    return ''
  }
}

/** Format bytes as a human-readable size string. */
function formatBytes(bytes: number): string {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  return `${bytes} B`
}

/** The current platform identifier. */
type Platform = 'macos' | 'windows' | 'linux'

/** Detect the current platform. */
function detectPlatform(): Platform {
  const p = platform()
  if (p === 'darwin') return 'macos'
  if (p === 'win32') return 'windows'
  return 'linux'
}

/** Detect the CPU architecture. */
function detectArch(): 'x64' | 'arm64' {
  const a = arch()
  return a === 'arm64' ? 'arm64' : 'x64'
}

// ── macOS detection ──

/** Detect CPU info on macOS via `sysctl`. */
async function detectMacCpu(): Promise<{ name: string; cores: string; arch: string; freq: string }> {
  const isArm = arch() === 'arm64'
  const [brand, logicalCores, physicalCores, freqMhz] = await Promise.all([
    run('sysctl', ['-n', 'machdep.cpu.brand_string']),
    run('sysctl', ['-n', 'hw.ncpu']),
    run('sysctl', ['-n', 'hw.physicalcpu']),
    // hw.cpufrequency exists on Intel Macs but not on Apple Silicon
    run('sysctl', ['-n', 'hw.cpufrequency']),
  ])
  const name = brand || 'Unknown CPU'
  // Show physical cores (more useful than logical); fall back to logical
  const coreNum = physicalCores || logicalCores
  const cores = coreNum ? `${coreNum} 核` : 'unknown'
  const cpuArch = isArm ? 'ARM64' : 'x86_64'
  // Intel Macs expose hw.cpufrequency in Hz; Apple Silicon does not
  let freq = 'unknown'
  if (freqMhz) {
    freq = `${(Number.parseInt(freqMhz, 10) / 1e9).toFixed(2)} GHz`
  } else {
    // Apple Silicon: extract frequency from brand string (e.g. "Apple M3 Pro @ 4.05GHz")
    const freqMatch = name.match(/@?\s*([\d.]+)\s*GHz/i)
    if (freqMatch) freq = `${freqMatch[1]} GHz`
  }
  return { name, cores, arch: cpuArch, freq }
}

/** Detect memory info on macOS via `sysctl` and `system_profiler`. */
async function detectMacMemory(): Promise<{ total: string; type: string; bandwidth: string }> {
  const memSize = await run('sysctl', ['-n', 'hw.memsize'])
  const total = memSize ? formatBytes(Number.parseInt(memSize, 10)) : 'unknown'
  // On Apple Silicon, memory is unified — no DIMM info available
  if (arch() === 'arm64') {
    return { total, type: '统一内存', bandwidth: '与 GPU 共享' }
  }
  // Intel Macs: parse DIMM info from system_profiler JSON
  let memType = 'unknown'
  let bandwidth = 'unknown'
  try {
    const profiler = await run('system_profiler', ['SPMemoryDataType', '-json'])
    const parsed = JSON.parse(profiler) as {
      SPMemoryDataType?: readonly {
        _items?: readonly { dimm_type?: string; dimm_speed?: string }[]
      }[]
    }
    const items = parsed.SPMemoryDataType?.[0]?._items
    const firstDimm = items?.find(item => item.dimm_type && item.dimm_type !== 'empty')
    if (firstDimm) {
      memType = firstDimm.dimm_type ?? 'unknown'
      bandwidth = firstDimm.dimm_speed ?? 'unknown'
    }
  } catch {
    // system_profiler failed; fall back to defaults
  }
  return { total, type: memType, bandwidth }
}

/** Detect GPU info on macOS via `system_profiler`. */
async function detectMacGpu(): Promise<{ name: string; cores: string; api: string }> {
  try {
    const profiler = await run('system_profiler', ['SPDisplaysDataType', '-json'])
    const parsed = JSON.parse(profiler) as {
      SPDisplaysDataType?: readonly {
        '_name'?: string
        'sppci_model'?: string
        'spdisplays_vendor'?: string
        'sppci_cores'?: string
        'spdisplays_mtlgpufamilysupport'?: string
        'spdisplays_metal'?: string
      }[]
    }
    const gpus = parsed.SPDisplaysDataType ?? []
    // Prefer discrete GPU (AMD/NVIDIA) over integrated (Intel)
    const preferred = gpus.find(g =>
      (g['spdisplays_vendor'] ?? g['_name'] ?? '').toLowerCase().includes('amd') ||
      (g['spdisplays_vendor'] ?? g['_name'] ?? '').toLowerCase().includes('nvidia') ||
      (g['spdisplays_vendor'] ?? g['_name'] ?? '').toLowerCase().includes('radeon'),
    ) ?? gpus[0]
    // On Apple Silicon, sppci_model may be absent; use vendor or _name
    const name = preferred?.['sppci_model'] ??
      preferred?.['spdisplays_vendor'] ??
      preferred?.['_name'] ??
      'Apple GPU'
    const cores = preferred?.['sppci_cores'] ? `${preferred['sppci_cores']} 核` : 'unknown'
    const api = preferred?.['spdisplays_mtlgpufamilysupport'] ??
      preferred?.['spdisplays_metal'] ??
      'Metal'
    return { name, cores, api }
  } catch {
    return { name: 'Apple GPU', cores: 'unknown', api: 'Metal' }
  }
}

/** Detect disk info on macOS via `df`. */
async function detectMacDisk(): Promise<{ total: string; used: string; available: string }> {
  return detectDiskPosix()
}

/** Detect the macOS device model name from `hw.model` or `system_profiler`. */
async function detectMacDeviceName(): Promise<string> {
  // On Apple Silicon, hw.model may be absent; use system_profiler as fallback
  const model = await run('sysctl', ['-n', 'hw.model'])
  if (model) {
    // Map common model identifiers to readable names
    if (model.startsWith('MacBookPro')) return 'MacBook Pro'
    if (model.startsWith('MacBookAir')) return 'MacBook Air'
    if (model.startsWith('Macmini')) return 'Mac mini'
    if (model.startsWith('MacStudio')) return 'Mac Studio'
    if (model.startsWith('iMac')) return 'iMac'
    if (model.startsWith('MacPro')) return 'Mac Pro'
  }
  // Fallback: system_profiler SPHardwareDataType has a model_name field
  try {
    const profiler = await run('system_profiler', ['SPHardwareDataType', '-json'])
    const parsed = JSON.parse(profiler) as {
      SPHardwareDataType?: readonly { 'model_name'?: string }[]
    }
    const name = parsed.SPHardwareDataType?.[0]?.['model_name']
    if (name) return name
  } catch {
    // ignore
  }
  return 'Mac'
}

// ── Linux detection ──

/** Detect CPU info on Linux via `/proc/cpuinfo`. */
async function detectLinuxCpu(): Promise<{ name: string; cores: string; arch: string; freq: string }> {
  const cpuinfo = await run('cat', ['/proc/cpuinfo'])
  const nameMatch = cpuinfo.match(/model name\s*:\s*(.+)/)
  const coresMatch = cpuinfo.match(/siblings\s*:\s*(\d+)/) ?? cpuinfo.match(/processor\s*:\s*(\d+)/g)
  const freqMatch = cpuinfo.match(/cpu MHz\s*:\s*([\d.]+)/)
  const name = nameMatch?.[1]?.trim() ?? 'Unknown CPU'
  const cores = coresMatch ? `${coresMatch[1] ?? coresMatch.length} 核` : 'unknown'
  const cpuArch = arch() === 'arm64' ? 'ARM64' : 'x86_64'
  const freq = freqMatch?.[1] ? `${Number.parseFloat(freqMatch[1]).toFixed(2)} GHz` : 'unknown'
  return { name, cores, arch: cpuArch, freq }
}

/** Detect memory info on Linux via `/proc/meminfo`. */
async function detectLinuxMemory(): Promise<{ total: string; type: string; bandwidth: string }> {
  const meminfo = await run('cat', ['/proc/meminfo'])
  const totalMatch = meminfo.match(/MemTotal:\s*(\d+)\s*kB/)
  const total = totalMatch?.[1] ? formatBytes(Number.parseInt(totalMatch[1], 10) * 1024) : 'unknown'
  // Detect memory type (best-effort via dmidecode, may need root)
  let memType = 'DDR4'
  let bandwidth = 'unknown'
  try {
    const dmi = await run('dmidecode', ['-t', 'memory'])
    const typeMatch = dmi.match(/Type:\s*(\S+)/)
    const speedMatch = dmi.match(/Speed:\s*(\S+)/)
    if (typeMatch?.[1]) memType = typeMatch[1]
    if (speedMatch?.[1]) bandwidth = speedMatch[1]
  } catch {
    // dmidecode requires root; fall back to defaults
  }
  return { total, type: memType, bandwidth }
}

/** Detect GPU info on Linux via `lspci`. */
async function detectLinuxGpu(): Promise<{ name: string; cores: string; api: string }> {
  const lspci = await run('lspci', [])
  if (!lspci) return { name: 'unknown', cores: 'unknown', api: 'unknown' }
  // Find VGA/3D controller lines
  const gpuLine = lspci.split('\n').find(line =>
    line.toLowerCase().includes('vga compatible controller') ||
    line.toLowerCase().includes('3d controller') ||
    line.toLowerCase().includes('display controller'),
  )
  if (!gpuLine) return { name: 'unknown', cores: 'unknown', api: 'unknown' }
  // Extract the name after the last ': '
  const name = gpuLine.split(': ').slice(-1)[0]?.trim() ?? 'unknown'
  // Detect API from name
  const api = name.toLowerCase().includes('nvidia') ? 'CUDA'
    : name.toLowerCase().includes('amd') || name.toLowerCase().includes('radeon') ? 'ROCm/Vulkan'
      : 'Vulkan/OpenCL'
  return { name, cores: 'unknown', api }
}

/** Detect disk info on Linux via `df`. */
async function detectLinuxDisk(): Promise<{ total: string; used: string; available: string }> {
  return detectDiskPosix()
}

// ── Windows detection ──

/** Detect CPU info on Windows via PowerShell, with a Node `os.cpus()` fallback. */
async function detectWindowsCpu(): Promise<{ name: string; cores: string; arch: string; freq: string }> {
  const cpuArch = arch() === 'arm64' ? 'ARM64' : 'x86_64'
  // Node built-in fallback: always available, immune to PowerShell
  // cold-start timeouts and code-page issues.
  const nodeCpus = cpus()
  const fallback = {
    name: nodeCpus[0]?.model.trim() ?? 'Unknown CPU',
    cores: nodeCpus.length > 0 ? `${nodeCpus.length} 核` : 'unknown',
    arch: cpuArch,
    freq: nodeCpus[0]?.speed ? `${(nodeCpus[0].speed / 1000).toFixed(2)} GHz` : 'unknown',
  }
  const output = await runPowerShell(
    'Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,MaxClockSpeed | ConvertTo-Json',
  )
  if (!output) return fallback
  try {
    const parsed = JSON.parse(output) as
      | { Name?: string; NumberOfCores?: number; MaxClockSpeed?: number }
      | readonly { Name?: string; NumberOfCores?: number; MaxClockSpeed?: number }[]
    // Multi-socket machines return an array; sum physical cores across sockets.
    const items = Array.isArray(parsed) ? parsed : [parsed]
    const first = items[0]
    if (!first) return fallback
    const name = first.Name?.trim() || fallback.name
    const physicalCores = items.reduce((sum, item) => sum + (item.NumberOfCores ?? 0), 0)
    const cores = physicalCores > 0 ? `${physicalCores} 核` : fallback.cores
    const freq = first.MaxClockSpeed ? `${(first.MaxClockSpeed / 1000).toFixed(2)} GHz` : fallback.freq
    return { name, cores, arch: cpuArch, freq }
  } catch {
    return fallback
  }
}

/** Detect memory info on Windows via PowerShell, with a Node `os.totalmem()` fallback. */
async function detectWindowsMemory(): Promise<{ total: string; type: string; bandwidth: string }> {
  // Node built-in total: reliable even when PowerShell times out.
  const fallbackTotal = formatBytes(totalmem())
  const output = await runPowerShell(
    'Get-CimInstance Win32_PhysicalMemory | Select-Object Capacity,Speed,SMBIOSMemoryType | ConvertTo-Json',
  )
  if (!output) return { total: fallbackTotal, type: 'unknown', bandwidth: 'unknown' }
  try {
    const parsed = JSON.parse(output) as
      | { Capacity?: string; Speed?: number; SMBIOSMemoryType?: number }
      | readonly { Capacity?: string; Speed?: number; SMBIOSMemoryType?: number }[]
    const items = Array.isArray(parsed) ? parsed : [parsed]
    const totalBytes = items.reduce((sum, item) => sum + Number.parseInt(item.Capacity ?? '0', 10), 0)
    const total = totalBytes > 0 ? formatBytes(totalBytes) : fallbackTotal
    const speed = items[0]?.Speed
    const bandwidth = speed ? `${speed} MT/s` : 'unknown'
    const typeCode = items[0]?.SMBIOSMemoryType
    const typeMap: Record<number, string> = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5' }
    const memType = typeCode ? (typeMap[typeCode] ?? 'unknown') : 'unknown'
    return { total, type: memType, bandwidth }
  } catch {
    return { total: fallbackTotal, type: 'unknown', bandwidth: 'unknown' }
  }
}

/** One Windows video adapter as reported by Win32_VideoController. */
interface WindowsGpuAdapter {
  readonly name: string
  readonly adapterRam: number
  readonly driverVersion: string
}

/**
 * Name fragments that identify virtual / indirect display adapters (not
 * real GPUs). Includes localized names: on Chinese Windows the Microsoft
 * Basic Display Adapter is reported as「Microsoft 基本显示适配器」, and
 * QEMU/KVM guests expose「Red Hat VirtIO GPU」/ QXL / bochs adapters.
 */
const VIRTUAL_GPU_PATTERN = new RegExp([
  'microsoft basic', 'basic render', 'remote display', 'virtual', 'parsec', 'idd', 'usb display', 'displaylink',
  'mirage', 'oray', 'todesk', 'sunlogin', 'vmware', 'hyper-v', 'citrix', 'spacedesk',
  'standard vga', 'qemu', 'qxl', 'virtio', 'bochs', 'red hat', 'vbox',
  '基本显示', '基本呈现', '远程显示', '虚拟', '标准 VGA', '标准VGA',
].join('|'), 'i')

/** Vendor preference for picking the primary GPU: NVIDIA > AMD > Intel > others. */
function gpuVendorRank(name: string): number {
  const lower = name.toLowerCase()
  if (lower.includes('nvidia')) return 3
  if (lower.includes('amd') || lower.includes('radeon')) return 2
  if (lower.includes('intel') || lower.includes('arc')) return 1
  return 0
}

/**
 * List real (non-virtual) Windows video adapters via PowerShell.
 * `ConvertTo-Json` emits a single object for one adapter and an array for
 * several, so both shapes are normalized here.
 */
async function listWindowsGpus(): Promise<WindowsGpuAdapter[]> {
  const output = await runPowerShell(
    'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion | ConvertTo-Json',
  )
  if (!output) return []
  try {
    const parsed = JSON.parse(output) as
      | { Name?: string; AdapterRAM?: number; DriverVersion?: string }
      | readonly { Name?: string; AdapterRAM?: number; DriverVersion?: string }[]
    const items = Array.isArray(parsed) ? parsed : [parsed]
    return items
      .filter(item => typeof item.Name === 'string' && item.Name !== '' && !VIRTUAL_GPU_PATTERN.test(item.Name))
      .map(item => ({
        name: item.Name ?? 'unknown',
        adapterRam: Number(item.AdapterRAM ?? 0),
        driverVersion: item.DriverVersion ?? '',
      }))
      .sort((a, b) => gpuVendorRank(b.name) - gpuVendorRank(a.name) || b.adapterRam - a.adapterRam)
  } catch {
    return []
  }
}

/** Detect GPU info on Windows via PowerShell. */
async function detectWindowsGpu(): Promise<{ name: string; cores: string; api: string }> {
  const gpus = await listWindowsGpus()
  const preferred = gpus[0]
  if (!preferred) return { name: 'unknown', cores: 'unknown', api: 'unknown' }
  const lower = preferred.name.toLowerCase()
  const api = lower.includes('nvidia') ? 'CUDA/Vulkan' : 'Vulkan/DirectX'
  return { name: preferred.name, cores: 'unknown', api }
}

/** Detect disk info on Windows via PowerShell. */
async function detectWindowsDisk(): Promise<{ total: string; used: string; available: string }> {
  const output = await runPowerShell(
    'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object Size,FreeSpace | ConvertTo-Json',
  )
  if (!output) return { total: 'unknown', used: 'unknown', available: 'unknown' }
  try {
    const parsed = JSON.parse(output) as readonly { Size?: string; FreeSpace?: string }[]
    const items = Array.isArray(parsed) ? parsed : [parsed]
    const totalBytes = items.reduce((sum, item) => sum + Number.parseInt(item.Size ?? '0', 10), 0)
    const freeBytes = items.reduce((sum, item) => sum + Number.parseInt(item.FreeSpace ?? '0', 10), 0)
    const usedBytes = totalBytes - freeBytes
    return {
      total: formatBytes(totalBytes),
      used: formatBytes(usedBytes),
      available: formatBytes(freeBytes),
    }
  } catch {
    return { total: 'unknown', used: 'unknown', available: 'unknown' }
  }
}

// ── Shared disk detection (POSIX: macOS + Linux) ──

/** Detect disk usage via `df` on POSIX systems. */
async function detectDiskPosix(): Promise<{ total: string; used: string; available: string }> {
  // Use statfs on the home directory for a reliable local-disk reading
  try {
    const stats = await statfs(homedir())
    const blockSize = stats.bsize
    const totalBytes = stats.blocks * blockSize
    const freeBytes = stats.bavail * blockSize
    const usedBytes = (stats.blocks - stats.bfree) * blockSize
    return {
      total: formatBytes(totalBytes),
      used: formatBytes(usedBytes),
      available: formatBytes(freeBytes),
    }
  } catch {
    return { total: 'unknown', used: 'unknown', available: 'unknown' }
  }
}

// ── OS display name ──

/** Get a human-readable OS name with version. */
function osDisplayName(): string {
  const p = detectPlatform()
  const r = release()
  if (p === 'macos') {
    // Map Darwin kernel version to macOS version (approximate)
    const majorStr = r.split('.')[0]
    const major = majorStr ? Number.parseInt(majorStr, 10) : 0
    const macMajor = major - 9 // Darwin 24 ≈ macOS 15
    const minor = r.split('.')[1] ?? '0'
    return `macOS ${macMajor}.${minor}`
  }
  if (p === 'windows') return `Windows ${r}`
  return `Linux ${r}`
}

// ── Engine variant detection ──

/**
 * Detect the platform and available inference backends for engine
 * selection.
 * @returns detected platform with available backends.
 */
export async function detectPlatformForEngine(): Promise<DetectedPlatform> {
  const p = detectPlatform()
  const a = detectArch()
  const backends: string[] = []

  if (p === 'macos') {
    backends.push('metal', 'cpu')
  } else if (p === 'linux') {
    // Check for NVIDIA GPU via nvidia-smi
    const nvidiaSmi = await run('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'])
    if (nvidiaSmi) {
      backends.push('cuda', 'cpu')
    } else {
      backends.push('cpu')
    }
    // Check for Vulkan support
    const vulkaninfo = await run('vulkaninfo', ['--summary'])
    if (vulkaninfo) backends.push('vulkan')
  } else if (p === 'windows') {
    // Enumerate real display adapters via WMI; virtual adapters are filtered out.
    const gpus = await listWindowsGpus()
    const nvidiaSmi = await run('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'])
    const hasNvidia = nvidiaSmi !== '' || gpus.some(g => g.name.toLowerCase().includes('nvidia'))

    if (hasNvidia) {
      // Resolve the NVIDIA driver version to gate CUDA variants:
      // catalog requires driver >= 450 for CUDA 12 and >= 530 for CUDA 13.
      const driverInfo = await run('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader'])
      const driverMajor = Number.parseInt(driverInfo.split('.')[0] ?? '', 10)
      if (Number.isNaN(driverMajor) || driverMajor >= 530) backends.push('cuda13')
      if (Number.isNaN(driverMajor) || driverMajor >= 450) backends.push('cuda12')
      // Vulkan works on any modern NVIDIA/AMD/Intel GPU with a proper driver.
      backends.push('vulkan', 'cpu')
      if (driverInfo) {
        return { os: p, arch: a, availableBackends: backends, gpuDriverVersion: driverInfo }
      }
    } else if (gpus.length > 0) {
      // AMD / Intel GPUs: Vulkan acceleration only, no CUDA.
      backends.push('vulkan', 'cpu')
    } else {
      // No usable GPU detected: CPU-only engines.
      backends.push('cpu')
    }
  }

  // Detect GPU driver version (best-effort)
  if (backends.includes('cuda')) {
    const driverInfo = await run('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader'])
    if (driverInfo) {
      return { os: p, arch: a, availableBackends: backends, gpuDriverVersion: driverInfo }
    }
  }

  return {
    os: p,
    arch: a,
    availableBackends: backends,
  }
}

/**
 * Detect the engine variant identifier for the current platform.
 * @returns a string like `macos-arm64` or `linux-x64-cuda`.
 */
export async function detectEngineVariant(): Promise<string> {
  const detected = await detectPlatformForEngine()
  const parts: string[] = [detected.os, detected.arch]
  const primaryBackend = detected.availableBackends.find(b => b !== 'cpu')
  if (primaryBackend) parts.push(primaryBackend)
  return parts.join('-')
}

// ── Public API ──

/**
 * Detect real hardware information for the current machine.
 * @returns a {@link HardwareInfo} object with live detection results.
 */
export async function detectHardware(): Promise<HardwareInfo> {
  const p = detectPlatform()
  const osName = osDisplayName()

  let deviceName: string
  let cpu: { name: string; cores: string; arch: string; freq: string }
  let memory: { total: string; type: string; bandwidth: string }
  let gpu: { name: string; cores: string; api: string }
  let disk: { total: string; used: string; available: string }

  if (p === 'macos') {
    deviceName = await detectMacDeviceName()
    cpu = await detectMacCpu()
    memory = await detectMacMemory()
    gpu = await detectMacGpu()
    disk = await detectMacDisk()
  } else if (p === 'linux') {
    deviceName = osName
    cpu = await detectLinuxCpu()
    memory = await detectLinuxMemory()
    gpu = await detectLinuxGpu()
    disk = await detectLinuxDisk()
  } else {
    // Windows
    deviceName = osName
    cpu = await detectWindowsCpu()
    memory = await detectWindowsMemory()
    gpu = await detectWindowsGpu()
    disk = await detectWindowsDisk()
  }

  return {
    deviceName,
    os: osName,
    cpu,
    memory,
    gpu,
    disk,
  }
}

/**
 * Detect the inference engine configuration for the current platform.
 * Returns the engine variant, detected platform, and default settings.
 * @returns an {@link EngineConfig} with live detection results.
 */
export async function detectEngineConfig(): Promise<EngineConfig> {
  const detected = await detectPlatformForEngine()
  const variant = await detectEngineVariant()

  // Determine engine version (from bundled engine metadata when available;
  // for now, use a placeholder that the engine seam will replace)
  const engineVersion = 'b13122'

  // Default GPU layers: -1 (all) when any GPU backend is available, 0 for CPU-only
  const hasGpu = detected.availableBackends.some(b => b !== 'cpu')
  const gpuLayers = hasGpu ? '-1' : '0'

  // Default threads: physical core count or 4
  let threads = '4'
  try {
    if (detected.os === 'macos') {
      const cores = await run('sysctl', ['-n', 'hw.physicalcpu'])
      if (cores) threads = cores
    } else if (detected.os === 'linux') {
      const cpuinfo = await run('cat', ['/proc/cpuinfo'])
      const coresMatch = cpuinfo.match(/cpu cores\s*:\s*(\d+)/)
      if (coresMatch) threads = coresMatch[1] ?? '4'
    }
  } catch {
    // Fall back to 4
  }

  return {
    engineVersion,
    bundledVariant: variant,
    bundledPath: `<plugin>/bundled-engines/${variant}/`,
    detectedPlatform: detected,
    gpuLayers,
    threads,
    parallel: '1',
    context: '32K',
    integrityCheck: {
      status: 'pending',
      sha256Matched: false,
      lastChecked: new Date().toISOString(),
    },
  }
}
