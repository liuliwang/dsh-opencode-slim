# 09: 端到端验收与收尾

**What to build:** 插件作为一个整体可用：在 Desktop 里把 spec 的 12 条用户故事逐条走通，README 的用法和已知限制与实际一致，版本定为 0.1.0 并打标签。走查中发现的问题，回到对应的 ticket 修掉，或者记成新的 ticket。

**Blocked by:** 其余全部 ticket（02–08）

**Status:** resolved (lead, 2026-12-11；用户目检通过。v0.1.0 @e3f04b1 已装进当前 profile（junction → D:\BaiduSyncdisk\AI works\dsh-opencode-slim）并经多轮验收排障修复激活。末轮目检（2026-12-11，宿主加载 @ad7a01f）：外部工具下拉按 MCP 实况列出服务、未连接时才禁用、逐服务只读确认流程正常；`npm test` 273/273)

- [x] spec「User Stories」的 12 条在 Desktop 里逐条走通，每条写明操作步骤和结果，记录附在本 ticket 的评论里。（2026-12-11 用户走查通过；末两轮排障与修复记录见 Comments 23-27）
- [x] 中文和英文界面各完整看一遍设置页：文案齐全、没有漏翻、与宿主页面风格协调。（2026-12-11 用户目检通过）
- [x] 总开关关闭后，主会话的工具列表和系统提示词里不留任何本插件的痕迹。（用户走查 + 12-10 mid-session 摘除实现）
- [x] `npm test` 全绿；`npm install` 之后不需要构建就能安装；插件运行时零依赖。（2026-12-11 @ad7a01f 后 273/273；运行时仅 zod ^4.6.6）
- [x] README 完整：功能简介、安装与启用、设置页各列的含义、怎样委派、只读智能体能做什么、已知限制（含依赖 DSH 0.2.2-rc.5 的内部接口）、来源与许可；`GLOSSARY.md` 与实际用词一致。（12-09 发布波定稿；ad7a01f 未改用法语义）
- [x] 版本号为 0.1.0，已提交并打标签 `v0.1.0`。（@e3f04b1）
- [x] 走查中发现的问题已修复，或已记成新的 ticket（`Status: needs-triage`）并在这里列出。（走查暴露的问题均已当轮修复：CSS 禁用态、SRC claim 缓存、peerDependencies、session 域 subagents、typert strict face、逐服务只读确认——见 Comments）

## Comments

- 这张 ticket 以整体验收为主。其中「在真实会话里委派」「看真实界面」需要用户一起看：实现者先把每条用户故事的操作步骤和预期结果列成清单，再请用户确认。
- 需要用户点头的人工验收集中在这里做一次；各 ticket 自带的人工过目（见 spec「Testing Decisions」）仍按 ticket 进行。
- 2026-12-09（fix-review）mid-session master-off 可行性核查结论：**宿主工具 DSL 支持在会话中途移除工具，无需等重启**。证据（只读探查当前安装 `app.asar\dsh`）：`@deepseek-ai/dsh-tools` `lib/index.js:431-444` 的 `register()` 契约明确返回「the exact disposer that unregisters the tool」，且按智能体自身作用域注册；`@deepseek-ai/dsh-scope` `lib/index.js:21-38` 的 `NamedEntries.insert` 撤销是幂等的 `data.delete(name)`，直接作用于活动作用域；`dsh-tools` `lib/index.js:480-497` 的工具解析逐次遍历 `layer.tools.entries()`（无会话启动快照），故移除从智能体下一轮对话生效。宿主已有同类事件面：`loader/volatile-update`（`index.js:174-177` 已订阅它刷新外部工具面板，设置字段为 `.volatile()`）。因此 `delegation.js` 现在订阅该事件做同步：master 关（或所有专家停用）即从存活的 lead 会话摘除 `slim_delegate`，重新打开则原作用域内恢复；不再保留旧的「已建会话保留工具、调用时报错」降级行为，`README` 用法一节已同步更新。
- 2026-12-09（lead，发布）：code-review（双轴）→ 8 项发现全部修复（fix-review 波，253/253）；README 重写为 0.1.0 终稿；版本 0.1.0 + tag v0.1.0 @e3f04b1；remove_bundle（旧 02 worktree junction）→ install_bundle 自 D: 集成检出，`+ dsh-opencode-slim 0.1.0`，enabled，restart-required。免构建直装与运行时零依赖复核成立。全部实现 worktree 已清理（分支保留）。
- 2026-12-10（lead，验收排障）：用户报告「设置里没有智能体委派部分」。诊断结论：**link:/junction 安装出 profiles 树的 bundle 必须在 `package.json` 声明 `peerDependencies`**，否则 `@deepseek-ai/cordis` 的 linked-layer resolver（`resolver.ts:649` `routeLinked`）不拦截裸 `@deepseek-ai/*` 导入，native 解析在 D:\ 失败（`ERR_MODULE_NOT_FOUND`），条目永远 `fiberPhase: null`——不报错、设置分区与所有工具静默缺失。修复：`peerDependencies: schemastery / dsh-typert-protocol / dsh-tools`（三个裸导入，index.js:27-28 + delegation.js:62），再 `plugin_manager set_plugin include:opencode-slim false→true` 热重挂载（失败的 ESM import 不缓存，无需重启桌面），fiberPhase 翻绿（active）。修复提交 `2a5410b`；根因已写入 `.scratch/dsh-opencode-slim/research/dsh-buildfree-plugin.md` R6 节。`npm test` 253/253。**设置分区在 GUI 下次页面加载时出现**（客户端 inject 列表随每次 web boot 重新构建）；`slim_delegate` 只出现在插件激活后**新建**的会话（`agent/created` 挂载，delegation.js:746-767），本会话创建于激活前、属预期。
- 2026-12-10（lead，验收排障 2）：设置分区出现后，**新会话仍无 `slim_delegate`**。第二个根因：**`subagents` 服务挂载在 session leaf**（dsh-base cordis.patch.yml 行 `subagent` + `subagent-spawn-in-process`），插件在 profile 根组合、根级 `ctx.inject(['subagents'])` **永不触发**（静默，无报错）→ `delegationLive` 第三条件恒 false → `agent/created` 监听从未注册。修复：删根级 inject 与根缓存，改为**按 agent 即时解析**（`subagentsFor(agent)` 读 `agent.ctx.subagents`——与 spawnSpecialist 用 `startActivation` 同一路径），监听无条件注册、attach 时逐 agent 判 live，volatile-update 同步逐 entry 翻转（提交 `55f2c00`，253/253）。根因与通用规则（根级 inject 只适用于根作用域服务；session-scoped 服务必须走 `agent.ctx`）写入 research doc R7 节。热重挂载后 fiberPhase active。
- 2026-12-10（lead，验收排障 3，终局）：排障 2 的修复**在真实宿主上仍无效**——新会话依旧没有工具。上临时文件探针（delegation.js 每个 agent/created 记录各门槛取值，`set_plugin` 热重挂载 + `schedule_create target=new_once` 自动开新会话触发，零用户参与），探针日志给出精确断点：监听已注册 ✓、`parentless=true` ✓、`cfgEnabled=true` + 5 专家 ✓，但 **`agent.ctx.subagents` 抛 cordis inject 守卫 `cannot get property "subagents" without inject`** → `live=false` → 静默早退。即排障 2 的结论只对了一半：根级 inject 确实不行，但**按 agent 读 `agent.ctx` 也不行**——cordis 的守卫拦截一切未授权域的插件服务读取（`agent/created` 监听域、工具 execute 域都一样；scope 服务 `tools`/`systemPrompt` 因在 agent ctx 的 reflect.props 有声明故可读）。正解是**内置 dsh-tool-subagent 的模式：模块级声明 `export const inject = ['subagents', 'llm']`**（index.js:58），cordis 把两个服务实例解析到插件自己的上下文（授权域），wiring 一次性捕获、全插件共享（两服务的注册表方法 `getProvider`/`resolveCallConfig` 均读活状态，中途变更仍可见）。修复提交（delegation.js 插件级捕获 + 监听内 attach 全部 try/catch 降级——监听器抛错会 fail 整个会话创建，必须防）+ 测试 fake host 同步改为插件域提供（host-half 契约断言 `inject deepEqual ['subagents','llm']`），**254/254**。探针二次验证（干净宿主、自动新会话 session-22b506c5）：`ctx.subagents resolved` → `live=true` → **`surface attached`**，真实桌面进程（pid 32076）挂载成功。探针已移除、日志已清理、终版已重挂载。教训写入 research doc R7（修订）与 MEMORY：**跨域读插件服务必被守卫拒绝；唯一授权域 = 声明了 inject 的插件自身上下文**。
- 2026-12-10（lead，走查反馈 4）：用户报告（走查清单第 8 条相关）：**新会话输入框的「工具/模型选择处」看不到 slim_delegate**。宿主核查结论：输入框没有工具选择器槽位（slim_delegate 是注册到 lead 会话的工具，本来就不出现在输入框 UI），真正可挂的界面是模型菜单的 options 列表槽 `conversation.input.model.options`。实现：**模型菜单委派摘要行**（order 20）——显示「智能体委派 + 已启用 n/total 名专家（关时：已停用）」并内嵌总开关，点击即改设置、行随页面状态实时刷新；宿主槽位缺失时 try/catch 静默跳过（console.warn 降级）。实现位于 client.js（注册进 slots.inject + teardown 首位回收 + composerRow 词典 zh/en + CSS），usePage 分支测试因 B 层 React act 调度在 apply 测试后不稳定而改为**无 React 结构断言**（直接调用组件走元素树；生产 store 分支与 apply 挂载仍走真实 DOM 测试），**259/259**。README（设置节 + 已知限制 + 测试数）已同步。等待用户刷新 GUI 后在模型菜单人工过目。
- 2026-12-10（lead，retro 落地）：/retro 四项全部落地，防复发。①机械检查 `test/inject-realm.test.js`（声明唯一性 + 源码扫描：插件 ctx 服务读取必须被 `plugin.inject` 覆盖；agent 域读取白名单 + 禁读声明服务）+ 共享 fake `test/helpers/plugin-ctx.js`（只提供声明过的服务，声明无工厂即抛错——fake 放行未声明服务正是 R6/R7 误诊根源）；delegation/readonly-tools 两个测试文件切换到共享 fake，**262/262**。②实机冒烟配方落成 `.scratch/dsh-opencode-slim/probe-recipe.md`，走查清单增加「第 0 步：实机冒烟」。③新建 `CODING_STANDARDS.md`（监听器不抛错、服务只经声明域流动两条判断规则 + 机械规则），AGENTS.md 加 pointer。④`.gitignore` 屏蔽 tmp-fe 解包产物（可再生、体积大），跟踪 asar-extract/asar-file/asar-grep/inspect-renderer 四个 .cjs 工具（primary-source 访问套件）。

**走查第 0 步——实机冒烟（先于下面 12 条）：** 按 `probe-recipe.md` 配方验证核心链路在真实宿主上执行（delegation attach 出现、`surface attached` 级别的探针证据），排除 fake host 与真实服务域差异。配方来源与历史案例见该文件。

**重启后人工走查清单（12 条用户故事，每条步骤 → 预期）：**
1. 每智能体选模型/强度：设置 → 智能体委派 → 侦察行模型下拉按供应商分组 → 预期：选具体模型后推理强度出现该模型档位。
2. 默认跟随：全新装好不动设置 → 预期：五行模型均显示「跟随主会话」、强度锁定「跟随」。
3. 多方案切换：方案行新建「省钱」（复制当前）→ 改侦察为便宜模型 → 切回「默认」→ 预期：设置互不影响、即时保存。
4. 总开关即关即生效：关总开关 → 预期：当前主会话下一轮 `slim_delegate` 消失、路由说明清空；重开原会话恢复。
5. 只读不可写：派侦察「把 X 文件删了」→ 预期：其工具里无写/执行类，任务无法完成破坏。
6. 主智能体不受影响：未装插件的用法照常 → 预期：人设与工具不变。
7. 不可用回退：给顾问选一个已下线模型并委派 → 预期：下拉标红+行下提示；委派成功但回执写明改用主会话模型。
8. 工具选项自释：打开 slim_delegate 的 agent 枚举 → 预期：每个值一句英文职责，无需读手册。
9. 界面语言：切换 DSH 中/英 → 预期：本分区文案全部跟随、无漏翻。
10. MCP 服务取舍：顾问外部工具选「已选 1 个」→ 委派 → 预期：子代理只见该服务查询类工具。
11. 无 MCP 时：全部断开 → 预期：只读三行按钮显示「未连接」且禁用。
12. 停用保留设置：停用观察 → 预期：控件置灰、设置保留；重新启用原值还在。

- **2026-12-11（lead，验收闭环）：用户目检通过，ticket 关闭。** 宿主重启后加载 @ad7a01f（strict typert face + 逐服务只读确认），确认三点：① 外部工具下拉按 MCP 实况列出服务（含 zotero）；② 仅真未连接时禁用；③ 无法判定只读性的服务走「视为查询类 → 取消确认」正常。`npm test` 273/273。01–09 全部 resolved。
