# 国际税引擎 · DSH 跨平台集成与发布测试

D130.4　／　业务快照 D129.2　／　适配器 1.1.4-rc.8　／　研发内部候选

## 01　研发需要接入什么

小模型、云端服务与本地推理统一沿用 DSH 的文本模型接口。国际税模式通过配置引用默认领域模型，用户仍可改选其他已接入的对话模型。LoLR TaxEngine 是有明确处理范围的本机计算与规则核对工具，无需大模型、登录或网络。现有工作区、其他模式与业务资料保持独立。

> 本包完整替换 D130.3、D130.2、D130.1 或 D130.0 的引擎部分，包含桌面选择器扩展、独立调用接口与业务基线。无需安装前版。研发在自己的 DSH 工程内重新装配。仅换一个脚本或复制旧配置都不足以完成升级。

| 用户操作 | 下方模型菜单 | 后续行为 |
| --- | --- | --- |
| 进入国际税模式或新建该模式会话 | 同时显示已配置的模型和 LoLR TaxEngine | 首次进入优先使用宿主配置的领域大模型。名称沿用 DSH 目录。 |
| 主动改选模型 | 显示用户选择 | 发送、接收、追问不会再次应用默认项。重开保留已保存的选择。 |
| 手选 LoLR TaxEngine | 当前模型为本机工具 | 计算、核对或提示能力范围。无生成模型调用，无自动转发。 |
| 未发首问时离开国际税模式 | 引擎从该会话菜单移除 | 恢复进入前的对话模型。已有对话按 DSH 原生规则另开会话换模式。 |
| 没有绑定或绑定失效 | 保留宿主原来的选择 | 不用其他同名条目补位。产品交付前核实所需领域大模型已配置。 |

### 从 D130.0 至 D130.3 升级

1. 退出用于评估的旧进程，备份客户工作区和主程序启动配置。保留会话和回执。检查启动脚本、工作区增量及历史插件列表。移除旧版的两条税务注册及历史测试脚本强制写入的 lolr-service 默认模型，保留用户的启用模型与个人选择。若实际默认值来自用户，向用户说明后让其自行选择咨询模型。
2. 用第 02 节命令在全新目录装配。完整替换旧资源和旧版 tools/with-tax.mjs。避免叠加新旧监听器。测试配置不得覆盖主程序原有的默认模型。
3. 移除旧版接入函数的 `allowedModels`、命令行的 `--allow-model` 及 `!installed.configuredModels` 数量检查。开放选择模式的数量为 null。需要保留机构限制时单独使用 restricted 配置，切勿静默放宽现有工作区策略。
4. 在宿主部署配置单独指定 `taxModel` 的 provider 与 model。它只决定国际税模式的初始选择。不要修改 agent-default-model，不要调用 saveSelection 设置全局默认。
5. 新建评审会话，在输入区确认右下角是计划评测的模型。原来已选本机工具的历史会话不会自动改回其他模型。需要重选时使用模型菜单，或新建会话。历史记录保留原样，升级不会重新生成旧答复。

只将 `module/` 作为资源加入现有 DSH 工程，由现有进程在启动时注册一个「国际税模式」。沿用原客户端、会话、运行时与发版流水线。无需第二个应用、独立登录、外部业务服务器或单独安装知识库。

| 目录或文件 | 职责 | 用户安装包 |
| --- | --- | --- |
| `module/business/` | 61 个业务文件。58 个逐字节保留，3 个移除模型耦合、调整本机处理与上下文边界。技能归档与引用索引保持原摘要。 | 完整保留 |
| `module/os/`、`readiness.mjs` | 平台进程、工作目录、访问限制、文件锁与隔离自检。模型凭据由 DSH 管理。 | 三端保留所有实现 |
| `module/index.mjs`、`platform.mjs` | 宿主动态注册、路径解析、平台检查、限制业务子进程。 | 必须保留 |
| `module/dsh/` | Cordis 适配、模式绑定、依会话过滤模型菜单、校验调用和交付。必须保留 package.json 与 picker.js。 | 必须保留 |
| `module/service/`、`module/local.mjs` | 本地业务进程与独立设备调用入口。模型接入仅在宿主侧。 | 必须保留 |
| `baseline.json`、`release.json` | 原始文件与迁移文件的指纹、当前适配器完整性清单。 | 必须保留 |
| `tools/`、`checks/` | 装配、资产审阅、DSH SDK 接入测试及边界检查。 | 只在研发和 CI 使用 |
| `docs/`、`MANIFEST.json` | 指南、业务映射、待核依据、安装验收表和研发包校验清单。 | 保留在受控交付库 |

包内未附 DSH 工程、客户端、安装器、启动壳、Node/Python 运行时、依赖目录、模型权重、服务密钥、个人会话、评分题库。研发负责提供兼容的 DSH、解释器和现有构建工程。

> 只在研发团队内部流转。归档可读取，关闭 UI 入口不能阻止具备文件权限的设备持有人检查资源。若要求业务资产对设备所有者保密，公开发布之前须另行决定托管和分发边界。

## 02　验收交接文件并准备构建资源

### 先确认版本

三系统共用 85 个运行文件。业务目录中 broker.py、practice.py、consult_model.py 的修改可在 baseline.json 的 migratedFiles 中查验。已经移除旧厂商专用连接脚本。将 `module/release.json` 摘要纳入宿主签名清单。摘要用于发现文件漂移，发布者身份仍需独立签名或可信分发渠道确认。

静态校验可用 Python 3.9+。运行与自动验收推荐 64 位 CPython 3.12，需支持 sqlite3、ctypes、ssl 和 zipfile。已测 DSH 0.3.0-rc.2 自带的 package.json 声明 Node ^24.22.3 或 >=26.13.1。参照目标宿主锁文件，在各平台装配同架构运行时。

### macOS 和 Linux 解压与校验

将 ZIP 和配套 .sha256 放在同一目录。先与可信渠道核对摘要，再执行以下命令。所有例子都使用新的空工作目录。

```sh
set -eu
PKG="LoLR-IntlTax-Engine-D130.4-DSH-module.zip"
if command -v sha256sum >/dev/null; then
  sha256sum -c "$PKG.sha256"
else
  shasum -a 256 -c "$PKG.sha256"
fi
WORK="$(mktemp -d)"
WORK="$(cd "$WORK" && pwd -P)"
python3 -IB -m zipfile -e "$PKG" "$WORK"
KIT="$WORK/LoLR-IntlTax-Engine-D130.4"
MODULE="$WORK/stage/lolr-international-tax"
cd "$KIT"
python3 -IB tools/pack.py verify
python3 -IB tools/pack.py stage --out "$MODULE"
python3 -IB tools/pack.py check-stage --input "$MODULE"
```

### Windows PowerShell 解压与校验

使用本机 NTFS 短目录并先安装研发用 Python 3.12。宿主随包的 python.exe 在运行阶段另行指定。PowerShell 中执行原生命令时要检查退出码。

```powershell
$ErrorActionPreference = 'Stop'
$Pkg = 'LoLR-IntlTax-Engine-D130.4-DSH-module.zip'
$Expected = ((Get-Content "$Pkg.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $Pkg -Algorithm SHA256).Hash -ne $Expected) { throw 'ZIP digest' }
$Work = Join-Path $env:LOCALAPPDATA ('IT-' + [guid]::NewGuid().ToString('N').Substring(0,8))
Expand-Archive -LiteralPath $Pkg -DestinationPath $Work
$Kit = Join-Path $Work 'LoLR-IntlTax-Engine-D130.4'
$ModuleDir = Join-Path $Work 'stage\lolr-international-tax'
Set-Location $Kit
py -3.12 -IB tools\pack.py verify
if ($LASTEXITCODE) { throw 'verify' }
py -3.12 -IB tools\pack.py stage --out $ModuleDir
if ($LASTEXITCODE) { throw 'stage' }
py -3.12 -IB tools\pack.py check-stage --input $ModuleDir
if ($LASTEXITCODE) { throw 'check-stage' }
```

检查 `result=PASS`、`build=D130.4`、`moduleFiles=85`、`unchangedBusinessFiles=58`、`migratedBusinessCodeFiles=3`、`records=207`、`routable=20`、`issued=0`。stage 需要全新目录。

### 如需查看完整技能正文和逐项事实

```sh
python3 -IB tools/inspect-assets.py --out "$WORK/review-only"
```

仅用于内部审阅。会另外生成 80 份业务文件及 AUDIT.json。保留 21 组 SKILL.md 及各自的 references/facts.json，原始网页以 .html.txt 保存。不要把输出目录复制到应用或通用可发现技能目录。

## 03　在已有 DSH 中动态注册

将接入点放在主机侧确定 profile、组合包和工作区之后，Cordis 完成配置组装之前。若 Electron 主进程另起 DSH 进程，请把解析后的路径交给实际加载 Cordis 的宿主。不要放到渲染页、普通用户输入框或模型工具调用里。

### 接入函数可直接放入宿主启动流程

接入辅助文件是 `tools/with-tax.mjs`，可将它编入自有宿主。桌面主进程计算路径，实际注册应在能解析同一份 DSH 依赖的进程执行。只把可信目录传给它。

```js
import {withInternationalTax} from './tools/with-tax.mjs'

// 这两个值来自研发维护的 DSH 部署配置。使用实际路由标识，不写模型展示名。
const { provider, model } = workspaceConfig.internationalTax.defaultModel

const installed = await withInternationalTax(original, {
  enabled: true,
  resources: resourcesPath,
  userData: workspaceDataDir,
  python: pythonExecutable,
  sdkEntry: dshEntry,
  expertReview: true,
  modelAccess: 'selected',
  taxModel: { provider, model }
})
if (!installed.available || installed.modelAccess !== 'selected') {
  throw new Error(installed.code || 'INTL_TAX_BOOTSTRAP_FAILED')
}
const profilePatches = installed.patches  // 交给现有 Cordis 启动流程
// 普通版集成失败时停用税务入口，保留原工作台。
```

`workspaceConfig` 为宿主自有部署配置的示例变量。DSH 维护实际服务、连接、模型目录与参数。仅修改展示名时，在 DSH 目录更新该模型的 name 即可。示例中的 `LoLR TaxLexis Model` 是暂名。引擎不依赖此字符串，不会根据名称、前缀、厂商或参数规模猜测后端。

| 变化 | 研发动作 | 无需改变 |
| --- | --- | --- |
| 只改产品名 | 更新 DSH 中模型的展示名，刷新目录 | provider、model、引擎、业务归档 |
| 发布模型换了 ID | 更新 DSH 模型注册及 workspaceConfig 中的 model | 领域引擎代码和训练资产 |
| 更换推理服务 | 在 DSH 中配置服务和凭据，更新上述绑定，复核发往哪个端点 | 业务层和预设 ID |
| 两个服务使用同名模型 | 按 provider 和 model 精确区分，独立核对请求回执 | 显示名可重名 |
| 新增普通模型 | 只在 DSH 挂载支持文本对话的模型 | 默认绑定和引擎包 |
| 离线装置仅运行核对 | 使用第 04 节的独立接口。需要桌面体验时在国际税模式手选 LoLR TaxEngine | 不需要配置云端或传入服务凭据 |

`taxModel` 可省略。若未绑定，进入时沿用原选择。绑定失效时不主动切至其他服务，已选模型仍可由用户手动操作。含指定领域模型的产品应把预选核验纳入放行条件。若原服务已停用，须在 DSH 侧禁用旧路由，历史记录不会被反向改写。

| 宿主入参 | 实际含义与检查方式 |
| --- | --- |
| `host.enabled` | 仅在测试发行配置启用。关闭时返回原补丁列表。不要将参数作为客户可任意控制的路径或脚本。 |
| `host.resources` | 安装态使用 Electron 的 `process.resourcesPath` 或对应的外置资源根目录。开发态可指向上一步 `$WORK/stage`。 |
| `host.python` | 随 DSH 分发的可执行 Python 绝对路径。此次验证为 Python 3.12，无须 pip 下载依赖。 |
| `host.sdkEntry` | DSH 自己的 JS 入口绝对文件路径。`createRequire(sdkEntry)` 必须解析到宿主正在使用的同一份 @deepseek-ai/dsh-llm。不能另装一份 SDK。 |
| `host.expertReview` | 标明评审接入。模型参数沿用宿主，缺失时保持未指定。 |
| `host.taxModel` | 国际税模式初次选择的精确路由对象，可含 reasoningEffort。不要传显示名、凭据、URL 或本机工具 ID。 |
| `host.modelAccess` | 新工作区使用 selected。新增支持文本的模型无需为本插件再注册。 |
| `host.allowedModels` | 旧工作区显式设置会保留限制。仅供 restricted 场景，不能与 selected 一起传入。 |
| `host.userData` | 当前本地身份的独立可写数据目录，传入规范化的绝对路径。先由宿主创建，按用户和工作区分别分配。不要把这个根目录放进应用资源。 |
| `original` | 当前工程未被本模块修改过的 Cordis 补丁数组。将新数组交回原有配置合并流程。默认项和其他模式的配置均保留。 |

这套接入方式沿用宿主的 Cordis 配置机制。`mergeInternationalTax` 是实际随包导出的接口。现有工程内部的引导函数名称、配置读取位置和 CI 命令由研发对照工程确定。切勿自行假定有同名 DSH API。

### 宿主只接受配置文件时

可用 `tools/print-patch.mjs` 在实际安装位置生成两条注册记录组成的补丁数组。输出为 JSON，含当前机器的绝对文件 URI。此方式仅生成配置，注册前还须调用 probeInternationalTax 检查策略和资料。每次改变安装路径或升级后重新生成，并由宿主解析追加到工作区专用补丁层。避免向已有 YAML 直接拼接 JSON 或覆盖原有文件。

```sh
"$NODE_BIN" "$KIT/tools/print-patch.mjs" --module "$MODULE" \
  --sdk-entry "$DSH_ENTRY" --python "$PYTHON_BIN" \
  --expert-review --tax-provider "$TAX_PROVIDER" --tax-model "$TAX_MODEL_ID" \
  --user-data "$USER_DATA" > "$WORK/profile-additions.json"
```

`NODE_BIN`、`DSH_ENTRY`、`PYTHON_BIN`、`USER_DATA` 分别为宿主 Node、DSH JS 入口、宿主 Python 和已存在的本地身份目录。第 07 节有路径示例。函数注入与文件注入二选一。 TAX_PROVIDER 与 TAX_MODEL_ID 为 DSH 当前登记的两个标识，未设置领域默认项时一并省略这两个参数。

### 装配后应看到的对象

| 对象 | 职责 |
| --- | --- |
| `lolr-international-tax-host` | 加载 `dsh/host.mjs` 并注册 `lolr-service` 适配器。使用宿主的 llm、agents、agentPresets、sessionTitle、sessions 服务。 |
| `preset-lolr-international-tax` | 由 @deepseek-ai/dsh-agent-preset 声明。会话保存稳定 ID `international-tax`，显示名为「国际税模式」。预设内部加载 `dsh/review-preset.mjs`。 |
| `agent/status` | 跟踪会话与取消。不得修改当前模型或默认模型。 |
| `agent/pre-step` | 只接收来自用户的单段纯文本。其他模式转交原有处理链。禁止其他模式借用本模块专用路由。 |
| `llm/stream` | 校验发起者、原会话、精确的 Agent Loop 请求对象和禁用工具状态。核对答复摘要，再将结果交回宿主。 |
| `scope.mjs` | 监听会话建立、预设切换与状态。只在首次进入时选择领域模型。手选和已开始的对话优先，离开后恢复原选择。 |
| `picker.js` | 按当前会话的 agentPreset 投影过滤模型列表。其他会话的目录不被改动。本机引擎只能在国际税模式执行。 |

DSH 0.3.0-rc.2 正常会把手动选择同步到全局默认项。扩展仅对当前税务操作和本机路由抑制这次写入。客户端扩展通过 `dsh.client` 注册，在运行时装饰 `modelDirectories.directoryFor` 并订阅每个会话的预设。宿主扩展在运行时包装 `agent.model.select` 和 `agentDefaultModel.saveSelection`，退出时解除。整合未改动 DSH 源码，这些运行时接口仍有版本依赖。升级 DSH 后重新做原生菜单、手动选择和全局默认值测试。底层服务目录保留本机适配器以核验请求，界面过滤只针对对话区的模型选择器。

> DSH 动态集成使用 withInternationalTax 或底层 mergeInternationalTax。保留 dsh/package.json、dsh/picker.js 及原目录关系。只加载 Node 端会失去菜单过滤。isolatedSdkPatch 只供隔离测试。独立调用不需要 DSH，见第 04 节。

如果项目已经注册同名 provider 或 preset，先停用旧注册。重复插入本包记录会触发 `INTL_TAX_DUPLICATE`。如果宿主注册表已有同名条目，须由研发在宿主启动前核对全部 bundle，不能仅依赖增量数组检查。

## 04　会话路径、数据目录和模型边界

```text
DSH 用户输入
  → international-tax 预设
  → dsh/host.mjs 绑定会话、消息和当前模型
  → dsh/transport.mjs 按顺序发起操作
  → platform.mjs 限制子进程、传入工作区
  → service/worker.py 读取 business/ 下的原始引擎与内容
  → 本机动作在核准范围内独立计算和核对，不调用大模型
  → 咨询动作使用 DSH 当前路由，传入必要的问题和适用的知识摘要
  → 核对正文摘要与历史回执
  → 由原 DSH 会话展示和保存
```

接入层采用标准输入输出管道和逐行 JSON，每次操作启用一个受限业务子进程，结束即退出。没有第二个客户端，也不监听 TCP 端口。相同工作区的请求排队执行。跨进程冲突返回 STATE_BUSY。若上次已经记账，同一操作号重送会被拒绝，请先查历史回执。

| 工作区路径 | 用途 |
| --- | --- |
| `<userData>/lolr-international-tax/v1/` | 可写状态根目录。应用升级保留此处，卸载或回滚不主动删除。当前按本地工作区区分，尚未证明机构多租户或跨系统账户隔离。 |
| `jobs/receipts.jsonl` | 记录输入与输出摘要、业务数据指纹、核对步骤和签发状态。按操作号 op 与客户端记录对应。 |
| `local-events.jsonl` | 适配器加载、完成、拒绝或中断事件。核对 selection、model_dispatch、modelRequests、modelCompletions、delivery、status 和调用标识摘要。 |
| `exports/` | 用户显式请求后保存记录或资料。完整记录会含原提问和答复，必须按敏感资料处理。 |
| `jobs/lock` | 限制同一工作区的并发执行。出现忙碌提示时检查占用进程，不能通过删锁强行并发。 |

### 评审前逐条核对

| 操作 | 可接受结果 | 停测条件 |
| --- | --- | --- |
| 在 DSH 选择已挂载的模型并提问 | 发送前后保留选择。正文显示可用答案，回报名称差异另行提示。 | 重设模型、返回本地固定模板或发送至其他路由。 |
| 继续追问再关闭重开 | 原回执与答复一致，同一路径可承接已经核实的对话。 | 复用了别的客户资料、重开后悄悄换模型。 |
| 主动选择 LoLR TaxEngine | 本机核对，无模型请求。使用单独的标识 lolr-service/taxlexis-engine。 | 发生远程调用、被记录为模型成功。 |
| 改选另一个已配置模型 | 新问题走新选择。原路径的历史不会作为模型上下文自动转发。 | 仍走上一模型或把旧会话内容发给新服务商。 |
| 临时关闭模型、拒绝访问、返回空内容或截断结果 | 明确说明模型未完成。失败的操作保留已选项，不计入成功。 | 自动调用另一模型、把模板或截断回复计入完整交付。 |
| 资料版本、帮助、导出、确定性复算 | 本地处理，显示未调用模型。只有实际调用才计入模型使用。 | 单凭本地回执判定模型正确。 |

选择模型时，点输入区的模型名称，再点 Model。各案新建会话。引擎只在进入模式时采用绑定。切换路由后，业务分类和金额读取只使用当前连续路由的上下文，原会话仍保留完整的问答与导出记录。新的模型不会自动获得旧模型或本机操作的问答。请按需重述脱敏事实。

发送内容只包括本轮脱敏文字、同一模型连续的最近最多六组已核验问答、必要指令和命中的公开摘要。每次切换服务或使用本机操作都可能中断模型上下文。终端本地业务核对与完整导出仍能按原会话处理。新事项另开会话。号码检测只是一道辅助检查，评测中仍须避免真实客户信息。输入限单段纯文本。附件、混合内容及多轮工具步骤尚未开放。模型调用等待时间为 90 秒，宿主超时、取消和服务异常均需检查回执。

### 用界面上的 12 位回执查实际交付

在研发机执行以下命令。RECEIPT 取自当前测试，USER_DATA 是本次测试的工作区数据根目录。运行账户须具备读取本工作区日志的权限。仅在受控内部查验，不收集客户问题全文。 PROVIDER 和 MODEL 取本轮实际选中的服务商与请求 ID。实际服务调用不一定有独立回报型号。

```sh
python3 -IB "$KIT/tools/check-turn.py" \
  --state "$USER_DATA/lolr-international-tax/v1" \
  --provider "$PROVIDER" --model "$MODEL" --receipt "$RECEIPT"
```

工具要求本机调度、业务记录与用户可见的回执相互匹配，并要求服务方的请求号摘要或输出用量。模型原文摘要和带引用、回执的最终正文摘要分别校验。结果 PASS 只证明日志中的交付链完整。还须对照屏幕、提供方调用记录和独立的专家评分。日志由本机生成，不能证明提供方实际加载的权重或回答在税法上无误。

### 交付证据与型号证据分开看

| 记录值 | 桌面处理 | 评审记录 |
| --- | --- | --- |
| `match` | 交付通过内容校验的答复 | 与请求名相同的独立回报字段 |
| `different` | 保留有效答复，同时提示实际版本待核 | 另记服务返回的名称或摘要。不能自动视为别名等价。 |
| `not_reported` | 有效答复照常交付 | DSH 没提供独立回报，实际版本不明。 |
| `route_conflict` | 停止交付，保留原选择 | 实际请求信息矛盾或发起方不一致，须排查调用链。 |

当前 pi-ai 接入的 model 可能仅为请求名，responseModel 为可选回报。型号字符串不同会触发核查提示。切换服务商、请求回显冲突、截断、空结果和来源未核实等情形仍有各自的拒绝条件。核对指定版本时，给上面的命令追加 `--require-reported-match`。缺证或名称差异应使这项核验失败。即使回报名一致，也应另查服务部署记录。工具按调用及正文摘要核对本地证据，不能单靠本机日志断言服务端实际权重。

### D130.4 本机决策与复核

宿主将当前选择、会话、原始提问及已显示的历史答复传入受限工作进程。业务层先核对历史回执，按当前模式截取连续对话，再识别本轮目标和新案边界。原版 guard、清单及导出操作保留优先级。未覆盖事项保留原有流程。禁止因识别失败而切换模型。

新增规则按场景加载本地资料。服务目录中的 casebook.py 验证 intl.pack 与 packpin.py，再由 decision.py 和 commerce.py 执行。新增 7 项技能以 SKILL.md 和结构化计划成对保存。计划约束可用规则与出处，识别、公式和模板由 Python 执行。改动文字说明不会自动改变行为。运行时无向量检索，无在线更新。开发包内的程序和压缩资源可以读取，压缩和哈希不提供保密性。

| 场景 | 核对动作 | 必须保留的边界 |
| --- | --- | --- |
| 交易 | 按持有人、交易方向、金额与汇率分列，使用十进制与有理数交叉复算 | 支持单笔总价，单价、部分出售、持有人不明或冲突先核对，未覆盖批次配对和组合报税 |
| 股息 | 区分预估、实扣、费用和实际入账 | 仅知道收支差额时不推定扣税 |
| 行程 | 分离首尾规则、去重与法定口径 | 自然日不能证明税收居民身份。满日计数限明确的境内无住所个人及相应期间 |
| 账户与来函 | 区分寄出、收件、审核，按要求拟询问稿 | 只生成草稿，未向银行发送。完整信件和附件需要人工复核 |
| 个人抵免 | 同一国家或地区、年度、币种的已核金额试算 | 不代算限额、不自动结转，缺凭据或发生退款需另核 |
| 跨境支付 | 核对单笔等值美元、合同历史、除外和消费地 | 只做条件筛查，不代作扣缴结论或代备案 |
| 政策定位 | 按关键词、法域、文号和发文机关定位官方路径 | 38 条为索引及摘要，含与基础库重合的来源，不能视为 38 份新增离线全文 |

五项规则覆盖单笔支付金额门槛、个人抵免试算、境内停留整日、特定通道优惠期间和跨境增值税适用条件。后两项只核适用范围。资料依据与执行码分开维护。外部资料更新须复核原文、适用日期、冲突和例外，更新索引及绑定，然后重建发布清单，复跑全部用例。已到复核期的资料不支持生成确定结论。2027 年 1 月 19 日起部分资料须先复核，1 月 25 日起本次扩展索引全部需要再核。复核时间与法规失效日期分别记录。

本机运行时在回执的 trace.decision 中记录技能、执行规则、复核操作、资料编号和字段变更，不记录原始金额。非扩展路径可能无该字段。账本与本轮展示正文通过摘要核验。记录表示实际经过的程序分支，不能证明用户陈述真实、政策签发或真人审核。全量问答导出仍包含用户文本，须按敏感资料处理。

### D130.4 独立模式的用户体验

用户选择 LoLR TaxEngine 后，本机答复显示「当前为 LoLR TaxEngine 工作模式 · 本轮仅在本机处理，未调用大语言模型」。常规答复置顶提示。可单独导出的清单在保存说明后显示提示，以免将模式说明、问题和回执一同导出。菜单、原有内部 ID、模型绑定和签发状态保持不变。

| 提问 | 预期表现 |
| --- | --- |
| 你是谁、你叫什么、介绍下自己 | 简介涵盖研发单位、当前领域、三项核心能力和大语言模型协同。若用户只要一句话，保留身份与领域。 |
| 问候、无法识别的输入 | 简短介绍与一个可实际运行的例子。桌面发送框不开放空消息，直接调用接口时空白字符串可获得引导。非文本参数仍按输入错误处理。 |
| 介绍一下 CRS、含具体交易的提问 | 优先处理业务。缺少必要条件时明确说明限制。禁止通过本机模式自动转给其他模型。 |
| 计算后问身份、再更正金额 | 介绍时不重复旧金额，更正时可承接同一会话中已核对的交易。 |
| 手选其他模型再问身份 | 所选服务处理问题，不强制套用本机身份。仅在本机完成一项计算也不会改写当前模型。 |

“毫秒级”只描述已验证的部分 CPU 运算。发布设备需分别测核心函数与包含进程启动、资料加载、回执和界面显示的用户等待时间。未对全流程、能耗、训练速率或所有硬件作统一承诺。本版不自动训练，不通过问答更改模型或法规。协同须显式选择相应模型。

### 独立运行 LoLR TaxEngine

无需启动 DSH 或配置模型。使用同一套 85 个文件、目标机器的 Node、Python 和系统隔离组件。应用可从已经校验的资源目录加载。例中的 localData 是独立可写的工作区，operationId 在同一 sessionId 内应唯一。多轮按顺序传入此前原始问题和完整答复，核验失败则停止处理。

```js
import {openLocalEngine} from './lolr-international-tax/local.mjs'
const engine = openLocalEngine({python: pythonExecutable, userData: localData})
try {
  const first = await engine.run({
    sessionId: 'demo-001', operationId: 'step-1',
    text: '只核对停留日期，2024年2月28日至3月1日，2024年3月1日至3月3日，共几个自然日？'
  })
  console.log(first.text, first.modelRequests, first.receipt)
} finally {
  engine.close()
}
```

能力范围包括已有规则覆盖的金额复算、日期核对、资料查询及导出。范围不符时给出提示，不静默转发到其他模型。规则结果标记未签发。这里只提供本地确定性执行接口，不含另一套生成模型权重。

> 随包的国际标准参考来自 [OECD 2025 年 CRS 合订本](https://www.oecd.org/en/publications/consolidated-text-of-the-common-reporting-standard-2025_055664b1-en.html)，仅作概览资料。引擎没有逐句验证生成正文。模块不启用网搜、向量库或自动训练。宿主自己的标题、摘要、遥测、崩溃收集和第三方插件需要另查出站范围。当前 SDK 测试工作区关闭了自动标题。真实发布测试需在宿主级别确认这些旁路不会转发税务会话。

## 05　操作系统差异如何处理

统一保留目录、调用协议、业务内容和交付回执。所有 OS 判断、启动命令、临时环境、权限和锁均集中在 `module/platform.mjs` 与 `module/os/`。业务文件没有分叉。平台路由支持 arm64 和 x64，具体准入还依赖目标运行时、内核策略和下面的原生测试。

| 平台 | 适配层的运行要求 | 本轮已取证范围 |
| --- | --- | --- |
| macOS | Darwin 23+，必须具备 /usr/bin/sandbox-exec。策略限制业务子进程网络、派生进程和写入目录。检查本人所有、目录 0700、文件 0600 及 flock。 | Apple 芯片，macOS 27.4，Node 24.22.3，Python 3.12.14。已运行 DSH SDK 和 Tax Harness 独立试用窗口。Intel 和签名后桌面待验。 |
| Linux | 内核 6.2+，启用 Landlock ABI ≥ 3 和 seccomp。仅开放指定资源与运行依赖读取、jobs 和 exports 数据写入。禁用业务进程新建网络套接字、启动其他程序和 io_uring 等。使用 POSIX 文件锁。 | 本版原生运行、安装包和隔离验收待完成。 |
| Windows | Windows 10 build 19045 及以上，推荐 Windows 11。64 位、本地固定 NTFS 磁盘。专用 AppContainer、无网络能力、Job Object 和 LockFileEx。状态目录最长 184 字符。 | 本版原生 x64 和 arm64 的权限、进程、DSH 与成品安装验证待完成。 |

### Windows 首次运行和权限

宿主用普通用户运行。安装器只为固定标识 LoLR.InternationalTax.Worker.v1 所对应的 AppContainer SID 提供专用 Python 目录和本模块目录的读取与执行权限。优先使用默认已有权限的受控安装位置。不要给所有用户写权限，不要给整个用户目录、DSH 数据、凭据或其他插件继承权限。

以下只读取并显示容器 SID。若宿主的安装位置不允许该 SID 读取，须由安装器对专用运行时和模块分别添加该 SID 的 RX 访问规则。将变更限定到新安装树，随卸载撤回。不要对共享解释器或个人目录批量修改权限。

```powershell
$PythonBin = $env:PYTHON_BIN
$WorkerSid = & $PythonBin -IB -X utf8 (Join-Path $ModuleDir 'os\win_native.py') sid
if ($LASTEXITCODE -or $WorkerSid -notmatch '^S-1-15-2-') { throw 'AppContainer SID' }
$WorkerSid
icacls.exe $ModuleDir
```

宿主先创建 userData。适配层创建并检查 v1、jobs、exports 的专属访问列表，工作进程仅在后两个业务子目录写入。宿主日志留在 v1 下。用户身份、系统、受限进程的权限相互区分。拒绝不受信 ACL、网络共享、链接和重解析点。首次使用会创建本地 AppContainer 配置，重装或卸载时须核实该身份无其他使用方后再处理。

检查工作进程是否以预期容器 SID、零附加能力运行，父进程结束后子进程须退出。若安全策略或签名策略不兼容，只停用税务入口。禁止通过以管理员身份启动或关闭系统隔离来绕过。

### 适配层和历史工具的关系

Win32 通过标准管道与受限子进程通信，工作进程内只为旧读取器补充实际用到的文件锁接口。Windows 不依赖 Unix socket。Linux 和 macOS 拒绝属主不符、权限过宽或多重硬链接。现用入口没有启用归档内的旧 UNIX 服务、运维 CLI 或自动任务。

相关机制见 [微软 AppContainer 启动与能力配置](https://learn.microsoft.com/en-us/windows/win32/secauthz/implementing-an-appcontainer)、[Windows 文件锁](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-lockfileex)、[Linux Landlock](https://docs.kernel.org/userspace-api/landlock.html)、[seccomp 过滤器](https://docs.kernel.org/userspace-api/seccomp_filter.html) 和 [Python 文件锁](https://docs.python.org/3/library/fcntl.html)。兼容层不能验证内核安全边界。

## 06　使用现有应用打包流水线

在桌面项目的资源整理阶段运行 stage，再把 `lolr-international-tax/` 原样复制到应用的外置资源目录。Python 需要可直接访问的真实目录。参阅 [Electron 对 ASAR 工作目录的限制](https://www.electronjs.org/docs/latest/tutorial/asar-archives) 和 [electron-builder 资源复制规则](https://www.electron.build/contents/)。

### 若项目使用 electron-builder

以下是现有构建器的追加片段。示例假定 stage 的输出目录为项目内 `build/res/lolr-international-tax`。合并到已有 extraResources 数组，保留其他资源。实际打包命令由现有 DSH 工程提供。

```yaml
extraResources:
  - from: build/res/lolr-international-tax
    to: lolr-international-tax
    filter:
      - "**/*"
```

主程序源码和项目依赖可以沿用现有打包方式。不要再通过 files 或通用资源规则把整个交接目录复制一遍。重命名、代码压缩、换行转换和随构建生成 __pycache__ 都可能让校验失败。

### 按目标装配运行时，保持模块完全一致

| 目标 | 资源与运行时 | 打包前后都要做 |
| --- | --- | --- |
| macOS | Contents/Resources/lolr-international-tax，Python 可执行文件与动态库同架构。 | 先完成资源复制和依赖签名，再签应用、验证签名及公证，测试新装和迁移。 |
| Windows | resources/lolr-international-tax，随宿主附带独立 python.exe、标准库及需要的 DLL。不要选 pythonw.exe 或商店执行别名。 | 核对签名证书、安装器权限、中文空格路径、容器读权限和卸载后用户数据保留。 |
| Linux | resources/lolr-international-tax，核对 Python 动态库、Node 版本、glibc / musl 和 DSH 目标原生插件。 | 普通用户运行，AppImage 或发行包要验证只读挂载、可执行路径、包签名和实际发行版的进程策略。 |

> 实测发现 Mac 版 DSH 的依赖目录直接移到 Linux 会在初始化阶段报 MODULE_NOT_FOUND。测试用 SDK 保持 0.3.0-rc.2，补上对应的 node-addon-require-builtin-linux-arm64-musl 0.1.10 和 @deepseek-ai/node-addon-system-linux-arm64 0.1.2 后跑通。本例版本仅供定位，按研发工程锁文件和目标架构装配，保留对应的 optionalDependencies，不跨系统复制 node_modules。

推荐用压缩包作为只读构建输入。若把原始模块提交到 Git，须对该目录禁用自动换行和过滤器，在每个构建环境重新校验。不得将审阅副本、测试脚本、凭据或个人路径打进安装器。

### 安装包封装前的目录验收

```sh
# 在工程中填写已有应用的实际路径
: "${DSH_APP:?请先设置现有 .app 路径}"
RES="$DSH_APP/Contents/Resources"
python3 -IB "$KIT/tools/pack.py" check-stage \
  --input "$RES/lolr-international-tax"
```

若现有构建器在准备最终安装器前具有独立的预打包目录，优先在该目录运行检查。由宿主统一处理证书与签名，对最终签名后的产物再解包、再次校验资源。不要给已签名应用事后追加文件。

```sh
/usr/bin/codesign --verify --deep --strict "$DSH_APP"
```

此命令仅核对本机应用签名。发布流程还需核对发布主体、分发渠道政策、公证与干净机器安装。将版本、原生安装包摘要、业务归档和实际回执一起存档。

Linux 将 RES 设为解包后的资源目录，并执行相同的 check-stage。Windows 使用以下命令，安装目录和已签名安装器由流水线提供。额外的系统签名不替代业务文件的逐项校验。

```powershell
$ModuleDir = Join-Path $env:DSH_RESOURCES 'lolr-international-tax'
py -3.12 -IB "$Kit\tools\pack.py" check-stage --input $ModuleDir
if ($LASTEXITCODE) { throw 'resources' }
if ((Get-AuthenticodeSignature $env:DSH_INSTALLER).Status -ne 'Valid') { throw 'signature' }
```

## 07　发布测试与验收记录

### A　单机验收命令

每个目标系统用实际宿主的 Node、Python、DSH CLI 入口和安装后的模块。DSH_ENTRY 必须是可直接执行、包含 sdk-preset 的 bin.js 真实文件。若现有工程把 SDK 放在 ASAR 里，使用同一次构建未封装的 SDK 目录做脚本验收，安装后另测宿主加载。每次传入新的报告文件名。

```sh
set -eu
: "${NODE_BIN:?请设置目标 Node 路径}"
: "${PYTHON_BIN:?请设置目标 Python 3.12 路径}"
: "${DSH_ENTRY:?请设置宿主 DSH CLI 的 bin.js 绝对路径}"
: "${MODULE:?指向安装后的 lolr-international-tax 目录}"
"$PYTHON_BIN" -IB "$KIT/tools/accept.py" --node "$NODE_BIN" \
  --python "$PYTHON_BIN" --sdk-entry "$DSH_ENTRY" \
  --module "$MODULE" --out "$WORK/host-$(uname -s)-$(uname -m).json"
```

```powershell
$NodeBin = $env:NODE_BIN
$PythonBin = $env:PYTHON_BIN
$DshEntry = $env:DSH_ENTRY
$Report = Join-Path $Work 'host-Windows.json'
& $PythonBin -IB "$Kit\tools\accept.py" --node $NodeBin --python $PythonBin --sdk-entry $DshEntry --module $ModuleDir --out $Report
if ($LASTEXITCODE) { throw 'Read step and error in the report' }
```

退出码 0 且报告 result 为 PASS 后，复核 host、interpreter、moduleManifest、bootstrap、local、boundaries 和 sdk。报告不写入密钥、客户资料或绝对路径。Windows 还应有 abi、AppContainer-no-capabilities 和原生 SDK 的两轮回执。只跑 windows-abi.py 不构成放行证据。

### B　跨平台逐项比对

同一构建收齐三份报告后，复制到安全目录，分别命名为 mac.json、windows.json、linux.json。下例把该目录放入 REPORTS 环境变量。每个计划发放的额外 CPU 组合也要附上对应回执。

```sh
python3 -IB "$KIT/tools/compare.py" --require-all \
  "$REPORTS/mac.json" "$REPORTS/windows.json" "$REPORTS/linux.json"
```

缺一种系统返回 PARTIAL，严格模式退出码 1。不同版本、不同业务文件、输出或导出摘要不一致均拒绝。三系统同构建且共同用例完全一致时返回 MATCH。该命令按 OS 家族检查，CPU 完整性由发行目标清单单独审核。各次 SDK 会话 ID 和时间不同，不要求随机回执号相同。

| 复现范围 | 验收要点 |
| --- | --- |
| 11 次固定操作 | 从 checks/replay.json 读 6 个合成会话。固定操作号，逐条比对正文和先前回执数。包括通知清单、银行回函、学费原件和更正交易金额。核算结果从 226.00 变为 298.00 元人民币。 |
| 3 个导出 | 完整核对记录、单项清单和培训 PDF 均核对文件字节和 SHA-256。单项清单不应带出原始用户提问。 |
| 64 组资料检查 | 确认 16 个业务场景、145 个主题、20 种可路由方法及 207 条资料。属于目录与绑定检查，不代表 64 道税务答案正确。 |
| 故障和隔离 | 复核真实跨进程锁冲突、释放后重试、硬链接、符号链接或目录联接、跨工作区、历史错配、重复操作和关闭云端。检查缺解释器时普通模式保留。 |
| 真实 SDK | 测试使用一次性 profile。先查资料，关闭进程，再以原会话 ID 恢复并导出。另用固定答复验证普通预设路由，另做 30 个可控模型接口步骤，覆盖失败、截断、手动切换和重开。自动验收本身不调用真实模型。 |
| 预设与独立运行 | 26 个模式生命周期断言。单独验证 26 个本地业务与交互回合及跨会话错配、重复请求两项拒绝。 |
| 接续与交付 | 确认本机操作之后切到其他模型能处理新问题，同时保留完整的历史核验链。 |

### C　实际桌面成品验收

将 `docs/QA.csv` 的 49 项检查按平台分别复制到包外填写。每步保存宿主版本、操作系统、构建号、回执短号和去敏截图，禁止使用客户资料。

| 操作 | 通过条件 |
| --- | --- |
| 启动和切换 | 无需额外业务登录。新建会话可选且仅出现一个「国际税模式」。其他模式和原默认模型可用。关闭模块后，普通模式仍能运行。 |
| 资料查询 | 输入「核对资料版本」，显示 207 条、145 个主题、13 份原件，版本前缀 `1bbe6ef24b43fb1b`。 |
| 不同体裁与依据 | 用虚构银行收件情景先要一句话，再请分人整理。按需呈现理解、分析、规则、解释、出处和下一步。核查原始网址和适用期。缺依据应提示待核。 |
| 更正与回执 | 原会话更正一个条件，旧状态不能替代新状态。重启后查历史并输入「导出本次完整核对记录」，核对导出范围与实际文件。 |
| 稳定与权限 | 连续三次关开、切换、取消。停用时未完成操作不能假报成功。核对不同工作区、不同系统用户、宿主文件权限、外发记录和日志脱敏。 |
| 实际模型验证 | 用生产候选安装包运行第 04 节并独立核对服务方用量。基础验收和目录检查不能算模型成功。 |
| 改名、换 ID 与同名 | 更名不影响路由，换 ID 时只改 DSH 与默认绑定。并列同名服务不会互相替代。 |
| 选择器 | 进入国际税模式时预选领域大模型。手选 LoLR TaxEngine 后不写全局默认值。其他预设的输入区没有本机引擎。 |

### D　放行边界

> 本候选用于研发集成测试。训练保持暂停。既有服务直测 12 项中有 2 项因正文不一致被拦截，涉及对客函件和双受众付汇说明。历史多项台账 8/15、状态识别 89/90 仍需复查。这些旧结果不代表本次 SDK 集成分数。

公开分发前需完成真实客户端重开、系统级隔离及签名测试，复核原件和依赖的分发授权，落实专业审核并决定专有资产保护边界。对任一系统的公开放行均需单独签字。

## 08　常见故障与回滚

| 信号 | 检查及恢复 |
| --- | --- |
| 平台与架构 | INTL_TAX_PLATFORM、MAC_POLICY、LINUX_POLICY 或 WINDOWS_POLICY 指向不支持的环境。检查最低内核版本、CPU 与依赖。 |
| INTL_TAX_INTEGRITY | 从可信制品重新装配完整模块。检查换行转换、额外文件、链接和被压缩或改写的脚本。 |
| INTL_TAX_WINDOWS_NATIVE_API 或 WINDOWS_ACL | 在原生 Windows 复验 AppContainer API、NTFS、SID 和 owner。检查 ACL 继承和重解析点，不放宽权限。 |
| INTL_TAX_PROCESS_POLICY_OR_RUNTIME | 核对内核隔离、Windows 容器读取引擎及运行时的权限、宿主可执行路径。新建临时工作区重跑，勿移除隔离。 |
| STATE_BUSY | 另一进程正在使用同一工作区。等它结束后先核对原交易回执，勿删除锁文件或自动重放。 |
| INTL_TAX_REVIEW_NO_MODELS | 旧版显式空名单触发限制。开放工作区移除名单。若有明确的机构限制，按机构要求配置 restricted。 |
| INTL_TAX_MODEL_POLICY_CONFLICT | selected 与旧名单重复配置。查验宿主启动逻辑并重新生成补丁。 |
| 默认项缺失或不对 | 检查 taxModel 的两个标识及该模型是否在 DSH 目录可用，检查 preset_preference。已手选或重开的会话不重设。 |
| 其他模式出现 LoLR TaxEngine | 检查 dsh/package.json、picker.js、client-modules 及模型选择插件是否被同时装入。不能只装后端。 |
| 重开仍显示旧名称 | 检查是否装了重复补丁、旧客户端是否仍运行、当前会话是否保存旧模型。只在界面手动改选，保留原始记录。 |
| 模式未出现 | 在 profile 编译前追加 insert 记录。检查文件 URI 指向实际安装路径，且 registry、LLM、agents、sessions、sessionTitle 等宿主服务可用。 |
| `INTL_TAX_DUPLICATE` | 移除旧入口，避免同时使用函数和文件补丁。检查 bundle 是否已带有相同 ID。 |
| `INTL_TAX_ROUTE_DENIED` 或 BIND | 检查 sdkEntry 能否解析到同一份 SDK。核对模式、当前会话、消息来源与工具列表。禁止放宽会话检查。 |
| `INTL_TAX_STATE_PERMISSIONS` | 使用当前身份拥有的专用目录。核对父路径、符号链接、所有者和 0700 权限。禁止开放其他用户访问。 |
| 服务失败或无回执 | 检查解释器、实际资源路径、系统进程策略和 local-events.jsonl。对照 jobs/receipts.jsonl 的 op 和摘要，确认前不要自动重发。 |
| `DUPLICATE_OPERATION` | 已有同一操作号。查询原回执与历史文件。当前按次进程拒绝重复，不提供自动重放原答案或强事务保证。 |
| 引用缺失 | 核实当前版本、地区、适用年度和原文。自 2027-01-19 起，本版引用索引进入复核期，相关选择逻辑返回 not-current。应审核后发布新版，不能仅延长日期。 |

### 回滚

停止新请求，等待执行结束。关闭宿主功能开关，用原始补丁列表重启。验证普通模式正常且专用路由已撤销。保留数据目录，必要时按业务版本备份。恢复时替换完整模块，在新工作区先跑静态校验和 SDK 测试。避免混用不同版本的依据、引擎和安装包。

## 09　资产明细与后续更新

### 扩展库清单

以下原文链接可供人工复核。点击后浏览器需联网，运行时用内置摘要。核对年份、身份和适用条款后再采信。详情见 docs/extension.json。

| 编号 | 监管或专业机构资料 | 重点核验内容 |
| --- | --- | --- |
| ca | [CRA · Folio S5-F1-C1](https://www.canada.ca/en/revenue-agency/services/tax/technical-information/income-tax/income-tax-folios-index/series-5-international-residency/folio-1-residency/income-tax-folio-s5-f1-c1-determining-individual-s-residence-status.html) | 主要和次要居住联系、视同居民、协定关系。 |
| cn1 | [个人所得税法 · 第1、2、6、7条](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html) | 先核主体和所得项目，区分财产转让的收入、原值及合理费用，境外抵免另列。 |
| cn10 | [税务总局 2018 年第9号 · 受益所有人](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194781/content.html) | 对股息、利息和特许权使用费的所得享有人、业务及具体安排作事实核验。 |
| cn11 | [增值税法 · 第4条及扣缴条款](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5237365/content.html) | 2026年1月1日起的境内应税交易判断，单列服务及无形资产的消费地。 |
| cn12 | [增值税法实施条例 · 第4条](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5246349/content.html) | 按购买方、境外现场消费例外、直接关联境内货物或不动产等事实细分。 |
| cn13 | [财政部、税务总局 2019 年第35号](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5202332/content.html) | 无住所个人工资薪金、数月奖金与股权激励的期间及来源划分。 |
| cn14 | [2023 年第23号 · 一、二](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5211076/content.html) | 沪深港通及基金互认的特定转让差价优惠，文件所列期限至2027年12月31日。 |
| cn15 | [财税〔2017〕84号 · 一至三](https://shanxi.chinatax.gov.cn/zcfg/detail/sx-11400-3815-1697969) | 企业境外税额抵免的分国或综合方法、方法择定后的期限及间接抵免持股链。 |
| cn2 | [个人所得税法实施条例 · 第2、16、17、32条](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5194444/content.html) | 分开住所、证券原值、转让费用和外币折合。申报、已预缴与汇算补税分别处理。 |
| cn3 | [财政部、税务总局 2020 年第3号 · 一（五）（七）、三至七、十二](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5207136/content.html) | 境外股息和转让分项。个人抵免按同一国家或地区和同一纳税年度核对合格实缴与限额，超限部分可在以后五个纳税年度内按条件结转。 |
| cn4 | [财政部、税务总局 2019 年第34号 · 一、二](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5202334/content.html) | 无住所个人境内停留按当天满24小时核居住天数，另建跨年记录及单次离境中断测试。 |
| cn5 | [2017 年第14号 · 非居民金融账户涉税信息尽职调查管理办法](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5207016/content.html) | 金融机构、账户和持有人分类。第19条处理新开个人账户的声明与合理性审核。 |
| cn6 | [2013 年第40号 · 修订状态及第一、三项](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194375/content.html) | 服务贸易等项目对外支付备案核单笔金额、项目和除外情形。该条列有严格超过等值5万美元的条件。 |
| cn7 | [2021 年第19号 · 第一、二、六项](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5207010/content.html) | 同一笔合同需要多次对外支付时，符合备案条件的，仅需在首次付汇前办理。核对例外及旧条款废止情况。 |
| cn8 | [企业所得税法实施条例 · 第7条](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5194417/content.html) | 区分提供劳务、权益投资收益、利息、租金和特许权使用费等来源地。 |
| cn9 | [税务总局 2019 年第35号 · 第3、6、7条](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194891/content.html) | 享受协定待遇的判断、申报和备查资料要求。 |
| hk1 | [内地与香港避免双重征税安排 · 条款整合本](https://www.ird.gov.hk/chi/pdf/Consolidated_Text_Mainland_HKSAR.pdf) | 居民、常设机构、股息、财产收益及受雇所得逐条建条件。 |
| hk2 | [香港税务局 · 自我证明](https://www.ird.gov.hk/chi/tax/aeoi/self_cert.htm) | 新账户及相关资料变更下，账户持有人和控制人的声明资料。 |
| hk3 | [香港税务局 · FSIE 外地收入豁免](https://www.ird.gov.hk/eng/tax/bus_fsie.htm) | 跨国企业实体、外地收入类别、在港收取及豁免条件，区分处置收益的适用阶段。 |
| hk4 | [香港税务局 · 安排及各议定书生效表](https://www.ird.gov.hk/chi/tax/dta_china.htm) | 分列签订、生效和两地开始适用的日期。 |
| jp | [国税厅 No.2010 · 納税義務者となる個人](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2010.htm) | 区分居民、非永久居民和非居民，继续检查境外所得与汇入条件。 |
| oecd | [OECD · CRS 2025 汇编](https://www.oecd.org/en/publications/consolidated-text-of-the-common-reporting-standard-2025_055664b1-en.html) | 报告信息、账户分类、个人与实体尽调、术语和控制人。 |
| sg1 | [IRAS · 中新协定、议定书与 MLI 对照](https://www.iras.gov.sg/media/docs/default-source/dtas/singapore-china-dta-%28ratified%29%28mli%29%281-sep-2022%29.pdf) | 按常设机构、受雇、股息、利息及反滥用条件组织资料。 |
| sg2 | [IRAS · Working out my tax residency](https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/tax-residency-and-tax-rates/working-out-my-tax-residency) | 按单年、跨两年受雇安排及连续多年情况核查，标明行政宽免适用对象。 |
| sg3 | [IRAS · CRS e-Tax Guide 第5版](https://www.iras.gov.sg/media/docs/default-source/e-tax/iras-common-reporting-standard_e-tax-guide-2.pdf) | 金融机构、账户分类、申报义务与尽调流程。 |
| uk1 | [Finance Act 2013 · Schedule 45](https://www.legislation.gov.uk/ukpga/2013/29/schedule/45) | 自动境外、自动英国、充分联系及分年处理测试。 |
| uk2 | [HMRC · 四年境外收入与利得制度](https://www.gov.uk/guidance/check-if-you-can-claim-the-4-year-foreign-income-and-gains-regime) | 自 2025 年 4 月 6 日起，通常先核成为英国居民之前是否连续 10 个税年为非居民，再定位最初 4 个英国居民税年的申请窗口。按税年核资格和收入类别，不自动适用。 |
| uk3 | [HMRC · 长期英国居民与遗产税](https://www.gov.uk/guidance/inheritance-tax-if-youre-a-long-term-uk-resident) | 区分2025年4月6日前后事件，核长期居住记录与离境后的影响。 |
| uk4 | [HMRC · RDR3 法定居民测试](https://www.gov.uk/government/publications/rdr3-statutory-residence-test-srt/guidance-note-for-statutory-residence-test-srt-rdr3) | 按法定测试顺序整理前期居住、工作、住所和联系的证明。 |
| uk5 | [Finance Act 2025 · Section 37](https://www.legislation.gov.uk/ukpga/2025/8/section/37/enacted) | 境外收入救济申请及合资格新居民条件的衔接。 |
| us1 | [26 USC §7701(b) · 居民与非居民](https://uscode.house.gov/us/usc/t26/s7701/) | 永久居民、实质居留、首次选择及例外分支。 |
| us2 | [26 USC §865 · 动产出售来源](https://uscode.house.gov/us/usc/t26/s865/) | 销售人身份、一般来源规则、营业处所及特殊财产等例外。 |
| us3 | [26 USC §871 · 非居民个人](https://uscode.house.gov/us/usc/t26/s871/) | 区分第(a)款、第(a)(2)项资本利得条件与第(b)款有效关联所得。 |
| us4 | [中美所得税协定 · 第4、5、7、9、11、12条](https://www.irs.gov/pub/irs-trty/china.pdf) | 居民、常设机构、营业利润、股息、特许权使用费和财产收益分支。第12条区分不动产、相关财产、持股和剩余情形。 |
| us5 | [IRS · W-8BEN 说明](https://www.irs.gov/instructions/iw8ben) | 非美国个人受益所有人身份和协定主张所需的证明。 |
| us6 | [IRS · Form 8938 与 FBAR 对照](https://www.irs.gov/businesses/comparison-of-form-8938-and-fbar-requirements) | 提交 Form 8938 不能替代 FBAR。分别核申报人、指定境外金融资产与金融账户、签字权限、门槛和申报渠道。 |
| us7 | [IRS · Form 1116 说明](https://www.irs.gov/instructions/i1116) | 所得分类、来源、限额、外税变更和当年填表。 |
| us8 | [IRS · Form 706-NA 说明](https://www.irs.gov/instructions/i706na) | 非居民非公民遗产申报，资产所在地、申报责任与协定资料。 |

### 基础库清单

训练运行快照在 `module/business/engine.bin`。内含 141 个引擎和业务条目、31 个归档条目、13 份原件。撤回记录和历史程序保持原状态。`official.json` 为同版本引用索引。各技能路径和摘要见 docs/asset-map.json。

| 资料类型 | 实际内容 |
| --- | --- |
| 业务配置 | engine/operator/domain 下的 role.txt、integration.txt、agents.json、preset.json、capabilities.json、method-cards.json 和 tool-definitions.json。 |
| 技能与依据 | 21 个技能目录，20 个可路由。choice-alignment 保留但未启用。每个目录含 SKILL.md 和 references/facts.json。207 条记录分为 176 条事实、27 条经验、4 条案例索引。 |
| 主题和原件 | 145 个主题，12 份 HTML、1 份 PDF，逐份按摘要核对。引用索引有 69 个条目，对应 58 个去重网址。 |
| 维护与 RSI | 保留 rsi-review.mjs.txt 和历史撤回记录。仅供维护审阅，默认不注册计划任务、不联网抓取、不自动替换发布资料或训练权重。 |
| 待复核清单 | docs/source-review.json 保留历史核查结果。190 个网址中 165 个未见变化、19 个待审、6 个待重新获取，另有 1 条待人工核读。签发条目为 0。 |

### 16 个内部场景

| 业务路由 | 事项 | 候选方法 ID |
| --- | --- | --- |
| `alternatives` | 方案选择 | handover、planning、regional、territory、us_assets、us_business_rules、us_entity |
| `exchange` | 信息交换流程 | bank、federal、regional、research、territory |
| `outbound` | 跨境支付资料 | document、regional、remittance、territory、treaty |
| `policy` | 政策影响分析 | regional、research、territory |
| `presence` | 居民身份与行程 | regional、residency、territory、treaty、us_person |
| `protocol` | 税收协定研究 | regional、residency、territory、treaty、us_entity |
| `relief` | 境外税款与退款 | credit、federal、regional、territory、treaty、us_individual_rules |
| `selfcert` | 海外银行来函与账户声明 | bank、regional、research、us_assets |
| `share` | 证券交易核对 | credit、regional、securities、territory、us_business_rules |
| `us-accounts` | 美国境外账户事项 | federal、regional、us_assets、us_business_rules |
| `us-benefits` | 个人福利核对 | us_individual_rules、us_person |
| `us-education` | 美国教育及家庭事项 | us_individual_rules |
| `us-entity` | 美国企业事项 | document、federal、us_business_rules、us_entity |
| `us-housing` | 境外居住支出 | federal、regional、territory、us_person |
| `us-individual` | 美国个人事项 | federal、regional、us_business_rules、us_individual_rules、us_person |
| `us-practice` | 代理权限和争议材料 | regional、us_practice |

映射展示候选范围，实际调用要看当次回执。更新时冻结新资料和适配器，复核生效期间、条件和例外，更新引用绑定及清单后再跑成对测试。禁止为提高评测成绩按题号编写运行分支。

| 对象 | D129.2 固定 SHA-256 |
| --- | --- |
| engine.bin | `1bbe6ef24b43fb1b7ddc00474b00d132035480ab7d2eae722a9856c1eec9eb7a` |
| official.json | `28b6e82475fcd6c7546612c6b299120f54667df30a63deda23e3a35461e1a6f9` |
