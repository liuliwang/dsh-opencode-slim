# 29: 删除确认红实底与微交互

**What to build:** 三处小改（spec 2026-12-15 增量决策 5+6）：①删除确认弹窗的确认钮升级红实底（error 底 + 反色字），取消钮保持 ghost；弹窗保持锚定 popover 形态不升居中模态；宿主无 danger-solid hover 令牌，不定义 hover 变色，focus ring 用宿主焦点令牌；②专家卡职责行加 title 属性承载职责全文（原生 tooltip，零 JS）；③插件设置分区 meta.title 统一「智能体团队」口径（若已对齐则为确认性断言）。设计对照：settings-detail.png 删除确认弹窗样张。

**Blocked by:** None（can start immediately）

**Status:** ready-for-agent

- [ ] 确认钮红实底、focus ring 正常；弹窗仍锚定触发行
- [ ] 职责行 title 属性值 = 对应专家职责全文
- [ ] meta.title 为「智能体团队」口径（中英一致）
- [ ] 测试断言确认钮变体、title 属性、meta 口径；既有测试保持绿

## Comments

- 依据：spec 增量决策 5+6。
