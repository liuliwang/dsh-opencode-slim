# 05: 外部工具勾选列表

**What to build:** 用户可以决定每个只读智能体（侦察、顾问、观察）可以用哪些外部工具。行上的按钮显示「全部」「已选 N 个」「无」或「未连接」；点开是当前已连接的 MCP 服务的勾选列表，勾选立即保存。设计、修复固定显示「全部」。没有连接任何服务时，按钮禁用并显示「未连接」，不给一堆点不了的选项。

**Blocked by:** 04（智能体行：模型与推理强度）

**Status:** done (implementer-05, merged to integration/slim @8639daa, lead 2026-12-09; 未决项已裁决：界面半无法直订宿主 MCP 服务列表 → 插件自建接口（见 Comments）；install deferred — 09 集中验收)

- [x] 侦察、顾问、观察三行有外部工具按钮，四种状态：取值为 `all` 时显示「全部」；取值为列表时显示「已选 N 个」（N 是列表里的服务数）；取值为空列表时显示「无」；当前没有任何已连接的服务时显示「未连接」且按钮禁用。
- [x] 设计、修复两行固定显示「全部」，不可点。
- [x] 点开显示当前已连接的 MCP 服务勾选列表；勾上或取消勾选立即写入该智能体的 `externalTools`（显式列表），按钮文字随之更新。
- [x] 没有查询类工具的服务在列表里置灰并标「没有可用工具」，不能勾选。
- [x] 服务的连接状态变化（连上、断开）之后，列表和按钮状态随之更新，不需要重开设置。
- [x] 已连接的服务及其工具名由插件自己的宿主半接口提供给界面半；如果要用宿主现成的接口，先验证第三方插件确实能用，并把结论记在本 ticket 的评论里。
- [x] 自写的勾选浮层控件：焦点管理、Esc 关闭、点击外部关闭。
- [x] 状态推导（按钮文字、服务列表、是否置灰）和「勾选 → 配置改动」是纯函数；「查询类工具」的判定与 spec「F. 只读白名单」用同一处常量和同一个判定函数（08 会复用）。
- [x] B 层测试覆盖四种按钮状态、勾选与取消勾选的写回、置灰的服务、中英文文案；判定函数有纯函数测试。
- [ ] 已装进当前 Desktop profile，在至少连接一个 MCP 服务的情况下人工看过勾选列表。（deferred to 09 — 与全量安装/目检合并）

## Comments

- 依据：spec「B. 配置」的 `externalTools`、「F. 只读白名单」的查询类判定、「H. 设置页」的外部工具一格、「I. 宿主半接线要点」。
- 已知事实（`research/dsh-buildfree-plugin.md` R3、`research/dsh-tools-and-prompts.md`）：宿主没有任何现成接口把 MCP 工具名给到界面，需要插件自己加一个宿主半接口；工具名形如 `mcp__<服务名>__<工具名>`；MCP 工具要在连接成功后才注册，断开后会注销，所以要每次现算。
- 未决项：第三方插件的界面半能否直接订阅宿主的 MCP 服务列表；不能的话，服务列表也走插件自己的接口。
- **未决项结论（已对照 DSH 源码验证，2026-12-09）：不能直接订阅；服务列表走插件自己的宿主半接口。** 证据（运行中的 `app.asar/dsh/` 安装）：
  - 没有任何宿主接口把「已连接 MCP 服务 → 工具名」给到客户端半。`mcpManager.watch`（`@deepseek-ai/dsh-mcp-manager` 的 typert 远端方法）只回 `{name, configured, status, toolCount}`——连接状态带 toolCount，**不带工具名**；`mcpManager.probe` 虽然回 `toolNames`，但那是「临时连一次 → list → 断开」的重量级探测，还会逐服务失败，不能当列表用。宿主内部拼这份数据的地方（gateway 的 invocation 权限描述、工具注册层）都不经过任何 typert 端点。
  - 第三方插件**能**给界面半提供自己的远端服务，路线已验证：宿主半写一个 `class X extends TypertRemoteService`（`@deepseek-ai/dsh-typert-protocol`，仅依赖 cordis，构建期不需要 transpile——装饰器可以用等价的直接写法替代：把 `prototype['@deepseek-ai/dsh-typert-protocol/remote-methods']` 设成 `{version:1, methods:[{method, mode?, invocation:{kind:'direct'}}]}`，`remoteMethods()` 读的就是这个 marker），gateway 对**没有** strict manifest 的端点走 SRC 发现：遍历 `ctx.reflect.props` 的 service、读 `original.typertRemote` + marker，方法参数按实现函数的形参名投影成 `{source:'json', codec:{mode:'src-json'}}`，末参名为 `signal` 自动成为取消参数；claim 缓存挂在 `internal/service` 事件上自动失效，插件服务后挂载也能被发现。客户端半拿到 `ctx.remote.$mount(createTypertRemoteInfo({package:'…'}, methods))` 挂载后即可 `ctx.remote.<ns>.<method>()` 调用（typert-protocol 没有 `./client` 导出，`createTypertRemoteInfo` 需要按 lib/types/remote-info.js 内联）。
  - 本插件实现：宿主半 `OpencodeSlimToolsService extends TypertRemoteService`（`index.js`），端点 `slimTools/snapshot`（现算 `mcpManager.status()` × `tools.definitions()`，回 `{status:'ready', value:{connected:[{id, tools}], failures:[{id, message}]}}`，owner 调用跳过 access 判定）+ `slimTools/watch`（stream，`tools/change`/`tools/register` 事件驱动，断线由 gateway 的 mux 恢复）；客户端半以 `patchRemote()` 在 mount 时 `$mount`、dispose 时 `$unmount`，页面级订阅 + 请求级兜底（无订阅时每次现拉 snapshot）。
- `isQueryToolName` + `QUERY_TOOL_PREFIXES` + `MCP_TOOL_PREFIX` 导出在 `config.js`（纯层），`client.js` 内有逐字镜像（parity.test.js 保证两侧一致）；08 的只读白名单直接 import 复用，勿复制判定。
- 纯函数签名（08 相关）：`isQueryToolName(name): boolean`、`hasQueryTools(tools): boolean`、`usableServiceNames(snapshot): string[]`、`externalToolsState(externalTools, snapshot): {mode:'not-connected'|'all'|'none'|'partial', usable, selected}`、`serviceRows(snapshot, externalTools): [{id, usable, checked}]`、`toggleExternalService(externalTools, serviceId, checked, usable): string[] | null`、`normalizeServiceSnapshot(raw): {connected:[{id, tools}], failures:[{id, message}]}`、action `selectExternalTools`(仅 READ_ONLY_AGENT_IDS)。
- Install deferred (wave): 与 09 的全量安装/真机目检合并执行；本 ticket 的实现与测试（225/225 全绿）不含安装步骤。
