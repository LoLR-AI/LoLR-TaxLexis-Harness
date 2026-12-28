# Contributing

English | [中文](CONTRIBUTING.zh.md)

Thank you for your interest in contributing to LoLR TaxLexis (Harness)! This project is an open-source fork of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), distributed under the [LoLR TaxLexis (Harness) Software License](EULA.md) (upstream DeepSeek Harness portions remain under MIT). Issues, documentation improvements, plugins, and code contributions are all welcome.

## Ways to contribute

- **Report bugs and request features**: open an issue on the [GitHub repository](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues) with reproduction steps, expected behavior, and your environment (OS, Node.js version, product form).
- **Improve documentation**: user guides, architecture references, and the plugin-development cookbook all live in `docs/` and follow the bilingual conventions described below.
- **Build plugins and presets**: the everything-is-a-plugin architecture means most new capabilities need no core changes. Share your plugin with the community and tag your repository with the `dsh-plugin` topic so others can find it.
- **Contribute code**: pull requests are accepted through the workflow below.

## Development setup

Install Node.js (`^24.22.3 || >=26.13.1`) and pnpm (the repository pins `pnpm@11.28.5` through the `packageManager` field; `corepack enable` selects it automatically), then:

```sh
git clone https://github.com/LoLR-AI/LoLR-TaxLexis-Harness.git
cd LoLR-TaxLexis-Harness
pnpm install
pnpm run build
pnpm dsh web
```

See the [development guide](docs/development.md) for the build pipeline, quality gates, and common tasks.

## Pull request workflow

1. Fork the repository and create a topic branch from the default branch.
2. Keep each change focused. Fork-specific features belong in `packages/tax/` or in bundle patch rows rather than edits to upstream files, so upstream syncs keep a minimal merge surface.
3. Build and run the relevant quality gates before submitting:

```sh
pnpm run build:artifacts   # compile every artifact
pnpm run check:ci          # full quality gates (slow)
```

   For documentation-only changes, the targeted `verify-*` scripts (for example `verify-doc-refs` and `verify-translation-pairing`) are usually enough.
4. When you change a paired document, update both language sides and re-record the consistency hash:

```sh
pnpm run verify-translation-pairing --write README.md
```

5. Open the pull request with a clear description of what changed, why, and how you verified it; link the related issue when there is one.

## Code and documentation conventions

- Follow [AGENTS.md](AGENTS.md) for repository-wide engineering rules and [docs/AGENTS.md](docs/AGENTS.md) for documentation structure and writing rules.
- TypeScript is strict; lint with `pnpm run lint` (oxlint). Public API changes update every consumer in the same change.
- Generated content (tool catalogs, persistence catalogs, Cordis API blocks, i18n consistency records) is produced by scripts — regenerate it instead of editing it by hand.
- Human-facing documents ship as an English source plus a Chinese counterpart (`foo.md` / `foo.zh.md`); keep heading structure, link order, and code-block content aligned between the pair.

## Community

- Report issues and suggestions on the [GitHub repository](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues).
- For the upstream base project, join the [DeepSeek Harness Discord](https://discord.gg/4MrtZUhpxg) or [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Participation is covered by the [Code of Conduct](CODE_OF_CONDUCT.md); report vulnerabilities through the [security policy](SECURITY.md).