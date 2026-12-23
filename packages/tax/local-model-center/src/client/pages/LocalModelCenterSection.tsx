/**
 * Local Model Center settings section: the three-tab surface from the design
 * prototype — hardware and engine, model market, and my models, in workflow
 * order (check the device first, then pick a model, then manage it). The
 * market tab searches HuggingFace and ModelScope live; the hardware tab opens
 * by default so users install an engine before downloading models.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { LocalModelCenterKey } from '../locales.ts'
import { MarketPanel } from './MarketPanel.tsx'
import { ModelsPanel } from './ModelsPanel.tsx'
import { HardwarePanel } from './HardwarePanel.tsx'
import {
  listDownloads,
  pauseDownload,
  resumeDownload,
  cancelDownload,
  getDownloadStatus,
  type DownloadTaskSnapshot,
} from '../api.ts'
import styles from './LocalModelCenterSection.module.css'

/** Injected dependencies of {@link LocalModelCenterSection} (slot `inject`). */
export interface LocalModelCenterSectionInjected {
  /** Section copy. */
  t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
}

/** Props delivered by the slot outlet: the inject face spread flat. */
export interface LocalModelCenterSectionProps {
  /** Section copy. */
  t: (key: LocalModelCenterKey, params?: Record<string, unknown>) => string
}

/** The three tabs of the Local Model Center, in workflow order. */
type TabId = 'hardware' | 'market' | 'models'

/** Head copy keyed by tab: the title and intro line of the active tab. */
const headCopy: Readonly<Record<TabId, readonly [LocalModelCenterKey, LocalModelCenterKey]>> = {
  hardware: ['hardwareTitle', 'hardwareIntro'],
  market: ['marketTitle', 'marketIntro'],
  models: ['modelsTitle', 'modelsIntro'],
}

/**
 * Render the Local Model Center section with its tab navigation.
 * @param props - the inject face spread flat by the slot outlet.
 */
export function LocalModelCenterSection({ t }: LocalModelCenterSectionProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>('hardware')
  const [titleKey, introKey] = headCopy[activeTab]

  // Lifted download state: single source of truth shared by MarketPanel and ModelsPanel
  const [downloadTasks, setDownloadTasks] = useState<Record<string, DownloadTaskSnapshot>>({})
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Use ref to track current tasks without triggering effect re-runs
  const downloadTasksRef = useRef(downloadTasks)
  downloadTasksRef.current = downloadTasks

  // Load existing download tasks on mount
  useEffect(() => {
    void listDownloads().then((tasks) => {
      const map: Record<string, DownloadTaskSnapshot> = {}
      for (const task of tasks) {
        map[task.modelId] = task
      }
      setDownloadTasks(map)
    })
  }, [])

  // Poll active download tasks for progress updates (single shared interval)
  // Use empty dependency array so interval is created once and never recreated
  useEffect(() => {
    const interval = setInterval(() => {
      const currentTasks = downloadTasksRef.current
      const hasActive = Object.values(currentTasks).some(
        task => task.status === 'downloading' || task.status === 'verifying',
      )
      if (!hasActive) return

      void Promise.all(
        Object.entries(currentTasks).map(([modelId]) => getDownloadStatus(modelId)),
      ).then((snapshots) => {
        const map: Record<string, DownloadTaskSnapshot> = {}
        for (const snap of snapshots) {
          if (snap) {
            // Only merge snapshots for tasks that are currently active locally.
            // This prevents stale server data (e.g., paused status) from
            // overwriting user-initiated state changes (resume/pause/cancel).
            const localTask = currentTasks[snap.modelId]
            if (localTask && (localTask.status === 'downloading' || localTask.status === 'verifying')) {
              map[snap.modelId] = snap
            }
          }
        }
        if (Object.keys(map).length > 0) {
          setDownloadTasks(prev => ({ ...prev, ...map }))
        }
      })
    }, 1000)

    pollRef.current = interval
    return () => {
      clearInterval(interval)
      pollRef.current = null
    }
  }, [])

  // Unified download control handlers — use precise optimistic updates
  // to avoid race conditions between control actions and the polling interval.
  // Both actions update the single shared state atomically, so both panels
  // always render the same data.
  const handlePause = useCallback((modelId: string): void => {
    void pauseDownload(modelId).then(() => {
      setDownloadTasks((prev) => {
        const task = prev[modelId]
        if (!task) return prev
        return {
          ...prev,
          [modelId]: { ...task, status: 'paused' as const, speed: 'paused' },
        }
      })
    })
  }, [])

  const handleResume = useCallback((modelId: string): void => {
    void resumeDownload(modelId).then((task) => {
      if (task) {
        setDownloadTasks(prev => ({ ...prev, [modelId]: task }))
      }
    })
  }, [])

  const handleCancel = useCallback((modelId: string): void => {
    void cancelDownload(modelId).then(() => {
      setDownloadTasks((prev) => {
        const next = { ...prev }
        Reflect.deleteProperty(next, modelId)
        return next
      })
    })
  }, [])

  // Called when a new download task is created via startDownload (from
  // MarketPanel detail dialog or ModelsPanel resume). The snapshot returned
  // by the server is used directly — no extra listDownloads() call that
  // could race with the polling interval.
  // Always use task.modelId as the key to stay consistent with the polling
  // logic (which uses snap.modelId) and listDownloads (which uses task.modelId).
  const handleTaskUpdate = useCallback((_modelId: string, task: DownloadTaskSnapshot): void => {
    setDownloadTasks(prev => ({ ...prev, [task.modelId]: task }))
  }, [])

  const handleLoadModel = useCallback((): void => { setActiveTab('models') }, [])

  const tabs: ReadonlyArray<{ readonly id: TabId; readonly labelKey: LocalModelCenterKey }> = [
    { id: 'hardware', labelKey: 'tabHardware' },
    { id: 'market', labelKey: 'tabMarket' },
    { id: 'models', labelKey: 'tabModels' },
  ]

  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <h2 className={styles.title}>{t(titleKey)}</h2>
        <p className={styles.intro}>{t(introKey)}</p>
      </header>
      <div className={styles.tabs} role="tablist">
        {tabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? `${styles.tab} ${styles.tabActive}` : styles.tab}
            onClick={(): void => { setActiveTab(tab.id) }}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>
      {/* Keep the market panel mounted while other tabs are active so its
          search query, filters, results and pagination survive the switch. */}
      <div role="tabpanel" hidden={activeTab !== 'market'}>
        <MarketPanel
          t={t}
          onLoadModel={handleLoadModel}
          downloadTasks={downloadTasks}
          onPause={handlePause}
          onResume={handleResume}
          onCancel={handleCancel}
          onTaskUpdate={handleTaskUpdate}
        />
      </div>
      {activeTab === 'models' && (
        <ModelsPanel
          t={t}
          downloadTasks={downloadTasks}
          onPause={handlePause}
          onResume={handleResume}
          onCancel={handleCancel}
          onTaskUpdate={handleTaskUpdate}
        />
      )}
      {activeTab === 'hardware' && <HardwarePanel t={t} />}
    </section>
  )
}
