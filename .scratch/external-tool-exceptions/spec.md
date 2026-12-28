# Spec：工具级例外（externalToolExceptions）

Status: ready-for-agent

## 背景与目标

只读三专家（explorer/oracle/observer）的外部工具收窄链是：每专家服务白名单（`externalTools`）→ 服务内部工具级判定（服务确认只读 `externalToolPolicies[svc]='read-only'` 整服务豁免 / `isQueryToolName` 前缀谓词 / `ALWAYS_QUERY_SERVICES`）。前缀谓词会误判：读类工具无查询前缀被挡、写类工具带 `get_` 等前缀被放。现修补手段只有「确认整个服务只读」，粒度过粗。本 spec 加**工具级点状例外表**（上游 oh-my-opencode-slim #1990/#2094 per-tool grants 的对应物，见 `.scratch/upstream-parity/feature-gap-analysis.md`）。

## 决策记录（2026-12-28 grill 定案，Q1–Q9）

1. **范围**：本轮只做工具级例外；探针三项已结案（temperature 不做/宿主域、批量 kill 可加入后续轮、会话绑定待验证降优先）。
2. **挂载**：全局一张表，顶层 volatile 字段 `externalToolExceptions`（与 `externalToolPolicies` 同级，index.js:89 邻位），三只读专家共用；专家间差异化仍由各自 `externalTools` 承担。
3. **条目形态**：flat dict，键 = 精确工具全名 `mcp__<service>__<tool>`（不支持通配），值 = `'allow' | 'deny'`；仅作用于 MCP 面（内置工具清单不受影响）。
4. **合成优先级**（readonlyAllowList 内，均在服务门 `serviceAllowed` 之后）：**deny > allow > 服务确认只读 > 前缀谓词/always-query**。deny 掐掉任何放行路径（安全缺省）；服务未勾选时一切照旧被挡，例外不越服务门。
5. **UI**：服务勾选弹层中每个已勾选/已确认服务行展开快照工具清单，逐工具三态点选（默认判定 / 允许 / 禁止），就地显示默认判定理由；不手打全名。
6. **doctor**：加 stale 条目检查——例外表引用的工具不在当前连接快照时报告（stale allow = 安全提示，stale deny = 噪音提示）；stale 条目保留不自动清。
7. **文档**：ADR 一条 + README 双语（设置参考/横切行为）+ GLOSSARY「工具级例外」词条。
8. **流程**：直接 TDD；worktree `feat/external-tool-exceptions` → push → PR 合 main（main 积压 3 commit 随行）。

## 实现面清单

- `config.js`：`normalizeExternalToolExceptions`（非对象→{}；值非法条目丢弃；键为非空字符串）；新增顶层字段 default `{}`。
- `index.js`：volatile 字段声明 `externalToolExceptions: z.dict(z.string()).default({}).volatile()`（与 externalToolPolicies 同形）。
- `delegation.js`：`readonlyAllowList(names, externalTools, policies, exceptions)` 加第 4 参（缺省退化无例外）；`restrictReadOnlyChild(agent, externalTools, policies, exceptions)` 透传；调用点 delegation.js:1741 传 `config.externalToolExceptions`。
- `client.js`：镜像同名 normalize + 三态切换纯函数（`toggleToolException`/行状态派生）+ 弹层工具行渲染 + action/op（`set path ['externalToolExceptions']`）。
- doctor：stale 检查（快照工具名单 vs 例外表键）。
- 测试：config normalize、合成优先级矩阵、restrict 透传、host-half 字段清单（会 RED）、client/host parity 矩阵、UI 三态切换、doctor stale、client-interface action→op。

## 完成标准

- [ ] 全部门禁绿（npm test + lint 链，≥422 用例基线 + 新增）
- [ ] 合成优先级矩阵测试覆盖 deny×{allow,确认,谓词} 与 allow×{谓词挡} 全组合
- [ ] parity 测试：镜像与宿主侧在值×快照矩阵上一致
- [ ] doctor stale 检查有正反用例
- [ ] README 双语 + ADR + GLOSSARY 落盘

## Comments
