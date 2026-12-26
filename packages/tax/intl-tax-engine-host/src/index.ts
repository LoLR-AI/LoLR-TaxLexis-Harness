/**
 * Host-side wiring for the shipped LoLR international tax engine.
 *
 * The engine itself is a sealed delivery payload staged outside the source tree
 * (`resources/lolr-international-tax` in a packaged Desktop build). This package
 * owns only the pre-boot handshake: prove the SDK packages the payload needs are
 * reachable from the running installation, merge its rows onto the profile's
 * patch list, and run its readiness probe. It holds no tax logic and never reads
 * renderer-supplied paths.
 * @module @deepseek-ai/dsh-intl-tax-engine-host
 */

import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PatchOptions } from '@deepseek-ai/cordis-plugin-include'

/** Directory name of the staged payload inside the application's resource root. */
export const INTL_TAX_PAYLOAD_DIRECTORY = 'lolr-international-tax'

/** Preset id the payload registers; the roster's international tax mode. */
export const INTL_TAX_PRESET_ID = 'international-tax'

/**
 * Roster order the host pins the engine's preset to so it leads every roster.
 * Every shipped built-in declares an order of 1 or later, so zero puts the tax
 * mode first.
 */
export const INTL_TAX_PRESET_ORDER = 0

/** Loader entry id of the preset selection registry whose default this package retargets. */
export const INTL_TAX_PRESET_REGISTRY_ID = 'agent-preset-registry'

/** Environment switch that opts a launch into the international tax engine. */
export const INTL_TAX_ENABLE_ENV = 'DSH_INTL_TAX'
/** Environment variable naming the resource root that holds the staged payload. */
export const INTL_TAX_RESOURCES_ENV = 'DSH_INTL_TAX_RESOURCES'
/** Environment variable naming the per-user application data directory. */
export const INTL_TAX_USER_DATA_ENV = 'DSH_INTL_TAX_USER_DATA'
/** Environment variable naming the SDK entry of the installation being booted. */
export const INTL_TAX_SDK_ENTRY_ENV = 'DSH_INTL_TAX_SDK_ENTRY'
/** Environment variable carrying the trusted consulting-model allowlist as a JSON array (restricted policy only). */
export const INTL_TAX_ALLOWED_MODELS_ENV = 'DSH_INTL_TAX_ALLOWED_MODELS'
/** Environment variable opting the launch into the expert-review posture (`1`). */
export const INTL_TAX_EXPERT_REVIEW_ENV = 'DSH_INTL_TAX_EXPERT_REVIEW'
/** Environment variable selecting the consulting model policy: `selected` (default) or `restricted`. */
export const INTL_TAX_MODEL_ACCESS_ENV = 'DSH_INTL_TAX_MODEL_ACCESS'
/** Environment variable carrying the preset's initial model binding as a JSON `{provider, model}` object. */
export const INTL_TAX_MODEL_ENV = 'DSH_INTL_TAX_MODEL'

/** One trusted consulting-model identity; the payload matches provider and model exactly. */
export interface InternationalTaxModelRoute {
  readonly provider: string
  readonly model: string
}

/** Initial model binding of the tax preset; may carry a reasoning-effort hint. */
export interface InternationalTaxModelPreference extends InternationalTaxModelRoute {
  readonly reasoningEffort?: string
}

/** Consulting model policy: any DSH-selected model, or an explicit trusted allowlist. */
export type InternationalTaxModelAccess = 'selected' | 'restricted'

/** Options the payload accepts when it builds its patch rows and its probe. */
export interface InternationalTaxOptions {
  /** Absolute path of the interpreter the restricted worker runs under. */
  python: string
  /** Absolute private state directory the worker may write into. */
  stateDir: string
  /** Absolute, symlink-resolved SDK entry the payload resolves its peers from. */
  sdkEntry: string
  /** Consulting policy; `selected` admits any model the user picks in DSH. */
  modelAccess: InternationalTaxModelAccess
  /** Trusted allowlist; only valid under the `restricted` policy. */
  allowedModels?: readonly InternationalTaxModelRoute[]
  /** The preset's initial model binding; absent keeps the user's current selection. */
  taxModel?: InternationalTaxModelPreference
  /** Whether this launch is a controlled expert review. */
  expertReview: boolean
  /** Whether the synthetic cloud rehearsal is allowed; the desktop host keeps it off. */
  syntheticCloud: boolean
}

/** Startup proof returned by the payload's restricted worker. */
export interface InternationalTaxProof {
  readonly base: string
  readonly build: string
  readonly files: number
  readonly archive: string
  readonly records: number
  readonly skills: number
  readonly methods: number
  readonly topics: number
  readonly originals: number
  readonly coverage: number
  readonly policy: boolean
  readonly issued: boolean
  readonly modelRequests: number
  readonly [key: string]: unknown
}

/** The subset of the payload's module this host consumes. */
export interface InternationalTaxModule {
  stateRoot(userData: string): string
  mergeInternationalTax(existing: PatchOptions[], options: InternationalTaxOptions): PatchOptions[]
  probeInternationalTax(options: InternationalTaxOptions): Promise<InternationalTaxProof>
}

/** Host-owned facts the payload needs; every path comes from the launcher, never the renderer. */
export interface InternationalTaxHost {
  /** Whether this launch opted in. A disabled host leaves the patch list untouched. */
  enabled: boolean
  /** Resource root holding {@link INTL_TAX_PAYLOAD_DIRECTORY}. */
  resources: string
  /** Absolute interpreter path, normally the primary runtime's bundled CPython. */
  python: string
  /** Absolute SDK entry of the installation being booted. */
  sdkEntry: string
  /** Absolute per-user application data directory. */
  userData: string
  /** Consulting policy; absent means `selected` (any DSH-selected model). */
  modelAccess?: InternationalTaxModelAccess
  /** Trusted consulting-model allowlist; only valid under the `restricted` policy. */
  allowedModels?: readonly InternationalTaxModelRoute[]
  /** The preset's initial model binding; absent keeps the user's current selection. */
  taxModel?: InternationalTaxModelPreference
  /** Expert-review posture; absent means an ordinary launch. */
  expertReview?: boolean
}

/** Outcome of one handshake. An unavailable engine keeps the ordinary patch list. */
export interface InternationalTaxAttachment {
  /** Patch list to boot with: the merged rows, or the caller's original list. */
  patches: PatchOptions[]
  /** Whether the engine's rows were appended and its probe passed. */
  available: boolean
  /** Normalized failure code when unavailable; `OFF` when the launch did not opt in. */
  code?: string
  /** Startup proof, present only when available. */
  proof?: InternationalTaxProof
  /** Consulting policy the payload booted with; present only when available. */
  modelAccess?: InternationalTaxModelAccess
  /** Allowlist size under the restricted policy, null under `selected`; present only when available. */
  configuredModels?: number | null
  /** Whether the launch requested expert review; present only when available. */
  reviewRequested?: boolean
}

/**
 * Normalize a handshake failure to the payload's error vocabulary. Anything the
 * payload did not label itself — a missing interpreter, an unreachable SDK peer,
 * an unreadable resource root — is a host-side fault.
 * @param error - the caught failure.
 * @returns an `INTL_TAX_*` code.
 */
export function internationalTaxFailureCode(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error)
  return /^INTL_TAX_[A-Z_]+$/.test(reason) ? reason : 'INTL_TAX_HOST'
}

/** Absolute path of the staged payload directory under one resource root. */
export function internationalTaxPayloadDirectory(resources: string): string {
  return join(resources, INTL_TAX_PAYLOAD_DIRECTORY)
}

/**
 * Load the staged payload's entry module.
 *
 * The payload ships as plain ES modules outside the asar archive, so it is
 * imported by file URL rather than resolved as a workspace package: its tree is
 * integrity-checked against its own manifest and must not be rewritten by a
 * bundler.
 * @param resources - resource root holding the payload directory.
 * @returns the payload's public module surface.
 */
export async function loadInternationalTaxModule(resources: string): Promise<InternationalTaxModule> {
  const file = join(internationalTaxPayloadDirectory(resources), 'index.mjs')
  const loaded: unknown = await import(pathToFileURL(file).href)
  if (typeof loaded !== 'object' || loaded === null) throw new Error('INTL_TAX_HOST')
  const api = loaded as Partial<InternationalTaxModule>
  if (typeof api.stateRoot !== 'function'
    || typeof api.mergeInternationalTax !== 'function'
    || typeof api.probeInternationalTax !== 'function') throw new Error('INTL_TAX_HOST')
  return api as InternationalTaxModule
}

/**
 * Append the engine's rows to a profile's patch list before Cordis is assembled.
 *
 * The caller's list is never rewritten: the payload appends its own rows and
 * refuses a duplicate registration. Every failure except that refusal keeps the
 * ordinary profile bootable, so an unsupported platform or a damaged payload
 * degrades to the normal desktop experience instead of blocking startup.
 *
 * A passing probe also makes the engine's preset the new-task default through
 * {@link withInternationalTaxDefault}. That promotion is bound to the probe: an
 * unavailable engine leaves the bundle's own default in place, so a new task
 * always resolves a preset that is actually registered.
 * @param original - the profile's fully stacked patch list.
 * @param host - launcher-owned paths and the opt-in switch.
 * @returns the patch list to boot with and whether the engine is available.
 * @throws `INTL_TAX_DUPLICATE` when the profile already registers the engine.
 */
export async function withInternationalTax(
  original: PatchOptions[],
  host: InternationalTaxHost,
): Promise<InternationalTaxAttachment> {
  if (!host.enabled) return { patches: original, available: false, code: 'OFF' }
  try {
    return attachInternationalTax(original, await internationalTaxHandshake(host))
  } catch (error) {
    const code = internationalTaxFailureCode(error)
    // A duplicate registration is a configuration fault the operator must fix;
    // silently booting without the engine would hide it.
    if (code === 'INTL_TAX_DUPLICATE') throw error
    return { patches: original, available: false, code }
  }
}

/** A passed handshake's ingredients: the payload surface, resolved options, and startup proof. */
interface InternationalTaxHandshake {
  api: InternationalTaxModule
  options: InternationalTaxOptions
  proof: InternationalTaxProof
  modelAccess: InternationalTaxModelAccess
}

/**
 * Resolve the launcher's paths, load the payload, and run its readiness probe.
 * @param host - launcher-owned paths and the opt-in switch.
 * @returns the ingredients every later merge reuses without probing again.
 * @throws the payload's normalized error codes on any handshake failure.
 */
async function internationalTaxHandshake(host: InternationalTaxHost): Promise<InternationalTaxHandshake> {
  const entry = realpathSync.native(host.sdkEntry)
  // The payload's rows mount `@deepseek-ai/dsh-agent-preset` and its adapter
  // extends `@deepseek-ai/dsh-llm`; both must resolve from the installation
  // being booted, not from this package's own workspace location.
  const require = createRequire(entry)
  require.resolve('@deepseek-ai/dsh-llm')
  require.resolve('@deepseek-ai/dsh-agent-preset')
  const api = await loadInternationalTaxModule(host.resources)
  const modelAccess = host.modelAccess ?? 'selected'
  const options: InternationalTaxOptions = {
    python: host.python,
    sdkEntry: entry,
    stateDir: api.stateRoot(realpathSync.native(host.userData)),
    modelAccess,
    // The payload rejects an allowlist beside the `selected` policy.
    ...(modelAccess === 'restricted' ? { allowedModels: host.allowedModels ?? [] } : {}),
    ...(host.taxModel === undefined ? {} : { taxModel: host.taxModel }),
    expertReview: host.expertReview ?? false,
    // The desktop distribution never enables the synthetic cloud rehearsal.
    syntheticCloud: false,
  }
  const proof = await api.probeInternationalTax(options)
  return { api, options, proof, modelAccess }
}

/**
 * Merge a passed handshake's rows onto one patch list and promote the default.
 * @param original - the profile's fully stacked patch list.
 * @param handshake - a passing {@link internationalTaxHandshake} result.
 * @returns the attachment describing the merged list.
 * @throws `INTL_TAX_DUPLICATE` when the profile already registers the engine.
 */
function attachInternationalTax(original: PatchOptions[], handshake: InternationalTaxHandshake): InternationalTaxAttachment {
  const merged = prioritizeInternationalTaxPreset(
    localizeInternationalTaxCopy(handshake.api.mergeInternationalTax(original, handshake.options)),
  )
  // The probe passed, so the preset is registered and may serve as the default.
  return {
    patches: withInternationalTaxDefault(merged),
    available: true,
    proof: handshake.proof,
    modelAccess: handshake.modelAccess,
    configuredModels: handshake.options.allowedModels?.length ?? null,
    reviewRequested: handshake.options.expertReview,
  }
}

/** Insert row id of the payload's preset declaration. */
const INTL_TAX_PRESET_ROW_ID = 'preset-lolr-international-tax'

/**
 * Drop the sealed payload's published preset copy so the display layer resolves
 * it through the roster's locale dictionaries like every other shipped mode.
 *
 * The payload is integrity-sealed and ships Chinese-only copy; rewriting its
 * files would break the signature, so the localization happens on the merged
 * in-memory rows instead. Only the display metadata is removed — the preset id
 * and guard plugin stay as the payload declared them; the roster order is pinned
 * separately by {@link prioritizeInternationalTaxPreset}.
 * @param patches - merged patch list carrying the engine's insert rows.
 * @returns the list with the preset's unlocalized name and description removed.
 */
export function localizeInternationalTaxCopy(patches: PatchOptions[]): PatchOptions[] {
  return patches.map(patch => {
    if (patch.insert === undefined) return patch
    let changed = false
    const insert = patch.insert.map(row => {
      if (row.id !== INTL_TAX_PRESET_ROW_ID || typeof row.config !== 'object' || row.config === null) return row
      const config = row.config as Record<string, unknown>
      if (config.id !== INTL_TAX_PRESET_ID) return row
      if (config.name === undefined && config.description === undefined) return row
      const { name: _name, description: _description, ...rest } = config
      changed = true
      return { ...row, config: rest }
    })
    return changed ? { ...patch, insert } : patch
  })
}

/**
 * Pin the engine's preset to the front of every roster.
 *
 * The sealed payload declares `order: 12`, which places the tax mode after the
 * shipped built-ins. Roster order is purely the declaration's `order`, and the
 * payload's files cannot be rewritten without breaking its integrity seal, so
 * the host overrides the order on the merged in-memory rows instead. Every
 * other config field — id, guard plugin, and anything the payload later adds —
 * is carried forward unchanged.
 * @param patches - merged patch list carrying the engine's insert rows.
 * @returns the list with the international tax preset's order pinned to
 *   {@link INTL_TAX_PRESET_ORDER}.
 */
export function prioritizeInternationalTaxPreset(patches: PatchOptions[]): PatchOptions[] {
  return patches.map(patch => {
    if (patch.insert === undefined) return patch
    let changed = false
    const insert = patch.insert.map(row => {
      if (row.id !== INTL_TAX_PRESET_ROW_ID || typeof row.config !== 'object' || row.config === null) return row
      const config = row.config as Record<string, unknown>
      if (config.id !== INTL_TAX_PRESET_ID) return row
      if (config.order === INTL_TAX_PRESET_ORDER) return row
      changed = true
      return { ...row, config: { ...config, order: INTL_TAX_PRESET_ORDER } }
    })
    return changed ? { ...patch, insert } : patch
  })
}

/**
 * Make the engine's preset the new-task default of an assembled patch list.
 *
 * Only a successful handshake may call this: the payload registers its preset
 * conditionally, so naming it as the deployment default while its rows are
 * absent would leave every new task without a resolvable preset. A failed or
 * declined handshake therefore keeps the bundle's own default.
 *
 * The override carries the registry's whole stacked `config` forward, because a
 * non-insert patch replaces that key outright rather than merging into it. The
 * user's `selectedDefault` is deliberately left as stacked: it outranks the
 * deployment default, so a mode chosen in Settings still wins.
 * @param patches - patch list already carrying the engine's rows.
 * @returns the list with the registry default retargeted, or unchanged when the
 *   profile mounts no preset registry.
 */
export function withInternationalTaxDefault(patches: PatchOptions[]): PatchOptions[] {
  // Later rows win, so fold the stack to find the config the registry boots with.
  let config: Record<string, unknown> = {}
  let present = false
  for (const patch of patches) {
    if (patch.id !== INTL_TAX_PRESET_REGISTRY_ID || patch.insert !== undefined) continue
    present = true
    const stacked: unknown = patch.config
    if (typeof stacked === 'object' && stacked !== null) config = { ...config, ...stacked as Record<string, unknown> }
  }
  if (!present) return patches
  return [...patches, {
    id: INTL_TAX_PRESET_REGISTRY_ID,
    config: { ...config, default: INTL_TAX_PRESET_ID },
  }]
}

/** Absolute interpreter path inside a primary-runtime payload. */
export function primaryRuntimePython(runtime: string, platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32'
    ? join(runtime, 'dependencies', 'python', 'python.exe')
    : join(runtime, 'dependencies', 'python', 'bin', 'python3')
}

/** One environment value, treated as absent when unset or empty. */
function environmentPath(environment: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = environment[key]
  return value === undefined || value === '' ? undefined : value
}

/**
 * Resolve the host facts from the launcher's environment.
 *
 * The desktop Host process publishes `DSH_PRIMARY_RUNTIME` before it boots a
 * profile; the Electron shell supplies the resource root, the per-user data
 * directory, and the installation's SDK entry. Nothing here falls back to a
 * guessed path: an incomplete launch simply leaves the engine unwired.
 * @param environment - launch environment, normally `process.env`.
 * @returns the host facts, or undefined when the launch did not opt in or lacks a path.
 */
export function internationalTaxHostFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): InternationalTaxHost | undefined {
  if (environment[INTL_TAX_ENABLE_ENV] !== '1') return undefined
  const runtime = environmentPath(environment, 'DSH_PRIMARY_RUNTIME')
  const resources = environmentPath(environment, INTL_TAX_RESOURCES_ENV)
  const userData = environmentPath(environment, INTL_TAX_USER_DATA_ENV)
  const sdkEntry = environmentPath(environment, INTL_TAX_SDK_ENTRY_ENV)
  if (runtime === undefined || resources === undefined || userData === undefined || sdkEntry === undefined) return undefined
  return { enabled: true, resources, python: primaryRuntimePython(runtime), sdkEntry, userData }
}

/**
 * Read the trusted consulting-model policy from the launch environment.
 *
 * Only the launcher's own configuration may name the policy; the payload
 * validates every entry. Since D130.3 the default policy is `selected`: any
 * model the user picks in DSH may answer. A legacy allowlist variable switches
 * the launch to `restricted` unless the access variable says otherwise, and a
 * malformed value is a configuration fault (`INTL_TAX_CONFIG`), never silently
 * narrowed.
 * @param environment - launch environment, normally `process.env`.
 * @returns the consulting policy, optional initial binding, and review posture.
 * @throws `INTL_TAX_CONFIG` when a policy variable is malformed.
 */
export function internationalTaxReviewFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): {
  modelAccess: InternationalTaxModelAccess
  allowedModels?: readonly InternationalTaxModelRoute[]
  taxModel?: InternationalTaxModelPreference
  expertReview: boolean
} {
  const rawList = environment[INTL_TAX_ALLOWED_MODELS_ENV]
  let allowedModels: readonly InternationalTaxModelRoute[] | undefined
  if (rawList !== undefined && rawList !== '') {
    let parsed: unknown
    try { parsed = JSON.parse(rawList) } catch { throw new Error('INTL_TAX_CONFIG') }
    if (!Array.isArray(parsed)) throw new Error('INTL_TAX_CONFIG')
    allowedModels = parsed as InternationalTaxModelRoute[]
  }
  const rawAccess = environment[INTL_TAX_MODEL_ACCESS_ENV]
  let modelAccess: InternationalTaxModelAccess
  if (rawAccess === undefined || rawAccess === '') modelAccess = allowedModels === undefined ? 'selected' : 'restricted'
  else if (rawAccess === 'selected' || rawAccess === 'restricted') modelAccess = rawAccess
  else throw new Error('INTL_TAX_CONFIG')
  const rawModel = environment[INTL_TAX_MODEL_ENV]
  let taxModel: InternationalTaxModelPreference | undefined
  if (rawModel !== undefined && rawModel !== '') {
    let parsed: unknown
    try { parsed = JSON.parse(rawModel) } catch { throw new Error('INTL_TAX_CONFIG') }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('INTL_TAX_CONFIG')
    taxModel = parsed as InternationalTaxModelPreference
  }
  return {
    modelAccess,
    // The payload rejects an allowlist beside the `selected` policy.
    ...(modelAccess === 'restricted' ? { allowedModels: allowedModels ?? [] } : {}),
    ...(taxModel === undefined ? {} : { taxModel }),
    expertReview: environment[INTL_TAX_EXPERT_REVIEW_ENV] === '1',
  }
}

/**
 * Build the `transformPatches` hook a profile boot consumes.
 *
 * Returns undefined when the launch did not opt in or cannot supply the payload's
 * paths, so an ordinary profile keeps its exact current boot path. A handshake
 * that fails leaves the original list in place and reports the normalized code
 * through `onUnavailable`. The first passing handshake is cached: live profile
 * recomposition re-merges the same payload options without re-running the probe.
 * @param environment - launch environment, normally `process.env`.
 * @param onUnavailable - diagnostic sink for a declined or failed handshake.
 * @returns the patch transform, or undefined when the engine is not wired.
 */
export function internationalTaxPatchTransform(
  environment: NodeJS.ProcessEnv = process.env,
  onUnavailable: (code: string) => void = () => {},
): ((patches: PatchOptions[]) => Promise<PatchOptions[]>) | undefined {
  const host = internationalTaxHostFromEnvironment(environment)
  if (host === undefined) return undefined
  // One handshake per launch; a rejected one is retried on the next call.
  let handshake: Promise<InternationalTaxHandshake> | undefined
  return async (patches) => {
    let attachment: InternationalTaxAttachment
    try {
      handshake ??= internationalTaxHandshake({ ...host, ...internationalTaxReviewFromEnvironment(environment) })
      attachment = attachInternationalTax(patches, await handshake)
    } catch (error) {
      const code = internationalTaxFailureCode(error)
      // A duplicate registration remains an assembly fault the operator must fix.
      if (code === 'INTL_TAX_DUPLICATE') throw error
      // A failed handshake may be transient (a payload being restaged); retry later.
      handshake = undefined
      attachment = { patches, available: false, code }
    }
    if (!attachment.available) onUnavailable(attachment.code ?? 'INTL_TAX_HOST')
    return attachment.patches
  }
}
