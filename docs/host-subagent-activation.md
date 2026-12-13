# 宿主子代理激活接口事实（dsh-subagent）

Review 与改动 `delegation.js` 运行期监听/重派逻辑前的事实速查。全部行号级事实提取自安装目录 app.asar 内的宿主源码（提取命令：`node scripts/asar-extract.mjs <app.asar> <path> <dest>`，见 `docs/agents/browser-probes.md`）。**锚点：DSH 0.2.2-rc.5，核实于 2026-12-12（ticket 16，fixer-2）；2026-12-13 于 DSH 0.3.0-rc.1 复核：官方升级指南（rc.5 → v0.3.0-alpha.1 全量 92 份）无 startActivation / stopReason 语义变化，本地源码复核 settle 段序与事件面不变**。宿主升级后行号与语义须重新核实。

## 类型形状

- `startActivation` 返回 `SubagentActivation`（`@deepseek-ai/dsh-subagent` `types.ts:49-66`），带可 await 的 `result: Promise<SubagentResult>`。
- `SubagentResult.stopReason ∈ 'completed' | 'aborted' | 'error' | 'max-tokens' | 'refusal'`（`types.ts:241-255`）。

## Settle 顺序及其含义

Manager 的收尾顺序是 **notifySettlement → lifecycle 事件 → result resolve**（`manager.ts:1104-1141`）。推论：插件在 `result` 上观察到 error 时，宿主**已经完成**错误通知向父会话的注入——插件只需补一次重派，不拦截、不吞通知，也无需订阅 `subagent/end` 事件（07 号票的 handler 集合断言因此保持不变）。

## 错误语义

- `result` 在 capture 失败时会 **reject**：消费端必须降级吞掉，且不得让它成为 unhandled rejection。
- `exec.signal`：正常回合结束**不** abort，仅显式取消才 abort（07 号票 Desktop 实测佐证）。重派沿用同一 signal；signal 已 aborted 时不再复活子代理。

## 本仓的用法

`delegation.js` 的 `armRuntimeRespawn(...)` 在 execute 成功 spawn 后把消费逻辑挂到 `started.result`（detached promise）：error 终局且备选模型可用 → 重派一次（详见 ticket 16 与 ADR `docs/adr/0001-fallback-model-chain.md`）。`test/delegation.test.js` 的 `makeParent` fake registry 返回带 `result`（`Promise.withResolvers`）的 activation，测试经并行 `results` 数组以 `{stopReason:'error'}` 结案子代理。

## 相关宿主事实的其他家底

- `.scratch/dsh-opencode-slim/tmp-fe/dsh__node_modules__@deepseek-ai__dsh-subagent__src__index.ts` 等按路径平铺的宿主源码摘录（ticket 17 设置页期间提取）。
- `docs/research/dsh-buildfree-plugin.md`（R1–R9：插件装载、inject 守卫、typert face 等宿主事实，含本文未覆盖的域流动规则）。
