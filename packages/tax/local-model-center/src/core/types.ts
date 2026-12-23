/**
 * DSH Local Model Center · shared type definitions.
 *
 * @module @deepseek-ai/dsh-local-model-center
 */

/** A locally downloaded or imported GGUF model asset. */
export interface LocalModel {
  readonly id: string
  readonly name: string
  readonly source: 'huggingface' | 'modelscope' | 'local'
  readonly format: 'gguf'
  readonly quantization: string
  readonly parameterSize: string
  readonly files: readonly ModelFile[]
  readonly totalSize: string
  readonly path: string
  readonly status: 'ready' | 'incomplete' | 'missing'
  readonly loaded: boolean
  readonly license: string
  readonly capabilities: string
  readonly sha256Status: string
  readonly createdAt: string
}

/** A single file within a model (shard, mmproj, etc.). */
export interface ModelFile {
  readonly name: string
  readonly size: string
  readonly role: 'model' | 'shard' | 'mmproj' | 'other'
  /** Whether the on-disk file matches the expected (fully downloaded) size. */
  readonly complete: boolean
}

/** A catalog entry from a remote model source. */
export interface CatalogModel {
  readonly id: string
  readonly name: string
  readonly publisher: string
  readonly license: string
  readonly capabilities: readonly string[]
  readonly format: string
  readonly quantization: string
  readonly parameterSize: string
  readonly contextLength: string
  readonly totalSize: string
  readonly fileCount: number
  readonly source: 'huggingface' | 'modelscope'
}

/** A GGUF file offered by a remote model source, with its download metadata. */
export interface GgufFileSpec {
  readonly name: string
  readonly size: number
  readonly downloadUrl: string
  readonly sha256?: string | undefined
}

/** A quantization group of GGUF files from a remote source. */
export interface GgufFileGroup {
  readonly quantization: string
  readonly files: readonly GgufFileSpec[]
  readonly totalSize: number
}

/** A download task for fetching a model from a remote source. */
export interface DownloadTask {
  readonly id: string
  readonly name: string
  /** The catalog model ID this task downloads. */
  readonly modelId: string
  /** The source platform. */
  readonly source: 'huggingface' | 'modelscope'
  /** The quantization being downloaded (e.g., Q4_K_M). */
  readonly quantization?: string
  readonly size: string
  readonly status: 'downloading' | 'paused' | 'verifying' | 'completed' | 'failed' | 'cancelled'
  readonly progress: number
  readonly speed: string
  readonly currentFile: number
  readonly totalFiles: number
}

/** Detected platform information for engine matching. */
export interface DetectedPlatform {
  readonly os: 'macos' | 'windows' | 'linux'
  readonly arch: 'x64' | 'arm64'
  readonly availableBackends: readonly string[]
  readonly gpuDriverVersion?: string
}

/** Configuration for the built-in inference engine. */
export interface EngineConfig {
  readonly engineVersion: string
  readonly bundledVariant: string
  readonly bundledPath: string
  readonly detectedPlatform: DetectedPlatform
  readonly gpuLayers: string
  readonly threads: string
  readonly parallel: string
  readonly context: string
  readonly integrityCheck: {
    readonly status: 'passed' | 'failed' | 'pending'
    readonly sha256Matched: boolean
    readonly lastChecked: string
  }
}

/** Hardware information for the current machine. */
export interface HardwareInfo {
  readonly deviceName: string
  readonly os: string
  readonly cpu: { readonly name: string; readonly cores: string; readonly arch: string; readonly freq: string }
  readonly memory: { readonly total: string; readonly type: string; readonly bandwidth: string }
  readonly gpu: { readonly name: string; readonly cores: string; readonly api: string }
  readonly disk: { readonly total: string; readonly used: string; readonly available: string }
}

/** Runtime status of a loaded model's inference service. */
export type RuntimeStatus = 'stopped' | 'loading' | 'running' | 'error'

/** An active inference service instance. */
export interface RuntimeInstance {
  readonly modelId: string
  readonly status: RuntimeStatus
  readonly port?: number
  readonly pid?: number
  readonly startedAt?: string
  readonly error?: string
}

/** An engine variant definition from the bundled-engines manifest. */
export interface EngineVariant {
  readonly id: string
  readonly os: 'macos' | 'windows' | 'linux'
  readonly arch: 'x64' | 'arm64'
  readonly backend: string
  readonly binaries: {
    readonly server: string
    readonly quantize?: string
  }
  readonly libs: readonly string[]
  readonly sha256: Record<string, string>
  readonly size: string
  readonly priority: number
}

/** The bundled-engines manifest. */
export interface EngineManifest {
  readonly version: string
  readonly source: string
  readonly variants: readonly EngineVariant[]
}

/** Download status for an engine zip package. */
export type EngineDownloadStatus =
  | 'not_downloaded'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'

/** Download progress info for an engine. */
export interface EngineDownloadInfo {
  readonly engineId: string
  readonly status: EngineDownloadStatus
  readonly progress: number
  readonly downloadedBytes: number
  readonly totalBytes: number
  readonly speed: number
  readonly speedText: string
  readonly error?: string
}

/** A model currently loaded into an engine's inference server. */
export interface EngineLoadedModel {
  readonly modelId: string
  readonly modelName: string
  readonly status: RuntimeStatus
  readonly host?: string
  readonly port?: number
}

/** Full status of one engine variant as seen by the Host. */
export interface EngineStatus {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly backend: string
  readonly backendDesc: string
  readonly size: string
  readonly recommended: boolean
  /** Whether this engine's backend matches hardware detected on this machine. */
  readonly backendAvailable?: boolean
  readonly capabilities: readonly string[]
  readonly download: EngineDownloadInfo
  readonly installedPath?: string
  readonly binaryPath?: string
  readonly host?: string
  readonly port?: number
  /** Current inference-server status for this engine. */
  readonly runtimeStatus?: RuntimeStatus
  /** Models currently loaded by this engine. */
  readonly loadedModels?: readonly EngineLoadedModel[]
}
