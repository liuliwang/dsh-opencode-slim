# 04: doctor 主会话链单列一行

**What to build:** doctor 体检覆盖主会话备用链条目的可用性，报告为主会话链单列一行，一次体检即可看到链条目可用性。

**Blocked by:** 01（备用链核心贯通：config 字段 + 回退器 + waterfall 监听器）

**Status:** done

- [x] doctor 报告含主会话链一行，逐条目可用性结论与专家链条目同款判定（`index.js` doctor `mainChain.entries`：`doctorRouteVerdict` 逐条目，未配置条目报 `unset` 而非假装可用；`typert.js` zod + jsonSchema 双声明同步，required `['persistent','entries','last']`）
- [x] 沿用既有 doctor 测试先例新增断言（`test/typert.test.js`：「doctor grades mainChain entries…」llm 缺失 reason、unset 条目、effort 以 `reasoningEffort` 透传 preflight、空链 `entries: []`；`test/client-interface.test.js`：可用性行逐条目渲染 + dot 着色 + 记录行并存，en 本地化）
- [x] doctor 之外不新增 UI 面（设置页分区沿用票 03，无新卡片）

## Closure note（2026-12-27）

客户端把主会话链拆两行：可用性行（`main-chain`，dot 按最坏条目着色：bad→红、全 unset→灰、否则绿）与记录行（`main-chain-record`，恒灰 dot，语义不变：接管记录的是过去失败不是现在故障）。字典新增 `doctorChainRecordName` / `doctorChainUnset` / `doctorChainEmpty`（zh+en）。门禁 468/468 绿。
