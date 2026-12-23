/**
 * Download manager: fetches GGUF model files from HuggingFace or ModelScope
 * with resumable downloads (HTTP Range), progress tracking, SHA-256
 * verification, pause/resume, and cancellation support. Downloads stream to
 * disk via Node.js `fs` and `stream/promises`.
 *
 * Resumable strategy: before each file download, check the local file size.
 * If the file exists and is smaller than the remote size, send an HTTP
 * `Range: bytes=<localSize>-` request and append the response body to the
 * existing file. On pause or connection failure, the partial file remains on
 * disk so the next `resumeDownload` call continues from where it left off.
 *
 * @module @deepseek-ai/dsh-local-model-center/download-manager
 */

import { createWriteStream } from 'node:fs'
import { mkdir, stat, writeFile, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { Readable } from 'node:stream'
import type { DownloadTask } from '../core/types.ts'

/** Cache format version - increment when the persisted format changes incompatibly. */
const CACHE_VERSION = 1

/** A file to download: a URL and a local destination path. */
export interface DownloadFileSpec {
  /** Display name of the file. */
  readonly name: string
  /** Source URL to fetch. */
  readonly url: string
  /** Absolute local destination path. */
  readonly destPath: string
  /** Expected size in bytes, if known. */
  readonly size?: number
  /** Expected SHA-256 hex digest, if known. */
  readonly sha256?: string | undefined
}

/**
 * Optional proxy dispatcher. If set, downloads and HEAD requests go through
 * the `agent` instead of the default Node fetch. This lets the manager honor a
 * locally configured HTTP(S) proxy.
 */
export interface ProxyDispatcher {
  /** A Node.js `http.Agent` or `https.Agent`-compatible dispatcher. */
  readonly dispatcher?: unknown
  /** Whether the proxy is active. */
  readonly enabled: boolean
}

/** Per-file progress within a task. */
interface FileProgress {
  /** Index of this file in the task file list. */
  readonly index: number
  /** Display name. */
  readonly name: string
  /** Bytes downloaded so far (including resumed bytes). */
  downloadedBytes: number
  /** Total bytes for this file (from Content-Length or spec). */
  totalBytes: number
  /** Whether this file is complete. */
  completed: boolean
}

/** Internal mutable task record tracked by the manager. */
interface ActiveTask {
  readonly id: string
  readonly name: string
  readonly modelId: string
  readonly source: 'huggingface' | 'modelscope'
  readonly quantization?: string
  status: DownloadTask['status']
  progress: number
  speed: string
  currentFile: number
  totalFiles: number
  readonly totalBytes: number
  downloadedBytes: number
  readonly files: readonly DownloadFileSpec[]
  readonly fileProgress: Map<string, FileProgress>
  readonly abort: AbortController
  fileStartTime: number
  lastSpeedUpdate: number
  /** Whether SHA-256 verification is enabled. */
  readonly verifySha256: boolean
  /** Bytes downloaded before the current file's session, for speed calc. */
  sessionStartBytes: number
  /** Optional proxy dispatcher. */
  proxy: ProxyDispatcher | undefined
}

/** Format bytes as a human-readable size string. */
function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`
  return `${bytes} B`
}

/** Format a byte-per-second rate as a human-readable speed string. */
function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond >= 1e6) return `${(bytesPerSecond / 1e6).toFixed(1)} MB/s`
  if (bytesPerSecond >= 1e3) return `${(bytesPerSecond / 1e3).toFixed(1)} KB/s`
  return `${bytesPerSecond} B/s`
}

/** Options for starting a download. */
export interface StartDownloadOptions {
  /** Whether to verify SHA-256 digests after each file (default true). */
  readonly verifySha256?: boolean
  /** Optional proxy dispatcher for routing through a local proxy. */
  readonly proxy?: ProxyDispatcher
  /** The quantization being downloaded (e.g., Q4_K_M). */
  readonly quantization?: string
}

/**
 * Download manager tracks active download tasks and streams files to disk
 * with resumable (HTTP Range) support.
 */
export class DownloadManager {
  private readonly tasks = new Map<string, ActiveTask>()
  /** Map modelId → taskId so the market and my-models tabs can share state. */
  private readonly modelTaskIndex = new Map<string, string>()

  /**
   * Start downloading a set of files as a single tracked task. If a task for
   * the same `modelId` already exists and is paused, it resumes that task
   * instead of creating a new one.
   * @param taskId - unique task identifier.
   * @param taskName - display name for the task.
   * @param modelId - the catalog model ID being downloaded.
   * @param source - the source platform.
   * @param files - ordered list of files to download.
   * @param opts - download options (verifySha256, proxy, quantization).
   * @returns a snapshot of the initial task state.
   */
  async startDownload(
    taskId: string,
    taskName: string,
    modelId: string,
    source: 'huggingface' | 'modelscope',
    files: readonly DownloadFileSpec[],
    opts: StartDownloadOptions = {},
  ): Promise<DownloadTask> {
    // If a task for this model already exists, resume it. A task from a
    // different source is NOT resumed here: the caller explicitly asked for
    // this source, so it gets a fresh task (which discards the other
    // source's partial files in runDownload's source-marker check).
    const existingId = this.modelTaskIndex.get(modelId)
    if (existingId) {
      const existing = this.tasks.get(existingId)
      if (existing && existing.source === source &&
          (existing.status === 'paused' || existing.status === 'failed')) {
        return (await this.resumeDownload(existingId)) as DownloadTask
      }
    }

    const totalBytes = files.reduce((sum, f) => sum + (f.size ?? 0), 0)
    const fileProgress = new Map<string, FileProgress>()
    for (const [i, f] of files.entries()) {
      fileProgress.set(f.destPath, {
        index: i,
        name: f.name,
        downloadedBytes: 0,
        totalBytes: f.size ?? 0,
        completed: false,
      })
    }

    const task: ActiveTask = {
      id: taskId,
      name: taskName,
      modelId,
      source,
      ...(opts.quantization !== undefined && { quantization: opts.quantization }),
      status: 'downloading',
      progress: 0,
      speed: '0 MB/s',
      currentFile: 0,
      totalFiles: files.length,
      totalBytes,
      downloadedBytes: 0,
      files,
      fileProgress,
      abort: new AbortController(),
      fileStartTime: Date.now(),
      lastSpeedUpdate: 0,
      verifySha256: opts.verifySha256 ?? true,
      sessionStartBytes: 0,
      proxy: opts.proxy,
    }
    // Drop any stale task for this model from a different source before
    // registering the new one, so list/status reflect only the active source.
    const staleId = this.modelTaskIndex.get(modelId)
    if (staleId && staleId !== taskId) this.tasks.delete(staleId)

    this.tasks.set(taskId, task)
    this.modelTaskIndex.set(modelId, taskId)

    // Run the download without awaiting: caller checks progress via getTask
    void this.runDownload(task).catch((err) => {
      if (task.status !== 'paused' && task.status !== 'cancelled') {
        task.status = 'failed'
        task.speed = String(err)
      }
      this.schedulePersist()
    })
    this.schedulePersist()

    return this.snapshot(task)
  }

  /**
   * Execute the sequential file downloads within a task. Each file uses
   * HTTP Range to resume from the existing partial file if present.
   * @param task - the active task record.
   */
  private async runDownload(task: ActiveTask): Promise<void> {
    // Record which source the on-disk partial files belong to. If a previous
    // session downloaded the same model from a different source (e.g.
    // ModelScope first, now HuggingFace), the partial files must not be
    // resumed across sources: byte streams from different mirrors are not
    // guaranteed identical, and blind Range-append would corrupt the file.
    const sourceMarkerPath = join(dirname(task.files[0]?.destPath ?? '.'), '.download-source.json')
    const currentSource = JSON.stringify({ source: task.source, modelId: task.modelId })
    try {
      const existing = await readFile(sourceMarkerPath, 'utf8')
      if (existing !== currentSource) {
        // Different origin: discard partial files from the other source.
        for (const file of task.files) {
          await rm(file.destPath, { force: true })
        }
      }
    } catch {
      // No marker yet: first download into this directory (or marker unreadable).
    }
    try {
      await mkdir(dirname(sourceMarkerPath), { recursive: true })
      await writeFile(sourceMarkerPath, currentSource, 'utf8')
    } catch {
      // Marker is best-effort; the download itself must still proceed.
    }

    for (const [i, file] of task.files.entries()) {
      if (task.abort.signal.aborted) {
        if (task.status !== 'paused') task.status = 'cancelled'
        return
      }
      // Skip files already completed in a previous session
      const fp = task.fileProgress.get(file.destPath)
      if (!fp) continue
      if (fp.completed) {
        task.currentFile = i
        continue
      }

      task.currentFile = i
      task.fileStartTime = Date.now()
      // If resuming a partially downloaded file, account for existing bytes
      // so that speed calculation only reflects newly downloaded bytes.
      let existingOnDisk = 0
      try {
        const st = await stat(file.destPath)
        existingOnDisk = st.size
      } catch {
        // No file on disk yet.
      }
      task.sessionStartBytes = task.downloadedBytes + existingOnDisk
      task.lastSpeedUpdate = Date.now()

      await this.downloadFileWithResume(task, file, i, fp)

      // Mark file as completed
      fp.completed = true
      fp.downloadedBytes = fp.totalBytes
      this.schedulePersist()
    }
    task.status = 'completed'
    task.progress = 100
    task.speed = 'done'
    this.schedulePersist()
  }

  /**
   * Download a single file with resume support. If a partial file exists
   * on disk, sends an HTTP Range request to continue from the offset.
   * @param task - the active task.
   * @param file - the file spec.
   * @param fileIndex - the index in the task file list.
   * @param fp - the progress record for this file.
   */
  private async downloadFileWithResume(
    task: ActiveTask,
    file: DownloadFileSpec,
    fileIndex: number,
    fp: FileProgress,
  ): Promise<void> {
    void fileIndex
    await mkdir(dirname(file.destPath), { recursive: true })

    // Check existing file size for resume
    let existingSize = 0
    try {
      const st = await stat(file.destPath)
      existingSize = st.size
    } catch {
      // File doesn't exist, start fresh
    }

    // Determine remote file size via HEAD request
    const remoteSize = await this.fetchRemoteFileSize(file.url, task)
    fp.totalBytes = remoteSize > 0 ? remoteSize : (file.size ?? 0)

    // If the file is already fully downloaded (exact size match), skip it
    if (remoteSize > 0 && existingSize === remoteSize) {
      fp.downloadedBytes = remoteSize
      task.downloadedBytes += remoteSize
      this.updateProgress(task)
      // Verify SHA-256 if enabled
      if (task.verifySha256 && file.sha256) {
        await this.verifyFileSha256(file.destPath, file.sha256, file.name)
      }
      return
    }

    // A local file larger than the remote file is a corrupted resume
    // (e.g. a full body was appended to a partial file): start over.
    if (remoteSize > 0 && existingSize > remoteSize) {
      await rm(file.destPath, { force: true })
      existingSize = 0
    }

    // Build the fetch request with Range header if resuming
    const headers: Record<string, string> = {}
    if (existingSize > 0 && remoteSize > 0 && existingSize < remoteSize) {
      headers.Range = `bytes=${existingSize}-`
    } else if (existingSize > 0 && remoteSize === 0) {
      // Unknown remote size but have local data: try resuming anyway
      headers.Range = `bytes=${existingSize}-`
    } else {
      // Start fresh: truncate any existing partial file
      existingSize = 0
    }

    // Update downloaded bytes with resumed portion
    fp.downloadedBytes = existingSize
    task.downloadedBytes += existingSize
    this.updateProgress(task)

    const fetchOptions: RequestInit = {
      signal: task.abort.signal,
      headers,
    }
    if (task.proxy?.enabled && task.proxy.dispatcher) {
      // Node 24+ supports the `dispatcher` option on fetch
      Object.assign(fetchOptions, { dispatcher: task.proxy.dispatcher })
    }

    const resp = await fetch(file.url, fetchOptions)

    // Support 200 (full content) and 206 (partial content)
    if (!resp.ok && resp.status !== 206) {
      throw new Error(`Download failed for ${file.name}: ${resp.status} ${resp.statusText}`)
    }
    if (!resp.body) {
      throw new Error(`Download failed for ${file.name}: no response body`)
    }

    const isPartial = resp.status === 206
    const contentLength = Number.parseInt(resp.headers.get('content-length') ?? '0', 10)
    const expectedRemaining = isPartial
      ? contentLength
      : contentLength > 0
        ? contentLength
        : (remoteSize > 0 ? remoteSize - existingSize : 0)
    void expectedRemaining

    // If the server returned 200 despite a Range request, start fresh
    let writeMode: 'append' | 'truncate' = isPartial ? 'append' : 'truncate'
    // Even on 206, some servers/CDNs ignore the Range start offset and return
    // a full-file partial response. Appending that to a partial file would
    // corrupt the model. Verify Content-Range actually starts where we asked.
    if (writeMode === 'append' && existingSize > 0) {
      const contentRange = resp.headers.get('content-range')
      const rangeStart = contentRange?.match(/^bytes\s+(\d+)-/i)?.[1]
      if (rangeStart === undefined || Number.parseInt(rangeStart, 10) !== existingSize) {
        writeMode = 'truncate'
      }
    }
    if (writeMode === 'truncate') {
      // Reset: we got the full file, discard any partial data
      if (existingSize > 0) {
        task.downloadedBytes -= existingSize
        fp.downloadedBytes = 0
        existingSize = 0
      }
    }

    const hasher = task.verifySha256 ? createHash('sha256') : undefined
    // If we're appending and verifying, we need to hash the existing file too
    if (hasher && writeMode === 'append') {
      try {
        const { readFile } = await import('node:fs/promises')
        const existingBuf = await readFile(file.destPath)
        hasher.update(existingBuf)
      } catch {
        // Can't read existing file; skip hash verification for this file
      }
    }

    const stream = createWriteStream(file.destPath, writeMode === 'append' ? { flags: 'a' } : { flags: 'w' })
    let lastUpdate = 0

    // Convert the web ReadableStream into a Node.js Readable
    const readable = new Readable({ read() {} })
    const reader = (resp.body as ReadableStream<Uint8Array>).getReader()

    const pump = (async (): Promise<void> => {
      for (;;) {
        if (task.abort.signal.aborted) {
          readable.push(null)
          break
        }
        const { done, value } = await reader.read()
        if (done) { readable.push(null); break }
        if (value) {
          const buf = Buffer.from(value)
          task.downloadedBytes += buf.length
          fp.downloadedBytes += buf.length
          hasher?.update(buf)
          const now = Date.now()
          if (now - lastUpdate > 500) {
            lastUpdate = now
            this.updateProgress(task)
          }
          readable.push(buf)
        }
      }
    })().catch((err: unknown) => {
      // Propagate reader errors to the writable stream and keep the promise
      // handled even if the pipe settle path fails first.
      readable.destroy(err instanceof Error ? err : new Error(String(err)))
    })


    try {
      // Drain the pump into the readable, then pipe to file
      await new Promise<void>((resolve, reject) => {
        stream.on('error', reject)
        stream.on('finish', () => resolve())
        const onData = (chunk: Buffer): void => {
          const ok = stream.write(chunk)
          if (!ok) {
            readable.pause()
            stream.once('drain', () => readable.resume())
          }
        }
        readable.on('data', onData)
        readable.on('end', () => {
          stream.end()
        })
        readable.on('error', reject)
      })
      await pump
    } catch (err) {
      // On error, the partial file stays on disk for resume
      stream.destroy()
      throw err
    }

    // Final progress update
    this.updateProgress(task)

    // Verify SHA-256
    if (hasher && file.sha256) {
      const digest = hasher.digest('hex')
      if (digest !== file.sha256) {
        task.status = 'verifying'
        await rm(file.destPath, { force: true })
        throw new Error(`SHA-256 mismatch for ${file.name}: expected ${file.sha256}, got ${digest}`)
      }
    }
  }

  /**
   * Fetch the remote file size via a HEAD request.
   * @param url - the file URL.
   * @param task - the active task (for abort signal and proxy).
   * @returns the file size in bytes, or 0 if unknown.
   */
  private async fetchRemoteFileSize(url: string, task: ActiveTask): Promise<number> {
    try {
      const fetchOptions: RequestInit = {
        method: 'HEAD',
        signal: task.abort.signal,
      }
      if (task.proxy?.enabled && task.proxy.dispatcher) {
        Object.assign(fetchOptions, { dispatcher: task.proxy.dispatcher })
      }
      const resp = await fetch(url, fetchOptions)
      if (!resp.ok) return 0
      const len = resp.headers.get('content-length')
      return len ? Number.parseInt(len, 10) : 0
    } catch {
      return 0
    }
  }

  /**
   * Verify a file's SHA-256 digest by reading it from disk.
   * @param filePath - the file to verify.
   * @param expectedSha256 - the expected hex digest.
   * @param fileName - display name for error messages.
   */
  private async verifyFileSha256(filePath: string, expectedSha256: string, fileName: string): Promise<void> {
    const { readFile } = await import('node:fs/promises')
    const buf = await readFile(filePath)
    const digest = createHash('sha256').update(buf).digest('hex')
    if (digest !== expectedSha256) {
      await rm(filePath, { force: true })
      throw new Error(`SHA-256 mismatch for ${fileName}: expected ${expectedSha256}, got ${digest}`)
    }
  }

  /**
   * Update the task's progress and speed fields.
   * @param task - the active task.
   */
  private updateProgress(task: ActiveTask): void {
    const now = Date.now()
    const elapsed = (now - task.fileStartTime) / 1000
    if (elapsed > 0) {
      const sessionDownloaded = task.downloadedBytes - task.sessionStartBytes
      task.speed = formatSpeed(sessionDownloaded / Math.max(elapsed, 1))
    }
    task.progress = task.totalBytes > 0
      ? Math.min(100, Math.round((task.downloadedBytes / task.totalBytes) * 100))
      : 0
    task.lastSpeedUpdate = now
  }

  /**
   * Pause an active download task. The partial file remains on disk so the
   * task can be resumed later.
   * @param taskId - the task to pause.
   */
  pauseDownload(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (task && (task.status === 'downloading')) {
      task.abort.abort()
      task.status = 'paused'
      task.speed = 'paused'
      this.schedulePersist()
    }
  }

  /**
   * Resume a paused or failed download task. Continues from where the
   * partial files left off on disk.
   * @param taskId - the task to resume.
   * @returns a snapshot of the resumed task state.
   */
  async resumeDownload(taskId: string): Promise<DownloadTask | undefined> {
    const task = this.tasks.get(taskId)
    if (!task) return undefined
    if (task.status !== 'paused' && task.status !== 'failed') {
      return this.snapshot(task)
    }
    // Create a new AbortController for the resumed download
    const newAbort = new AbortController()
    // Reset downloadedBytes to the sum of completed files only.
    // The old value included bytes from in-progress files that will be
    // re-counted by downloadFileWithResume (line 342: task.downloadedBytes += existingSize).
    // Without this reset, every pause/resume cycle double-counts those bytes.
    let completedBytes = 0
    let inProgressExistingBytes = 0
    for (const fp of task.fileProgress.values()) {
      if (fp.completed) {
        completedBytes += fp.downloadedBytes
      } else {
        // For the in-progress file, check how many bytes already exist on disk.
        // These will be re-added by downloadFileWithResume, so we include them
        // in sessionStartBytes to avoid inflating the speed calculation.
        try {
          // We don't have the destPath here directly, but fp.downloadedBytes
          // already tracks the on-disk size for in-progress files.
          inProgressExistingBytes += fp.downloadedBytes
        } catch {
          // File doesn't exist on disk yet.
        }
      }
    }
    // sessionStartBytes includes both completed files AND existing bytes of
    // in-progress files, so that speed = (newly downloaded bytes) / elapsed,
    // not (existing + newly downloaded) / elapsed.
    const sessionStartBytes = completedBytes + inProgressExistingBytes
    // We need to replace the abort controller — since it's readonly,
    // we use a workaround: create a new task object
    const resumedTask: ActiveTask = {
      ...task,
      abort: newAbort,
      status: 'downloading',
      speed: '0 MB/s',
      fileStartTime: Date.now(),
      lastSpeedUpdate: 0,
      downloadedBytes: completedBytes,
      sessionStartBytes,
    }
    // Copy file progress — don't reset completed files
    this.tasks.set(taskId, resumedTask)
    this.modelTaskIndex.set(resumedTask.modelId, taskId)

    void this.runDownload(resumedTask).catch((err) => {
      if (resumedTask.status !== 'paused' && resumedTask.status !== 'cancelled') {
        resumedTask.status = 'failed'
        resumedTask.speed = String(err)
      }
      this.schedulePersist()
    })
    this.schedulePersist()

    return this.snapshot(resumedTask)
  }

  /**
   * Cancel an active download task and delete partial files.
   * @param taskId - the task to cancel.
   */
  cancelDownload(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (task && (task.status === 'downloading' || task.status === 'paused')) {
      task.abort.abort()
      task.status = 'cancelled'
      task.speed = 'cancelled'
      // Clean up partial files
      for (const file of task.files) {
        void rm(file.destPath, { force: true })
      }
      this.schedulePersist()
    }
  }

  /**
   * Get a snapshot of a task's current state.
   * @param taskId - the task to inspect.
   * @returns a {@link DownloadTask} snapshot or undefined if not found.
   */
  getTask(taskId: string): DownloadTask | undefined {
    const task = this.tasks.get(taskId)
    return task ? this.snapshot(task) : undefined
  }

  /**
   * Find a download task by its model ID.
   * @param modelId - the catalog model ID.
   * @returns a snapshot of the task, or undefined if not found.
   */
  getTaskByModelId(modelId: string): DownloadTask | undefined {
    const taskId = this.modelTaskIndex.get(modelId)
    if (!taskId) return undefined
    return this.getTask(taskId)
  }

  /**
   * List all download task snapshots.
   */
  listTasks(): DownloadTask[] {
    return Array.from(this.tasks.values()).map(t => this.snapshot(t))
  }

  /**
   * Remove a completed or failed task from tracking.
   * @param taskId - the task to remove.
   */
  removeTask(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (task) {
      this.modelTaskIndex.delete(task.modelId)
    }
    this.tasks.delete(taskId)
  }

  /** Project an active task into an immutable snapshot. */
  private snapshot(task: ActiveTask): DownloadTask {
    return {
      id: task.id,
      name: task.name,
      modelId: task.modelId,
      source: task.source,
      ...(task.quantization !== undefined && { quantization: task.quantization }),
      size: formatSize(task.totalBytes),
      status: task.status,
      progress: task.progress,
      speed: task.speed,
      currentFile: task.currentFile,
      totalFiles: task.totalFiles,
    }
  }

  // ── Task persistence across restarts ──

  /** Path of the persisted download-task state file. */
  private readonly stateFile = join(homedir(), '.tax', 'local-model-center', 'downloads.json')

  /** Debounced persistence trigger so hot progress updates stay cheap. */
  private persistTimer: ReturnType<typeof setTimeout> | undefined

  /** Schedule a best-effort persistence write of the current task list. */
  private schedulePersist(): void {
    if (this.persistTimer !== undefined) return
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined
      void this.persistTasks()
    }, 1000)
  }

  /**
   * Persist unfinished download tasks so a restart can show them again.
   * Completed, cancelled, and removed tasks are not written. The file is
   * best-effort: failures never break the running download.
   */
  private async persistTasks(): Promise<void> {
    type PersistedFile = DownloadFileSpec
    type PersistedTask = {
      id: string
      name: string
      modelId: string
      source: 'huggingface' | 'modelscope'
      quantization?: string | undefined
      verifySha256: boolean
      files: readonly PersistedFile[]
    }
    const pending: PersistedTask[] = []
    for (const task of this.tasks.values()) {
      if (task.status === 'completed' || task.status === 'cancelled') continue
      pending.push({
        id: task.id,
        name: task.name,
        modelId: task.modelId,
        source: task.source,
        ...(task.quantization !== undefined && { quantization: task.quantization }),
        verifySha256: task.verifySha256,
        files: task.files,
      })
    }
    try {
      await mkdir(dirname(this.stateFile), { recursive: true })
      await writeFile(this.stateFile, JSON.stringify({ version: CACHE_VERSION, tasks: pending }, undefined, 2), 'utf8')
    } catch {
      // Persistence is best-effort.
    }
  }

  /**
   * Restore download tasks persisted by a previous session. Restored tasks
   * are marked `paused` with progress recomputed from the partial files on
   * disk, so the market/detail UI shows them as unfinished and the user can
   * resume from where the files left off.
   */
  async restoreFromDisk(): Promise<void> {
    let raw: string
    try {
      raw = await readFile(this.stateFile, 'utf8')
    } catch {
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return
    }
    // Version mismatch: clear incompatible cache
    if ((parsed as { version?: number }).version !== CACHE_VERSION) {
      return
    }
    const entries = (parsed as { tasks?: unknown }).tasks
    if (!Array.isArray(entries)) return

    for (const entry of entries) {
      const t = entry as {
        id?: unknown
        name?: unknown
        modelId?: unknown
        source?: unknown
        quantization?: unknown
        verifySha256?: unknown
        files?: unknown
      }
      if (typeof t.id !== 'string' || typeof t.modelId !== 'string' ||
        (t.source !== 'huggingface' && t.source !== 'modelscope') ||
        !Array.isArray(t.files)) continue
      // Skip models already tracked (e.g. restored twice).
      if (this.modelTaskIndex.has(t.modelId)) continue

      const files = t.files as DownloadFileSpec[]
      const fileProgress = new Map<string, FileProgress>()
      let downloadedBytes = 0
      for (const [i, f] of files.entries()) {
        let existing = 0
        try {
          const st = await stat(f.destPath)
          existing = st.size
        } catch {
          // No partial file on disk yet.
        }
        downloadedBytes += existing
        fileProgress.set(f.destPath, {
          index: i,
          name: f.name,
          downloadedBytes: existing,
          totalBytes: f.size ?? 0,
          completed: false,
        })
      }

      const task: ActiveTask = {
        id: t.id,
        name: typeof t.name === 'string' ? t.name : t.modelId,
        modelId: t.modelId,
        source: t.source,
        ...(typeof t.quantization === 'string' && { quantization: t.quantization }),
        status: 'paused',
        progress: 0,
        speed: 'paused',
        currentFile: 0,
        totalFiles: files.length,
        totalBytes: files.reduce((sum, f) => sum + (f.size ?? 0), 0),
        downloadedBytes,
        files,
        fileProgress,
        abort: new AbortController(),
        fileStartTime: Date.now(),
        lastSpeedUpdate: 0,
        verifySha256: t.verifySha256 !== false,
        sessionStartBytes: downloadedBytes,
        proxy: undefined,
      }
      task.progress = task.totalBytes > 0
        ? Math.min(100, Math.round((downloadedBytes / task.totalBytes) * 100))
        : 0
      this.tasks.set(task.id, task)
      this.modelTaskIndex.set(task.modelId, task.id)
    }
  }

  /** Dispose all tasks on plugin teardown. */
  dispose(): void {
    for (const task of this.tasks.values()) {
      if (task.status === 'downloading') task.abort.abort()
      if (task.status === 'downloading') task.status = 'paused'
    }
    // Persist the (now paused) task list so a restart can restore it.
    if (this.persistTimer !== undefined) {
      clearTimeout(this.persistTimer)
      this.persistTimer = undefined
    }
    void this.persistTasks()
    this.tasks.clear()
    this.modelTaskIndex.clear()
  }
}
