# 05: P1 备选链有序化——单槽改有序列表（≤3），运行期沿链续派

**What to build:** 现状是 ADR 0001 定的单槽备选（spawn 前三级链 + 运行期错误终局重派一次）。深化为有序备选列表：指派新增 `fallbacks`（至多 3 条，每条 {provider, model, effort}），spawn 前沿「指派 → fallbacks[0..n] → 跟随主会话」取第一个预检通过者；运行期失败沿未用过的后续条目续派，每个委派的重派总数 ≤ 列表长度；每个重派子代理同样挂错误终局监听形成链式。旧配置（`fallbackModel`/`fallbackEffort` 单槽）读取即迁移为列表第 0 条，存储字段一次写后自然收敛。附 ADR 0008 记录深化决策。

**Blocked by:** None（建议在票 03 合入后开工；两票都动 AssignmentSchema）

**Status:** ready-for-agent

- [ ] `config.js`：指派增 `fallbacks: []`（MAX_FALLBACKS=3）；`normalizeAssignment` 迁移规则——`fallbacks` 缺失/非法且 `fallbackModel` 为具体指派 → 迁为 `[{provider, model, effort: fallbackEffort}]`；`fallbackModel === 'inherit'` → `[]`；条目逐项修复（provider/model 须非空 string、effort 修复规则同 normalizeAssignment、超 3 条截断）；`defaultAssignment` 增 `fallbacks: []`；`applyAction` 增 `addFallback`（≤3 时追加 `{provider:'', model:'', effort:'default'}`）、`removeFallback`（index）、`selectFallbackModel(index, …)` / `selectFallbackEffort(index, …)`（原单槽动作改造为带 index；index 越界拒绝）；旧 `fallbackModel`/`fallbackEffort` 字段不再由动作写入（历史值留给迁移逻辑）。`client.js` 镜像逐字同步。
- [ ] `index.js` `AssignmentSchema`：`fallbacks: z.array(z.object({provider: z.string(), model: z.string(), effort: z.string().default('default')})).max(3).default([])`；移除或保留旧字段按宿主 schema 兼容性决定（保留不写亦可，注释标 deprecated）。
- [ ] `delegation.js`：`assignmentFallbackOptions` 改返回数组（concrete 条目 → {provider, model, reasoningEffort?}；primary inherit 或空列表 → []）；execute 链路 generalize：候选序列 = [primary, ...fallbacks]，逐个 `preflightChildRoute`，取首个通过者（reason 逐级收集）；`buildFallbackNote` 扩展为 N 级变体（用的哪条 + 失败条目原因紧凑列出；全败 → 跟随主会话）；`pendingChildren` 增 `routeIndex`；`armRuntimeRespawn` 改链式——spawn 用了第 i 条，错误终局后沿 i+1..n 逐条预检并重派，重派子代理再挂同一 watcher（signal abort / 列表耗尽 / 预检全败即止）；重派任务的 RESPAWN_NOTE 保持现状。
- [ ] A 层测试：迁移（单槽→列表、inherit→[]、非法修复、截断）；N 级链各分支（0/1/多条、中途通过、全败跟随主会话、llm 缺失）；运行期链式重派（第 1 条失败→第 2 条；列表耗尽不再派；重派后再次失败继续沿链；abort 即止）。
- [ ] B 层测试：备选子行改造为「第 1 条备选（沿用现两列）+ 添加备选按钮（≤3）+ 每行移除」；添加/移除/模型与强度下拉按 index 写入；zh/en 文案（`addFallback` / `removeFallback`）；parity 绿。
- [ ] `docs/adr/0008-fallback-chain-list.md`：记录单槽→有序列表的深化（动机=上游 ForegroundFallbackManager maxRetries 3 的综述级对齐 + 用户访谈 2026-12-13 全选；备选仍 ≤3 防配置爆炸；`docs/adr/0001-fallback-model-chain.md` 头部加一行 "Partially superseded by ADR 0008 (fallback list, 2026-12)"）。
- [ ] 主 spec「B. 配置」「D. 委派工具」同步列表语义；`npm run check` 全绿。

## Comments

- 依据：上游 `docs/research/reference-repo.md` §2（model 可为数组 → `_modelArray` + ForegroundFallbackManager：enabled true / maxRetries 3 / retryDelayMs 500）与 §7 must-port 清单（数组 fallback 在列）；评审报告 §1 差异 12；spec 共同设计决策 2。
- 运行期续派沿用 ADR 0001 的既有语义：宿主不支持中途换模型，重派=全新子代理+半成品提示；链式化只是把「至多一次」放宽为「至多列表长度」。
- retryDelayMs（上游 500ms）不移植：DSH 侧重派由错误终局事件驱动，无轮询场景。
