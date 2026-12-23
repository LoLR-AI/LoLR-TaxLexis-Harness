/**
 * Display types for installed-model cards on the my-models tab. The rows
 * themselves come from the Host over `/api/local-model-center/models/list`;
 * these types only describe how provenance and capability chips render.
 */

/** Capability a model or catalog entry declares. */
export type ModelCapability = 'text' | 'tools' | 'vision'

/** Chip row entries below one installed-model card. */
export type InstalledModelBadge =
  | { readonly kind: 'files'; readonly count: number }
  | { readonly kind: 'files-of'; readonly present: number; readonly total: number }
  | { readonly kind: 'verify-source' }
  | { readonly kind: 'verify-local' }
  | { readonly kind: 'capability'; readonly value: ModelCapability }

/** Provenance line below one installed-model card. */
export type InstalledModelSource =
  | { readonly kind: 'huggingface'; readonly importedAt: string }
  | { readonly kind: 'modelscope'; readonly importedAt: string }
  | { readonly kind: 'local-external' }
  | { readonly kind: 'huggingface-missing-mmproj'; readonly importedAt: string }
