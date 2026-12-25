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

/** Options the payload accepts when it builds its patch rows and its probe. */
export interface InternationalTaxOptions {
  /** Absolute path of the interpreter the restricted worker runs under. */
  python: string
  /** Absolute private state directory the worker may write into. */
  stateDir: string
  /** Absolute, symlink-resolved SDK entry the payload resolves its peers from. */
  sdkEntry: string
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
    const entry = realpathSync.native(host.sdkEntry)
    // The payload's rows mount `@deepseek-ai/dsh-agent-preset` and its adapter
    // extends `@deepseek-ai/dsh-llm`; both must resolve from the installation
    // being booted, not from this package's own workspace location.
    const require = createRequire(entry)
    require.resolve('@deepseek-ai/dsh-llm')
    require.resolve('@deepseek-ai/dsh-agent-preset')
    const api = await loadInternationalTaxModule(host.resources)
    const options: InternationalTaxOptions = {
      python: host.python,
      sdkEntry: entry,
      stateDir: api.stateRoot(realpathSync.native(host.userData)),
      // The desktop distribution never enables the synthetic cloud rehearsal.
      syntheticCloud: false,
    }
    const merged = api.mergeInternationalTax(original, options)
    const proof = await api.probeInternationalTax(options)
    // The probe passed, so the preset is registered and may serve as the default.
    return { patches: withInternationalTaxDefault(merged), available: true, proof }
  } catch (error) {
    const code = internationalTaxFailureCode(error)
    // A duplicate registration is a configuration fault the operator must fix;
    // silently booting without the engine would hide it.
    if (code === 'INTL_TAX_DUPLICATE') throw error
    return { patches: original, available: false, code }
  }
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
 * Build the `transformPatches` hook a profile boot consumes.
 *
 * Returns undefined when the launch did not opt in or cannot supply the payload's
 * paths, so an ordinary profile keeps its exact current boot path. A handshake
 * that fails leaves the original list in place and reports the normalized code
 * through `onUnavailable`.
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
  return async (patches) => {
    const attachment = await withInternationalTax(patches, host)
    if (!attachment.available) onUnavailable(attachment.code ?? 'INTL_TAX_HOST')
    return attachment.patches
  }
}
