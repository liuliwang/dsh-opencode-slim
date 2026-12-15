# 27: 方案行 ghost 钮与「默认」徽标

**What to build:** 页级卡方案行两处打磨：①三个图标钮（重命名/删除/新建）去边框改 ghost——28px 命中区不变，hover 显浅底，focus ring 不变；②出厂方案的下拉之后追加「默认」小徽标（复用只读 chip 样式），使重命名/删除为何置灰一眼可读；徽标直接复用既有键 schemeNameDefault（默认 / Default）——方案下拉对出厂方案本就显示「默认」，徽标与下拉名一致，零词典改动。置灰行为与置灰 title 注记不变。设计对照：`design/slim-delegation/img/settings.png` 页级卡方案行。

**Blocked by:** None（can start immediately）

**Status:** done（2026-12-15，人工验收通过：渲染台走查浅/深两主题全部状态屏，无问题）

- [x] 图标钮无边框、hover 浅底、focus ring 不变、命中区不变
- [x] 出厂方案徽标「默认/Default」出现在下拉之后；非出厂方案不出现
- [x] 徽标文案与方案下拉出厂方案名同键同值
- [x] 重命名/删除置灰行为与 title 注记不变
- [x] 测试断言徽标出现条件（schemeIsFactory）；既有 scheme-ui 测试保持绿

## Comments

- 依据：spec 增量决策 3；2026-12-15 定稿时用户改口径「出厂改成默认」，复用 schemeNameDefault，不新增键。
- 2026-12-15 实现：`-ib` 去边框改 ghost（`border:none`，圆角/28px 命中区/默认 focus ring 不动），新增 `-ib:not(:disabled):hover` 浅底走 `--dsw-alias-interactive-bg-hover`（fallback 与既有 -switch 同款写法，禁裸色值口径内）；hover 底只作用于可用钮——设计稿 `.slim-ib:hover` 未隔离置灰钮，此处刻意收窄，置灰行为与 title 注记零改动。出厂徽标复用 `-chip` 类 + 既有键 `schemeNameDefault`（零词典改动），条件 `page.schemeIsFactory`，插在方案下拉（`-menu`）之后、新建钮之前。TDD：`test/scheme-ui.test.js` 新增 2 测试（出现条件 + 非出厂不出现 + 徽标位置/同键文案断言）先红后绿；全量 `npm test` 407/407、`npm run check`（语法扫描 + 全量）绿。基线即 integration 最新（docs/settings-page-polish @ 3bcc714）。
