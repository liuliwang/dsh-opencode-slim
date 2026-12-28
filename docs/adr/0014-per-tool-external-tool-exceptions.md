# 工具级例外：flat dict 点状改写只读掩码判定，deny 恒优先

只读三专家的外部工具收窄链有两处判定会误伤：前缀谓词把无查询前缀的读类工具挡在门外，又把带 `get_` 等前缀的写类工具放进来；现有修补手段只有「确认整个服务只读」，粒度过粗。上游 oh-my-opencode-slim #1990/#2094 的 per-tool grants 证明了同一需求（见 `.scratch/upstream-parity/feature-gap-analysis.md`）。2026-12-28 /grill-with-docs 逐项敲定（Q1–Q9）：

- **挂载**：全局一张表，顶层 volatile 字段 `externalToolExceptions`（与 `externalToolPolicies` 同级、同形），三只读专家共用；专家间差异化仍由各自 `externalTools` 承担。
- **条目形态**：flat dict，键 = 精确工具全名 `mcp__<service>__<tool>`（不支持通配），值 = `'allow' | 'deny'`；仅作用于 MCP 面，内置工具清单不受影响。
- **合成优先级**（`readonlyAllowList` 内，均在服务门 `serviceAllowed` 之后）：deny > allow > 服务确认只读 > 前缀谓词/always-query。deny 掐掉任何放行路径（安全缺省）；服务未勾选时例外不越服务门。
- **UI**：服务勾选弹层内每个已勾选/已确认服务行展开快照工具清单，逐工具三态点选（默认判定 / 允许 / 禁止），默认判定理由就地显示；不手打全名。
- **doctor**：stale 检查——例外表引用的工具不在当前连接快照时报告（stale allow = 安全提示，stale deny = 噪音提示）；stale 条目保留不自动清。

## Considered Options

- **通配符键（`mcp__svc__*` 或前缀段）**：拒绝。通配没有稳定的三态判定，与快照枚举的三态 UI 冲突；前缀段恰是本 ADR 要修的误判来源。
- **每专家一张例外表**：拒绝。专家间差异化已由 `externalTools` 服务白名单承担，例外表再分专家会造成同一工具三处状态、UI 无法就地解释；全局一张表 + 服务门语义简单可预期。
- **stale 条目自动清理**：拒绝。服务断开常是暂态，重连后条目应恢复生效，自动清理会静默丢失用户意图；改为 doctor 报告、用户自行决定。
- **例外作用于内置工具清单**：拒绝。内置只读候选是维护常量（`READ_ONLY_TOOL_CANDIDATES`），扩展点在常量本身；例外表面向 MCP 判定误伤，不扩大管辖。
- **用工具注解 `readOnlyHint` 判定**：拒绝。宿主 `dsh-mcp-client` 注册前丢弃注解（`docs/research/dsh-buildfree-plugin.md` L185），readOnly 恒 null，不可依赖。

依据：上游对应物 oh-my-opencode-slim #1990/#2094 per-tool grants（`.scratch/upstream-parity/feature-gap-analysis.md` 盘点）；实现落点：`config.js` `normalizeExternalToolExceptions`、`delegation.js` `readonlyAllowList` 第 4 参、`index.js` volatile 字段与 doctor `staleToolExceptions`、`client.js` 三态切换与快照工具清单、`typert.js` doctor verdict 扩展；仓库侧先例：`externalToolPolicies`（同形 volatile dict）、ADR 0008（备选链列表）、GLOSSARY「工具级例外」词条；spec：`.scratch/external-tool-exceptions/spec.md`。
