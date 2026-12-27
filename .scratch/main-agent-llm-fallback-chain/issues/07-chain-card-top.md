# 07: 设置卡样式统一并移至卡片区最上方

**What to build:** 「主会话备用链」分区渲染为与智能体卡片一致的全卡片样式，并从专家卡片之后移到卡片区最上方（pagecard 之后、专家区之前）。

**Status:** done

- [x] 样式统一（MainChainPanel 根元素改造）
  - 原：`-fbpanel` 内嵌面板 + `-cellcaption`/`-fbnote` 两行引导，视觉上比专家卡片低一级。
  - 新：根元素 `-card -mainchain`（locked 追加 `is-locked`），头部为 `-arow` 行——`-aname` 标题（mainChainCaption）+ `-aduty` 职责句（mainChainGuide）带原生 title tooltip，与 ticket 29 的专家卡头部模式一致；rows（`-fbrows`）、notes、添加按钮保持原结构。
- [x] 位置移到最上方
  - 渲染 push 从专家卡片循环之后移到 pagecard 关闭之后、svchint（ticket 12）之前——主会话自己的控制在专家区之前，用户 2026-12-27 提出的一致性+置顶要求。
- [x] 置灰选择器跟进
  - 锁定时 `is-locked` 挂在新 `-card` 根上，原 `-fbpanel.is-locked{opacity:.4}` 不再匹配，补 `-mainchain.is-locked{opacity:.4}`；智能体卡内嵌 fallback 面板（仍用 `-fbpanel`）不受影响。
- [x] 测试与门禁
  - main-chain-ui.test.js：mainPanel 助手改 `[class*="-mainchain"]` 选择器；215 行测试改名并新增卡片类断言与 compareDocumentPosition 顺序断言（链卡先于每张专家卡）。
  - client-interface.test.js：三处 `[class*="-card"]` 查询过滤 `-mainchain`；页面级按钮清单期望把「添加备用」从末尾移到「运行自检」之后。
  - fallback-settings-ui.test.js：两处 `-fbpanel` 计数 6→5。
  - `npm run check` 473/473 绿。
- [x] 实机部署
  - client.js 部署到 desktop profile 副本（pnpm 硬链接安装：先删目录项再拷新文件），重启桌面端生效。

## 实机反馈跟进（2026-12-27，review 时补记）

- 备选链块套灰壳（c53b7f8）：用户要求主链卡备选链块与专家卡灰面板同款——内层重套 `-fbpanel`（locked 同 `is-locked`），conv 两格留在裸卡上；标题行加 `-acode` orchestrator。
- 长简介改 ？ 弹层（ecfc4e1）：上文「-aduty 职责句带原生 title tooltip」的头部模式已被替代——标题行改「主智能体 orchestrator」（`-aduty` span 移除），mainChainGuide 经 HelpPopover ？ 触发显示（参照智能体优先行）。本节为准。
