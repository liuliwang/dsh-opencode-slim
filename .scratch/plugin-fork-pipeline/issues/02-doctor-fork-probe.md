# 02 · doctor：fork 注册状态探测

Status: wontfix

Type: task

Decision (2026-12-21, user-approved defaults): doctor carries no fork line.
The doctor card reports specialist model assignments, which fork children
do not consume (they run on the parent's route), so a fork yes/no adds a
probe with no decision attached to it; the fork backend's own honest
start error (issue 04's pass-through) is the observable. Revisit only if
fork diagnostics are ever needed.

Blocked by: —

## 目标

doctor verdict 增加 fork provider 注册状态，按需探测即可（调用面设计无 UI，不需要 provider-added 事件同步）。

## 事实锚点

- 探测模式可复用 `describeService`（`delegation.js:415-426` 的 spawn=yes/no/throw 探测）。

## 完成标准

- [ ] doctor 输出 fork=yes/no（探测失败降级为 fork=throw:<原因>，不抛出）。
- [ ] 双宿主：0.2.2 无 fork 包时诚实显示未挂载，不误报。
- [ ] `typert.js` doctor 描述同步（sourceLocation 钉点不漂移）。
