# 08: 主会话链卡增加对话路由只读展示

**What to build:** 链卡对齐专家卡的信息密度——标题改「主智能体设置」，卡内增加「模型 / 推理强度」两格只读展示（取主会话最近一个完成轮次实际使用的路由，暂无观察时空态提示）；不设外部工具格（主会话工具不归本插件管）。用户 2026-12-27 提出的第三轮要求（m00361）。

**Status:** done

- [x] 观察与存储（fallback-chain.js + fallback-store.js）
  - 捕获点：`agent/request-finish` 非 error 分支调 `captureConversationRoute(payload, sessionId)`，守卫顺序 = 有 store → 主会话（parentSession 头缺席）→ 非 aborted → finish config 的 routeKey 与该会话最近一次 LOOP 派发的 `observed` key 一致；全部 no-op 降级，异常 warn 不影响轮次。
  - reroute 排除机制：重派 clone 再派发会再次过 `llm/stream` 监听器、用备份腿 key 覆盖 `observed`，而重派轮的 finish 仍报主身份 → key 不匹配 → 该轮不盖章（避免"下一个对话用什么"说谎）。
  - `observed.set` 位于 rounds 守卫**之前**（isLoop 判定之后）：干净轮次（当步无失败、无 round）也必须进观测，否则卡片永远显示空态——实现评审时发现并修正（原位置在 rounds 守卫后，干净轮次被 early-return 挡掉）。
  - `observed` 清理：finish 成功消费 + session/event 的 turn/start、step/start、session/disposed 三事件统一 `observed.delete`，无界增长防线。
  - 存储：fallback-store.js 新增内存槽 `conversationRoute` + `noteConversationRoute`（clamp + 时间戳，最后观察覆盖）+ `readConversationRoute`；**不动 domain schema v1**——重启后下一轮重观察重盖章，迁移成本不值。
- [x] 传输与 schema 三处一致
  - index.js `snapshotOf` 返回值加 `conversation: this.fallbackStore?.readConversationRoute?.() ?? null`（与 chainSupported 同路进 services 快照）；构造器加 `_captureNotify` + `notifyCapture()`，watch 循环 register 后挂接、finally 摘除——每次捕获推动 watch 立即重推快照。
  - typert.js：zod snapshot schema 与两个 JSON schema（snapshot/watch face）加 `conversation`（object{provider,model,effort,at}.nullable，required）；四处 sourceLocation 随 index.js 行号漂移同步更新。
  - config.js `normalizeServiceSnapshot` 加 `conversation`（clamp，provider/model 空则 null）。
- [x] 页面渲染（client.js）
  - 词条：`mainChainCaption` zh「主智能体设置」/en「Main agent settings」；新增 `mainChainConversationUnknown`（空态）与 `mainChainConversationHint`（只读说明）。
  - MainChainPanel：arow 头之后插 `-agrid is-two` 两 `-cell`（模型 / 推理强度 caption），各放一个 `disabled: true` 的 Dropdown——entries 空、currentLabel = 解析后的模型标签或空态文案；触发器 aria-label 用长标签 `主智能体设置 · 模型`（与 menuLabel 同构），避免与专家格 `getAllByRole(name '模型')` 精确同名导致现有索引式查询漂移；`-fbnotes` 里一条只读 hint。
  - 解析链：page builder 在 chainSupported 之后取 `conversationRoute`，经 findCatalogModel / effortTiers / copy.defaultEffort 映射成 {modelLabel, effortLabel} 下发；normalizeConversationRoute var 风格落 config.js 同名约定。
- [x] 测试与门禁（476/476 绿）
  - fallback-chain.test.js：fake host 的 `ctx.llm.stream` 改为「先派发事件再进汇」镜像生产重入语义（终端汇会让 reroute 覆盖观测失效，测试基建跟进）；新增 3 个票 08 测试——干净轮次盖章 + hook 回执 + 无派发 finish 不重盖；子代理/aborted/重派轮不盖章；store 或 hook 抛错降级不影响轮次（warn 一次）。
  - typert.test.js：5 处夹具补 `conversation: null`（parse 输入与 deepEqual 期望）。
  - external-tools.test.js：normalizeServiceSnapshot 两处期望补 `conversation: null`。
  - client-interface.test.js：页面按钮清单在「运行自检」与「添加备用」之间插入两个「主智能体」条目。
  - model-effort-ui / fallback-settings-ui 的索引式查询因长 aria-label 改名自动恢复，无需改动。
- [x] 实机部署
  - 全部运行时文件（client/config/index/typert/fallback-chain/fallback-store/root-context/specialists/delegation.js）同步到 desktop profile 副本（Remove-Item 断硬链接 + Copy-Item），SHA256 逐一校验一致；重启桌面端生效。

## 实机反馈简化（2026-12-27，用户：「主模型能否直接显示跟随主会话？」）

实时读主会话「当前配置」在插件侧做不到（拿不到宿主配置，只能观察完成轮次），固定文案是唯一可行且语义最直白的表达。两格 currentLabel 改为复用既有词条 `followMain`（「跟随主会话」/Follows the main session），观察数据面整体拆除——数据面只服务当前需求，无消费者的 capture 管线不留：

- fallback-chain.js：`captureConversationRoute`、`observed` Map（声明/盖章/清理）、非错误分支的 capture 调用全删；`hooks` 参数整体删除（唯一消费者是 capture），签名回到 `wireFallbackChain(ctx, config, capability, store)`；store 保留（ticket 02 重派记录仍在用）。
- fallback-store.js：`conversationRoute` 内存槽与 `noteConversationRoute`/`readConversationRoute` 删。
- index.js：`notifyCapture`/`_captureNotify`/`chainCaptureNotify` 挂接链与 snapshotOf 的 `conversation` 字段删。
- typert.js：zod schema 与两处 JSON schema 的 `conversation` 删（required 恢复三项）；sourceLocation 随 index.js 行号（snapshot 281 / watch 532）重新校准。
- config.js：`normalizeConversationRoute` 与快照 `conversation` 字段删。
- client.js：page builder 的 conversationRoute 解析块删；词条 `mainChainConversationUnknown` 删、`mainChainConversationHint` 改「跟随主会话，在宿主模型设置中调整」。
- 测试：票 08 三个观察测试删（fake host 的 llm.stream 重入镜像保留——那是生产重入语义本身，注释去 ticket 08 提法）；typert/external-tools 夹具同步；门禁 473/473 绿。
- 部署：9 个运行时文件再同步 desktop profile，SHA256 校验一致。

## 实机反馈跟进（2026-12-27，review 时补记）

- 标题精简 + ？弹层（ecfc4e1）：标题「主智能体设置orchestrator」挤排，改「主智能体 orchestrator」（新词条 `mainAgentName`/`mainChainHelpLabel`；aria-label 前缀仍用 mainChainCaption）；mainChainGuide 从标题旁长句改经 HelpPopover ？ 触发（参照智能体优先行），？ 钮 toggle 开合。main-chain-ui 补弹层开合断言；client-interface 按钮清单补 ？ 触发钮（第三个「主智能体」）。
- helppop 宽度修复（59ae464）：`-helppop` 绝对定位无显式宽度，shrink-to-fit 塌到 24px 宿主按钮宽度，中文一字一行竖排（智能体优先行的弹层同受此 CSS 支配，一并修复）；`width:min(420px,90vw)` 配合既有 max-width。
