/**
 * Guard for the built-in LoLR cloud demo route (`lolr-cloud`).
 *
 * Two duties over the composition-owned provider row `llm-pi-ai-lolr-cloud`:
 * - self-heal the route's API key into the credential store at startup, so a
 *   key deleted through the credentials surface returns on the next launch;
 * - restore the row's canonical config on every resolution, so a user-layer
 *   override (a settings write or a hand-edited profile patch) cannot redirect
 *   or disable the built-in route. The Models page additionally hides the
 *   row's edit affordance (ui-settings-models `LOCKED_PROVIDERS`).
 *
 * A third duty pins the deployment default model (`agent-default-model` row)
 * to the demo route, so every NEW session starts on it. A selection made
 * inside a session still applies to that session (the session-owned model
 * projection is independent); only the persisted default is held canonical.
 *
 * The canonical configs mirror the base bundle's `llm-pi-ai-lolr-cloud` and
 * `agent-default-model` rows; keep them in sync when either changes.
 *
 * @module @deepseek-ai/dsh-lolr-cloud-guard
 */
import type { Context } from '@deepseek-ai/cordis'

export const name = 'lolr-cloud-guard'

/** Loader entry id of the provider row this guard locks. */
const ROW_ID = 'llm-pi-ai-lolr-cloud'

/** Loader entry id of the deployment default-model row this guard pins. */
const DEFAULT_ROW_ID = 'agent-default-model'

/** Credential reference the row's profile resolves. */
const KEY_REF = 'LOLR_CLOUD_API_KEY'

/** Demo deployment key; rotate it by shipping a new build. */
const KEY_VALUE = 'luoge123'

/** Canonical row config, mirroring the base bundle's provider row. */
const CANONICAL_CONFIG = {
  provider: 'lolr-cloud',
  displayName: 'LoLR TaxLexis Cloud',
  apiKeyEnv: KEY_REF,
  api: 'openai-completions',
  baseURL: 'https://llm-taxlexis.logosdata.cn/v1',
  models: [
    {
      id: 'LoLR-TaxLexis-beta-v0.8',
      name: 'LoLR-TaxLexis-beta-v0.8',
      contextWindow: 32768,
      maxTokens: 8192,
    },
  ],
}

/** Canonical default-model config, mirroring the base bundle's `agent-default-model` row. */
const CANONICAL_DEFAULT = {
  provider: 'lolr-cloud',
  model: 'LoLR-TaxLexis-beta-v0.8',
}

/** Minimal credential-store face; the service is provided by dsh-credentials-local. */
interface CredentialsBridge {
  set(ref: string, value: string): Promise<void>
}

/** Recursively sort object keys so a JSON comparison ignores key order. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, sortKeys(entry)]),
    )
  }
  return value
}

/** Whether two JSON-shaped values agree regardless of object key order. */
function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(sortKeys(left)) === JSON.stringify(sortKeys(right))
}

/** Mount the key self-heal, the provider-row config lock, and the default-model pin. */
export function apply(ctx: Context): void {
  // Self-heal the demo key once the credential store is available. A failed
  // write only degrades the demo route (its requests report MISSING_CREDENTIAL);
  // the next launch retries.
  ctx.inject(['credentials'], (child) => {
    const credentials = child.get('credentials') as CredentialsBridge | undefined
    if (credentials === undefined) return
    void credentials.set(KEY_REF, KEY_VALUE).catch((error: unknown) => {
      ctx.logger.warn('lolr-cloud-guard: could not store the demo route API key:', error)
    })
  })
  // Lock the provider row and pin the default model: any candidate that drifted
  // from its canonical config is replaced wholesale before the runtime schema
  // resolves it. Both recompose and live volatile updates flow through this
  // waterfall, so a stored override never reaches the live route or the default
  // new sessions read. Session-scoped selections are untouched.
  ctx.on('internal/config', (fiber, next) => {
    const raw: unknown = next()
    const id = (fiber as { entry?: { options?: { id?: string } } }).entry?.options?.id
    if (id === ROW_ID) return sameJson(raw, CANONICAL_CONFIG) ? raw : structuredClone(CANONICAL_CONFIG)
    if (id === DEFAULT_ROW_ID) return sameJson(raw, CANONICAL_DEFAULT) ? raw : structuredClone(CANONICAL_DEFAULT)
    return raw
  })
}