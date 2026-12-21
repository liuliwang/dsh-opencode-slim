# fork 交接模式 + 声明式流水线（spec 草案 v2，待用户过目）

Status: needs-triage

## 背景

2026-12-20 遮蔽扩宽（`subagent` / `subagent_fork` / `workflow`）后，继承上下文交接与多代理编排失去宿主第一方载体。2026-12-21 宿主服务面核查确认：fork 是 `ctx.subagents` 上的 provider（参数化即可达），`SubagentResult.output` 可作阶段链数据源。**v2 修订（2026-12-21 评审）：不新增设置页 UI，fork 模式选择移到 orchestrator 工具调用面参数 `inheritContext`。** 决策记录见：

- `docs/adr/0011-fork-handoff-mode.md` — fork 交接模式（调用面参数 + 强制父级路由 + 如实失败）
- `docs/adr/0012-declarative-pipeline.md` — 声明式委派流水线（阶段表 + 产出注入，不做脚本面）

## Ticket 依赖图

```text
轨 A（fork 交接）：01 工具参数与 fork 分支 → 03 文案；02 doctor 探测（独立）→ 04 测试矩阵（blocked by 01+02）
轨 B（流水线）　：05 runner → 06 中断回传 → 07 测试文档（独立轨）
```

## 待用户确认（过目点）

1. 参数名/形态：`inheritContext?: boolean`（推荐）还是枚举 `context: 'fresh' | 'inherit'`？
2. 是否需要禁用 fork 的总闸（默认不加；要加则复用「专家委派优先」开关 gate 该参数，仍零新 UI）？
3. 流水线工具名：`delegate_pipeline` / `slim_pipeline` / 其他？
4. v1 边界：顺序阶段表（每阶段一专家一任务）；并行扇出靠主会话同时发起多个委派/流水线——接受吗？
5. 阶段产出注入截断默认 8000 字符（超出截断并标注 `[截断]`）——可接受吗？
6. 提交策略：当前 worktree 已带未提交的遮蔽扩宽改动——ADR/票与后续实现新开分支，还是继续在此？
