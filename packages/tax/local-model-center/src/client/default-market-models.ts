/**
 * Hardcoded default market models. When the market search box is empty, these
 * entries are shown directly (no live search) for both ModelScope and
 * HuggingFace, so the market tab always starts with a curated catalog. File
 * metadata for the detail dialog is still fetched live through `api.ts`, so
 * only the repo id and display info are pinned here.
 *
 * Both entries are the unsloth GGUF conversions of the official Qwen3.5
 * models; the same repo id exists on ModelScope and HuggingFace.
 *
 * @module @deepseek-ai/dsh-local-model-center/client/default-market-models
 */

import type { MarketCatalogModel } from './api.ts'

/**
 * Default catalog entries shown when no search query is entered. Each entry's
 * repo exists on the given source; downloads and details resolve live by id.
 */
export const defaultMarketModels: readonly MarketCatalogModel[] = [
  // ── ModelScope defaults (unsloth) ──
  {
    id: 'unsloth/Qwen3.5-2B-GGUF',
    name: 'LuoGe-Qwen3.5-2B-GGUF',
    publisher: 'unsloth',
    license: 'apache-2.0',
    capabilities: ['text', 'tools', 'vision'],
    format: 'GGUF',
    quantization: 'Q4_K_M',
    parameterSize: '2B',
    contextLength: '262144',
    totalSize: 'unknown',
    fileCount: 0,
    source: 'modelscope',
  },
  {
    id: 'unsloth/Qwen3.5-0.8B-GGUF',
    name: 'LuoGe-Qwen3.5-0.8B-GGUF',
    publisher: 'unsloth',
    license: 'apache-2.0',
    capabilities: ['text', 'tools', 'vision'],
    format: 'GGUF',
    quantization: 'Q4_K_M',
    parameterSize: '0.8B',
    contextLength: '262144',
    totalSize: 'unknown',
    fileCount: 0,
    source: 'modelscope',
  },
  // ── HuggingFace defaults (unsloth) ──
  {
    id: 'unsloth/Qwen3.5-2B-GGUF',
    name: 'LuoGe-Qwen3.5-2B-GGUF',
    publisher: 'unsloth',
    license: 'apache-2.0',
    capabilities: ['text', 'tools', 'vision'],
    format: 'GGUF',
    quantization: 'Q4_K_M',
    parameterSize: '2B',
    contextLength: '262144',
    totalSize: 'unknown',
    fileCount: 0,
    source: 'huggingface',
  },
  {
    id: 'unsloth/Qwen3.5-0.8B-GGUF',
    name: 'LuoGe-Qwen3.5-0.8B-GGUF',
    publisher: 'unsloth',
    license: 'apache-2.0',
    capabilities: ['text', 'tools', 'vision'],
    format: 'GGUF',
    quantization: 'Q4_K_M',
    parameterSize: '0.8B',
    contextLength: '262144',
    totalSize: 'unknown',
    fileCount: 0,
    source: 'huggingface',
  },
]

/**
 * Get the hardcoded default models for one source.
 * @param source - the selected market source.
 * @returns the default entries for that source.
 */
export function defaultModelsFor(source: 'modelscope' | 'huggingface'): readonly MarketCatalogModel[] {
  return defaultMarketModels.filter(model => model.source === source)
}
