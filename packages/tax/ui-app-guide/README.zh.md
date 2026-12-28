---
description: "LoLR TaxLexis（Harness） 应用的首次启动体验：四页欢迎导览之后，以四步聚光引导带用户走完设置与「本地推理服务」分区。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-app-guide

[English](README.md) | 中文

## 概述

LoLR TaxLexis（Harness） 应用的首次启动体验，分两个阶段。先以全屏欢迎导览（四页可滑动页面）介绍产品；无论看完还是跳过，都会进入聚光浮层，引导新用户走完四个步骤：设置入口、「硬件与引擎」页签、「模型市场」页签、「我的模型」页签。浏览器插件挂载一个 `shell.overlay` 条目（`id: app-guide-overlay`）；本包没有 Host 侧逻辑，Node 入口是一个空的 `apply()`。

## 功能

- **欢迎导览**：四页可滑动页面配品牌视觉，按 `WELCOME_TOUR_VERSION` 每个版本只出现一次。看完与跳过都会重置聚光引导，保证每个新用户都能看到它。
- **聚光引导**：第一步高亮设置入口按钮（`button[aria-haspopup="dialog"]`）；随后自动打开设置对话框与「本地推理服务」分区，依次高亮「硬件与引擎」页签（第二步）、「模型市场」页签（第三步）、「我的模型」页签（第四步）。自动导航的点击是程序化的；只有用户真实点击高亮目标才推进引导。
- **持久化进度**：导览把 `WELCOME_TOUR_VERSION` 记在 `dsh-app:welcome-tour-version`；引导把 `GUIDE_VERSION` 记在 `dsh-app:guide-version`、步骤序号记在 `dsh-app:guide-current-step`，因此每个版本的引导只跑一次，且中途刷新可续走。点击跳过会直接完成引导。
- **广播步骤**：每次步骤变化都派发同窗口 `dsh-guide:step` CustomEvent（`detail.stepIndex`），设置界面的其他组件可据此自行导航；`onGuideStepEvent` 是配套的监听助手。
- **适配桌面窗口 chrome**：macOS 上导览顶栏为红绿灯按钮预留 spacer；Windows 上避让原生标题条，并通过 `--dsw-specific-sidebar-fill` / `--dsw-alias-label-primary` CSS 变量临时给原生控件条染色，卸载时精确还原。两种适配都跟随当前深浅色方案。

## 实现解析

| 路径 | 职责 |
|---|---|
| `src/client/index.ts` | 注册 `appGuide` locale 字典（八种语言）与 `shell.overlay` slot 条目。 |
| `src/client/guide.ts` | 步骤定义、本地化目标标签列表、localStorage 持久化、版本门禁与 `dsh-guide:step` 事件助手。 |
| `src/client/WelcomeTour.tsx` / `.module.css` | 四页可滑动导览，含平台 chrome 适配。 |
| `src/client/GuideOverlay.tsx` / `.module.css` | 阶段选择（导览 vs 聚光）、聚光定位、自动导航与真实点击推进。 |
| `src/client/locales.ts` | 导览与引导文案，八种语言。 |

## 模型体验

无，因为本包只贡献浏览器呈现；这里没有任何内容进入模型请求。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

- 步骤目标通过本地化的按钮与页签文本匹配，因为设置导航行没有稳定的测试 id；新增语言或修改文案时需要同步更新 `src/client/guide.ts` 中的标签列表。
- 调高 `GUIDE_VERSION` 或 `WELCOME_TOUR_VERSION` 会让对应阶段对所有用户重新展示；把任一值设为 `0` 即禁用该阶段。

## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

引导经 `web-app` 组合包的 `ui-app-guide` 行内置，在浏览器与 Desktop 外壳的 web 视图中都会渲染。Windows 控件条染色必须在 `requestAnimationFrame` 中采样 computed style，因为兄弟主题/平台 effect 晚于染色 effect 运行；重新染色以主题快照的 scheme + revision 双因子为准。

</details>