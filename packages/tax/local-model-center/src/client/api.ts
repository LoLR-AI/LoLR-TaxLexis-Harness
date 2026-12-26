/**
 * Client-side model search and download API: fetches model catalogs and
 * manages downloads through the host-side proxy routes at
 * `/api/local-model-center/*`. The Host process (Node.js) performs the actual
 * requests to HuggingFace (official `huggingface.co` by default, overridable
 * via the host's `HF_ENDPOINT` env var) and ModelScope OpenAPI, so
 * the browser never makes a cross-origin request and is not affected by CORS,
 * mixed-content, or network-sandbox restrictions.
 *
 * Download operations route through the Host so that:
 * - resumable downloads (HTTP Range) work with Node.js file system access,
 * - proxy configuration from the host environment is honored,
 * - progress tracking survives browser tab refreshes.
 *
 * @module @deepseek-ai/dsh-local-model-center/client/api
 */

/** A catalog model entry shown on the market tab. */
export interface MarketCatalogModel {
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

/** The sources supported by the client search API. */
export type ClientModelSource = 'huggingface' | 'modelscope'

/** A GGUF file returned with the on-demand model detail. */
export interface ModelDetailFile {
  readonly name: string
  readonly size: number
  readonly downloadUrl: string
  /** Source SHA-256 digest for download verification, when available. */
  readonly sha256?: string | undefined
}

/** A quantization group of GGUF files. */
export interface ModelDetailQuantGroup {
  readonly quantization: string
  readonly files: readonly ModelDetailFile[]
  readonly totalSize: string
  readonly totalBytes: number
}

/** On-demand detail data for one catalog model. */
export interface ModelDetail {
  readonly id: string
  readonly source: ClientModelSource
  readonly fileCount: number
  readonly totalSize: string
  readonly quantGroups: readonly ModelDetailQuantGroup[]
  /** Effective HuggingFace endpoint reported by the host (HF_ENDPOINT override). */
  readonly hfEndpoint?: string
}

/** Host-side API route paths. */
const SEARCH_ROUTE = '/api/local-model-center/search'
const MODEL_DETAIL_ROUTE = '/api/local-model-center/model/detail'
const MODEL_INFO_ROUTE = '/api/local-model-center/model/info'
const DOWNLOAD_ROUTE = '/api/local-model-center/download'
const DOWNLOAD_PAUSE_ROUTE = '/api/local-model-center/download/pause'
const DOWNLOAD_RESUME_ROUTE = '/api/local-model-center/download/resume'
const DOWNLOAD_CANCEL_ROUTE = '/api/local-model-center/download/cancel'
const DOWNLOAD_STATUS_ROUTE = '/api/local-model-center/download/status'
const DOWNLOAD_LIST_ROUTE = '/api/local-model-center/download/list'
const LOCAL_MODELS_ROUTE = '/api/local-model-center/models/list'
const HARDWARE_ROUTE = '/api/local-model-center/hardware'
const ENGINE_ROUTE = '/api/local-model-center/engine'
const ENGINES_ROUTE = '/api/local-model-center/engines'
const ENGINE_DOWNLOAD_ROUTE = '/api/local-model-center/engine/download'
const ENGINE_PAUSE_ROUTE = '/api/local-model-center/engine/download/pause'
const ENGINE_RESUME_ROUTE = '/api/local-model-center/engine/download/resume'
const ENGINE_DELETE_ROUTE = '/api/local-model-center/engine/delete'
const MODEL_LOAD_ROUTE = '/api/local-model-center/model/load'
const MODEL_UNLOAD_ROUTE = '/api/local-model-center/model/unload'
const MODEL_DELETE_ROUTE = '/api/local-model-center/model/delete'
const MODEL_LIST_LOADED_ROUTE = '/api/local-model-center/model/loaded'

/** Timeout for the proxy search request (ms). */
const SEARCH_TIMEOUT_MS = 30_000
/** Timeout for the on-demand model detail request (ms). */
const DETAIL_TIMEOUT_MS = 30_000
/** Timeout for the license/capabilities info request (ms). */
const INFO_TIMEOUT_MS = 15_000
/** Timeout for download control requests (ms). */
const DOWNLOAD_CTRL_TIMEOUT_MS = 15_000

/** Response body from the host-side search proxy. */
interface SearchProxyResponse {
  readonly models?: readonly MarketCatalogModel[]
  readonly hasMore?: boolean
  readonly totalCount?: number
  readonly error?: string
}

/** A download task snapshot from the host. */
export interface DownloadTaskSnapshot {
  readonly id: string
  readonly name: string
  readonly modelId: string
  readonly source: 'huggingface' | 'modelscope'
  readonly size: string
  readonly status: 'downloading' | 'paused' | 'verifying' | 'completed' | 'failed' | 'cancelled'
  readonly progress: number
  readonly speed: string
  readonly currentFile: number
  readonly totalFiles: number
  readonly quantization?: string
}

/** Search result with pagination metadata. */
export interface SearchResult {
  /** Matching models from the queried source(s). */
  readonly models: readonly MarketCatalogModel[]
  /** Whether more pages are available. */
  readonly hasMore: boolean
  /** Total count from the source, or -1 if unknown. */
  readonly totalCount: number
}

/**
 * Fetch a URL with a timeout. An optional external signal lets callers cancel
 * an in-flight request (e.g. when a new search supersedes the current one).
 * @param url - the URL to fetch.
 * @param timeoutMs - abort after this many milliseconds.
 * @param init - optional fetch init (method, body, headers).
 * @param externalSignal - optional signal to abort the request from outside.
 * @returns the fetch Response.
 * @throws {Error} with a descriptive message on timeout or network failure.
 */
async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  init?: RequestInit,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  const abortExternally = (): void => { controller.abort() }
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', abortExternally, { once: true })
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    // Preserve AbortError for external cancellation so callers can silently
    // ignore a superseded response instead of showing a spurious error.
    if (externalSignal?.aborted) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`请求超时（${timeoutMs / 1000}s），请检查网络连接后重试`)
    }
    throw new Error(`网络请求失败：${error instanceof Error ? error.message : String(error)}。请检查网络连接后重试`)
  } finally {
    clearTimeout(timeout)
    if (externalSignal) externalSignal.removeEventListener('abort', abortExternally)
  }
}

/**
 * Search models through the host-side proxy with pagination.
 * @param query - search text.
 * @param source - which source to search; omit for both.
 * @param limit - per-source result limit.
 * @param page - 1-based page number.
 * @param signal - optional signal to cancel this search.
 * @throws {Error} if the proxy request fails or returns an error.
 */
export async function searchMarket(
  query: string,
  source?: ClientModelSource,
  limit = 20,
  page = 1,
  signal?: AbortSignal,
): Promise<SearchResult> {
  const params = new URLSearchParams({
    query,
    limit: String(limit),
    page: String(page),
  })
  if (source) params.set('source', source)
  const url = `${SEARCH_ROUTE}?${params.toString()}`
  const resp = await fetchWithTimeout(url, SEARCH_TIMEOUT_MS, undefined, signal)
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as SearchProxyResponse
    throw new Error(body.error ?? `搜索失败: HTTP ${resp.status}`)
  }
  const body = await resp.json() as SearchProxyResponse
  return {
    models: [...(body.models ?? [])],
    hasMore: body.hasMore ?? false,
    totalCount: body.totalCount ?? -1,
  }
}

/**
 * Fetch file metadata for a single model on demand, used by the detail dialog.
 * Also syncs the host-reported HuggingFace endpoint so {@link huggingFaceDownloadUrl}
 * matches the host's `HF_ENDPOINT` configuration.
 */
export async function getModelDetail(
  modelId: string,
  source: ClientModelSource,
  signal?: AbortSignal,
): Promise<ModelDetail> {
  const params = new URLSearchParams({ modelId, source })
  const resp = await fetchWithTimeout(`${MODEL_DETAIL_ROUTE}?${params.toString()}`, DETAIL_TIMEOUT_MS, undefined, signal)
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { readonly error?: string }
    throw new Error(body.error ?? `获取详情失败: HTTP ${resp.status}`)
  }
  const detail = await resp.json() as ModelDetail
  if (typeof detail.hfEndpoint === 'string' && detail.hfEndpoint.trim() !== '') {
    hfEndpoint = detail.hfEndpoint.trim().replace(/\/+$/, '')
  }
  return detail
}

/**
 * Fetch license and capability labels for one model by id, used to enrich
 * the hardcoded default catalog entries without a full search.
 * @param modelId - the full model/repo id.
 * @param source - which platform hosts the repo.
 * @param signal - optional signal to cancel the request.
 * @throws {Error} if the request fails.
 */
export async function getModelInfo(
  modelId: string,
  source: ClientModelSource,
  signal?: AbortSignal,
): Promise<{ license: string; capabilities: readonly string[] }> {
  const params = new URLSearchParams({ modelId, source })
  const resp = await fetchWithTimeout(`${MODEL_INFO_ROUTE}?${params.toString()}`, INFO_TIMEOUT_MS, undefined, signal)
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { readonly error?: string }
    throw new Error(body.error ?? `获取模型信息失败: HTTP ${resp.status}`)
  }
  return await resp.json() as { license: string; capabilities: readonly string[] }
}

/**
 * Start a download for a model through the host-side proxy.
 * @param modelId - the catalog model ID (repo path).
 * @param source - the source platform.
 * @param verifySha256 - whether to verify SHA-256 (default true).
 * @param files - optional list of specific files to download (for quantization selection).
 * @param quantization - the quantization being downloaded (e.g., Q4_K_M).
 * @returns the initial download task snapshot.
 * @throws {Error} if the download cannot be started.
 */
export async function startDownload(
  modelId: string,
  source: ClientModelSource,
  verifySha256 = true,
  files?: readonly { name: string; size: number; downloadUrl: string; sha256?: string | undefined }[],
  quantization?: string,
): Promise<DownloadTaskSnapshot> {
  const resp = await fetchWithTimeout(DOWNLOAD_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, source, verifySha256, files, quantization }),
  })
  const body = await resp.json().catch(() => ({})) as { task?: DownloadTaskSnapshot; error?: string }
  if (!resp.ok || !body.task) {
    throw new Error(body.error ?? `下载启动失败: HTTP ${resp.status}`)
  }
  return body.task
}

/**
 * Pause a download task by model ID or task ID.
 * @param modelId - the model ID to pause (preferred).
 * @param taskId - the task ID to pause (fallback).
 * @throws {Error} if the pause fails.
 */
export async function pauseDownload(
  modelId?: string,
  taskId?: string,
): Promise<void> {
  const resp = await fetchWithTimeout(DOWNLOAD_PAUSE_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, taskId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `暂停失败: HTTP ${resp.status}`)
  }
}

/**
 * Resume a paused or failed download task by model ID or task ID.
 * @param modelId - the model ID to resume (preferred).
 * @param taskId - the task ID to resume (fallback).
 * @returns the resumed task snapshot.
 * @throws {Error} if the resume fails.
 */
export async function resumeDownload(
  modelId?: string,
  taskId?: string,
): Promise<DownloadTaskSnapshot | undefined> {
  const resp = await fetchWithTimeout(DOWNLOAD_RESUME_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, taskId }),
  })
  const body = await resp.json() as { task?: DownloadTaskSnapshot; error?: string }
  if (!resp.ok) {
    throw new Error(body.error ?? `恢复失败: HTTP ${resp.status}`)
  }
  return body.task
}

/**
 * Cancel a download task and delete partial files.
 * @param modelId - the model ID to cancel (preferred).
 * @param taskId - the task ID to cancel (fallback).
 * @throws {Error} if the cancel fails.
 */
export async function cancelDownload(
  modelId?: string,
  taskId?: string,
): Promise<void> {
  const resp = await fetchWithTimeout(DOWNLOAD_CANCEL_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, taskId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `取消失败: HTTP ${resp.status}`)
  }
}

/**
 * Get the status of a download task by model ID or task ID.
 * @param modelId - the model ID to query (preferred).
 * @param taskId - the task ID to query (fallback).
 * @returns the task snapshot, or undefined if not found.
 */
export async function getDownloadStatus(
  modelId?: string,
  taskId?: string,
): Promise<DownloadTaskSnapshot | undefined> {
  const params = new URLSearchParams()
  if (modelId) params.set('modelId', modelId)
  if (taskId) params.set('taskId', taskId)
  const url = `${DOWNLOAD_STATUS_ROUTE}?${params.toString()}`
  try {
    const resp = await fetchWithTimeout(url, 5_000)
    if (!resp.ok) return undefined
    const body = await resp.json() as { task?: DownloadTaskSnapshot }
    return body.task
  } catch {
    return undefined
  }
}

/**
 * List all download tasks tracked by the host.
 * @returns an array of download task snapshots.
 */
export async function listDownloads(): Promise<DownloadTaskSnapshot[]> {
  try {
    const resp = await fetchWithTimeout(DOWNLOAD_LIST_ROUTE, 5_000)
    if (!resp.ok) return []
    const body = await resp.json() as { tasks?: DownloadTaskSnapshot[] }
    return body.tasks ?? []
  } catch {
    return []
  }
}

/**
 * Build the download URL for a single file from a ModelScope repo.
 * @param modelId - the full model id.
 * @param filePath - the file path within the repo.
 */
export function modelScopeDownloadUrl(modelId: string, filePath: string): string {
  return `https://modelscope.cn/api/v1/models/${modelId}/repo?Revision=master&FilePath=${encodeURIComponent(filePath)}`
}

/**
 * HuggingFace endpoint used by {@link huggingFaceDownloadUrl}. Defaults to the
 * official site; synced from the host's `HF_ENDPOINT` configuration whenever
 * a model detail response arrives (the browser cannot read host env vars).
 */
let hfEndpoint = 'https://huggingface.co'

/**
 * Build the download URL for a single file from a HuggingFace repo.
 * Uses the endpoint last reported by the host (official by default, or the
 * host's `HF_ENDPOINT` mirror override).
 * @param repoId - the full repo id.
 * @param filePath - the file path within the repo.
 */
export function huggingFaceDownloadUrl(repoId: string, filePath: string): string {
  return `${hfEndpoint}/${repoId}/resolve/main/${filePath}`
}

// ── Hardware and engine detection ──

/** Hardware info for the current machine, returned by the host. */
export interface HardwareInfo {
  readonly deviceName: string
  readonly os: string
  readonly cpu: { readonly name: string; readonly cores: string; readonly arch: string; readonly freq: string }
  readonly memory: { readonly total: string; readonly type: string; readonly bandwidth: string }
  readonly gpu: { readonly name: string; readonly cores: string; readonly api: string }
  readonly disk: { readonly total: string; readonly used: string; readonly available: string }
}

/** Inference engine configuration, returned by the host. */
export interface EngineInfo {
  readonly engineVersion: string
  readonly bundledVariant: string
  readonly bundledPath: string
  readonly detectedPlatform: {
    readonly os: 'macos' | 'windows' | 'linux'
    readonly arch: 'x64' | 'arm64'
    readonly availableBackends: readonly string[]
    readonly gpuDriverVersion?: string
  }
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

/** Timeout for hardware/engine detection requests (ms). */
const DETECT_TIMEOUT_MS = 20_000

// ── Engine list (matched to current platform) ──

/** Download status for an engine. */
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

/** Full status of one engine variant. */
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
  readonly runtimeStatus?: 'stopped' | 'loading' | 'running' | 'error'
  /** Models currently loaded by this engine. */
  readonly loadedModels?: readonly LoadedModelInfo[]
}

/** Timeout for engine list requests (ms). */
const ENGINE_LIST_TIMEOUT_MS = 15_000

/**
 * Fetch the list of engines matched to the current platform.
 * @returns an array of engine statuses with download info.
 * @throws {Error} if the request fails.
 */
export async function detectEngines(): Promise<EngineStatus[]> {
  const resp = await fetchWithTimeout(ENGINES_ROUTE, ENGINE_LIST_TIMEOUT_MS)
  const body = await resp.json() as { engines?: EngineStatus[]; error?: string }
  if (!resp.ok || !body.engines) {
    throw new Error(body.error ?? `引擎列表获取失败: HTTP ${resp.status}`)
  }
  return body.engines
}

/**
 * Start downloading an engine by its ID.
 * @param engineId - the engine variant ID.
 * @throws {Error} if the download cannot be started.
 */
export async function startEngineDownload(engineId: string): Promise<void> {
  const resp = await fetchWithTimeout(ENGINE_DOWNLOAD_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ engineId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `下载启动失败: HTTP ${resp.status}`)
  }
}

/**
 * Pause an engine download.
 * @param engineId - the engine variant ID.
 * @throws {Error} if the pause fails.
 */
export async function pauseEngineDownload(engineId: string): Promise<void> {
  const resp = await fetchWithTimeout(ENGINE_PAUSE_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ engineId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `暂停失败: HTTP ${resp.status}`)
  }
}

/**
 * Resume a paused engine download.
 * @param engineId - the engine variant ID.
 * @throws {Error} if the resume fails.
 */
export async function resumeEngineDownload(engineId: string): Promise<void> {
  const resp = await fetchWithTimeout(ENGINE_RESUME_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ engineId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `恢复失败: HTTP ${resp.status}`)
  }
}

/**
 * Detect real hardware information from the host.
 * @returns hardware info for the current machine.
 * @throws {Error} if detection fails.
 */
export async function detectHardware(): Promise<HardwareInfo> {
  const resp = await fetchWithTimeout(HARDWARE_ROUTE, DETECT_TIMEOUT_MS)
  const body = await resp.json() as { hardware?: HardwareInfo; error?: string }
  if (!resp.ok || !body.hardware) {
    throw new Error(body.error ?? `硬件检测失败: HTTP ${resp.status}`)
  }
  return body.hardware
}

/**
 * Detect the inference engine configuration from the host.
 * @returns engine config for the current platform.
 * @throws {Error} if detection fails.
 */
export async function detectEngine(): Promise<EngineInfo> {
  const resp = await fetchWithTimeout(ENGINE_ROUTE, DETECT_TIMEOUT_MS)
  const body = await resp.json() as { engine?: EngineInfo; error?: string }
  if (!resp.ok || !body.engine) {
    throw new Error(body.error ?? `引擎检测失败: HTTP ${resp.status}`)
  }
  return body.engine
}

// ── Engine deletion ──

/**
 * Delete an installed engine by its ID. Removes the engine zip and extracted
 * directory. After deletion the engine status reverts to `not_downloaded`
 * so the user can re-install it.
 * @param engineId - the engine variant ID.
 * @throws {Error} if the deletion fails.
 */
export async function deleteEngine(engineId: string): Promise<void> {
  const resp = await fetchWithTimeout(ENGINE_DELETE_ROUTE, DOWNLOAD_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ engineId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `删除引擎失败: HTTP ${resp.status}`)
  }
}

// ── Installed local models ──

/** A GGUF model discovered on disk by the Host. */
export interface InstalledModel {
  readonly id: string
  readonly name: string
  readonly source: 'huggingface' | 'modelscope' | 'local'
  readonly format: string
  readonly quantization: string
  readonly parameterSize: string
  readonly files: readonly {
    readonly name: string
    readonly size: string
    readonly role: 'model' | 'shard' | 'mmproj' | 'other'
    /** Whether the on-disk file matches the expected (fully downloaded) size. */
    readonly complete?: boolean
  }[]
  readonly totalSize: string
  readonly path: string
  readonly status: 'ready' | 'incomplete' | 'missing'
  readonly loaded: boolean
  readonly license: string
  readonly capabilities: string
  readonly sha256Status: string
  readonly createdAt: string
}

/** Response from the installed models endpoint. */
interface InstalledModelsResponse {
  readonly models?: readonly InstalledModel[]
  readonly error?: string
}

/**
 * List installed models by scanning the Host's model directory.
 * @returns models that actually exist on disk.
 * @throws {Error} if the scan request fails.
 */
export async function listInstalledModels(): Promise<InstalledModel[]> {
  const resp = await fetchWithTimeout(LOCAL_MODELS_ROUTE, 15_000)
  const body = await resp.json().catch(() => ({})) as InstalledModelsResponse
  if (!resp.ok) throw new Error(body.error ?? `本地模型扫描失败: HTTP ${resp.status}`)
  return [...(body.models ?? [])]
}

// ── Model load / unload ──

/** Parameters for loading a model with an engine. */
export interface LoadModelParams {
  /** The model ID to load. */
  readonly modelId: string
  /** The model display name. */
  readonly modelName: string
  /** The model file path on disk. */
  readonly modelPath: string
  /** Optional mmproj (vision projector) file path on disk. */
  readonly mmprojPath?: string
  /** The engine ID to use for inference. */
  readonly engineId: string
  /** Context size in tokens (e.g. "10240", "16384", "131072"); defaults to 10240 (~10K). */
  readonly contextSize: string
  /** Number of GPU layers (-1 for all). */
  readonly gpuLayers: string
  /** Number of CPU threads. */
  readonly threads: string
  /** Number of parallel slots. */
  readonly parallel: string
  /** Temperature for sampling (0.0 - 2.0). */
  readonly temperature: string
}

/** Runtime info for a loaded model. */
export interface LoadedModelInfo {
  readonly modelId: string
  readonly modelName: string
  readonly engineId: string
  readonly status: 'loading' | 'running' | 'error' | 'stopped'
  readonly port?: number
  readonly host?: string
  readonly mmprojPath?: string
  readonly contextSize?: string
  readonly gpuLayers?: string
  readonly threads?: string
  readonly parallel?: string
  readonly temperature?: string
  readonly error?: string
}

/** Response from the model load endpoint. */
interface LoadModelResponse {
  readonly model?: LoadedModelInfo
  readonly error?: string
}

/** Response from the loaded model list endpoint. */
interface LoadedModelsResponse {
  readonly models?: LoadedModelInfo[]
  readonly error?: string
}

/** Timeout for model load/unload requests (ms). */
const MODEL_CTRL_TIMEOUT_MS = 30_000

/**
 * Load a model using a specified engine with the given parameters.
 * @param params - the load parameters (model, engine, context, gpuLayers, etc.).
 * @returns the loaded model runtime info.
 * @throws {Error} if the load fails.
 */
export async function loadModel(params: LoadModelParams): Promise<LoadedModelInfo> {
  const resp = await fetchWithTimeout(MODEL_LOAD_ROUTE, MODEL_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  })
  const body = await resp.json() as LoadModelResponse
  if (!resp.ok || !body.model) {
    throw new Error(body.error ?? `模型加载失败: HTTP ${resp.status}`)
  }
  return body.model
}

/**
 * Unload a previously loaded model, stopping its inference server.
 * @param modelId - the model ID to unload.
 * @throws {Error} if the unload fails.
 */
export async function unloadModel(modelId: string): Promise<void> {
  const resp = await fetchWithTimeout(MODEL_UNLOAD_ROUTE, MODEL_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `模型卸载失败: HTTP ${resp.status}`)
  }
}

/**
 * Delete an installed model and its files from disk.
 * @param modelId - the model ID to delete.
 * @param path - the exact installed directory reported by the host, if known.
 * @throws {Error} if the deletion fails.
 */
export async function deleteModel(modelId: string, path?: string): Promise<void> {
  const resp = await fetchWithTimeout(MODEL_DELETE_ROUTE, MODEL_CTRL_TIMEOUT_MS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, path }),
  })
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string }
    throw new Error(body.error ?? `删除模型失败: HTTP ${resp.status}`)
  }
}

/**
 * List all currently loaded (running) models.
 * @returns an array of loaded model runtime info.
 */
export async function listLoadedModels(): Promise<LoadedModelInfo[]> {
  try {
    const resp = await fetchWithTimeout(MODEL_LIST_LOADED_ROUTE, 5_000)
    if (!resp.ok) return []
    const body = await resp.json() as LoadedModelsResponse
    return body.models ?? []
  } catch {
    return []
  }
}
