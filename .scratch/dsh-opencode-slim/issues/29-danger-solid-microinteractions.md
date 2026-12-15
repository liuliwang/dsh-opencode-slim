# 29: 删除确认红实底与微交互

**What to build:** 三处小改（spec 2026-12-15 增量决策 5+6）：①删除确认弹窗的确认钮升级红实底（error 底 + 反色字），取消钮保持 ghost；弹窗保持锚定 popover 形态不升居中模态；宿主无 danger-solid hover 令牌，不定义 hover 变色，focus ring 用宿主焦点令牌；②专家卡职责行加 title 属性承载职责全文（原生 tooltip，零 JS）；③插件设置分区 meta.title 统一「智能体团队」口径（若已对齐则为确认性断言）。设计对照：settings-detail.png 删除确认弹窗样张。

**Blocked by:** None（can start immediately）

**Status:** done（2026-12-15，人工验收通过：渲染台走查浅/深两主题全部状态屏，无问题）

- [x] 确认钮红实底、focus ring 正常；弹窗仍锚定触发行
- [x] 职责行 title 属性值 = 对应专家职责全文
- [x] meta.title 为「智能体团队」口径（中英一致）
- [x] 测试断言确认钮变体、title 属性、meta 口径；既有测试保持绿

## Comments

- 依据：spec 增量决策 5+6。
- 2026-12-15 实现：①`-btndanger` 升级红实底——`clientCssText` 尾部追加 ticket 29 段，`background/border` 走 `--dsw-alias-state-error-primary`、label 走 `--dsw-alias-label-primary-foreground`（覆盖 :124 旧红字 ghost 规则）；未定义 hover（宿主无 danger-solid hover 令牌），focus ring 沿用共享 `-btn:focus-visible`（`--dsw-focus-ring-color`），弹窗保持锚定 `-dialog` 形态不动；取消钮保持 ghost `-btn`。②`-aduty` 职责行加 `title` 属性，值取语言表 `agent.<id>.duty`（职责全文键；可见文本仍为 `brief` 速记），原生 tooltip 零 JS。③`locale/zh.json` / `locale/en.json` 的 `meta.title` 同步为「智能体团队」/「Agent team」，与 nav/title 口径一致（原「智能体委派」/「Agent Delegation」）。
- 测试：新增 4 个——确认钮变体/取消 ghost（scheme-ui.test.js）、实底令牌与无 hover/无自 focus 规则（client-interface.test.js，matchAll 取最后一条 `-btndanger` 规则=生效规则）、职责行 title=职责全文（client-interface.test.js，5 卡逐一断言）、meta 口径断言（manifest.test.js）。变体类断言在红前即绿（类名本就挂钮上，属结构保持测试），实底由 CSS 测试承载红门。
- 门禁：`npm test` 408/408 绿、`npm run check` 0 失败（408 测试）。
