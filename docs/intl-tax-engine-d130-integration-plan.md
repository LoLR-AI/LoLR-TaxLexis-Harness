# International Tax Engine D130.0 Built-in Integration Plan

English | [中文](intl-tax-engine-d130-integration-plan.zh.md)

Status: implemented (stages 0–3 complete; on-device acceptance pending). Delivery kit: `../doc/LoLR-IntlTax-Engine-D130.0/` (business baseline frozen at D129.2, adapter 1.1.0-rc.1).

D130.1 upgrade (implemented): the delivery kit is replaced wholesale by `../doc/LoLR-IntlTax-Engine-D130.1/` (same D129.2 business baseline, adapter 1.1.1-rc.1). The engine now keeps the user's selected model; the trusted launcher passes the consulting allowlist through `DSH_INTL_TAX_ALLOWED_MODELS` (JSON array of exact provider/model pairs) and the review posture through `DSH_INTL_TAX_EXPERT_REVIEW=1`, both parsed by `intl-tax-engine-host`. `prepare-intl-tax.ts` falls back to the bundled D130.1 kit when `DSH_INTL_TAX_KIT` is unset, so development and packaging stage the engine by default; sessions, receipts, and user configuration are preserved.

D130.3 upgrade (implemented): the bundled kit is now `../doc/LoLR-IntlTax-Engine-D130.3/` (adapter 1.1.3-rc.1). The consulting policy defaults to `modelAccess: 'selected'` — any DSH-selected model may answer, no allowlist needed; `DSH_INTL_TAX_MODEL_ACCESS=restricted` plus `DSH_INTL_TAX_ALLOWED_MODELS` restores the legacy policy, and `DSH_INTL_TAX_MODEL` binds the preset's initial model choice. Kit discovery in `prepare-intl-tax.ts` is version-agnostic (newest `LoLR-IntlTax-Engine-D*` directory in `../doc` wins), and `pnpm run upgrade:intl-tax <zip>` (`apps/desktop/scripts/upgrade-intl-tax-kit.ts`) verifies, installs, and stages a new kit in one step.

Live-reload persistence fix (implemented): the boot-time `transformPatches` hook alone was not enough — any runtime profile recomposition (config-editor writes, HMR reloads) re-read the patch files without the transform and stopped the engine's rows as "no longer listed", so the preset vanished right after the first-run guidance wrote its provider patch. `runProfile` now publishes its transform into the `profilePatchTransform` context slot (`PROFILE_PATCH_TRANSFORM_KEY`, `@deepseek-ai/dsh-app-boot`), and `recompose()` re-applies it to every disk-read list before judging drops. `intl-tax-engine-host` caches the first passing handshake, so live reloads re-merge the same payload options without re-running the restricted-worker probe; a failed handshake is retried on the next call. Verified end to end: the roster keeps `international-tax` as default across patch-file reloads.

Companion reading: the kit's `docs/DSH-Integration.md` (the "integration guide" below) and `../doc/D130.0-DSH集成与内部时序图.pdf`.

## 1. Goal and Scope

Ship the kit's `module/` as an **external read-only resource** inside this project's desktop artifact, registering the international tax preset (id `international-tax`) at Host startup while reusing the existing session, runtime, and release pipelines. No second application, separate login, or external business server is introduced.

- In scope: the full mac-arm64 path (development, packaging, and acceptance are all possible on this machine); linux-x64 / win-x64 builds and acceptance are reserved through the existing target mechanism, and Windows native isolation is released separately as the kit requires.
- Out of scope: the synthetic cloud rehearsal (`syntheticCloud` stays `false`), development-only scripts under the kit's `checks/` and `tools/` entering the installer, and any modification of a kit file.

## 2. Established Facts (verified)

Host side:

| Fact | Location |
| --- | --- |
| Cordis patch-stack assembly point: `runProfile()` calls `readProfilePatches()` before `boot()` | `apps/cli/src/profile-boot.ts:304-335`; `packages/boot/app-boot/src/profile-context.ts:75-86` |
| desktop-host is a separate Node child process (not the Electron main process); its entry calls `runProfile({ profile: 'desktop', patchFiles: [], ... })` | `apps/desktop-host/src/index.ts:57-74`; Electron spawns it through `apps/desktop/src/host-process.ts:257-271` |
| The Electron main process already resolves `process.resourcesPath` and `app.getPath('userData')` | `apps/desktop/src/main.ts:394,401-403` |
| Python 3.12.14 already ships with Desktop: `resources/runtime/primary-runtime/dependencies/python/{bin/python3,python.exe}`, passed to the Host through `DSH_PRIMARY_RUNTIME` | `scripts/primary-runtime/lock.json:3-4`; `apps/desktop-host/src/index.ts:53`; resolution precedent `packages/skill/tool-workspace-dependencies/src/index.ts:216-219` |
| `extraResources` external-directory precedent: `{ from: buildPaths.runtime, to: 'runtime' }`; `asar: true`, signing ignores the runtime | `apps/desktop/scripts/electron-builder-config.mjs:136,174-179,195` |
| Required packages exist: `@deepseek-ai/dsh-llm` (exports `LlmAdapter`, `isAgentLoopRequest`) and `@deepseek-ai/dsh-agent-preset` | `packages/llm/llm/src/index.ts:57,190`; `packages/preset/agent-preset/src/index.ts` |
| The former built-in tax preset `intl-tax` (`@deepseek-ai/dsh-intl-tax-agent`) **has been deleted**; only the kit's `international-tax` remains. The web-app bundle's static default is `standard`, which the host promotes to `international-tax` once the handshake succeeds | `packages/bundle/web-app/cordis.patch.yml:749-760`; `packages/tax/intl-tax-engine-host/src/index.ts` |
| Build paths and acceptance entries: `desktopTargetBuildPaths()`, `prepare-runtime.ts`, `smoke-prepared-runtime.ts` / `smoke-packaged-runtime.ts`, `package-target.ts --check` | `apps/desktop/scripts/desktop-build-paths.mjs:52-68` and siblings |
| CI: this fork has no `.github/workflows`; gates are driven by `scripts/run-gates.ts` | `scripts/run-gates.ts` |

Delivery-kit side:

- 76 runtime files, all under `module/`; `tools/pack.py stage --out <dir>` produces a staged directory named `lolr-international-tax`, and `check-stage` verifies every file's SHA-256.
- Registration surface: `module/index.mjs` exports `mergeInternationalTax(original, options)`, `probeInternationalTax(options)`, and `stateRoot(userData)`; the wiring helper is `tools/with-tax.mjs` (guide §03 explicitly permits copying that helper into a host bootstrap).
- `host.mjs` injects the host Cordis services `llm`, `agents`, `agentPresets`, `sessionTitle`, and `sessions`, and hooks `agent/status`, `agent/pre-step`, and `llm/stream`.
- Platform gates (`module/platform.mjs:12-19`): macOS Darwin 23+ with `/usr/bin/sandbox-exec`; Linux kernel 6.2+ (Landlock ABI ≥ 3 plus seccomp); Windows 10 build 19045+. The Windows state path must be ≤ 184 characters.
- `platform.mjs` rejects a Python path inside `.asar`; both the modules and the interpreter must be real on-disk directories.

## 3. Integration Architecture Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| D1 wiring method | Function injection: compile the `with-tax.mjs` logic into a new host package and call `mergeInternationalTax` after `readProfilePatches()` and before `boot()`, through a new optional patch-transform hook on `runProfile` | The guide's §03 preferred method; avoids generating overlay files containing absolute paths and avoids regenerating them on every upgrade |
| D2 injection point | `apps/cli/src/profile-boot.ts` gains an optional `transformPatches?: (patches: PatchOptions[]) => Promise<PatchOptions[]>` on `runProfile` (off by default, so CLI/SDK behavior is unchanged); only `apps/desktop-host/src/index.ts` supplies it | This is the single choke point where the desktop Host assembles its Cordis configuration; desktop-host is separate from the Electron main process, so registration must happen inside that process (guide §03) |
| D3 resource shape | `extraResources` gains `{ from: <stage output>, to: 'lolr-international-tax' }`, landing at `resources/lolr-international-tax` (`Contents/Resources/lolr-international-tax` on macOS) | Same pattern as the `runtime` directory; Python and modules cannot enter the asar; the copy completes before signing |
| D4 Python | Reuse the primary runtime's Python 3.12.14: the Host derives `dependencies/python/bin/python3` (Windows `python.exe`) from `DSH_PRIMARY_RUNTIME` | No new interpreter distribution; the version matches the one the kit was tested against |
| D5 userData | The Electron main process passes `app.getPath('userData')` to desktop-host through the existing env channel; the host calls `api.stateRoot(userData)` to obtain `<userData>/lolr-international-tax/v1` | The guide requires the host to create and pass a canonical absolute path; there is no per-workspace subdivision yet, so the first version wires one application-level workspace (multi-workspace isolation is a known kit boundary) |
| D6 switch | The Desktop shell enables the engine by default (it injects `DSH_INTL_TAX=1`); only `DSH_INTL_TAX=0` opts out, and other launchers still require an explicit `=1`. A failure records only its error code and keeps ordinary mode; `INTL_TAX_DUPLICATE` is treated as an assembly fault and fails outright | The international tax mode is this distribution's headline preset and must work out of the box. Guide §03/§08: no failure may route a tax session to the default model, nor block startup |
| D7 preset consolidation and default | Delete the old `intl-tax-agent` package and everything referencing it (bundle row, dependency, `presetIntlTax*` locale keys); keep only the kit's `international-tax` (order 12). The bundle's static default stays `standard`; **after the handshake and probe pass**, `withInternationalTaxDefault` appends one `agent-preset-registry` override promoting `default` to `international-tax` | `international-tax` is registered conditionally, so writing it into the bundle would leave the default preset missing — and every new task failing with `agent-preset/not-found` — whenever the switch is off or the engine faults. Binding the promotion to the passing probe makes the tax mode the effective default while guaranteeing every degradation path still has a default that is actually registered. The override must carry the whole folded `config` forward (a non-insert patch replaces that key outright) and leave `selectedDefault` as stacked so a choice made in Settings is not overwritten. The kit's preset publishes its own `name: '国际税模式'` and never resolves through the built-in locale keys, so dropping those keys does not affect its display. Data left behind by the old package (the daily-brief Schedule task, the `intl_tax_agent` storage domain, `intl-tax` selections recorded in past sessions) stays in place unmigrated: those sessions still read their records, and continuing one returns `agent-preset/not-found` |

## 4. Work Breakdown

### Stage 0: Kit reception and staging verification (no host code changes)

1. Manage the kit as a controlled artifact (recommended: keep it out of Git; if it is committed, disable newline conversion and filters for that directory — see `.gitattributes`, guide §06).
2. Run static verification and staging at the kit root:
   ```sh
   cd ../doc/LoLR-IntlTax-Engine-D130.0
   python3 -IB tools/pack.py verify
   python3 -IB tools/pack.py stage --out /tmp/intl-tax-stage/lolr-international-tax
   python3 -IB tools/pack.py check-stage --input /tmp/intl-tax-stage/lolr-international-tax
   ```
   Pass criteria: `result=PASS`, `moduleFiles=76`, `unchangedBaselineFiles=63`, `records=207`, `routable=20`, `issued=0`.
3. Risk pre-check (see §6 R1/R2): run `--probe` once against the staged directory with the primary runtime's Python (through `probeInternationalTax`, which needs Node), confirming the stripped distribution satisfies sqlite3/ctypes/ssl/zipfile and the `__debug__` requirement.

### Stage 1: Host wiring package (new workspace package)

Add `packages/tax/intl-tax-engine-host/` (`@deepseek-ai/dsh-intl-tax-engine-host`) with one responsibility: wrap the kit's wiring helper and resolve its parameters, with no business logic.

- `src/index.ts`: port `withInternationalTax(original, host)` from `tools/with-tax.mjs`, preserving its logic and error-code semantics. Inputs:
  - `resources`: packaged mode uses `process.resourcesPath`; development mode uses the target-owned staging directory, overridable through `DSH_INTL_TAX_RESOURCES`.
  - `python`: derived from `DSH_PRIMARY_RUNTIME`, following the same `dependencies/python` layout `workspaceDependencyPaths` uses.
  - `sdkEntry`: the real `bin.js` of the dsh CLI inside the desktop-host runtime (`join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')`), verified by `createRequire` resolving the same `@deepseek-ai/dsh-llm`; see R3 for the asar case.
  - `userData`: the absolute application userData path supplied by Electron.
  - `enabled`: the launch switch; `syntheticCloud: false` is fixed.
- The package joins the existing `packages/*/*` glob in `pnpm-workspace.yaml`, so no workspace configuration change is needed; `apps/desktop-host/package.json` gains the dependency.
- Follow `docs/core-guidelines` and `docs/defensive-patterns` for subprocess, lifecycle, and teardown behavior.

### Stage 2: Startup wiring (three existing files plus the parameter channel)

1. `apps/cli/src/profile-boot.ts`: `RunProfileOptions` gains the optional `transformPatches`; `runProfile` awaits the transform on the `readProfilePatches(...)` result before handing it to `boot()`. Undefined means zero behavior change.
2. `apps/desktop-host/src/index.ts`: build the transform and pass it as `transformPatches`; when the engine is unavailable, log the code and return the patches unchanged (ordinary mode is unaffected); `INTL_TAX_DUPLICATE` follows D6.
3. `apps/desktop/src/main.ts`: add userData and the resource root to the Host's environment, following how `primaryRuntime` is passed; desktop-host reads them.
4. Switch: the first version is controlled by `DSH_INTL_TAX` so integration can proceed; a persisted desktop setting and its UI come later.
5. Failure-path verification: with a missing interpreter or module, startup still succeeds and only the international tax entry is absent; tax session history must never fall back to the default model (guaranteed by the kit's `host.mjs`, which the host must not bypass).

### Stage 3: Build and packaging

1. `apps/desktop/scripts/desktop-build-paths.mjs`: `desktopTargetBuildPaths` gains an `intlTax: join(root, 'intl-tax')` output directory.
2. Add `apps/desktop/scripts/prepare-intl-tax.ts`, wired into `prepare-runtime.ts` as its own packagingStep:
   - Input: the kit root through `DSH_INTL_TAX_KIT`; without it the step removes any stale payload and the release ships without the engine.
   - Action: run `python3 -IB tools/pack.py verify`, then `stage --out <buildPaths.intlTax>/lolr-international-tax` (the destination must be new), then `check-stage`.
   - Forbidden: renaming, recompressing, newline conversion, or generating `__pycache__` (the `-IB` flags already prevent the last one).
3. `apps/desktop/scripts/electron-builder-config.mjs`: `extraResources` gains `{ from: join(buildPaths.intlTax, 'lolr-international-tax'), to: 'lolr-international-tax' }` when that directory exists.
4. Signing:
   - macOS: the modules are all `.py/.mjs/.json/.bin` with no native binaries, so signing them with the application suffices; `signIgnore` needs no new exception (unlike runtime/primary-runtime, which carries an already-signed interpreter). After signing, unpack and re-run `check-stage` plus `codesign --verify --deep --strict` per guide §06.
   - Windows: the installer must grant RX to the AppContainer SID `LoLR.InternationalTax.Worker.v1` over the module and Python directories (the `icacls` flow in guide §05); this belongs to the win-x64 stage and is not implemented in this macOS change.
5. Git hygiene: if the kit or a staged payload is committed, set `-text` for those paths in `.gitattributes`; the build machine re-runs `verify` every time.

### Stage 4: Acceptance (compilation is the bar; the project rule skips test suites)

1. After each stage, run `pnpm run typecheck && pnpm run lint` plus the affected packages' build (or the root `pnpm run build`); passing compilation is the bar.
2. Manual desktop acceptance (mac-arm64):
   - `pnpm run dev:desktop` with `DSH_INTL_TAX_KIT` set (the engine is on by default): exactly one international tax mode appears in the new-session roster and it is the new-task default; asking it to check the reference version reports 207 records / 145 topics / 13 originals with version prefix `1bbe6ef24b43fb1b`.
   - Restart with `DSH_INTL_TAX=0`: the default falls back to `standard`, the other built-in presets are unaffected, and the international tax mode no longer appears in the roster.
   - Restart with a faulted engine (for example, the staged directory removed): the application still starts, the default is `standard`, and the log reports `international tax engine unavailable (<code>)`.
   - Change the default to another mode in Settings, then restart: the user's choice still wins and is not overwritten by the engine.
   - Packaged mode: after `package:desktop:mac-arm64`, run `check-stage` against the installed payload (guide §06), then record R01–R11 from the kit's `docs/QA.csv` (filled in outside the kit).
3. Optional (once approved): attach the kit's `tools/accept.py` as a standalone script after `apps/desktop/scripts/smoke-packaged-runtime.ts`, and run `tools/compare.py --require-all` once all three platform reports exist. This change does not wire it into `run-gates.ts`, keeping gates free of external artifacts.

### Stage 5: Documentation and wrap-up

1. Once implemented, place the records per `docs/AGENTS.md`: decision rationale in an Agent Note, the wiring contract in `packages/tax/intl-tax-engine-host/README.md`, and this file updated to its implemented state or archived.
2. Record the release boundary (guide §07D): this integration is for development and controlled distribution only; public release needs Windows hardware testing, signing and notarization, professional review, and an asset-confidentiality decision (`engine.bin` is unencrypted — see page 4 of the PDF).

## 5. Changed Files

| File | Action |
| --- | --- |
| `packages/tax/intl-tax-engine-host/**` | Added: helper port, parameter resolution, bilingual README |
| `apps/cli/src/profile-boot.ts` | Modified: optional `transformPatches` hook |
| `apps/desktop-host/src/index.ts`, `apps/desktop-host/package.json`, `apps/desktop-host/tsconfig.json` | Modified: wiring, dependency, project reference |
| `apps/desktop/src/main.ts` | Modified: resource root and userData passed to the Host |
| `apps/desktop/scripts/desktop-build-paths.mjs`, `desktop-build-paths.d.mts`, `prepare-runtime.ts`, `dev.ts`, `electron-builder-config.mjs` | Modified: build paths, staging step, resource copy |
| `apps/desktop/scripts/prepare-intl-tax.ts` | Added: verify + stage + check-stage wrapper |
| `packages/tax/README.md`, `packages/tax/README.zh.md` | Modified: package-group table gains the new row and drops the old one |
| `tsconfig.base.json`, `tsconfig.host.json` | Modified: generated alias and host project reference |
| `scripts/verify-package-readme-model-experience.ts` | Modified: audited sentence entry for the new package |
| `packages/tax/intl-tax-agent/**` | Deleted: the former preset package, including its skills knowledge base and daily-brief automation |
| `packages/bundle/base/cordis.patch.yml`, `packages/bundle/base/package.json` | Modified: drop the `intl-tax-agent` row and dependency |
| `packages/bundle/web-app/cordis.patch.yml` | Modified: static default preset `intl-tax` → `standard` (the host promotes it to `international-tax` when the engine is available) |
| `packages/preset/agent-preset-registry/src/display.ts`, `src/types.ts` | Modified: drop the `intl-tax` display key and its copy-key type |
| `packages/client/ui-agent-preset/src/client/locales.ts` | Modified: drop the `presetIntlTax*` copy from all 8 locales |
| `packages/tax/local-model-center/src/index.ts` | Modified: the read-only runtime surface comment no longer names the old package |

Unchanged: every file in the kit's `module/`, the remaining built-in preset rows, the default model configuration, and the user data directory.

## 6. Risks and Open Items

| # | Risk / question | Disposition |
| --- | --- | --- |
| R1 | The primary runtime is an `install_only_stripped` CPython, while the kit needs sqlite3/ctypes/ssl/zipfile and its worker checks `__debug__` (`-O` fails) | Verified in stage 0: the bundled Python 3.12.14 imports all four modules and reports `__debug__=True`, so D4 stands |
| R2 | The kit was tested on Linux arm64/musl while this project's linux target is x64 (glibc); Windows native AppContainer is untested | Accept linux-x64/win-x64 separately per guide §07 before release; this change commits only to mac-arm64 |
| R3 | In a packaged build the dsh runtime sits inside the asar, so `sdkEntry` must name a real file; `asarUnpack` already covers `*.node/exe`, but whether `bin.js` is unpacked needs confirmation | The Host passes the on-disk `runtime/node_modules/.../lib/bin.js`, and `createRequire(sdkEntry).resolve('@deepseek-ai/dsh-llm')` is the runtime check; if it fails, add the dsh CLI entry to `asarUnpack` (the `app.asar.unpacked/dsh` precedent exists) |
| R4 | userData is one application-level directory, and the kit's per-workspace isolation has not been proven multi-tenant | The first version wires one workspace and documents it; a multi-workspace mapping is a separate task |
| R5 | `host.mjs` hooks depend on host API shapes such as `ctx.agents.currentInitiator()`, `composedPreset()`, and `sessionTitle` | Compilation in stage 2 exposes a mismatch; if one appears, stop and confirm the adapter version with the supplier rather than relaxing session checks on the host side (guide §08) |
| R6 | The reference index enters its review window on 2027-01-19 (`not-current`) | Record it in the release calendar; a new reference build must ship before then, not merely an extended date |
| R7 | Kit assets are unencrypted and readable by the device holder | Decide the custody boundary per page 4 of the PDF before public distribution; this change circulates only within controlled development |
| R8 | The full `probeInternationalTax` cannot run inside an agent execution sandbox that forbids nested `sandbox-exec` | Confirmed as an environment limit, not a kit or Python defect; the complete probe must be run in a real desktop session |

## 7. Milestone Order

Stage 0 (half a day, including the R1 pre-check) → stages 1+2 (1–2 days, compilation plus manual development acceptance) → stage 3 (one day, packaged `check-stage` passing) → stage 4 manual acceptance and records (half a day) → stage 5 documentation wrap-up. Windows/Linux release and the cloud rehearsal remain separate follow-up tasks.