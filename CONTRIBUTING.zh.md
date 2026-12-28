# 贡献

[English](CONTRIBUTING.md) | 中文

感谢你愿意为 LoLR TaxLexis（Harness） 作出贡献！本项目是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的开源 fork，以 [LoLR TaxLexis（Harness） 软件许可协议](EULA.md)发布（源自上游 DeepSeek Harness 的部分仍依 MIT 许可）。欢迎提交 issue、改进文档、开发插件以及贡献代码。

## 贡献方式

- **报告 bug 与提出需求**：在 [GitHub 仓库](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues)提交 issue，附上复现步骤、预期行为与运行环境（操作系统、Node.js 版本、产品形态）。
- **改进文档**：用户指南、架构参考与插件开发 cookbook 都在 `docs/` 下，遵循下文所述的双语约定。
- **开发插件与预设**：一切皆插件的架构意味着大多数新能力无需改动核心代码。把你的插件分享给社区，并为仓库添加 `dsh-plugin` 话题，方便其他人发现。
- **贡献代码**：通过下述流程提交 pull request。

## 开发环境准备

安装 Node.js（`^24.22.3 || >=26.13.1`）与 pnpm（仓库通过 `packageManager` 字段锁定 `pnpm@11.28.5`；`corepack enable` 会自动选用），然后：

```sh
git clone https://github.com/LoLR-AI/LoLR-TaxLexis-Harness.git
cd LoLR-TaxLexis-Harness
pnpm install
pnpm run build
pnpm dsh web
```

构建管线、质量门禁与常见任务见[开发指南](docs/development.zh.md)。

## Pull request 流程

1. Fork 仓库，并从默认分支创建主题分支。
2. 每次改动保持聚焦。改版专属功能放在 `packages/tax/` 或组合包 patch 行中，而不是直接修改上游文件，使上游同步保持最小冲突面。
3. 提交前构建并运行相关质量门禁：

```sh
pnpm run build:artifacts   # compile every artifact
pnpm run check:ci          # full quality gates (slow)
```

   仅改动文档时，运行对应的 `verify-*` 脚本（例如 `verify-doc-refs` 与 `verify-translation-pairing`）通常即可。
4. 修改配对文档时，同步更新中英两侧并重录一致性哈希：

```sh
pnpm run verify-translation-pairing --write README.md
```

5. 提交 pull request 时清楚说明改了什么、为什么改、如何验证；有关联 issue 时请附上链接。

## 代码与文档约定

- 仓库级工程规则遵循 [AGENTS.md](AGENTS.md)，文档结构与写作规则遵循 [docs/AGENTS.md](docs/AGENTS.md)。
- TypeScript 采用严格模式；用 `pnpm run lint`（oxlint）检查。公共 API 变更须在同一改动中更新所有消费方。
- 生成内容（工具目录、持久化目录、Cordis API 区块、i18n 一致性记录）由脚本产出——请重新生成，不要手工编辑。
- 面向人的文档以英文源文件加中文副本成对发布（`foo.md` / `foo.zh.md`）；配对两侧须保持标题结构、链接顺序与代码块内容一致。

## 社区

- 在 [GitHub 仓库](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues)提交 issue 与建议。
- 上游基础项目的社区：[DeepSeek Harness Discord](https://discord.gg/4MrtZUhpxg) 或 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions)。
- 参与社区须遵守[行为准则](CODE_OF_CONDUCT.zh.md)；漏洞报告请走[安全策略](SECURITY.zh.md)。