# 26: 备选链面板可视化（移除钮图标化 + 空态引导）

**What to build:** 专家卡底部「备选模型链」从当前无样式的默认堆叠（结构已在，issue 17/ticket 05 落的面板骨架）升级为 spec 2026-12-15 美化定稿的面板：全宽浅底内嵌面板（border + 圆角 + 内距），首行 caption「备选模型链」；每条链一行——序号圆徽标 + 备选模型/备选强度两下拉均分一行（无列 caption，语义靠 aria-label）+ 行尾移除钮；移除钮由「移除」文字钮改为 22px × ghost 图标钮（hover 转红，aria-label 保留 `agent.name · 移除 n` 格式）；面板下方全宽虚线「添加备选」条，hover 转蓝；空态只显示引导句「主模型不可用时按顺序改用备选。」（新双语键 fallbackEmptyGuide）+ 添加条；满 3 条时注记「最多 3 条，已满」且添加钮禁用（禁用而非隐藏）；锁定组整面板置灰、锁定注记不变。只改结构与样式，不动链数据流、写回与锁定推导。设计对照：`design/slim-delegation/img/` 的 settings-detail.png（面板三态样张）与 settings.png / settings-fill.png。中英双语。

**Blocked by:** None（can start immediately——面板结构已在，纯样式与小幅改构）

**Status:** done（2026-12-15，人工验收通过：渲染台走查浅/深两主题全部状态屏，无问题）

- [x] 空备选链的专家卡只显示引导句与虚线添加条，无行区
- [x] 每条链一行：序号徽标 + 模型/强度两下拉均分 + × 移除钮（hover 红，aria-label 保留既有格式）
- [x] 满 3 条时「最多 3 条，已满」注记出现且添加钮 disabled
- [x] 锁定组面板置灰、锁定注记文案不变
- [x] fallbackEmptyGuide 双语入语言表；英文界面显示英文
- [x] 面板层渲染测试按新结构断言（行/徽标/×钮/空态句/满态禁用）；issue 15/17 既有测试保持绿；禁裸色值扫描绿

## Comments

- 依据：spec-settings-redesign「增量：设置页美化定稿（2026-12-15 grilling 增量）」决策 1+2 与图纸类→客户端类映射表。
- 2026-12-15 实现：client.js 语言表新增 `fallbackEmptyGuide`（zh「主模型不可用时按顺序改用备选。」/ en「Used in order when the primary model is unavailable.」）。移除钮由 `-btn -fbremove` 文字钮改为 22px ghost × svg 图标钮（class 只留 `-fbremove`，aria-label 保留 `agent.name · 移除 n`）；添加条去 `-btn` 只留 `-fbadd`（全宽 dashed，hover 转蓝）；空态渲染 `-fbnote` 引导句替代行区；锁定组面板加 `is-locked` 置灰（锁定注记文案不变）。CSS 走 `clientCssText` 尾部新增 ticket 26 段：`-fbpanel`（bg-embed 浅底 + border-l3 + 圆角 8 + 内距 10/12）、`-fbrows`、`-fbentry`（两下拉 flex:1 均分，trigger 放开 max-width）、`-fbno` 16px 徽标、`-fbremove` hover 转红（hover-danger / state-error）、`-fbadd`、`-fbnotes`、`-fbnote`，全部 alias 变量无裸色值。旧 ticket 21 的 `-asub` 两列缩进行按 spec 决策 1 改为普通块（缩进 border-left 随之移除）。derive / 写回 / 锁定推导零改动。
- 新增面板层测试 4 个（空态引导句无行区、行结构徽标+每行两下拉+×图标钮 aria 格式、is-locked 开关、双语引导句 + en aria 格式）；`npm test` 409/409 绿、`npm run check` 409/409 绿（禁裸色值扫描与 switch/btn focus-visible 断言同绿）。
