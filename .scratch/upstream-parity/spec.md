# Spec：upstream-parity —— dsh-opencode-slim 的上游对齐优化（六项）

**Status:** done (六票全部落地 by lead in worktree feat-opencode-slim-review-report, 2026-12-13 → 2026-12-14)
**Date:** 2026-12-13
**Source:** 评审报告 `.scratch/dsh-opencode-slim/review-vs-upstream-orchestration.md`（vs `alvinunreal/oh-my-opencode-slim` @3cdd726）+ 用户访谈确认（2026-12-13，六项全选落地）
**Scope decision:** 主干 spec（`.scratch/dsh-opencode-slim/spec.md`）Out of Scope 中「council/议员」「温度」等行由本 spec 显式推翻的部分仅限本 spec 圈定的六项；其余 Out of Scope 不变。

## Problem Statement

评审报告 §2 给出四个编排缺口（G1 验收纪律未移植、G2 叶子语义未点破、G3 激活条件文案缺失、G4 兜底注记不完整），§1 给出若干上游有而本仓无、且在 DSH 插件面内可实现的能力差（每专家 prompt 定制、doctor 自检、多级备选、共识评审）。用户要求按 P0→P3 全部落地。

## 六项（对应 tickets）

| # | 项 | 类型 | ticket |
|---|---|---|---|
| 1 | P0 编排纪律：G1 验收纪律 + 验证归属写法 + G3 激活文案 + G4 兜底注记 | 提示词/文案 | `issues/01-routing-discipline.md` |
| 2 | P2 council 零机制版：路由段共识评审配方 | 提示词 | `issues/02-council-recipe.md` |
| 3 | P1 每专家 prompt 定制（`promptAppend` 单轨 append） | 配置+UI+委派 | `issues/03-prompt-append.md` |
| 4 | P1 备选链有序化（单槽 → 有序列表 ≤3，含运行期沿链重派） | 配置+UI+委派 | `issues/05-fallback-chain-list.md` |
| 5 | P1 一键自检 doctor（宿主半新端点 + 设置页自检按钮） | 宿主面+UI | `issues/04-doctor-selfcheck.md` |
| 6 | P3 README 宿主限制说明（不可移植项与宿主依赖写进已知限制） | 文档 | `issues/06-readme-host-limits.md` |

实现顺序：01 → 02 → 03 → 05 → 04 → 06（04 依赖 05 的备选链形状；03 与 05 都动 AssignmentSchema，串行避免冲突；06 依赖 01/02 的最终文案）。

## 共同设计决策

1. **定制面单轨**：每专家只做「出厂 prompt + 追加段」一个定制点（`promptAppend`），不做 inline/文件双轨——DSH 无 `<agent>.md` 约定，上游三轨简化为 append 一轨已覆盖核心场景。
2. **备选链上限 3**：有序列表至多 3 条（上游 ForegroundFallbackManager `maxRetries: 3` 对齐，综述级）；每条含模型+强度；spawn 前沿表预检取第一个通过者，运行期失败沿表续派，每个委派重派总数 ≤ 列表长度。
3. **council 不做聚合 agent**：零机制版靠主会话并行派多席位（不同模型 = 同一 `oracle` 代号多次委派或 oracle+explorer 组合）并自行综合；聚合版（插件合成子代理）依赖宿主子代理消息面，未核实前不做，写进 README 已知限制。
4. **doctor 宿主半出数、客户端半出界面**：新增 typert 端点一次性返回 faces 状态与每启用专家的 primary/fallback 预检结论；客户端一键调用渲染，不做后台轮询。
5. **不动 ADR 0005 的分层原则**：新增路由段文本全部进三档共用段（职责清单/写法/等待/兜底/验收/共识），倾向段仍只由档位控制。
6. **parity 纪律**：凡动 `config.js` 纯层，`client.js` 内逐字镜像同步（`test/parity.test.js` 守住）；`client.js` 是手写 classic script（无 import/export），新增 UI 控件走插件自绘控件模式（spec H 的控件自写约束）。
7. **测试分层不变**：A 层 fake-host（宿主半）+ B 层 happy-dom（面板）+ 纯函数单测；每个 ticket `npm run check` 全绿为完成底线。

## Acceptance（整体）

- [x] 六张票全部 done（01 af611f6 · 02 随 01 · 03 随 01 系列 · 05 b4b6605 + 728169b · 04 62f1898 · 06 25993da）；`npm run check` 全绿（最终 410/410）。
- [x] 双语 README 标题结构一致（repo-hygiene 双语结构测试绿）。
- [x] 路由段新增文本后 ≤ ~420 token（实测 1920 chars；原目标 ~300 在六项全量落地后收紧不现实，访谈确认接受）。
- [x] 旧配置（无 `promptAppend`、单槽 `fallbackModel`）读取即归一化为新形状，存储不丢字段（config.test.js 迁移测试）。

## As-built 备注

- 票 05 实现偏差：重派链位由 `spawnArgs.nextRouteIndex` 携带而非进 `pendingChildren`；parent 路由 spawn 设为耗尽态，运行期不再续派（比原「至多一次」更严）。
- 票 04 as-built：指引行逐坏项各一条；en 分隔符收进词典 `doctorJoin`；空闲态结果区为空的 role="status" live region（既有 status-region 计数断言 +1）。
- 票 03 as-built：caption 用「补充说明」；显式保存按钮（受控 textarea 的合成 input 事件在本测试 harness 不触发 React onChange）。
- 票 03 closure（2026-12-15）：promptAppend 全链已被 ADR 0009 整体移除，共同设计决策 1「定制面单轨」随之作废；本 spec 六项的其余五项不受影响，现状见 docs/adr/0009-remove-prompt-append.md。
