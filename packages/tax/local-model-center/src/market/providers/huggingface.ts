/**
 * HuggingFace Hub provider: searches and resolves GGUF model entries through
 * the official `huggingface.co` endpoint by default. Set the `HF_ENDPOINT`
 * environment variable (e.g. `https://hf-mirror.com`) to route API and file
 * requests through a mirror inside networks that block the origin directly.
 *
 * Proxy support: if the local machine has an `HTTPS_PROXY` or `https_proxy`
 * environment variable, search and download requests route through it. If the
 * proxy or mirror connection fails, the caller surfaces a network error.
 *
 * @module @deepseek-ai/dsh-local-model-center/providers/huggingface
 */

import type { CatalogModel, GgufFileGroup, GgufFileSpec } from '../../core/types.ts'

/** Official HuggingFace Hub base URL, used when `HF_ENDPOINT` is not set. */
const HF_OFFICIAL = 'https://huggingface.co'

/**
 * Hub base URL for API and file resolves. Defaults to the official endpoint;
 * override with `HF_ENDPOINT` (e.g. `https://hf-mirror.com`) to use a mirror.
 * Trailing slashes are stripped so path joins stay well-formed.
 */
const HF_BASE = (process.env.HF_ENDPOINT?.trim() || HF_OFFICIAL).replace(/\/+$/, '')

/**
 * Proxy URL read from `HTTPS_PROXY` or `https_proxy` env var. When set, all
 * requests to HuggingFace route through this proxy so downloads work behind a
 * corporate or personal proxy without mirror-specific configuration.
 */
const PROXY_URL = process.env.HTTPS_PROXY ?? process.env.https_proxy ?? process.env.HTTP_PROXY ?? process.env.http_proxy ?? ''

/**
 * Lazily created, shared proxy dispatcher. Building a ProxyAgent per search
 * result used to add substantial overhead to every query.
 */
let dispatcherPromise: Promise<unknown> | undefined

function getDispatcher(): Promise<unknown> | undefined {
  if (!PROXY_URL) return undefined
  if (!dispatcherPromise) {
    dispatcherPromise = import('undici')
      .then(({ ProxyAgent }) => new ProxyAgent(PROXY_URL))
      .catch(() => undefined)
  }
  return dispatcherPromise
}

/**
 * Build fetch options, including a proxy dispatcher if `PROXY_URL` is set.
 * Node 24+ supports `dispatcher` on `fetch` via `undici`.
 * @returns fetch init options with proxy routing when configured.
 */
async function buildFetchOptions(init?: RequestInit): Promise<RequestInit> {
  const opts: RequestInit = { ...init }
  const dispatcher = await getDispatcher()
  // Node.js fetch accepts `dispatcher` via undici; RequestInit doesn't include it
  if (dispatcher) (opts as Record<string, unknown>).dispatcher = dispatcher
  return opts
}

/**
 * Fetch with a short retry for transient 5xx responses (e.g. 502 from the
 * mirror). Successful and client-error responses are returned immediately.
 */
async function fetchSearch(url: string, opts: RequestInit): Promise<Response> {
  let last: Response | undefined
  for (let attempt = 0; attempt < 3; attempt++) {
    let resp: Response
    try {
      resp = await fetch(url, opts)
    } catch (err) {
      if (attempt === 2) throw err
      continue
    }
    if (resp.ok || resp.status < 500) return resp
    last = resp
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)))
  }
  return last as Response
}

/** A file entry returned by the HuggingFace tree API. */
interface HfTreeEntry {
  readonly type: string
  readonly path: string
  readonly size?: number
  readonly lfs?: { readonly oid: string; readonly size: number }
}

/** Raw model object returned by the HuggingFace search API. */
interface HfModelRaw {
  readonly id: string
  readonly modelId?: string
  readonly downloads?: number
  readonly likes?: number
  readonly tags?: readonly string[]
  readonly pipeline_tag?: string
  readonly library_name?: string
}

/** Extract a license string from the tags array, if present. */
function licenseFromTags(tags?: readonly string[]): string {
  if (!tags) return 'unknown'
  const found = tags.find(tag => tag.startsWith('license:'))
  return found ? found.slice('license:'.length) : 'unknown'
}

/** Detect capability labels from pipeline tag and tags. */
function capabilitiesFromTags(raw: HfModelRaw): string[] {
  const caps: string[] = ['text']
  if (raw.tags?.includes('conversational') || raw.pipeline_tag === 'text-generation') caps.push('tools')
  if (raw.tags?.some(t => t.includes('vision') || t.includes('vl'))) caps.push('vision')
  return caps
}

/** Parse a parameter size from a model id like `Qwen2.5-7B-Instruct-GGUF`. */
function paramSizeFromId(id: string): string {
  const match = id.match(/(\d+(?:\.\d+)?)\s*b/i)
  return match ? `${match[1]}B` : 'unknown'
}

/** Search result including pagination metadata. */
export interface HuggingFaceSearchResult {
  /** Catalog models matching the query. */
  readonly models: CatalogModel[]
  /** Total number of models matching the query (from API), or -1 if unknown. */
  readonly totalCount: number
}

/**
 * Search HuggingFace Hub for GGUF models matching the query.
 * @param query - search text (model name or keyword).
 * @param limit - maximum number of results per page (default 20).
 * @param page - 1-based page number (default 1).
 * @returns catalog models and total count.
 * @throws {Error} if the request fails or the endpoint is unreachable.
 */
export async function searchHuggingFace(
  query: string,
  limit = 20,
  page = 1,
): Promise<HuggingFaceSearchResult> {
  const offset = (page - 1) * limit
  const url = `${HF_BASE}/api/models?search=${encodeURIComponent(query)}&limit=${limit}&filter=gguf${offset > 0 ? `&offset=${offset}` : ''}`
  const opts = await buildFetchOptions()
  let resp: Response
  try {
    resp = await fetchSearch(url, opts)
  } catch (err) {
    throw new Error(`HuggingFace 搜索失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接或代理设置后重试`)
  }
  if (!resp.ok) throw new Error(`HuggingFace search failed: ${resp.status} ${resp.statusText}`)

  // HuggingFace returns a JSON array directly, no total count header
  const payload = await resp.json() as unknown
  if (!Array.isArray(payload)) {
    throw new Error('HuggingFace 搜索结果格式异常，请稍后重试')
  }
  const raw = payload as HfModelRaw[]
  const totalCount = raw.length // API doesn't return a separate total count

  // File metadata (quantization, file count, size) is loaded on demand by the
  // detail endpoint; keep the search response lightweight.
  const models: CatalogModel[] = raw.map((entry) => {
    const id = entry.id
    return {
      id,
      name: id.split('/').pop() ?? id,
      publisher: id.split('/')[0] ?? 'unknown',
      license: licenseFromTags(entry.tags),
      capabilities: capabilitiesFromTags(entry),
      format: 'GGUF',
      quantization: 'unknown',
      parameterSize: paramSizeFromId(id),
      contextLength: 'unknown',
      totalSize: 'unknown',
      fileCount: 0,
      source: 'huggingface',
    }
  })
  return { models, totalCount }
}

/**
 * Fetch license and capability labels for one repo by id, used to enrich the
 * hardcoded default catalog entries without a full search.
 * @param repoId - the full repo id (e.g. `unsloth/Qwen3.5-2B-GGUF`).
 * @returns license string and capability labels.
 * @throws {Error} if the request fails.
 */
export async function getHuggingFaceModelInfo(repoId: string): Promise<{ license: string; capabilities: string[] }> {
  const url = `${HF_BASE}/api/models/${repoId}`
  const opts = await buildFetchOptions()
  let resp: Response
  try {
    resp = await fetchSearch(url, opts)
  } catch (err) {
    throw new Error(`HuggingFace 模型信息获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接或代理设置后重试`)
  }
  if (!resp.ok) throw new Error(`HuggingFace model info failed: ${resp.status} ${resp.statusText}`)
  const raw = await resp.json() as HfModelRaw
  return {
    license: licenseFromTags(raw.tags),
    capabilities: capabilitiesFromTags(raw),
  }
}

/**
 * Build the download URL for a single file from a HuggingFace repo.
 * @param repoId - the full repo id (e.g. `Qwen/Qwen2.5-7B-Instruct-GGUF`).
 * @param filePath - the file path within the repo (e.g. `qwen2.5-7b-instruct-q4_k_m.gguf`).
 * @returns a URL that serves the file content via the configured endpoint.
 */
export function huggingFaceDownloadUrl(repoId: string, filePath: string): string {
  return `${HF_BASE}/${repoId}/resolve/main/${filePath}`
}

/**
 * List GGUF files in a HuggingFace repo.
 * @param repoId - the full repo id.
 * @returns file paths ending in `.gguf`.
 * @throws {Error} if the request fails.
 */
export async function listHuggingFaceGgufFiles(repoId: string): Promise<readonly GgufFileSpec[]> {
  const treeUrl = `${HF_BASE}/api/models/${repoId}/tree/main`
  const opts = await buildFetchOptions()
  let resp: Response
  try {
    resp = await fetch(treeUrl, opts)
  } catch (err) {
    throw new Error(`HuggingFace 文件列表获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接或代理设置后重试`)
  }
  if (!resp.ok) throw new Error(`HuggingFace tree fetch failed: ${resp.status} ${resp.statusText}`)
  const treePayload = await resp.json() as unknown
  if (!Array.isArray(treePayload)) {
    throw new Error(`HuggingFace 文件列表格式异常：${repoId}`)
  }
  const tree = treePayload as HfTreeEntry[]
  return tree
    .filter(f => f.type === 'file' && typeof f.path === 'string' && f.path.endsWith('.gguf'))
    .map(f => ({
      // Keep the local layout flat; the remote URL still uses the full path.
      name: f.path.split(/[\\/]/).pop() ?? f.path,
      size: f.lfs?.size ?? f.size ?? 0,
      downloadUrl: huggingFaceDownloadUrl(repoId, f.path),
      // LFS oid is the file's SHA-256 digest; used to verify downloads.
      sha256: f.lfs?.oid,
    }))
}

/** Quantization group for HuggingFace files. */
export type HfQuantGroup = GgufFileGroup

/**
 * List GGUF files grouped by quantization in a HuggingFace repo.
 * Uses the subdirectory name from the API response as the quantization label,
 * falling back to filename parsing when no subdirectory is present.
 * @param repoId - the full repo id.
 * @returns quantization groups with files.
 * @throws {Error} if the request fails.
 */
export async function listHuggingFaceGgufGroups(repoId: string): Promise<readonly HfQuantGroup[]> {
  const treeUrl = `${HF_BASE}/api/models/${repoId}/tree/main`
  const opts = await buildFetchOptions()
  let resp: Response
  try {
    resp = await fetch(treeUrl, opts)
  } catch (err) {
    throw new Error(`HuggingFace 文件列表获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接或代理设置后重试`)
  }
  if (!resp.ok) throw new Error(`HuggingFace tree fetch failed: ${resp.status} ${resp.statusText}`)
  const treePayload = await resp.json() as unknown
  if (!Array.isArray(treePayload)) {
    throw new Error(`HuggingFace 文件列表格式异常：${repoId}`)
  }
  const tree = treePayload as HfTreeEntry[]

  // Collect GGUF files with their full paths to extract subdirectory names
  const ggufFiles = tree
    .filter(f => f.type === 'file' && typeof f.path === 'string' && f.path.endsWith('.gguf'))

  const groups = new Map<string, GgufFileSpec[]>()

  for (const file of ggufFiles) {
    // Use the subdirectory name as quantization label (e.g. "Q4_K_M" from "Q4_K_M/model.gguf")
    const dirName = file.path.includes('/')
      ? file.path.slice(0, file.path.lastIndexOf('/')).split('/').pop() ?? ''
      : ''
    const quant = dirName || (file.path.split(/[\\/]/).pop()?.replace(/\.gguf$/i, '') ?? 'unknown')
    const entry = {
      name: file.path.split(/[\\/]/).pop() ?? file.path,
      size: file.lfs?.size ?? file.size ?? 0,
      downloadUrl: huggingFaceDownloadUrl(repoId, file.path),
      // LFS oid is the file's SHA-256 digest; used to verify downloads.
      sha256: file.lfs?.oid,
    }
    const group = groups.get(quant) ?? []
    group.push(entry)
    groups.set(quant, group)
  }

  return Array.from(groups.entries()).map(([quantization, files]) => ({
    quantization,
    files,
    totalSize: files.reduce((sum, f) => sum + f.size, 0),
  }))
}

/**
 * Get the proxy URL configured for HuggingFace requests.
 * @returns the proxy URL string, or empty if none configured.
 */
export function getHuggingFaceProxyUrl(): string {
  return PROXY_URL
}

/**
 * Get the HuggingFace Hub base URL in effect (official by default, or the
 * `HF_ENDPOINT` override).
 * @returns the endpoint base URL without a trailing slash.
 */
export function getHuggingFaceEndpoint(): string {
  return HF_BASE
}
