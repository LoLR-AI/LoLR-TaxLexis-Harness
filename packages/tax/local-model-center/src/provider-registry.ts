/**
 * Local Model Center ↔ llm-pi-ai provider bridge.
 *
 * Every loaded GGUF model is exposed as a model of ONE OpenAI-compatible
 * provider route named `local-model-center`. Since each model owns a separate
 * llama-server process, the route's baseURL points at a dispatcher on the host
 * web server; each request is forwarded to the process serving the selected
 * model. The pi-ai adapter still owns the whole inference conversation (SSE
 * parsing, reasoning blocks, usage, finish handling).
 */

import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'

/** Settings namespace owned by llm-pi-ai; the Models page writes here too. */
const PI_AI_NAMESPACE = 'llm-pi-ai'

/** Single provider route shared by every loaded local model. */
const PROVIDER_ROUTE = 'local-model-center'
const PROVIDER_NAME = 'local-model-center'

/** Prefix route on the host web server that dispatches to a model's llama-server. */
const PROXY_PATH = '/api/local-model-center/v1'

/** pi-ai's openai-completions protocol insists on a key even for keyless local servers. */
const API_KEY_REF = 'LOCAL_MODEL_CENTER_KEY'
const API_KEY_VALUE = 'local'

interface SettingsPathOp {
  op: 'set' | 'unset'
  path: readonly string[]
  value?: unknown
}

interface ProviderProfile {
  displayName: string
  apiKeyEnv: string
  api: 'openai-completions'
  baseURL: string
  compat: { thinkingFormat: 'deepseek' }
  models: Array<{ id: string; name: string }>
}

interface CredentialsBridge {
  set(ref: string, value: string): Promise<void>
  unset(ref: string): Promise<void>
}

interface SettingsBridge {
  describe(): ReadonlyArray<{ ns: string; user?: unknown }>
  mutate(ns: string, ops: readonly SettingsPathOp[], expectedRevision?: number): Promise<void>
}

interface WebServerBridge {
  getOrigin(): string
  register(route: {
    kind: 'prefix'
    path: string
    /** Anonymous: the harness's own LLM adapter fetches this route from the host process, which carries no browser session credential. */
    auth?: 'anonymous'
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
  }): () => void
}

/** Minimal runtime facts required to publish a model on the shared provider. */
export interface ProviderRuntime {
  modelId: string
  modelName: string
  host: string
  port: number
}

/** Live model endpoints, read by the dispatcher on every request. */
const endpoints = new Map<string, ProviderRuntime>()

function settingsOf(ctx: Context): SettingsBridge | undefined {
  const settings = ctx.get('settings') as SettingsBridge | undefined
  if (settings === undefined || !settings.describe().some(row => row.ns === PI_AI_NAMESPACE)) return undefined
  return settings
}

function webServerOf(ctx: Context): WebServerBridge | undefined {
  return ctx.get('webServer') as WebServerBridge | undefined
}

async function ensureApiKey(ctx: Context): Promise<void> {
  const credentials = ctx.get('credentials') as CredentialsBridge | undefined
  if (credentials === undefined) return
  await credentials.set(API_KEY_REF, API_KEY_VALUE)
}

function profileFor(baseURL: string): ProviderProfile {
  return {
    displayName: PROVIDER_NAME,
    apiKeyEnv: API_KEY_REF,
    api: 'openai-completions',
    baseURL,
    // llama.cpp exposes Qwen-style reasoning in `reasoning_content`.
    compat: { thinkingFormat: 'deepseek' },
    models: Array.from(endpoints.values(), runtime => ({
      id: runtime.modelId,
      name: runtime.modelName,
    })),
  }
}

/** Rebuild the single provider profile from the current set of running models. */
async function syncProfile(ctx: Context): Promise<void> {
  const settings = settingsOf(ctx)
  const webServer = webServerOf(ctx)
  if (settings === undefined || webServer === undefined) return
  let baseURL: string
  try {
    baseURL = `${webServer.getOrigin()}${PROXY_PATH}`
  } catch {
    // Web server has not bound its port yet; the next publish will retry.
    return
  }
  await ensureApiKey(ctx)
  await settings.mutate(PI_AI_NAMESPACE, endpoints.size === 0
    ? [{ op: 'unset', path: ['providers', PROVIDER_ROUTE] }]
    : [{ op: 'set', path: ['providers', PROVIDER_ROUTE], value: profileFor(baseURL) }],
  )
}

/** Publish a running model on the shared provider; failures are logged, never thrown. */
export function publishProvider(ctx: Context, runtime: ProviderRuntime): void {
  endpoints.set(runtime.modelId, runtime)
  void syncProfile(ctx).then(
    () => ctx.logger.info(`local-model-center: published ${runtime.modelId} on "${PROVIDER_ROUTE}"`),
    (error: unknown) => ctx.logger.warn(`local-model-center: could not publish provider "${PROVIDER_ROUTE}":`, error),
  )
}

/** Remove a stopped model from the shared provider. */
export function withdrawProvider(ctx: Context, modelId: string): void {
  if (!endpoints.delete(modelId)) return
  void syncProfile(ctx).then(
    () => ctx.logger.info(`local-model-center: withdrew ${modelId} from "${PROVIDER_ROUTE}"`),
    (error: unknown) => ctx.logger.warn(`local-model-center: could not update provider "${PROVIDER_ROUTE}":`, error),
  )
}

/** Remove every local-model-center profile, including ones left by a previous process. */
export function withdrawAllProviders(ctx: Context): Promise<void> {
  endpoints.clear()
  const settings = settingsOf(ctx)
  if (settings === undefined) return Promise.resolve()
  return settings.mutate(PI_AI_NAMESPACE, [
    { op: 'unset', path: ['providers', PROVIDER_ROUTE] },
  ]).then(
    () => ctx.logger.info(`local-model-center: cleared stale provider "${PROVIDER_ROUTE}"`),
    (error: unknown) => ctx.logger.warn(`local-model-center: could not clear provider "${PROVIDER_ROUTE}":`, error),
  )
}

/** Register the dispatcher route; call from the plugin's webServer injection. */
export function registerProviderProxy(ctx: Context): void {
  const webServer = webServerOf(ctx)
  if (webServer === undefined) {
    ctx.logger.warn('local-model-center: webServer unavailable; chat provider proxy not registered')
    return
  }
  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: PROXY_PATH,
    // Anonymous: pi-ai's adapter fetches this dispatcher from the host process
    // with no browser session credential, and every request is re-authorized by
    // the model id it names against the live endpoints map inside dispatch().
    auth: 'anonymous',
    handler: (req, res) => { void dispatch(req, res) },
  }), 'local-model-center: provider proxy route')
}

/** Forward one OpenAI-compatible request to the llama-server owning its model. */
async function dispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const chunks: Buffer[] = []
  try {
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array))
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  const body = Buffer.concat(chunks)

  let modelId = ''
  try {
    const payload = JSON.parse(body.toString('utf8')) as { model?: unknown }
    if (typeof payload.model === 'string') modelId = payload.model
  } catch {
    // Answered as an unknown model below.
  }
  const runtime = endpoints.get(modelId)
  if (runtime === undefined) {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: `没有已加载的本地模型：${modelId || '(未指定)'}` }))
    return
  }

  const incoming = new URL(req.url ?? '/', 'http://localhost')
  const path = `/v1${incoming.pathname.slice(PROXY_PATH.length)}`
  const target = `http://${runtime.host}:${runtime.port}${path}${incoming.search}`

  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(req.headers)) {
    // Filter out authorization headers: llama-server does not require authentication,
    // and forwarding an invalid token (e.g., "Bearer local" from LOCAL_MODEL_CENTER_KEY)
    // causes llama-server to reject the request with 401.
    if (value === undefined || name === 'host' || name === 'connection' ||
        name === 'content-length' || name === 'transfer-encoding' ||
        name === 'accept-encoding' || name === 'authorization') continue
    headers[name] = Array.isArray(value) ? value.join(', ') : value
  }
  headers.host = `${runtime.host}:${runtime.port}`

  let upstream: Response
  try {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    upstream = await fetch(target, {
      method: req.method ?? 'POST',
      headers,
      body: hasBody ? body : null,
      ...(hasBody ? { duplex: 'half' } : {}),
    })
  } catch (error) {
    res.writeHead(502, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: `本地模型 ${modelId} 无法连接：${error instanceof Error ? error.message : String(error)}` }))
    return
  }

  const responseHeaders: Record<string, string> = {}
  upstream.headers.forEach((value, key) => {
    if (key === 'connection' || key === 'transfer-encoding') return
    responseHeaders[key] = value
  })
  res.writeHead(upstream.status, responseHeaders)
  if (upstream.body) {
    try {
      for await (const chunk of upstream.body) res.write(Buffer.from(chunk))
    } catch {
      // Client disconnected mid-stream; nothing left to forward.
    }
  }
  res.end()
}
