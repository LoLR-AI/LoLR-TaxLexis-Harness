/** Environment variable that carries the build version through one packaging and upload run. */
export const DESKTOP_BUILD_VERSION_ENV: 'DSH_DESKTOP_BUILD_VERSION'

/**
 * Validate a build version against the product version it extends.
 * @param buildVersion - Version this build publishes.
 * @param productVersion - Version the manifests declare.
 * @returns The version as semver normalizes it, which is what the artifacts will carry.
 */
export function validateDesktopBuildVersion(buildVersion: string, productVersion: string): string

/**
 * Resolve the version a build publishes.
 * @param env - Packaging or upload environment.
 * @param productVersion - Version the manifests declare.
 * @returns The build version when one is present, otherwise the product version.
 */
export function resolveDesktopBuildVersion(env: NodeJS.ProcessEnv, productVersion: string): string

/**
 * Everything a build version carries before its date, including the trailing separator.
 * @param productVersion - Version the manifests declare.
 * @returns The prefix shared by every build version of that product version.
 */
export function desktopBuildVersionPrefix(productVersion: string): string

/**
 * A build version stamped with the packaging moment in Asia/Shanghai.
 * @param productVersion - Version the manifests declare.
 * @param now - Packaging moment; defaults to the current time.
 * @returns A validated build version ending in `YYYYMMDDHHmm`.
 */
export function timestampDesktopBuildVersion(productVersion: string, now?: Date): string

/**
 * A build version dated to the day (Asia/Shanghai) with a two-digit sequence
 * that increments on every build of the same day, persisted outside the repo.
 * @param productVersion - Version the manifests declare.
 * @param now - Packaging moment; defaults to the current time.
 * @param stateFile - Sequence state path; defaults to ~/.lolr/desktop-build-day-sequence.json.
 * @returns A validated build version ending in `YYMMDDNN`.
 */
export function dayDesktopBuildVersion(productVersion: string, now?: Date, stateFile?: string): string
