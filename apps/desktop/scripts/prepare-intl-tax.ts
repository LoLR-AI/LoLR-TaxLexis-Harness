/**
 * Stage the LoLR international tax engine payload into a release target.
 *
 * The engine is a sealed delivery kit kept outside this repository. Staging is
 * delegated to the kit's own `tools/pack.py`, which verifies every file against
 * the kit manifest before copying and re-verifies the copy afterwards. This
 * script owns only the destination layout and the interpreter invocation; it
 * never renames, recompresses, or rewrites a payload file.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { INTL_TAX_PAYLOAD_DIRECTORY } from '../../../packages/tax/intl-tax-engine-host/src/index.ts'
import { resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'

/** Environment variable naming the delivery kit root. */
export const INTL_TAX_KIT_ENV = 'DSH_INTL_TAX_KIT'
/** Environment variable naming the build-host Python used to run the kit's packer. */
export const INTL_TAX_PYTHON_ENV = 'DSH_INTL_TAX_PYTHON'

/** One staging outcome. */
export interface InternationalTaxStage {
  /** Whether a payload was staged; false when no kit was supplied. */
  readonly staged: boolean
  /** Absolute resource root the packager copies into the application. */
  readonly resources: string
}

/** Absolute kit root from the environment, or undefined when the release ships without the engine. */
export function internationalTaxKit(environment: NodeJS.ProcessEnv = process.env): string | undefined {
  const kit = environment[INTL_TAX_KIT_ENV]
  if (kit === undefined || kit === '') return undefined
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
 * Stage the engine payload for the selected release target.
 *
 * A release without `DSH_INTL_TAX_KIT` ships no engine: the destination is
 * removed so a stale payload from an earlier build cannot reach the artifact.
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
  if (!existsSync(join(kit, 'tools', 'pack.py'))) {
    throw new Error(`desktop intl tax: ${kit} is not a delivery kit (tools/pack.py is missing)`)
  }
  const python = environment[INTL_TAX_PYTHON_ENV] ?? 'python3'
  // The packer requires a brand-new destination outside the kit, so each build
  // stages from scratch rather than merging into a previous target's tree.
  rmSync(resources, { recursive: true, force: true })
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
