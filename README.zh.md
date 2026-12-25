# LoLR TaxLexis Harness

[English](README.md) | 中文

[![License: LoLR EULA](https://img.shields.io/badge/License-LoLR_EULA-blue.svg)](LICENSE.md)
[![Node.js](https://img.shields.io/badge/Node.js-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm](https://img.shields.io/badge/pnpm-11.28.5-F69220?logo=pnpm&logoColor=white)](package.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.zh.md)

LoLR TaxLexis Harness 是基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`dsh`，由 [DeepSeek AI](https://deepseek.com) 开发）深度定制、面向国际税法工作的开源智能体工作台。

它继承了上游**一切皆插件**的架构，由 [Cordis](https://github.com/cordiverse/cordis) 驱动——其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)——并在此之上新增税法 Agent 预设、完全本地化的模型中心，以及无账号的纯净产品体验。下文每项能力都是插件，无需改动核心代码即可挂载、配置或替换。

## 功能特性

### 国际税法 Agent

`intl-tax` 预设把工作台变为跨境税务分析师：

- **领域覆盖**：税收协定（OECD 与 UN 范本、MAP）、常设机构、转让定价与独立交易方法、BEPS 行动计划与支柱二、预提税、双重征税消除、税收居民身份。
- **内置知识库**：挂载的技能包附带协定救济方法、转让定价方法选择、支柱二计算与安全港的参考笔记。
- **来源优先的研究顺序**：用户事实 → 协定文本 → 国内法 → OECD/UN 官方释义 → 联网检索时效信息；关键事实缺失时主动询问，不做假设。
- **引用与不确定性纪律**：回答引用协定条款与国内法条文，区分既定规则、解释与尚未生效的提案，列明结论所依赖的假设，并在需要时提示寻求当地专业复核。

### 本地模型中心——完全离线推理

在自己的机器上跑模型，无需 API key：

- **模型市场**：HuggingFace（经镜像）与 ModelScope 实时搜索，支持来源/格式/量化过滤，并带精选默认目录。
- **断点续传下载**：HTTP Range 续传、暂停/恢复/取消、进度跟踪，来源发布摘要时执行 SHA-256 校验。
- **一键运行**：把 GGUF 模型加载进内置 llama.cpp 引擎；模型以 OpenAI 兼容提供方出现在模型选择器中，像远端模型一样服务会话。加载参数跨重启持久化。
- **硬件感知引擎**：实测 CPU/GPU/内存/磁盘（含 Windows WMI 显卡枚举），只推荐本机后端真正支持的 llama.cpp 构建；引擎构建在应用内下载解压。
- **Agent 可操作**：十三个 `local_model_center_*` 工具让 Agent 代你搜索、下载、加载与配置本地模型。

### 通用 Agent 能力

上游 harness 的全部能力继续可用：

- **工作区编码 Agent**：读写文件、执行 shell 命令（bash/PowerShell），敏感操作受权限策略、沙箱与审批提示约束。
- **计划模式、目标与待办**：实施前先审阅计划，推进长期目标，跟踪任务清单。
- **子 Agent 与团队**：把任务委派给子 Agent，在共享任务板上运行 Agent 团队，编排工作流。
- **技能与 MCP**：挂载技能包，连接支持凭据模板的 MCP 服务器。
- **浏览器与计算机操作**：在明确审批下让 Agent 操作网页与桌面应用。
- **联网搜索、LSP、终端与会话管理**：搜索网页、使用代码智能、运行交互式终端，对长会话做分叉与压缩管理。
- **DeepSeek 对话导入**：把 chat.deepseek.com 的历史对话导入工作台继续聊。

### Office 文档工作流

产出真实交付物：可编辑 PPTX 生成（模板库与预览），以及带应用内预览的 Word/Excel 文档工作流。

### 一个产品，四种形态

- **Web UI**——浏览器中的完整工作台，可本地服务或置于反向代理之后。
- **桌面端**——面向 macOS（Intel/Apple Silicon）与 Windows 的 Electron 外壳，支持签名打包、自动更新与原生窗口集成。
- **CLI**——`dsh` 命令行，面向终端优先的使用与 profile 编排。
- **Python SDK**——通过 JSON-RPC 以类型化 API 编程驱动会话。

### 插件生态与纯净体验

- **插件市场与预设**：浏览安装插件、整体导出/导入预设档案，经分层 Cordis patch 装配组合包。
- **首次启动引导**：四页欢迎导览加四步聚光引导，带新用户直达本地模型中心。
- **LoLR TaxLexis Harness 品牌、无账号体系**：定制品牌界面替换官方界面；登录、账号通知与赞/踩反馈由配套 patch 行移除——产品完全本地运行，无需任何账号。

## 运行

<a id="run"></a>

### 从源码运行

<a id="run-from-source"></a>

安装 `Node.js`（`^24.22.3 || >=26.13.1`）与 `pnpm`，然后：

```sh
git clone https://github.com/LoLR-AI/LoLR-TaxLexis-Harness.git
cd LoLR-TaxLexis-Harness
pnpm install
pnpm run build
pnpm dsh web
```

Web UI 默认在 `http://127.0.0.1:3080` 启动并用浏览器打开；传入 `--no-open` 可保持无头运行。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

日常开发：

```sh
pnpm dsh web             # Web UI from built artifacts
pnpm run dev:web         # Web UI with hot reload
pnpm run dev:desktop     # Desktop app in development mode
pnpm run start:desktop   # Desktop app from built artifacts
```

状态默认落在 `~/.tax`（会话、profile、插件与本地模型）；设置 `DSH_HOME` 环境变量可指定其他位置。

### 桌面端打包

未签名安装包在本机用平台工具链构建（macOS 构建需要 Xcode 命令行工具；Windows 构建需要 Windows x64 机器）：

```sh
pnpm run package:desktop:mac:arm64:unsigned   # macOS Apple Silicon DMG
pnpm run package:desktop:mac:x64:unsigned     # macOS Intel DMG
pnpm run package:desktop:win:x64:unsigned     # Windows x64 installer
```

签名与公证构建使用去掉 `:unsigned` 后缀的同名脚本，并需要你自备签名证书；参见[桌面端打包配置](apps/desktop/packaging/README.zh.md#configuration-and-local-builds)。

### 配置模型

打开**设置 → 模型**，填入 DeepSeek API key（或任意 OpenAI 兼容端点）；或打开**设置 → 本地推理服务**下载并加载本地 GGUF 模型——然后在模型选择器中选中它。模型变更在下一次请求生效，无需重启。

### 环境变量

启动器在启动时从启动目录与 `DSH_HOME` 读取可选的 `.env` 文件；可把 [`.env.example`](.env.example) 复制为 `.env` 作为起点。

- `DSH_HOME`——会话、profile、插件与本地模型的状态目录（默认 `~/.tax`）。请在 shell 中导出：控制进程引导或网络路由的变量不接受从 `.env` 文件设置。
- `MODELSCOPE_TOKEN`——可选的 ModelScope API token，用于本地模型中心市场的认证访问；不设置 token 也可搜索。

## 仓库结构

| 路径 | 内容 |
|---|---|
| `apps/` | CLI、Desktop（Electron）、Desktop Host、Web 前端、插件市场生成器、发布器 |
| `packages/` | 按领域分组的能力插件：`client/`（UI）、`core/`、`llm/`、`skill/`、`mcp/`、`sandbox/`、`document/` 等 |
| `packages/tax/` | 改版专属插件：`local-model-center`、`ui-app-guide`、`ui-simple-app` |
| `packages/bundle/` | 装配产品的分层 Cordis patch 组合包（`base`、`web-app`、`headless`、`sdk-*`） |
| `python/` | Python SDK 及其运行时绑定 |
| `docs/` | 用户指南、架构、子系统参考、插件开发 cookbook |
| `scripts/` | 构建编排、catalog、质量门禁与发布工具 |

## 与上游的关系

本仓库是 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 的 fork。改版新增集中在 [`packages/tax/`](packages/tax/README.zh.md)，使上游同步保持最小冲突面；组合包 patch 行在不改动上游文件的前提下禁用或替换官方界面（品牌、账号、反馈）。通用改进打算回馈上游。

## 文档

- [Web UI 指南](docs/user/guide/index.zh.md)——模型、工作区、计算机操作、对话导入、公网部署
- [架构](docs/architecture.zh.md)与[开发指南](docs/development.zh.md)
- [插件开发 cookbook](docs/user/develop/basic/index.zh.md)
- [Python SDK](python/sdk/README.zh.md)
- [安全说明](SAFETY.zh.md)——运行前请阅读

本项目继承上游的 _开发者预览_ 状态：快速迭代中，**未来将出现破坏兼容性的变更**。

## 社区与贡献

- 在 [GitHub 仓库](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues)提交 issue 与建议。
- 上游基础项目的社区：[DeepSeek Harness Discord](https://discord.gg/4MrtZUhpxg) 或 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions)。
- 贡献流程见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)，漏洞报告见 [SECURITY.md](SECURITY.zh.md)，社区准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.zh.md)；面向 agent 请遵循 [AGENTS.md](AGENTS.md)。

## 引用

若基于上游 harness 构建，请引用：

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## 许可证

[LoLR TaxLexis Harness 软件许可协议（免费版）](EULA.md)

本项目整体依据 [LoLR TaxLexis Harness 软件许可协议（免费版）](EULA.md) 发布，[LICENSE](LICENSE.md) 为许可概览。个人学习、学术研究、教学及不超过 90 日的机构内部评估可免费使用；商业使用须事先签署书面商用授权协议，见 [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md)。

本项目 fork 自 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（Copyright (c) 2026 DeepSeek，MIT）。源自 DeepSeek Harness 的部分继续依 MIT 许可提供，原版权声明与许可声明全文保留在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 中。

LoLR TaxLexis 模型权重单独依《罗拉模型许可协议》（[中文](MODEL_LICENSE.md) / [English](MODEL_LICENSE_EN.md)）授权；基座模型 Qwen4-35B-A3B 依 [Apache License 2.0](LICENSE-APACHE-2.0.txt) 许可，来源声明见 [NOTICE](NOTICE)。生成内容为 AI 输出，仅供参考，见 [DISCLAIMER.md](DISCLAIMER.md)。

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。