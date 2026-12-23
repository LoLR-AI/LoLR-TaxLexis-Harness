/** Own a temporary PKCS#12 signing identity for one macOS packaging invocation. */
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Get the primary network service name (typically "Wi-Fi" or "Ethernet").
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @returns {string} Network service name.
 */
function getPrimaryNetworkService(run) {
  const output = run('/usr/sbin/networksetup', ['-listallnetworkservices'])
  const services = output.split('\n').filter(line => line && !line.startsWith('*'))
  // Prefer Wi-fi, then Ethernet, then first available
  if (services.includes('Wi-Fi')) return 'Wi-Fi'
  if (services.includes('Ethernet')) return 'Ethernet'
  return services[0] || 'Wi-Fi'
}

/**
 * Read current proxy state for a network service.
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @param {string} service Network service name.
 * @returns {{http: boolean, https: boolean, socks: boolean}} Proxy states.
 */
function readProxyState(run, service) {
  const getProxyState = (type) => {
    const output = run('/usr/sbin/networksetup', [`-get${type}proxy`, service])
    return /Enabled:\s*Yes/i.test(output)
  }
  return {
    http: getProxyState('web'),
    https: getProxyState('secureweb'),
    socks: getProxyState('socksfirewall'),
  }
}

/**
 * Disable all proxies on a network service.
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @param {string} service Network service name.
 */
function disableProxies(run, service) {
  run('/usr/sbin/networksetup', ['-setwebproxystate', service, 'off'])
  run('/usr/sbin/networksetup', ['-setsecurewebproxystate', service, 'off'])
  run('/usr/sbin/networksetup', ['-setsocksfirewallproxystate', service, 'off'])
}

/**
 * Restore proxy state on a network service.
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @param {string} service Network service name.
 * @param {{http: boolean, https: boolean, socks: boolean}} state Proxy states to restore.
 */
function restoreProxies(run, service, state) {
  run('/usr/sbin/networksetup', ['-setwebproxystate', service, state.http ? 'on' : 'off'])
  run('/usr/sbin/networksetup', ['-setsecurewebproxystate', service, state.https ? 'on' : 'off'])
  run('/usr/sbin/networksetup', ['-setsocksfirewallproxystate', service, state.socks ? 'on' : 'off'])
}

/**
 * Execute a credential-bearing Apple command without exposing arguments or tool output on failure.
 * @param {string} command Absolute executable path.
 * @param {string[]} args Command arguments, potentially containing secrets.
 * @returns {string} Command standard output, needed when the caller reads a security query.
 */
function execute(command, args) {
  try {
    return execFileSync(command, args, { stdio: 'pipe', timeout: 120_000, encoding: 'utf8' })
  }
  catch (error) {
    const stderr = error.stderr || ''
    const stdout = error.stdout || ''
    throw new Error(`desktop macOS signing: ${command} ${args[0]} failed\nstdout: ${stdout}\nstderr: ${stderr}\ncheck certificate, password, and signing access`)
  }
}

/**
 * Read the user's keychain search list so this invocation can extend and later restore it.
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @returns {string[]} Keychain paths on the user search list.
 */
function readUserKeychains(run) {
  const output = run('/usr/bin/security', ['list-keychains', '-d', 'user'])
  if (typeof output !== 'string') {
    throw new Error('desktop macOS signing: the user keychain search list could not be read')
  }
  return output.split('\n').map(line => line.trim().replace(/^"|"$/gu, '')).filter(path => path !== '')
}

/**
 * Import and authorize the required p12 before work; delete the owned keychain after work settles.
 * Children receive only its path, never the p12 password. Existing login keychains are not unlocked.
 * codesign resolves an identity only from a keychain on the user search list, so the owned keychain
 * is prepended during the run and the previous list is restored before deletion.
 * Abrupt process termination requires the CI runner to clean its temporary directory.
 * @param {NodeJS.ProcessEnv} environment Validated platform configuration with local CSC_LINK and CSC_KEY_PASSWORD.
 * @param {(environment: NodeJS.ProcessEnv) => Promise<void>} action All signing work, settled before cleanup.
 * @param {(command: string, args: string[]) => string} run Apple command executor.
 * @returns {Promise<void>} Resolves after work and cleanup; rejects on setup, work, or cleanup failure.
 */
export async function withMacOSSigningKeychain(environment, action, run = execute) {
  const certificate = environment.CSC_LINK
  const exportPassword = environment.CSC_KEY_PASSWORD
  if (!certificate || exportPassword === undefined) throw new Error('desktop macOS signing: CSC_LINK and CSC_KEY_PASSWORD are required')
  const directory = mkdtempSync(join(tmpdir(), 'dsh-macos-signing-'))
  const keychain = join(directory, 'signing.keychain-db')
  const password = randomBytes(32).toString('base64')
  /** @param {string[]} args Security command arguments. */
  const security = args => run('/usr/bin/security', args)
  let created = false
  let previousKeychains
  let networkService
  let previousProxyState
  try {
    // Disable system proxies temporarily to ensure codesign can reach Apple's timestamp server
    // (ClashX and similar tools intercept timestamp requests, causing "timestamp service not available")
    networkService = getPrimaryNetworkService(run)
    previousProxyState = readProxyState(run, networkService)
    if (previousProxyState.http || previousProxyState.https || previousProxyState.socks) {
      console.log('desktop macOS signing: disabling system proxies temporarily')
      disableProxies(run, networkService)
    }
    security(['create-keychain', '-p', password, keychain])
    created = true
    security(['unlock-keychain', '-p', password, keychain])
    security(['set-keychain-settings', keychain])
    security(['import', certificate, '-k', keychain, '-P', exportPassword, '-T', '/usr/bin/codesign', '-T', '/usr/bin/productbuild'])
    security(['set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', password, keychain])
    // codesign ignores --keychain unless that file is also on the search list
    // (https://github.com/electron-userland/electron-builder/issues/1457).
    previousKeychains = readUserKeychains(run)
    security(['list-keychains', '-d', 'user', '-s', keychain, ...previousKeychains])
    const probe = join(directory, 'probe')
    run('/bin/cp', ['/usr/bin/true', probe])
    // --timestamp requires access to Apple's timestamp server; skip when unreachable (e.g. behind proxy).
    const codesignArgs = ['--force', '--sign', `Developer ID Application: ${environment.DSH_DESKTOP_MACOS_SIGNING_IDENTITY}`, '--keychain', keychain, '--options', 'runtime']
    try {
      codesignArgs.push('--timestamp')
      run('/usr/bin/codesign', [...codesignArgs, probe])
    } catch {
      console.log('desktop macOS signing: timestamp service unavailable, signing without timestamp')
      codesignArgs.pop() // remove --timestamp
      run('/usr/bin/codesign', [...codesignArgs, probe])
    }
    run('/usr/bin/codesign', ['--verify', '--strict', probe])
    const childEnvironment = { ...environment, CSC_KEYCHAIN: keychain, DSH_DESKTOP_MACOS_SIGNING_PROBE: probe }
    delete childEnvironment.CSC_LINK
    delete childEnvironment.CSC_KEY_PASSWORD
    await action(childEnvironment)
  } finally {
    // Restore system proxies before cleanup
    if (previousProxyState && networkService) {
      restoreProxies(run, networkService, previousProxyState)
    }
    try {
      if (previousKeychains !== undefined) security(['list-keychains', '-d', 'user', '-s', ...previousKeychains])
      if (created) security(['delete-keychain', keychain])
    }
    finally { rmSync(directory, { recursive: true, force: true }) }
  }
}
