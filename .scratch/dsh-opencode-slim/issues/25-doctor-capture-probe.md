# Issue 25：一键自检在活宿主上误报「子代理通道 / 模型服务 不可用」

**Status:** done（2026-12-14，实机验收通过：五专家全绿「主指派/备选均可用」）

## 问题

用户在桌面宿主（DSH 0.3.0-rc.1，desktop profile）打开 设置 → 智能体团队，点「一键自检」，
显示：

- 子代理通道 不可用（hint：重启 DSH 后再试）
- 模型服务 不可用（hint：无法预检模型指派）
- 外部服务异常 0 个

矛盾事实：**同一个活宿主上 `slim_delegate` 工具当前存在**（本会话工具表可见），而
`delegation.js:1229` 只有 `liveNowFor(sharedSubagents)===true`（含
`subagents.getProvider('spawn')!==undefined`）才会注册该工具 ⇒ 采集时刻委派线是活的。
doctor 却对**同一份捕获**报 false。两者不能同真。

## 已排除（2026-12-14 静态核验，extracted asar @0.3.0-rc.1）

- cordis 解析链全链：registry.plugin → Inject.resolve → locate 上爬 → committed/inject
  短路 → getTraceable 透明代理 → Service 构造 provide（check=undefined 恒过）。
  插件 ctx 上 `ctx.llm`/`ctx.subagents` 理论必返活实例；无 internal/get 监听者改写读取。
- typert catalog 是静态描述表，不证明实例存活（排除一个误判来源）。
- 运行代码 = 已读代码：主检出与 worktree 同在 30a9589 且干净；
  安装点 `~/.dsh/profiles/desktop/node_modules/dsh-opencode-slim` 是指向主检出的 junction。
- 宿主无文本日志可查（logs 只有 session/cost-meter）。

## 剩余假设（probe 将判别）

1. **face 绑定过期/首周期竞态**：face 构造时捕获了 null（apply 首周期服务未就绪），
   之后 gateway 仍绑第一个 face；委派线在后续周期拿到活实例。
2. **服务真不在**：desktop profile 下 'subagents'/'llm' 未激活（与 slim_delegate 存在矛盾，
   除非工具已被移除、只待下次装配生效）。
3. **UI 陈旧**：doctor 结果是旧状态，点自检时实际已恢复。

## 已落地的判别手段（本次提交）

doctor 结果新增四个只读探针（全部降级安全、字符串化）：

- `capture`：face 构造瞬间看到的 subagents/llm（构造类名或 null）。
- `wire`：wireDelegation 在 apply 时的捕获 + spawn 是否在位 + 采集时/现在 live 状态 + 面数。
- `rootLive`：根上下文无注入直读（strict=false）两服务名。
- `fiber`：face 子 fiber 与插件 fiber 的 state、inject/committed 键表。

设置页自检结果区在两个 hint 下新增一行「诊断详情：…」实时渲染上述探针。
门禁：412/412 全绿（含 typert strict 编解码、sourceLocation 锚点 278）。
四个文件已同步到宿主加载位置（主检出，工作区暂脏，验收后回收）。

## 验收

1. 重启 DSH。
2. 设置 → 智能体团队 → 「再次自检」。
3. 把「诊断详情」一行发回；按 capture/wire/rootLive/fiber 四段定位丢服务的层，
   关闭本 issue 或转修复 ticket。

## Comments

- 2026-12-14：静态推演无缺陷，转实测。探针代码见 delegation.js `describeService`/
  `describeSpawnFace`/`wireProbe`/`delegation.probe`，index.js 构造器 captureProbe 与
  doctor() 探针段，typert.js doctor result schema，client.js 诊断详情行。
- 2026-12-14：`delegation.js:1050-1054` 的 docstring（"profile-root 插件永远看不到服务"）
  与 1091-1105 的 inject 设计注释相矛盾，属 ticket-05 早期遗留，验收时一并修订。
- 2026-12-14：探针截图判定根因①——doctor 客户端调用漏拆 Connection RPC 的 `{ok,value}`
  信封（同文件 catalog/vision/snapshot 均正确拆了），face 侧一直全绿；修复 7ce0f74，
  临时诊断落盘全部摘除。
- 2026-12-14：探针读数判定根因②——face 的 doctor() 把宿主 volatile config（字段是带
  `.get()` 的 ref）裸喂 normalizeConfig，schemes 清空、指派全报「跟随主会话」；新增
  liveConfigSnapshot（refs 拆值/裸对象透传）统一读取，回归测试锁死，d8106c2。
- 2026-12-14：诊断详情串收进原生 `<details>` 折叠面板（默认只显示绿/红点），d6edb8b；
  随后暴露 ensureStylesheet 对已有 `<style data-plugin>` 短路复用旧文本、而宿主 GUI
  document 长驻导致新 CSS 永不生效（无约束 svg 渲染成大黑三角），改为就地刷新
  textContent + chevron svg 内联尺寸，3be0ef5。门禁全程 413/413。
- 2026-12-14：code-review 双轴收尾（5929b0a）：上述 docstring 遗留修订完成（wireDelegation 头注释改写为 inject-realm 捕获设计并引 R10）；Standards #1 信封失败形状收进 unwrapRpcError，扫描测试双模式唯一断言。两轴 0 硬违规、0 缺失。
