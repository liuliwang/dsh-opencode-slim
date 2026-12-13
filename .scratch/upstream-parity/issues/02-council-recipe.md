# 02: P2 council 零机制版——路由段共识评审配方

**What to build:** 上游 slim 的 council（关键词触发、插件合成议员子代理聚合意见）在 DSH 面内做不了聚合版（需宿主子代理消息面，未核实），落零机制版：委派说明里教主会话自己当主席——高风险决策时把同一咨询问题并行派给两名以上专家（同一 `oracle` 代号可多次委派形成多席位，或 oracle+explorer 组合），自行综合回复，不采信任何单一专家。不改委派工具机制，不加配置项。

**Blocked by:** None（can start immediately）

**Status:** done (implemented by lead together with ticket 01, 2026-12-13；npm run check 383/383 green)

- [x] `specialists.js` `buildRoutingText` 共用段新增一行共识配方（英文，与现有段风格一致）：Consensus review 提示——高风险决策可把同一咨询问题并行派给多名专家，主会话自行综合；点破 no specialist can dispatch another。
- [x] 该行位于验收纪律行（票 01）之后；三档（conservative/balanced/aggressive）都包含。
- [x] A 层测试：三档路由段均含共识配方关键短语；段落长度断言按票 01 更新后的阈值仍绿（实测 1920 chars ≈ 420 token）。
- [x] 主 spec「G. 委派说明」节补一行说明（零机制共识配方属共用段），并在「Out of Scope」的 council 行加指针：聚合版仍不做，原因见 upstream-parity spec 决策 3。
- [x] `npm run check` 全绿。

## Comments

- 依据：评审报告 §1 差异 23-27（council 全家桶未移植）与上游快照 `docs/research/upstream/src__agents__orchestrator.ts` 的 council 注入机制（读后判：聚合依赖插件在子代理回合内注入文本的面，DSH 侧对应物未核实）；spec 共同设计决策 3。
- 实现修订（2026-12-13）：配方行不点名具体专家（「两次 oracle 委派」这类静态例子会在 oracle 停用时把停用专家泄漏进路由段——测试强约束「disabled specialists stay out of the routing section」）；具体席位组合留给主会话按当次启用的专家自选。
- 聚合版候选设计（未来票，非本票）：宿主若提供「向子代理会话注入系统文本」面，可做插件合成 council agent；先在 docs/host-subagent-activation.md 体系里核实后再立项。
