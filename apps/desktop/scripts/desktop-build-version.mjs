/**
 * Resolve the version one build publishes, which is not always the version the
 * repository declares.
 *
 * Desktop CI version mode `build-number` uses UTC date, workflow run number and attempt as
 * `.YYYYMMDD.run.attempt`; these identify unpublished builds, not release sequences.
 *
 * A production release publishes the version in the manifests, aligned with the
 * `dsh` npm package. A test build publishes a version that appends a date and a
 * sequence number, so one test feed can carry several builds of a single
 * product version: `0.1.6-alpha.1.20260916.1` from a prerelease base and
 * `0.1.6-test.20260916.1` from a stable one, as the release versions table in
 * `apps/desktop/packaging/README.md#release-versions` gives them. Passing that version here keeps it out
 * of the manifests, so the tracked version stays the product's while the build
 * version reaches electron-builder, the update feed, and the upload validation
 * as one input.
 *
 * `electron-updater` compares feed versions with `semver.gt` against the
 * installed `app.getVersion()`, so validation uses the same library. Sequence
 * numbers order builds within a feed under either form. The forms differ only
 * against the base itself: builds extending a prerelease outrank it, while
 * `0.1.6-test.1` ranks below `0.1.6`, which is why the stable form belongs to a
 * test feed that never serves the production release.
 */

import { parse } from 'semver'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Environment variable that carries the build version through one packaging and upload run. */
export const DESKTOP_BUILD_VERSION_ENV = 'DSH_DESKTOP_BUILD_VERSION'

/** Prerelease field that opens a test build's suffix on a stable product version. */
const STABLE_TEST_FIELD = 'test'

/**
 * Parse a version the updater would accept.
 * @param {string} version - Version to read.
 * @param {string} label - Description used in failures.
 * @returns {import('semver').SemVer} The parsed version.
 */
function parseVersion(version, label) {
  const parsed = parse(version, { loose: false })
  if (parsed === null) throw new Error(`desktop build version: ${label} ${version} is not a version`)
  if (parsed.build.length > 0) {
    // Build metadata does not participate in precedence, so two builds would compare equal to the updater.
    throw new Error(`desktop build version: ${label} ${version} cannot carry build metadata`)
  }
  return parsed
}

/**
 * The prerelease fields every build version for one product version starts with.
 * @param {import('semver').SemVer} product - Parsed product version.
 * @returns {readonly (string | number)[]} Fields a build version must repeat before its date.
 */
function requiredFields(product) {
  return product.prerelease.length === 0 ? [STABLE_TEST_FIELD] : product.prerelease
}

/**
 * Validate a build version against the product version it extends.
 * @param {string} buildVersion - Version this build publishes.
 * @param {string} productVersion - Version the manifests declare.
 * @returns {string} The version as semver normalizes it, which is what the artifacts will carry.
 */
export function validateDesktopBuildVersion(buildVersion, productVersion) {
  const build = parseVersion(buildVersion, 'build version')
  const product = parseVersion(productVersion, 'product version')
  if (build.version === product.version) return build.version
  if (build.compareMain(product) !== 0) {
    throw new Error(`desktop build version: ${buildVersion} must extend product version ${productVersion}`)
  }
  const required = requiredFields(product)
  const extendsProduct = build.prerelease.length > required.length
    && required.every((field, index) => build.prerelease[index] === field)
  if (!extendsProduct) {
    throw new Error(`desktop build version: ${buildVersion} must extend ${productVersion} as ${
      desktopBuildVersionPrefix(productVersion)}<date>.<sequence> or ${
      desktopBuildVersionPrefix(productVersion)}<date>.<run>.<attempt>`)
  }
  return build.version
}

/**
 * Resolve the version a build publishes.
 * @param {NodeJS.ProcessEnv} env - Packaging or upload environment.
 * @param {string} productVersion - Version the manifests declare.
 * @returns {string} The build version when one is present, otherwise the product version.
 */
export function resolveDesktopBuildVersion(env, productVersion) {
  const buildVersion = env[DESKTOP_BUILD_VERSION_ENV]?.trim()
  if (buildVersion === undefined || buildVersion === '') return productVersion
  return validateDesktopBuildVersion(buildVersion, productVersion)
}

/**
 * Everything a build version carries before its date, including the trailing separator.
 * @param {string} productVersion - Version the manifests declare.
 * @returns {string} The prefix shared by every build version of that product version.
 */
export function desktopBuildVersionPrefix(productVersion) {
  const product = parseVersion(productVersion, 'product version')
  const [release] = product.version.split('-')
  return `${release}-${requiredFields(product).join('.')}.`
}

/**
 * A build version stamped with the packaging moment, so the clock supplies the
 * identifier instead of a remembered sequence. Minute precision keeps two builds
 * in one hour apart, and the fixed Asia/Shanghai zone keeps stamps from different
 * machines ordered. A 12-digit stamp outranks every 8-digit date build of the
 * same base, so one base uses either stamp or date numbering, never both.
 * @param {string} productVersion - Version the manifests declare.
 * @param {Date} now - Packaging moment; defaults to the current time.
 * @returns {string} A validated build version ending in `YYYYMMDDHHmm`.
 */
export function timestampDesktopBuildVersion(productVersion, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const field = type => parts.find(part => part.type === type)?.value ?? ''
  const stamp = `${field('year')}${field('month')}${field('day')}${field('hour')}${field('minute')}`
  return validateDesktopBuildVersion(`${desktopBuildVersionPrefix(productVersion)}${stamp}`, productVersion)
}

/**
 * A build version dated to the day with a two-digit sequence that increments
 * on every build of the same day: `0.3.0-rc.2.26122601`, then `…26122602`,
 * and `…26122701` the next day. The fixed Asia/Shanghai zone keeps the day
 * boundary identical across machines. The sequence state lives outside the
 * repository so remote git syncs cannot reset it; each machine numbers its
 * own builds.
 * @param {string} productVersion - Version the manifests declare.
 * @param {Date} now - Packaging moment; defaults to the current time.
 * @param {string} stateFile - Sequence state path; defaults to ~/.lolr/desktop-build-day-sequence.json.
 * @returns {string} A validated build version ending in `YYMMDDNN`.
 */
export function dayDesktopBuildVersion(productVersion, now = new Date(), stateFile = join(homedir(), '.lolr', 'desktop-build-day-sequence.json')) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: '2-digit', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const field = type => parts.find(part => part.type === type)?.value ?? ''
  const day = `${field('year')}${field('month')}${field('day')}`
  let sequence = 0
  try {
    const state = JSON.parse(readFileSync(stateFile, 'utf8'))
    if (state?.day === day && Number.isInteger(state.sequence)) sequence = state.sequence
  } catch {
    // Missing or unreadable state starts the day's numbering at 01.
  }
  sequence += 1
  if (sequence > 99) throw new Error(`desktop build version: day ${day} already carries 99 builds; the two-digit sequence is exhausted`)
  mkdirSync(join(stateFile, '..'), { recursive: true })
  writeFileSync(stateFile, `${JSON.stringify({ day, sequence })}\n`)
  const stamp = `${day}${String(sequence).padStart(2, '0')}`
  return validateDesktopBuildVersion(`${desktopBuildVersionPrefix(productVersion)}${stamp}`, productVersion)
}
