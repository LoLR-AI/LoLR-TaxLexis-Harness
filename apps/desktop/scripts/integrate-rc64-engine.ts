/**
 * Reproducible integration of the RC6.4 independent sealed tax engine into a
 * built LoLR TaxLexis Harness host. Unlike the legacy D130.x drop-in kit
 * (`prepare-intl-tax.ts` / `upgrade-intl-tax-kit.ts`), RC6.4 ships a standalone
 * nested `TaxEngine.app` helper with its own CPython. The vendor engineering
 * kit (`LoLR-RC64-Engineering`, entry `run.mjs`) performs the sealed
 * integration against a specific host; this script is a thin, project-side
 * wrapper that standardises paths, environment and preflight checks so the
 * integration is repeatable from the repository instead of ad-hoc temp dirs.
 *
 * Subcommands:
 *   pack        Release-channel signed pack (vendor `flow pack`). Embeds the
 *               engine into a clean, signed host and runs the full acceptance
 *               replay. Requires owner-ceremony materials (see below).
 *   accept      Re-run acceptance against an installed/unpacked app
 *               (vendor `accept`).
 *   stage-host  H1 host-native compatibility staging (vendor H1
 *               `tools/stage-host.mjs`). Produces a replacement `dsh/` runtime
 *               directory that feeds electron-builder's `preparedRuntime` seam
 *               (see electron-builder-config.mjs). `ventura` targets macOS
 *               13.5+; `core` targets 14+.
 *
 * Usage:
 *   pnpm run integrate:rc64 pack --kit <RC64_DIR> --handoff <DIR> --code <CODE> \
 *       --profile <PROFILE.json> --out <NEW_OUT>
 *   pnpm run integrate:rc64 accept --kit <RC64_DIR> --job <OUT.job.json> \
 *       --out <OUT> --installed <APP|AUTO>
 *   pnpm run integrate:rc64 stage-host --h1 <H1_DIR> --profile ventura \
 *       --dsh <DSH_DIR> --runtime-pin <SHA256> --out <NEW_STAGE> \
 *       [--mode release --identity <CERT_SHA1> --team <TEAM_ID>]
 *
 * Environment:
 *   DSH_RC64_KIT   Default for --kit (vendor RC6.4 engineering directory).
 *   DSH_RC64_H1    Default for --h1 (LoLR-RC64-H1 directory).
 *   LOLR_NODE24    Approved Node 24 binary used to invoke the vendor kit.
 *
 * Prerequisites for `pack` (release channel):
 *   - A clean, Developer-ID-signed host app for the target architecture, whose
 *     app.asar SHA-256 matches the profile's `asar` pin. The host is rebuilt by
 *     the normal `package:mac:*` pipeline; this script does not build it.
 *   - Owner-ceremony materials produced once per content batch: a `handoff`
 *     directory, the batch registration `code`, and a platform `profile.json`
 *     (vendor `flow propose/vote/activate/plan/issue/configure`). The publisher
 *     key is unlocked interactively at pack time (stdio is inherited).
 *
 * macOS 26 build-machine adaptations (apply to a WORKING COPY of the kit, never
 * to a sealed delivery; record them in the kit's adaptation notes):
 *   - tools/host.mjs `lipo`: macOS 26 CLT rejects `-verify_arch <arch> <file>`;
 *     the file operand must precede the flag (`lipo <file> -verify_arch <arch>`).
 *   - pack-entry.mjs: an x64 host needs post-signing pins for frame-forwarding,
 *     shared-texture-hop and shared-texture-ingress, plus the host `labHost`
 *     asar pin. Without them the x64 pack fails with `native pin missing`.
 *   - The lab channel cannot start the engine on macOS 26: ad-hoc + hardened
 *     runtime library validation rejects the ad-hoc libpython ("different Team
 *     IDs"). Use the release channel (same-Team Developer ID) on macOS 26.
 *   - codesign `--timestamp` fails ("timestamp service not available") while a
 *     system HTTP/SOCKS proxy is active. Disable the proxy for the signing
 *     window; this script warns when one is detected.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

interface Options {
  command: string
  flags: Map<string, string>
}

function parseArguments(argv: readonly string[]): Options {
  const command = argv[0]
  if (command === undefined || !['pack', 'accept', 'stage-host'].includes(command)) {
    throw new Error('integrate rc64: expected subcommand pack | accept | stage-host')
  }
  const flags = new Map<string, string>()
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === undefined) break
    if (!arg.startsWith('--')) throw new Error(`integrate rc64: unexpected argument ${arg}`)
    const value = argv[++i]
    if (value === undefined || value.startsWith('--')) throw new Error(`integrate rc64: ${arg} needs a value`)
    flags.set(arg.slice(2), value)
  }
  return { command, flags }
}

function requireFlag(flags: Map<string, string>, name: string, env?: string): string {
  const value = flags.get(name) ?? (env !== undefined ? process.env[env] : undefined)
  if (value === undefined || value === '') throw new Error(`integrate rc64: --${name} is required${env !== undefined ? ` (or ${env})` : ''}`)
  return value
}

function absoluteDirectory(path: string, label: string): string {
  const absolute = isAbsolute(path) ? path : resolve(path)
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) throw new Error(`integrate rc64: ${label} is not a directory: ${absolute}`)
  return absolute
}

function absoluteFile(path: string, label: string): string {
  const absolute = isAbsolute(path) ? path : resolve(path)
  if (!existsSync(absolute) || !statSync(absolute).isFile()) throw new Error(`integrate rc64: ${label} is not a file: ${absolute}`)
  return absolute
}

function nodeBinary(): string {
  const pinned = process.env.LOLR_NODE24
  if (pinned !== undefined && pinned !== '') return pinned
  return process.execPath
}

/** Run a vendor kit script with inherited stdio so interactive key/cert prompts reach the TTY. */
function runKit(cwd: string, script: string, args: readonly string[]): void {
  execFileSync(nodeBinary(), [script, ...args], { cwd, stdio: 'inherit', env: process.env })
}

/** Warn when a macOS system proxy is active; codesign timestamping fails behind one. */
function warnMacProxy(): void {
  if (process.platform !== 'darwin') return
  try {
    for (const kind of ['-getwebproxy', '-getsecurewebproxy', '-getsocksfirewallproxy']) {
      const out = execFileSync('/usr/sbin/networksetup', [kind, 'Wi-Fi'], { encoding: 'utf8' })
      if (/^Enabled: Yes/m.test(out)) {
        console.warn(`integrate rc64: a system proxy is active (${kind}); codesign --timestamp may fail. Disable it for the signing window.`)
        return
      }
    }
  } catch {
    // networksetup unavailable or interface name differs; non-fatal.
  }
}

function pack(flags: Map<string, string>): void {
  const kit = absoluteDirectory(requireFlag(flags, 'kit', 'DSH_RC64_KIT'), '--kit')
  const handoff = absoluteDirectory(requireFlag(flags, 'handoff'), '--handoff')
  const code = requireFlag(flags, 'code')
  const profile = absoluteFile(requireFlag(flags, 'profile'), '--profile')
  const out = requireFlag(flags, 'out')
  if (!/^[a-f\d]{64}$/.test(code)) throw new Error('integrate rc64: --code must be the 64-hex batch registration code')
  if (existsSync(out)) throw new Error(`integrate rc64: --out must not exist yet: ${out}`)
  warnMacProxy()
  // Vendor release pack: signs helper + frameworks with the same Developer ID,
  // embeds the engine, rebuilds the ASAR, signs outward, runs full acceptance.
  runKit(kit, 'run.mjs', ['flow', 'pack', handoff, code, profile, isAbsolute(out) ? out : resolve(out)])
}

function accept(flags: Map<string, string>): void {
  const kit = absoluteDirectory(requireFlag(flags, 'kit', 'DSH_RC64_KIT'), '--kit')
  const job = absoluteFile(requireFlag(flags, 'job'), '--job')
  const out = absoluteDirectory(requireFlag(flags, 'out'), '--out')
  const installed = requireFlag(flags, 'installed')
  const target = installed === 'AUTO' ? 'AUTO' : absoluteDirectory(installed, '--installed')
  runKit(kit, 'run.mjs', ['accept', job, out, target])
}

function stageHost(flags: Map<string, string>): void {
  const h1 = absoluteDirectory(requireFlag(flags, 'h1', 'DSH_RC64_H1'), '--h1')
  const profile = requireFlag(flags, 'profile')
  if (!['core', 'ventura'].includes(profile)) throw new Error('integrate rc64: --profile must be core | ventura')
  const dsh = absoluteDirectory(requireFlag(flags, 'dsh'), '--dsh')
  const runtimePin = requireFlag(flags, 'runtime-pin')
  if (!/^[a-f\d]{64}$/.test(runtimePin)) throw new Error('integrate rc64: --runtime-pin must be the approved desktop-runtime.json SHA-256')
  const out = requireFlag(flags, 'out')
  if (existsSync(out)) throw new Error(`integrate rc64: --out must not exist yet: ${out}`)
  const mode = flags.get('mode') ?? 'lab'
  const args = ['tools/stage-host.mjs', mode, profile, dsh, runtimePin, isAbsolute(out) ? out : resolve(out)]
  if (mode === 'release') {
    const identity = requireFlag(flags, 'identity')
    const team = requireFlag(flags, 'team')
    if (!/^[\dA-F]{40}$/.test(identity)) throw new Error('integrate rc64: --identity must be a 40-hex uppercase certificate SHA-1')
    if (!/^[A-Z\d]{10}$/.test(team)) throw new Error('integrate rc64: --team must be a 10-character Team ID')
    args.push(identity, team)
    warnMacProxy()
  } else if (mode !== 'lab') {
    throw new Error('integrate rc64: --mode must be lab | release')
  }
  runKit(h1, args[0]!, args.slice(1))
}

function main(): void {
  const { command, flags } = parseArguments(process.argv.slice(2))
  if (command === 'pack') pack(flags)
  else if (command === 'accept') accept(flags)
  else stageHost(flags)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}