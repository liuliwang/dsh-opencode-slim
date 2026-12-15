# 30: 设置页美化视觉验收与门禁收尾

**What to build:** 票 26–29 全部合入后的整体验收与收口：实机渲染设置页对照图纸三屏（`design/slim-delegation/img/` 的 settings.png / settings-fill.png / settings-detail.png）逐屏比对——浅深两主题、1280 与 768 幅面；发现的小偏差就地修掉，成块的偏差回开对应票。最后跑全量门禁。

**Blocked by:** 26 备选链面板可视化、27 方案行 ghost 钮与「默认」徽标、28 自检行状态可视与运行态、29 删除确认红实底与微交互（共享同一 CSS 尾段与设置页，需合入后一次整体比对）

**Status:** ready-for-agent

- [ ] 全量测试与 check 门禁绿（含禁裸色值扫描）
- [ ] 实机浅深两主题逐屏对照三张图纸无明显偏差（1280 与 768）
- [ ] issue 15/17/21/22 既有测试保持绿

## Comments

- 依据：spec 增量收尾口径；出图命令 `node scripts/render-design-shots.mjs settings` 可重出图纸作比对基准。
