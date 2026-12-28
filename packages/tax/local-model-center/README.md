---
description: "Local AI model management for LoLR TaxLexis (Harness): live model market, resumable GGUF downloads, llama-server load/unload, engine catalog and hardware detection, plus the Settings Local inference section."
kind: "package-reference"
---

# @deepseek-ai/dsh-local-model-center

English | [中文](README.zh.md)

## Summary

Local AI model management for the LoLR TaxLexis (Harness) distribution: browse the HuggingFace and ModelScope model markets, download GGUF models with resumable transfers, import local files, load/unload models into the built-in llama.cpp inference engine, and inspect hardware and engine status. Loaded models are published to the model picker as one OpenAI-compatible provider, so a local GGUF can serve a conversation like any remote model.

The package is dual-face: the Host half (`src/index.ts`) registers thirteen `ctx.tools` tools and the `/api/local-model-center/*` HTTP routes; the browser half (`src/client/`, shipped through the `dsh.client` manifest) registers the Settings「Local inference」section with three tabs — Model market, My models, and Hardware and engine. All browser data flows through the Host routes, so the browser never makes cross-origin requests.

## Use this package

The package ships built-in through the `base` bundle's `local-model-center` row; its `cordis.patch.yml` also lets an external harness mount it as a standalone bundle under the same row id. Once mounted:

- **For users**: open Settings → Local inference. Search the market, download a model, then load it from My models; the model appears in the model picker under the `local-model-center` provider. Hardware and engine shows detected CPU/GPU/memory/disk facts and lets you download the matching llama.cpp engine build.
- **For agents**: the thirteen `local_model_center_*` tools cover the same lifecycle (see below), so an agent can search, download, load, and configure local models on the user's behalf.

State lives under `~/.tax/local-model-center/`: `models/` holds downloaded and imported GGUF files, `engines/` holds unpacked llama.cpp builds, and `loaded-models.json` records load parameters so loaded models are restored on startup.

## What it registers

**Host half (`src/index.ts`)** — thirteen `defineTool` tools over `ctx.tools`:

| Tool | Purpose |
|---|---|
| `local_model_center_market` | Search the remote catalog with source/format/quantization filters. |
| `local_model_center_list` | List locally installed models with load status. |
| `local_model_center_load` / `local_model_center_unload` | Start/stop one model's llama-server process and publish/withdraw it on the provider route. |
| `local_model_center_download` | Create a resumable download task for a catalog model. |
| `local_model_center_download_status` / `_pause` / `_resume` / `_cancel` | Track and control one download task. |
| `local_model_center_import` | Register a local GGUF file or directory. |
| `local_model_center_delete` | Remove a local model and free disk space. |
| `local_model_center_hardware` | Report detected CPU/GPU/memory/disk information. |
| `local_model_center_engine_config` | Read/update llama.cpp engine parameters. |

**Host HTTP routes** — the browser half and the provider dispatcher share one route family under `/api/local-model-center/`:

| Route | Purpose |
|---|---|
| `GET search`, `GET model/detail` | Paginated market search proxy and on-demand GGUF file metadata. |
| `POST download`, `POST download/pause` / `resume` / `cancel`, `GET download/status` / `list` | Resumable download lifecycle. |
| `GET models/list`, `GET model/loaded`, `POST model/load` / `unload` / `delete` | Installed-model inventory and runtime lifecycle. |
| `GET hardware` | Live hardware detection. |
| `GET engine` / `engines`, `POST engine/download` / `download/pause` / `download/resume` / `delete` | Engine config, platform-matched engine catalog, and engine build downloads. |
| `ANY v1/*` | Anonymous prefix proxy dispatching OpenAI-compatible requests to the llama-server of the selected model. |

**Browser half (`src/client/`)** — one `settings.section` slot registration (`id: local-model-center`, order 12) rendering the three-tab surface. Section copy is locale-owned under the `settings.local-model-center` namespace (eight languages). With an empty search box the market tab shows the curated rows in `default-market-models.ts`; any query switches to live search.

## Understand the implementation

| Path | Responsibility |
|---|---|
| `src/index.ts` | Host entry: tool definitions, HTTP routes, llama-server process supervision, load persistence. |
| `src/core/types.ts` | Shared wire types (`CatalogModel`, `LocalModel`, `DownloadTask`, `EngineStatus`, …). |
| `src/market/providers/` | HuggingFace (official `huggingface.co` by default; set `HF_ENDPOINT`, e.g. `https://hf-mirror.com`, to use a mirror) and ModelScope OpenAPI access, unified behind `searchModels`. |
| `src/market/catalog-service.ts` | Re-export barrel over the provider layer. |
| `src/download/download-manager.ts` | Resumable downloads (HTTP Range append), progress, SHA-256 verification when the source publishes a digest, pause/resume/cancel, task cache on disk. |
| `src/hardware/detector.ts` | Real CPU/memory/GPU/disk detection, including Windows WMI GPU enumeration with virtual-adapter filtering, and platform→engine-backend matching. |
| `src/engine/engine-catalog.ts` | Inline llama.cpp engine catalog (pinned release, per-OS/arch/backend builds) kept in sync with the bundled-engines manifest. |
| `src/provider-registry.ts` | Publishes every loaded model on ONE OpenAI-compatible provider route (`local-model-center`) in the `llm-pi-ai` settings namespace; the `v1/*` dispatcher forwards each request to the right llama-server while the pi-ai adapter owns the inference conversation. |
| `src/client/` | Browser half: slot registration, `api.ts` fetch wrappers, locales, curated market rows, installed-model display types. |
| `src/client/pages/` | `LocalModelCenterSection` shell plus the `MarketPanel`, `ModelsPanel`, and `HardwarePanel` components, with the colocated CSS module. |

Only the backend actually detected on the host is marked recommended in the engine list; engines whose backend is unavailable render a warning instead.

## Model Experience

### Tool schema

#### What the model sees

The model sees the generated [thirteen `local_model_center_*` schemas](../../../docs/tool-catalog.md#deepseek-aidsh-local-model-center): catalog browsing with `query`/`source`/`format`/`quantization` filters, installed-model listing, load/unload by required `modelId`, the download lifecycle (create/status/pause/resume/cancel), import/delete, hardware reporting, and engine-config read/update.

#### Token effect

Fixed schema cost on every request where the tools are visible; descriptions and schemas are stable for a given configuration.

#### KV Cache effect

Prefix-stable while the definitions and visibility are unchanged. Mounting or unmounting the plugin invalidates reuse from these schemas.

### Tool-call history and result

#### What the model sees

Each call retains its arguments in history; every result renders as one pretty-printed JSON text block — catalog and list calls return model arrays, load returns `{ success, modelId, message, port }`, and the remaining tools return their JSON payloads. Load/unload start and stop real llama-server processes and update the provider route.

#### Token effect

Catalog and list payloads dominate; the full JSON result stays in history until compaction. Mutation results are small and fixed-shape.

#### KV Cache effect

Append-only; newly visible calls and results follow the reusable request prefix and do not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

- The engine catalog is inline data pinned to one llama.cpp release; bumping it requires editing `engine-catalog.ts` and the bundled-engines manifest together.
- SHA-256 verification runs only when the market source publishes a digest; imported local files are registered without content verification.
- The market's empty-query rows are a curated static list; live search covers everything else.

## Dev Note

<details>
<summary>Maintainer working context — click to expand</summary>

The browser half lives in `src/client/` like every other dual-face package; `tsconfig.client.json` lists its files explicitly. The CSS module is colocated with `LocalModelCenterSection.tsx` under `src/client/pages/` and shared by all three panels. Rebuild with `pnpm --filter @deepseek-ai/dsh-local-model-center run bundle` plus `tsc -b` for the declaration output.

</details>