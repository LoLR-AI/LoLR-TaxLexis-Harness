---
description: "LoLR TaxLexis（Harness） 品牌占位：侧栏标记与字标、hero 品牌标记、空白首页 hero 框与 LoLR TaxLexis（Harness） 文档标题；配套 patch 行禁用官方品牌、账号与反馈界面。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-simple-app

[English](README.md) | 中文

## 概述

LoLR TaxLexis（Harness） 发行版的简约应用品牌：用定制品牌替换官方 DeepSeek 侧栏品牌与首页 hero 装饰，并把浏览器文档标题保持在「LoLR TaxLexis（Harness）」。本包仅面向浏览器；Node 入口只为满足构建系统而存在，不做任何 Host 侧工作。

## 功能

- **替换侧栏品牌**：注入 `sidebar.brand.mark` 与 `sidebar.brand.name` slot，呈现定制蝴蝶标记（青色圆角底上的白色蝴蝶内联 SVG）与「LoLR TaxLexis（Harness）」字标。
- **替换 hero 品牌标记**：以同一蝴蝶标记占用会话首页的 `conversation.hero.brand.mark`。
- **移除鲸鱼动画**：用布局中性的 `display: contents` 包裹层替换 `conversation.hero.frame` 的像素鲸鱼装饰，官方 canvas 层不再挂载。
- **更新文档标题**：把浏览器窗口标题设为「LoLR TaxLexis（Harness）」，并通过对 `<title>` 元素的 `MutationObserver` 保持住，回改其他插件的后续写入。
- **文案自有**：字标经 `simple-app` locale 命名空间解析（八种语言），品牌名保持可翻译。

## 配套 patch 覆盖

本插件设计与 `packages/bundle/web-app/cordis.patch.yml` 中下列 patch 覆盖协同工作：

| 行 | 效果 |
|-----|--------|
| `ui-brand-official` | 禁用——由本插件替换 |
| `ui-settings-account` | 禁用——移除登录/退出界面 |
| `ui-account-notifications` | 禁用——移除账号通知 |
| `ui-message-feedback` | 禁用——移除赞/踩按钮 |
| `message-feedback` | 禁用——移除后端反馈服务 |

## 实现解析

| 路径 | 职责 |
|---|---|
| `src/client/index.ts` | 注册 locale 字典、占用四个品牌 slot、安装标题观察器。 |
| `src/client/SimpleAppMark.tsx` | 内联 SVG 蝴蝶标记，尺寸由 slot 所有者的 `size` prop 决定。 |
| `src/client/SimpleAppName.tsx` | 字标 span，样式对齐 `--dsw-foreground` 令牌。 |
| `src/client/EmptyHeroFrame.tsx` | 替换鲸鱼 canvas 的 `display: contents` 透传层。 |
| `src/client/locales.ts` | 八种语言的 `brandName` 文案。 |

## 模型体验

无，因为本包只贡献浏览器呈现；这里没有任何内容进入模型请求。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

- 品牌标记是内联 SVG；后续修订可能改为 `src/client/assets/` 下的导入素材。
- 本插件不处理 Desktop Electron 窗口外壳品牌（应用图标与关于对话框）；那需要改 `apps/desktop/`。

## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

本包保留在 `packages/client/` 时的名字 `@deepseek-ai/dsh-client-ui-simple-app`；改名只会搅动 `web-app` roster 与 patch 行，没有行为收益。hero frame slot 是 HOC，其 anchor 以 `display: contents` 渲染，因此透传包裹层自身不产生布局盒。

</details>