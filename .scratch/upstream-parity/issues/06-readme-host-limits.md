# 06: P3 README 已知限制——宿主依赖与不可移植项说明

**What to build:** README「已知限制」节把上游 slim 有而本插件（因宿主面差异）没有或改形的能力写成明确说明，防止用户按上游心智模型报错。双语 README 结构同步（repo-hygiene 门禁要求标题结构一致）。

**Blocked by:** 01, 02（文案定稿后再写 README，避免两次改）

**Status:** done (implemented by lead in worktree feat-opencode-slim-review-report, 2026-12-14；commit 25993da；npm run check 410/410 green)

- [x] `README.md`「已知限制」补六条（每条一两句，写「为什么没有/对应面是什么」）：AgentOptions 生成参数、运行期 hooks、/killall、council 聚合版、TUI sidebar / companion / ACP 外部代理、/preset 命令族。
- [x] `README.en.md` 同节同步（标题结构一致、条目一一对应，repo-hygiene 双语结构测试保持绿）。
- [x] 不引用 `.scratch/` 内文件作为 README 链接目标（六条均为纯文字，无链接）。
- [x] `npm run check` 全绿（410/410）。

## Comments

- 依据：评审报告 §1 差异清单中「未移植且本仓判定不做/暂缓」的行（18、23-27、30-33 等）与「已知限制」节现有写法风格；spec 共同设计决策 3。
- 文字原则：陈述宿主依赖事实，不承诺未来；与 README 亮点节的「每专家独立模型+备选链」互为对照。
