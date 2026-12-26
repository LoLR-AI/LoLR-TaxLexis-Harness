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
  getModelInfo,
  type ModelSource,
  type SearchModelsResult,
  type ModelInfo,
} from './providers/index.ts'

export {
  searchHuggingFace,
  listHuggingFaceGgufFiles,
  huggingFaceDownloadUrl,
  getHuggingFaceProxyUrl,
  getHuggingFaceEndpoint,
  type HuggingFaceSearchResult,
} from './providers/huggingface.ts'

export {
  searchModelScope,
  listModelScopeGgufFiles,
  modelScopeDownloadUrl,
  type ModelScopeSearchResult,
} from './providers/modelscope.ts'
