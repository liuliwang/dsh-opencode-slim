# 16: 运行期失败自动重派到备选

**What to build:** 某次委派的子代理在运行中因模型问题以错误收尾时，如果这个智能体配了备选模型且备选预检通过，插件自动用备选模型重派一个全新子代理把任务跑完：同一任务文本、名字按重名规则加后缀，任务文本附一句「上次尝试运行中失败，可能有半成品改动，先检查现状再继续」。失败的错误通知和重派的完成通知主会话都收得到。每个委派至多重派一次。

**Blocked by:** 15（备选模型字段与委派回退链）

**Status:** done (implemented by fixer-2 @ce1bb1d on slim/16-runtime-respawn, merged to integration/slim @33713e1, lead 复核+复跑 331 tests green, 2026-12-12；监听面选型见 Comments 实现核实；设置页 UI 归 17；Desktop 实机验证归 09)

- [x] 子代理以 error 终局、备选已配置且预检通过 → 自动重派一次，用备选模型与备选强度；重派子代理走既有的全新上下文组装（提示词、工具掩码、vision caveat 等与正常委派一致）。
- [x] 重派任务文本附「先检查现状」说明。
- [x] 备选未配置、备选预检不通过、或重派的子代理再以 error 收尾 → 不再重试，错误通知照常送达。
- [x] 重派子代理的名字按既有重名规则加后缀。
- [x] A 层测试覆盖：触发重派一次的路径；三种不重派边界；重派参数（模型选项、名字后缀、任务附说明）。
- [x] 15 与 07 的既有测试保持绿。

## Comments

- 依据：spec「D. 委派工具」运行期条款、「Testing Decisions」运行期重派条目、User Story 13；`docs/adr/0001-fallback-model-chain.md`（换模型续跑不可行、至多一次、无独立开关的取舍）。
- error 终局以宿主 settlement 结果的 stopReason 为准；监听面在实现时按宿主实际接口核实（activation 结果 promise 或 `subagent/end` 事件，二选一即可）。
- 监听面核实（fixer-2，2026-12-12）：选定 **activation 结果 promise**（二选一的前者，无事件监听）。从 app.asar 提取的宿主源码核实（`node scripts/asar-extract.mjs`）：`startActivation` 返回 `SubagentActivation`（@deepseek-ai/dsh-subagent types.ts:49-66），带可 await 的 `result: Promise<SubagentResult>`（`stopReason ∈ 'completed'|'aborted'|'error'|'max-tokens'|'refusal'`，types.ts:241-255）；manager 的 settle 顺序是 notifySettlement → lifecycle 事件 → result resolve（manager.ts:1104-1141），因此插件在 result 上观察到 error 时，宿主已把错误通知注入父会话——插件只补一次重派，不拦截、不吞通知，也无需 `subagent/end` 事件（07 的 handler 集合断言不变，不新增任何宿主事件）。`result` 在 capture 失败时会 reject，已按降级吞掉（永不成为 unhandled rejection）。`exec.signal` 在正常回合结束不 abort、仅显式取消才 abort（07 Desktop 实测佐证），重派沿用同一 signal 且已 aborted 时不再复活子代理。（本结论已升格为稳定 reference：`docs/host-subagent-activation.md`，ticket 19。）
- 实现记录（fixer-2，2026-12-12）：`delegation.js` 新增 `RESPAWN_NOTE` 与 `armRuntimeRespawn(...)`，在 execute 成功 spawn 后挂到 `started.result`（detached promise，全程降级吞错）。三条不重派边界照票面：备选未配置（复用 `assignmentFallbackOptions`，含 inherit 主指派自然关闭）；备选预检不通过（重派时重跑 `routeFailureReason`，llm 服务缺失算失败，与 15 的处置一致）；重派子代理不挂 watcher（至多一次）。重派走与正常委派完全相同的组装路径：`reserveChild`（新 slim-uuid）+ `spawnSpecialist`——角色提示词分区、只读工具掩码（取重派时新鲜 assignment 的 `externalTools`）、叶子 deny 掩码、标签首行规则、名字重名规则（失败子代理名字已在 ledger，落 `code-2`；宿主 DUPLICATE_AGENT_NAME 重试兜底）全部复用。任务文本 = 原文 + 「上次尝试运行中失败，可能有半成品改动，先检查现状再继续。」。vision caveat 说明：该警示是父会话回执 note 的组成部分，仅在原委派路由降级时出现且行为不变；重派本身不产生新回执，「组装路径一致」按子代理组装（提示词/掩码与正常委派相同）满足。
- 测试（fixer-2，2026-12-12）：`test/delegation.test.js` 的 `makeParent` fake registry 返回带 `result`（`Promise.withResolvers`）的 activation，测试经并行 `results` 数组以 `{stopReason:'error'}` 结案子代理。新增 5 个 A 层测试：触发路径（断言重派 agentOptions=备选+fallbackEffort、名字 `explorer-2`、任务附说明、重派备选预检 payload、reservation 清理与名字 ledger）、备选未配置不重派、重派时备选预检失败不重派、重派再失败无第三次 spawn、completed 不重派。全仓 `npm test` 331 绿（15 与 07 既有测试无回归）。
