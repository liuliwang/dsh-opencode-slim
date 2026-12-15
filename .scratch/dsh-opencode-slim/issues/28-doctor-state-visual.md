# 28: 自检行状态可视与运行态

**What to build:** 页级卡自检行微打磨（spec 2026-12-15 增量决策 4）：①结果块状态词上色——「正常」用宿主 success 色、「不可用」用宿主 error 色，状态词与前置圆点同色；②hint 缩进与圆点中心对齐，结果块行距统一 4px；③点「运行自检」后按钮文案变「运行中…」（既有 doctorRunning 键）并追加三点脉冲元素（4px 圆点，opacity 循环 1.2s 依次延迟 0.2s；`prefers-reduced-motion` 下静止）。不改自检探测逻辑与两 face 语义。设计对照：settings.png 自检行 + settings-detail.png 运行态样张。

**Blocked by:** None（can start immediately）

**Status:** ready-for-agent

**Status:** ready-for-human（实现完成，待 review / 人工验收）

- [x] 正常=success 色、不可用=error 色，状态词与圆点颜色一致
- [x] hint 缩进对齐圆点中心；结果块行距 4px
- [x] 运行中文案 doctorRunning + 三点脉冲；prefers-reduced-motion 下无动画
- [x] 面板层测试断言状态词类与运行元素；既有自检测试保持绿；禁裸色值扫描绿

## Comments

- 依据：spec 增量决策 4；状态词类与圆点 is-bad 同构（base + is-ok/is-bad）。
- 2026-12-15 实现：新类 `-docstate`（base + is-ok/is-bad，与 `-dot` 同构；is-ok/is-bad 逐字复用 `-dot` 基线 / `-dot.is-bad` 的同一 var() 表达式——state-success-primary / state-danger（fallback #e5484d），保证状态词与圆点解析到同一主题色；spec 文字里的 state-error 在客户端以圆点既有 danger 令牌为准，「同色」优先于字面令牌名）。`-doctorhint` 补 `margin:0;padding-left:14px`（圆点 8px + 间隙 6px，文字与判定文本对齐）、`-doctorline` 补 `margin:0`（行距唯一来源 = 容器 gap 4px）——按 ticket 21 段先例在 `clientCssText` 尾部追加 ticket 28 段覆盖，不动 ticket 04 段原规则。运行态按钮 children 改数组（jsxs）：running 时追加 aria-hidden 的 `-dotrun` 三点（4px currentColor 圆点，`@keyframes dsh-opencode-slim-dotpulse` 1.2s opacity 0.3↔1、依次延迟 0.2s；`@media (prefers-reduced-motion: reduce)` 下 `animation:none;opacity:1` 静止），可访问名保持 doctorRunning 文案。探测逻辑与两 face 语义零改动。新增测试 4 个（状态词类与 token 同构、运行三点元素、非运行态无脉冲、reduced-motion 与行距 CSS 存在性）；「禁裸色值」扫描扩展 @-rule 行（media/keyframes 行须携带插件前缀）。`npm test` 409/409 绿、`npm run check` 37 文件 0 失败。
