# LoLR TaxLexis Harness

English | [中文](README.zh.md)

[![License: LoLR EULA](https://img.shields.io/badge/License-LoLR_EULA-blue.svg)](LICENSE.md)
[![Node.js](https://img.shields.io/badge/Node.js-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm](https://img.shields.io/badge/pnpm-11.28.5-F69220?logo=pnpm&logoColor=white)](package.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

LoLR TaxLexis Harness is an open-source agent workbench customized for international tax law work, built on top of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`) by [DeepSeek AI](https://deepseek.com).

It inherits the upstream **everything-is-a-plugin** architecture powered by [Cordis](https://github.com/cordiverse/cordis) — whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512) — and adds a tax-law agent preset, a fully local model center, and a clean, account-free product experience. Every capability below is a plugin that can be mounted, configured, or replaced without touching core code.

## Features

### International tax law agent

The `intl-tax` preset turns the workbench into a cross-border tax analyst:

- **Domain coverage**: tax treaties (OECD and UN Models, MAP), permanent establishment, transfer pricing and arm's-length methods, BEPS actions and Pillar Two, withholding tax, double-taxation relief, and tax residency.
- **Knowledge base built in**: a mounted skill ships reference notes on treaty relief methods, transfer-pricing method selection, and Pillar Two computation with safe harbors.
- **Source-first research order**: user facts → treaty text → domestic law → official OECD/UN commentary → web search for currency; missing material facts are asked, not assumed.
- **Citation and uncertainty discipline**: answers cite treaty articles and domestic provisions, distinguish established rules from interpretation and pending proposals, list assumptions, and flag when local professional review is required.

### Local model center — fully offline inference

Run models on your own machine, no API key required:

- **Model market**: live search across HuggingFace (via mirror) and ModelScope, with source/format/quantization filters and a curated default catalog.
- **Resumable downloads**: HTTP Range continuation, pause/resume/cancel, progress tracking, and SHA-256 verification when the source publishes a digest.
- **One-click run**: load a GGUF model into the built-in llama.cpp engine; it appears in the model picker as an OpenAI-compatible provider and serves conversations like any remote model. Load parameters persist across restarts.
- **Hardware-aware engines**: real CPU/GPU/memory/disk detection (including Windows WMI GPU enumeration) recommends only the llama.cpp build whose backend your machine actually supports; engine builds download and unpack in-app.
- **Agent-operable**: thirteen `local_model_center_*` tools let the agent search, download, load, and configure local models on your behalf.

### General agent capabilities

Everything the upstream harness offers remains available:

- **Workspace coding agent**: read/edit files, run shell commands (bash/PowerShell), with permission policies and sandboxing and approval prompts for sensitive operations.
- **Plan mode, goals, and todos**: review a plan before implementation, pursue long-running goals, and track task checklists.
- **Subagents and teams**: delegate work to child agents, run agent teams on a shared task board, and orchestrate workflows.
- **Skills and MCP**: mount skill packages and connect MCP servers with credential-template support.
- **Browser use and computer use**: let the agent operate web pages and desktop applications under explicit approval.
- **Web search, LSP, terminal, and session management**: search the web, navigate code intelligence, run interactive terminals, and fork/compaction-manage long sessions.
- **DeepSeek chat import**: bring your chat.deepseek.com history into the workbench and continue those conversations.

### Office document workflows

Create and edit real deliverables: editable PPTX generation with template libraries and preview, plus Word/Excel document workflows with in-app preview.

### One product, four form factors

- **Web UI** — the full workbench in the browser, locally served or behind a reverse proxy.
- **Desktop app** — an Electron shell for macOS (Intel/Apple Silicon) and Windows, with signed packaging, auto-update, and native window integration.
- **CLI** — `dsh` for terminal-first usage and profile orchestration.
- **Python SDK** — drive sessions programmatically over JSON-RPC with a typed API.

### Plugin ecosystem and clean experience

- **Plugin market and presets**: browse and install plugins, export/import whole preset archives, and compose bundles through layered Cordis patches.
- **First-launch guide**: a four-page welcome tour followed by a four-step spotlight guide walks new users straight to the local model center.
- **LoLR TaxLexis Harness branding, no account system**: custom brand surfaces replace the official ones; login, account notifications, and like/dislike feedback are removed by companion patch rows — the product runs fully locally without any account.

## Run

<a id="run"></a>

### Run from source

<a id="run-from-source"></a>

Install `Node.js` (`^24.22.3 || >=26.13.1`) and `pnpm`, then:

```sh
git clone https://github.com/LoLR-AI/LoLR-TaxLexis-Harness.git
cd LoLR-TaxLexis-Harness
pnpm install
pnpm run build
pnpm dsh web
```

The Web UI starts at `http://127.0.0.1:3080` by default and opens in your browser; pass `--no-open` to keep it headless. See the [Web UI guide](docs/user/guide/index.md).

For day-to-day development:

```sh
pnpm dsh web             # Web UI from built artifacts
pnpm run dev:web         # Web UI with hot reload
pnpm run dev:desktop     # Desktop app in development mode
pnpm run start:desktop   # Desktop app from built artifacts
```

State lives under `~/.tax` by default (sessions, profiles, plugins, and local models); set the `DSH_HOME` environment variable to select another location.

### Desktop packaging

Unsigned installers build locally with the platform toolchain (macOS builds need Xcode command line tools; Windows builds need a Windows x64 machine):

```sh
pnpm run package:desktop:mac:arm64:unsigned   # macOS Apple Silicon DMG
pnpm run package:desktop:mac:x64:unsigned     # macOS Intel DMG
pnpm run package:desktop:win:x64:unsigned     # Windows x64 installer
```

Signed and notarized builds use the same scripts without the `:unsigned` suffix and require your own signing certificates; see [desktop packaging configuration](apps/desktop/packaging/README.md#configuration-and-local-builds).

### Configure a model

Open **Settings → Models** and either enter a DeepSeek API key (or any OpenAI-compatible endpoint), or open **Settings → Local inference** to download and load a local GGUF model — then pick it in the model picker. Model changes apply on the next request without a restart.

### Environment variables

The launcher reads an optional `.env` file from the launch directory and from `DSH_HOME` at startup; copy [`.env.example`](.env.example) to `.env` as a starting point.

- `DSH_HOME` — state directory for sessions, profiles, plugins, and local models (default `~/.tax`). Export it in your shell: variables that control process bootstrap or network routing are not accepted from `.env` files.
- `MODELSCOPE_TOKEN` — optional ModelScope API token for authenticated market access in the local model center; search also works without a token.

## Repository layout

| Path | Contents |
|---|---|
| `apps/` | CLI, Desktop (Electron), Desktop Host, Web frontend, plugin-market generator, publisher |
| `packages/` | Capability plugins grouped by domain: `client/` (UI), `core/`, `llm/`, `skill/`, `mcp/`, `sandbox/`, `document/`, … |
| `packages/tax/` | Fork-specific plugins: `local-model-center`, `ui-app-guide`, `ui-simple-app` |
| `packages/bundle/` | Layered Cordis patch bundles (`base`, `web-app`, `headless`, `sdk-*`) that assemble the product |
| `python/` | Python SDK and its runtime bindings |
| `docs/` | User guides, architecture, subsystem references, plugin-development cookbook |
| `scripts/` | Build orchestration, catalogs, quality gates, and release tooling |

## Relationship with upstream

This repository is a fork of [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness). Fork additions are concentrated in [`packages/tax/`](packages/tax/README.md) so upstream syncs keep a minimal merge surface, and bundle patch rows disable or replace official surfaces (brand, account, feedback) without editing upstream files. Generic improvements are intended to flow back upstream.

## Documentation

- [Web UI guide](docs/user/guide/index.md) — models, workspaces, computer use, chat import, public deployments
- [Architecture](docs/architecture.md) and [development guide](docs/development.md)
- [Plugin development cookbook](docs/user/develop/basic/index.md)
- [Python SDK](python/sdk/README.md)
- [Safety notice](SAFETY.md) — read before running

The project inherits the upstream _developer preview_ status: it iterates rapidly and **there will be compatibility-breaking changes**.

## Community and contributing

- Report issues and suggestions on the [GitHub repository](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues).
- For the upstream base project, join the [DeepSeek Harness Discord](https://discord.gg/4MrtZUhpxg) or [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution workflow, [SECURITY.md](SECURITY.md) for vulnerability reporting, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community standards; agents should follow [AGENTS.md](AGENTS.md).

## Citation

If you build on the upstream harness, please cite:

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## License

[LoLR TaxLexis Harness Software License (Free Edition)](EULA.md)

This project as a whole is distributed under the [LoLR TaxLexis Harness Software License (Free Edition)](EULA.md); [LICENSE](LICENSE.md) gives an overview. Personal study, academic research, teaching and internal evaluation of up to 90 days are free; commercial use requires a signed written agreement — see [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md).

This project is a fork of [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) (Copyright (c) 2026 DeepSeek, MIT). Portions derived from DeepSeek Harness remain under the MIT License; the original copyright notice and permission notice are retained in full in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The LoLR TaxLexis model weights are licensed separately under the LoLR Model License ([中文](MODEL_LICENSE.md) / [English](MODEL_LICENSE_EN.md)); the base model Qwen4-35B-A3B is under the [Apache License 2.0](LICENSE-APACHE-2.0.txt) with its origin notice in [NOTICE](NOTICE). Generated content is AI output for reference only — see [DISCLAIMER.md](DISCLAIMER.md).

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).