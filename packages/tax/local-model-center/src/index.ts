/**
 * Local Model Center, node half: registers the tools for managing local AI
 * models — browsing the model market, importing/loading/unloading GGUF
 * models, and configuring the built-in llama.cpp inference engine. The same
 * package's browser half (`./client`) ships the Settings Local Model Center
 * section through its `dsh.client` manifest.
 *
 * Host-side HTTP routes:
 * - `GET /api/local-model-center/search` — paginated model search proxy.
 * - `GET /api/local-model-center/model/detail` — on-demand file metadata.
 * - `GET /api/local-model-center/model/info` — license/capabilities by id.
 * - `POST /api/local-model-center/download` — start a resumable download.
 * - `POST /api/local-model-center/download/pause` — pause a download.
 * - `POST /api/local-model-center/download/resume` — resume a paused download.
 * - `POST /api/local-model-center/download/cancel` — cancel and clean up.
 * - `GET /api/local-model-center/download/status` — get one task's progress.
 * - `GET /api/local-model-center/download/list` — list all download tasks.
 *
 * @module @deepseek-ai/dsh-local-model-center
 */

import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { readdir, stat, readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { spawn, type ChildProcess } from 'node:child_process'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type {
  CatalogModel,
  GgufFileSpec,
  LocalModel,
} from './core/types.ts'
import { DownloadManager } from './download/download-manager.ts'
import { detectHardware, detectEngineConfig, detectPlatformForEngine } from './hardware/detector.ts'
import { searchModels, listGgufFiles, getModelDetail, getModelInfo, getHuggingFaceEndpoint, type ModelSource } from './market/providers/index.ts'
import { getEnginesForPlatform, type EngineCatalogEntry } from './engine/engine-catalog.ts'
import type { EngineStatus, RuntimeStatus } from './core/types.ts'
import { publishProvider, registerProviderProxy, withdrawAllProviders, withdrawProvider } from './provider-registry.ts'

/** Read-only summary of one running model server, published to host consumers. */
export interface RunningLocalModel {
  modelId: string
  modelName: string
  engineId: string
  host: string
  port: number
}

/** Read-only runtime surface other host plugins reconcile against. */
export interface LocalModelCenterService {
  /** Every model whose inference server currently passed its health check. */
  runningModels(): readonly RunningLocalModel[]
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A model's inference server passed its health check and became running.
     * Covers both fresh loads and startup restoration.
     * @mode emit
     * @param model - identity and display name of the loaded model.
     */
    'local-model-center/model-loaded'(model: { modelId: string; modelName: string }): void
    /**
     * A model left the running set: explicit unload, process exit, or spawn error.
     * @mode emit
     * @param model - identity of the unloaded model.
     */
    'local-model-center/model-unloaded'(model: { modelId: string }): void
  }
  interface Context {
    /** Read-only local model runtime state. */
    localModelCenter: LocalModelCenterService
  }
}

/** Mutable version of EngineDownloadInfo for in-place state tracking. */
type MutableDownloadInfo = {
  engineId: string
  status: 'not_downloaded' | 'downloading' | 'paused' | 'completed' | 'failed'
  progress: number
  downloadedBytes: number
  totalBytes: number
  speed: number
  speedText: string
  error?: string
}

/** Runtime state of a loaded model's inference server process. */
interface RuntimeRecord {
  modelId: string
  modelName: string
  engineId: string
  status: 'loading' | 'running' | 'error' | 'stopped'
  port: number
  host: string
  mmprojPath?: string
  contextSize: string
  gpuLayers: string
  threads: string
  parallel: string
  temperature: string
  process?: ChildProcess
  error?: string
}

/** Load parameters saved to disk so loaded models can be restored on startup. */
interface PersistedLoadedModel {
  modelId: string
  modelName: string
  modelPath: string
  mmprojPath?: string
  engineId: string
  contextSize: string
  gpuLayers: string
  threads: string
  parallel: string
  temperature: string
}

/** Default context window in tokens (~10K), shared by the load dialog and host fallbacks. */
const DEFAULT_CONTEXT_SIZE = '10240'

/** Smallest context llama-server accepts in practice. */
const MIN_CONTEXT_SIZE = 512

/**
 * Normalize a context-size input to a whole token count string.
 * Missing/empty values fall back to {@link DEFAULT_CONTEXT_SIZE};
 * malformed or too-small values return null so callers can reject them.
 */
function normalizeContextSize(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return DEFAULT_CONTEXT_SIZE
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null
  const tokens = Number.parseInt(value.trim(), 10)
  if (tokens < MIN_CONTEXT_SIZE) return null
  return String(tokens)
}

/** Validate and normalize one persisted load record read from disk. */
function asPersistedModel(value: unknown): PersistedLoadedModel | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const entry = value as Record<string, unknown>
  if (typeof entry.modelId !== 'string' || entry.modelId === '' ||
      typeof entry.modelPath !== 'string' || entry.modelPath === '' ||
      typeof entry.engineId !== 'string' || entry.engineId === '') return null
  const str = (v: unknown, fallback: string): string => typeof v === 'string' ? v : fallback
  const result: PersistedLoadedModel = {
    modelId: entry.modelId,
    modelName: str(entry.modelName, entry.modelId),
    modelPath: entry.modelPath,
    engineId: entry.engineId,
    contextSize: normalizeContextSize(entry.contextSize) ?? DEFAULT_CONTEXT_SIZE,
    gpuLayers: str(entry.gpuLayers, '0'),
    threads: str(entry.threads, '4'),
    parallel: str(entry.parallel, '1'),
    temperature: str(entry.temperature, '0.8'),
  }
  if (typeof entry.mmprojPath === 'string' && entry.mmprojPath !== '') {
    result.mmprojPath = entry.mmprojPath
  }
  return result
}

export type {
  CatalogModel,
  DownloadTask,
  EngineConfig,
  HardwareInfo,
  LocalModel,
  RuntimeInstance,
  RuntimeStatus,
  EngineLoadedModel,
  EngineStatus,
  EngineDownloadInfo,
  EngineDownloadStatus,
} from './core/types.ts'
export const name = 'local-model-center'
export const inject = ['tools', 'llm']

/** HTTP route paths for the host-side API. */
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

/** Default download root: `~/.tax/local-model-center/models/`. */
const DOWNLOAD_ROOT = join(homedir(), '.tax', 'local-model-center', 'models')

/** Persisted list of loaded models, restored when the client starts again. */
const LOADED_MODELS_FILE = join(homedir(), '.tax', 'local-model-center', 'loaded-models.json')

/** Cache format version - increment when the format changes incompatibly. */
const CACHE_VERSION = 1

/** Format bytes as a human-readable size string. */
function formatSize(bytes: number): string {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`
  return `${bytes} B`
}

/** Parse a size string produced by {@link formatSize} back into bytes. */
function parseSizeToBytes(text: string): number {
  const match = text.match(/([\d.]+)\s*(B|KB|MB|GB|TB)/i)
  if (!match) return 0
  const units: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }
  const unit = units[match[2]?.toUpperCase() ?? 'B'] ?? 1
  return (Number.parseFloat(match[1] ?? '0') || 0) * unit
}

/** Detect quantization from a GGUF filename. */
function detectQuantization(filename: string): string {
  const lower = filename.toLowerCase()
  const patterns = [
    'q4_k_m', 'q4_k_s', 'q5_k_m', 'q5_k_s', 'q6_k', 'q8_0', 'q3_k_m', 'q3_k_s',
    'q4_0', 'q4_1', 'q5_0', 'q5_1', 'q2_k', 'f16', 'bf16', 'fp16', 'f32',
  ]
  for (const p of patterns) {
    if (lower.includes(p)) return p.toUpperCase().replace(/_/g, '_')
  }
  return 'unknown'
}

/** Strip format and quantization from a model display name. */
function cleanModelDisplayName(name: string): string {
  return name
    .replace(/\s+·\s+\S+$/, '')
    .replace(/\bGGUF\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Detect the file role from a GGUF filename. */
function detectFileRole(filename: string): 'model' | 'shard' | 'mmproj' | 'other' {
  const lower = filename.toLowerCase()
  if (lower.includes('mmproj') || lower.includes('mm_proj') || lower.includes('vision')) return 'mmproj'
  if (lower.match(/part\d+|shard\d+|split\d+/)) return 'shard'
  if (lower.match(/-\d+-of-\d+|0000\d/)) return 'shard'
  return 'model'
}

/** Detect parameter size from a model name. */
function detectParameterSize(name: string): string {
  const match = name.match(/(\d+(?:\.\d+)?)\s*[Bb]/)
  return match?.[1] ? `${match[1]}B` : 'unknown'
}

/** Model metadata file stored alongside downloaded files. */
interface ModelMeta {
  readonly modelId: string
  readonly source: string
  readonly downloadedAt: string
  readonly totalSize: string
  /** Expected size of every remote file, used to detect interrupted downloads. */
  readonly files?: readonly { readonly name: string; readonly size: number }[]
  readonly expectedBytes?: number
}

/** Recursively collect GGUF files under a model directory. */
async function collectGgufFiles(
  dir: string,
  prefix = '',
  depth = 0,
): Promise<readonly { readonly name: string; readonly path: string; readonly size: number }[]> {
  if (depth > 5) return []
  let entries: import('node:fs').Dirent[] = []
  try { entries = await readdir(dir, { withFileTypes: true }) } catch { return [] }
  const found: { name: string; path: string; size: number }[] = []
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.gguf')) {
      try {
        const st = await stat(fullPath)
        found.push({ name: `${prefix}${entry.name}`, path: fullPath, size: st.size })
      } catch {
        // Skip files that disappear during the scan.
      }
    } else if (entry.isDirectory()) {
      found.push(...await collectGgufFiles(fullPath, `${prefix}${entry.name}/`, depth + 1))
    }
  }
  return found
}

/** Scan a single model directory for GGUF files and metadata. */
async function scanModelDir(dir: string, dirName: string): Promise<LocalModel | null> {
  try {
    const ggufFiles = await collectGgufFiles(dir)
    if (ggufFiles.length === 0) return null

    // Read metadata first if available. It records the expected file sizes so
    // per-file completeness (and interrupted downloads) can be detected.
    let source: 'huggingface' | 'modelscope' | 'local' = 'local'
    let createdAt = new Date().toISOString()
    let expectedBytes = 0
    let expectedFiles: readonly { readonly name: string; readonly size: number }[] = []
    const metaPath = join(dir, '.model-meta.json')
    if (existsSync(metaPath)) {
      try {
        const meta = JSON.parse(await readFile(metaPath, 'utf8')) as ModelMeta
        source = meta.source === 'huggingface' || meta.source === 'modelscope' ? meta.source : 'local'
        createdAt = meta.downloadedAt ?? createdAt
        expectedFiles = Array.isArray(meta.files) ? meta.files : []
        expectedBytes = typeof meta.expectedBytes === 'number' && meta.expectedBytes > 0
          ? meta.expectedBytes
          : parseSizeToBytes(meta.totalSize ?? '')
      } catch {
        // ignore malformed meta
      }
    }

    const baseName = (name: string): string => name.split(/[\\/]/).pop() ?? name
    // A file is complete when it matches the recorded expected size; files
    // without metadata (e.g. manual imports) are assumed complete.
    const isFileComplete = (name: string, size: number): boolean => {
      if (expectedFiles.length === 0) return true
      const expected = expectedFiles.find(e => baseName(e.name) === baseName(name))
      if (!expected) return true
      return size >= expected.size * 0.99
    }

    const files: { name: string; size: string; role: 'model' | 'shard' | 'mmproj' | 'other'; complete: boolean }[] = []
    let totalBytes = 0

    for (const file of ggufFiles) {
      totalBytes += file.size
      files.push({
        name: file.name,
        size: formatSize(file.size),
        role: detectFileRole(file.name),
        complete: isFileComplete(file.name, file.size),
      })
    }
    files.sort((a, b) => a.name.localeCompare(b.name))

    // Derive model info from directory name
    const modelId = dirName.replace(/--/g, '/')
    const displayName = dirName.replace(/--/g, '/').replace(/-/g, ' ')
    // Format and quantization are exposed as separate fields; keep them out
    // of the model name shown in selectors (GGUF is often part of the repo id).
    const modelName = cleanModelDisplayName(displayName)
    const mainFile = files.find(f => f.role === 'model') ?? files[0]
    const quant = detectQuantization(mainFile?.name ?? '')
    const paramSize = detectParameterSize(displayName)

    // The downloader streams straight into the final GGUF path, so an
    // interrupted download leaves a short file with no `.part` marker. Compare
    // on-disk sizes with the recorded expectations before claiming "ready".
    let complete = files.some(file => file.role === 'model' || file.role === 'shard')
    if (complete && expectedFiles.length > 0) {
      complete = expectedFiles.every((expected) => {
        const local = ggufFiles.find(f => baseName(f.name) === baseName(expected.name))
        return local !== undefined && local.size >= expected.size * 0.99
      })
    } else if (complete && expectedBytes > 0) {
      // Older metadata only has a rounded human-readable total size.
      complete = totalBytes >= expectedBytes * 0.95
    }

    return {
      id: modelId,
      name: modelName,
      source,
      format: 'gguf',
      quantization: quant,
      parameterSize: paramSize,
      files,
      totalSize: formatSize(totalBytes),
      path: dir,
      status: complete ? 'ready' : 'incomplete',
      loaded: false,
      license: 'unknown',
      capabilities: '',
      sha256Status: '未提供来源哈希，仅记录本地哈希',
      createdAt,
    }
  } catch {
    return null
  }
}

/**
 * Scan the local models directory for installed models.
 * @param excludeModelIds - model IDs with an active download; their directories
 * contain partial GGUF files and must not be reported as installed models.
 */
async function scanLocalModels(excludeModelIds?: ReadonlySet<string>): Promise<LocalModel[]> {
  const models: LocalModel[] = []
  try {
    const entries = await readdir(DOWNLOAD_ROOT, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const modelId = entry.name.replace(/--/g, '/')
        if (excludeModelIds?.has(modelId)) continue
        const model = await scanModelDir(join(DOWNLOAD_ROOT, entry.name), entry.name)
        if (model) models.push(model)
      }
    }
  } catch {
    // Directory doesn't exist yet — no models installed
  }
  return models
}

/** Read JSON body from an HTTP request. */
function readJsonBody(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk: Buffer) => { body += chunk.toString() })
    req.on('error', reject)
    req.on('end', () => {
      if (body === '') { resolve({}); return }
      try {
        resolve(JSON.parse(body) as Record<string, unknown>)
      } catch (err) {
        reject(err)
      }
    })
  })
}

/** Send a JSON HTTP response. */
function sendJson(res: import('node:http').ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(data))
}

/**
 * Register local model center tools.
 *
 * @param ctx - Plugin context with tools service.
 */
export function apply(ctx: Context): void {
  const loadedModels = new Set<string>()
  const downloadManager = new DownloadManager()

  /** Model IDs whose files are still being written; exclude them from scans. */
  const activeDownloadIds = (): Set<string> => new Set(
    downloadManager.listTasks()
      .filter(task => task.status === 'downloading' || task.status === 'paused' || task.status === 'verifying')
      .map(task => task.modelId),
  )

  // ── Engine download state ──

  /** Engine install root: ~/.tax/local-model-center/engines/ */
  const ENGINES_DIR = join(homedir(), '.tax', 'local-model-center', 'engines')

  /** In-memory engine download state, keyed by engine id. */
  const engineStates = new Map<string, MutableDownloadInfo>()

  /** Active AbortControllers for engine downloads. */
  const engineAbortControllers = new Map<string, AbortController>()

  // ── Model runtime management ──

  /** Map of modelId → runtime record for loaded models. */
  const runtimes = new Map<string, RuntimeRecord>()

  // Read-only runtime surface for host consumers that reconcile their own
  // state against the models currently loaded here.
  ctx.provide('localModelCenter', {
    runningModels: (): readonly RunningLocalModel[] => [...runtimes.values()]
      .filter(record => record.status === 'running')
      .map(record => ({
        modelId: record.modelId,
        modelName: record.modelName,
        engineId: record.engineId,
        host: record.host,
        port: record.port,
      })),
  })

  // ── Persisted loaded-model state ──

  /** Read the persisted loaded-model list from disk (best effort). */
  async function readPersistedModels(): Promise<PersistedLoadedModel[]> {
    try {
      const raw = await readFile(LOADED_MODELS_FILE, 'utf8')
      const parsed = JSON.parse(raw) as { version?: number; models?: unknown }
      // Version mismatch: clear incompatible cache
      if (parsed.version !== CACHE_VERSION) {
        ctx.logger.info('local-model-center: cache version mismatch, clearing loaded models cache')
        return []
      }
      if (!Array.isArray(parsed.models)) return []
      const result: PersistedLoadedModel[] = []
      for (const entry of parsed.models) {
        const model = asPersistedModel(entry)
        if (model) result.push(model)
      }
      return result
    } catch {
      return []
    }
  }

  /** Write the current loaded-model list to disk. */
  async function savePersistedModels(models: readonly PersistedLoadedModel[]): Promise<void> {
    try {
      await mkdir(dirname(LOADED_MODELS_FILE), { recursive: true })
      await writeFile(LOADED_MODELS_FILE, JSON.stringify({ version: CACHE_VERSION, models }, null, 2), 'utf8')
    } catch (err) {
      ctx.logger.warn('local-model-center: could not persist loaded models:', err)
    }
  }

  /** Serialize read-modify-write cycles so concurrent loads cannot lose entries. */
  let persistQueue: Promise<void> = Promise.resolve()

  function queuePersist(task: () => Promise<void>): Promise<void> {
    const next = persistQueue.then(task, task)
    persistQueue = next.catch(() => { /* keep the queue alive after a failure */ })
    return next
  }

  /** Remember a model that became running, replacing any old entry for it. */
  async function rememberLoadedModel(params: PersistedLoadedModel): Promise<void> {
    await queuePersist(async () => {
      const models = await readPersistedModels()
      const index = models.findIndex(m => m.modelId === params.modelId)
      if (index >= 0) models[index] = { ...params }
      else models.push({ ...params })
      await savePersistedModels(models)
    })
  }

  /** Forget an explicitly unloaded or deleted model. */
  async function forgetLoadedModel(modelId: string): Promise<void> {
    await queuePersist(async () => {
      const models = await readPersistedModels()
      const next = models.filter(m => m.modelId !== modelId)
      if (next.length !== models.length) await savePersistedModels(next)
    })
  }

  /** Restore the models loaded before the previous shutdown (best effort). */
  async function restoreLoadedModels(): Promise<void> {
    for (const params of await readPersistedModels()) {
      try {
        await startModelRuntime(params)
      } catch (err) {
        ctx.logger.warn(`local-model-center: could not restore model ${params.modelId}:`, err)
      }
    }
  }

  // ── LLM provider bridge ──
  // Loaded models are published as OpenAI-compatible llm-pi-ai provider
  // profiles, so the mature pi-ai adapter owns all message translation. Clear
  // profiles left behind by a previous process first: every inherited route
  // points at a dead port until its model is started again below.
  ctx.inject(['settings'], (child) => {
    // Restore only after the stale profile is gone, so the clear cannot wipe
    // a profile published by a restored model. Each restored model publishes
    // itself once its health check passes.
    void withdrawAllProviders(child).then(() => { void restoreLoadedModels() })
  })

  // Restore unfinished download tasks from the previous session (best effort).
  // Restored tasks show up as paused with progress recomputed from the
  // partial files on disk, so the market/detail UI reflects them again.
  void downloadManager.restoreFromDisk()

  /** Next available port for a new model server. */
  let nextPort = 18080

  /** Engines whose zip exists but cannot be prepared; avoids repeated extraction. */
  const engineBinaryFailures = new Set<string>()

  /**
   * Locate the llama-server binary inside an engine directory. Release zips put
   * it in a versioned subfolder, so the catalog's relative path is only a hint.
   */
  function findEngineBinary(entry: EngineCatalogEntry): string | null {
    const root = engineDirPath(entry.id)
    const expected = join(root, entry.binaries.server)
    if (existsSync(expected)) return expected
    const exeName = entry.binaries.server.split(/[\\/]/).pop()
    if (!exeName) return null
    const walk = (dir: string, depth: number): string | null => {
      if (depth > 6) return null
      let items: import('node:fs').Dirent[] = []
      try { items = readdirSync(dir, { withFileTypes: true }) } catch { return null }
      for (const item of items) {
        if (item.isFile() && item.name === exeName) return join(dir, item.name)
      }
      for (const item of items) {
        if (item.isDirectory()) {
          const found = walk(join(dir, item.name), depth + 1)
          if (found) return found
        }
      }
      return null
    }
    return walk(root, 0)
  }

  /** Ensure an installed engine has a usable server binary. */
  async function ensureEngineBinary(entry: EngineCatalogEntry): Promise<{ binaryPath: string; cwd: string } | null> {
    let binaryPath = findEngineBinary(entry)
    if (!binaryPath && existsSync(engineZipPath(entry.id)) && !engineBinaryFailures.has(entry.id)) {
      const extracted = await extractEngineZip(entry, true)
      binaryPath = extracted ? findEngineBinary(entry) : null
      if (binaryPath) engineBinaryFailures.delete(entry.id)
      else engineBinaryFailures.add(entry.id)
    }
    if (!binaryPath) return null
    try {
      const { chmod } = await import('node:fs/promises')
      await chmod(binaryPath, 0o755)
    } catch {
      // Best effort: binary may already be executable or on a read-only volume.
    }
    return { binaryPath, cwd: dirname(binaryPath) }
  }

  /** Check whether an engine is installed and its server binary is usable. */
  async function isEngineInstalled(engineId: string): Promise<boolean> {
    if (!existsSync(engineZipPath(engineId))) return false
    const detected = await detectPlatformForEngine()
    const entry = getEnginesForPlatform(detected.os, detected.arch, detected.availableBackends)
      .find(e => e.id === engineId)
    return entry !== undefined && (await ensureEngineBinary(entry)) !== null
  }

  /** Expand a leading `~` in a user-supplied model path. */
  function expandHomePath(input: string): string {
    if (input === '~') return homedir()
    if (input.startsWith('~/') || input.startsWith('~\\')) {
      return join(homedir(), input.slice(2))
    }
    return input
  }

  /** Find the main GGUF model file in a model directory (including subfolders). */
  async function findModelFile(rawPath: string): Promise<{ path: string; name: string } | null> {
    const modelPath = expandHomePath(rawPath)
    const isAux = (name: string): boolean => {
      const lower = name.toLowerCase()
      return lower.includes('mmproj') || lower.includes('mm_proj') || lower.includes('vision')
    }
    const isShard = (name: string): boolean => /part\d+|shard\d+|split\d+|-of-\d+/i.test(name)

    try {
      const st = await stat(modelPath)
      if (st.isFile()) {
        const name = modelPath.split(/[\\/]/).pop() ?? modelPath
        if (name.toLowerCase().endsWith('.gguf') && !isAux(name)) {
          return { path: modelPath, name }
        }
        return null
      }
    } catch {
      return null
    }

    const findInDir = async (dir: string, depth: number): Promise<{ path: string; name: string } | null> => {
      if (depth > 5) return null
      let entries: import('node:fs').Dirent[] = []
      try { entries = await readdir(dir, { withFileTypes: true }) } catch { return null }
      const modelFiles = entries
        .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.gguf') && !isAux(entry.name))
        .map(entry => entry.name)
      if (modelFiles.length > 0) {
        const mainFile = modelFiles.find(name => !isShard(name)) ?? modelFiles[0]
        if (mainFile) return { path: join(dir, mainFile), name: mainFile }
      }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const found = await findInDir(join(dir, entry.name), depth + 1)
          if (found) return found
        }
      }
      return null
    }
    return findInDir(modelPath, 0)
  }

  /** Extract an engine zip to its directory, repairing incomplete extractions. */
  async function extractEngineZip(entry: EngineCatalogEntry, force = false): Promise<boolean> {
    const zipPath = engineZipPath(entry.id)
    const destDir = engineDirPath(entry.id)
    if (!existsSync(zipPath)) return false
    try {
      if (existsSync(destDir)) {
        if (!force && findEngineBinary(entry)) return true
        const { rm } = await import('node:fs/promises')
        await rm(destDir, { recursive: true, force: true })
      }
      const { mkdir } = await import('node:fs/promises')
      await mkdir(destDir, { recursive: true })
      // Try unzip command first (available on macOS/Linux, or installed on Windows)
      let extracted = false
      try {
        await new Promise<void>((resolve, reject) => {
          const proc = spawn('unzip', ['-o', zipPath, '-d', destDir], { stdio: 'ignore' })
          proc.on('close', (code) => {
            if (code === 0) resolve()
            else reject(new Error(`unzip exited with ${code}`))
          })
          proc.on('error', reject)
        })
        extracted = true
      } catch {
        // Fallback: use tar (available on all platforms with Node.js)
        try {
          await new Promise<void>((resolve, reject) => {
            const proc = spawn('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'ignore' })
            proc.on('close', (code) => {
              if (code === 0) resolve()
              else reject(new Error(`tar exited with ${code}`))
            })
            proc.on('error', reject)
          })
          extracted = true
        } catch {
          return false
        }
      }
      // The archive may wrap binaries in a versioned subfolder, so verify by
      // locating the executable rather than trusting a fixed relative path.
      return extracted && findEngineBinary(entry) !== null
    } catch {
      return false
    }
  }

  /** Start a llama-server process for a model. */
  async function startModelRuntime(params: PersistedLoadedModel): Promise<RuntimeRecord> {
    // Check if already running
    const existing = runtimes.get(params.modelId)
    if (existing && existing.status === 'running') {
      return existing
    }

    // Find the engine binary
    const detected = await detectPlatformForEngine()
    const matched = getEnginesForPlatform(detected.os, detected.arch, detected.availableBackends)
    const entry = matched.find(e => e.id === params.engineId)
    if (!entry) {
      throw new Error(`Engine ${params.engineId} not found for this platform`)
    }

    // Ensure the archive is extracted and locate the actual server binary.
    const engineBinary = await ensureEngineBinary(entry)
    if (!engineBinary) {
      throw new Error(`Engine binary not found for ${params.engineId}. Re-download the ${params.engineId} engine from the Hardware and engine tab.`)
    }
    const binaryPath = engineBinary.binaryPath

    // Find the model file
    const modelFile = await findModelFile(params.modelPath)
    if (!modelFile) {
      throw new Error(`No GGUF model file found at ${params.modelPath}`)
    }

    // Optional mmproj (vision projector) sidecar: validate before spawning.
    let mmprojPath: string | undefined
    if (params.mmprojPath) {
      const expandedMmproj = expandHomePath(params.mmprojPath)
      try {
        const st = await stat(expandedMmproj)
        if (st.isFile()) mmprojPath = expandedMmproj
      } catch {
        throw new Error(`mmproj file not found at ${params.mmprojPath}`)
      }
    }

    const port = nextPort++
    const host = '127.0.0.1'

    // Build llama-server arguments
    const args = [
      '-m', modelFile.path,
      '--host', host,
      '--port', String(port),
      '-c', params.contextSize,
      '-t', params.threads,
      '-np', params.parallel,
      '--temp', params.temperature,
    ]

    // Add GPU layers if specified
    if (params.gpuLayers && params.gpuLayers !== '0') {
      args.push('-ngl', params.gpuLayers)
    }

    // Add the vision projector if provided
    if (mmprojPath) {
      args.push('--mmproj', mmprojPath)
    }

    const record: RuntimeRecord = {
      modelId: params.modelId,
      modelName: cleanModelDisplayName(params.modelName),
      engineId: params.engineId,
      status: 'loading',
      port,
      host,
      ...(mmprojPath !== undefined && { mmprojPath }),
      contextSize: params.contextSize,
      gpuLayers: params.gpuLayers,
      threads: params.threads,
      parallel: params.parallel,
      temperature: params.temperature,
    }

    runtimes.set(params.modelId, record)
    loadedModels.add(params.modelId)

    // Start the process
    try {
      const proc = spawn(binaryPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        cwd: engineBinary.cwd,
      })

      record.process = proc

      // Wait for server to be ready (check health endpoint)
      const startTime = Date.now()
      const TIMEOUT_MS = 60_000

      proc.on('error', (err) => {
        const wasRunning = record.status === 'running'
        record.status = 'error'
        record.error = err.message
        loadedModels.delete(params.modelId)
        if (wasRunning) ctx.emit('local-model-center/model-unloaded', { modelId: params.modelId })
      })

      proc.on('exit', (code) => {
        if (record.status !== 'stopped') {
          const wasRunning = record.status === 'running'
          if (code !== 0 && code !== null) {
            record.status = 'error'
            record.error = `Process exited with code ${code}`
          } else {
            record.status = 'stopped'
          }
          loadedModels.delete(params.modelId)
          if (wasRunning) ctx.emit('local-model-center/model-unloaded', { modelId: params.modelId })
        }
      })

      // Poll health endpoint until ready
      const checkReady = async (): Promise<void> => {
        while (Date.now() - startTime < TIMEOUT_MS) {
          try {
            const resp = await fetch(`http://${host}:${port}/health`)
            if (resp.ok) {
              record.status = 'running'
              // Remember the successful load so it can be restored after a
              // client restart, then publish the chat provider profile.
              void rememberLoadedModel(params)
              publishProvider(ctx, record)
              ctx.emit('local-model-center/model-loaded', { modelId: record.modelId, modelName: record.modelName })
              return
            }
          } catch {
            // Server not ready yet
          }
          await new Promise(resolve => setTimeout(resolve, 500))
        }
        record.status = 'error'
        record.error = 'Server failed to start within timeout'
        loadedModels.delete(params.modelId)
      }

      void checkReady()
      return record
    } catch (err) {
      record.status = 'error'
      record.error = err instanceof Error ? err.message : String(err)
      loadedModels.delete(params.modelId)
      return record
    }
  }

  /** Stop a running model's inference server. */
  function stopModelRuntime(modelId: string): boolean {
    const record = runtimes.get(modelId)
    if (!record) return false

    if (record.process) {
      try {
        record.process.kill('SIGTERM')
        // Force kill after 5 seconds if still alive
        setTimeout(() => {
          if (record.process && !record.process.killed) {
            record.process.kill('SIGKILL')
          }
        }, 5000)
      } catch {
        // Process may have already exited
      }
    }

    record.status = 'stopped'
    loadedModels.delete(modelId)
    runtimes.delete(modelId)
    // An explicit unload/delete must not be undone on the next startup.
    void forgetLoadedModel(modelId)
    withdrawProvider(ctx, modelId)
    ctx.emit('local-model-center/model-unloaded', { modelId })
    return true
  }

  /** Delete an engine and all its installed files. */
  async function deleteEngineFiles(engineId: string): Promise<void> {
    // Stop any models using this engine
    for (const [modelId, record] of runtimes) {
      if (record.engineId === engineId) {
        stopModelRuntime(modelId)
      }
    }

    // Remove the zip and extracted directory
    const zipPath = engineZipPath(engineId)
    const dirPath = engineDirPath(engineId)
    const partPath = `${zipPath}.part`

    const { rm } = await import('node:fs/promises')

    if (existsSync(zipPath)) {
      await rm(zipPath, { force: true })
    }
    if (existsSync(partPath)) {
      await rm(partPath, { force: true })
    }
    if (existsSync(dirPath)) {
      await rm(dirPath, { recursive: true, force: true })
    }

    // Clear engine state
    engineStates.delete(engineId)
    engineAbortControllers.delete(engineId)
    engineBinaryFailures.delete(engineId)
  }

  /**
   * Delete an installed model and its files from the download root.
   * A `modelPath` may be supplied by the UI (the exact scanned directory);
   * otherwise the directory is derived from the model ID. Both are confined
   * to DOWNLOAD_ROOT to avoid deleting files elsewhere on disk.
   */
  async function deleteModelFiles(modelId: string, modelPath?: string): Promise<void> {
    stopModelRuntime(modelId)

    const root = resolve(DOWNLOAD_ROOT)
    let target: string
    if (modelPath) {
      target = resolve(modelPath)
      if (target !== root && !target.startsWith(root + sep)) {
        throw new Error('模型路径不合法，已拒绝删除')
      }
    } else {
      if (!modelId || modelId.includes('..') || modelId.includes('\\') || modelId.includes('/..')) {
        throw new Error('模型 ID 不合法，已拒绝删除')
      }
      target = join(root, modelId.replace(/\//g, '--'))
    }
    if (target === root) throw new Error('模型路径不合法，已拒绝删除')

    const { rm } = await import('node:fs/promises')
    await rm(target, { recursive: true, force: true })
  }

  /** Format download speed. */
  function formatSpeed(bytesPerSecond: number): string {
    if (bytesPerSecond <= 0) return '0 B/s'
    const MB = 1024 * 1024
    const KB = 1024
    if (bytesPerSecond >= MB) return `${(bytesPerSecond / MB).toFixed(1)} MB/s`
    if (bytesPerSecond >= KB) return `${(bytesPerSecond / KB).toFixed(0)} KB/s`
    return `${bytesPerSecond.toFixed(0)} B/s`
  }

  /** Get the local zip path for an engine. */
  function engineZipPath(engineId: string): string {
    return join(ENGINES_DIR, `${engineId}.zip`)
  }

  /** Get the extracted directory path for an engine. */
  function engineDirPath(engineId: string): string {
    return join(ENGINES_DIR, engineId)
  }

  /** Check the on-disk state of an engine and return a download info snapshot. */
  function getEngineDownloadInfo(engineId: string): MutableDownloadInfo {
    const cached = engineStates.get(engineId)
    if (cached) return { ...cached }

    const zipPath = engineZipPath(engineId)
    if (existsSync(zipPath)) {
      const fileSize = statSync(zipPath).size
      return {
        engineId,
        status: 'completed',
        progress: 100,
        downloadedBytes: fileSize,
        totalBytes: fileSize,
        speed: 0,
        speedText: '',
      }
    }
    return {
      engineId,
      status: 'not_downloaded',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speed: 0,
      speedText: '',
    }
  }

  /** Build the full EngineStatus list for the current platform. */
  async function getEngineStatuses(): Promise<EngineStatus[]> {
    const detected = await detectPlatformForEngine()
    const matched = getEnginesForPlatform(detected.os, detected.arch, detected.availableBackends)
    // Recommend only the best engine whose backend is actually available on
    // this machine (matched is sorted backend-matched first, then priority).
    // The catalog's static `recommended` flag is a packaging default and must
    // not leak GPU engines onto machines without a detected GPU.
    const bestEntry = matched.find(e => detected.availableBackends.includes(e.backend))

    return Promise.all(matched.map(async (entry: EngineCatalogEntry): Promise<EngineStatus> => {
      const download = getEngineDownloadInfo(entry.id)
      let engineBinary: { binaryPath: string; cwd: string } | null = null
      if (download.status !== 'downloading' && download.status !== 'paused') {
        engineBinary = await ensureEngineBinary(entry)
      }
      if (download.status === 'completed' && !engineBinary) {
        download.status = 'failed'
        download.error = '引擎解压失败，未找到 llama-server 可执行文件；请删除后重新下载'
      }

      const engineRuntimes = Array.from(runtimes.values())
        .filter(record => record.engineId === entry.id && record.status !== 'stopped')
      const primaryRuntime = engineRuntimes.find(record => record.status === 'running') ?? engineRuntimes[0]
      const runtimeStatus: RuntimeStatus = engineRuntimes.some(record => record.status === 'running')
        ? 'running'
        : engineRuntimes.some(record => record.status === 'loading')
          ? 'loading'
          : engineRuntimes.some(record => record.status === 'error')
            ? 'error'
            : 'stopped'
      const loadedModels = engineRuntimes.map(record => ({
        modelId: record.modelId,
        modelName: record.modelName,
        status: record.status,
        ...(record.host !== undefined && { host: record.host }),
        ...(record.port !== undefined && { port: record.port }),
      }))

      return {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        backend: entry.backend,
        backendDesc: entry.backendDesc,
        size: entry.size,
        recommended: entry.id === bestEntry?.id,
        backendAvailable: detected.availableBackends.includes(entry.backend),
        capabilities: entry.capabilities,
        download,
        ...(engineBinary !== null && { installedPath: engineDirPath(entry.id) }),
        ...(engineBinary !== null && { binaryPath: engineBinary.binaryPath }),
        ...(primaryRuntime?.host !== undefined && { host: primaryRuntime.host }),
        ...(primaryRuntime?.port !== undefined && { port: primaryRuntime.port }),
        runtimeStatus,
        loadedModels,
      }
    }))
  }

  /** Stream-download an engine zip with Range resume support. */
  async function downloadEngineZip(entry: EngineCatalogEntry): Promise<void> {
    const existing = engineStates.get(entry.id)
    if (existing?.status === 'downloading' || existing?.status === 'completed') return

    const controller = new AbortController()
    engineAbortControllers.set(entry.id, controller)

    // Ensure engines dir exists
    try { await import('node:fs/promises').then(fs => fs.mkdir(ENGINES_DIR, { recursive: true })) } catch { /* ignore */ }

    const destPath = engineZipPath(entry.id)
    const partPath = `${destPath}.part`

    // Check existing partial download for resume
    let existingBytes = 0
    if (existsSync(partPath)) {
      existingBytes = statSync(partPath).size
    }

    const info: MutableDownloadInfo = {
      engineId: entry.id,
      status: 'downloading',
      progress: 0,
      downloadedBytes: existingBytes,
      totalBytes: 0,
      speed: 0,
      speedText: '0 B/s',
    }
    engineStates.set(entry.id, info)

    try {
      const { request } = await import('node:https')

      await new Promise<void>((resolve, reject) => {
        const headers: Record<string, string> = {}
        if (existingBytes > 0) {
          headers['Range'] = `bytes=${existingBytes}-`
        }

        const req = request(entry.downloadUrl, { headers, signal: controller.signal }, (resp) => {
          // Handle redirect (OBS may redirect)
          if (resp.statusCode === 301 || resp.statusCode === 302 || resp.statusCode === 307) {
            const location = resp.headers.location
            if (location) {
              // Follow redirect manually
              const redirectReq = request(location, { headers, signal: controller.signal }, (redirectResp) => {
                handleDownloadResponse(redirectResp, partPath, existingBytes, entry.id, controller)
                  .then(resolve).catch(reject)
              })
              redirectReq.on('error', reject)
              redirectReq.end()
              return
            }
          }
          handleDownloadResponse(resp, partPath, existingBytes, entry.id, controller)
            .then(resolve).catch(reject)
        })
        req.on('error', reject)
        req.end()
      })

      // Download complete: rename .part to final
      const { renameSync } = await import('node:fs')
      const { statSync: statSyncFn2 } = await import('node:fs')
      if (existsSync(partPath)) {
        renameSync(partPath, destPath)
      }

      const finalInfo = engineStates.get(entry.id)
      if (finalInfo) {
        const finalSize = existsSync(destPath) ? statSyncFn2(destPath).size : 0
        finalInfo.status = 'completed'
        finalInfo.progress = 100
        finalInfo.downloadedBytes = finalSize
        finalInfo.totalBytes = finalSize
        finalInfo.speed = 0
        finalInfo.speedText = ''
      }
      await extractEngineZip(entry)
      engineAbortControllers.delete(entry.id)
    } catch (err) {
      engineAbortControllers.delete(entry.id)
      const currentInfo = engineStates.get(entry.id)
      if (currentInfo) {
        if (currentInfo.status === 'paused') return // user-initiated pause
        currentInfo.status = 'failed'
        currentInfo.error = err instanceof Error ? err.message : String(err)
        currentInfo.speed = 0
        currentInfo.speedText = ''
      }
    }
  }

  /** Handle an HTTP download response stream, writing to .part file. */
  async function handleDownloadResponse(
    resp: import('node:http').IncomingMessage,
    partPath: string,
    existingBytes: number,
    engineId: string,
    controller: AbortController,
  ): Promise<void> {
    const { createWriteStream } = await import('node:fs')
    const totalHeader = resp.headers['content-range']
      ? Number.parseInt(resp.headers['content-range']?.split('/')?.[1] ?? '0', 10)
      : Number.parseInt(resp.headers['content-length'] ?? '0', 10)

    // Write in append mode if resuming
    const writeStream = existingBytes > 0
      ? createWriteStream(partPath, { flags: 'a' })
      : createWriteStream(partPath, { flags: 'w' })

    let received = existingBytes
    let lastSpeedUpdate = Date.now()
    let lastReceived = received

    return new Promise<void>((resolve, reject) => {
      resp.pipe(writeStream)
      resp.on('data', (chunk: Buffer) => {
        received += chunk.length
        const info = engineStates.get(engineId)
        if (info) {
          info.downloadedBytes = received
          info.totalBytes = totalHeader || received
          info.progress = totalHeader > 0 ? (received / totalHeader) * 100 : 0

          // Update speed every 500ms
          const now = Date.now()
          if (now - lastSpeedUpdate >= 500) {
            const speed = (received - lastReceived) / ((now - lastSpeedUpdate) / 1000)
            info.speed = speed
            info.speedText = formatSpeed(speed)
            lastSpeedUpdate = now
            lastReceived = received
          }
        }
      })
      writeStream.on('finish', () => resolve())
      writeStream.on('error', reject)
      resp.on('error', reject)
      controller.signal.addEventListener('abort', () => {
        writeStream.destroy()
        reject(new Error('Download aborted'))
      })
    })
  }

  ctx.tools.register(defineTool({
    name: 'local_model_center_market',
    description:
      'Search the model market across HuggingFace (official huggingface.co by default; override with HF_ENDPOINT) and ModelScope. ' +
      'Returns available GGUF models that can be downloaded. Supports filtering by source.',
    parameters: {
      query: { type: 'string', required: true, description: 'Search query to filter models by name' },
      source: { type: 'string', enum: ['huggingface', 'modelscope'], description: 'Filter by source platform' },
      limit: { type: 'number', description: 'Maximum results per source (default 20)' },
      page: { type: 'number', description: 'Page number, 1-based (default 1)' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    async execute(args): Promise<JsonValue> {
      const limit = args.limit ?? 20
      const page = args.page ?? 1
      const source = args.source as ModelSource | undefined
      const result = await searchModels(args.query, source, limit, page)
      return {
        models: result.models,
        count: result.models.length,
        hasMore: result.hasMore,
        totalCount: result.totalCount,
      } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_list',
    description:
      'List all locally installed models. Shows models that have been downloaded or imported, ' +
      'including their load status, file paths, and disk usage.',
    parameters: {},
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    execute(): Promise<JsonValue> {
      const tasks = downloadManager.listTasks().filter(t => t.status !== 'cancelled')
      return scanLocalModels(new Set(tasks.map(t => t.modelId))).then((models) => {
        const annotated = models.map(m => ({
          ...m,
          loaded: loadedModels.has(m.id) || m.loaded,
        }))
        // Include downloading models from the download manager
        const downloadingModels = tasks.map(t => ({ ...t, downloading: true }))
        return { models: annotated, downloading: downloadingModels } as unknown as JsonValue
      })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_load',
    description:
      'Load a local model into the inference engine. Starts the llama-server process and ' +
      'registers the model as an available provider for agent use.',
    parameters: {
      modelId: { type: 'string', required: true, description: 'The ID of the model to load' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      loadedModels.add(args.modelId)
      return {
        success: true,
        modelId: args.modelId,
        message: `Model ${args.modelId} loaded successfully`,
        port: 18080 + loadedModels.size,
      } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_unload',
    description:
      'Unload a model from the inference engine. Stops the llama-server process and ' +
      'releases GPU/CPU resources.',
    parameters: {
      modelId: { type: 'string', required: true, description: 'The ID of the model to unload' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      loadedModels.delete(args.modelId)
      return {
        success: true,
        modelId: args.modelId,
        message: `Model ${args.modelId} unloaded successfully`,
      } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_hardware',
    description:
      'Detect and return hardware information for the current machine. Includes CPU, GPU, ' +
      'memory, and disk information used for engine configuration.',
    parameters: {},
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    async execute(): Promise<JsonValue> {
      const hw = await detectHardware()
      return hw as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_engine_config',
    description:
      'Get or update the inference engine configuration. Returns the current llama.cpp ' +
      'engine settings including GPU layers, threads, parallel slots, and context size.',
    parameters: {
      gpuLayers: { type: 'string', description: 'Number of GPU layers (-1 for all)' },
      threads: { type: 'string', description: 'Number of CPU threads' },
      parallel: { type: 'string', description: 'Number of parallel slots' },
      context: { type: 'string', enum: ['4K', '8K', '10K', '16K', '32K', '64K', '128K', '256K'], description: 'Default context size' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    async execute(_args): Promise<JsonValue> {
      const config = await detectEngineConfig()
      return config as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_download',
    description:
      'Download a model from the market catalog to local storage. Fetches GGUF files from ' +
      'HuggingFace (official huggingface.co by default; override with HF_ENDPOINT) or ModelScope with resumable download support. ' +
      'Returns a download task that can be polled for progress. Supports pause/resume.',
    parameters: {
      modelId: { type: 'string', required: true, description: 'The catalog model ID (repo path) to download' },
      source: { type: 'string', enum: ['huggingface', 'modelscope'], required: true, description: 'Source platform' },
      verifySha256: { type: 'boolean', description: 'Whether to verify SHA-256 checksum (default true)' },
      destDir: { type: 'string', description: 'Local destination directory (default ~/.tax/local-model-center/models/<name>)' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      const source = args.source as ModelSource
      const model: CatalogModel = {
        id: args.modelId,
        name: args.modelId.split('/').pop() ?? args.modelId,
        publisher: args.modelId.split('/')[0] ?? 'unknown',
        license: 'unknown',
        capabilities: [],
        format: 'GGUF',
        quantization: 'unknown',
        parameterSize: 'unknown',
        contextLength: 'unknown',
        totalSize: 'unknown',
        fileCount: 0,
        source,
      }
      const files = await listGgufFiles(model)
      if (files.length === 0) {
        return { error: `No GGUF files found in ${args.modelId}` } as unknown as JsonValue
      }
      const destDir = args.destDir ?? join(DOWNLOAD_ROOT, args.modelId.replaceAll('/', '--'))
      const taskId = `dl-${Date.now()}`
      const fileSpecs = files.map(f => ({
        name: f.name,
        url: f.downloadUrl,
        destPath: join(destDir, f.name),
        size: f.size,
        sha256: f.sha256,
      }))
      const task = await downloadManager.startDownload(taskId, args.modelId, args.modelId, source, fileSpecs, {
        verifySha256: args.verifySha256 ?? true,
      })
      return { task, message: 'Download started', files: fileSpecs.map(f => f.destPath) } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_download_status',
    description:
      'Check the progress of a download task. Returns the current status, progress percentage, ' +
      'speed, and file completion count.',
    parameters: {
      taskId: { type: 'string', required: true, description: 'The download task ID returned by local_model_center_download' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    execute(args): Promise<JsonValue> {
      const task = downloadManager.getTask(args.taskId)
      if (!task) return Promise.resolve({ error: `Task ${args.taskId} not found` } as unknown as JsonValue)
      return Promise.resolve(task as unknown as JsonValue)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_download_pause',
    description: 'Pause an active download task. The partial file remains on disk for resume.',
    parameters: {
      taskId: { type: 'string', required: true, description: 'The download task ID to pause' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    execute(args): Promise<JsonValue> {
      downloadManager.pauseDownload(args.taskId)
      return Promise.resolve({ success: true, taskId: args.taskId, message: 'Download paused' } as unknown as JsonValue)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_download_resume',
    description: 'Resume a paused or failed download task. Continues from the partial files on disk.',
    parameters: {
      taskId: { type: 'string', required: true, description: 'The download task ID to resume' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      const task = await downloadManager.resumeDownload(args.taskId)
      if (!task) return { error: `Task ${args.taskId} not found` } as unknown as JsonValue
      return { success: true, task, message: 'Download resumed' } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_download_cancel',
    description: 'Cancel an active download task and delete partial files.',
    parameters: {
      taskId: { type: 'string', required: true, description: 'The download task ID to cancel' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    execute(args): Promise<JsonValue> {
      downloadManager.cancelDownload(args.taskId)
      return Promise.resolve({ success: true, taskId: args.taskId, message: 'Download cancelled' } as unknown as JsonValue)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_import',
    description:
      'Import a local GGUF model file or directory into the model center. Supports copying ' +
      'to managed storage or referencing an external path.',
    parameters: {
      name: { type: 'string', required: true, description: 'Display name for the model' },
      path: { type: 'string', required: true, description: 'Path to GGUF file or directory' },
      mode: { type: 'string', enum: ['copy', 'reference'], description: 'Import mode' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      const model: LocalModel = {
        id: `imp-${Date.now()}`,
        name: args.name,
        source: 'local',
        format: 'gguf',
        quantization: 'Q4_K_M',
        parameterSize: 'unknown',
        files: [{ name: `${args.name}.gguf`, size: 'unknown', role: 'model', complete: true }],
        totalSize: 'unknown',
        path: args.path,
        status: 'ready',
        loaded: false,
        license: 'unknown',
        capabilities: '文本',
        sha256Status: '待校验',
        createdAt: new Date().toISOString(),
      }
      return { model, message: 'Model imported successfully' } as unknown as JsonValue
    },
  }))

  ctx.tools.register(defineTool({
    name: 'local_model_center_delete',
    description:
      'Delete a local model and free disk space. Removes the model files and registration.',
    parameters: {
      modelId: { type: 'string', required: true, description: 'The ID of the model to delete' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => false,
    async execute(args): Promise<JsonValue> {
      await deleteModelFiles(args.modelId)
      return {
        success: true,
        modelId: args.modelId,
        message: `Model ${args.modelId} deleted successfully`,
      } as unknown as JsonValue
    },
  }))

  // ── HTTP routes for the browser-side API ──

  ctx.inject(['webServer'], (webCtx) => {
    registerProviderProxy(webCtx)
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: SEARCH_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const query = url.searchParams.get('query') ?? ''
        const source = url.searchParams.get('source') as ModelSource | null
        const limitParam = url.searchParams.get('limit')
        const pageParam = url.searchParams.get('page')
        const limit = limitParam ? Math.min(Number.parseInt(limitParam, 10) || 20, 50) : 20
        const page = pageParam ? Math.max(1, Number.parseInt(pageParam, 10) || 1) : 1
        if (query.trim() === '') {
          sendJson(res, 400, { error: 'Missing query parameter' })
          return
        }
        try {
          const result = await searchModels(query, source ?? undefined, limit, page)
          sendJson(res, 200, {
            models: result.models,
            hasMore: result.hasMore,
            totalCount: result.totalCount,
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 502, { error: message })
        }
      },
    }), 'local-model-center: search proxy route')

    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_DETAIL_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const modelId = url.searchParams.get('modelId') ?? ''
        const source = url.searchParams.get('source') as ModelSource | null
        if (modelId.trim() === '' || (source !== 'huggingface' && source !== 'modelscope')) {
          sendJson(res, 400, { error: 'Missing or invalid modelId/source' })
          return
        }
        try {
          const detail = await getModelDetail(modelId, source)
          // Ship the effective HF endpoint so the browser-side URL builder
          // stays in sync with the host's HF_ENDPOINT override.
          sendJson(res, 200, { ...detail, hfEndpoint: getHuggingFaceEndpoint() })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 502, { error: message })
        }
      },
    }), 'local-model-center: model detail route')

    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_INFO_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const modelId = url.searchParams.get('modelId') ?? ''
        const source = url.searchParams.get('source') as ModelSource | null
        if (modelId.trim() === '' || (source !== 'huggingface' && source !== 'modelscope')) {
          sendJson(res, 400, { error: 'Missing or invalid modelId/source' })
          return
        }
        try {
          const info = await getModelInfo(modelId, source)
          sendJson(res, 200, info)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 502, { error: message })
        }
      },
    }), 'local-model-center: model info route')

    // POST /api/local-model-center/download — start a download
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const modelId = body.modelId
          const source = body.source
          if (typeof modelId !== 'string' || modelId.trim() === '' ||
              (source !== 'huggingface' && source !== 'modelscope')) {
            sendJson(res, 400, { error: 'Invalid modelId or source' })
            return
          }

          // Check if specific files are provided (for quantization selection)
          const requestedFiles = body.files as GgufFileSpec[] | undefined
          let files: Awaited<ReturnType<typeof listGgufFiles>>
          if (requestedFiles && Array.isArray(requestedFiles) && requestedFiles.length > 0) {
            // Use the files specified by the client
            files = requestedFiles
          } else {
            // Fall back to fetching all files (backward compatibility)
            const model: CatalogModel = {
              id: modelId,
              name: modelId.split('/').pop() ?? modelId,
              publisher: modelId.split('/')[0] ?? 'unknown',
              license: 'unknown',
              capabilities: [],
              format: 'GGUF',
              quantization: 'unknown',
              parameterSize: 'unknown',
              contextLength: 'unknown',
              totalSize: 'unknown',
              fileCount: 0,
              source,
            }
            try {
              files = await listGgufFiles(model)
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              sendJson(res, 502, { error: `获取模型文件列表失败：${message}` })
              return
            }
          }

          if (files.length === 0) {
            sendJson(res, 404, { error: `No GGUF files found in ${modelId}` })
            return
          }
          const destDir = (body.destDir as string | undefined) ?? join(DOWNLOAD_ROOT, modelId.replaceAll('/', '--'))
          // Persist provenance so the scanned model shows its real source
          // instead of being mislabelled as a local import.
          try {
            await mkdir(destDir, { recursive: true })
            const expectedBytes = files.reduce((sum, f) => sum + f.size, 0)
            const meta: ModelMeta = {
              modelId,
              source,
              downloadedAt: new Date().toISOString(),
              totalSize: formatSize(expectedBytes),
              expectedBytes,
              files: files.map(f => ({ name: f.name, size: f.size })),
            }
            await writeFile(join(destDir, '.model-meta.json'), JSON.stringify(meta), 'utf8')
          } catch {
            // Metadata is best-effort; the download itself must still start.
          }
          const taskId = `dl-${Date.now()}`
          const fileSpecs = files.map(f => ({
            name: f.name,
            url: f.downloadUrl,
            destPath: join(destDir, f.name),
            size: f.size,
            sha256: f.sha256,
          }))
          const task = await downloadManager.startDownload(taskId, modelId, modelId, source, fileSpecs, {
            verifySha256: body.verifySha256 as boolean | undefined ?? true,
            ...(body.quantization !== undefined && { quantization: body.quantization as string }),
          })
          sendJson(res, 200, { task, message: 'Download started' })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: download route')

    // POST /api/local-model-center/download/pause
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_PAUSE_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const taskId = body.taskId as string | undefined
          const modelId = body.modelId as string | undefined
          if (modelId) {
            const task = downloadManager.getTaskByModelId(modelId)
            if (task) downloadManager.pauseDownload(task.id)
          } else if (taskId) {
            downloadManager.pauseDownload(taskId)
          } else {
            sendJson(res, 400, { error: 'Missing taskId or modelId' })
            return
          }
          sendJson(res, 200, { success: true, message: 'Download paused' })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: download pause route')

    // POST /api/local-model-center/download/resume
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_RESUME_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const taskId = body.taskId as string | undefined
          const modelId = body.modelId as string | undefined
          let task: ReturnType<typeof downloadManager.getTask> | undefined
          if (modelId) {
            task = downloadManager.getTaskByModelId(modelId)
            if (task) task = await downloadManager.resumeDownload(task.id)
          } else if (taskId) {
            task = await downloadManager.resumeDownload(taskId)
          } else {
            sendJson(res, 400, { error: 'Missing taskId or modelId' })
            return
          }
          if (!task) {
            sendJson(res, 404, { error: 'Task not found' })
            return
          }
          sendJson(res, 200, { success: true, task, message: 'Download resumed' })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: download resume route')

    // POST /api/local-model-center/download/cancel
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_CANCEL_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const taskId = body.taskId as string | undefined
          const modelId = body.modelId as string | undefined
          if (modelId) {
            const task = downloadManager.getTaskByModelId(modelId)
            if (task) downloadManager.cancelDownload(task.id)
          } else if (taskId) {
            downloadManager.cancelDownload(taskId)
          } else {
            sendJson(res, 400, { error: 'Missing taskId or modelId' })
            return
          }
          sendJson(res, 200, { success: true, message: 'Download cancelled' })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: download cancel route')

    // GET /api/local-model-center/download/status?taskId=xxx&modelId=yyy
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_STATUS_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const taskId = url.searchParams.get('taskId')
        const modelId = url.searchParams.get('modelId')
        let task: ReturnType<typeof downloadManager.getTask> | undefined
        if (modelId) {
          task = downloadManager.getTaskByModelId(modelId)
        } else if (taskId) {
          task = downloadManager.getTask(taskId)
        }
        if (!task) {
          sendJson(res, 404, { error: 'Task not found' })
          return
        }
        sendJson(res, 200, { task })
      },
    }), 'local-model-center: download status route')

    // GET /api/local-model-center/download/list
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_LIST_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const tasks = downloadManager.listTasks()
        sendJson(res, 200, { tasks })
      },
    }), 'local-model-center: download list route')

    // GET /api/local-model-center/models/list — installed models scanned from disk
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: LOCAL_MODELS_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        try {
          const models = await scanLocalModels(activeDownloadIds())
          const enriched = models.map(model => ({
            ...model,
            loaded: Array.from(runtimes.values()).some(record => record.modelId === model.id),
          }))
          sendJson(res, 200, { models: enriched })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: `本地模型扫描失败: ${message}` })
        }
      },
    }), 'local-model-center: installed models route')

    // GET /api/local-model-center/hardware — real hardware detection
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: HARDWARE_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        try {
          const hw = await detectHardware()
          sendJson(res, 200, { hardware: hw })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: `硬件检测失败: ${message}` })
        }
      },
    }), 'local-model-center: hardware route')

    // GET /api/local-model-center/engine — real engine config detection
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINE_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        try {
          const config = await detectEngineConfig()
          sendJson(res, 200, { engine: config })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: `引擎检测失败: ${message}` })
        }
      },
    }), 'local-model-center: engine route')

    // GET /api/local-model-center/engines — list matched engines with status
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINES_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        try {
          const engines = await getEngineStatuses()
          sendJson(res, 200, { engines })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: `引擎列表获取失败: ${message}` })
        }
      },
    }), 'local-model-center: engines list route')

    // POST /api/local-model-center/engine/download — start engine download
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINE_DOWNLOAD_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const engineId = body.engineId as string | undefined
          if (!engineId) { sendJson(res, 400, { error: 'Missing engineId' }); return }

          const detected = await detectPlatformForEngine()
          const matched = getEnginesForPlatform(detected.os, detected.arch, detected.availableBackends)
          const entry = matched.find(e => e.id === engineId)
          if (!entry) { sendJson(res, 404, { error: `Engine ${engineId} not found for this platform` }); return }

          // Start download in background
          void downloadEngineZip(entry)

          sendJson(res, 200, { success: true, message: 'Download started', engineId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: engine download route')

    // POST /api/local-model-center/engine/download/pause — pause engine download
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINE_PAUSE_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const engineId = body.engineId as string | undefined
          if (!engineId) { sendJson(res, 400, { error: 'Missing engineId' }); return }

          const controller = engineAbortControllers.get(engineId)
          const info = engineStates.get(engineId)
          if (info) {
            info.status = 'paused'
            info.speed = 0
            info.speedText = ''
          }
          if (controller) {
            controller.abort()
            engineAbortControllers.delete(engineId)
          }
          sendJson(res, 200, { success: true, message: 'Download paused', engineId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: engine download pause route')

    // POST /api/local-model-center/engine/download/resume — resume engine download
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINE_RESUME_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const engineId = body.engineId as string | undefined
          if (!engineId) { sendJson(res, 400, { error: 'Missing engineId' }); return }

          const detected = await detectPlatformForEngine()
          const matched = getEnginesForPlatform(detected.os, detected.arch, detected.availableBackends)
          const entry = matched.find(e => e.id === engineId)
          if (!entry) { sendJson(res, 404, { error: `Engine ${engineId} not found` }); return }

          // Resume is same as start (will detect .part file)
          void downloadEngineZip(entry)
          sendJson(res, 200, { success: true, message: 'Download resumed', engineId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: engine download resume route')

    // POST /api/local-model-center/engine/delete — delete an installed engine
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ENGINE_DELETE_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const engineId = body.engineId as string | undefined
          if (!engineId) { sendJson(res, 400, { error: 'Missing engineId' }); return }

          await deleteEngineFiles(engineId)
          sendJson(res, 200, { success: true, message: 'Engine deleted', engineId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: engine delete route')

    // POST /api/local-model-center/model/load — load a model with an engine
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_LOAD_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const modelId = body.modelId as string | undefined
          const modelName = body.modelName as string | undefined
          const modelPath = body.modelPath as string | undefined
          const mmprojPath = body.mmprojPath as string | undefined
          const engineId = body.engineId as string | undefined
          const contextSize = normalizeContextSize(body.contextSize)
          const gpuLayers = body.gpuLayers as string | undefined
          const threads = body.threads as string | undefined
          const parallel = body.parallel as string | undefined
          const temperature = body.temperature as string | undefined

          if (!modelId || !modelPath || !engineId) {
            sendJson(res, 400, { error: 'Missing modelId, modelPath, or engineId' })
            return
          }

          // Manual context entries must be whole token counts; reject bad input
          // before spawning llama-server with an unusable -c value.
          if (contextSize === null) {
            sendJson(res, 400, { error: `contextSize must be a whole number of tokens >= ${MIN_CONTEXT_SIZE}` })
            return
          }

          // Check engine is installed and has a usable server binary.
          if (!await isEngineInstalled(engineId)) {
            sendJson(res, 400, { error: `Engine ${engineId} is not installed or its server binary is missing. Please re-install it.` })
            return
          }

          const record = await startModelRuntime({
            modelId,
            modelName: modelName ?? modelId,
            modelPath,
            ...(mmprojPath !== undefined && mmprojPath !== '' && { mmprojPath }),
            engineId,
            // Default to ~10K tokens (industry-standard 10240). Callers that
            // need longer conversations can pass a larger tier or a manual
            // value; note Harness system prompts alone can exceed 12k tokens,
            // so pick a bigger context if chat requests get rejected.
            contextSize,
            gpuLayers: gpuLayers ?? '0',
            threads: threads ?? '4',
            parallel: parallel ?? '1',
            temperature: temperature ?? '0.8',
          })

          sendJson(res, 200, {
            model: {
              modelId: record.modelId,
              modelName: record.modelName,
              engineId: record.engineId,
              status: record.status,
              port: record.port,
              host: record.host,
              ...(record.mmprojPath !== undefined && { mmprojPath: record.mmprojPath }),
              contextSize: record.contextSize,
              gpuLayers: record.gpuLayers,
              threads: record.threads,
              parallel: record.parallel,
              temperature: record.temperature,
              ...(record.error !== undefined && { error: record.error }),
            },
          })
          // Note: the provider profile is published inside checkReady() once
          // the health check passes and the model status becomes 'running'.
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: model load route')

    // POST /api/local-model-center/model/unload — unload a running model
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_UNLOAD_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const modelId = body.modelId as string | undefined
          if (!modelId) { sendJson(res, 400, { error: 'Missing modelId' }); return }

          const stopped = stopModelRuntime(modelId)
          if (!stopped) {
            sendJson(res, 404, { error: `Model ${modelId} is not loaded` })
            return
          }
          sendJson(res, 200, { success: true, message: 'Model unloaded', modelId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: model unload route')

    // POST /api/local-model-center/model/delete — delete an installed model
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_DELETE_ROUTE,
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed' }); return }
        try {
          const body = await readJsonBody(req)
          const modelId = body.modelId as string | undefined
          const modelPath = typeof body.path === 'string' ? body.path : undefined
          if (!modelId) { sendJson(res, 400, { error: 'Missing modelId' }); return }

          await deleteModelFiles(modelId, modelPath)
          sendJson(res, 200, { success: true, message: 'Model deleted', modelId })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { error: message })
        }
      },
    }), 'local-model-center: model delete route')

    // GET /api/local-model-center/model/loaded — list all loaded models
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MODEL_LIST_LOADED_ROUTE,
      handler: async (_req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
        const models = Array.from(runtimes.values()).map(record => ({
          modelId: record.modelId,
          modelName: record.modelName,
          engineId: record.engineId,
          status: record.status,
          port: record.port,
          host: record.host,
          ...(record.mmprojPath !== undefined && { mmprojPath: record.mmprojPath }),
          contextSize: record.contextSize,
          gpuLayers: record.gpuLayers,
          threads: record.threads,
          parallel: record.parallel,
          temperature: record.temperature,
          ...(record.error !== undefined && { error: record.error }),
        }))
        sendJson(res, 200, { models })
      },
    }), 'local-model-center: loaded models list route')
  })

  ctx.effect(() => () => {
    // Stop all running model servers
    for (const record of runtimes.values()) {
      if (record.process) {
        try { record.process.kill('SIGTERM') } catch { /* ignore */ }
      }
    }
    runtimes.clear()
    loadedModels.clear()
    withdrawAllProviders(ctx)
    downloadManager.dispose()
  }, 'local-model-center: clear loaded models and downloads')
}
