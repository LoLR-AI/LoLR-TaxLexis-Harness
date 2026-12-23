---
description: "LoLR Buddy Personal fork-specific plugins shipped built-in: local model management, the international tax agent preset and daily brief automation, the first-launch guide, and LoLR Buddy Personal branding."
kind: "package-group"
---

# tax/ — LoLR Buddy Personal fork-specific plugins

English | [中文](README.zh.md)

## Overview

This group collects plugins owned by the LoLR Buddy Personal fork rather than upstream deepseek-harness. The grouping principle is ownership, not capability — like `experimental/` groups by status, `tax/` groups by provenance: every package here is a fork addition that ships built-in with the tax-harness distribution through the `base` and `web-app` bundle rows. Keeping fork additions in one subtree minimizes the merge surface when syncing upstream.

Capabilities that are generic or intended for upstream contribution belong in their capability groups instead; this group only holds what upstream will not have. Package names are unchanged from their original locations, so bundle patches and dependency rows keep resolving by name. Client dependency policy still covers these packages through their `dsh.client` manifests even outside `packages/client/`.

## Packages

| Package | Responsibility | ctx key |
|---|---|---|
| [`intl-tax-agent`](intl-tax-agent/README.md) | Built-in international tax capability: the `intl-tax` agent preset with its treaty/transfer-pricing/pillar-two knowledge skill, plus a daily tax brief Schedule task that arms once a local model loads and pauses when all unload | registers into `ctx.agentPresets`; manages one `ctx.schedule` task |
| [`local-model-center`](local-model-center/README.md) | Local AI model management: live HuggingFace/ModelScope market, resumable GGUF downloads, import/load/unload on the built-in llama.cpp engine, hardware detection and engine catalog, plus the Settings Local inference section | registers into `ctx.tools` |
| [`ui-app-guide`](ui-app-guide/README.md) | First-launch experience: a four-page welcome tour followed by a four-step spotlight guide through Settings and the Local inference section | registers into `ctx.slots` (`shell.overlay`) |
| [`ui-simple-app`](ui-simple-app/README.md) | LoLR Buddy Personal brand occupants for the sidebar brand, hero brand mark, hero frame and document title; companion patch rows disable the official brand, account and feedback surfaces | registers into `ctx.slots` |

## Related documentation

- [Package group map](../README.md) — the top-level group table.
- [Patch and plugin selection in the upstream bundle layers](../bundle/README.md) — how the built-in rows are assembled.

## Dev note

<details>
<summary>Maintainer working context — click to expand</summary>

`ui-simple-app` keeps the `@deepseek-ai/dsh-client-ui-simple-app` name it had under `packages/client/`; renaming would churn the `web-app` roster and patch rows for no behavioral gain.

All four packages follow the repository naming conventions: kebab-case package and logic-file names, PascalCase component files with colocated `.module.css`, and browser code under `src/client/`.

</details>