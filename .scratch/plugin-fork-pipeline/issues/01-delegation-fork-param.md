# 01 · delegation.js：orchestrator 增加 inheritContext 参数与 fork 分支

Status: ready-for-human

Type: task

Blocked by: —

## 目标

orchestrator 工具 schema 增加 `inheritContext?: boolean`（默认 false）；true 时该次委派走 fork provider。

## 事实锚点

- `spawnSpecialist` 于 `delegation.js:480-481` 调 `subagents.startActivation({ provider, … })`；provider 现写死 `'spawn'`（`delegation.js:96`）。
- fork capabilities `{agentOptions: true, agentPreset: false, outputSchema: true, depthLimit: true}`（`-fork-in-process/src/index.ts:60-66`）；manager 拒绝对 `inheritsParentContext` provider 送 `agentPreset`（`lib/index.js:3270`）。
- KV 复用契约与决策依据：`docs/adr/0011-fork-handoff-mode.md`。

## 完成标准

- [ ] inheritContext 缺省/false：执行路径与现行为逐字等价（既有测试零改动通过）。
- [ ] true：`startActivation` 用 fork provider、不带 `agentOptions` / `agentPreset`；receipt 说明「fork = 父级路由，专家模型指派/回退链本单不生效」。
- [ ] fork provider 未注册：如实失败并透传宿主错误，不静默降级 spawn。
- [ ] ticket-16 看门器对 fork 委派不武装回退链重派（fork 无链），语义有测试。
