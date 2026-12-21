# 05 · delegate_pipeline：工具 schema 与 runner 骨架

Status: ready-for-human

Type: task

Blocked by: —

## 目标

新增插件工具：声明式顺序阶段表，detach promise 运行，阶段产出注入下一阶段任务，工具调用立即返回回执。

## 事实锚点

- `SubagentResult.output` 携带子代理最终产出（宿主 `types.ts:260-267`）；`armRuntimeRespawn` 已示范 await `started.result`（`delegation.js:557`）。
- v1 边界见 ADR 0012：顺序表、每阶段一专家一任务；扇出由主会话同时发起多个委派/流水线表达。

## 完成标准

- [ ] schema：stages 非空且为顺序表、agent 枚举 = 启用专家、task 非空；严格参数 codec 拒绝垃圾输入。
- [ ] 串行数据流：阶段 N output 文本化（超 8000 字符截断并标注 `[截断]`）注入阶段 N+1 task 开头。
- [ ] 回执即时返回流水线 id + 阶段计划；完成经现有 completion notice 通道回主会话。
- [ ] 委派不可用（总开关关/无启用专家/无 spawn provider）时如实拒绝；阶段专家经 reserveChild 走 agent/created 钩子（角色提示词 + 只读掩码不变）。
