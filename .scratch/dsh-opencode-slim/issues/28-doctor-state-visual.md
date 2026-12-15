# 28: 自检行状态可视与运行态

**What to build:** 页级卡自检行微打磨（spec 2026-12-15 增量决策 4）：①结果块状态词上色——「正常」用宿主 success 色、「不可用」用宿主 error 色，状态词与前置圆点同色；②hint 缩进与圆点中心对齐，结果块行距统一 4px；③点「运行自检」后按钮文案变「运行中…」（既有 doctorRunning 键）并追加三点脉冲元素（4px 圆点，opacity 循环 1.2s 依次延迟 0.2s；`prefers-reduced-motion` 下静止）。不改自检探测逻辑与两 face 语义。设计对照：settings.png 自检行 + settings-detail.png 运行态样张。

**Blocked by:** None（can start immediately）

**Status:** ready-for-agent

- [ ] 正常=success 色、不可用=error 色，状态词与圆点颜色一致
- [ ] hint 缩进对齐圆点中心；结果块行距 4px
- [ ] 运行中文案 doctorRunning + 三点脉冲；prefers-reduced-motion 下无动画
- [ ] 面板层测试断言状态词类与运行元素；既有自检测试保持绿；禁裸色值扫描绿

## Comments

- 依据：spec 增量决策 4；状态词类与圆点 is-bad 同构（base + is-ok/is-bad）。
