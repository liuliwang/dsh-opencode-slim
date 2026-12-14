# dsh-opencode-slim 对比与编排能力评审

- 分支：`feat/opencode-slim-review-report`；日期：2026-12-13
- 上游基准：alvinunreal/oh-my-opencode-slim @3cdd726（v3.0.9，MIT），派生链见 `NOTICE`（← code-yeongyu/oh-my-opencode）
- 评审前已读 `CODING_STANDARDS.md`（宿主监听器不抛错、插件服务只经声明域流动）
- 证据纪律（`docs/agents/delegated-reviews.md`）：本报告全部事实由 lead 亲跑读取核对（未委托子代理）；行号均对照当前工作区文件。
- 证据分级：【源码级】= 上游源码快照（`docs/research/upstream/`）或本仓源码直接核对；【综述级】= 仅 `docs/research/reference-repo.md` 盘点，未逐字核对上游源码（用户决策 2026-12-13：综述级即可，缺口行标注，不联网抓取）。

---

## §1 功能差异清单（vs 上游 @3cdd726）

类型说明：**保留**（行为与上游一致）/ **改造**（同一意图、机制换掉）/ **新增**（上游无）/ **不移植**（上游有、本仓无）/ **适配**（DSH 宿主差异所需的接线改动）。

### 1.1 宿主形态与委派机制

| # | 上游（OpenCode 插件） | 本仓（DSH 插件） | 类型 | 依据 |
|---|---|---|---|---|
| 1 | 委派走 OpenCode 原生 `task` 工具（agent 名参数）【综述级】 | 自建 `slim_delegate` 工具，经宿主 `spawn` provider + `startActivation` 产出子代理；立即返回 `{agent, subagent, model, note}` 回执 | 改造 | `delegation.js:90,509-710`；`docs/host-subagent-activation.md`；`reference-repo.md`（上游 task 工具） |
| 2 | 用 `orchestrator` 替换 primary agent，注入编排 Workflow prompt（`<Role>/<Workflow>/<Communication>`） | 不动主智能体（GLOSSARY「保持 DSH 原样」）；编排知识改为 `slim:delegation` 路由段（order = TOOL_SUBAGENT+1，interpolate:false，live 回调现读） | 改造 | `docs/research/upstream/src__agents__orchestrator.ts:39-76`；`GLOSSARY.md:8`；`specialists.js:245-313`；`delegation.js:774-791` |
| 3 | 路由提示靠 agent.description（SPECIALIST_DESCRIPTIONS 长句）+ task 工具描述 | duty 单句进 `slim_delegate` enum 逐值描述 + 路由段清单行 + 触发词 map（`TRIGGER_PHRASES`） | 改造 | `docs/research/upstream/src__agents__role-descriptions.ts:4-16`；`specialists.js:28-59,223-229` |
| 4 | 专家可嵌套互派：explorer/oracle/designer 允许 `task: observer`（TASK_OBSERVER_DISPATCH_ONLY），fixer/observer 全禁 | 一切专家为叶子：统一 `deny: ['subagent','subagent_fork','workflow']`（DSH 子代理不能互寻址） | 改造 | `docs/research/upstream/src__agents__permissions.ts:20-27`、`role-definitions.ts:33-65`；`delegation.js:1134`；`specialists.js:12-14` |
| 5 | `replaceBuiltinSubagents` 隐藏 OpenCode 内置 general/explore【综述级】 | 「专家委派优先」仅 `deny: ['subagent']`（scope-local mask，live 可摘）；`subagent_fork`/`workflow` 保留 | 改造 | `docs/research/upstream/src__config__constants.ts:13-16`；`delegation.js:736-767,754`；`docs/adr/0001-default-to-specialist-delegation.md` |
| 6 | 无调用策略档位（倾向全部写在 orchestrator Workflow） | 子智能体调用策略三档 `conservative/balanced/aggressive`，只改路由段倾向块；清单/写法/等待/兜底注记三档共用 | 新增 | `specialists.js:268-283`；`config.js:31`；`docs/adr/0005-delegation-strategy-tiers.md`；`client.js:1147-1152,2805` |

### 1.2 专家与 prompt

| # | 上游 | 本仓 | 类型 | 依据 |
|---|---|---|---|---|
| 7 | 五角色 explorer/oracle/designer/fixer/observer，`SUPPORTED_SPECIALIST_ROLES` | 同五角色、同代号（沿用参考项目），duty 句按 spec §C 重写为单句自包含（加「Never changes files.」尾注） | 保留 + 改造 | `docs/research/upstream/src__config__agent-roles.ts:2-8`；`specialists.js:28-59`；`GLOSSARY.md:9-12` |
| 8 | prompt 机制：`${READONLY/WRITABLE_FILE_OPERATIONS_RULES}` + `<user_request>` 块规则 + fixer `@designer` 交接 | 文件操作规则两条逐字保留；三处声明适配：①caller 名「the agent that called you (主智能体)」②fixer @designer 交接→总结注记（caller 决定后续）③`<user_request>`→委派消息规则（OpenCode 专属机制不存在） | 改造 | `docs/research/upstream/src__config__constants.ts:72-76`、`role-prompts.ts` 全文；`specialists.js:9-17,63-75,196-207` |
| 9 | designer prompt 含 Tailwind 字样两处："(Tailwind's transition/animation classes)"、"Default to Tailwind CSS utility classes" | 两处去 Tailwind 化（"when available"、"utility-first CSS classes"）——文件头注释只声明了 3 处适配，此处为**未声明的第 4 处** | 改造（未声明） | `specialists.js:149,166` vs `docs/research/upstream/src__agents__role-prompts.ts:52,69`；`specialists.js:5-17` |
| 10 | prompt 无统一返回约定（验收纪律在 orchestrator Workflow） | 每个专家 prompt 尾部追加 `RETURN_CONVENTION`（做了什么/没达成什么直说/不复述任务） | 新增 | `specialists.js:19-20,77-82,92-104`；`docs/research/upstream/src__agents__orchestrator.ts:58-64`（对照） |
| 11 | prompt 可定制：inline prompt > `<agent>.md` 文件 > 出厂，`resolvePrompt` + append【综述级 loader】 | 仅出厂 prompt，无用户定制面 | 不移植 | `docs/research/upstream/src__agents__orchestrator.ts:20-36`；`reference-repo.md`（loader/preset） |
| 12 | agent 别名：explore/librarian→explorer、frontend-ui-ux-engineer→designer | 无别名机制（五固定代号） | 不移植 | `docs/research/upstream/src__config__constants.ts:2-7` |

### 1.3 权限与只读门禁

| # | 上游 | 本仓 | 类型 | 依据 |
|---|---|---|---|---|
| 13 | 只读判定 = 权限 map：wildcard deny + 白名单 allow（read/glob/grep/lsp/list/codesearch/ast_grep_search），显式 deny bash/edit/write/apply_patch/ast_grep_replace/task/question【OpenCode 工具名】 | 只读判定 = 16 个 DSH 只读候选工具 ∩ 当前注册面 + MCP 查询名启发式（9 个前缀，大小写不敏感）+ `ALWAYS_QUERY_SERVICES` 整服务 + 用户确认 'read-only' 策略；运行期 `tools.restrict({allow})` 落权 | 改造 | `docs/research/upstream/src__agents__permissions.ts:59-77`；`delegation.js:863-975`；`config.js:613-674,747-795`；`README.md:124-133` |
| 14 | 每 role 权限形态不同（advisor 可派 observer、fixer/observer 全禁） | 只读专家（explorer/oracle/observer）收窄外部工具；读写专家（designer/fixer）工具与主智能体相同；嵌套一律叶子 deny（见 #4） | 改造 | `docs/research/upstream/src__agents__role-definitions.ts:33-65`；`config.js:618`；`GLOSSARY.md:11-12` |
| 15 | —（无对应） | `restrictReadOnlyChild` 双宿主工具枚举：0.3.x `getAll()` 无选中 root 时 THROWS → catch 空面降级；0.2.x `definitions()`；restrict 失败重算一次、再败降级不抛 | 适配 | `delegation.js:919-975`；`.scratch/dsh-opencode-slim/issues/24-tool-registry-roots-dual-host.md` |

### 1.4 模型配置与运行期韧性

| # | 上游 | 本仓 | 类型 | 依据 |
|---|---|---|---|---|
| 16 | 模型配置 = preset jsonc 层叠（用户层 ~/.config + 项目层 + 祖先；extends；`{env:NAME}` 替换；objects merge/arrays replace）+ 每 agent override（model/variant/temperature/options/inheritModelFrom/prompt/skills/mcps/permission）【综述级】 | 模型配置 = 设置页 assignment（enabled/model/effort/fallbackModel/fallbackEffort/externalTools）+ 多方案 scheme（复制/改名/删除/切换）+ 乐观写入立即生效；纯函数 `config.js` 层宿主/客户端逐字镜像（parity 测试锁步） | 替换宿主机制 | `reference-repo.md`（preset/config 章节）；`config.js:26-433`；`client.js` 设置面；`README.md:97-123`；`docs/adr/0003-optimistic-settings-ui.md` |
| 17 | 备选链：model 可为数组 → `_modelArray`，ForegroundFallbackManager 运行时逐项解析（fallback.enabled true、maxRetries 3、retryDelayMs 500）【综述级】 | 单槽备选链 + **spawn 前三级预检**（指派→备选→跟随主会话；镜像宿主 `preflightChildLlmRoute` 语义：effort 归属/换路丢 effort）+ **运行期 error 终局一次性重派**（新子代理 + RESPAWN_NOTE 半成品提示；宿主不支持中途换模型） | 改造 | `docs/research/upstream/src__agents__orchestrator.ts:8-9,100-107`；`reference-repo.md`（ForegroundFallbackManager）；`delegation.js:227-284,396-508`；`docs/adr/0001-fallback-model-chain.md`；`docs/host-subagent-activation.md`（stopReason/settle 顺序） |
| 18 | fixer 未配 model 时回退 explorer 的模型【综述级】 | 无该特例：未指派一律「跟随主会话」，五专家一致 | 不移植 | `reference-repo.md`；`config.js:45-55`（defaultAssignment） |
| 19 | observer 默认停用（`DEFAULT_DISABLED_AGENTS=['observer']`，需用户显式启用+配模型） | 五专家默认全启用；视觉能力按 `inputModalities` 目录标记 + 非视觉兜底（observer 任务回退主会话模型并附注记） | 改造 | `docs/research/upstream/src__config__constants.ts:83`；`config.js:45-55,543-612`；`index.js:216-316`（vision 端点）；`client.js:1163-1166`；`delegation.js:274-284`（visionCaveat） |
| 20 | `imageRouting: auto\|direct`：auto 时把图片拦截给 observer（observerEnabled 条件回退）【综述级】 | 不拦截图片流；路由段教主会话把具体图片文件全路径交给 observer（read_image 需视觉模型；PDF 先转图） | 不移植（意图由路由段承担） | `docs/research/upstream/src__config__constants.ts:92,106-114`；`specialists.js:250-254,294-298` |
| 21 | `PROTECTED_AGENTS`（orchestrator/councillor 不可禁用）【综述级】 | 对应物 = 出厂方案「默认」不可改名不可删、删除当前方案回落出厂（保护的是配置形态而非 agent 实体） | 改造 | `docs/research/upstream/src__config__constants.ts:44`；`config.js:234-385`（applyAction 的 rename/delete 守卫） |

### 1.5 DSH 0.3.0 适配（用户点名项）

| # | 差异点 | 依据 |
|---|---|---|
| 22 | 工具注册面 `toolDefinitions(tools)`：0.3.x `getAll()` 优先，无选中 root THROWS → catch 返回空面（「当前无可见工具」语义）；0.2.x `definitions()` 回退 | `index.js:140-156`；`docs/adr/0006-dual-host-catalog-fork.md`；`.scratch/dsh-opencode-slim/issues/24-tool-registry-roots-dual-host.md` |
| 23 | cordis 根访问：0.3.0 根从字符串自有属性改为符号键，字符串读抛错（曾致 delegation.js/index.js 中招）→ `root-context.js` 模块加载期解析 `ROOT_KEY`（符号或 'root'）+ `findRoot` 校验回退 ctx，两调用点走 `rootOf(ctx)` | `root-context.js`（32 行）；`delegation.js:1158`；`docs/adr/0007-cordis-root-symbol-access.md` |
| 24 | 模型目录面分叉：0.2.2 `remote.session.modelCatalog` vs 0.3.0 `remote.models`（`models/catalog` 动作）→ 特性探测分叉（`loadCatalog` 优先 remoteModels、缺失回退 session 面），0.3.0 取回走运行时 fork `ctx.inject(['remote.models'],cb)`；刷新策略 stale-while-revalidate + 触发源收窄 | `client.js` loadCatalog；`docs/adr/0006-dual-host-catalog-fork.md`；`docs/adr/0002-model-catalog-refresh-policy.md` |
| 25 | 注入服务链式属性读守卫：0.3.0 cordis 按点分服务路径解析，未声明抛 AccessError 使 entry 失活 → 探测读整段 try/catch 降级 null、新 face 用运行时 fork（宿主升级纪律进 CODING_STANDARDS 判断规则③） | `CODING_STANDARDS.md`；`docs/adr/0007`；`index.js:317-351`（apply 的 inject 组合） |
| 26 | engines 双窗口 `"">=0.2.2-rc.5 <0.2.3 \|\| >=0.3.0-rc.1"`（用户决策双版本兼容）+ peerDependencies 含 `@deepseek-ai/cordis "*"` | `package.json:21-23,64-69` |

### 1.6 有意不移植（上游有、本仓无）

以下均为【综述级】证据（`reference-repo.md`），经 ADR/README/issue 论证后不移植：

| # | 上游能力 | 处置理由 |
|---|---|---|
| 27 | council/councillor 共识智能体群（关键词触发） | 无对应场景；「多专家并行」由主会话多次 `slim_delegate` 或 `workflow` 承担 |
| 28 | marketplace packs、外部 ACP 代理（`acpAgents.*` + `acp_run`） | DSH 有原生 Market Pro / MCP 面 |
| 29 | TUI 命令族：`/preset`、`/killall`、`/subagent`、skill 命令、interview | DSH 无 TUI 命令面；设置走 Web 设置页 |
| 30 | 10 个 runtime hooks（phase-reminder、council-inject、deepwork-goal、foreground-fallback、chat-headers、cache-monitor、tool-loop-guard、search-path-guard、absolute-path-rescue、apply-patch） | DSH 插件面无等价 hook 通道；部分意图（委派倾向、图片路由）被路由段吸收（见 #6、#20） |
| 31 | 工具族 webfetch、ast_grep、task_status/cancel/reply、task_report、interview_submit_state、preset_switch | DSH 原生 web_search/web_fetch/后台任务等对应物已存在；其余无场景 |
| 32 | orchestrator 替换 primary agent（见 #2）、compaction hook 剥离 Slim 标记、`disabled_commands`、`disabled_agents`（除 #19 的 observer 差异） | 与 DSH 形态冲突或无场景 |

### 1.7 许可与来源

| # | 差异点 | 依据 |
|---|---|---|
| 33 | 双上游 MIT 归属声明；移植的专家 prompts 保持 MIT；npm 包名/关键词指向上游 | `NOTICE`；`docs/research/upstream/LICENSE`；`package.json:5,14`；`README.md:153-157` |

**§1 小结**：本仓不是上游的「配置面移植」，而是把上游的编排经验（五专家分工、只读纪律、备选链、委派倾向）重接到 DSH 的宿主机制上（spawn/startActivation、tools.restrict、systemPrompt section、volatile config、Web 设置页）。上游「prompt 重 + 权限重」（orchestrator 大 prompt + permission map），本仓「prompt 轻 + 工具/门禁重」（路由段 ~300 token + 工具 enum 描述 + restrict 白名单）。五专家 prompt 主体逐字保留（4 处适配，其中 1 处未在文件头声明，见 #9）。

---

## §2 编排能力评估（主会话为 orchestrator）

### 2.1 路由说明（`slim:delegation`）清单与提示是否够用

构成（全部 live 现读，配置翻转即时生效）：

- **清单**：每专家一行 `` `code` (read-only|may change files): duty ``（`specialists.js:247-249`）；启用面变化即时反映（`delegation.js:778-790` text 回调每次组装现读）。
- **时机**：三档倾向块（`specialists.js:268-283`）；balanced/aggressive 附触发词 map「Triggers: …」（`specialists.js:262-267`），conservative 无 map（ADR 0005：保守档保留上游原文逐字语义——设计取舍，非遗漏）。
- **写法**：self-contained task 公式（goal/scope/paths/what to return）+ observer 全路径要求（`specialists.js:292`）。
- **等待纪律**：completion notice + 「End your turn or continue other work after delegating; do not poll」（`specialists.js:299-302`）。
- **兜底注记**：specialistsFirst 时明示 `subagent_fork`（继承上下文）与 `workflow`（扇出）分工（`specialists.js:306-311`）。
- **工具面**：`slim_delegate` schema——agent 参数逐值 duty 描述（`delegation.js:509-710`）、task 参数强调 self-contained + 图片给全路径、输出 `{agent, subagent, model, note}` 即时回执（含降级链说明：分配模型不可用→备选/主会话，`delegation.js:274-284`）。

**结论：够用。** 「谁（清单+enum 描述）/ 何时（倾向+触发词）/ 怎么写（公式）/ 怎么等（notice+不轮询）/ 专家不管的活去哪（fork/workflow 注记）」五个编排要素齐备。

**缺口 G1（本报告最重要发现）——验收纪律未移植。** 上游 orchestrator Workflow 的三条验收规则（`docs/research/upstream/src__agents__orchestrator.ts:58-64`）：
- "Summaries are claims, not evidence: inspect artifacts for missing scope or extra changes."
- "Reconcile every writer before final checks, once at the settled state…"
- "Repair through the same child, never a fresh lane."

在路由段、工具描述、专家 RETURN_CONVENTION（`specialists.js:77-82` 只约束专家侧坦白）中均无对应文本。DSH lead 收到 completion notice 后如何复核、读写专家（designer/fixer）产出后是否检查工件，完全依赖 lead 自身习惯；而本仓恰恰把「读+写」两类专家都放开（只读门禁只拦只读专家），写型委派的验收责任无提示承载。**建议**：路由段追加一行，如 "Treat completion notices as claims: inspect the touched artifacts before trusting them; send repairs back to the same specialist rather than starting a fresh one."（一行，成本极低，直接补齐上游验收纪律）。

**缺口 G2（轻微）**：路由段未点破「专家是叶子、不会再委派」（工具描述 "runs in a fresh context and reports back to you" 隐含）。影响小，可不改。

### 2.2 委派激活条件是否清晰

**机制层（清晰、自洽）：**
- `delegationLive` = 总开关开 ∧ ≥1 专家启用 ∧ spawn provider 在（`delegation.js:310-315`）；
- `isParentless` = 会话头无 `parentSession`（`delegation.js:322-325`）；非 parentless 一律不挂面（专家子代理绝不会拿到委派面，`delegation.js:1140-1141`）；
- live 翻转双通道同步（`loader/volatile-update` + `subagent/provider-added`，`delegation.js:1158-1170`）；关→开无需重启（pending parent 补挂，`delegation.js:1146-1151`）。

**用户层（大体清晰，一处缺口）：**
- 设置文案：masterLabel「启用智能体团队」+「关掉后全部停用，设置保留」、specialistsFirstLabel+help（明说隐藏「子智能体」工具、fork/workflow 分工，`client.js:1141-1146`）；
- 对话页 composer 行：「已启用 {n}/{total} 名专家 / 已停用」（`client.js:1196-1198`）；
- README 快速上手列明激活三条件（`README.md:71-96`）。

**缺口 G3**：「至少一名专家启用」这一条件没有进设置页文案——全部专家停用时工具不挂载、路由段为空都是静默的，用户只能从 composer 行 n=0 推断「为什么没反应」。**建议**：masterDescription 或 composer 行补一句（如「需至少启用一名专家」）。「spawn provider 存在」属宿主技术条件，对用户隐藏是合理的。

### 2.3 专家覆盖不到时的兜底路径是否充分

- **工具兜底**：specialists-first 仅 deny `subagent`（`delegation.js:754`）；`subagent_fork`/`workflow` 保留且职责写进路由段（`delegation.js:736-742` 注释：继承上下文、脚本扇出「无专家对应物，全禁=升级即丢能力」；`specialists.js:306-311`）。关闭 specialists-first 时 `subagent` 回归，四出口并存。
- **覆盖面评估**：五专家 duty 覆盖侦察/顾问/UI/机械修改/视觉五类**自包含**任务；fork 承接「需要本会话上下文」的活，workflow 承接「多片独立工作扇出」——两类恰是 slim_delegate 明确不接的（task 必须自包含）。互补而非重叠，充分。
- **韧性兜底**（非工具兜底）：spawn 前三级预检链（指派→备选→跟随主会话，带 `NO_ADAPTER:` 等可 grep 错误码，`delegation.js:199-284`）→ 运行期 error 终局一次性重派（半成品提示，`delegation.js:396-508`）→ observer 非视觉兜底注记。委派失败面被三层吸收。
- **缺口 G4（轻微，可选）**：fork/workflow 指路文案只在 specialistsFirst=true 时写入路由段；false 时主会话有四个委派出口但路由段只讲专家，模型需自行混用。属宿主默认知识范畴，可接受；若求稳可在 specialistsFirst=false 时保留一行 fork/workflow 提示。

### 2.4 总评

编排闭环成立：路由段给「谁/何时/怎么写/怎么等」，`slim_delegate` 给「怎么派 + 即时回执 + 降级链」，门禁给「谁能碰什么」，fork/workflow 给「专家不管的活」，预检/重派给「派失败怎么办」。与上游相比，本仓把编排重心从「大 prompt + 权限 map」转移到「轻路由段 + 工具 schema + 运行时门禁」，这与 DSH 宿主的工具面/提示面机制匹配，是合理的移植策略而非能力缩水。

改进建议按性价比排序：**G1**（验收纪律一行，直接补上游 orchestrator 验收规则）> **G3**（激活条件文案一句）> G4（可选）> G2（可不改）。

---

## 附：上游资料缺口登记（综述级行清单）

以下行依赖 `reference-repo.md` 综述而非上游源码，如后续需要逐字核对，抓取 `alvinunreal/oh-my-opencode-slim @3cdd726` 的 `src/config/loader.ts`、`src/config/schema.ts`、`src/config/council-schema.ts` 与 runtime hooks 源即可：#1（task 工具细节）、#5（replaceBuiltinSubagents 行为）、#11（loader/schema）、#16（preset 层叠细节）、#17（ForegroundFallbackManager 参数）、#18（fixer→explorer 回退）、#20（imageRouting 拦截实现）、#21（PROTECTED_AGENTS 生效点）、§1.6 全部（hooks/工具/命令清单）。
