/**
 * Catalog service: unified entry point for model search and file listing
 * across all supported providers (HuggingFace, ModelScope). Delegates to
 * the provider layer which performs the actual API calls.
 *
 * @module @deepseek-ai/dsh-local-model-center/market/catalog-service
 */

export {
  searchModels,
  listGgufFiles,
  type ModelSource,
  type SearchModelsResult,
} from './providers/index.ts'

export {
  searchHuggingFace,
  listHuggingFaceGgufFiles,
  huggingFaceDownloadUrl,
  getHuggingFaceProxyUrl,
  type HuggingFaceSearchResult,
} from './providers/huggingface.ts'

export {
  searchModelScope,
  listModelScopeGgufFiles,
  modelScopeDownloadUrl,
  type ModelScopeSearchResult,
} from './providers/modelscope.ts'
