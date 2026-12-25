# 国际税引擎 D130.0 内置集成计划

[English](intl-tax-engine-d130-integration-plan.md) | 中文

状态：已实施（阶段 0–3 完成；实机验收待办）。交付包：`../doc/LoLR-IntlTax-Engine-D130.0/`（业务冻结基线 D129.2，适配器 1.1.0-rc.1）。

D130.1 升级（已实施）：交付包整体替换为 `../doc/LoLR-IntlTax-Engine-D130.1/`（业务基线仍为 D129.2，适配器 1.1.1-rc.1）。引擎现在保持用户选中的模型；可信启动器经 `DSH_INTL_TAX_ALLOWED_MODELS`（精确 provider/model 对的 JSON 数组）传入咨询允许名单，经 `DSH_INTL_TAX_EXPERT_REVIEW=1` 传入评审姿态，两者由 `intl-tax-engine-host` 解析。`prepare-intl-tax.ts` 在未设 `DSH_INTL_TAX_KIT` 时回退到内置的 D130.1 交付包，开发与打包默认装配引擎；会话、回执与用户配置保留。

D130.3 升级（已实施）：内置交付包现为 `../doc/LoLR-IntlTax-Engine-D130.3/`（适配器 1.1.3-rc.1）。咨询策略默认 `modelAccess: 'selected'`——用户在 DSH 选择的任何模型均可作答，无需允许名单；`DSH_INTL_TAX_MODEL_ACCESS=restricted` 配合 `DSH_INTL_TAX_ALLOWED_MODELS` 可恢复旧策略，`DSH_INTL_TAX_MODEL` 绑定预设初始模型选择。`prepare-intl-tax.ts` 的交付包发现改为版本无关（自动选 `../doc` 下最新的 `LoLR-IntlTax-Engine-D*` 目录），`pnpm run upgrade:intl-tax <zip>`（`apps/desktop/scripts/upgrade-intl-tax-kit.ts`）一步完成新交付包的校验、安装与装配。

在线重载持久化修复（已实施）：仅靠启动期 `transformPatches` 钩子并不够——运行时的任何 profile 重组（config-editor 写入、HMR 重载）都会绕过变换重读补丁文件，把引擎的行当作"不再列出"而停掉，因此首次运行引导写入 provider 补丁后预设随即消失。现在 `runProfile` 把变换发布到 `profilePatchTransform` 上下文槽位（`PROFILE_PATCH_TRANSFORM_KEY`，`@deepseek-ai/dsh-app-boot`），`recompose()` 在判定移除之前对每个磁盘读出的列表重跑该变换。`intl-tax-engine-host` 缓存首次通过的握手，在线重载只重新合并同一份 payload 选项，不再重跑受限 worker 自检；失败的握手在下次调用时重试。已端到端验证：补丁文件重载前后花名册始终保留 `international-tax` 且为默认。

配套阅读：交付包内 `docs/DSH-Integration.md`（下称"集成指南"）与 `../doc/D130.0-DSH集成与内部时序图.pdf`。

## 1. 目标与范围

把交付包的 `module/` 作为**外置只读资源**内置进本工程的桌面发行物，在 Host 启动时动态注册「国际税模式」（preset id `international-tax`），沿用现有会话、运行时与发版流水线。不引入第二个应用、独立登录或外部业务服务器。

- 范围内：mac-arm64 全链路（本机可完成开发、打包、验收）；linux-x64 / win-x64 的构建与验收按现有 target 机制预留，Windows 原生隔离实测按交付包要求单独放行。
- 范围外：云端合成演练（`syntheticCloud` 恒为 `false`）、`checks/` 与 `tools/` 中仅限研发的脚本进入安装包、对交付包任何文件的修改。

## 2. 现状事实（已核实）

宿主侧：

| 事实 | 位置 |
| --- | --- |
| Cordis 补丁栈组装点：`runProfile()` 在 `boot()` 之前调用 `readProfilePatches()` | `apps/cli/src/profile-boot.ts:304-335`；`packages/boot/app-boot/src/profile-context.ts:75-86` |
| desktop-host 是独立 Node 子进程（非 Electron 主进程），入口调用 `runProfile({ profile: 'desktop', patchFiles: [], ... })` | `apps/desktop-host/src/index.ts:57-74`；Electron 侧经 `apps/desktop/src/host-process.ts:257-271` spawn |
| Electron 主进程已解析 `process.resourcesPath` 与 `app.getPath('userData')` | `apps/desktop/src/main.ts:394,401-403` |
| Python 3.12.14 已随桌面分发：`resources/runtime/primary-runtime/dependencies/python/{bin/python3,python.exe}`，经 `DSH_PRIMARY_RUNTIME` 传入 Host | `scripts/primary-runtime/lock.json:3-4`；`apps/desktop-host/src/index.ts:53`；解析先例 `packages/skill/tool-workspace-dependencies/src/index.ts:216-219` |
| `extraResources` 外置目录先例：`{ from: buildPaths.runtime, to: 'runtime' }`；`asar: true`，签名忽略 runtime | `apps/desktop/scripts/electron-builder-config.mjs:136,174-179,195` |
| 依赖包存在：`@deepseek-ai/dsh-llm`（导出 `LlmAdapter`、`isAgentLoopRequest`）、`@deepseek-ai/dsh-agent-preset` | `packages/llm/llm/src/index.ts:57,190`；`packages/preset/agent-preset/src/index.ts` |
| 原内置税务预设 `intl-tax`（`@deepseek-ai/dsh-intl-tax-agent`）**已删除**，只保留交付包的 `international-tax`；web-app bundle 静态默认为 `standard`，握手成功后由宿主提升为 `international-tax` | `packages/bundle/web-app/cordis.patch.yml:749-760`；`packages/tax/intl-tax-engine-host/src/index.ts` |
| 构建路径与验收入口：`desktopTargetBuildPaths()`、`prepare-runtime.ts`、`smoke-prepared-runtime.ts` / `smoke-packaged-runtime.ts`、`package-target.ts --check` | `apps/desktop/scripts/desktop-build-paths.mjs:52-68` 等 |
| CI：本 fork 无 `.github/workflows`，gate 由 `scripts/run-gates.ts` 驱动 | `scripts/run-gates.ts` |

交付包侧：

- 运行文件共 76 个，全部在 `module/` 下；`tools/pack.py stage --out <目录>` 产出名为 `lolr-international-tax` 的装配目录，`check-stage` 逐项校验 SHA-256。
- 注册接口：`module/index.mjs` 导出 `mergeInternationalTax(original, options)`、`probeInternationalTax(options)`、`stateRoot(userData)`；接入辅助 `tools/with-tax.mjs`（集成指南 §03 明确允许把该 helper 复制进宿主 bootstrap）。
- `host.mjs` 依赖宿主 Cordis 服务：`llm`、`agents`、`agentPresets`、`sessionTitle`、`sessions`，并钩 `agent/status`、`agent/pre-step`、`llm/stream`。
- 平台门槛（`module/platform.mjs:12-19`）：macOS Darwin 23+ 且需 `/usr/bin/sandbox-exec`；Linux 内核 6.2+（Landlock ABI ≥ 3 + seccomp）；Windows 10 build 19045+。Windows 状态目录路径 ≤ 184 字符。
- `platform.mjs` 拒绝位于 `.asar` 内的 Python 路径；模块与解释器必须是磁盘真实目录。

## 3. 集成架构决策

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| D1 接入方式 | 函数注入：把 `with-tax.mjs` 的逻辑编入新宿主包，经 `runProfile` 新增的可选"补丁变换"钩子在 `readProfilePatches()` 之后、`boot()` 之前调用 `mergeInternationalTax` | 集成指南 §03 首选方式；避免生成含绝对路径的 overlay 文件、避免每次升级重新生成 |
| D2 注入落点 | `apps/cli/src/profile-boot.ts` `runProfile` 增加可选参数 `transformPatches?: (patches: PatchOptions[]) => Promise<PatchOptions[]>`（默认不启用，CLI/SDK 行为不变）；仅 `apps/desktop-host/src/index.ts` 传入 | 该点是桌面 Host 组装 Cordis 配置的唯一收口；desktop-host 与 Electron 主进程分离，必须在此进程内完成注册（指南 §03） |
| D3 资源形态 | `extraResources` 追加 `{ from: <stage 产物>, to: 'lolr-international-tax' }`，落在 `resources/lolr-international-tax`（macOS 为 `Contents/Resources/lolr-international-tax`） | 与 `runtime` 目录同模式；Python/模块不能进 asar；签名前完成复制 |
| D4 Python | 复用 primary-runtime 的 Python 3.12.14：Host 内由 `DSH_PRIMARY_RUNTIME` 推导 `dependencies/python/bin/python3`（Windows `python.exe`） | 无需新增解释器分发；版本与交付包实测版本一致 |
| D5 userData | Electron 主进程把 `app.getPath('userData')` 经既有 env 通道传给 desktop-host；宿主侧调用 `api.stateRoot(userData)` 得到 `<userData>/lolr-international-tax/v1` | 指南要求宿主先创建、传规范化绝对路径；现无按工作区细分机制，先按应用级单工作区接入（多工作区隔离是交付包已知边界） |
| D6 开关 | 桌面外壳默认开启引擎（注入 `DSH_INTL_TAX=1`），仅 `DSH_INTL_TAX=0` 退出；其他启动器仍需显式 `=1`。失败只记错误码、保留普通模式；`INTL_TAX_DUPLICATE` 视为装配错误直接失败 | 国际税模式是本发行版的主打预设，须开箱可用。指南 §03/§08：任何失败不得把税务会话转给默认模型，也不得阻塞启动 |
| D7 预设收敛与默认 | 删除旧 `intl-tax-agent` 包及其全部牵连（bundle 行、依赖、`presetIntlTax*` 本地化键），只保留交付包的 `international-tax`（order 12）。bundle 静态默认写 `standard`；**握手且自检通过后**由 `withInternationalTaxDefault` 追加一条 `agent-preset-registry` 覆盖行，把 `default` 提升为 `international-tax` | `international-tax` 是条件注册的，直接写进 bundle 会在关开关或引擎故障时使默认预设缺失、新任务报 `agent-preset/not-found`。把提升绑定在自检通过之上，既让国际税模式成为实际默认，又保证任何降级路径都有一个真实注册的默认。覆盖行必须整体带上折叠后的 `config`（非 insert 补丁对 `config` 是整体替换），并保留 `selectedDefault` 原值以免覆盖用户在设置页的选择。交付包预设自带 `name: '国际税模式'`，不经内置本地化键，删键不影响其显示。旧包遗留数据（简报 Schedule 任务、storage domain `intl_tax_agent`、历史会话的 `intl-tax` 选择）就地留存不迁移：历史会话仍可读记录，继续该会话会返回 `agent-preset/not-found` |

## 4. 工作分解

### 阶段 0：交付包接收与装配验证（不改宿主代码）

1. 将交付包按受控制品管理（建议不入 Git；若入库须对该目录禁用换行转换与过滤器——见 `.gitattributes`，指南 §06）。
2. 在包根执行静态校验与装配：
   ```sh
   cd ../doc/LoLR-IntlTax-Engine-D130.0
   python3 -IB tools/pack.py verify
   python3 -IB tools/pack.py stage --out /tmp/intl-tax-stage/lolr-international-tax
   python3 -IB tools/pack.py check-stage --input /tmp/intl-tax-stage/lolr-international-tax
   ```
   通过标准：`result=PASS`、`moduleFiles=76`、`unchangedBaselineFiles=63`、`records=207`、`routable=20`、`issued=0`。
3. 风险预检（见 §6 R1/R2）：用 primary-runtime 的 Python 对 stage 目录跑一次 `--probe`（经 `probeInternationalTax`，需 Node 环境），确认 stripped 发行版满足 sqlite3/ctypes/ssl/zipfile 与 `__debug__` 要求。

### 阶段 1：宿主接线包（新增 workspace 包）

新增 `packages/tax/intl-tax-engine-host/`（包名 `@deepseek-ai/dsh-intl-tax-engine-host`），职责单一：封装交付包接入 helper 与参数解析，不含业务逻辑。

- `src/index.ts`：移植 `tools/with-tax.mjs` 的 `withInternationalTax(original, host)`（保持原逻辑与错误码语义），入参：
  - `resources`：打包态用 `process.resourcesPath`；开发态用 target 自有的装配目录，可经 `DSH_INTL_TAX_RESOURCES` 覆盖。
  - `python`：由 `DSH_PRIMARY_RUNTIME` 推导，沿用 `workspaceDependencyPaths` 的 `dependencies/python` 布局规则。
  - `sdkEntry`：desktop-host 运行时内 dsh CLI 的真实 `bin.js`（`join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')`，以 `createRequire` 能解析到同一份 `@deepseek-ai/dsh-llm` 为准；asar 场景见 R3）。
  - `userData`：Electron 传入的应用 userData 绝对路径。
  - `enabled`：启动开关；`syntheticCloud: false` 固定。
- 本包落在 `pnpm-workspace.yaml` 既有 `packages/*/*` 通配内，无需改 workspace 配置；`apps/desktop-host/package.json` 增加依赖。
- 遵守 `docs/core-guidelines` 与 `docs/defensive-patterns`（子进程、生命周期、teardown 相关）。

### 阶段 2：启动链接线（改 3 个既有文件 + 传参通道）

1. `apps/cli/src/profile-boot.ts`：`RunProfileOptions` 增加可选 `transformPatches`；`runProfile` 在 `readProfilePatches(...)` 结果交给 `boot()` 前 `await` 变换。默认 undefined 时零行为变化。
2. `apps/desktop-host/src/index.ts`：构造变换并作为 `transformPatches` 传入；引擎不可用时记录错误码并原样返回补丁（普通模式不受影响）；`INTL_TAX_DUPLICATE` 按 D6 处理。
3. `apps/desktop/src/main.ts`：把 userData 与资源根加入 Host 的环境（照 `primaryRuntime` 的传法）；desktop-host 侧解析。
4. 开关：首版由 `DSH_INTL_TAX` 控制以便联调；持久化桌面设置项与其 UI 后置。
5. 失败路径验证：解释器缺失/模块缺失时启动仍成功、只少一个「国际税模式」入口；税务会话历史不得回落默认模型（由交付包 `host.mjs` 保证，宿主侧不得绕过）。

### 阶段 3：构建与打包

1. `apps/desktop/scripts/desktop-build-paths.mjs`：`desktopTargetBuildPaths` 增加 `intlTax: join(root, 'intl-tax')` 输出目录。
2. 新增 `apps/desktop/scripts/prepare-intl-tax.ts`，作为独立 packagingStep 接入 `prepare-runtime.ts`：
   - 输入：交付包根目录经 `DSH_INTL_TAX_KIT` 指向；缺失时该 step 清理陈旧产物，本次发行不带引擎。
   - 动作：先 `python3 -IB tools/pack.py verify`，再 `stage --out <buildPaths.intlTax>/lolr-international-tax`（目标必须为新目录），随后 `check-stage`。
   - 禁止：改名、压缩、换行转换、生成 `__pycache__`（`-IB` 已避免最后一项）。
3. `apps/desktop/scripts/electron-builder-config.mjs`：该目录存在时，`extraResources` 追加 `{ from: join(buildPaths.intlTax, 'lolr-international-tax'), to: 'lolr-international-tax' }`。
4. 签名：
   - macOS：模块内全部为 `.py/.mjs/.json/.bin`，无原生二进制，随应用签名即可；`signIgnore` 不需要为它加例外（与 runtime/primary-runtime 不同，后者含已签名解释器）。签名后按指南 §06 解包再跑 `check-stage` + `codesign --verify --deep --strict`。
   - Windows：安装器需为 AppContainer SID `LoLR.InternationalTax.Worker.v1` 对模块目录与 Python 目录授 RX（指南 §05 的 `icacls` 流程），列入 win-x64 阶段任务，本期 mac 不实施。
5. Git 卫生：若交付包或 stage 产物入库，`.gitattributes` 对相关路径设 `-text`；构建机每次重新 `verify`。

### 阶段 4：验收（编译通过为主，按项目规则不执行测试套件）

1. 每阶段完成后运行 `pnpm run typecheck && pnpm run lint` 与受影响包的构建（或根 `pnpm run build`），编译通过即达标。
2. 桌面链路人工验收（mac-arm64）：
   - `pnpm run dev:desktop`（设置 `DSH_INTL_TAX_KIT`；引擎默认开启）：新建会话出现且仅出现一个「国际税模式」，且它就是新任务默认；输入「核对资料版本」应显示 207 条 / 145 主题 / 13 原件、版本前缀 `1bbe6ef24b43fb1b`。
   - 以 `DSH_INTL_TAX=0` 重启：默认退回 `standard`，其余内置预设不受影响，预设列表不再出现「国际税模式」。
   - 引擎故障态（如移除装配目录）重启：应用正常启动，默认为 `standard`，日志出现 `international tax engine unavailable (<code>)`。
   - 在设置页把默认改为其他模式后重启：用户选择仍生效，不被引擎覆盖。
   - 打包态：`package:desktop:mac-arm64` 后对安装产物跑 `check-stage`（指南 §06 命令），再按交付包 `docs/QA.csv` 的 R01–R11 逐项记录（包外填写）。
3. 可选（获准后）：把交付包 `tools/accept.py` 挂到 `apps/desktop/scripts/smoke-packaged-runtime.ts` 之后的独立脚本，`tools/compare.py --require-all` 待三平台报告齐后执行。本期不接入 `run-gates.ts`，避免 gate 依赖外部制品。

### 阶段 5：文档与收尾

1. 本计划实施后按 `docs/AGENTS.md` 规范落位：决策理由写 Agent Note，接线契约写 `packages/tax/intl-tax-engine-host/README.md`，本文件更新为已实施状态或归档。
2. 记录放行边界（指南 §07D）：本集成仅研发/受控分发；公开放行需 Windows 实机、签名公证、专业审核与资产保密边界决策（`engine.bin` 未加密，见 PDF 第 4 页）。

## 5. 变更文件清单

| 文件 | 动作 |
| --- | --- |
| `packages/tax/intl-tax-engine-host/**` | 新增：helper 移植、参数解析、双语 README |
| `apps/cli/src/profile-boot.ts` | 修改：可选 `transformPatches` 钩子 |
| `apps/desktop-host/src/index.ts`、`apps/desktop-host/package.json`、`apps/desktop-host/tsconfig.json` | 修改：接线、依赖、项目引用 |
| `apps/desktop/src/main.ts` | 修改：向 Host 传递资源根与 userData |
| `apps/desktop/scripts/desktop-build-paths.mjs`、`desktop-build-paths.d.mts`、`prepare-runtime.ts`、`dev.ts`、`electron-builder-config.mjs` | 修改：构建路径、装配步骤、资源复制 |
| `apps/desktop/scripts/prepare-intl-tax.ts` | 新增：verify + stage + check-stage 封装 |
| `packages/tax/README.md`、`packages/tax/README.zh.md` | 修改：包分组表补新行、删旧行 |
| `tsconfig.base.json`、`tsconfig.host.json` | 修改：生成别名与 host 项目引用 |
| `scripts/verify-package-readme-model-experience.ts` | 修改：新包的已审计句式条目 |
| `packages/tax/intl-tax-agent/**` | 删除：旧预设包（含 skills 知识技能与每日简报自动化） |
| `packages/bundle/base/cordis.patch.yml`、`packages/bundle/base/package.json` | 修改：删 `intl-tax-agent` 行与依赖 |
| `packages/bundle/web-app/cordis.patch.yml` | 修改：静态默认预设 `intl-tax` → `standard`（引擎可用时由宿主提升为 `international-tax`） |
| `packages/preset/agent-preset-registry/src/display.ts`、`src/types.ts` | 修改：删 `intl-tax` 显示键与文案键类型 |
| `packages/client/ui-agent-preset/src/client/locales.ts` | 修改：删 8 个 locale 的 `presetIntlTax*` 文案 |
| `packages/tax/local-model-center/src/index.ts` | 修改：只读运行面注释不再指名旧包 |

不改动：交付包 `module/` 任何文件、其余内置预设行、默认模型配置、用户数据目录。

## 6. 风险与待决事项

| # | 风险/问题 | 处置 |
| --- | --- | --- |
| R1 | primary-runtime 是 `install_only_stripped` 的 CPython，交付包要求 sqlite3/ctypes/ssl/zipfile 且 worker 校验 `__debug__`（`-O` 会失败） | 阶段 0 已实测：随包 Python 3.12.14 四个模块均可导入且 `__debug__=True`，D4 决策成立 |
| R2 | Linux 交付包实测为 arm64/musl，本工程 linux target 为 x64（glibc）；Windows 原生 AppContainer 未实测 | linux-x64/win-x64 放行前按指南 §07 单独验收；本期只承诺 mac-arm64 |
| R3 | 打包态 dsh runtime 位于 asar 内，`sdkEntry` 需指向真实文件；`asarUnpack` 已含 `*.node/exe` 但 `bin.js` 是否被 unpack 需确认 | Host 传入磁盘上的 `runtime/node_modules/.../lib/bin.js`，并以 `createRequire(sdkEntry).resolve('@deepseek-ai/dsh-llm')` 作运行时校验；若失败则把 dsh CLI 入口列入 `asarUnpack`（已有 `app.asar.unpacked/dsh` 先例） |
| R4 | userData 为应用级单目录，交付包按工作区隔离尚未证明多租户 | 首版单工作区接入并在文档标注；多工作区映射另立任务 |
| R5 | `host.mjs` 钩子依赖 `ctx.agents.currentInitiator()`、`composedPreset()`、`sessionTitle` 等宿主 API 形态 | 阶段 2 编译期即可暴露不匹配；若不匹配，停下与交付方核对适配器版本，不得在宿主侧放宽会话检查（指南 §08） |
| R6 | 引用索引 2027-01-19 进入复核期（`not-current`） | 记录到发布日历；到期前须交付新版资料，不能仅延长日期 |
| R7 | 交付包资产未加密，设备持有人可读 | 公开分发前按 PDF 第 4 页决策托管边界；本期仅受控研发流转 |
| R8 | 完整 `probeInternationalTax` 无法在禁止嵌套 `sandbox-exec` 的 agent 执行沙箱内运行 | 已确认为环境限制，非交付包或 Python 缺陷；完整自检须在真实桌面会话中执行 |

## 7. 里程碑顺序

阶段 0（半天，含 R1 预检）→ 阶段 1+2（1–2 天，编译通过 + 开发态人工验收）→ 阶段 3（1 天，打包态 check-stage 通过）→ 阶段 4 人工验收与记录（半天）→ 阶段 5 文档收尾。win/linux 放行与云端演练为后续独立任务。