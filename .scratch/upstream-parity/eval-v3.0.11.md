# 上游 v3.0.10 / v3.0.11 移植评估

- 上游：`alvinunreal/oh-my-opencode-slim`，基线 v3.0.9（6123b1c，2026-12-03）→ v3.0.10（2026-12-22，65 PR）→ v3.0.11（2026-12-26，10 PR），共 81 commits，head e630bf1。
- 本插件镜像面：五专家 + orchestrator 路由段（`specialists.js` `buildRoutingText`）、主会话对话轮备用链（`fallback-chain.js`，ADR 0013）、智能体委派设置页（`config.js` / `client.js`）、doctor 自检。
- 判定档位：**移植**（动代码）/ **已覆盖**（机制更宽或有意差异，记录不改）/ **跳过**（机制不对称，无对应面）/ **待验证观察**。

## 结论

**无必须移植项。** 1 个可选小加固（#2015/#2035 教训 → `isConcreteFallback` 空白串 trim，约 15 行 + 测试），1 个待验证观察（#2074 内容过滤轮的 finish 类型），2 条纯文档备忘。其余按机制不对称跳过。

## A. 委派 / 编排域

### #2078 feat(orchestrator): 任务完成与连续性指引 → 跳过（机制不对称）

上游在其 orchestrator 提示词 `<Workflow>` 节加了五条（+899 字节）：①完成已授权工作而非交回计划/建议下一步；②失败恢复、做完其余独立工作、不自造用户未给的限制；③跨轮保留既有授权、后台报告与提醒既不扩权也不撤权（≠用户指令）；④跨追问与纠错保留活跃目标；⑤上下文压缩后续跑未完工作。动因：上游用 `agent.system` 字段**整体替换** OpenCode 基础提示词（`model-request.ts` L142-154）并跳过模型专属提示词优化（`optimize.ts` L119-138），宿主的完成/连续性指引因此丢失，才从 OpenCode GPT-6.3 Astra 提示词（anomalyco/opencode#70836）挑回这五条。

本插件不同：路由段是**附加** prompt section，ADR 0009 已明确不替换宿主 factory prompt（专家跑在 factory prompt 上）；DSH 宿主基础提示词自带 open-objective carry-forward、完成纪律与「不重复索取已授权工作」指引（已对照当前会话宿主提示词核实；宿主升级后须复核）。且路由段受 ~420 token 硬门（`test/delegation.test.js` "against prompt creep, not as a soft budget"），加五条会挤占预算而收益为零。**若未来宿主升级削弱该域，重开本条。**

### #2013 council 只读综合 + 每席位只渲染一次 / #1999 synthesis 先 join 原生席位 → 跳过（零机制）

上游有独立 council 聚合 agent（本版给 synthesis 配了只读证据权限映射、席位回复去重渲染）。插件 council 聚合是声明为零机制项（`README.md:269`），共享段仅一行共识评审配方（`specialists.js` "Consensus review: ... synthesize the replies yourself — specialists cannot dispatch each other"）——主会话自行综合的配方已内含 #2013 综合侧的教训（综合只看回复文本）。无聚合 agent，无可移植面。

### #1986 feat(v2): 无 Slim Orchestrator 时支持 Council/Observer → 跳过

插件设计即五专家 + 主会话编排（spec §C），不存在独立 council/observer agent 形态。

### #2039 fix(v2): 压缩后按标题找回子会话 → 跳过（N-A）

上游 v2 自持会话注册表，压缩后要按标题重找子会话；DSH 子代理树由宿主管理（list_agents / send_message），插件不持注册表。

### #2048 fix(presets): 透出原生子代理模型覆盖 → 已覆盖

插件的专家行（模型 / 推理强度）直接读宿主指派，设置页即宿主数据的视图；无 preset 遮蔽层。

### #2046 refactor(agents)!: 用户权限与资源策略交还宿主 → 已同向（记录）

DSH 插件权限本就宿主管理；插件只对只读专家（侦察/顾问/观察）做工具收窄。哲学一致，无动作。

## B. 备用链域

### #1988 / #1997 / #2050 按错误文案触发 failover → 已覆盖（更宽）

上游逐个加触发词：免费额度耗尽（#1988）、"exceeded your monthly quota" 文案（#1997）、中继 404 "Resource not found"（#2050）。插件链监听 `agent/request-finish` 的**终态 error finish** 即换路，不看文案——任何措辞的配额/额度/中继错误都接住。机制更宽，无动作。

### #2057 尊重 provider retryAfterMs / #1914 可配置 primary re-probes → 有意差异（记录）

上游在 failover 前尊重 retry-after（超宿主封顶延迟也要等）、给主路加可配置 re-probe 预算。插件链「每轮从会话当前选路开始、不驻留」，首条终态错误即换路，不等重试等待（spec 已记录的更激进策略；等待是宿主重试层的职责）。不改。

### #2054 加固显式子代理恢复与 fallback 机制 → 跳过（N-A）

上游的 subagent recovery 属其 v2 编排层；插件子代理恢复靠宿主（重派/激活），无可移植面。

### #2074 fix(fallback): 内容过滤轮继续 + 恢复关联 → **待验证观察**

若 DSH 宿主把内容过滤失败以终态 error finish 上抛，插件链自然接住（同 #1988 结论）；若以别的 finish 类型上抛，链会漏接。本地无法核实宿主该路径语义。**观察项**：下次宿主探针（asar 提取）时验证 `fallback-chain.js` finish 类型分派处对内容过滤轮的覆盖。

## C. config 守卫域（唯一可移植候选）

### #2015 trim list-filter 排除项 / #2035 拒绝纯空白 model ID → **可移植（可选，小）**

上游教训：过滤/排除列表的条目不 trim 会让空白串绕过守卫（排除失效 open）。镜像点已核实（worktree config.js 与 main 同）：`config.js:84-88` `isConcreteFallback` 只查 `typeof === 'string' && !== ''`，纯空白 `" "` 通过 → 占位条目本就保留到读时过滤（`config.js:90-96` 注释），空白串会在链上多烧一跳后于换路时失败；`config.js:98-101` `normalizeMainFallbacks` 同样不 trim。

修法：两处对 `provider`/`model` 先 trim 再判空（空白即视为占位/丢弃），各加一行测试。触发条件是用户在设置页敲入纯空白串——真实但罕见。**待用户点头再动代码**（本票只评估）。

### #2026 不把 Object.prototype 成员解析为 agent 别名 → 已覆盖（低风险）

插件 config 层 isPlainObject + own-key 复制（normalize 函数族），路由键构造用模板串不做属性查找。无需动作。

## D. 上游宿主面（N-A 汇总）

TUI / kitty / zellij / companion / interview / marketplace / smartfetch / webfetch / skills / frontmatter / apply-patch / ast-grep / redact / CLI / paths / presets / v1 清退 / coverage 工具链 / 多语言 README——本插件均无对应面：
#1969 #1970 #1990 #1994 #1979 #1996 #1998 #1978 #2000 #2002 #2005 #2003 #2012 #2009 #2007 #2011 #2006 #2010 #2017 #2018 #2016 #2019 #2004 #1976 #1911 #2021 #2020 #2023 #2024 #2027 #2028 #2029 #2034 #2037 #2038 #2053 #2061 #2058 #2063 #2062 #2064 #2030 #2049 #2022 #2025 #2043 #2055 #2041 #2051 #2068 #2075 #2085 #2087 #2094 #2082 #2093 #2070

两条一句话备忘：
- **#1981** out-of-scope 新增三条拒绝（persistent goal / foreground mode / concurrency）——插件的 out-of-scope 记录在 `docs/research/reference-repo.md`，下次顺手动该文档时补齐三条的 DSH 侧对应说明（纯文档，低优先）。
- **#2023** doctor env 值转义——上游 doctor 读 config 文件字符串；插件 doctor 读 volatile config（宿主 API 已结构化），无转义面。

## 后续

1. （可选，待点头）#2015/#2035 加固：`config.js` `isConcreteFallback` / `normalizeMainFallbacks` trim + 测试。
2. （观察）#2074：验证 DSH 内容过滤轮的 finish 类型（下次宿主探针顺带）。
3. （文档）#1981 三条 out-of-scope 对应说明（下次 `reference-repo.md` 顺手）。
4. 基线推进：v3.0.11（e630bf1，2026-12-26）。
