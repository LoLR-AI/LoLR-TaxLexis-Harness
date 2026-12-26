/**
 * ModelScope (Alibaba DAMO) provider: searches and resolves GGUF models.
 * Search uses the public OpenAPI `GET /openapi/v1/models` with
 * `filter.library=gguf`, which needs no token and returns real pagination.
 *
 * @module @deepseek-ai/dsh-local-model-center/providers/modelscope
 */

import type { CatalogModel, GgufFileGroup, GgufFileSpec } from '../../core/types.ts'

/** ModelScope file resolve and download API base URL. */
const MS_DOWNLOAD = 'https://modelscope.cn/api/v1'

/** ModelScope OpenAPI base URL used for model search. */
const MS_OPENAPI = 'https://modelscope.cn/openapi/v1'

/**
 * ModelScope API token, read from the `MODELSCOPE_TOKEN` environment
 * variable. Required for OpenAPI authenticated access.
 */
const MS_TOKEN = process.env.MODELSCOPE_TOKEN ?? ''

/**
 * Build headers for a ModelScope model-library request, including the bearer
 * token when configured. The `Origin` header is required because ModelScope's
 * CSRF protection rejects state-changing requests without a browser origin
 * with `400 CSRF token mismatch!` (Node's fetch sends no Origin by default).
 */
function msHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Origin: 'https://www.modelscope.cn',
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  }
  if (MS_TOKEN) headers.Authorization = `Bearer ${MS_TOKEN}`
  return headers
}

/** Extract a readable error message from a non-2xx ModelScope response. */
async function msResponseError(resp: Response, prefix: string): Promise<Error> {
  let detail = ''
  try {
    const body = await resp.json() as { Message?: string; msg?: string; message?: string }
    detail = body.Message ?? body.msg ?? body.message ?? ''
  } catch {
    // Response was not JSON; status text is enough.
  }
  return new Error(detail ? `${prefix}: ${detail}` : `${prefix}: ${resp.status} ${resp.statusText}`)
}

/** A file entry from the ModelScope repo files API. */
interface MsFileEntry {
  readonly Name: string
  readonly Path: string
  readonly Size: number
  readonly Type: string
  readonly IsLFS: boolean
  /** SHA-256 digest of the file content, exposed by the repo files API. */
  readonly Sha256?: string
}

/** Model entry returned by the ModelScope OpenAPI search endpoint. */
interface MsOpenApiModel {
  readonly id: string
  readonly display_name?: string
  readonly license?: string
  readonly tasks?: readonly string[]
  readonly tags?: readonly string[]
  readonly file_size?: number
  readonly params?: number
}

/** Search response from `GET /openapi/v1/models`. */
interface MsOpenApiResponse {
  readonly success?: boolean
  readonly message?: string
  readonly data?: {
    readonly models?: readonly MsOpenApiModel[] | null
    readonly page_number?: number
    readonly page_size?: number
    readonly total_count?: number
  }
}

/** Detect capabilities from OpenAPI task and tag labels. */
function capabilitiesFromMs(model: MsOpenApiModel): string[] {
  const caps: string[] = ['text']
  const name = model.display_name ?? model.id ?? ''
  const labels = [...(model.tags ?? []), ...(model.tasks ?? [])]
    .map(label => label.toLowerCase())
  if (labels.some(label => label.includes('vision') || label.includes('vl')) ||
      name.toLowerCase().includes('vl')) caps.push('vision')
  caps.push('tools')
  return caps
}

/** Parse parameter size from model id or name. */
function paramSizeFromId(id: string): string {
  const match = id.match(/(\d+(?:\.\d+)?)\s*b/i)
  return match ? `${match[1]}B` : 'unknown'
}

/** Extract quantization label from file path. Uses subdirectory name directly. */
function quantFromPath(path: string, name: string): string {
  // Use subdirectory name as quantization label (e.g. "Q4_K_M" from "Q4_K_M/model.gguf")
  if (path.includes('/')) {
    const dir = path.slice(0, path.lastIndexOf('/')).split('/').pop()
    if (dir) return dir
  }
  // Fallback: use filename without extension
  return name.replace(/\.gguf$/i, '')
}

/** Search result including pagination metadata. */
export interface ModelScopeSearchResult {
  /** Catalog models matching the query. */
  readonly models: CatalogModel[]
  /** Total number of models matching the query, or -1 if unknown. */
  readonly totalCount: number
}

/**
 * Search ModelScope's OpenAPI for GGUF models matching the query.
 * @param query - search text.
 * @param limit - page size (default 20).
 * @param page - 1-based page number (default 1).
 * @returns catalog models and total count.
 * @throws {Error} if the request fails.
 */
export async function searchModelScope(
  query: string,
  limit = 20,
  page = 1,
): Promise<ModelScopeSearchResult> {
  const url = `${MS_OPENAPI}/models?search=${encodeURIComponent(query)}&page_size=${limit}&page_number=${page}&filter.library=gguf`
  let resp: Response
  try {
    resp = await fetch(url, { headers: msHeaders() })
  } catch (err) {
    throw new Error(`ModelScope 搜索失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接后重试`)
  }
  if (!resp.ok) throw await msResponseError(resp, 'ModelScope search failed')
  const body = await resp.json() as MsOpenApiResponse
  if (body.success === false) {
    throw new Error(`ModelScope search error: ${body.message ?? 'unknown error'}`)
  }
  const data = body.data
  const rawModels = data?.models ?? []
  const totalCount = typeof data?.total_count === 'number' && data.total_count > 0
    ? data.total_count
    : -1

  // File metadata (quantization, file count, size) is loaded on demand by the
  // detail endpoint; keep the search response lightweight.
  const models: CatalogModel[] = []
  for (const entry of rawModels) {
    const modelId = entry.id
    if (!modelId) continue
    models.push({
      id: modelId,
      name: entry.display_name || modelId.split('/').pop() || modelId,
      publisher: modelId.split('/')[0] ?? 'unknown',
      license: entry.license ?? 'unknown',
      capabilities: capabilitiesFromMs(entry),
      format: 'GGUF',
      quantization: 'unknown',
      parameterSize: paramSizeFromId(modelId),
      contextLength: 'unknown',
      totalSize: 'unknown',
      fileCount: 0,
      source: 'modelscope',
    })
  }
  return { models, totalCount }
}

/**
 * Fetch license and capability labels for one model by id, used to enrich the
 * hardcoded default catalog entries without a full search. Uses the legacy
 * model-info API `GET /api/v1/models/{modelId}`.
 * @param modelId - the full model id (e.g. `LoLRAI/LoLR-TaxLexis-beta-v0.8`).
 * @returns license string and capability labels.
 * @throws {Error} if the request fails.
 */
export async function getModelScopeModelInfo(modelId: string): Promise<{ license: string; capabilities: string[] }> {
  const url = `${MS_DOWNLOAD}/models/${modelId}`
  let resp: Response
  try {
    resp = await fetch(url, { headers: msHeaders() })
  } catch (err) {
    throw new Error(`ModelScope 模型信息获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接后重试`)
  }
  if (!resp.ok) throw await msResponseError(resp, 'ModelScope model info failed')
  const body = await resp.json() as {
    Code?: number | string
    Success?: boolean
    Message?: string
    Data?: {
      License?: string
      Tasks?: readonly ({ Name?: string } | string)[]
      Tags?: readonly string[]
    }
  }
  const code = body.Code
  const codeOk = code === undefined || code === 0 || code === 200 ||
    code === 'Success' || code === 'success'
  if (!codeOk || body.Success === false) {
    throw new Error(`ModelScope 模型信息获取失败：${body.Message ?? `code ${String(code)}`}`)
  }
  const data = body.Data
  const labels: MsOpenApiModel = {
    id: modelId,
    tasks: (data?.Tasks ?? [])
      .map(task => typeof task === 'string' ? task : task.Name ?? '')
      .filter(name => name !== ''),
    tags: data?.Tags ?? [],
  }
  return {
    license: data?.License ?? 'unknown',
    capabilities: capabilitiesFromMs(labels),
  }
}

/** Select one runnable quantization group (mmproj sidecars are excluded). */
function selectGgufFiles(files: readonly MsFileEntry[]): MsFileEntry[] {
  const ggufFiles = files.filter(f => f.Type === 'blob' &&
    (f.Path || f.Name).toLowerCase().endsWith('.gguf'))
  const isAux = (path: string): boolean => /mmproj|mm_proj/i.test(path)
  const isDraft = (path: string): boolean => /(^|\/)MTP\//i.test(path)

  const groups = new Map<string, MsFileEntry[]>()
  for (const file of ggufFiles) {
    const path = file.Path || file.Name
    if (isAux(path) || isDraft(path)) continue
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    const quant = quantFromPath(path, file.Name)
    const key = dir || `root:${quant}`
    const group = groups.get(key) ?? []
    group.push(file)
    groups.set(key, group)
  }

  const candidates = Array.from(groups.entries())
  if (candidates.length === 0) return []
  const priority = (key: string): number => {
    const lower = key.toLowerCase()
    if (lower.includes('q4_k_m')) return 0
    if (lower.includes('q4_k_s')) return 1
    if (lower.includes('q5_k_m')) return 2
    if (lower.includes('q8_0')) return 3
    if (lower.includes('iq4_xs')) return 4
    return 10
  }
  candidates.sort((a, b) => {
    const priorityDiff = priority(a[0]) - priority(b[0])
    if (priorityDiff !== 0) return priorityDiff
    const sizeA = a[1].reduce((sum, file) => sum + (file.Size ?? 0), 0)
    const sizeB = b[1].reduce((sum, file) => sum + (file.Size ?? 0), 0)
    return sizeA - sizeB
  })
  return [...candidates[0]?.[1] ?? []]
}

/**
 * List a runnable set of GGUF files in a ModelScope model repo.
 * The API hides quantizations in subdirectories, so `Recursive=true` is
 * required; only one quantization group is returned to avoid downloading
 * every variant of a model.
 * @param modelId - the full model id (e.g. `Qwen/Qwen2.5-7B-Instruct`).
 * @returns local names, sizes, and download URLs for the selected files.
 * @throws {Error} if the request fails.
 */
export async function listModelScopeGgufFiles(modelId: string): Promise<readonly GgufFileSpec[]> {
  const url = `${MS_DOWNLOAD}/models/${modelId}/repo/files?Revision=master&Recursive=true`
  let resp: Response
  try {
    resp = await fetch(url, { headers: msHeaders() })
  } catch (err) {
    throw new Error(`ModelScope 文件列表获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接后重试`)
  }
  if (!resp.ok) throw await msResponseError(resp, 'ModelScope file list failed')
  const body = await resp.json() as {
    Code?: number | string
    Success?: boolean
    Message?: string
    Data?: { Files?: readonly MsFileEntry[] }
  }
  // ModelScope's legacy API returns Code 200 (with Message="success") on OK.
  const code = body.Code
  const codeOk = code === undefined || code === 0 || code === 200 ||
    code === 'Success' || code === 'success'
  if (!codeOk || body.Success === false) {
    throw new Error(`ModelScope 文件列表获取失败：${body.Message ?? `code ${String(code)}`}`)
  }
  const files = body.Data?.Files
  if (!Array.isArray(files)) {
    throw new Error(`ModelScope 文件列表格式异常：${modelId}`)
  }
  return selectGgufFiles(files).map(file => ({
    // Flatten to the basename so the local model directory is directly
    // scannable; the full repo path is still used for the download URL.
    name: file.Name,
    size: file.Size,
    downloadUrl: modelScopeDownloadUrl(modelId, file.Path || file.Name),
    // Repo files API exposes the file's SHA-256 digest for verification.
    sha256: file.Sha256,
  }))
}

/**
 * List GGUF files grouped by quantization in a ModelScope repo.
 * Uses the subdirectory name from the API response as the quantization label,
 * falling back to filename parsing when no subdirectory is present.
 * @param modelId - the full model id.
 * @returns quantization groups with files.
 * @throws {Error} if the request fails.
 */
export async function listModelScopeGgufGroups(modelId: string): Promise<readonly GgufFileGroup[]> {
  const url = `${MS_DOWNLOAD}/models/${modelId}/repo/files?Revision=master&Recursive=true`
  let resp: Response
  try {
    resp = await fetch(url, { headers: msHeaders() })
  } catch (err) {
    throw new Error(`ModelScope 文件列表获取失败，网络异常：${err instanceof Error ? err.message : String(err)}。请检查网络连接后重试`)
  }
  if (!resp.ok) throw await msResponseError(resp, 'ModelScope file list failed')
  const body = await resp.json() as {
    Code?: number | string
    Success?: boolean
    Message?: string
    Data?: { Files?: readonly MsFileEntry[] }
  }
  const code = body.Code
  const codeOk = code === undefined || code === 0 || code === 200 ||
    code === 'Success' || code === 'success'
  if (!codeOk || body.Success === false) {
    throw new Error(`ModelScope 文件列表获取失败：${body.Message ?? `code ${String(code)}`}`)
  }
  const files = body.Data?.Files
  if (!Array.isArray(files)) {
    throw new Error(`ModelScope 文件列表格式异常：${modelId}`)
  }

  // Filter GGUF files and group by quantization
  const ggufFiles = files.filter(f => f.Type === 'blob' &&
    (f.Path || f.Name).toLowerCase().endsWith('.gguf'))

  const groups = new Map<string, GgufFileSpec[]>()

  for (const file of ggufFiles) {
    const path = file.Path || file.Name
    const quant = quantFromPath(path, file.Name)
    const group = groups.get(quant) ?? []
    group.push({
      name: file.Name,
      size: file.Size,
      downloadUrl: modelScopeDownloadUrl(modelId, path),
      // Repo files API exposes the file's SHA-256 digest for verification.
      sha256: file.Sha256,
    })
    groups.set(quant, group)
  }

  return Array.from(groups.entries()).map(([quantization, files]) => ({
    quantization,
    files,
    totalSize: files.reduce((sum, f) => sum + f.size, 0),
  }))
}

/**
 * Build the download URL for a single file from a ModelScope repo.
 * @param modelId - the full model id.
 * @param filePath - the file path within the repo.
 * @returns a URL that serves the file content.
 */
export function modelScopeDownloadUrl(modelId: string, filePath: string): string {
  return `${MS_DOWNLOAD}/models/${modelId}/repo?Revision=master&FilePath=${encodeURIComponent(filePath)}`
}
