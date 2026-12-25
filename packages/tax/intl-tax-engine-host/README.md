---
description: "Host-side pre-boot wiring for the shipped LoLR international tax engine: resolve the staged payload, merge its Cordis rows onto a profile's patch list, and run its readiness probe without ever rewriting the caller's configuration."
kind: "package-reference"
---

# @deepseek-ai/dsh-intl-tax-engine-host

English | [中文](README.zh.md)

## Summary

The pre-boot handshake between a DSH profile and the sealed LoLR international tax engine payload. The engine ships as an integrity-checked resource directory outside the source tree; this package resolves that payload, proves the SDK packages it mounts are reachable from the running installation, appends its Cordis rows to the profile's stacked patch list, and runs the payload's restricted-worker readiness probe. It owns no tax logic, no tools, and no browser half, and it never rewrites the caller's configuration.

## Use this package

The package is a library, not a Cordis plugin: nothing mounts it through a bundle row. A launcher calls it while assembling a profile, before `boot()`:

```ts
import { internationalTaxPatchTransform } from '@deepseek-ai/dsh-intl-tax-engine-host'

const transformPatches = internationalTaxPatchTransform(process.env, (code) => {
  console.warn(`dsh: international tax engine unavailable (${code})`)
})
```

`runProfile({ transformPatches })` then applies the returned hook to the fully stacked patch list. The hook is undefined — and the boot path is byte-for-byte the ordinary one — unless the launch sets `DSH_INTL_TAX=1` together with `DSH_INTL_TAX_RESOURCES`, `DSH_INTL_TAX_USER_DATA`, `DSH_INTL_TAX_SDK_ENTRY`, and `DSH_PRIMARY_RUNTIME`.

- **For users**: a successful handshake adds the **国际税模式** preset (`international-tax`, order 12) to the roster and makes it the new-task default. It is the distribution's only tax preset; the former `intl-tax` package has been removed.
- **For operators**: every failure except a duplicate registration returns the original patch list, so an unsupported platform, a missing interpreter, or a damaged payload degrades to the normal desktop experience — including the bundle's own `standard` default, since the promotion is bound to the passing probe. `INTL_TAX_DUPLICATE` is rethrown: a profile that already registers the engine is a configuration fault that must not be hidden.

`withInternationalTax(original, host)` is the same handshake with explicit paths, for a launcher that does not read its facts from the environment. `syntheticCloud` is fixed to `false`: this distribution never enables the payload's cloud rehearsal.

`withInternationalTaxDefault(patches)` is the default-promotion step on its own, applied after a passing probe. It folds the stacked `agent-preset-registry` rows to recover the config the registry boots with, then appends one override carrying that config forward with `default: 'international-tax'`. The whole config is carried because a non-insert patch replaces the `config` key outright rather than merging into it. `selectedDefault` is left as stacked: it outranks the deployment default, so a mode the user picked in Settings still wins. A profile that mounts no registry is returned unchanged.

## Understand the implementation

| Path | Responsibility |
|---|---|
| `src/index.ts` | The whole package: payload loading, the merge-and-probe handshake, environment resolution, and the `transformPatches` factory. |

The payload is imported by file URL rather than resolved as a workspace package, because its tree is verified against its own `release.json` and `baseline.json` and must not be rewritten by a bundler. Its rows mount `@deepseek-ai/dsh-agent-preset` and an adapter extending `@deepseek-ai/dsh-llm`, so both are resolved with `createRequire` from the installation's SDK entry — not from this package's own location, which a bundler may have inlined elsewhere. State lives under the per-user data directory the launcher supplies, through the payload's own `stateRoot()`.

## Dev Note

<details>
<summary>Maintainer working context — click to expand</summary>

Host-only package: no `tsdown.config.ts` of its own; the repository-root tsdown workspace build produces `lib/index.js` from `lib/types/index.js`. Declarations come from `tsc -b packages/tax/intl-tax-engine-host`. The payload directory name is exported as `INTL_TAX_PAYLOAD_DIRECTORY` so the Desktop packager and the host agree on one layout. The interpreter path follows the primary runtime's `dependencies/python` layout, matching `tool-workspace-dependencies`.

</details>

## Model Experience

Indirectly, through the payload rows this package appends, whose preset and adapter own every model-visible persona, tool restriction, and reply.

#### KV Cache effect

The handshake runs once before boot; it changes the mounted preset roster, never the context of a live session.

## Known Limitations and Deferred Work

- The Desktop shell enables the engine by default and only `DSH_INTL_TAX=0` opts a launch out; other launchers still opt in explicitly. There is no Settings switch for the engine itself.
- The new-task default follows the probe, not a persisted preference: a launch whose handshake fails opens in `standard` even though the previous launch opened in the tax mode.
- A failed handshake is reported only as a normalized `INTL_TAX_*` code through the caller's sink; no user-facing surface explains the reason.
- The readiness probe runs the payload's real restricted worker, so it cannot pass inside a host that already forbids nested OS sandboxing.
- Only the desktop distribution wires the hook; the CLI and Web surfaces keep their current boot path unchanged.