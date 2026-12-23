---
description: "LoLR Buddy Personal 改版专属插件：本地模型管理、国际税务 agent 预设与每日简报自动化、首次启动引导与 LoLR Buddy Personal 品牌定制，随发行版内置。"
kind: "package-group"
---

# tax/ — LoLR Buddy Personal 改版专属插件

[English](README.md) | 中文

## 概述

本组收录归 LoLR Buddy Personal 改版所有、而非上游 deepseek-harness 的插件。分组原则是归属而非能力——正如 `experimental/` 按状态分组，`tax/` 按来源分组：这里每个包都是改版新增能力，经 `base` 与 `web-app` 组合包的配置行随 LoLR Buddy Personal 发行版内置。把改版新增集中在一个子树，同步上游时冲突面最小。

通用或打算回馈上游的能力仍应归入对应能力组；本组只收上游不会有的东西。包名沿用原位置的名字，组合包 patch 与依赖行按名解析不受影响。带 `dsh.client` 清单的包出了 `packages/client/` 目录也仍受客户端依赖策略覆盖。

## 包

| 包 | 职责 | ctx 键 |
|---|---|---|
| [`intl-tax-agent`](intl-tax-agent/README.zh.md) | 内置国际税务能力：`intl-tax` agent 预设及其税收协定/转让定价/支柱二知识技能，外加一个本地模型装填后自动启用、全部卸载后暂停的每日税务简报 Schedule 任务 | 注册到 `ctx.agentPresets`；管理一个 `ctx.schedule` 任务 |
| [`local-model-center`](local-model-center/README.zh.md) | 本地 AI 模型管理：HuggingFace/ModelScope 实时市场、可断点续传的 GGUF 下载、在内置 llama.cpp 引擎上导入/加载/卸载、硬件检测与引擎目录，以及设置页「本地推理服务」分区 | 注册到 `ctx.tools` |
| [`ui-app-guide`](ui-app-guide/README.zh.md) | 首次启动体验：四页欢迎导览之后，以四步聚光引导带用户走完设置与「本地推理服务」分区 | 注册到 `ctx.slots`（`shell.overlay`） |
| [`ui-simple-app`](ui-simple-app/README.zh.md) | LoLR Buddy Personal 品牌占位：侧栏品牌、hero 品牌标记、hero 框与文档标题；配套 patch 行禁用官方品牌、账号与反馈界面 | 注册到 `ctx.slots` |

## 相关文档

- [包分组地图](../README.zh.md)——顶层分组表。
- [上游组合包层](../bundle/README.zh.md)——内置行如何装配。

## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

`ui-simple-app` 保留在 `packages/client/` 时的名字 `@deepseek-ai/dsh-client-ui-simple-app`；改名只会搅动 `web-app` roster 与 patch 行，没有行为收益。

四个包都遵循仓库命名约定：包名与逻辑文件用 kebab-case，组件文件用 PascalCase 且 `.module.css` 与组件同目录，浏览器代码住在 `src/client/`。

</details>