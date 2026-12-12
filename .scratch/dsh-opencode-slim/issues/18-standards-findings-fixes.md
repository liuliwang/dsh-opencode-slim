# 18: standards review findings 整改（术语口径 / 吞错日志 / 重复代码 / 参数簇）

**What to build:** 落实 ticket 15/16/17 双轴 review 的 standards 轴 4 项判断级 findings（第 5 项被 repo overrides 压制，无需动作）：① glossary「备选模型」口径覆盖运行期重派（按 GLOSSARY.md:3 先改 spec 再同步，含 UI 双语脚注）；② armRuntimeRespawn 失败路径接 `ctx.logger` 记录（不再静默消失）；③ 抽 `routeFallbackReason` helper 消除两处「llm 缺失 + routeFailureReason」重复形状，`buildFallbackNote` 收拢三条 tier-note 模板，消除 client.js `effortTiers` 双算；④ execute 与 armRuntimeRespawn 共享一个 `spawnArgs` delegation-context 对象，消除 7 字段转传。

**Blocked by:** 无（15/16/17 已完成）

**Status:** done (implemented by lead, merged to integration/slim, 349 tests green, 2026-12-12；#4 selectFallback* 镜像被 parity.test.js 刻意固化＝repo overrides 压制，无需动作)

- [x] spec.md 术语表「备选模型」行覆盖两条路径（启动前不可用改用 + 运行期失败重派），先改 spec。
- [x] GLOSSARY.md 对应行与 spec 逐字一致；UI 中文/英文脚注同步新口径；脚注文案测试断言同步。
- [x] armRuntimeRespawn 内层 catch 与外层 result-reject catch 都经注入的 logger 记录（logger 缺省时保持降级兼容）；createDelegateTool 与 attachParentSurface 传递 `agent.ctx.logger`；A 层测试覆盖两条记录路径。
- [x] `routeFallbackReason` 单点消除两处重复；三条 note 由 `buildFallbackNote` 组装且输出与原字符串逐字一致（既有文案断言不变）。
- [x] client.js 备选强度 tiers 只算一次，两处消费（entries 与 label）复用，行为不变。
- [x] `spawnArgs` 对象由 execute 构建一次，spawnSpecialist 与 armRuntimeRespawn 共享，重复字段转传消除。
- [x] 全仓 `npm test` 全绿；合并 integration/slim。

## Comments

- 来源：code-review standards 轴报告（lead 复核确认，2026-12-12）；spec 轴 0 findings。
- 术语新文案以 spec.md「术语」表为准：备选模型 = 指派的模型在启动前不可用时改用的备用模型；委派运行期失败时也按它自动重派一次（见 D 节）；默认「跟随主会话」，即维持现行行为。UI 脚注为界面简写，与 spec H 同步改。
- #2 与 #3 的实现走纯重构（输出逐字不变，既有测试即守卫）；#1 的日志行走 `logger?.warn?.(...)` 可选链，未注入 logger 的调用方（含既有测试）行为不变。
