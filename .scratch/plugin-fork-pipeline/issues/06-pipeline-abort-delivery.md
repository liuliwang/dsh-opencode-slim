# 06 · 流水线中断与回传语义

Status: ready-for-human

Type: task

Blocked by: 05

## 完成标准

- [ ] parent signal：未启动阶段不再启动，运行中阶段取消，已完成阶段产出保留。
- [ ] 部分完成通知如实列出「完成 X / 取消 Y / 未启动 Z」，不谎报全量。
- [ ] 阶段失败（stopReason ≠ completed）：依赖它的后续阶段跳过并透传上游失败理由。
- [ ] 降级与丢弃经注入 logger 记录（ticket 18 模式）；同一票顺带给 spawn-mask 逐工具降级补 warning（收口 2026-12-21 残留风险 #2）。
- [ ] activation result reject（capture 失败）不得成为 unhandled rejection（armRuntimeRespawn 同款纪律）。
