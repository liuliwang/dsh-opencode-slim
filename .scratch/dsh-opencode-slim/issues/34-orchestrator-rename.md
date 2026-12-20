# ticket 34: 主会话委派工具更名 slim_delegate → orchestrator

**What to build:** 把主会话挂载的委派工具名从 `slim_delegate` 改为 `orchestrator`（用户裁决 2026-12-20）。单一事实源 `delegation.js` 的 `DELEGATE_TOOL_NAME` 常量改值，连带更新：路由文本与注释（specialists.js）、测试名与断言消息（delegation.test.js / readonly-tools.test.js）、双语文档（README.md / README.en.md 含 mermaid 示例与 FAQ）、GLOSSARY.md、docs/delegation-strategy-tiers.md、docs/agents/delegated-reviews.md、ADR 0001 的名称引用（决策不变，仅名称更新+补注）。`docs/research/**` 与 `.scratch/**` 属历史记录，不改。

**Blocked by:** 32（路由条款已定稿，本次在其文本上改名）

**Status:** ready-for-agent（2026-12-20 用户裁决，本轮实现）

- [x] `delegation.js`：`DELEGATE_TOOL_NAME = 'orchestrator'`；注释与日志前缀同步。
- [x] `specialists.js`：路由段 intro 行 + Precedence 条款 + 头注释改名。
- [x] `test/delegation.test.js` / `test/readonly-tools.test.js`：测试名与消息串改名。
- [x] README.md / README.en.md / GLOSSARY.md / delegation-strategy-tiers.md / delegated-reviews.md / ADR 0001。
- [x] `npm run check` 全绿。

## Comments

- 2026-12-20 用户指令：主会话 slim-delegate 改为 orchestrator。只改工具名（插件标识 dsh-opencode-slim、section 名 `slim:delegation`、常量名 DELEGATE_TOOL_NAME 均不动）；无兼容别名——挂载只发生在 agent/created 与 inject 时机，改名后新会话自然拿新名。

- 2026-12-20 实现记录：delegation.js:99 DELEGATE_TOOL_NAME = 'orchestrator'；specialists.js 路由段（intro + Precedence 条款）与头注释、测试名/消息、双语 README（含 mermaid 示例与 FAQ）、GLOSSARY（留原名括注）、delegation-strategy-tiers.md、delegated-reviews.md、ADR 0001（补注保历史）全部改名；docs/research/** 与 .scratch 历史记录不动。npm run check 422/422。
