---
description: "First-launch experience for the LoLR TaxLexis (Harness) app: a four-page welcome tour followed by a four-step spotlight guide through Settings and the Local inference section."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-app-guide

English | [中文](README.zh.md)

## Summary

First-launch experience for the LoLR TaxLexis (Harness) app, in two phases. A full-screen welcome tour (four swipeable pages) introduces the product; finishing or skipping it always leads into a spotlight overlay that walks new users through four steps: the Settings launcher, the Hardware and engine tab, the Model market tab, and the My models tab. The browser plugin mounts one `shell.overlay` entry (`id: app-guide-overlay`); the package has no Host-side logic and its Node entry is an empty `apply()`.

## What it does

- **Welcome tour**: four swipeable pages with brand artwork, shown once per `WELCOME_TOUR_VERSION`. Both finishing and skipping the tour restart the spotlight guide so every new user sees it.
- **Spotlight guide**: highlights the Settings launcher (`button[aria-haspopup="dialog"]`) on step one, then auto-opens the settings dialog and the Local inference section and highlights the Hardware and engine tab (step two), the Model market tab (step three), and the My models tab (step four). Auto-navigation clicks are programmatic; only trusted user clicks on the highlighted target advance the guide.
- **Persists progress**: the tour records `WELCOME_TOUR_VERSION` under `dsh-app:welcome-tour-version`; the guide records `GUIDE_VERSION` under `dsh-app:guide-version` and the step index under `dsh-app:guide-current-step`, so each version of the guide runs once and survives reloads mid-flow. The Skip control completes it immediately.
- **Announces steps**: every step change dispatches the same-window `dsh-guide:step` CustomEvent (`detail.stepIndex`) so other components of the settings surface can react by navigating themselves; `onGuideStepEvent` is the matching listener helper.
- **Adapts to desktop window chrome**: on macOS the tour header reserves a traffic-light spacer; on Windows it clears the native title bar and temporarily tints the native control strip through the `--dsw-specific-sidebar-fill` / `--dsw-alias-label-primary` CSS variables, restoring them on unmount. Both adaptations follow the active color scheme.

## Understand the implementation

| Path | Responsibility |
|---|---|
| `src/client/index.ts` | Registers the `appGuide` locale dictionaries (eight languages) and the `shell.overlay` slot entry. |
| `src/client/guide.ts` | Step definitions, localized target-label lists, localStorage persistence, version gates, and the `dsh-guide:step` event helpers. |
| `src/client/WelcomeTour.tsx` / `.module.css` | The four-page swipeable tour, including the platform chrome adaptations. |
| `src/client/GuideOverlay.tsx` / `.module.css` | Phase selection (tour vs spotlight), spotlight positioning, auto-navigation, and trusted-click advancement. |
| `src/client/locales.ts` | Tour and guide copy in eight languages. |

## Model Experience

None, as the package contributes browser presentation only; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- Step targets are matched through localized button and tab labels because the settings navigation rows expose no stable test ids; new locales or label wording changes require updating the label lists in `src/client/guide.ts`.
- Bumping `GUIDE_VERSION` or `WELCOME_TOUR_VERSION` re-shows the corresponding phase for every user; setting either to `0` disables it.

## Dev Note

<details>
<summary>Maintainer working context — click to expand</summary>

The guide ships through the `web-app` bundle's `ui-app-guide` row and renders in both the browser and the Desktop shell's web view. The Windows control-strip tint samples computed styles inside `requestAnimationFrame` because sibling theme/platform effects run after the tint effect; re-tinting keys on the theme snapshot's scheme plus revision.

</details>