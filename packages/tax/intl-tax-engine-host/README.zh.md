---
description: "随包发布的 LoLR 国际税引擎的宿主侧启动前接线：定位已装配的交付包、把它的 Cordis 行合并进 profile 的补丁列表、并执行其就绪自检，全程不改写调用方配置。"
kind: "package-reference"
---

# @deepseek-ai/dsh-intl-tax-engine-host

[English](README.md) | 中文

## 概述

DSH profile 与密封的 LoLR 国际税引擎交付包之间的启动前握手。引擎以带完整性校验的资源目录形式发布在源码树之外；本包负责定位该交付包、验证它所挂载的 SDK 包能从正在启动的安装中解析到、把它的 Cordis 行追加到 profile 已叠加完成的补丁列表，并执行交付包的受限 worker 就绪自检。本包不含任何税务逻辑、不含工具、没有浏览器半区，也绝不改写调用方配置。

## 使用本包

本包是库而非 Cordis 插件：没有任何组合包行会挂载它。启动器在装配 profile 时、`boot()` 之前调用它：

```ts
import { internationalTaxPatchTransform } from '@deepseek-ai/dsh-intl-tax-engine-host'

const transformPatches = internationalTaxPatchTransform(process.env, (code) => {
  console.warn(`dsh: international tax engine unavailable (${code})`)
})
```

随后 `runProfile({ transformPatches })` 会把返回的钩子作用于完整叠加后的补丁列表。除非本次启动同时设置了 `DSH_INTL_TAX=1` 与 `DSH_INTL_TAX_RESOURCES`、`DSH_INTL_TAX_USER_DATA`、`DSH_INTL_TAX_SDK_ENTRY`、`DSH_PRIMARY_RUNTIME`，否则钩子为 undefined，启动路径与普通模式逐字节一致。

- **面向用户**：握手成功会在预设列表中新增**国际税模式**（`international-tax`，order 12），并把它设为新任务默认。它是本发行版唯一的税务预设；原先的 `intl-tax` 包已删除。
- **面向运维**：除重复注册外的任何失败都返回原始补丁列表，因此平台不支持、解释器缺失或交付包损坏都会退化为普通桌面体验——默认预设也一并退回组合包自带的 `standard`，因为这次提升绑定在自检通过之上。`INTL_TAX_DUPLICATE` 会原样抛出：profile 已注册过引擎属于必须暴露的配置错误，不能被静默吞掉。

`withInternationalTax(original, host)` 是同一套握手的显式路径版本，供不从环境读取事实的启动器使用。`syntheticCloud` 固定为 `false`：本发行版绝不启用交付包的云端演练。

`withInternationalTaxDefault(patches)` 是单独的默认提升步骤，在自检通过后施加。它先折叠已叠加的 `agent-preset-registry` 各行以还原注册表实际启动用的 config，再追加一条覆盖行，把该 config 整体带上并置 `default: 'international-tax'`。之所以要整体带上，是因为非 insert 补丁对 `config` 键是整体替换而非合并。`selectedDefault` 保持叠加后的原值：它优先于部署默认，因此用户在设置页选过的模式仍然生效。未挂载注册表的 profile 原样返回。

## 实现解析

| 路径 | 职责 |
|---|---|
| `src/index.ts` | 整个包：交付包加载、合并与自检握手、环境解析，以及 `transformPatches` 工厂。 |

交付包按文件 URL 导入而不是当作 workspace 包解析，因为它的目录树要对自身的 `release.json` 与 `baseline.json` 做校验，不能被打包器改写。它的行会挂载 `@deepseek-ai/dsh-agent-preset` 以及一个继承 `@deepseek-ai/dsh-llm` 的适配器，因此两者都用 `createRequire` 从安装自身的 SDK 入口解析——而不是从本包所在位置解析，后者可能已被打包器内联到别处。状态目录由启动器提供的按用户数据目录经交付包自己的 `stateRoot()` 推导。

## 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

纯宿主包：没有自己的 `tsdown.config.ts`；由仓库根的 tsdown workspace 构建从 `lib/types/index.js` 产出 `lib/index.js`。声明产物来自 `tsc -b packages/tax/intl-tax-engine-host`。交付包目录名以 `INTL_TAX_PAYLOAD_DIRECTORY` 导出，使桌面打包器与宿主共用同一套布局。解释器路径沿用 primary runtime 的 `dependencies/python` 布局，与 `tool-workspace-dependencies` 一致。

</details>

## 模型体验

间接影响：模型可见的 persona、工具限制与回复，全部由本包追加的交付包行中的预设与适配器持有。

#### KV Cache 影响

握手在启动前只跑一次；它改变的是挂载后的预设列表，而不是进行中会话的上下文。

## 已知限制与延期工作

- 桌面外壳默认开启引擎，只有 `DSH_INTL_TAX=0` 能让某次启动退出；其他启动器仍需显式开启。引擎本身没有设置页开关。
- 新任务默认跟随自检结果而非持久化偏好：握手失败的那次启动会以 `standard` 打开，即使上一次启动打开的是税务模式。
- 握手失败只通过调用方的诊断出口报告一个归一化的 `INTL_TAX_*` 码；没有面向用户的界面解释原因。
- 就绪自检会运行交付包真实的受限 worker，因此在已禁止嵌套操作系统沙箱的宿主内无法通过。
- 只有桌面发行版接了该钩子；CLI 与 Web 界面的启动路径保持原样不变。