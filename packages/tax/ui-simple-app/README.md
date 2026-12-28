---
description: "LoLR TaxLexis (Harness) brand occupants: sidebar mark and wordmark, hero brand mark, an empty home hero frame, and the LoLR TaxLexis (Harness) document title; companion patch rows disable the official brand, account, and feedback surfaces."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-simple-app

English | [中文](README.zh.md)

## Summary

Simple app brand for the LoLR TaxLexis (Harness) distribution: replaces the official DeepSeek sidebar brand and home hero decoration with custom branding, and keeps the browser document title on "LoLR TaxLexis (Harness)". The package is browser-only; its Node entry exists to satisfy the build system and does no Host-side work.

## What it does

- **Replaces sidebar brand**: injects into the `sidebar.brand.mark` and `sidebar.brand.name` slots with a custom butterfly mark (inline SVG: white butterfly on a teal rounded tile) and the "LoLR TaxLexis (Harness)" wordmark.
- **Replaces the hero brand mark**: occupies `conversation.hero.brand.mark` with the same butterfly mark on the conversation home.
- **Removes whale animation**: replaces the `conversation.hero.frame` pixel whale decoration with a layout-neutral `display: contents` wrapper, so the official canvas layer never mounts.
- **Updates document title**: sets the browser window title to "LoLR TaxLexis (Harness)" and keeps it there through a `MutationObserver` on the `<title>` element, reverting any later write by other plugins.
- **Owns its copy**: the wordmark resolves through the `simple-app` locale namespace (eight languages), so the brand name stays translatable.

## Companion patch overrides

This plugin is designed to work alongside the following patch overrides in `packages/bundle/web-app/cordis.patch.yml`:

| Row | Effect |
|-----|--------|
| `ui-brand-official` | Disabled — replaced by this plugin |
| `ui-settings-account` | Disabled — removes login/sign-out surface |
| `ui-account-notifications` | Disabled — removes account notifications |
| `ui-message-feedback` | Disabled — removes Like/Dislike buttons |
| `message-feedback` | Disabled — removes backend feedback service |

## Understand the implementation

| Path | Responsibility |
|---|---|
| `src/client/index.ts` | Registers the locale dictionaries, fills the four brand slots, and installs the title observer. |
| `src/client/SimpleAppMark.tsx` | The inline-SVG butterfly mark, sized by the slot owner's `size` prop. |
| `src/client/SimpleAppName.tsx` | The wordmark span, styled against the `--dsw-foreground` token. |
| `src/client/EmptyHeroFrame.tsx` | The `display: contents` pass-through replacing the whale canvas. |
| `src/client/locales.ts` | The `brandName` copy in eight languages. |

## Model Experience

None, as the package contributes browser presentation only; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- The brand mark is an inline SVG; a future revision may switch to an imported asset under `src/client/assets/`.
- Desktop Electron window chrome branding (the application icon and About dialog) is not addressed by this plugin; it requires changes in `apps/desktop/`.

## Dev Note

<details>
<summary>Maintainer working context — click to expand</summary>

The package keeps the `@deepseek-ai/dsh-client-ui-simple-app` name it had under `packages/client/`; renaming would churn the `web-app` roster and patch rows for no behavioral gain. The hero frame slot is a HOC whose anchor renders `display: contents`, so the pass-through wrapper adds no layout box of its own.

</details>