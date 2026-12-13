# 05: P1 备选链有序化——单槽改有序列表（≤3），运行期沿链续派

**What to build:** 现状是 ADR 0001 定的单槽备选（spawn 前三级链 + 运行期错误终局重派一次）。深化为有序备选列表：指派新增 `fallbacks`（至多 3 条，每条 {provider, model, effort}），spawn 前沿「指派 → fallbacks[0..n] → 跟随主会话」取第一个预检通过者；运行期失败沿未用过的后续条目续派，每个委派的重派总数 ≤ 列表长度；每个重派子代理同样挂错误终局监听形成链式。旧配置（`fallbackModel`/`fallbackEffort` 单槽）读取即迁移为列表第 0 条，存储字段一次写后自然收敛。附 ADR 0008 记录深化决策。

**Blocked by:** None（建议在票 03 合入后开工；两票都动 AssignmentSchema）

**Status:** done (implemented by lead in worktree feat-opencode-slim-review-report, 2026-12-14；commits b4b6605 + 728169b；npm run check 400/400 green)

- [x] `config.js`：指派增 `fallbacks: []`（MAX_FALLBACKS=3）；`normalizeAssignment` 迁移规则——`fallbacks` 缺失/非法且 `fallbackModel` 为具体指派 → 迁为 `[{provider, model, effort: fallbackEffort}]`；`fallbackModel === 'inherit'` → `[]`；条目逐项修复（provider/model 须非空 string、effort 修复规则同 normalizeAssignment、超 3 条截断）；`defaultAssignment` 增 `fallbacks: []`；`applyAction` 增 `addFallback`（≤3 时追加 `{provider:'', model:'', effort:'default'}`）、`removeFallback`（index）、`selectFallbackModel(index, …)` / `selectFallbackEffort(index, …)`（原单槽动作改造为带 index；index 越界拒绝）；旧 `fallbackModel`/`fallbackEffort` 字段不再由动作写入（历史值留给迁移逻辑）。`client.js` 镜像逐字同步。（af611f6 → b4b6605；parity + config 纯层测试锁步）
- [x] `index.js` `AssignmentSchema`：`fallbacks: z.array(z.object({provider: z.string(), model: z.string(), effort: z.string().default('default')})).max(3).default([])`；旧单槽字段从 schema 移除（宿主半 normalizeConfig 兜住历史值迁移，host-half.test.js 同步）。
- [x] `delegation.js`：`assignmentFallbackOptions` 改为 `assignmentFallbackChain`（concrete 条目 → 有序数组 {provider, model, reasoningEffort?}；primary inherit → []）；execute 链路 generalize：候选序列 = [primary, ...fallbacks]，`resolveSpawnRoute` 逐个预检取首个通过者（failures 逐级收集）；`buildFallbackNote` 扩展为 N 级变体（单条失败措辞逐字节保留旧文案；多条紧凑列表）；`pendingChildren` 增 `routeIndex` → **实现偏差：改由 `spawnArgs.nextRouteIndex` 携带链位**（agent/created 消费者不需要链位，pendingChildren 保持原形状；偏差见 Comments）；`armRuntimeRespawn` 改链式——spawn 用了第 i 条，错误终局后沿 max(i+1,1)..n 逐条预检并重派，重派子代理再挂同一 watcher（signal abort / 列表耗尽 / 预检全败即止；primary 在运行期失败后永不被重试）；重派任务的 RESPAWN_NOTE 保持现状。
- [x] A 层测试：迁移（单槽→列表、inherit→[]、非法修复、截断——test/config.test.js「ticket 05」块）；N 级链各分支（0/1/多条、中途通过、全败跟随主会话、llm 缺失——test/delegation.test.js ticket-05 块）；运行期链式重派（第 1 条失败→第 2 条；列表耗尽不再派；重派后再次失败继续沿链；abort 即止——delegation.test.js 链式四测 + 单条链耗尽改名后的 ticket-16 测）。
- [x] B 层测试：备选子行改造为「备选模型链面板（逐条行 + 添加按钮 ≤3 + 每行移除）」；添加/移除/模型与强度下拉按 index 写入（test/fallback-settings-ui.test.js 全面重写：T1 红字、T2 五面板、T3 共享列表、T4 锁注记、T5 双语、T8 ≤3 截断、T10 wiredPlugin 四动作、T13 add/remove 回写）；zh/en 文案（`fallbackChainColumn` / `fallbackAdd` / `fallbackRemove`）；parity 绿。
- [x] `docs/adr/0008-fallback-chain-list.md`：记录单槽→有序列表的深化（动机=上游 ForegroundFallbackManager maxRetries 3 的综述级对齐 + 用户访谈 2026-12-13 全选；备选仍 ≤3 防配置爆炸；`docs/adr/0001-fallback-model-chain.md` 头部加一行 "Partially superseded by ADR 0008 (fallback list, 2026-12)"）。
- [x] 主 spec「B. 配置」「D. 委派工具」同步列表语义（另同步术语表「备选模型链」、User Story 13、H 节备选面板）；`npm run check` 全绿（400/400，提交前门禁再跑一次）。

## Comments

- 依据：上游 `docs/research/reference-repo.md` §2（model 可为数组 → `_modelArray` + ForegroundFallbackManager：enabled true / maxRetries 3 / retryDelayMs 500）与 §7 must-port 清单（数组 fallback 在列）；评审报告 §1 差异 12；spec 共同设计决策 2。
- 运行期续派沿用 ADR 0001 的既有语义：宿主不支持中途换模型，重派=全新子代理+半成品提示；链式化只是把「至多一次」放宽为「至多列表长度」。
- retryDelayMs（上游 500ms）不移植：DSH 侧重派由错误终局事件驱动，无轮询场景。
- 2026-12-14（lead）：实现偏差一条——`routeIndex` 未进 `pendingChildren`，改由 `spawnArgs.nextRouteIndex` 携带（`execute` 写入「所跑路由 +1」，watcher 从该位起沿 fresh 重建的候选表续走；`pendingChildren` 的消费者 `agent/created` 不需要链位，保持原形状）。parent 路由 spawn（spawn 时链已全败）设为耗尽态 `candidates.length`，运行期不再续派——比原「至多一次」更严，符合「沿未用过的条目续派」的字面语义。
- 2026-12-14（lead）：纯层 + UI 已随 b4b6605 落地；delegation.js 链式预检/续派 + 新增四测与单条链改名后 400/400 绿（`npm test`）。待 `npm run check` 门禁后提交。
- 2026-12-14（lead）：提交完成——纯层/UI 为 b4b6605，delegation.js 链式预检/续派与 ADR 0008 为 728169b；`npm run check` 400/400。测试教训留档：parity.test.js 对 vm-realm 产物用 assert.deepEqual 会因跨 realm 原型而失败（打印相同仍 strict 失败），一律用套件的 `same()`（JSON 序列化比较）。
