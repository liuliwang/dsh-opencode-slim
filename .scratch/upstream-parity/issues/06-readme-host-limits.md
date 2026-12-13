# 06: P3 README 已知限制——宿主依赖与不可移植项说明

**What to build:** README「已知限制」节把上游 slim 有而本插件（因宿主面差异）没有或改形的能力写成明确说明，防止用户按上游心智模型报错。双语 README 结构同步（repo-hygiene 门禁要求标题结构一致）。

**Blocked by:** 01, 02（文案定稿后再写 README，避免两次改）

**Status:** ready-for-agent

- [ ] `README.md`「已知限制」补条目（每条一两句，写「为什么没有/对应面是什么」）：
  - 每专家 temperature / options 等生成参数：需宿主 AgentOptions 面支持，当前面只有 {provider, model, reasoningEffort?}，未支持不假装支持。
  - 运行时 hooks（tool-loop-guard、phase-reminder、cache-monitor 等上游 11 个 hook）：DSH 插件面无对应事件通道。
  - /killall 全局中止委派：无宿主面；停用委派走设置总开关。
  - council 聚合版（插件合成议员代理并聚合意见）：依赖宿主子代理消息面，未提供前为零机制配方（见委派说明的共识评审行）。
  - TUI sidebar / companion / ACP 外部代理：不适用（ACP 在 DSH 侧的对应面是 MCP 外部工具，已由外部工具 picker 覆盖）。
  - /preset 等命令族：配置由设置页承担，不设同名命令。
- [ ] `README.en.md` 同节同步（标题结构与条目一一对应，repo-hygiene 双语结构测试保持绿）。
- [ ] 不引用 `.scratch/` 内文件作为 README 链接目标。
- [ ] `npm run check` 全绿。

## Comments

- 依据：评审报告 §1 差异清单中「未移植且本仓判定不做/暂缓」的行（18、23-27、30-33 等）与「已知限制」节现有写法风格；spec 共同设计决策 3。
- 文字原则：陈述宿主依赖事实，不承诺未来；与 README 亮点节的「每专家独立模型+备选链」互为对照。
