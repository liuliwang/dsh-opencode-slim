# 13: 外部工具 face 健壮性（manager 状态兜底 + 客户端自愈）

**What to build:** 两项用户裁决的健壮性改造，让「未连接」不再因单点故障冻结。

**A. manager 状态兜底（裁决 b1）**：snapshot 归类升级——服务出现在 `mcpManager.list()` 且 `status.state === 'connected'` 即计入 `connected`，**即使**全局工具注册表里查不到该服务的任何 `mcp__<name>__*` 工具；此时该条目降级为「有服务、无工具明细」（`tools: []` 或带 `toolCount`，取 manager view 提供者）。效果：未来 DSH 若改为按会话注入工具（注册表看不到），面板仍显示服务已连接，只读判定按「无明细 = 无法判定」走既有 `serviceReadOnlyness` undetermined 路径。同步补 b2 兜底文案：快照为空但 manager 显示有连接服务时（理论上 b1 后不再发生，防御性保留）提示「服务已连接但工具清单暂不可读」。

**B. 客户端自愈（裁决 c1）**：client.js 的 watch 订阅断开后进入重拉循环：每 30s 自动重拉一次 snapshot + 设置页获得焦点时立即重拉；连续 3 次失败才把三行显示为「未连接（连接异常）」并停止自动重拉（等下一次手动刷新或焦点事件重置计数）。重拉成功即恢复实时订阅与正常展示。

**Blocked by:** 05（外部工具勾选列表，done）

**Status:** ready-for-agent（2026-12-11 grilling 裁决：b1 + c1）

- [ ] A：`buildServiceSnapshot` 按上述规则归类；connected 条目允许无工具明细；failures 语义不变（仅 terminal/blocked）。
- [ ] A：typert.js snapshot result schema 放行「无明细」条目（strict codec 更新 + codec 往返测试）。
- [ ] A：客户端纯函数（`usableServiceNames`/`serviceRows`/`serviceReadOnlyness`）对无明细条目返回「可用但无法判定」；picker 行按现有「没有可用工具」置灰口径渲染（不可勾，除非有 policy）。
- [ ] B：client.js 重拉循环（30s 间隔 + 焦点触发 + 3 次失败熔断 + 成功复位）；卸载时清理定时器与监听。
- [ ] 「未连接（连接异常）」文案 zh/en 进词典与测试。
- [ ] 纯函数测试 + client 行为测试（fake host：断流 → 3 次失败 → 熔断文案；第 2 次成功 → 恢复）；`npm test` 全绿。

## Comments

- 来源：2026-12-11 grilling，用户三选一裁决 b1（manager 状态兜底，含 b2 告警兜底）与 c1（30s 周期重拉 + 焦点重拉 + 3 次熔断）。
- 设计依据：现状算法（`buildServiceSnapshot`）只认注册表工具，manager 状态被无视；watch 断流后客户端永久冻结在未连接态（05 第四轮实证）。
- 实施顺序建议：先 A（宿主半 + 纯函数 + schema），后 B（客户端循环），两段分别全绿后再合验。
