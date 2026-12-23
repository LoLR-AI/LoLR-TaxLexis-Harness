---
description: "Built-in international tax agent for LoLR Buddy Personal: the intl-tax preset with its treaty/transfer-pricing/pillar-two knowledge skill, plus a daily tax brief Schedule task that arms itself once a local model finishes loading."
kind: "package-reference"
---

# @deepseek-ai/dsh-intl-tax-agent

English | [中文](README.zh.md)

## Summary

The built-in international tax capability of the LoLR Buddy Personal distribution, in one host-only plugin. It registers the `intl-tax` agent preset through `ctx.agentPresets.register()` — the standard-mode plugin combination plus an international tax persona and the bundled `skills/intl-tax-law` knowledge skill — and seeds one Schedule automation, the daily international tax brief, that follows the Local Model Center: paused while no local model runs, armed automatically once a model finishes loading, paused again once every model unloads.

The package has no browser half. Its `skills/intl-tax-law/` directory ships a `SKILL.md` with on-demand `references/` covering treaty relief, transfer pricing, and pillar two (GloBE).

## Use this package

The package ships built-in through the `base` bundle's `intl-tax-agent` row, next to `local-model-center`. Once mounted:

- **For users**: the Settings preset roster shows the international tax preset (`intl-tax`, order 0, listed first) under its localized built-in name — **International Tax mode** in English, **国际税务模式** in Chinese — and the `web-app` bundle ships it as the new-task default. The Schedule list shows **国际税务每日简报**, initially paused. Load a GGUF model in Settings → Local inference and the task arms itself; unload every model and it pauses again. Each delivery at local 09:00 creates a fresh session under the `intl-tax` preset inside the default workspace, which searches the web for tax-treaty, OECD/BEPS, and pillar-two updates and writes a Chinese brief with source links. The brief runs unattended: the preset ships no ask-user tool, and the task prompt forbids questions — the agent states explicit assumptions instead of waiting for an answer.
- **For automation**: arming also points the default model at the running local model (`local-model-center` provider) when the current default is not one, so scheduled sessions can run fully offline.

Both halves wait for their services through optional injection: the preset half needs `agentPresets`, the automation half needs `schedule`, `storageDomain`, `sessionController` (seeding a `target: new` task is refused until the Host can create sessions), and `workspaceController` (the task's `cwd` is resolved through `initializeDefault()`). A headless or TUI deployment without the Schedule row simply skips the automation.

## Understand the implementation

| Path | Responsibility |
|---|---|
| `src/index.ts` | Host entry: two `ctx.inject` blocks for the preset registration and the automation. |
| `src/preset-definition.ts` | Builds the `intl-tax` `PresetDefinition` in code: persona, standard-mode tool/plugin rows without the ask-user tool, platform-computed bash/pwsh switches, the package-local skill directory, and the plan-mode / compaction groups. |
| `src/automation.ts` | Seeds the paused daily-brief task once (task id persisted in a plugin-owned storage domain) with `target.create.cwd` pointed at the default workspace, migrates an existing task's `cwd` to it and upgrades an untouched pre-unattended seed prompt, toggles only its `active` flag on model load/unload events, and reconciles once at startup against `localModelCenter.runningModels()`. |
| `skills/intl-tax-law/` | Knowledge skill: `SKILL.md` plus `references/` on treaty relief, transfer pricing, and pillar two. |

The automation listens to the `local-model-center/model-loaded` and `local-model-center/model-unloaded` events emitted by the Local Model Center; the loaded event covers both fresh loads and startup restoration. A user-deleted task is never recreated, and user edits to title or timing are never overwritten — the plugin only manages the active flag and keeps the task's `cwd` on the default workspace. If the default workspace cannot be resolved, the task seeds without `cwd` and falls back to the Host project directory. Every schedule/settings failure is logged as a warning and never blocks host startup.

## Model Experience

Indirectly, through the preset's child plugins, which own the model-visible persona, tools, and skills. The automation adds one daily prompt delivered to fresh `intl-tax` sessions.

#### KV Cache effect

The preset composition stays stable across sessions; mounting or unmounting this plugin changes the preset roster, not live sessions.

## Known Limitations and Deferred Work

- The brief's title, prompt, and 09:00 local delivery time are fixed at seed time; afterwards the user owns them and the plugin only toggles `active`, realigns `target.create.cwd` with the default workspace, and upgrades an untouched pre-unattended seed prompt once.
- Arming switches the global default model to the loaded local model; pausing does not roll the default model back.
- The task id lives in the plugin's storage domain: clearing that state reseeds a second task on next startup.

## Dev Note

<details>
<summary>Maintainer working context — click to expand</summary>

Host-only package: no `tsdown.config.ts` of its own; the repository-root tsdown workspace build produces `lib/index.js` from `lib/types/index.js` (`pnpm exec tsdown --config-loader native --env.DSH_BUILD_FACE host`). Declarations come from `tsc -b packages/tax/intl-tax-agent`. The preset id `intl-tax` matches the retired external `tax-law-preset` package, so existing session records keep resolving after the migration; its order is 0 (the retired package used 6) so the roster lists it ahead of the shipped presets.

</details>