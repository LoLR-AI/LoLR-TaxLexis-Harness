/**
 * Hardcoded default market models. When the market search box is empty, these
 * entries are shown directly (no live search) for both ModelScope and
 * HuggingFace, so the market tab always starts with a curated catalog.
 *
 * Each entry only pins the repo id and source platform (plus an optional
 * display-name override for branding). Everything else is derived locally
 * from the id (name, publisher, parameter size) or resolved live by id:
 * file metadata through the detail route, license/capabilities through the
 * model-info route.
 *
 * @module @deepseek-ai/dsh-local-model-center/client/default-market-models
 */

import type { MarketCatalogModel } from './api.ts'

/** Minimal pinned configuration for one default market entry. */
export interface DefaultModelConfig {
  /** Full repo id (`namespace/name`) on the source platform. */
  readonly id: string
  /** Which platform hosts the repo. */
  readonly source: 'huggingface' | 'modelscope'
  /** Optional display-name override (e.g. branding); defaults to the repo name. */
  readonly name?: string
}

/**
 * Default catalog entries shown when no search query is entered. Only the
 * repo id and source are required; downloads and details resolve live by id.
 */
export const defaultModelConfigs: readonly DefaultModelConfig[] = [
  // ── ModelScope default (LoLRAI) ──
  { id: 'LoLRAI/LoLR-TaxLexis-beta-v0.8', source: 'modelscope' },
  // ── HuggingFace default ──
  { id: 'LoLR-AI/LoLR-TaxLexis-beta-v0.8', source: 'huggingface' },
]

/** Parse a parameter size from a repo id like `Qwen3.5-2B-GGUF`. */
function paramSizeFromId(id: string): string {
  const match = id.match(/(\d+(?:\.\d+)?)\s*b/i)
  return match ? `${match[1]}B` : 'unknown'
}

/**
 * Expand one minimal config into a full catalog entry. Locally derivable
 * fields are filled immediately; license/capabilities start as placeholders
 * and are enriched live by the market panel through the model-info route.
 * @param config - the pinned repo id, source and optional name override.
 * @returns a catalog model ready for card rendering.
 */
export function expandDefaultModel(config: DefaultModelConfig): MarketCatalogModel {
  return {
    id: config.id,
    name: config.name ?? config.id.split('/').pop() ?? config.id,
    publisher: config.id.split('/')[0] ?? 'unknown',
    license: 'unknown',
    capabilities: ['text'],
    format: 'GGUF',
    quantization: 'unknown',
    parameterSize: paramSizeFromId(config.id),
    contextLength: 'unknown',
    totalSize: 'unknown',
    fileCount: 0,
    source: config.source,
  }
}

/**
 * Get the hardcoded default models for one source.
 * @param source - the selected market source.
 * @returns the default entries for that source.
 */
export function defaultModelsFor(source: 'modelscope' | 'huggingface'): readonly MarketCatalogModel[] {
  return defaultModelConfigs
    .filter(config => config.source === source)
    .map(expandDefaultModel)
}