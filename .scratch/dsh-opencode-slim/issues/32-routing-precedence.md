# 32: 路由提示写死委派优先级（`slim_delegate` 先行，`subagent_fork` / `workflow` 仅限两类场景）

**What to build:** 在 `specialists.js` `buildRoutingText` 的共用纪律区（specialistsFirst 开/关两分支都生效，不进分支注）加一条英文优先级句：任务型委派一律先走 `slim_delegate`；`subagent_fork` 仅限子任务必须继承本会话完整上下文的交接；`workflow` 仅限用户显式要求编排扇出。同步更新路由测试断言与 README「工作原理」；设置页帮助文案不动。

**Blocked by:** 14（专家委派优先，done）

**Status:** ready-for-agent（2026-12-20 grilling 共识，本轮实现）

- [x] `specialists.js`：`buildRoutingText` 共用 push 块（'Consensus review' 之后、分支注之前）插入优先级句；两条分支注原样保留。
- [x] `test/delegation.test.js`：roster 测试、三档循环、逃生口翻转测试三处加 `Precedence:` 断言；长度闸 `text.length < 2000` 仍须通过。
- [x] `README.md`「工作原理」委派说明 bullet 补一句优先级。
- [x] `npm run check` 全绿。

## Comments

- 来源：2026-12-20 grilling。用户观察到主会话把委派派给了 DSH 原生子代理（证据=子代理名字不像五个专家名）；宿主级提示「Start independent delegations with `subagent_fork` together…」与插件路由段竞争，且 fork 省力（继承上下文、免写自包含任务），是观察到的错派的最省解释。
- 决策（用户裁决 m00044，6=b / 7=a / 8=a）：条款写进两分支共用纪律区——关「专家委派优先」只是恢复通用工具可用，不是鼓励绕开专家；最小条款 + 测试 + README 三件套，设置页帮助不动；工具不遮蔽——`subagent_fork` / `workflow` 是宿主能力（继承上下文 / 脚本级扇出），专家无等价物（ADR 0001 的保留理由），立规矩优于砍能力。
- 实现约束：新句不得包含短语 `open-ended delegation`（否则破坏 `test/delegation.test.js` 逃生口翻转测试对 ON 分支的负断言）；保持单行英文、风格与相邻纪律句一致。
- 定位：这是 ADR 0001 Consequences「模型可能先撞一次 UNKNOWN_TOOL，需要路由说明兜住」的强化——把路由兜底从「点名逃生口」升级为「点名逃生口 + 写死优先级」，不立新 ADR。
- 2026-12-20 实现记录：共用 push 块定稿于 'Consensus review' 句后，条款逐字 `Precedence: task-type delegation goes to `slim_delegate`; `subagent_fork` only for context-inheriting hand-offs; `workflow` only on explicit user request.`；初稿因长度闸 2166>2000 去重两轮定稿（~1987）；hatch 指路职责（generic subagent 开/关的出路）移入共用条款，两条分支注瘦身为一句；`test/delegation.test.js` 三处断言（roster / 三档循环 / 逃生口翻转均断 `Precedence:`）60/60 绿；README 39 行委派 bullet 已补优先级句。`npm run check` 422/422 全绿（两起环境故障见 ticket 33：.git 元数据修复 + zod 桥接，均非本变更引入）。
