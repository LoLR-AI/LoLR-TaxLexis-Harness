/**
 * One-shot upgrade of the bundled LoLR international tax engine delivery kit.
 *
 * Usage:
 *   pnpm run upgrade:intl-tax <path-to-LoLR-IntlTax-Engine-DX.Y-DSH-module.zip> [--python <bin>] [--force]
 *
 * The script verifies the ZIP (and its companion `.sha256` when present),
 * extracts it, runs the kit's own `tools/pack.py verify`, installs the kit into
 * the git-tracked `kits/intl-tax` area (older kits there are pruned so frequent
 * upgrades do not pile up; git history keeps them), and stages the payload for
 * the current desktop build target through `prepare-intl-tax.ts`. Kit discovery
 * is version-agnostic: the newest `LoLR-IntlTax-Engine-D*` directory wins, so
 * later upgrades need no code change. Commit the kit directory after upgrading.
 *
 * It never touches user data, sessions, or the host's model configuration. If
 * the new kit changes the adapter API (see its `docs/DSH-Integration.md` §01/§03),
 * the host wiring in `packages/tax/intl-tax-engine-host` must be reviewed
 * separately; this script only reports the adapter version it installed.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { prepareInternationalTax } from './prepare-intl-tax.ts'

const REPOSITORY_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const KIT_AREA = resolve(REPOSITORY_ROOT, 'kits', 'intl-tax')
const KIT_NAME = /^LoLR-IntlTax-Engine-D(\d+(?:\.\d+)*)$/

interface UpgradeOptions {
  zip: string
  python: string
  force: boolean
}

function parseArguments(argv: readonly string[]): UpgradeOptions {
  let zip: string | undefined
  let python = process.env.DSH_INTL_TAX_PYTHON ?? 'python3'
  let force = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === undefined) break
    if (arg === '--python') { python = argv[++i] ?? ''; continue }
    if (arg === '--force') { force = true; continue }
    if (arg.startsWith('--')) throw new Error(`upgrade intl tax: unknown flag ${arg}`)
    if (zip !== undefined) throw new Error('upgrade intl tax: pass exactly one ZIP path')
    zip = arg
  }
  if (zip === undefined || zip === '') throw new Error('upgrade intl tax: a delivery ZIP path is required')
  if (python === '') throw new Error('upgrade intl tax: --python needs a value')
  return { zip: isAbsolute(zip) ? zip : resolve(process.cwd(), zip), python, force }
}

/** Verify the ZIP against its companion `.sha256` file when one is supplied. */
function verifyZipDigest(zip: string): void {
  const sidecar = `${zip}.sha256`
  if (!existsSync(sidecar)) {
    console.log('upgrade intl tax: no companion .sha256; skipping ZIP digest check (verify the channel yourself)')
    return
  }
  const expected = readFileSync(sidecar, 'utf8').trim().split(/\s+/)[0]?.toLowerCase()
  if (expected === undefined || expected === '') throw new Error(`upgrade intl tax: ${sidecar} is empty`)
  const actual = createHash('sha256').update(readFileSync(zip)).digest('hex')
  if (actual !== expected) throw new Error(`upgrade intl tax: ZIP digest mismatch (expected ${expected}, got ${actual})`)
  console.log('upgrade intl tax: ZIP digest matches the companion .sha256')
}

/** Run the kit's packer; `-IB` is mandatory so no `__pycache__` can appear. */
function pack(python: string, kit: string, args: readonly string[]): void {
  execFileSync(python, ['-IB', join(kit, 'tools', 'pack.py'), ...args], { cwd: kit, stdio: 'inherit', timeout: 300_000 })
}

/** Lexicographic numeric comparison of two dotted version tuples. */
function compareVersions(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/**
 * Remove kits older than the installed one from the git-tracked area, so
 * frequent upgrades keep a single current kit in the working tree.
 * @param installedVersion - dotted version of the kit just installed.
 */
function pruneOlderKits(installedVersion: readonly number[]): void {
  for (const entry of readdirSync(KIT_AREA, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const match = KIT_NAME.exec(entry.name)
    if (match === null) continue
    const version = (match[1] ?? '').split('.').map(Number)
    if (compareVersions(version, installedVersion) >= 0) continue
    rmSync(join(KIT_AREA, entry.name), { recursive: true, force: true })
    console.log(`upgrade intl tax: pruned older kit ${entry.name} (git history keeps it)`)
  }
}

function main(): void {
  const { zip, python, force } = parseArguments(process.argv.slice(2))
  if (!existsSync(zip)) throw new Error(`upgrade intl tax: ${zip} does not exist`)
  verifyZipDigest(zip)

  const work = mkdtempSync(join(tmpdir(), 'intl-tax-upgrade-'))
  try {
    execFileSync('unzip', ['-q', '-o', zip, '-d', work], { stdio: 'inherit' })
    const roots = readdirSync(work).filter(name => /^LoLR-IntlTax-Engine-D\d+(?:\.\d+)*$/.test(name))
    const root = roots[0]
    if (roots.length !== 1 || root === undefined) throw new Error(`upgrade intl tax: expected one kit root in the ZIP, found ${roots.length}`)
    const extracted = join(work, root)
    if (!existsSync(join(extracted, 'tools', 'pack.py')) || !existsSync(join(extracted, 'module', 'release.json'))) {
      throw new Error('upgrade intl tax: the ZIP is not a delivery kit (tools/pack.py or module/release.json is missing)')
    }
    const release = JSON.parse(readFileSync(join(extracted, 'module', 'release.json'), 'utf8')) as { build?: string }
    const manifest = JSON.parse(readFileSync(join(extracted, 'MANIFEST.json'), 'utf8')) as { adapterVersion?: string }
    if (typeof release.build !== 'string' || release.build === '') throw new Error('upgrade intl tax: module/release.json has no build id')

    // The kit verifies itself against its own manifest before it may be installed.
    pack(python, extracted, ['verify'])

    const destination = join(KIT_AREA, root)
    if (existsSync(destination)) {
      if (!force) throw new Error(`upgrade intl tax: ${destination} already exists; pass --force to replace it`)
      rmSync(destination, { recursive: true, force: true })
    }
    mkdirSync(KIT_AREA, { recursive: true })
    renameSync(extracted, destination)
    pruneOlderKits((KIT_NAME.exec(root)?.[1] ?? '').split('.').map(Number))
    console.log(`upgrade intl tax: installed ${destination} (build ${release.build}, adapter ${manifest.adapterVersion ?? 'unknown'})`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }

  // Stage for the current desktop target; packaging runs prepare this step per target.
  const staged = prepareInternationalTax()
  if (!staged.staged) throw new Error('upgrade intl tax: staging found no kit after installation')
  console.log(`upgrade intl tax: staged ${join(staged.resources, 'lolr-international-tax')}`)
  console.log('upgrade intl tax: done. Restart the desktop app; repackage installers to ship the new payload.')
  console.log('upgrade intl tax: commit kits/intl-tax so the new kit ships from a fresh clone.')
  console.log('upgrade intl tax: if the adapter API changed, review docs/DSH-Integration.md §01/§03 and packages/tax/intl-tax-engine-host.')
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
