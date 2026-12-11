# 13: 外部工具 face 健壮性（manager 状态兜底 + 客户端自愈）

**What to build:** 两项用户裁决的健壮性改造，让「未连接」不再因单点故障冻结。

**A. manager 状态兜底（裁决 b1）**：snapshot 归类升级——服务出现在 `mcpManager.list()` 且 `status.state === 'connected'` 即计入 `connected`，**即使**全局工具注册表里查不到该服务的任何 `mcp__<name>__*` 工具；此时该条目降级为「有服务、无工具明细」（`tools: []` 或带 `toolCount`，取 manager view 提供者）。效果：未来 DSH 若改为按会话注入工具（注册表看不到），面板仍显示服务已连接，只读判定按「无明细 = 无法判定」走既有 `serviceReadOnlyness` undetermined 路径。同步补 b2 兜底文案：快照为空但 manager 显示有连接服务时（理论上 b1 后不再发生，防御性保留）提示「服务已连接但工具清单暂不可读」。

**B. 客户端自愈（裁决 c1）**：client.js 的 watch 订阅断开后进入重拉循环：每 30s 自动重拉一次 snapshot + 设置页获得焦点时立即重拉；连续 3 次失败把三行显示为「未连接（连接异常）」。**fatal 只是状态标签，周期重拉不停**——后续任一次成功即复位并重建实时订阅（长故障恢复后页面可自行恢复；手动刷新或焦点事件会立即重拉并重置计数）。

**Blocked by:** 05（外部工具勾选列表，done）

**Status:** done（2026-12-11）

- [x] A：`buildServiceSnapshot` 按上述规则归类；connected 条目允许无工具明细；failures 语义不变（仅 terminal/blocked）。
- [x] A：typert.js snapshot result schema 放行「无明细」条目（strict codec 更新 + codec 往返测试）。
- [x] A：客户端纯函数（`usableServiceNames`/`serviceRows`/`serviceReadOnlyness`）对无明细条目返回「可用但无法判定」；picker 行按现有「没有可用工具」置灰口径渲染（不可勾，除非有 policy）。
- [x] B：client.js 重拉循环（30s 间隔 + 焦点触发 + 3 次失败转异常态、周期重拉不停 + 成功复位）；卸载时清理定时器与监听。
- [x] 「未连接（连接异常）」文案 zh/en 进词典与测试。
- [x] 纯函数测试 + client 行为测试（fake host：断流 → 3 次失败 → 熔断文案；第 2 次成功 → 恢复）；`npm test` 全绿。

## Comments

- 来源：2026-12-11 grilling，用户三选一裁决 b1（manager 状态兜底，含 b2 告警兜底）与 c1（30s 周期重拉 + 焦点重拉 + 3 次熔断）。
- 设计依据：现状算法（`buildServiceSnapshot`）只认注册表工具，manager 状态被无视；watch 断流后客户端永久冻结在未连接态（05 第四轮实证）。
- 实施顺序建议：先 A（宿主半 + 纯函数 + schema），后 B（客户端循环），两段分别全绿后再合验。
- **根因更正（实施中）**：05 第四轮看到的「未连接」真因是宿主半服务构造抛错（`TypertRemoteService` base 缺 `toJSON` → cordis 远端分派按位置参丢 method，宿主重抛 RPC error），已随 13-A 一并修复（commit 189e17f）；本 ticket 的 A/B 是其上的防御层，不是该故障的修复本体。
- A 落地口径：manager view 里 connected 但注册表无工具的服务 → `tools: []`（no-detail）；客户端 `serviceReadOnlyness` 判 `undetermined`、`usableServiceNames` 仍计入可用（not-connected 只在完全无连接时出现）；picker 行「未判定」badge + 复用既有置灰。schema（typert.js）本就接受空数组，仅补往返测试与 dispatch 直测。
- B 落地口径：boot 订阅失败连续 3 次（strike 计数，成功即复位）→ store 置 `{status:'error', fatal:true}`，三行「未连接（连接异常）」；之后 30s 周期重拉 + 设置页 focus/visibilitychange→visible 重拉，任一 snapshot 成功即 heal 并重建订阅。unload 清理 timer/listener。测试：client-interface.test.js 断流→熔断→heal 全链（含 hidden 时焦点重拉 no-op）。
- **13-C 追加硬化（2026-12-20 晚，用户实测截图触发）**：用户重启桌面后插件页仍朴素「未连接」且手动刷新无反应 → 定位 boot 链三个静默缺口：①`ctx.remote.$mount` 被拒；②`ctx.inject(['remote.opencodeSlim'], cb)` 永不落定（`remoteFace` 恒 null）；③snapshot/watch promise 挂起。三者均不触发 strike，页面冻结且 `remoteFace === null` guard 吞掉所有重试路径。修复：`armServiceBootWatchdog`（15s 内 boot 未落定 → strike + 进重试环；mount 入口 re-arm）；`scheduleServiceRetry`/`recoverServices`/`resetServices` 在 `remoteFace === null` 时重走完整挂载链（不再静默 no-op）；`withRpcTimeout`（RPC 20s 超时防挂起，迟到 resolve 由 generation guard 退役）；`$mount` 拒绝分支显式 strike。顺带把指引卡（ticket 12）收窄为仅 ready 且零连接时显示（失败态不出「去配置服务」卡）。测试：既有 13-B wiring 算术更新（boot=1 strike，watchdog 15s + retry 30s 使 fatal 提前一轮）+ 新增静默 boot 测试（inject 永不落定 → watchdog×3 记账并三次重挂 → fatal → 迟到的 inject 落定 heal；heal 流须先交付 payload——快照半会被 watch 的 generation 退役）。
- **13-D 原因码（2026-12-20 晚，用户 fatal 截图确认硬化生效后）**：用户页现显「未连接（连接异常）」→ boot 仍持续失败，但标签无法区分败因。`noteServiceFailure(reason)` 记账：watchdog 在 `remoteFace === null` 时记 `mount`（挂载/inject 未落定），其余（snapshot/watch 拒绝、流结束、RPC 超时）记 `rpc`；fatal store 带 `reason`，derive 经 `fatalNotConnectedLabel` 输出「未连接（连接异常·挂载未就绪）」/「未连接（连接异常·服务未响应）」，无 reason 保持原文案（ui 测试 fixture 兼容）。zh/en 词典 + t() 透传齐备；wiring 测试断言更新为对应后缀（839 rpc / 939 mount）。
- **13-E 根因收口（2026-12-11 晚，live 验证）**：13-C/13-D 后用户重启仍见「连接异常·挂载未就绪」→ CDP 探针在真实页面抓 console，得到唯一拒绝原因：`\ rejected: client api: generated Remote opencodeSlim/vision field "providers" has no strict codec`。根因=页面交给 `\` 的 wire 声明（client.js `externalToolsInfo`）里 vision 参数仍是 `src-json` pass-through，而 gateway `validateContribution → requireStrictInputs` 对业务参数只收 `mode:'strict'`；contribution 不挂载 → inject 永不落定 → watchdog 记 `mount`。修复：vision 参数改为 canonical 双 codec（`codec` + `strictCodec`，各带 `create` zod 工厂 + `jsonSchema`，与宿主 `createTypertRemoteInfo(spec, zod)` 生成物同形）。诱因：ticket 10 引入 vision 查询时用了 `src-json`。回归网：`test/external-tools-wire.test.js` 直接跑宿主真实 `TypertRegistry.remotes.register`，断言 vision 参数双 codec strict + create 工厂。实测：页面设置页已渲染「已选 4 个 / 全部」行（此前 未连接）。
- **2026-12-11 code review 收口**：①13-B 原文「3 次失败后停止自动重拉」与实现不一致（fatal 后仍 30s 周期重拉、成功即复位）；按实现口径采纳为正式设计（持续重拉自愈优于永久熔断），ticket B 段文字已同步；②#12 卡片「属宿主行为、与本插件无关」归因与 13-E 根因矛盾，已改中性文案（见 ticket 12）；③同轮 review 的可选整洁项（codec 字面量去重、withRpcTimeout 定时器清理）记于 review 报告，未改代码。
