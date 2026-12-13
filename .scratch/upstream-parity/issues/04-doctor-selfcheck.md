# 04: P1 一键自检 doctor——宿主半新端点 + 设置页自检按钮

**What to build:** 设置页页级卡新增「一键自检」：一次调用宿主半新增的 typert 端点，返回 faces 状态与每启用专家的预检结论（主指派与备选链逐条），客户端渲染结果清单。目的：把「模型指派不可用」这类只在委派时才暴露的问题前置到配置时发现（上游 slim 有 install/doctor CLI，对应物落在这里）。不做后台轮询。

**Blocked by:** 05（备选链列表形状定了 doctor 才报得对）

**Status:** ready-for-agent

- [ ] `typert.js`：`opencodeSlim` 服务声明增 `doctor` 端点（严格 artifact，按现有 descriptor 格式扩展；返回 shape 写进声明）。
- [ ] `index.js` `OpencodeSlimToolsService` 实现端点（服务构造增 config 与 subagents 依赖，声明域注入）：
  - 顶层：`spawnProvider`（subagents.getProvider('spawn') 存在）、`llmService`（llm 可用）、`mcpFailures`（复用 snapshot 的 failures 计数）、`generatedAt`。
  - `specialists[]`：每专家 {code, enabled, primary: {ok, reason} | null（inherit → null，标注「委派时跟随主会话预检」）, fallbacks: [{ok, reason}]（逐条；inherit 条目 ok:true 标注同上）}。
  - 预检复用/镜像 `preflightChildRoute` 的无父会话变体：直接对 {provider, model, reasoningEffort?} 走 `llm.resolveCallConfig`，失败码同 `describeRouteFailure` 一行原因；llm 缺失时全部条目报「路由预检不可用：llm 服务缺失」一条原因，不冒充逐条结论（与现有 note 文案纪律一致）。
  - 端点内部逐项 try/catch 降级，任何单项失败不抛错（宿主监听器/服务纪律）。
- [ ] `client.js`：页级卡新增自检行——按钮「一键自检」+ 结果渲染区（每启用专家一行：主指派/各备选 ok=绿点 fail=红点+原因；faces 三项各一行；失败项给出下一步指引文案，如「到模型下拉换一个可用指派」）；zh/en 文案（`doctorLabel` / `doctorRun` / `doctorRerun` / `doctorRunning` / `doctorOk` / `doctorFailReasons` 等）；按钮态：运行中禁用、可重复点击；结果就地渲染不弹窗；无障碍名完整。
- [ ] 客户端 inline 端点清单（wire 一致性测试所在处）同步加 doctor。
- [ ] 测试：typert 声明测试（端点存在与 shape）；A 层宿主半——fake services 下各分支（spawn 缺、llm 缺、primary 预检败、备选逐条、inherit 跳过、单项异常降级）；B 层——按钮渲染/点击调用/结果渲染/运行中禁用；`npm run check` 全绿。

## Comments

- 依据：上游 `docs/research/reference-repo.md` §6（install/doctor CLI 在 must-port 清单）；评审报告 §1 差异 18；spec 共同设计决策 4（宿主半出数、客户端出界面）。
- 目录面（remote.models fork）是客户端 loadCatalog 的职责，宿主半 doctor 不重复探测；设置页已有目录红标兜底，doctor 只列 faces 结论不重拉目录。
- doctor 结果不写回任何配置，纯只读诊断。
