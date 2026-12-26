/**
 * Model market panel: search box, source filter, catalog cards, and the
 * download-queue block. Searches HuggingFace (official endpoint by default,
 * host `HF_ENDPOINT` override) and
 * ModelScope live from the browser through `api.ts`. Downloads go through
 * the host-side proxy for resumable (HTTP Range) transfer with progress
 * tracking, pause/resume, and cross-tab state sharing.
 *
 * @module @deepseek-ai/dsh-local-model-center/client/MarketPanel
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { LocalModelCenterKey } from '../locales.ts'
import {
  searchMarket,
  getModelDetail,
  getModelInfo,
  type ModelDetail,
  type ModelDetailFile,
  startDownload,
  cancelDownload,
  listInstalledModels,
  type MarketCatalogModel,
  type ClientModelSource,
  type DownloadTaskSnapshot,
  type InstalledModel,
  type SearchResult,
} from '../api.ts'
import styles from './LocalModelCenterSection.module.css'
import { defaultModelsFor } from '../default-market-models.ts'

/** Props of {@link MarketPanel}: the bound section translator. */
export interface MarketPanelProps {
  /** Section copy. */
  t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
  /** Called when the user clicks "Load" on a completed download, to switch to the models tab. */
  onLoadModel?: (modelId: string) => void
  /** Download tasks from parent (shared state). */
  downloadTasks?: Record<string, DownloadTaskSnapshot>
  /** Download control callbacks from parent. */
  onPause?: (modelId: string) => void
  onResume?: (modelId: string) => void
  onCancel?: (modelId: string) => void
  /** Called when a new download task is created, to update shared state. */
  onTaskUpdate?: (modelId: string, task: DownloadTaskSnapshot) => void
}

/** Source-select values matching the two supported providers. */
type SourceFilter = ClientModelSource

/** Per-page result count. */
const PAGE_SIZE = 20

/** Market search state kept when the panel (or whole section) is unmounted. */
interface MarketSearchSnapshot {
  readonly search: string
  readonly source: SourceFilter
  readonly models: readonly MarketCatalogModel[]
  readonly hasMore: boolean
  readonly currentPage: number
  readonly error: string | null
  readonly searchFailed: boolean
}

/** Last market search state; reused when the market tab is opened again. */
let lastSearchSnapshot: MarketSearchSnapshot | null = null

/** Session cache of live-resolved license/capabilities for default entries. */
const defaultInfoCache = new Map<string, { license: string; capabilities: readonly string[] }>()

/** Apply cached license/capabilities to freshly expanded default entries. */
function withCachedInfo(models: readonly MarketCatalogModel[]): readonly MarketCatalogModel[] {
  return models.map((model) => {
    const cached = defaultInfoCache.get(`${model.source}/${model.id}`)
    return cached ? { ...model, license: cached.license, capabilities: cached.capabilities } : model
  })
}

/** Translate one capability string to its label. */
function capabilityLabel(t: MarketPanelProps['t'], capability: string): string {
  if (capability === 'text') return t('capText')
  if (capability === 'tools') return t('capTools')
  if (capability === 'vision') return t('capVision')
  return capability
}

/** Props of the on-demand model detail dialog. */
interface ModelDetailDialogProps {
  readonly model: MarketCatalogModel
  readonly t: MarketPanelProps['t']
  readonly onClose: () => void
  readonly onDownload: (files: readonly ModelDetailFile[], quantization: string) => void
  readonly downloadTasks?: Record<string, DownloadTaskSnapshot>
  /** The local installed model matching this catalog entry, if present. */
  readonly localModel?: InstalledModel | undefined
}

/** Fetch and display file metadata only when the user asks for it. */
function ModelDetailDialog({ model, t, onClose, onDownload, downloadTasks, localModel }: ModelDetailDialogProps): React.ReactElement {
  const [detail, setDetail] = useState<ModelDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setDetail(null)
    setError(null)
    setLoading(true)
    void getModelDetail(model.id, model.source, controller.signal)
      .then((data) => { setDetail(data); setLoading(false) })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })
    return (): void => { controller.abort() }
  }, [model.id, model.source])

  const handleDownloadGroup = useCallback((quant: string, files: readonly ModelDetailFile[]): void => {
    onDownload(files, quant)
  }, [onDownload])

  // Find download task for this model
  const currentTask = downloadTasks?.[model.id]

  /** Base file name of a remote file (last path segment). */
  const baseName = (name: string): string => name.split(/[\\/]/).pop() ?? name
  /** Whether every file of a quantization group is fully present on disk. */
  const isGroupDownloaded = (files: readonly { name: string }[]): boolean => {
    if (!localModel) return false
    return files.every((file) => {
      const local = localModel.files.find(f => baseName(f.name) === baseName(file.name))
      return local !== undefined && (local.complete ?? true)
    })
  }
  /** Whether any file of a quantization group exists on disk (partially). */
  const isGroupPartiallyDownloaded = (files: readonly { name: string }[]): boolean => {
    if (!localModel) return false
    return files.some(file => localModel.files.some(f => baseName(f.name) === baseName(file.name)))
  }

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modal} onClick={(event): void => { event.stopPropagation() }}>
        <div className={styles.modalHeader}>
          <h3 className={styles.modalTitle}>{t('modelDetails')}</h3>
          <p className={styles.modalSubtitle}>{model.name}</p>
        </div>
        <div className={styles.modalBody}>
          {loading && <p className={styles.empty}>{t('detailLoading')}</p>}
          {error && (
            <p className={styles.empty} style={{ color: 'var(--dsw-alias-state-warn-label)' }}>
              {t('detailFailed')}: {error}
            </p>
          )}
          {detail && (
            <>
              <dl className={styles.kv}>
                <dt>{t('detailSize')}</dt>
                <dd>{detail.totalSize}</dd>
                <dt>{t('detailFiles')}</dt>
                <dd>{detail.fileCount}</dd>
              </dl>
              {detail.quantGroups.length > 0 && (
                <div className={styles.quantSection}>
                  <h4 className={styles.quantHeading}>{t('detailQuantGroups')}</h4>
                  <div className={styles.quantList}>
                    {detail.quantGroups.map((group) => {
                      const isDownloading = currentTask && currentTask.quantization === group.quantization
                      const isPaused = isDownloading && currentTask.status === 'paused'
                      const isCompleted = isDownloading && currentTask.status === 'completed'
                      const groupOnDisk = isGroupDownloaded(group.files)
                      const groupPartial = !groupOnDisk && isGroupPartiallyDownloaded(group.files)
                      const buttonDisabled = (isDownloading && !isPaused && !isCompleted) || groupOnDisk

                      return (
                        <div
                          key={group.quantization}
                          className={`${styles.quantRow}${groupOnDisk ? ` ${styles.quantRowDone}` : ''}`}
                        >
                          <div className={styles.quantMain}>
                            <strong className={styles.quantName}>{group.quantization}</strong>
                            <span className={styles.quantMeta}>
                              {group.totalSize} · {group.files.length} {t('detailFilesUnit')}
                            </span>
                            {groupOnDisk && (
                              <span className={styles.quantDone}>
                                · {t('completed')}
                              </span>
                            )}
                            {groupPartial && (
                              <span className={styles.quantPartial}>
                                · {t('localIncomplete')}
                              </span>
                            )}
                            {isDownloading && (
                              <div className={styles.quantProgress}>
                                <div className={styles.quantBar}>
                                  <div
                                    className={`${styles.quantBarFill}${isPaused ? ` ${styles.quantBarFillPaused}` : ''}`}
                                    style={{ width: `${currentTask.progress}%` }}
                                  />
                                </div>
                                <span className={styles.quantStatus}>
                                  {currentTask.progress}% · {currentTask.speed}
                                  {isPaused && ` · ${t('paused')}`}
                                  {isCompleted && ` · ${t('completed')}`}
                                </span>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`${styles.primaryButton} ${styles.quantAction}`}
                            disabled={buttonDisabled}
                            onClick={(): void => { handleDownloadGroup(group.quantization, group.files) }}
                          >
                            {isDownloading && !isPaused && !isCompleted ? t('downloading') :
                              isPaused ? t('resume') :
                                isCompleted || groupOnDisk ? t('completed') :
                                  t('downloadThisQuant')}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <div className={styles.modalFooter}>
          <button type="button" className={styles.button} onClick={onClose}>{t('detailClose')}</button>
        </div>
      </div>
    </div>
  )
}

/** Render the market tab. */
export function MarketPanel({
  t, downloadTasks = {}, onPause: _onPause, onResume: _onResume, onCancel, onTaskUpdate,
}: MarketPanelProps): React.ReactElement {
  const [search, setSearch] = useState(lastSearchSnapshot?.search ?? '')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(lastSearchSnapshot?.source ?? 'modelscope')
  const [models, setModels] = useState<readonly MarketCatalogModel[]>(lastSearchSnapshot?.models ?? [])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(lastSearchSnapshot?.error ?? null)
  const [searchFailed, setSearchFailed] = useState(lastSearchSnapshot?.searchFailed ?? false)
  const [hasMore, setHasMore] = useState(lastSearchSnapshot?.hasMore ?? false)
  const [currentPage, setCurrentPage] = useState(lastSearchSnapshot?.currentPage ?? 1)
  const [localModels, setLocalModels] = useState<readonly InstalledModel[]>([])
  const [detailModel, setDetailModel] = useState<MarketCatalogModel | null>(null)
  const searchIdRef = useRef(0)
  /** Aborts the in-flight search when a new search is triggered. */
  const searchAbortRef = useRef<AbortController | null>(null)

  // Preserve the latest search so reopening the market tab restores the
  // previous results, filters and pagination instead of an empty list.
  useEffect(() => {
    lastSearchSnapshot = {
      search,
      source: sourceFilter,
      models,
      hasMore,
      currentPage,
      error,
      searchFailed,
    }
  }, [search, sourceFilter, models, hasMore, currentPage, error, searchFailed])

  // Load locally installed models on mount
  useEffect(() => {
    void listInstalledModels().then((models) => {
      setLocalModels(models)
    }).catch(() => { setLocalModels([]) })
  }, [])

  const doSearch = useCallback((
    query: string,
    source: SourceFilter,
    page: number,
  ): void => {
    // A new request supersedes any in-flight one. Abort the old fetch so a
    // slow response cannot overwrite the newest results.
    searchAbortRef.current?.abort()
    const controller = new AbortController()
    searchAbortRef.current = controller
    const searchId = ++searchIdRef.current

    const trimmed = query.trim()
    if (trimmed === '') {
      // No user query: show the hardcoded default models for the selected
      // source instead of running a live search. License/capabilities are
      // enriched asynchronously so the first paint never waits on network.
      const defaults = withCachedInfo(defaultModelsFor(source))
      setModels(defaults)
      setError(null)
      setSearchFailed(false)
      setHasMore(false)
      setLoading(false)
      for (const model of defaults) {
        const cacheKey = `${model.source}/${model.id}`
        if (defaultInfoCache.has(cacheKey)) continue
        void getModelInfo(model.id, model.source)
          .then((info) => {
            defaultInfoCache.set(cacheKey, info)
            // A newer search may have replaced the list meanwhile.
            if (searchId !== searchIdRef.current) return
            setModels(prev => prev.map(m =>
              m.id === model.id && m.source === model.source
                ? { ...m, license: info.license, capabilities: info.capabilities }
                : m))
          })
          .catch(() => { /* Keep the locally derived placeholders. */ })
      }
      return
    }
    setLoading(true)
    setError(null)
    setSearchFailed(false)
    // A fresh search replaces the previous result list; "load more" appends.
    if (page === 1) {
      setModels([])
      setHasMore(false)
    }
    void searchMarket(trimmed, source, PAGE_SIZE, page, controller.signal)
      .then((result: SearchResult) => {
        if (searchId !== searchIdRef.current) return
        if (page === 1) {
          setModels(result.models)
        } else {
          setModels(prev => [...prev, ...result.models])
        }
        setHasMore(result.hasMore)
        if (result.models.length === 0 && page === 1) setError(t('emptyFilters'))
      })
      .catch((err) => {
        if (searchId !== searchIdRef.current || controller.signal.aborted) return
        setError(err instanceof Error ? err.message : String(err))
        setSearchFailed(true)
        setModels([])
        setHasMore(false)
      })
      .finally(() => {
        if (searchId === searchIdRef.current) setLoading(false)
      })
  }, [t])

  /** Trigger a search (page 1) from the search button or Enter key. */
  const triggerSearch = useCallback((): void => {
    setCurrentPage(1)
    doSearch(search, sourceFilter, 1)
  }, [doSearch, search, sourceFilter])

  // Entering the market tab always shows the hardcoded default models as long
  // as no search text is present (either fresh mount or an empty restored
  // snapshot). A previous non-empty search is restored from the snapshot.
  // Note: the snapshot effect above runs first on mount and would populate
  // `lastSearchSnapshot`, so `!lastSearchSnapshot` alone never fires here.
  useEffect(() => {
    if (search.trim() === '') doSearch('', sourceFilter, 1)
  }, [])

  /** Load more results (next page). */
  const handleLoadMore = useCallback((): void => {
    const nextPage = currentPage + 1
    setCurrentPage(nextPage)
    doSearch(search, sourceFilter, nextPage)
  }, [currentPage, doSearch, search, sourceFilter])

  /** Start a download for specific files (quantization group). */
  const handleDownloadFiles = useCallback((model: MarketCatalogModel, files: readonly ModelDetailFile[], quantization: string): void => {
    void startDownload(model.id, model.source, true, files, quantization)
      .then((task) => {
        // Notify parent so the shared state is updated immediately
        onTaskUpdate?.(model.id, task)
      })
      .catch((err) => {
        setError(String(err))
      })
  }, [onTaskUpdate])

  /** Close the model detail dialog. */
  const closeDetail = useCallback((): void => {
    setDetailModel(null)
  }, [])

  /** Download files of the model shown in the detail dialog. */
  const downloadDetailFiles = useCallback((files: readonly ModelDetailFile[], quantization: string): void => {
    if (detailModel) handleDownloadFiles(detailModel, files, quantization)
  }, [detailModel, handleDownloadFiles])

  /** Cancel and remove a download. */
  const handleCancel = useCallback((modelId: string): void => {
    if (onCancel) {
      onCancel(modelId)
    } else {
      void cancelDownload(modelId).catch((err) => { setError(String(err)) })
    }
  }, [onCancel])

  return (
    <div className={styles.panelBody}>
      <div className={styles.searchRow}>
        <select
          className={styles.select}
          aria-label={t('filterModelScope')}
          value={sourceFilter}
          onChange={(event): void => {
            const next = event.currentTarget.value as SourceFilter
            setSourceFilter(next)
            // Switching sources with an empty search box swaps directly to
            // the hardcoded defaults of that source.
            if (search.trim() === '') {
              setCurrentPage(1)
              doSearch('', next, 1)
            }
          }}
        >
          <option value="modelscope">{t('filterModelScope')}</option>
          <option value="huggingface">{t('filterHuggingFace')}</option>
        </select>
        <input
          type="search"
          className={styles.search}
          placeholder={t('searchPlaceholder')}
          value={search}
          onChange={(event): void => { setSearch(event.currentTarget.value) }}
          onKeyDown={(event): void => {
            if (event.key === 'Enter') triggerSearch()
          }}
        />
        <button
          type="button"
          className={styles.primaryButton}
          onClick={triggerSearch}
        >
          {t('searchButton')}
        </button>
      </div>

      {loading && currentPage === 1 && <p className={styles.empty}>搜索中…</p>}
      {error && !loading && (
        <p className={styles.empty}>
          {searchFailed ? `${t('searchFailed')}: ${error}` : error}
        </p>
      )}

      {models.map((model) => {
        const task = downloadTasks[model.id]
        const localModel = localModels.find(m => m.id === model.id)
        const localIncomplete = localModel?.status === 'incomplete'
        const showProgress = task && (
          task.status === 'downloading' ||
          task.status === 'paused' ||
          task.status === 'verifying'
        )
        // While actively downloading or verifying, block re-entry so the same
        // model cannot be started twice. Paused tasks stay clickable so the
        // user can open the dialog and resume from there.
        const downloadButtonDisabled = task !== undefined && (
          task.status === 'downloading' || task.status === 'verifying'
        )
        return (
          <article key={`${model.source}/${model.id}`} className={styles.card}>
            <div className={styles.cardTop}>
              <div>
                <h3 className={styles.cardTitle}>{model.name}</h3>
                <p className={styles.cardMeta}>
                  {[model.publisher, model.license, model.capabilities.map(c => capabilityLabel(t, c)).join(' · ')]
                    .filter(segment => segment.trim() !== '')
                    .join(' · ')}
                </p>
              </div>
              <span className={styles.badgeOk}>
                {model.source === 'huggingface' ? 'Hugging Face' : 'ModelScope'}
              </span>
            </div>
            <div className={styles.tagRow}>
              <span className={styles.tag}>{model.format}</span>
              {model.parameterSize !== 'unknown' && <span className={styles.tag}>{model.parameterSize}</span>}
              {task?.quantization && task.quantization !== 'unknown' && (
                <span className={`${styles.tag} ${styles.tagBusiness}`}>
                  {task.quantization}
                </span>
              )}
              {/* Show which files of this model exist locally */}
              {localModel && (
                <span className={`${styles.tag} ${styles.tagBusiness}`}>
                  {t('localFilesCount', {
                    present: localModel.files.filter(f => f.complete ?? true).length,
                    total: localModel.files.length,
                  })}
                </span>
              )}
              {localIncomplete && (
                <span className={`${styles.tag} ${styles.tagWarn}`}>
                  {t('localIncomplete')}
                </span>
              )}
            </div>
            <div className={styles.cardBottom} style={{ justifyContent: 'flex-end' }}>
              <span className={styles.actions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={downloadButtonDisabled}
                  onClick={(): void => { setDetailModel(model) }}
                >
                  {showProgress ? t('downloading') : t('download')}
                </button>
                {showProgress && (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={(): void => { handleCancel(model.id) }}
                  >
                    {t('cancel')}
                  </button>
                )}
              </span>
            </div>
            {showProgress && task && (
              <div className={styles.progressBlock}>
                <div className={styles.progressBar}>
                  <span className={styles.progressBarFill} style={{ width: `${task.progress}%` }} />
                </div>
                <span className={styles.progressMeta}>
                  {task.progress}% · {task.speed} · {task.currentFile + 1}/{task.totalFiles}
                  {task.status === 'paused' && ` · ${t('paused')}`}
                  {task.status === 'verifying' && ` · ${t('verifying')}`}
                </span>
              </div>
            )}
            {task?.status === 'failed' && (
              <p className={styles.cardMeta} style={{ color: 'var(--dsw-alias-state-warn-label)', fontSize: '0.8rem' }}>
                {t('downloadFailed')}: {task.speed}
              </p>
            )}
          </article>
        )
      })}

      {hasMore && !loading && (
        <button
          type="button"
          className={styles.button}
          onClick={handleLoadMore}
          style={{ alignSelf: 'center' }}
        >
          {t('loadMore')}
        </button>
      )}

      {loading && currentPage > 1 && <p className={styles.empty}>加载中…</p>}

      {!loading && models.length === 0 && !error && search.trim() === '' && (
        <p className={styles.empty}>{t('downloadEmpty')}</p>
      )}

      <p className={styles.note}>{t('marketNote')}</p>

      {detailModel && (
        <ModelDetailDialog
          model={detailModel}
          t={t}
          downloadTasks={downloadTasks}
          localModel={localModels.find(m => m.id === detailModel.id)}
          onClose={closeDetail}
          onDownload={downloadDetailFiles}
        />
      )}
    </div>
  )
}
