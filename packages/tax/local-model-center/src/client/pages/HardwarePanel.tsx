/**
 * Hardware and engine panel: device card, four spec tiles, and the list of
 * inference engines matched to the current platform. Each engine card shows
 * its name, description, status, install path, host and port.
 *
 * Data is fetched live from the host-side APIs at
 * `/api/local-model-center/hardware` and `/api/local-model-center/engines`.
 */

import { useCallback, useEffect, useState } from 'react'
import type { LocalModelCenterKey } from '../locales.ts'
import {
  detectHardware, detectEngines,
  startEngineDownload, pauseEngineDownload, resumeEngineDownload, deleteEngine,
  type HardwareInfo, type EngineStatus,
} from '../api.ts'
import styles from './LocalModelCenterSection.module.css'

/** Props of {@link HardwarePanel}: the bound section translator. */
export interface HardwarePanelProps {
  /** Section copy. */
  t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
}

/** One spec tile: icon, title, main value, and detail line. */
function SpecTile(
  { label, icon, value, detail, bar }: {
    readonly label: string
    readonly icon: React.ReactNode
    readonly value: string
    readonly detail: string
    /** Optional usage bar width in percent. */
    readonly bar?: number
  },
): React.ReactElement {
  return (
    <div className={styles.spec}>
      <div className={styles.specHead}>
        <span className={styles.specIcon} aria-hidden="true">{icon}</span>
        <span className={styles.specLabel}>{label}</span>
      </div>
      <p className={styles.specValue}>{value}</p>
      <p className={styles.specDetail}>{detail}</p>
      {bar !== undefined && (
        <div className={styles.bar}>
          <i className={styles.barFill} style={{ width: `${String(bar)}%` }} />
        </div>
      )}
    </div>
  )
}

/** Join spec detail segments, dropping placeholder "unknown" values. */
function detailLine(parts: readonly string[]): string {
  const known = parts.filter(part => part !== '' && part !== 'unknown')
  return known.length > 0 ? known.join(' · ') : '—'
}

/** Status badge color based on engine download status. */
function statusBadgeClass(status: EngineStatus['download']['status']): string {
  if (status === 'completed') return styles.badgeOk ?? ''
  return styles.badgeWarn ?? ''
}

/** Status label from translation key. */
function statusLabel(
  t: (key: LocalModelCenterKey) => string,
  status: EngineStatus['download']['status'],
): string {
  switch (status) {
    case 'not_downloaded': return t('engineNotDownloaded')
    case 'downloading': return t('engineDownloading')
    case 'paused': return t('enginePaused')
    case 'completed': return t('engineCompleted')
    case 'failed': return t('engineFailed')
  }
}

/** Label for the current inference-server status of an engine. */
function runtimeStatusLabel(
  t: (key: LocalModelCenterKey) => string,
  status: NonNullable<EngineStatus['runtimeStatus']>,
): string {
  switch (status) {
    case 'running': return t('loadedModelRunning')
    case 'loading': return t('loadedModelLoading')
    case 'error': return t('loadedModelError')
    case 'stopped': return t('engineRuntimeStopped')
  }
}

/** Build chat-completion curl commands for all running models of an engine. */
function buildCurlCommands(engine: EngineStatus): string {
  const running = (engine.loadedModels ?? []).filter(model =>
    model.status === 'running' && model.host !== undefined && model.port !== undefined)
  return running.map((model) => {
    const url = `http://${model.host}:${model.port}/v1/chat/completions`
    const payload = JSON.stringify({
      model: model.modelId,
      messages: [{ role: 'user', content: '你好' }],
    })
    return `curl ${url} -H "Content-Type: application/json" -d '${payload}'`
  }).join('\n')
}

/** Copy text to clipboard with a fallback for restricted webviews. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the legacy copy path.
  }
  try {
    const input = document.createElement('textarea')
    input.value = text
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.appendChild(input)
    input.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(input)
    return ok
  } catch {
    return false
  }
}

/** Render a single engine card. */
function EngineCard(
  { engine, t, onAction, onDelete, deleting, onCopyCurl, copied }: {
    readonly engine: EngineStatus
    readonly t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
    readonly onAction: (engineId: string, action: 'download' | 'pause' | 'resume') => void
    readonly onDelete: (engineId: string) => void
    readonly deleting: boolean
    readonly onCopyCurl: (engineId: string) => void
    readonly copied: boolean
  },
): React.ReactElement {
  const { download } = engine
  const isDownloading = download.status === 'downloading'
  const isPaused = download.status === 'paused'
  const isFailed = download.status === 'failed'
  const isReady = download.status === 'completed'
  const isNotDownloaded = download.status === 'not_downloaded'
  const loadedModels = engine.loadedModels ?? []
  const curlCommands = buildCurlCommands(engine)

  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <div>
          <h3 className={styles.cardTitle}>{engine.name}</h3>
          <p className={styles.cardMeta}>{engine.backendDesc}</p>
        </div>
        <span className={statusBadgeClass(download.status)}>
          {statusLabel(t, download.status)}
        </span>
      </div>

      <p className={styles.cardMeta}>{engine.description}</p>

      <div className={styles.tagRow}>
        {engine.recommended && (
          <span className={`${styles.tag} ${styles.tagAccent}`}>{t('engineRecommended')}</span>
        )}
        {engine.backendAvailable === false && (
          <span className={`${styles.tag} ${styles.tagWarn}`}>{t('engineBackendUnavailable')}</span>
        )}
        <span className={styles.tag}>{t('engineBackendLabel')}: {engine.backend}</span>
        <span className={styles.tag}>{t('engineSizeLabel')}: {engine.size}</span>
        {engine.capabilities.map(cap => (
          <span key={cap} className={styles.tag}>{cap}</span>
        ))}
      </div>

      {/* Download progress */}
      {(isDownloading || isPaused || isFailed) && download.totalBytes > 0 && (
        <div className={styles.progressBlock}>
          <div className={styles.progressBar}>
            <i
              className={styles.progressBarFill}
              style={{ width: `${Math.round(download.progress)}%` }}
            />
          </div>
          <p className={styles.progressMeta}>
            {`${Math.round(download.progress)}% · ${download.speedText} · ${formatBytesClient(download.downloadedBytes)} / ${formatBytesClient(download.totalBytes)}`}
          </p>
        </div>
      )}

      {/* Key-value details */}
      <dl className={styles.kv}>
        <dt>{t('engineStatusLabel')}</dt>
        <dd>{statusLabel(t, download.status)}</dd>
        <dt>{t('engineSizeLabel')}</dt>
        <dd>{engine.size}</dd>
        {engine.installedPath && (
          <>
            <dt>{t('engineInstalledPathLabel')}</dt>
            <dd>{engine.installedPath}</dd>
          </>
        )}
        {engine.binaryPath && (
          <>
            <dt>{t('engineBinaryPathLabel')}</dt>
            <dd>{engine.binaryPath}</dd>
          </>
        )}
        {engine.host && (
          <>
            <dt>{t('engineHostLabel')}</dt>
            <dd>{engine.host}</dd>
          </>
        )}
        {engine.port !== undefined && (
          <>
            <dt>{t('enginePortLabel')}</dt>
            <dd>{String(engine.port)}</dd>
          </>
        )}
        <dt>{t('engineRuntimeLabel')}</dt>
        <dd>{runtimeStatusLabel(t, engine.runtimeStatus ?? 'stopped')}</dd>
        <dt>{t('engineLoadedModelsLabel')}</dt>
        <dd>
          {loadedModels.length === 0
            ? t('engineNoLoadedModels')
            : loadedModels.map(model => `${model.modelName} (${runtimeStatusLabel(t, model.status ?? 'stopped')})`).join('、')}
        </dd>
      </dl>

      {/* Action buttons */}
      <div className={styles.actionsRow}>
        <div className={styles.actions}>
          {isNotDownloaded && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => onAction(engine.id, 'download')}
            >
              {t('engineDownload')}
            </button>
          )}
          {isDownloading && (
            <button
              type="button"
              className={styles.button}
              onClick={() => onAction(engine.id, 'pause')}
            >
              {t('enginePause')}
            </button>
          )}
          {(isPaused || isFailed) && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => onAction(engine.id, 'resume')}
            >
              {t('engineResume')}
            </button>
          )}
          {isReady && (
            <button
              type="button"
              className={styles.button}
              onClick={(): void => { onCopyCurl(engine.id) }}
              disabled={curlCommands === ''}
              title={curlCommands === '' ? t('copyCurlNoModel') : undefined}
            >
              {copied ? t('copied') : t('copyCurl')}
            </button>
          )}
          {/* Delete button: visible when engine is installed, partially downloaded, or failed */}
          {(isReady || isPaused || isFailed || (isDownloading && download.downloadedBytes > 0)) && (
            <button
              type="button"
              className={styles.button}
              onClick={() => onDelete(engine.id)}
              disabled={deleting}
            >
              {deleting ? t('engineDeleting') : t('engineDelete')}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

/** Format bytes as a human-readable string (client-side). */
function formatBytesClient(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`
  return `${bytes} B`
}

/** Render the hardware-and-engine tab. */
export function HardwarePanel({ t }: HardwarePanelProps): React.ReactElement {
  const [hardware, setHardware] = useState<HardwareInfo | null>(null)
  const [engines, setEngines] = useState<EngineStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingEngineId, setDeletingEngineId] = useState<string | null>(null)
  const [copiedEngineId, setCopiedEngineId] = useState<string | null>(null)

  const runDetection = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const [hw, engs] = await Promise.all([detectHardware(), detectEngines()])
      setHardware(hw)
      setEngines(engs)
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void runDetection()
  }, [runDetection])

  // Poll engine statuses so download progress and runtime state stay current.
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const engs = await detectEngines()
        setEngines(engs)
      } catch {
        // ignore polling errors
      }
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  const handleEngineAction = useCallback(async (
    engineId: string,
    action: 'download' | 'pause' | 'resume',
  ): Promise<void> => {
    try {
      if (action === 'download') {
        await startEngineDownload(engineId)
      } else if (action === 'pause') {
        await pauseEngineDownload(engineId)
      } else if (action === 'resume') {
        await resumeEngineDownload(engineId)
      }
      // Refresh engine list
      const engs = await detectEngines()
      setEngines(engs)
    } catch (err) {
      setError(String(err))
    }
  }, [])

  const handleEngineDelete = useCallback(async (engineId: string): Promise<void> => {
    if (!window.confirm(t('engineDeleteConfirm'))) return
    setDeletingEngineId(engineId)
    try {
      await deleteEngine(engineId)
      // Refresh engine list — status should revert to not_downloaded
      const engs = await detectEngines()
      setEngines(engs)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setDeletingEngineId(null)
    }
  }, [t])

  const handleCopyCurl = useCallback(async (engineId: string): Promise<void> => {
    const engine = engines.find(item => item.id === engineId)
    const commands = engine ? buildCurlCommands(engine) : ''
    if (commands === '') {
      setError(t('copyCurlNoModel'))
      return
    }
    if (await copyToClipboard(commands)) {
      setCopiedEngineId(engineId)
      setTimeout(() => {
        setCopiedEngineId(prev => prev === engineId ? null : prev)
      }, 2000)
    } else {
      setError(t('copyCurlFailed'))
    }
  }, [engines, t])

  if (loading && !hardware) {
    return (
      <div className={styles.panelBody}>
        <div className={styles.actionsRow}>
          <button type="button" className={styles.button} disabled>{t('reDetect')}</button>
        </div>
        <p className={styles.empty}>{t('detecting')}</p>
      </div>
    )
  }

  if (error && !hardware) {
    return (
      <div className={styles.panelBody}>
        <div className={styles.actionsRow}>
          <button type="button" className={styles.button} onClick={(): void => { void runDetection() }}>{t('reDetect')}</button>
        </div>
        <p className={styles.empty}>{t('detectFailed')}: {error}</p>
      </div>
    )
  }

  if (!hardware) return <div className={styles.panelBody} />

  return (
    <div className={styles.panelBody}>
      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.button}
          disabled={loading}
          onClick={(): void => { void runDetection() }}
        >
          {loading ? t('detecting') : t('reDetect')}
        </button>
      </div>

      {error && (
        <p className={styles.empty} style={{ borderColor: 'var(--dsw-alias-state-warn-label)' }}>
          {t('detectFailed')}: {error}
        </p>
      )}

      <div>
        <div className={styles.sectionLabel}>{t('hardwareSection')}</div>
        <article className={styles.card}>
          <div className={styles.device}>
            <span className={styles.deviceIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="12" rx="2" />
                <path d="M8 20h8M12 16v4" />
              </svg>
            </span>
            <div>
              <h3 className={styles.cardTitle}>{hardware.deviceName}</h3>
              <p className={styles.cardMeta}>{hardware.os}</p>
            </div>
          </div>
        </article>
      </div>

      <div className={styles.specGrid}>
        <SpecTile
          label={t('cpuLabel')}
          icon={(
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="6" y="6" width="12" height="12" rx="2" />
              <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
            </svg>
          )}
          value={hardware.cpu.name}
          detail={detailLine([hardware.cpu.cores, hardware.cpu.arch, hardware.cpu.freq])}
        />
        <SpecTile
          label={t('memoryLabel')}
          icon={(
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="7" width="18" height="10" rx="2" />
              <path d="M7 10v4M11 10v4M15 10v4" />
            </svg>
          )}
          value={hardware.memory.total}
          detail={detailLine([hardware.memory.type, hardware.memory.bandwidth])}
        />
        <SpecTile
          label={t('gpuLabel')}
          icon={(
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="13" rx="2" />
              <path d="M8 21h8M12 18v3M7 10h10M7 13h6" />
            </svg>
          )}
          value={hardware.gpu.name === 'unknown' ? t('gpuNoneDetected') : hardware.gpu.name}
          detail={hardware.gpu.name === 'unknown' ? '—' : detailLine([hardware.gpu.cores, hardware.gpu.api])}
        />
        <SpecTile
          label={t('diskLabel')}
          icon={(
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 5h16v14H4zM4 9h16M8 5v4M12 5v4" />
            </svg>
          )}
          value={hardware.disk.total}
          detail=""
        />
      </div>

      {/* Engine list */}
      <div>
        <div className={styles.sectionLabel}>{t('engineListSection')}</div>
        <p className={styles.cardMeta}>{t('engineListIntro')}</p>
      </div>

      {engines.length === 0 ? (
        <p className={styles.empty}>{t('engineNoMatch')}</p>
      ) : (
        engines.map(engine => (
          <EngineCard
            key={engine.id}
            engine={engine}
            t={t}
            onAction={handleEngineAction}
            onDelete={handleEngineDelete}
            deleting={deletingEngineId === engine.id}
            onCopyCurl={handleCopyCurl}
            copied={copiedEngineId === engine.id}
          />
        ))
      )}
    </div>
  )
}
