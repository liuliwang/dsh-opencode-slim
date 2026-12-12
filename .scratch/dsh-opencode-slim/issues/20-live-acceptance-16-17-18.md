# Ticket 20: 16/17/18 实机增量验收

- Status: done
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

- [x] 实机探针：delegation.js 插桩（不进提交）→ set_plugin 热重挂 → schedule_create 自动真会话派委派任务 → 读探针 → 清理插桩
- [x] 探针结论回填本票 Comments
- [x] 用户 GUI 目检清单（17/18 文案点）
- [x] 目检绿后 integration/slim 合 main（一次收 16/17/18/19 四票）

## Comments

- 2026-12-12 lead: 探针遵循 probe-recipe 四步（文件探针/热重挂/自动真会话/读探针+清理）；插桩不 commit。
- 2026-12-12 lead: **实机探针通过**。方法：delegation.js 临时插桩 5 探针点（delegate:spawn / respawn:armed / respawn:settle / respawn:dispatch）→ set_plugin 两段热重挂 → schedule_create new_once 自动开真会话，lead 经 slim_delegate 派 explorer 读 package.json。探针输出（%TEMP%\opencode-slim-probe.log）：
  - `delegate:spawn` explorer，agentOptions 正确携带 per-call 路由（provider zai-coding-cn / glm-5.3-flash / effort max）——票 07/15 路由读数在真宿主生效；
  - `respawn:armed {hasSettle:true}`——票 16 watcher 挂上 activation result，且宿主确实返回可 await 的 `SubagentActivation.result`（源码核实的接口形状获实机首次实证）；
  - `respawn:settle {stopReason:"completed"}`（约 30s 后）且无 `respawn:dispatch` 行——completed 静默不重派，正常委派路径不被票 16 破坏。
  - error 路径实机未制造（不可路由模型被预检拦截，运行期失败需真实服务端中途拒绝）：按计划降级为 A 层 5 测试 + 源码核实背书，日常使用遇到重派时回填本票。插桩已删、调度已删、插件经再次热重挂回到干净代码。新会话 session-51de30b7 为探针会话，可忽略。
- 2026-12-12 lead: **GUI 目检清单**（用户刷新 DSH 页面后逐项看，设置入口 → OpenCode Slim）：
  1. 票 17：专家设置区为两列下拉布局；锁定「当前会话使用中」的专家行仍不可改但可见模型文案；
  2. 票 18：设置页脚注出现新文案（含 vision caveat 与「检查现状再继续」语义的表述见票 16/18 票面引用文案）；术语行显示「侦察」等中文专家名（不再出现 explorer/oracle 英文裸名）；
  3. 切换任一专家模型下拉，保存后刷新页面，选择被保留。
- 2026-12-12 lead: 用户 GUI 目检完成，三点全绿。验收闭环：探针（e2db83f）+ 目检 → merge 318d16f 进 integration/slim → Status 置 done → integration/slim 整体合 main（16/17/18/19/20 五票一次上去）。

