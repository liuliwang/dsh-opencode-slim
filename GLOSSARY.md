# GLOSSARY

以下词汇在 spec、tickets 和代码里统一使用，不换同义词。本表收术语**定义**（含义、默认值、英文标识）；行为与流程细节只在 spec，本表以指针引用。改动术语先改 spec，再同步这里的定义。

| 术语 | 英文 / 标识 | 含义 |
|---|---|---|
| 主会话 | main session | 没有父会话的会话，也就是用户直接对话的那个会话 |
| 主智能体 | lead | 主会话的智能体。保持 DSH 原样 |
| 智能体 | specialist | 五个固定角色之一：侦察、顾问、设计、修复、观察 |
| 侦察 / 顾问 / 设计 / 修复 / 观察 | `explorer` / `oracle` / `designer` / `fixer` / `observer` | 智能体的代号，沿用参考项目 |
| 只读智能体 | read-only specialist | 侦察、顾问、观察。不能改文件 |
| 读写智能体 | read-write specialist | 设计、修复。工具与主智能体相同 |
| 智能体委派 | delegation | 主智能体把任务交给子智能体的行为；分专家委派与通用委派两种，插件默认只提供前者。界面名 2026-12-12 起改为「智能体团队」，见下行 |
| 智能体团队 | agent team | 设置页分区与对话页入口行的界面名（由「智能体委派」改名）；行为仍按「智能体委派」定义 |
| 专家委派 | specialist delegation | 通过 `orchestrator`（原名 `slim_delegate`）把任务交给五类智能体之一；插件管辖的唯一委派出口 |
| 通用委派 | general delegation | 通过宿主的 `subagent` / `subagent_fork` / `workflow` 起子代理；插件不接管，「专家委派优先」开启时隐藏 `subagent` |
| 专家委派优先 | specialists-first | 默认开的设置开关：委派说明偏向专家委派，并隐藏 `subagent`；`subagent_fork` 与 `workflow` 保留。设置页标签 2026-12-12 起为「智能体团队优先」 |
| 委派说明 | routing section | 主会话系统提示词里的一段短文字，告诉主智能体什么时候委派给谁 |
| 子智能体调用策略 | delegation strategy | 委派说明「何时委派」倾向段的档位：保守 / 标准 / 激进（`conservative` / `balanced` / `aggressive`），默认标准。档位语义见 spec G 节与 `docs/adr/0005` |
| 倾向段 | propensity block | 委派说明「何时委派」一条里随「子智能体调用策略」档位替换的句子与触发对照行；职责清单、任务写法、等待方式等其余条目三档共用（见 spec G 节） |
| 指派 | assignment | 某一个智能体的设置：是否启用、模型、推理强度、备选模型、备选强度、外部工具 |
| 多智能体方案（简称「方案」） | scheme | 一套起过名字、保存下来的「每个智能体用什么」的搭配。设置页标签 2026-12-12 起为「智能体团队名称」 |
| 跟随主会话 | inherit | 模型选项：主会话用哪个模型，这个智能体就用哪个 |
| 备选模型 | fallback model | 指派的模型在启动前不可用时改用的备用模型；默认「跟随主会话」。运行期失败重派等行为细节见 spec D 节 |
| 主会话备用链 | main-session fallback chain | 主会话对话回合（agent-loop 请求）的模型调用失败时按序改用的备用路由列表，每项含模型与推理强度；默认空 = 功能关闭。机制、顺序与耗尽语义、诊断行为见 spec `.scratch/main-agent-llm-fallback-chain/spec.md` 与 `docs/adr/0013` |
| 推理强度 | reasoning effort | 模型的档位，如 low / medium / high；「默认」= 供应商默认 |
| 外部工具 | external tools | 在 DSH 里连接的 MCP 服务提供的工具 |
| 查询类工具 | query-only tool | 只读取、不改动任何数据的工具（按工具名判定，见「只读白名单」） |
| 工具级例外 | per-tool exception | 顶层 volatile 字段 `externalToolExceptions`：flat dict，键 = 精确 MCP 工具全名，值 = `allow` / `deny`，逐工具点状改写只读掩码判定（deny > allow > 服务确认只读 > 前缀谓词）；仅作用 MCP 面、不越服务门，stale 条目由一键自检报告。机制见 `docs/adr/0014` |
| 不可用 | unavailable | 用户选的模型现在用不了（供应商不可路由、目录里有失败记录、或模型已不在目录中） |
| 总开关 | master switch | 设置页上的「启用智能体团队」（2026-12-12 前的标签为「启用智能体委派」） |
| 市场面 | market surface | 插件可被「搜索并安装」的三个分发面：① Market Pro 市场（客户端插件，读社区目录）；② 官方「发现」页（宿主内置 @deepseek-ai/dsh-plugin-market，消费订阅索引）；③ npm 直装（任何安装入口手输名字，无列表展示） |
| 订阅索引 | discovery index | 官方「发现」页消费的 format-1 索引 JSON URL，由用户在插件页「更多 → 自定义插件市场 → 添加索引源」手动添加；宿主不内置任何默认索引。公共社区实例唯一：`https://dsh-market-pro.com/index.json` |
| 目录收录 | catalog inclusion | 进入社区目录仓库 bruc3van/awesome-dsh-plugin-pro（`data/approved.json` 门控）：每日快照抓取带 `dsh-plugin` topic 的公开仓库 → 维护者人工核实 → 出现在 Market Pro 搜索与上述订阅索引。收录是 Market Pro 与官方发现页共同的唯一入口；作者自荐位（SHOWCASE）另有 >10★ 硬门槛，仅影响首页展示位，不影响收录本身 |
| 目录面 | catalog face | 部署级模型目录的远程面。DSH 0.3.0 起在 `remote.models`（`models/catalog` 动作），0.2.2 在 `remote.session`（`modelCatalog` 方法）；两者返回同一 `{ok, value}` 信封，插件按特性探测分叉（ADR 0006） |
