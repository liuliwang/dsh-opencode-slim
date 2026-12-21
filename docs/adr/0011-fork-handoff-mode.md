# 专家委派新增 fork 交接模式：调用面 inheritContext 参数，fork 强制父级路由

2026-12-20「专家委派优先」开启时主会话遮蔽 `subagent` / `subagent_fork` / `workflow` 三个宿主委派工具（遮蔽扩宽决策），继承上下文交接随之失去宿主第一方载体。宿主事实核查（2026-12-21，锚点为安装包 `@deepseek-ai/dsh-subagent`）：fork 后端（`dsh-subagent-fork-in-process`）不是独立工具，而是 `ctx.subagents` 服务上的一个 provider（默认注册名 `fork`），与插件已在消费的 `spawn` provider 共用同一 `startActivation` 接口（`delegation.js:480-481`）。因此补位是 provider 参数化，不是新传输面；模式选择放调用面（工具参数），不在配置面——设置页零新增、config 零新增字段：

- **orchestrator 工具增加 `inheritContext?: boolean`（默认 false）**：false 走 spawn（独立上下文，现行为逐字不变）；true 走 fork provider（seed = 主会话截至最后一个 turn/end 的已完成轮次一次性快照）。是否带上下文是逐次委派的性质，由主会话按任务自选。
- **fork 强制父级路由**：fork 委派不带 `agentOptions` / `agentPreset` 路由改写——宿主随附 fork 工具族刻意不暴露路由选择，因为路由变化会使继承前缀的 KV 复用失效（fork README「Known limitations」明示），且 manager 拒绝对 `inheritsParentContext=true` 的 provider 送 `agentPreset`。专家模型指派、effort、回退链在该单不生效，receipt 如实说明。
- **fork provider 未注册时如实失败**：该次委派返回错误并指明「fork 后端未挂载」，不静默降级为 spawn——上下文语义静默丢失不可接受。
- **doctor verdict 增加 fork 注册状态**（按需探测即可，无 UI 需要事件同步）；fork 子代理仍走 `agent/created` 钩子挂专家角色提示词与只读掩码（按 childId 匹配，与 provider 无关）。

## Considered Options

- **per-specialist assignment.mode + 设置页模式控件**：拒绝（2026-12-21 评审定稿：不新增 UI 设置）。且设置页对 assignment 的整对象写回会抹掉手改字段，需要额外 merge 面，得不偿失。
- **仅 config 文件可改、无 UI 控件**：拒绝。discoverability 差，同样存在写回覆写隐患。
- **从现有字段派生模式**（如「模型未指派即 fork」）：拒绝。隐式改变现有字段语义，行为不可解释。
- **维持遮蔽不补（原现况）**：拒绝。延续性分析/审查/交接两个场景无承载，用户已明确要求补。
- **fork 模式允许模型指派（服务层 capability 是 true）**：拒绝。KV 前缀复用契约优先；宿主 fork 工具族不暴露路由选择是有意设计。
- **fork 缺失时静默降级 spawn**：拒绝。用户以为子代理带着本会话上下文，实际从零开始，违反诚实呈现。
- **放开对 `subagent_fork` 的遮蔽、继续用宿主工具**：拒绝。部分回退让「专家委派优先」开关语义变成混合体；且宿主 fork 工具不享受插件的只读掩码、回退链与 doctor。

依据：实现见 `delegation.js`（工具 schema 与 `spawnSpecialist` 分支）、`typert.js` doctor 描述；宿主事实 `-fork-in-process/src/index.ts:60-78`、`-fork-in-process/README.md:116-145`、`src/types.ts:144-191`、`lib/index.js:3270`；测试 `test/delegation.test.js`。
