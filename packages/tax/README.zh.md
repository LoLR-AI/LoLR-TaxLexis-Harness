---
description: "LoLR TaxLexis（Harness） 改版专属插件：本地模型管理、随包发布的国际税引擎交付包的启动前接线、首次启动引导与 LoLR TaxLexis（Harness） 品牌定制，随发行版内置。"
kind: "package-group"
---

# tax/ — LoLR TaxLexis（Harness） 改版专属插件

[English](README.md) | 中文

## 概述

本组收录归 LoLR TaxLexis（Harness） 改版所有、而非上游 deepseek-harness 的插件。分组原则是归属而非能力——正如 `experimental/` 按状态分组，`tax/` 按来源分组：这里每个包都是改版新增能力，经 `base` 与 `web-app` 组合包的配置行随 LoLR TaxLexis（Harness） 发行版内置。把改版新增集中在一个子树，同步上游时冲突面最小。

通用或打算回馈上游的能力仍应归入对应能力组；本组只收上游不会有的东西。包名沿用原位置的名字，组合包 patch 与依赖行按名解析不受影响。带 `dsh.client` 清单的包出了 `packages/client/` 目录也仍受客户端依赖策略覆盖。

## 包

| 包 | 职责 | ctx 键 |
|---|---|---|
| [`intl-tax-engine-host`](intl-tax-engine-host/README.zh.md) | 随包发布的 LoLR 国际税引擎交付包的启动前接线：定位已装配的资源目录、把引擎的 Cordis 行追加到 profile 补丁列表，并执行其受限 worker 就绪自检 | 仅为库；不注册任何服务，也不经组合包行挂载 |
| [`local-model-center`](local-model-center/README.zh.md) | 本地 AI 模型管理：HuggingFace/ModelScope 实时市场、可断点续传的 GGUF 下载、在内置 llama.cpp 引擎上导入/加载/卸载、硬件检测与引擎目录，以及设置页「本地推理服务」分区 | 注册到 `ctx.tools` |
| [`ui-app-guide`](ui-app-guide/README.zh.md) | 首次启动体验：四页欢迎导览之后，以四步聚光引导带用户走完设置与「本地推理服务」分区 | 注册到 `ctx.slots`（`shell.overlay`） |
| [`ui-simple-app`](ui-simple-app/README.zh.md) | LoLR TaxLexis（Harness） 品牌占位：侧栏品牌、hero 品牌标记、hero 框与文档标题；配套 patch 行禁用官方品牌、账号与反馈界面 | 注册到 `ctx.slots` |

## 相关文档

- [包分组地图](../README.zh.md)——顶层分组表。
- [上游组合包层](../bundle/README.zh.md)——内置行如何装配。

## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

`ui-simple-app` 保留在 `packages/client/` 时的名字 `@deepseek-ai/dsh-client-ui-simple-app`；改名只会搅动 `web-app` roster 与 patch 行，没有行为收益。

本组每个包都遵循仓库命名约定：包名与逻辑文件用 kebab-case，组件文件用 PascalCase 且 `.module.css` 与组件同目录，浏览器代码住在 `src/client/`。

`intl-tax-engine-host` 是本组唯一不是 Cordis 插件的成员：它是启动器侧的库，因此没有组合包行，也没有 `ctx` 键。

</details>