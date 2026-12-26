/**
 * Stage the LoLR international tax engine payload into a release target.
 *
 * The engine is a sealed delivery kit, either tracked in the repository's
 * `kits/intl-tax` area or kept in the legacy artifact area beside the
 * repository. Two kit formats are understood:
 * - legacy packer kits (`tools/pack.py` + `module/`): staging is delegated to
 *   the kit's own packer, which verifies every file against the kit manifest
 *   before copying and re-verifies the copy afterwards;
 * - signed kits (`manifest.json` + `tools/check-kit.mjs`, payload already laid
 *   out under `resources/lolr-international-tax`): the manifest signature and
 *   every file hash are verified against the pinned trusted public key, the
 *   payload is copied verbatim, and the copy is re-verified by the kit's own
 *   integrity checker.
 * This script owns only the destination layout and the interpreter invocation;
 * it never renames, recompresses, or rewrites a payload file.
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { INTL_TAX_PAYLOAD_DIRECTORY } from '../../../packages/tax/intl-tax-engine-host/src/index.ts'
import { resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'

/** Environment variable naming the delivery kit root. */
export const INTL_TAX_KIT_ENV = 'DSH_INTL_TAX_KIT'
/** Environment variable naming the build-host Python used to run the kit's packer. */
export const INTL_TAX_PYTHON_ENV = 'DSH_INTL_TAX_PYTHON'
/** Environment variable overriding the pinned trusted-key SHA-256 (per-batch resealed kits). */
export const INTL_TAX_TRUSTED_KEY_ENV = 'DSH_INTL_TAX_TRUSTED_KEY_SHA256'

/**
 * SHA-256 of the trusted Ed25519 public key (DER SPKI) that signs signed-kit
 * manifests. Pinned here as the trust root; it must equal the key embedded in
 * the payload's own `integrity.mjs`, which the kit checker enforces. Rotated
 * with the D130.12-S1.3 delivery (previous roots: 63f48f1b…3e397, D130.12-S1.2;
 * d13e72f1…a7e97, D130.12-S1; caeeb32a…eab7c, D130.12-RC1;
 * 42c5d76c…30f60, D130.10 era).
 */
export const INTL_TAX_TRUSTED_KEY_SHA256 = '62db9b06394339b82501de5edc023308a8c807472baa6c59fc5080f3e15b08a3'

const REPOSITORY_ROOT = resolve(import.meta.dirname, '..', '..', '..')
/** Git-tracked kit area inside the repository; the newest kit here wins. */
const INTL_TAX_BUNDLED_KIT_AREA = resolve(REPOSITORY_ROOT, 'kits', 'intl-tax')
/** Legacy controlled artifact area beside the repository, kept as a fallback. */
const INTL_TAX_KIT_AREA = resolve(REPOSITORY_ROOT, '..', 'doc')

/**
 * Newest bundled delivery kit, so a kit upgrade is a drop-in directory change.
 * The git-tracked area wins over the legacy beside-repository area.
 * @returns the absolute kit root, or undefined when no bundled kit is present.
 */
export function bundledInternationalTaxKit(): string | undefined {
  return newestKitIn(INTL_TAX_BUNDLED_KIT_AREA) ?? newestKitIn(INTL_TAX_KIT_AREA)
}

/**
 * Newest kit inside one area.
 *
 * Kits are named `LoLR-IntlTax-Engine-D<major>.<minor>`; the highest numeric
 * version wins and a directory only counts when it carries a packer entry
 * (legacy format) or a signed manifest with its checker (signed format).
 * @param area - absolute directory holding zero or more delivery kits.
 * @returns the absolute kit root, or undefined when the area holds no kit.
 */
function newestKitIn(area: string): string | undefined {
  if (!existsSync(area)) return undefined
  let best: { kit: string; version: number[] } | undefined
  for (const entry of readdirSync(area, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const match = /^LoLR-IntlTax-Engine-D(\d+(?:\.\d+)*)$/.exec(entry.name)
    if (match === null) continue
    const kit = join(area, entry.name)
    if (!existsSync(join(kit, 'tools', 'pack.py')) && !isSignedInternationalTaxKit(kit)) continue
    const version = (match[1] ?? '').split('.').map(Number)
    if (best === undefined || compareVersions(version, best.version) > 0) best = { kit, version }
  }
  return best?.kit
}

/**
 * Whether a directory is a signed delivery kit: a signed `manifest.json`, the
 * kit checker, and the payload already laid out in staging shape.
 * @param kit - absolute candidate kit root.
 */
export function isSignedInternationalTaxKit(kit: string): boolean {
  return existsSync(join(kit, 'manifest.json'))
    && existsSync(join(kit, 'tools', 'check-kit.mjs'))
    && existsSync(join(kit, 'resources', INTL_TAX_PAYLOAD_DIRECTORY, 'release.json'))
}

/** Lexicographic numeric comparison of two dotted version tuples. */
function compareVersions(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** One staging outcome. */
export interface InternationalTaxStage {
  /** Whether a payload was staged; false when no kit was supplied. */
  readonly staged: boolean
  /** Absolute resource root the packager copies into the application. */
  readonly resources: string
}

/**
 * Absolute kit root for this build: the environment override when set, else the
 * bundled delivery kit when present, else undefined so the release ships
 * without the engine.
 */
export function internationalTaxKit(environment: NodeJS.ProcessEnv = process.env): string | undefined {
  const kit = environment[INTL_TAX_KIT_ENV]
  if (kit === undefined || kit === '') return bundledInternationalTaxKit()
  if (!isAbsolute(kit)) throw new Error(`desktop intl tax: ${INTL_TAX_KIT_ENV} must be an absolute directory`)
  return kit
}

/**
 * Run the kit's packer with the flags its own entry point requires.
 *
 * `-IB` is not optional: the packer refuses to run without isolated mode and
 * without bytecode writing, so a staged tree can never gain `__pycache__`.
 * @param python - build-host interpreter.
 * @param kit - absolute delivery kit root.
 * @param args - packer subcommand and its arguments.
 */
function pack(python: string, kit: string, args: readonly string[]): void {
  execFileSync(python, ['-IB', join(kit, 'tools', 'pack.py'), ...args], {
    cwd: kit, stdio: 'inherit', timeout: 300_000,
  })
}

/**
 * Verify a signed kit against the pinned trusted key, copy its payload
 * verbatim, and re-verify the copy with the kit's own integrity checker.
 * @param kit - absolute signed delivery kit root.
 * @param destination - brand-new payload directory outside the kit.
 */
function stageSignedKit(kit: string, destination: string, environment: NodeJS.ProcessEnv): void {
  // The checker verifies the manifest signature against the pinned key and
  // every file hash, then runs the payload's own library check. A per-batch
  // resealed kit (e.g. a Developer ID re-signed macOS build) rotates the key,
  // so the pin can be overridden through the environment for that build only.
  const pin = environment[INTL_TAX_TRUSTED_KEY_ENV] ?? INTL_TAX_TRUSTED_KEY_SHA256
  if (!/^[0-9a-f]{64}$/.test(pin)) {
    throw new Error(`desktop intl tax: ${INTL_TAX_TRUSTED_KEY_ENV} must be a 64-character lowercase hex SHA-256`)
  }
  execFileSync(process.execPath, [join(kit, 'tools', 'check-kit.mjs'), pin], {
    cwd: kit, stdio: 'inherit', timeout: 300_000,
  })
  cpSync(join(kit, 'resources', INTL_TAX_PAYLOAD_DIRECTORY), destination, { recursive: true })
  // Re-verify the staged copy: the checker module is self-contained (node
  // builtins only), so importing it from the kit cannot pull kit code into
  // the payload tree.
  const checker = pathToFileURL(join(kit, 'tools', 'verify-tax.mjs')).href
  const script = `import {checkLibrary} from ${JSON.stringify(checker)};`
    + `console.log(JSON.stringify({result:'PASS',...checkLibrary(process.argv[1])}))`
  execFileSync(process.execPath, ['--input-type=module', '-e', script, destination], {
    cwd: kit, stdio: 'inherit', timeout: 300_000,
  })
}

/**
 * Stage the engine payload for the selected release target.
 *
 * A release without any kit (no `DSH_INTL_TAX_KIT` and no bundled kit) ships no
 * engine: the destination is removed so a stale payload from an earlier build
 * cannot reach the artifact.
 * @param environment - packaging environment.
 * @returns whether a payload was staged, and the resource root that holds it.
 */
export function prepareInternationalTax(environment: NodeJS.ProcessEnv = process.env): InternationalTaxStage {
  const paths = resolveDesktopTargetBuildPaths(environment)
  const resources = paths.intlTax
  const destination = join(resources, INTL_TAX_PAYLOAD_DIRECTORY)
  const kit = internationalTaxKit(environment)
  if (kit === undefined) {
    rmSync(resources, { recursive: true, force: true })
    return { staged: false, resources }
  }
  // The packer requires a brand-new destination outside the kit, so each build
  // stages from scratch rather than merging into a previous target's tree.
  rmSync(resources, { recursive: true, force: true })
  if (isSignedInternationalTaxKit(kit)) {
    stageSignedKit(kit, destination, environment)
    return { staged: true, resources }
  }
  if (!existsSync(join(kit, 'tools', 'pack.py'))) {
    throw new Error(`desktop intl tax: ${kit} is not a delivery kit (tools/pack.py is missing)`)
  }
  const python = environment[INTL_TAX_PYTHON_ENV] ?? 'python3'
  pack(python, kit, ['verify'])
  pack(python, kit, ['stage', '--out', destination])
  pack(python, kit, ['check-stage', '--input', destination])
  return { staged: true, resources }
}

if (import.meta.main) {
  const result = prepareInternationalTax()
  console.log(result.staged
    ? `desktop intl tax: staged ${join(result.resources, INTL_TAX_PAYLOAD_DIRECTORY)}`
    : `desktop intl tax: no ${INTL_TAX_KIT_ENV}; this release ships without the international tax engine`)
}
