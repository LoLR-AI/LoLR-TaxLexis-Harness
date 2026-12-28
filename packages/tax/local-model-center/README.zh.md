---
description: "LoLR TaxLexis（Harness） 的本地 AI 模型管理：实时模型市场、可断点续传的 GGUF 下载、llama-server 加载/卸载、引擎目录与硬件检测，以及设置页「本地推理服务」分区。"
kind: "package-reference"
---

# @deepseek-ai/dsh-local-model-center

[English](README.md) | 中文

## 概述

LoLR TaxLexis（Harness） 发行版的本地 AI 模型管理：浏览 HuggingFace 与 ModelScope 模型市场、以可断点续传的方式下载 GGUF 模型、导入本地文件、把模型加载/卸载进内置 llama.cpp 推理引擎，并查看硬件与引擎状态。已加载的模型会作为一个 OpenAI 兼容提供方发布到模型选择器，本地 GGUF 因此可以像远端模型一样服务会话。

本包是双面包：Host 半（`src/index.ts`）注册十三个 `ctx.tools` 工具与 `/api/local-model-center/*` HTTP 路由；浏览器半（`src/client/`，经 `dsh.client` 清单发布）注册设置页「本地推理服务」分区，含三个页签——模型市场、我的模型、硬件与引擎。浏览器数据全部经 Host 路由流转，浏览器自身不发起跨域请求。

## 使用本包

本包经 `base` 组合包的 `local-model-center` 行随发行版内置；其 `cordis.patch.yml` 也允许外部 harness 以同一行 id 把它作为独立组合包挂载。挂载后：

- **面向用户**：打开设置 → 本地推理服务。在模型市场搜索并下载模型，然后在「我的模型」中加载；模型会出现在模型选择器的 `local-model-center` 提供方下。「硬件与引擎」展示实测的 CPU/GPU/内存/磁盘信息，并可下载与本机匹配的 llama.cpp 引擎构建。
- **面向 Agent**：十三个 `local_model_center_*` 工具覆盖同一生命周期（见下文），Agent 可以代用户搜索、下载、加载与配置本地模型。

状态落在 `~/.tax/local-model-center/` 下：`models/` 存放下载与导入的 GGUF 文件，`engines/` 存放解压后的 llama.cpp 构建，`loaded-models.json` 记录加载参数，使已加载模型在启动时自动恢复。

## 注册内容

**Host 半（`src/index.ts`）**——经 `ctx.tools` 注册十三个 `defineTool` 工具：

| 工具 | 用途 |
|---|---|
| `local_model_center_market` | 搜索远端目录，支持来源/格式/量化过滤。 |
| `local_model_center_list` | 列出本地已安装模型及加载状态。 |
| `local_model_center_load` / `local_model_center_unload` | 启停某个模型的 llama-server 进程，并在提供方路由上发布/撤下该模型。 |
| `local_model_center_download` | 为目录中的模型创建可断点续传的下载任务。 |
| `local_model_center_download_status` / `_pause` / `_resume` / `_cancel` | 跟踪与控制单个下载任务。 |
| `local_model_center_import` | 登记本地 GGUF 文件或目录。 |
| `local_model_center_delete` | 移除本地模型并释放磁盘空间。 |
| `local_model_center_hardware` | 报告实测的 CPU/GPU/内存/磁盘信息。 |
| `local_model_center_engine_config` | 读取/更新 llama.cpp 引擎参数。 |

**Host HTTP 路由**——浏览器半与提供方分发器共享 `/api/local-model-center/` 下的同一族路由：

| 路由 | 用途 |
|---|---|
| `GET search`、`GET model/detail` | 分页市场搜索代理与按需 GGUF 文件元数据。 |
| `POST download`、`POST download/pause` / `resume` / `cancel`、`GET download/status` / `list` | 可断点续传的下载生命周期。 |
| `GET models/list`、`GET model/loaded`、`POST model/load` / `unload` / `delete` | 已安装模型清单与运行时生命周期。 |
| `GET hardware` | 实时硬件检测。 |
| `GET engine` / `engines`、`POST engine/download` / `download/pause` / `download/resume` / `delete` | 引擎配置、按平台匹配的引擎目录与引擎构建下载。 |
| `ANY v1/*` | 匿名前缀代理，把 OpenAI 兼容请求分发到所选模型的 llama-server。 |

**浏览器半（`src/client/`）**——一个 `settings.section` slot 注册（`id: local-model-center`，order 12），呈现三页签界面。分区文案归 locale 所有，位于 `settings.local-model-center` 命名空间（八种语言）。搜索框为空时，市场页签展示 `default-market-models.ts` 中的精选行；输入任意查询即切换为实时搜索。

## 实现解析

| 路径 | 职责 |
|---|---|
| `src/index.ts` | Host 入口：工具定义、HTTP 路由、llama-server 进程监管、加载持久化。 |
| `src/core/types.ts` | 共享 wire 类型（`CatalogModel`、`LocalModel`、`DownloadTask`、`EngineStatus` 等）。 |
| `src/market/providers/` | HuggingFace（默认官方 `huggingface.co`；设置 `HF_ENDPOINT`，如 `https://hf-mirror.com`，可切换镜像）与 ModelScope OpenAPI 访问，统一收在 `searchModels` 之后。 |
| `src/market/catalog-service.ts` | 提供方层之上的 re-export 桶文件。 |
| `src/download/download-manager.ts` | 可断点续传下载（HTTP Range 追加）、进度、来源发布摘要时的 SHA-256 校验、暂停/恢复/取消、磁盘任务缓存。 |
| `src/hardware/detector.ts` | 实测 CPU/内存/GPU/磁盘检测，含 Windows WMI 显卡枚举与虚拟适配器过滤，以及平台→引擎后端匹配。 |
| `src/engine/engine-catalog.ts` | 内联 llama.cpp 引擎目录（锁定版本、按 OS/架构/后端划分的构建），与 bundled-engines 清单保持同步。 |
| `src/provider-registry.ts` | 把每个已加载模型发布到 `llm-pi-ai` 设置命名空间下唯一的 OpenAI 兼容提供方路由（`local-model-center`）；`v1/*` 分发器把每个请求转发到对应的 llama-server，推理会话仍由 pi-ai 适配器掌控。 |
| `src/client/` | 浏览器半：slot 注册、`api.ts` fetch 封装、locales、精选市场行、已安装模型展示类型。 |
| `src/client/pages/` | `LocalModelCenterSection` 外壳与 `MarketPanel`、`ModelsPanel`、`HardwarePanel` 三个面板组件，CSS module 与组件同目录。 |

引擎列表中只有本机实际检测到的后端会被标为推荐；后端不可用的引擎改为渲染警示标签。

## 模型体验

### 工具 schema

#### 模型看到什么

模型看到生成的[十三个 `local_model_center_*` schema](../../../docs/tool-catalog.zh.md#deepseek-aidsh-local-model-center)：带 `query`/`source`/`format`/`quantization` 过滤的目录浏览、已安装模型列表、按必填 `modelId` 加载/卸载、下载生命周期（创建/状态/暂停/恢复/取消）、导入/删除、硬件报告，以及引擎配置读取/更新。

#### Token 影响

工具可见的每个请求都承担固定 schema 成本；描述与 schema 在给定配置下稳定。

#### KV Cache 影响

定义与可见性不变时前缀稳定。挂载或卸载插件会使这些 schema 的复用失效。

### 工具调用历史与结果

#### 模型看到什么

每次调用的参数留在历史中；每个结果渲染为一个美化打印的 JSON 文本块——目录与列表调用返回模型数组，加载返回 `{ success, modelId, message, port }`，其余工具返回各自的 JSON 载荷。加载/卸载会启停真实的 llama-server 进程并更新提供方路由。

#### Token 影响

目录与列表载荷占大头；完整 JSON 结果留在历史中直到压缩。变更类结果小且形状固定。

#### KV Cache 影响

只追加；新可见的调用与结果跟随可复用的请求前缀，不使既有 KV-cache 条目失效。

## 已知限制与延期工作

- 引擎目录是锁定到单个 llama.cpp 版本的内联数据；升级版本需要同时修改 `engine-catalog.ts` 与 bundled-engines 清单。
- 仅当市场来源发布摘要时才执行 SHA-256 校验；导入的本地文件登记时不做内容校验。
- 市场空查询行是精选静态列表；其余场景均由实时搜索覆盖。

## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

浏览器半与其他双面包一样住在 `src/client/`；`tsconfig.client.json` 显式列出其文件。CSS module 与 `LocalModelCenterSection.tsx` 同目录（`src/client/pages/`），由三个面板共享。重建用 `pnpm --filter @deepseek-ai/dsh-local-model-center run bundle`，声明产物另需 `tsc -b`。

</details>