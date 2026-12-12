# Ticket 20: 16/17/18 实机增量验收

- Status: in-progress
- Owner: lead
- Labels: ready-for-agent
- Created: 2026-12-12
- Branch: slim/20-live-acceptance

## Context

09 号票已闭环（2026-12-11 用户目检 @ad7a01f，273/273），但其后合并的 16（运行期重派）、17（设置页两列）、18（脚注/术语文案）只在 fake host 上验过。repo 教训（CODING_STANDARDS 规则 2，R7b 事故）：fake host 测不出来的必须实机冒烟。本票按 `probe-recipe.md` 配方对三张票做增量验收，不 reopen 09。

## 验收范围

| 功能 | 实机验证方式 | 归属 |
| --- | --- | --- |
| 16 运行期重派 | 探针：委派 spawn→armed→settle stopReason 链路（completed 静默不重派 = 正常路径不破坏）；error 路径实机难制造（不可路由模型被预检拦截），降级为 A 层测试+源码核实背书，日常使用遇到时回填 | agent 探针 + 用户 |
| 17 设置页两列 | GUI 页面刷新目检（两列下拉、锁定行为） | 用户目检 |
| 18 脚注/术语文案 | GUI 页面刷新目检 | 用户目检 |

## Todo

- [ ] 实机探针：delegation.js 插桩（不进提交）→ set_plugin 热重挂 → schedule_create 自动真会话派委派任务 → 读探针 → 清理插桩
- [ ] 探针结论回填本票 Comments
- [ ] 用户 GUI 目检清单（17/18 文案点）
- [ ] 目检绿后 integration/slim 合 main（一次收 16/17/18/19 四票）

## Comments

- 2026-12-12 lead: 探针遵循 probe-recipe 四步（文件探针/热重挂/自动真会话/读探针+清理）；插桩不 commit。
