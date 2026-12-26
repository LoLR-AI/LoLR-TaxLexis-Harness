/**
 * Provider index: unifies HuggingFace and ModelScope search behind a single
 * {@link searchModels} entry point so callers need no per-source branching.
 *
 * @module @deepseek-ai/dsh-local-model-center/providers
 */

import type { CatalogModel, GgufFileGroup, GgufFileSpec } from '../../core/types.ts'
import { searchHuggingFace, listHuggingFaceGgufFiles, listHuggingFaceGgufGroups, getHuggingFaceModelInfo, type HuggingFaceSearchResult } from './huggingface.ts'
import { searchModelScope, listModelScopeGgufFiles, listModelScopeGgufGroups, getModelScopeModelInfo, type ModelScopeSearchResult } from './modelscope.ts'

export { searchHuggingFace, listHuggingFaceGgufFiles, listHuggingFaceGgufGroups, huggingFaceDownloadUrl, getHuggingFaceProxyUrl, getHuggingFaceEndpoint, getHuggingFaceModelInfo } from './huggingface.ts'
export type { HfQuantGroup } from './huggingface.ts'
export { searchModelScope, listModelScopeGgufFiles, listModelScopeGgufGroups, modelScopeDownloadUrl, getModelScopeModelInfo } from './modelscope.ts'
export type { HuggingFaceSearchResult, ModelScopeSearchResult }

/** The sources supported by the provider layer. */
export type ModelSource = 'huggingface' | 'modelscope'

/** Paginated search result merging models from one or both sources. */
export interface SearchModelsResult {
  /** Catalog models from the queried source(s). */
  readonly models: CatalogModel[]
  /** Total count of matching models from the source(s), or -1 if unknown. */
  readonly totalCount: number
  /** Whether there are more pages available. */
  readonly hasMore: boolean
}

/** Split a free-text query into lowercase tokens. */
function queryTokens(query: string): string[] {
  return query.toLowerCase().split(/\s+/).map(token => token.trim()).filter(token => token.length > 0)
}

/** Check that every query token appears somewhere in the model metadata. */
function matchesQuery(model: CatalogModel, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true
  const haystack = [
    model.id,
    model.name,
    model.publisher,
    model.quantization,
    model.parameterSize,
    ...model.capabilities,
  ].join(' ').toLowerCase()
  return tokens.every(token => haystack.includes(token))
}

/**
 * Apply the keyword filter to catalog models. Some provider APIs ignore the
 * search parameter, so keyword filtering is always enforced locally before
 * results reach the UI. Neither provider exposes a format filter driven by
 * the UI, so format is not filtered here.
 */
function filterByQuery(
  models: readonly CatalogModel[],
  query: string,
): CatalogModel[] {
  const tokens = queryTokens(query)
  return models.filter(model => matchesQuery(model, tokens))
}

/**
 * Search models across one or both sources with pagination. A failed source is
 * always reported to the caller so the UI can clear stale results and show the
 * reason instead of silently displaying an incomplete or empty list.
 * @param query - search text.
 * @param source - which source to search; omit to search both.
 * @param limit - per-source result limit (page size).
 * @param page - 1-based page number.
 * @returns merged catalog models with pagination metadata.
 * @throws {Error} if any queried source fails.
 */
export async function searchModels(
  query: string,
  source?: ModelSource,
  limit = 20,
  page = 1,
): Promise<SearchModelsResult> {
  if (source === 'huggingface') {
    const result = await searchHuggingFace(query, limit, page)
    return {
      models: filterByQuery(result.models, query),
      totalCount: result.totalCount,
      hasMore: result.models.length >= limit,
    }
  }
  if (source === 'modelscope') {
    const result = await searchModelScope(query, limit, page)
    return {
      models: filterByQuery(result.models, query),
      totalCount: result.totalCount,
      hasMore: result.totalCount > 0
        ? page * limit < result.totalCount
        : result.models.length >= limit,
    }
  }
  // Search both sources
  const [hf, ms] = await Promise.allSettled([
    searchHuggingFace(query, limit, page),
    searchModelScope(query, limit, page),
  ])
  const errors = [hf, ms]
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map(result => result.reason instanceof Error ? result.reason.message : String(result.reason))
  if (errors.length > 0) throw new Error(errors.join('；'))

  const results: CatalogModel[] = []
  let hasMore = false
  if (hf.status === 'fulfilled') {
    results.push(...hf.value.models)
    if (hf.value.models.length >= limit) hasMore = true
  }
  if (ms.status === 'fulfilled') {
    results.push(...ms.value.models)
    if (ms.value.totalCount > 0 ? page * limit < ms.value.totalCount : ms.value.models.length >= limit) hasMore = true
  }
  return {
    models: filterByQuery(results, query),
    totalCount: -1,
    hasMore,
  }
}

/**
 * List downloadable GGUF files for a catalog model from its source.
 * @param model - the catalog model to inspect.
 * @returns file entries with name, size, and downloadUrl.
 */
export async function listGgufFiles(
  model: CatalogModel,
): Promise<readonly GgufFileSpec[]> {
  if (model.source === 'huggingface') return listHuggingFaceGgufFiles(model.id)
  if (model.source === 'modelscope') return listModelScopeGgufFiles(model.id)
  return []
}

/** License and capability labels resolved live for one model by id. */
export interface ModelInfo {
  readonly license: string
  readonly capabilities: readonly string[]
}

/**
 * Resolve license and capabilities for a single model by id, used to enrich
 * the hardcoded default catalog entries without a full search.
 * @param modelId - the full model/repo id.
 * @param source - which platform hosts the repo.
 * @returns license string and capability labels.
 * @throws {Error} if the provider request fails.
 */
export async function getModelInfo(modelId: string, source: ModelSource): Promise<ModelInfo> {
  if (source === 'huggingface') return getHuggingFaceModelInfo(modelId)
  return getModelScopeModelInfo(modelId)
}

/** A downloadable GGUF file shown in the model detail dialog. */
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

/** On-demand details for one catalog model. */
export interface ModelDetail {
  readonly id: string
  readonly source: ModelSource
  readonly fileCount: number
  readonly totalSize: string
  readonly quantGroups: readonly ModelDetailQuantGroup[]
}

/** Format a byte count as a human-readable size string. */
function detailFormatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  return `${bytes} B`
}

/**
 * Resolve file metadata for a single model on demand, used by the detail dialog
 * so that search itself never needs a per-model request.
 */
export async function getModelDetail(
  modelId: string,
  source: ModelSource,
): Promise<ModelDetail> {
  let groups: readonly GgufFileGroup[]

  if (source === 'huggingface') {
    groups = await listHuggingFaceGgufGroups(modelId)
  } else if (source === 'modelscope') {
    groups = await listModelScopeGgufGroups(modelId)
  } else {
    groups = []
  }

  const totalBytes = groups.reduce((sum, g) => sum + g.totalSize, 0)
  const fileCount = groups.reduce((sum, g) => sum + g.files.length, 0)

  return {
    id: modelId,
    source,
    fileCount,
    totalSize: totalBytes > 0 ? detailFormatSize(totalBytes) : 'unknown',
    quantGroups: groups.map(g => ({
      quantization: g.quantization,
      files: g.files.map(f => ({ name: f.name, size: f.size, downloadUrl: f.downloadUrl, sha256: f.sha256 })),
      totalSize: g.totalSize > 0 ? detailFormatSize(g.totalSize) : 'unknown',
      totalBytes: g.totalSize,
    })),
  }
}
