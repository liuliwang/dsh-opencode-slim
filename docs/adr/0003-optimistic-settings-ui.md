# 设置写入采用乐观更新 + 串行写入链，失败显式回滚不自动重试

模型/推理档下拉每次点选都要等一轮写入 RPC 往返才回显，体感是「点了没反应」；快速连点第二次写入还会带着过期 revision 被版本围栏拒绝，且拒绝是静默的——界面显示着一个服务端从未接受的值。本决定把 UI 时序与写入纪律分离：

- **乐观渲染**：`perform()` 在 `planWrite` 成功后立即用 `applyAction` 的结果派生页面直写 pageStore（同时清除 reload/write 失败提示），不等 RPC 返回。镜像快照（mirror）始终是回滚与对账的事实来源。
- **写入串行链**：真实写入经 `writeChain` 逐个执行；轮到某次写入时按**最新镜像**重新 plan + 版本校验 mutate，而不是用点击那一刻的过期 plan。排队中还有后续写入时，失败的那次跳过中间回滚渲染——后续写入会在自己的回合对账，避免闪一帧中间态。
- **失败显式回滚**：写入失败把界面回滚到镜像值，并置 `writeFailedNotice`（`role=alert`「更改未保存，请重试」，locale key `writeFailed`）。
- **不自动重试**：失败只提示，不悄悄重发。用户对「哪个值最终生效」保持完全知情。

## Considered Options

- **等写入成功再重绘（现况）**：拒绝。每次点选都吃一个 RPC 往返的延迟；连点第二次被版本围栏静默拒绝，UI 与服务端不一致且用户无感。
- **乐观更新 + 失败自动重试**：拒绝。重试可能与并发写入方打架或造成二次提交；显式「请重试」把最终生效权留给用户。
- **乐观更新但不串行（fire-and-forget）**：拒绝。连点会以过期 revision 发出、被版本围栏静默拒绝，UI 显示的值服务端从未接受——正是本次要消灭的不一致。串行链的重 plan 让两次点击都落地。
- **每次失败都渲染回滚帧**：拒绝。排队后续写入时中间回滚帧会被立即覆盖，纯属闪烁；跳过它，由后续写入对账。

依据：实现见 `client.js` `perform()` 与 `writeChain`；测试 `test/model-effort-ui.test.js`「optimistic write paints before the RPC lands」「failed write rolls back and keeps the notice」「queued writes re-plan serially」。
