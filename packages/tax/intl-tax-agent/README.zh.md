---
description: "LoLR Buddy Personal 的内置国际税务 agent：intl-tax 预设及其税收协定/转让定价/支柱二知识技能，外加一个在本地模型装填完成后自动启用的每日税务简报 Schedule 任务。"
kind: "package-reference"
---

# @deepseek-ai/dsh-intl-tax-agent

[English](README.md) | 中文

## 概述

LoLR Buddy Personal 发行版的内置国际税务能力，收在一个纯宿主插件里。它通过 `ctx.agentPresets.register()` 注册 `intl-tax` agent 预设——标准模式的插件组合，加上国际税务 persona 与随包发布的 `skills/intl-tax-law` 知识技能——并播种一个 Schedule 自动化任务「国际税务每日简报」，跟随本地模型中心的状态：没有本地模型运行时保持暂停，模型装填完成后自动启用，全部模型卸载后再次暂停。

本包没有浏览器半区。其 `skills/intl-tax-law/` 目录发布一份 `SKILL.md` 与按需读取的 `references/`，覆盖税收协定待遇、转让定价与支柱二（GloBE）。

## 使用本包

本包经 `base` 组合包的 `intl-tax-agent` 行随发行版内置，紧邻 `local-model-center`。挂载后：

- **面向用户**：设置页预设列表出现国际税务预设（`intl-tax`，order 0，排在首位），名称按内置文案键本地化——英文 **International Tax mode**、中文 **国际税务模式**——且 `web-app` 组合包将其设为新任务默认。Schedule 列表出现**国际税务每日简报**，初始为暂停态。在设置 → 本地推理服务中装填一个 GGUF 模型，任务即自动启用；卸载全部模型后再次暂停。每天本地时间 09:00 的每次投递都会在默认工作区内以 `intl-tax` 预设新建会话，联网检索税收协定、OECD/BEPS 与支柱二动态，产出带来源链接的中文简报。简报为无人值守运行：预设不含提问工具，任务指令也禁止提问——遇到不确定处，agent 会写明假设而不是等待用户回答。
- **面向自动化**：启用时若当前默认模型不是运行中的本地模型，还会把默认模型指向该本地模型（`local-model-center` 提供方），使定时会话可以完全离线运行。

两个半区都经可选注入等待各自的服务：预设半区需要 `agentPresets`，自动化半区需要 `schedule`、`storageDomain`、`sessionController`（宿主能创建会话后才允许播种 `target: new` 任务）与 `workspaceController`（任务的 `cwd` 经 `initializeDefault()` 解析）。没有 Schedule 行的 headless 或 TUI 部署会直接跳过自动化。

## 实现解析

| 路径 | 职责 |
|---|---|
| `src/index.ts` | 宿主入口：两个 `ctx.inject` 块分别负责预设注册与自动化。 |
| `src/preset-definition.ts` | 以代码构造 `intl-tax` 的 `PresetDefinition`：persona、不含提问工具的标准模式工具/插件行、按平台计算的 bash/pwsh 开关、本包技能目录，以及 plan-mode / compaction 分组。 |
| `src/automation.ts` | 一次性播种暂停态的每日简报任务（任务 id 持久化在插件自有 storage domain），把 `target.create.cwd` 指向默认工作区并迁移既有任务的 `cwd`，对未改动过的旧播种指令一次性升级为无人值守措辞，随模型装填/卸载事件只切换其 `active` 标志，并在启动时按 `localModelCenter.runningModels()` 对账一次。 |
| `skills/intl-tax-law/` | 知识技能：`SKILL.md` 加税收协定待遇、转让定价、支柱二的 `references/`。 |

自动化监听本地模型中心发出的 `local-model-center/model-loaded` 与 `local-model-center/model-unloaded` 事件；loaded 事件同时覆盖新装填与启动恢复两条路径。用户删除的任务不会被重建，用户改过的标题或时间不会被覆盖——插件只管理 active 标志，并让任务的 `cwd` 始终对齐默认工作区。若默认工作区解析失败，任务播种时不带 `cwd`，回退到宿主项目目录。所有 schedule/settings 失败都记为警告日志，绝不阻断宿主启动。

## 模型体验

间接影响：模型可见的 persona、工具与技能由预设的子插件持有。自动化额外贡献一条每天投递到新 `intl-tax` 会话的指令。

#### KV Cache 影响

预设组合在会话间保持稳定；挂载或卸载本插件改变的是预设列表，而非进行中的会话。

## 已知限制与延期工作

- 简报的标题、指令与本地 09:00 投递时间只在播种时固定；之后归用户所有，插件只切换 `active`、把 `target.create.cwd` 对齐到默认工作区，并对未改动过的旧播种指令一次性升级为无人值守措辞。
- 启用会把全局默认模型切到已装填的本地模型；暂停不会回滚默认模型。
- 任务 id 存在插件的 storage domain 里：清掉该状态后，下次启动会再播种出第二个任务。

## 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

纯宿主包：没有自己的 `tsdown.config.ts`；由仓库根的 tsdown workspace 构建从 `lib/types/index.js` 产出 `lib/index.js`（`pnpm exec tsdown --config-loader native --env.DSH_BUILD_FACE host`）。声明产物来自 `tsc -b packages/tax/intl-tax-agent`。预设 id `intl-tax` 沿用已退役的外部 `tax-law-preset` 包，迁移后既有会话记录仍可解析；order 为 0（退役包为 6），使列表将其排在内置预设之前。

</details>