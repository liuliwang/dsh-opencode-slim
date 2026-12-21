# 编排补位走声明式委派流水线，不做脚本面

`workflow` 被遮蔽后，多代理编排失去宿主第一方承载。插件已具备的管道件：`subagents.startActivation`（spawn provider）、`SubagentResult.output` 携带子代理最终产出（宿主 `types.ts:260-267`：最后一条非空 assistant 消息）、`armRuntimeRespawn` 已示范的 detach promise 结果消费（`delegation.js:557`）、并行委派互不阻塞（既有测试）。主会话连续 `orchestrator` 委派已覆盖手动串行；本决策补的是「一次声明、后台自动衔接」的形态：

- **新工具 `delegate_pipeline`（名字待定）**：参数是声明式顺序阶段表 `[{ agent, task }]`，每阶段一个启用专家；不收脚本。
- **数据流 = 产出注入**：阶段 N 的 `output` 文本化（超出上限截断并标注）注入阶段 N+1 的 task 开头；阶段间无模型综合——插件没有 chat 面，复制产出即全部语义。
- **detach promise 运行**：工具调用立即返回回执（流水线 id + 阶段计划），阶段完成经现有 completion notice 通道回主会话；不做阻塞式工具调用（宿主工具超时与长编排冲突）。
- **中断语义**：parent signal 传播——未启动阶段不再启动、运行中阶段取消、已完成阶段产出保留；部分完成如实通知（完成 X / 取消 Y / 未启动 Z），阶段失败时依赖它的后续阶段跳过并透传理由。
- **明确不做**：JS 脚本钩子（宿主 workflow 的 pipeline/parallel/schema/phase 执行面）、阶段间模型综合改写、结构化 schema 编排（每阶段 `outputSchema` 留待后续票评估）。

## Considered Options

- **不补，让用户关开关用宿主 workflow**：拒绝。开关纪律与系统能力二选一不可接受，用户已拍板补第一方等价物。
- **收脚本（JSON 表达宿主 workflow 的执行语义）**：拒绝。把宿主 workflow 的运行时搬进插件是无限工程；声明式顺序表覆盖主要实用形态（延续性交接链、多专家串行分工），其余用主会话多轮委派或关开关。
- **阻塞式工具调用直到全流水线结束**：拒绝。长编排会撞宿主工具超时；completion notice 通道现成且与专家委派一致。
- **阶段内并行扇出进 v1**：拒绝。串行依赖 + 主会话同时发起多个委派/流水线已能表达扇出；v1 收敛顺序表，阶段内并行留 v2。

依据：实现将见 `delegation.js`（工具定义与 runner）与 `typert.js`（端点注册）；宿主事实 `src/types.ts:260-285`（`SubagentResult.output` / `stopReason`）、`src/types.ts:45`（`delivery: 'parent' | 'caller'`）；测试 `test/delegation.test.js`。
