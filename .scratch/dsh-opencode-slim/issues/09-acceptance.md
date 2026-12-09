# 09: 端到端验收与收尾

**What to build:** 插件作为一个整体可用：在 Desktop 里把 spec 的 12 条用户故事逐条走通，README 的用法和已知限制与实际一致，版本定为 0.1.0 并打标签。走查中发现的问题，回到对应的 ticket 修掉，或者记成新的 ticket。

**Blocked by:** 其余全部 ticket（02–08）

**Status:** claimed (lead → lead, 2026-12-09；等 code-review 完成后执行：安装 + 重启清单)

- [ ] spec「User Stories」的 12 条在 Desktop 里逐条走通，每条写明操作步骤和结果，记录附在本 ticket 的评论里。
- [ ] 中文和英文界面各完整看一遍设置页：文案齐全、没有漏翻、与宿主页面风格协调。
- [ ] 总开关关闭后，主会话的工具列表和系统提示词里不留任何本插件的痕迹。
- [ ] `npm test` 全绿；`npm install` 之后不需要构建就能安装；插件运行时零依赖。
- [ ] README 完整：功能简介、安装与启用、设置页各列的含义、怎样委派、只读智能体能做什么、已知限制（含依赖 DSH 0.2.2-rc.5 的内部接口）、来源与许可；`GLOSSARY.md` 与实际用词一致。
- [ ] 版本号为 0.1.0，已提交并打标签 `v0.1.0`。
- [ ] 走查中发现的问题已修复，或已记成新的 ticket（`Status: needs-triage`）并在这里列出。

## Comments

- 这张 ticket 以整体验收为主。其中「在真实会话里委派」「看真实界面」需要用户一起看：实现者先把每条用户故事的操作步骤和预期结果列成清单，再请用户确认。
- 需要用户点头的人工验收集中在这里做一次；各 ticket 自带的人工过目（见 spec「Testing Decisions」）仍按 ticket 进行。
- 2026-12-09（fix-review）mid-session master-off 可行性核查结论：**宿主工具 DSL 支持在会话中途移除工具，无需等重启**。证据（只读探查当前安装 `app.asar\dsh`）：`@deepseek-ai/dsh-tools` `lib/index.js:431-444` 的 `register()` 契约明确返回「the exact disposer that unregisters the tool」，且按智能体自身作用域注册；`@deepseek-ai/dsh-scope` `lib/index.js:21-38` 的 `NamedEntries.insert` 撤销是幂等的 `data.delete(name)`，直接作用于活动作用域；`dsh-tools` `lib/index.js:480-497` 的工具解析逐次遍历 `layer.tools.entries()`（无会话启动快照），故移除从智能体下一轮对话生效。宿主已有同类事件面：`loader/volatile-update`（`index.js:174-177` 已订阅它刷新外部工具面板，设置字段为 `.volatile()`）。因此 `delegation.js` 现在订阅该事件做同步：master 关（或所有专家停用）即从存活的 lead 会话摘除 `slim_delegate`，重新打开则原作用域内恢复；不再保留旧的「已建会话保留工具、调用时报错」降级行为，`README` 用法一节已同步更新。
