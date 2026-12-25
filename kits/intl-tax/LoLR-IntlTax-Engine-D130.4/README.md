# LoLR 国际税领域能力引擎 · D130.4-DSH · RC8

适用于研发接入既有 DSH 工程。训练暂停，未开放签发。

从冻结的 D130.3 升级。保留基础业务库，增加离线语义处理、同案事实更新、场景核对与原文索引。无需另装旧版。客户仍可自己选择模型。请先查看 docs/DSH-Integration.html 中的独立模式和使用限制。

1. 先读[接入与发布指南](docs/DSH-Integration.html)，核验 ZIP 和清单，用 tools/pack.py 在新目录准备 85 个运行文件。整套替换原模块、tools/with-tax.mjs 和旧的启动配置。保留日常设置和历史数据。
2. 新接入使用 modelAccess 为 selected。移除 D130.1 的 allowedModels、--allow-model 及模型数量检查。任意支持 DSH 文本协议的模型从宿主目录进入。模型服务、参数及凭据归 DSH 管理。
3. 在宿主启动选项 taxModel 绑定 provider 和 model。显示名 LoLR TaxLexis Model 只是示例，改名不改路由。更换服务商或模型 ID 时只更新 DSH 连接和绑定。手动选择优先，发消息不重置。
4. LoLR TaxEngine 只出现在国际税模式的对话模型菜单。保留 module/dsh/package.json 和 picker.js。独立本地调用参见 module/local.mjs 和 checks/local-decision.mjs。原内部标识 lolr-service/taxlexis-engine 继续有效。
5. 执行 tools/accept.py 和 tools/check-turn.py，用 docs/QA.csv 的副本分别记录目标系统验收。模型服务回报名、请求路由和内容交付分开核验。发布前补齐真实目标服务和各平台成品检查。

交付包含完整业务快照与可读引擎。只供受控研发流转。未附 DSH、解释器、模型权重、服务密钥、客户会话或训练题库。远程模型会接收必要资料，只用脱敏合成题试用。
