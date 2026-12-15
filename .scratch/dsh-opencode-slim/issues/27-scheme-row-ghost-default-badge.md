# 27: 方案行 ghost 钮与「默认」徽标

**What to build:** 页级卡方案行两处打磨：①三个图标钮（重命名/删除/新建）去边框改 ghost——28px 命中区不变，hover 显浅底，focus ring 不变；②出厂方案的下拉之后追加「默认」小徽标（复用只读 chip 样式），使重命名/删除为何置灰一眼可读；徽标直接复用既有键 schemeNameDefault（默认 / Default）——方案下拉对出厂方案本就显示「默认」，徽标与下拉名一致，零词典改动。置灰行为与置灰 title 注记不变。设计对照：`design/slim-delegation/img/settings.png` 页级卡方案行。

**Blocked by:** None（can start immediately）

**Status:** ready-for-agent

- [ ] 图标钮无边框、hover 浅底、focus ring 不变、命中区不变
- [ ] 出厂方案徽标「默认/Default」出现在下拉之后；非出厂方案不出现
- [ ] 徽标文案与方案下拉出厂方案名同键同值
- [ ] 重命名/删除置灰行为与 title 注记不变
- [ ] 测试断言徽标出现条件（schemeIsFactory）；既有 scheme-ui 测试保持绿

## Comments

- 依据：spec 增量决策 3；2026-12-15 定稿时用户改口径「出厂改成默认」，复用 schemeNameDefault，不新增键。
