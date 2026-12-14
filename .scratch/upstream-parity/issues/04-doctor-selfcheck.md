# 04: P1 一键自检 doctor——宿主半新端点 + 设置页自检按钮

**What to build:** 设置页页级卡新增「一键自检」：一次调用宿主半新增的 typert 端点，返回 faces 状态与每启用专家的预检结论（主指派与备选链逐条），客户端渲染结果清单。目的：把「模型指派不可用」这类只在委派时才暴露的问题前置到配置时发现（上游 slim 有 install/doctor CLI，对应物落在这里）。不做后台轮询。

**Blocked by:** 05（备选链列表形状定了 doctor 才报得对）

**Status:** done (implemented by lead in worktree feat-opencode-slim-review-report, 2026-12-14；commit 62f1898；npm run check 410/410 green)

- [x] `typert.js`：`_doctorResult$schema`（spawnProvider/llmService/mcpFailures/generatedAt/specialists[] 严格 shape，lazy ??= 缓存同 vision 模式）+ `$remote.methods` 增 `opencodeSlim/doctor` descriptor（`parameters: []`、`result {mode:'strict'…}`）；TYPERT.model 服务 members 首位加 doctor 成员。
- [x] `index.js`：`OpencodeSlimToolsService` 构造增 `config = null, subagents = null` 尾参；`async doctor()` 逐项 try/catch（spawnProvider 走 subagents.getProvider('spawn')、llmService = llm 非 null 且有 resolveCallConfig、mcpFailures 复用 snapshotOf().failures、specialists 逐专家 primary/fallbacks 经 `doctorRouteVerdict`）；apply() 调用点传 `config` 与 `ctx.subagents ?? null`。
- [x] `delegation.js`：新增导出 `doctorRouteVerdict(llm, requested)` = `routeFallbackReason` 的无父会话变体（parentOptions={}，llm 缺失统一「路由预检不可用：llm 服务缺失」，失败码同 describeRouteFailure 一行原因）。
- [x] `client.js`：`doctorStore`（idle/running/done/error 四相，recompute 折叠进 `page.doctor`，不碰 derivePageState）；`runDoctor` 动作（face 未就绪先挂载面并诚实报错，同 retryCatalog 约定；RPC 走 withRpcTimeout(20s)）；页级卡第 5 行「一键自检」+ 全宽结果区（faces 三行 + 每专家一行，绿点/红点/灰点走 --dsw-alias-state-success-primary / state-danger；未配置槽位与存储链 join 后读「跟随主会话（委派时预检）」；坏主指派给「到模型下拉换指派」、坏备选给「到备选模型链移除或更换」指引）；zh/en 词典补全（doctorJoin 分隔符双语各一）。
- [x] 客户端 inline 端点清单加 `opencodeSlim/doctor`（typert.test.js「client.js inlines the same endpoints」同步断言）。
- [x] 测试：A 层 typert.test.js 三例（健康全量 verdicts+NO_ADAPTER 稳定码、环境全坏逐项降级不抛、llm 缺失统一原因）；B 层 client-interface.test.js 六例（idle 可点/runDoctor 记录、running 禁用、done 结果 join 存储链+双指引+点色计数、face 错误可重试、rpc 错误带消息、en 本地化）+ fallback-settings-ui.test.js wiredPlugin 一例（face-less 宿主诚实报错、二次点击不抛）；`npm run check` 410/410。

## Comments

- 依据：上游 `docs/research/reference-repo.md` §6（install/doctor CLI 在 must-port 清单）；评审报告 §1 差异 18；spec 共同设计决策 4（宿主半出数、客户端出界面）。
- 目录面（remote.models fork）是客户端 loadCatalog 的职责，宿主半 doctor 不重复探测；设置页已有目录红标兜底，doctor 只列 faces 结论不重拉目录。
- doctor 结果不写回任何配置，纯只读诊断。
- as-built 与原设计两处偏离（2026-12-14，lead 定案）：①指引行改为逐坏项给一条（坏主指派与坏备选同时存在时两条指引都出现，原设计按单 hintKey 覆盖）；②专家行 verdict 与存储链 join 的分隔符收进词典 `doctorJoin`（zh '：' / en ': '），避免英文文案混用全角冒号；③空闲态结果区渲染为空的 role="status" live region（`-doctor.is-empty` 隐藏），以便结果落地时 live region 已存在——client-interface 既有 status-region 计数断言随之 +1。
