/**
 * My models panel: stats strip, header actions, and installed-model cards.
 * Now supports real load/unload: clicking "Load" opens a dialog to pick an
 * installed engine and configure inference parameters (context size, GPU
 * layers, threads, etc.). After loading, the button switches to "Unload".
 * Loaded models become available as model providers in the chat interface.
 *
 * Download-in-progress models are also shown with live progress polling.
 */

import { useCallback, useEffect, useState } from 'react'
import type { LocalModelCenterKey } from '../locales.ts'
import type { InstalledModelBadge, InstalledModelSource } from '../installed-model-display.ts'
import {
  pauseDownload, resumeDownload, cancelDownload,
  startDownload, listInstalledModels, detectEngines, loadModel, unloadModel, deleteModel, listLoadedModels,
  type DownloadTaskSnapshot, type EngineStatus, type InstalledModel,
  type LoadedModelInfo, type LoadModelParams,
} from '../api.ts'
import styles from './LocalModelCenterSection.module.css'

/** Props of {@link ModelsPanel}: the bound section translator. */
export interface ModelsPanelProps {
  /** Section copy. */
  t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
  /** Download tasks from parent (shared state). */
  downloadTasks?: Record<string, DownloadTaskSnapshot>
  /** Download control callbacks from parent. */
  onPause?: (modelId: string) => void
  onResume?: (modelId: string) => void
  onCancel?: (modelId: string) => void
  /** Called when a new download task is created, to update shared state. */
  onTaskUpdate?: (modelId: string, task: DownloadTaskSnapshot) => void
}

/** Translate one installed-model provenance into its display line. */
function sourceLine(
  t: ModelsPanelProps['t'], source: InstalledModelSource,
): string {
  if (source.kind === 'huggingface') return t('sourceHuggingFace', { date: source.importedAt })
  if (source.kind === 'modelscope') return t('sourceModelScope', { date: source.importedAt })
  if (source.kind === 'local-external') return t('sourceLocalExternal')
  return t('sourceMissingMmproj', { date: source.importedAt })
}

/** Translate one chip row entry into its label. */
function badgeLabel(t: ModelsPanelProps['t'], badge: InstalledModelBadge): string {
  if (badge.kind === 'files') return t('filesCount', { count: badge.count })
  if (badge.kind === 'files-of') return t('filesOfTotal', { present: badge.present, total: badge.total })
  if (badge.kind === 'verify-source') return t('verifySource')
  if (badge.kind === 'verify-local') return t('verifyLocal')
  return badge.value === 'text' ? t('capText') : badge.value === 'tools' ? t('capTools') : t('capVision')
}

/** A model entry that can be loaded — either from mock data or a completed download. */
interface ModelEntry {
  readonly id: string
  readonly name: string
  readonly source: InstalledModelSource
  readonly format: string
  readonly quantization: string
  readonly badges: readonly InstalledModelBadge[]
  readonly status: 'ready' | 'incomplete'
  readonly path: string
  readonly size: string
  /** Fully downloaded GGUF files inside this model's directory. */
  readonly completeFiles: readonly ModelFileEntry[]
  /** Fully downloaded mmproj (vision projector) files, loadable optionally. */
  readonly mmprojFiles: readonly ModelFileEntry[]
}

/** One fully downloaded GGUF file the user can pick in the load dialog. */
interface ModelFileEntry {
  readonly name: string
  readonly size: string
  readonly role: 'model' | 'shard' | 'mmproj' | 'other'
  /** Exact on-disk path of the file. */
  readonly filePath: string
}

/** Pick the loadable GGUF files that are fully downloaded (complete). */
function buildCompleteFiles(model: InstalledModel): ModelFileEntry[] {
  return model.files
    .filter(file => file.role !== 'mmproj' && file.role !== 'other' && (file.complete ?? true))
    .map(file => ({
      name: file.name,
      size: file.size,
      role: file.role,
      filePath: `${model.path}/${file.name}`,
    }))
}

/** Pick the fully downloaded mmproj (vision projector) files. */
function buildMmprojFiles(model: InstalledModel): ModelFileEntry[] {
  return model.files
    .filter(file => file.role === 'mmproj' && (file.complete ?? true))
    .map(file => ({
      name: file.name,
      size: file.size,
      role: file.role,
      filePath: `${model.path}/${file.name}`,
    }))
}

/** Convert a Host-scanned installed model to a display entry. */
function localToEntry(model: InstalledModel): ModelEntry {
  const badges: InstalledModelBadge[] = [{ kind: 'files', count: model.files.length }]
  if (model.sha256Status.includes('校验')) badges.push({ kind: 'verify-source' })
  else badges.push({ kind: 'verify-local' })
  if (model.capabilities.toLowerCase().includes('vision')) {
    badges.push({ kind: 'capability', value: 'vision' })
  }
  return {
    id: model.id,
    name: model.name,
    source: model.source === 'huggingface' || model.source === 'modelscope'
      ? { kind: model.source, importedAt: model.createdAt.slice(0, 10) }
      : { kind: 'local-external' },
    format: model.format.toUpperCase(),
    quantization: model.quantization,
    badges,
    status: model.status === 'ready' ? 'ready' : 'incomplete',
    path: model.path,
    size: model.totalSize,
    completeFiles: buildCompleteFiles(model),
    mmprojFiles: buildMmprojFiles(model),
  }
}

/** Sum the human-readable sizes reported by the Host. */
function sumModelSizes(models: readonly ModelEntry[]): string {
  const units: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }
  const bytes = models.reduce((total, model) => {
    const match = model.size.match(/([\d.]+)\s*(B|KB|MB|GB|TB)/i)
    if (!match) return total
    const unit = units[match[2]?.toUpperCase() ?? 'B'] ?? 1
    return total + (Number.parseFloat(match[1] ?? '0') || 0) * unit
  }, 0)
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`
  return `${bytes} B`
}

/** Industry-standard context tiers in tokens (llama.cpp / LM Studio style). */
const CONTEXT_SIZE_PRESETS: readonly { value: string; label: string }[] = [
  { value: '4096', label: '4096 (4K)' },
  { value: '8192', label: '8192 (8K)' },
  { value: '10240', label: '10240 (10K)' },
  { value: '16384', label: '16384 (16K)' },
  { value: '32768', label: '32768 (32K)' },
  { value: '65536', label: '65536 (64K)' },
  { value: '131072', label: '131072 (128K)' },
  { value: '262144', label: '262144 (256K)' },
]

/** Default context window: ~10K tokens. */
const DEFAULT_CONTEXT_SIZE = '10240'

/** Smallest context llama-server accepts in practice. */
const MIN_CONTEXT_SIZE = 512

/** A manual context entry must be a whole token count >= {@link MIN_CONTEXT_SIZE}. */
function isValidContextSize(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number.parseInt(value.trim(), 10) >= MIN_CONTEXT_SIZE
}

/** Load model dialog: engine selector + parameter configuration. */
function LoadModelDialog(
  {
    t, model, engines, onConfirm, onCancel, loading,
  }: {
    t: ModelsPanelProps['t']
    model: ModelEntry
    engines: EngineStatus[]
    onConfirm: (params: LoadModelParams) => void | Promise<void>
    onCancel: () => void
    loading: boolean
  },
): React.ReactElement {
  const installedEngines = engines.filter(e => e.download.status === 'completed')
  const [engineId, setEngineId] = useState(installedEngines[0]?.id ?? '')
  const [selectedFile, setSelectedFile] = useState(model.completeFiles[0]?.filePath ?? '')
  const [selectedMmproj, setSelectedMmproj] = useState('')
  const [contextSize, setContextSize] = useState(DEFAULT_CONTEXT_SIZE)
  const [customContext, setCustomContext] = useState(false)
  const [gpuLayers, setGpuLayers] = useState('-1')
  const [threads, setThreads] = useState('4')
  const [parallel, setParallel] = useState('1')
  const [temperature, setTemperature] = useState('0.8')

  // No installed engine — show prompt
  if (installedEngines.length === 0) {
    return (
      <div className={styles.modalOverlay} onClick={onCancel}>
        <div className={styles.modal} onClick={(e) => { e.stopPropagation() }}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>{t('loadModelTitle')}</h3>
          </div>
          <div className={styles.modalBody}>
            <p className={styles.empty}>{t('loadModelNoEngine')}</p>
            <p className={styles.note}>{t('loadModelNoEngineHint')}</p>
          </div>
          <div className={styles.modalFooter}>
            <button type="button" className={styles.button} onClick={onCancel}>{t('loadModelCancel')}</button>
          </div>
        </div>
      </div>
    )
  }

  const handleConfirm = (): void => {
    onConfirm({
      modelId: model.id,
      modelName: model.name,
      modelPath: selectedFile || model.path,
      ...(selectedMmproj !== '' && { mmprojPath: selectedMmproj }),
      engineId,
      contextSize: contextSize.trim(),
      gpuLayers,
      threads,
      parallel,
      temperature,
    })
  }

  return (
    <div className={styles.modalOverlay} onClick={onCancel}>
      <div className={styles.modal} onClick={(e) => { e.stopPropagation() }}>
        <div className={styles.modalHeader}>
          <h3 className={styles.modalTitle}>{t('loadModelTitle')}</h3>
          <p className={styles.modalSubtitle}>{model.name} · {t('loadModelIntro')}</p>
        </div>
        <div className={styles.modalBody}>
          {/* Prototype layout: full-width selectors, then a two-column parameter grid */}
          <div className={styles.formGrid}>
            {/* Downloaded-file selector — only fully downloaded files are listed */}
            {model.completeFiles.length > 0 && (
              <div className={`${styles.formRow} ${styles.formRowWide}`}>
                <label className={styles.formLabel}>{t('loadModelSelectFile')}</label>
                <select
                  className={styles.formSelect}
                  value={selectedFile}
                  onChange={(e) => { setSelectedFile(e.target.value) }}
                >
                  {model.completeFiles.map(file => (
                    <option key={file.filePath} value={file.filePath}>
                      {file.name} ({file.size})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Optional mmproj (vision projector) selector — empty means not loaded */}
            <div className={`${styles.formRow} ${styles.formRowWide}`}>
              <label className={styles.formLabel} title={t('loadModelSelectMmprojHint')}>
                {t('loadModelSelectMmproj')}
              </label>
              <select
                className={styles.formSelect}
                value={selectedMmproj}
                onChange={(e) => { setSelectedMmproj(e.target.value) }}
                title={t('loadModelSelectMmprojHint')}
              >
                <option value="">{t('loadModelSelectMmprojNone')}</option>
                {model.mmprojFiles.map(file => (
                  <option key={file.filePath} value={file.filePath}>
                    {file.name} ({file.size})
                  </option>
                ))}
              </select>
            </div>

            {/* Engine selector */}
            <div className={`${styles.formRow} ${styles.formRowWide}`}>
              <label className={styles.formLabel}>{t('loadModelSelectEngine')}</label>
              <select
                className={styles.formSelect}
                value={engineId}
                onChange={(e) => { setEngineId(e.target.value) }}
              >
                {installedEngines.map(eng => (
                  <option key={eng.id} value={eng.id}>
                    {eng.name} ({eng.backend})
                  </option>
                ))}
              </select>
            </div>

            {/* Context size: preset tiers plus a manual entry */}
            <div className={styles.formRow}>
              <label className={styles.formLabel} title={t('loadModelContextSizeHint')}>
                {t('loadModelContextSize')}
              </label>
              <select
                className={styles.formSelect}
                value={customContext ? 'custom' : contextSize}
                onChange={(e) => {
                  if (e.target.value === 'custom') {
                    setCustomContext(true)
                  } else {
                    setCustomContext(false)
                    setContextSize(e.target.value)
                  }
                }}
                title={t('loadModelContextSizeHint')}
              >
                {CONTEXT_SIZE_PRESETS.map(preset => (
                  <option key={preset.value} value={preset.value}>{preset.label}</option>
                ))}
                <option value="custom">{t('loadModelContextSizeCustom')}</option>
              </select>
              {customContext && (
                <input
                  type="text"
                  className={styles.input}
                  value={contextSize}
                  onChange={(e) => { setContextSize(e.target.value) }}
                  placeholder={DEFAULT_CONTEXT_SIZE}
                  inputMode="numeric"
                />
              )}
              {customContext && !isValidContextSize(contextSize) && (
                <span className={`${styles.formHint} ${styles.formHintError}`}>
                  {t('loadModelContextSizeInvalid', { min: MIN_CONTEXT_SIZE })}
                </span>
              )}
            </div>

            {/* GPU layers */}
            <div className={styles.formRow}>
              <label className={styles.formLabel} title={t('loadModelGpuLayersHint')}>
                {t('loadModelGpuLayers')}
              </label>
              <input
                type="text"
                className={styles.input}
                value={gpuLayers}
                onChange={(e) => { setGpuLayers(e.target.value) }}
                placeholder="-1"
                title={t('loadModelGpuLayersHint')}
              />
            </div>

            {/* CPU threads */}
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{t('loadModelThreads')}</label>
              <input
                type="text"
                className={styles.input}
                value={threads}
                onChange={(e) => { setThreads(e.target.value) }}
                placeholder="4"
              />
            </div>

            {/* Temperature */}
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{t('loadModelTemperature')}</label>
              <input
                type="text"
                className={styles.input}
                value={temperature}
                onChange={(e) => { setTemperature(e.target.value) }}
                placeholder="0.8"
              />
            </div>

            {/* Parallel slots */}
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{t('loadModelParallel')}</label>
              <input
                type="text"
                className={styles.input}
                value={parallel}
                onChange={(e) => { setParallel(e.target.value) }}
                placeholder="1"
              />
            </div>
          </div>
        </div>
        <div className={styles.modalFooter}>
          <button type="button" className={styles.button} onClick={onCancel} disabled={loading}>
            {t('loadModelCancel')}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={handleConfirm}
            disabled={loading || !engineId || !isValidContextSize(contextSize) || (model.completeFiles.length > 0 && !selectedFile)}
          >
            {loading ? t('loadModelLoading') : t('loadModelConfirm')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** One model card with load/unload button. */
function ModelCard(
  {
    t, model, loadedModel, onLoad, onUnload, onDelete, onResumeDownload,
    loadingModelId, deletingModelId, resumingModelId,
  }: {
    t: ModelsPanelProps['t']
    model: ModelEntry
    loadedModel?: LoadedModelInfo | undefined
    onLoad: (model: ModelEntry) => void
    onUnload: (modelId: string) => void | Promise<void>
    onDelete: (model: ModelEntry) => void | Promise<void>
    onResumeDownload: (model: ModelEntry) => void | Promise<void>
    loadingModelId: string | null
    deletingModelId: string | null
    resumingModelId: string | null
  },
): React.ReactElement {
  const isLoaded = loadedModel?.status === 'running' || loadedModel?.status === 'loading'
  const isLoading = loadingModelId === model.id
  const isDeleting = deletingModelId === model.id
  const isResuming = resumingModelId === model.id
  const canResume = model.status === 'incomplete' &&
    (model.source.kind === 'huggingface' || model.source.kind === 'modelscope')

  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <div>
          <h3 className={styles.cardTitle}>
            {model.name}
            {model.quantization && model.quantization !== 'unknown' && (
              <span className={styles.quantMeta}>
                [{model.quantization}]
              </span>
            )}
          </h3>
          <p className={styles.cardMeta}>{sourceLine(t, model.source)}</p>
        </div>
        <span className={model.status === 'ready' ? styles.badgeOk : styles.badgeWarn}>
          {model.status === 'ready' ? t('statusReady') : t('statusIncomplete')}
        </span>
      </div>
      <div className={styles.tagRow}>
        <span className={styles.tag}>{model.format}</span>
        {model.quantization && model.quantization !== 'unknown' && (
          <span className={`${styles.tag} ${styles.tagBusiness}`}>
            {model.quantization}
          </span>
        )}
        {model.badges.map((badge, index) => (
          <span key={index} className={styles.tag}>{badgeLabel(t, badge)}</span>
        ))}
        {loadedModel?.status === 'running' && (
          <span className={`${styles.tag} ${styles.tagAccent}`}>{t('loadedModelRunning')}</span>
        )}
        {loadedModel?.status === 'loading' && (
          <span className={`${styles.tag} ${styles.tagAccent}`}>{t('loadedModelLoading')}</span>
        )}
        {loadedModel?.status === 'error' && (
          <span className={styles.tag}>{t('loadedModelError')}</span>
        )}
      </div>
      <p className={styles.path}>{model.path}</p>
      {loadedModel?.status === 'running' && loadedModel.port !== undefined && (
        <div className={styles.kv}>
          <dt>{t('loadModelHostLabel')}</dt>
          <dd>{loadedModel.host}:{loadedModel.port}</dd>
        </div>
      )}
      {loadedModel?.status === 'error' && loadedModel.error && (
        <p className={styles.cardMeta} style={{ color: 'var(--dsw-alias-state-warn-label)', fontSize: '0.8rem' }}>
          {loadedModel.error}
        </p>
      )}
      <div className={styles.cardBottom}>
        <span className={styles.cardMeta}>
          {isLoaded
            ? `${t('sizeUsed', { size: model.size })} · ${t('loadedBadge')}`
            : t('sizeUsed', { size: model.size })}
        </span>
        <span className={styles.actions}>
          {canResume ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={(): void => { onResumeDownload(model) }}
              disabled={isResuming || isDeleting}
            >
              {isResuming ? t('downloading') : t('resume')}
            </button>
          ) : isLoaded ? (
            <button
              type="button"
              className={styles.button}
              onClick={(): void => { onUnload(model.id) }}
              disabled={isLoading || isDeleting}
            >
              {isLoading ? t('loadModelLoading') : t('unload')}
            </button>
          ) : (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={(): void => { onLoad(model) }}
              disabled={isLoading || isDeleting || model.status !== 'ready'}
              title={model.status === 'ready' ? undefined : t('statusIncomplete')}
            >
              {isLoading ? t('loadModelLoading') : t('load')}
            </button>
          )}
          <button
            type="button"
            className={styles.button}
            onClick={(): void => { onDelete(model) }}
            disabled={isDeleting || isLoading}
          >
            {isDeleting ? t('deleteModelDeleting') : t('deleteModel')}
          </button>
        </span>
      </div>
    </article>
  )
}

/** One download-in-progress card shown on the my-models tab. */
function DownloadingCard(
  {
    t, task,
    onPause, onResume, onCancel,
  }: {
    t: ModelsPanelProps['t']
    task: DownloadTaskSnapshot
    onPause: (modelId: string) => void
    onResume: (modelId: string) => void
    onCancel: (modelId: string) => void
  },
): React.ReactElement {
  const isActive = task.status === 'downloading' || task.status === 'verifying'
  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <div>
          <h3 className={styles.cardTitle}>{task.name}</h3>
          <p className={styles.cardMeta}>
            {task.source === 'huggingface' ? 'Hugging Face' : 'ModelScope'} · {t('downloading')}
          </p>
        </div>
        <span className={styles.badgeWarn}>
          {task.status === 'paused' ? t('paused') : task.status === 'failed' ? t('downloadFailed') : t('downloading')}
        </span>
      </div>
      <div className={styles.tagRow}>
        <span className={styles.tag}>GGUF</span>
        <span className={styles.tag}>{task.size}</span>
        <span className={styles.tag}>{task.currentFile + 1}/{task.totalFiles}</span>
      </div>
      <div className={styles.progressBlock}>
        <div className={styles.progressBar}>
          <span className={styles.progressBarFill} style={{ width: `${task.progress}%` }} />
        </div>
        <span className={styles.progressMeta}>
          {t('downloadProgress', {
            progress: task.progress,
            speed: task.speed,
            current: task.currentFile + 1,
            total: task.totalFiles,
          })}
          {task.status === 'paused' && ` · ${t('paused')}`}
          {task.status === 'verifying' && ` · ${t('verifying')}`}
        </span>
      </div>
      <div className={styles.cardBottom}>
        <span className={styles.cardMeta}>{task.speed}</span>
        <span className={styles.actions}>
          {isActive && (
            <button
              type="button"
              className={styles.button}
              onClick={(): void => { onPause(task.modelId) }}
            >
              {t('pause')}
            </button>
          )}
          {task.status === 'paused' && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={(): void => { onResume(task.modelId) }}
            >
              {t('resume')}
            </button>
          )}
          {task.status === 'failed' && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={(): void => { onResume(task.modelId) }}
            >
              {t('resume')}
            </button>
          )}
          <button
            type="button"
            className={styles.button}
            onClick={(): void => { onCancel(task.modelId) }}
          >
            {t('cancel')}
          </button>
        </span>
      </div>
      {task.status === 'failed' && (
        <p className={styles.cardMeta} style={{ color: 'var(--dsw-alias-state-warn-label)', fontSize: '0.8rem' }}>
          {t('downloadFailed')}: {task.speed}
        </p>
      )}
    </article>
  )
}

/** Render the my-models tab. */
export function ModelsPanel({ t, downloadTasks = {}, onPause, onResume, onCancel, onTaskUpdate }: ModelsPanelProps): React.ReactElement {
  const [installedModels, setInstalledModels] = useState<InstalledModel[]>([])
  const [engines, setEngines] = useState<EngineStatus[]>([])
  const [loadedModels, setLoadedModels] = useState<LoadedModelInfo[]>([])
  const [loadDialogModel, setLoadDialogModel] = useState<ModelEntry | null>(null)
  const [loadingModelId, setLoadingModelId] = useState<string | null>(null)
  const [deletingModelId, setDeletingModelId] = useState<string | null>(null)
  const [resumingModelId, setResumingModelId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshInstalledModels = useCallback(async (): Promise<void> => {
    try {
      setInstalledModels(await listInstalledModels())
    } catch {
      setInstalledModels([])
    }
  }, [])

  // Load engines and loaded models on mount
  const refreshEngines = useCallback(async (): Promise<void> => {
    try {
      const engs = await detectEngines()
      setEngines(engs)
    } catch {
      // ignore
    }
  }, [])

  const refreshLoadedModels = useCallback(async (): Promise<void> => {
    const loaded = await listLoadedModels()
    setLoadedModels(loaded)
  }, [])

  useEffect(() => {
    void refreshInstalledModels()
    void refreshEngines()
    void refreshLoadedModels()
  }, [refreshInstalledModels, refreshEngines, refreshLoadedModels])

  // Convert downloadTasks Record to array for rendering
  const downloadTasksArray = Object.values(downloadTasks)

  // Refresh installed models when a download completes
  useEffect(() => {
    if (downloadTasksArray.some(task => task.status === 'completed')) {
      void refreshInstalledModels()
    }
  }, [downloadTasksArray, refreshInstalledModels])

  // Poll loaded models status
  useEffect(() => {
    const hasLoading = loadedModels.some(m => m.status === 'loading')
    if (!hasLoading) return
    const timer = setInterval(() => { void refreshLoadedModels() }, 2000)
    return () => clearInterval(timer)
  }, [loadedModels, refreshLoadedModels])

  const handlePause = useCallback((modelId: string): void => {
    if (onPause) {
      onPause(modelId)
    } else {
      void pauseDownload(modelId)
    }
  }, [onPause])

  const handleResume = useCallback((modelId: string): void => {
    if (onResume) {
      onResume(modelId)
    } else {
      void resumeDownload(modelId)
    }
  }, [onResume])

  const handleCancel = useCallback((modelId: string): void => {
    if (onCancel) {
      onCancel(modelId)
    } else {
      void cancelDownload(modelId)
    }
  }, [onCancel])

  const handleLoadClick = useCallback((model: ModelEntry): void => {
    setError(null)
    setLoadDialogModel(model)
  }, [])

  const closeLoadDialog = useCallback((): void => {
    setLoadDialogModel(null)
  }, [])

  const handleLoadConfirm = useCallback(async (params: LoadModelParams): Promise<void> => {
    setLoadingModelId(params.modelId)
    setLoadDialogModel(null)
    try {
      await loadModel(params)
      // Poll for status until running or error
      const pollLoaded = async (): Promise<void> => {
        const loaded = await listLoadedModels()
        setLoadedModels(loaded)
        const record = loaded.find(m => m.modelId === params.modelId)
        if (record?.status === 'loading') {
          setTimeout(() => { void pollLoaded() }, 1000)
        } else {
          setLoadingModelId(null)
          if (record?.status === 'error') {
            setError(record.error ?? t('loadModelFailed'))
          }
        }
      }
      void pollLoaded()
    } catch (err) {
      setLoadingModelId(null)
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [t])

  const handleUnload = useCallback(async (modelId: string): Promise<void> => {
    setLoadingModelId(modelId)
    try {
      await unloadModel(modelId)
      await refreshLoadedModels()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingModelId(null)
    }
  }, [refreshLoadedModels])

  const handleDelete = useCallback(async (model: ModelEntry): Promise<void> => {
    if (!window.confirm(t('deleteModelConfirm', { name: model.name }))) return
    setError(null)
    setDeletingModelId(model.id)
    try {
      await deleteModel(model.id, model.path)
      await Promise.all([refreshInstalledModels(), refreshLoadedModels()])
    } catch (err) {
      setError(`${t('deleteModelFailed')}: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setDeletingModelId(null)
    }
  }, [t, refreshInstalledModels, refreshLoadedModels])

  /** Continue an interrupted download; existing bytes are kept via HTTP Range. */
  const handleResumeDownload = useCallback(async (model: ModelEntry): Promise<void> => {
    const source = model.source.kind
    if (source !== 'huggingface' && source !== 'modelscope') return
    setError(null)
    setResumingModelId(model.id)
    try {
      const task = await startDownload(model.id, source)
      if (task) onTaskUpdate?.(model.id, task)
      await refreshInstalledModels()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setResumingModelId(null)
    }
  }, [onTaskUpdate, refreshInstalledModels])

  const activeDownloads = downloadTasksArray.filter(task => task.status !== 'completed')
  const allModels: ModelEntry[] = installedModels.map(localToEntry)

  const loadedCount = loadedModels.filter(m => m.status === 'running').length
  const totalInstalled = allModels.length

  // Helper to find loaded model info for a given model ID
  const getLoadedModel = (modelId: string): LoadedModelInfo | undefined => {
    return loadedModels.find(m => m.modelId === modelId)
  }

  return (
    <div className={styles.panelBody}>
      <div className={styles.stats}>
        <div className={styles.stat}>
          <strong className={styles.statValue}>{totalInstalled}</strong>
          <span className={styles.statLabel}>{t('statInstalled')}</span>
        </div>
        <div className={styles.stat}>
          <strong className={styles.statValue}>{sumModelSizes(allModels)}</strong>
          <span className={styles.statLabel}>{t('statDisk')}</span>
        </div>
        <div className={styles.stat}>
          <strong className={styles.statValue}>{loadedCount}</strong>
          <span className={styles.statLabel}>{t('statLoaded')}</span>
        </div>
      </div>

      {error && (
        <p className={styles.note} style={{ borderColor: 'var(--dsw-alias-state-warn-label)', color: 'var(--dsw-alias-state-warn-label)' }}>
          {error}
        </p>
      )}

      {/* Download-in-progress models */}
      {activeDownloads.map(task => (
        <DownloadingCard
          key={task.id}
          t={t}
          task={task}
          onPause={handlePause}
          onResume={handleResume}
          onCancel={handleCancel}
        />
      ))}

      {/* All model cards with load/unload */}
      {allModels.map(model => (
        <ModelCard
          key={model.id}
          t={t}
          model={model}
          loadedModel={getLoadedModel(model.id)}
          onLoad={handleLoadClick}
          onUnload={handleUnload}
          onDelete={handleDelete}
          onResumeDownload={handleResumeDownload}
          loadingModelId={loadingModelId}
          deletingModelId={deletingModelId}
          resumingModelId={resumingModelId}
        />
      ))}

      <p className={styles.note}>{t('modelsNote')}</p>

      {/* Load model dialog */}
      {loadDialogModel && (
        <LoadModelDialog
          t={t}
          model={loadDialogModel}
          engines={engines}
          loading={loadingModelId !== null}
          onConfirm={handleLoadConfirm}
          onCancel={closeLoadDialog}
        />
      )}
    </div>
  )
}
