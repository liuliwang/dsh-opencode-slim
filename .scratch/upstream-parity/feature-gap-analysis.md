# 上游功能面对照分析：哪些功能可以加入 dsh-opencode-slim

- 上游基准：`alvinunreal/oh-my-opencode-slim` @ v3.0.11（e630bf1，2026-12-26）——以 `docs/research/reference-repo.md`（@3cdd726 全景）为底，叠加 v3.0.10/v3.0.11 发布说明与本仓 `eval-v3.0.11.md` 的逐项结论。
- 本仓基准：main @ 6fd7085（1.2.1 + 空白串加固）。
- 判定档位：**已覆盖**（含更宽机制）/ **可加入**（有宿主面支撑、价值清晰）/ **待宿主探针**（宿主 API 面未核实）/ **不做**（有 ADR、宿主覆盖或零机制依据）。

## 结论先行

上游全部能力面里，**可直接加入的有 3 项**（自定义专家、MCP 收窄粒度细化、ast-grep 结构化搜索），**3 项等宿主探针后定**（temperature/options 透传、会话级方案绑定、一键中止全部子代理），其余全部落入「已覆盖」或「不做」。上游没有而插件有的能力（对话轮备用链每轮从头、三档策略、specialistsFirst 遮蔽、pipeline 阶段回执、doctor 进设置页）见附录——镜像不是子集关系。

## 一、已覆盖（无动作）

| 上游能力 | 插件对应 | 备注 |
|---|---|---|
| `model` 数组链 + ForegroundFallbackManager | ADR 0013 主会话对话轮备用链 + 每专家有序备选 | 插件更宽：专家也有链；上游 failover 靠错误文案触发，插件按终态 error finish 换路（eval #1988/#1997/#2050） |
| retry-after / re-probe（#2057/#1914） | 有意差异：每轮从头、首错即换路 | spec 已记录 |
| per-agent `variant` 推理强度 | 设置页推理强度列 | 等价 |
| `inheritModelFrom: session/orchestrator` | 「跟随主会话」主指派 | 语义重合（主会话=编排者） |
| doctor CLI | doctor 自检进设置页（委派通道/主链/模型指派） | 集成度更高 |
| council + councillor 席位 + 综合 agent | 共识评审配方（specialists.js 一行，零机制） | #2013/#1999 已评估跳过 |
| orchestrator 完成/连续性指引（#2078） | DSH 宿主基础提示词自带 | ADR 0009 不替换 factory prompt；路由段是附加 section |
| 任务完成纪律、权限交还宿主（#2046） | DSH 插件权限本就宿主管理 | 哲学一致 |
| config 空白串守卫（#2015/#2035） | 6fd7085 已实施 | 本轮完成 |
| preset 系统（JSONC 分层、extends、`/preset`、TUI 管理器） | scheme 管理（创建/切换/校验）+ 设置页 GUI | DSH 有图形设置页，不需要 JSONC 手编与 TUI 三层管理器 |

## 二、可加入（按优先级）

### 1. 每专家 MCP/工具显式白名单（粒度细化）— 工作量 M，安全价值最高

现状：只读三名（侦察/顾问/观察）的外部工具收窄靠**动词前缀谓词**（`QUERY_TOOL_PREFIXES`：get_/list_/search_/read_/query_/find_/fetch_/describe_/lookup_，config.js:738）+ MCP `readOnlyHint` 元数据。前缀猜测有两个漏点：不带查询动词的读类工具（如 `mcp__github__create_branch` 是写、但 `mcp__svc__dump_config` 可能是读）会被误判。
上游做法：per-agent `mcps`/`permission` 字段，显式服务级/工具级 allow/deny（#1990「per-agent grants 优先于 global denies」、#2094 恢复选择器）。
加法：每只读专家加「工具例外表」（`allow: [...]` / `deny: [...]`，按 `mcp__service__tool` 精确名或 `mcp__service__*` 服务通配），谓词判定保持为默认档，例外表优先。复用现有 externalTools 快照面（宿主 remote face 已回传 `{connected:[{id,tools}]}`），主要工作在 config schema + 设置页 UI + 优先级合成纯函数 + 测试。

### 2. 自定义专家（第六名+）— 工作量 M，需求待确认

现状：五专家是 spec §C 的固定目录（AGENT_IDS 硬序）。
上游做法：`agents.*` 用户自定义专家（name 正则、model 必填、prompt 可覆盖）+ marketplace 社区包。
加法：config 加 `customSpecialists` 列表（name/displayName/duty/prompt/readOnly），spawn 走既有 reserveChild + spawnSpecialist 通道，路由段动态扩展（含「禁用专家不泄漏」不变量的自然延续），设置页加自定义行。风险点：自定义 prompt 会绕开 buildSpecialistPrompt 模板与统一返回约定——需要强制模板包装（自定义只填 duty/约束段），否则返回约定（「主智能体」契约）会碎。**先确认需求再动**：若用户实际从不需要第六名专家，这是为对称而对称。

### 3. ast-grep 结构化搜索工具 — 工作量 M，可选

现状：宿主 grep 是 ripgrep 正则；无 AST 语义搜索。
上游做法：`ast_grep_search/replace` 工具（可选依赖 `@ast-grep/cli`）。
加法：插件注册第一个非 orchestrator 工具——pattern 参数透传 ast-grep。价值在重构/审计场景（按语法结构而非文本匹配）。代价：新增插件域（工具注册）、可选依赖管理、Windows 侧 @ast-grep/cli 可用性待验。价值中等，排最后。

## 三、宿主探针结论（2026-12-28 实测，asar @ 本机安装版）

1. **temperature/options 每代理透传** — **不做（宿主域）**。宿主模型路由仅 `{ provider, model, reasoningEffort? }` 三字段（dsh-agent `runtime-types.ts:41-42`、`types.ts:78-85`，effort 缺省跟 adapter 默认）；扩展字段需 adapter 层支持，插件侧无处落。`dsh-deepseek-llm-api-extensions` 的 field-provider 机制是宿主自有扩展（per-request 注入 header/body 字段），非插件可达面。
2. **一键中止全部子代理** — **可加入（插件侧，排后续轮）**。宿主有 per-agent `AgentHandle.dispose()`（dsh-agent `index.ts:125`，停止循环并注销）与 `agent.cancel(cause, options)`（`runtime-types.ts:248`）；插件若保留已 spawn 子代理的句柄即可批量 dispose。实现前需核插件当前是否留存 spawn 后句柄（`pendingChildren` 只存 spawn 前预留）。
3. **会话级 scheme 绑定** — 维持**待验证、降优先**。会话级 value store 存在（dsh-api-session-controller `client/sessions/manager.ts:314` per-session projection store、`:432` per-session value store），但插件可达面未核实（需查 session-controller 服务接口是否对插件 context 暴露）。

## 四、不做（有依据）

- **prompt 覆盖/追加**（上游 `prompt`/`orchestratorPrompt`/`<agent>_append.md`）：ADR 0009 明确移除 promptAppend 轨道，专家跑 factory prompt——重新引入即推翻 ADR。
- **council 独立 agent / councillor 席位 / 只读综合权限映射**：零机制配方已覆盖共识评审语义（#2013/#1999 已评估）。
- **注入类 hook**（phase-reminder/chat-headers/cache-monitor + appendTaggedSyntheticPart 缓存安全注入）：DSH 宿主自带压缩/缓存管理（billion-context、ACP protected window），注入轨道归宿主。
- **工具守卫 hook**（tool-loop-guard/search-path-guard/absolute-path-rescue/apply-patch）：这些是 OpenCode 宿主工具层的补丁；DSH 侧同类问题属宿主域，不归插件修。
- **内置 skills 组**（deepwork/reflect/simplify/verification-planning/codemap/worktrees/step-back/deanchor/ai-estimates/clonedeps）：DSH skill catalog 已覆盖核心语义（implement/tdd/code-review/retro/grill/teach/improve-codebase-architecture/wayfinder…）；剩余为边缘语义，不值得搬。
- **webfetch / task_status/cancel/reply / task_report / interview**：宿主原生 web_fetch、research、ask_user_question、子代理树管理覆盖。
- **TUI 侧栏 / Companion 浮窗 / 多路复用器面板**：DSH 是 Web/Desktop GUI，有自己的 UI 面（插件已有设置页）；终端复用器概念不适用。
- **JSONC 分层配置合并 / {env:NAME} 替换 / XDG 路径族**：OpenCode 无 GUI 的产物；DSH volatile config + 设置页已是等价物。
- **acpAgents 外部 CLI 代理包装**（Claude Code/Gemini 作子代理）：工程量大、依赖外部 CLI 安装与版本漂移，非近期。
- **marketplace**：上游自有生态；DSH 有 dsh_market_pro。

## 附录：反方向差异（插件有、上游没有）

对话轮备用链每轮从头不驻留（上游等 retry-after/re-probe）；三档调用策略（conservative/balanced/aggressive + 触发词映射）；specialistsFirst 三工具遮蔽；orchestrator pipeline 串行阶段与部分完成回执（courier 汇总）；doctor 集成进设置页；zh/en 双语 locale；主会话链设置置顶卡与 verdict 异步落定。上游 out-of-scope 声明「不移植到其他宿主」但欢迎复用思想——本仓即其授权的移植形态。
