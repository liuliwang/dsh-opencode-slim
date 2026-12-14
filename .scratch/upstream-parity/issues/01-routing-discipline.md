# 01: P0 编排纪律——验收纪律行、验证归属、激活文案、兜底注记

**What to build:** 把评审报告 §2 的编排缺口落进委派说明与设置文案：G1（上游 orchestrator 的验收纪律：完成回执是主张而非证据，先核实物证再采信，修复走同一专家而不是另起炉灶）进入 `buildRoutingText` 三档共用段；任务写法句补「验证归属」（who runs which checks）；G3（激活条件「至少启用一名专家」）补进 client.js 总开关描述文案；G4（specialistsFirst=false 时兜底注记：subagent_fork / workflow 的一行说明）。全部为共用段文本，不动 ADR 0005 的三档分层（倾向段仍只由档位控制）。

**Blocked by:** None（can start immediately）

**Status:** done (implemented by lead in worktree feat-opencode-slim-review-report, 2026-12-13；npm run check 383/383 green)

- [x] `specialists.js` `buildRoutingText`（现 245 行起）共用段新增验收纪律行：完成回执视为 claims——信任前自己核验被改动的产物；修复/返工发给同一专家，不再新开委派。文案自拟英文，风格与现有段一致。
- [x] 任务写法句扩为：goal, scope, relevant paths, what to return, **and who runs which checks**。
- [x] `specialistsFirst === false` 时共用段末尾新增一行兜底注记：generic `subagent` 工具可用（开放式委派），`subagent_fork` 与 `workflow` 覆盖继承本会话与脚本扇出；`true` 时维持现有末尾行不变。
- [x] `client.js` zh 词典 `masterDescription`（1142 行附近）由「关掉后全部停用，设置保留。」扩为「关掉后全部停用，设置保留。至少启用一名专家才会生效。」；en 词典同步等义文案。
- [x] A 层测试：路由段包含验收纪律行与验证归属短语（三档都含）；specialistsFirst=false 时含兜底注记行、true 时不含；现有长度/结构断言按新文本更新（实测 1920 chars ≈ 420 token，阈值设 2000）。
- [x] 全仓 grep 旧文案「关掉后全部停用，设置保留。」的测试断言并同步更新；`npm run check` 全绿（383/383，+1 新测试）。

## Comments

- 依据：评审报告 §2 G1/G3/G4；上游 `docs/research/upstream/src__agents__orchestrator.ts:58-64`（Workflow 验收纪律三条）；spec 共同设计决策 5（新增文本全进三档共用段）。
- G2（叶子语义）不在本票：委派工具 description 已写明 specialist runs in a fresh context and reports back，评审已判够用。
- 实现记录（lead，2026-12-13）：`specialists.js` buildRoutingText 写法句加 who runs which checks；Results 段后追两行共用文本（验收纪律 + 共识配方，见票 02）；specialistsFirst=false 分支加 generic-tool 注记（true 分支原文不动）。`client.js` zh `masterDescription` 加「至少启用一名专家才会生效。」、en 加 "Delegation needs at least one enabled agent."（/全部/g 计数断言不受影响，仍为 6）。测试：三档断言扩为含 who runs which checks / Treat completion notices as claims / Consensus review；新增 G4 翻转测试；长度阈值 1400→2000 chars。
