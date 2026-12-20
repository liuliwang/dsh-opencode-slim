# 14: 专家委派优先（默认隐藏通用 `subagent`）

**What to build:** 在设置页加一个默认开启的「专家委派优先」开关，并在宿主半按开关实时隐藏主会话的通用 `subagent` 工具，让委派默认只走 `slim_delegate`；`subagent_fork`（继承当前对话继续）与 `workflow`（脚本级并行扇出）保留，因为五类智能体没有对应能力。插件自己启动的每个子代理一律叶化：看不到 `subagent` / `subagent_fork` / `workflow`，无论开关状态。

**Blocked by:** 02（设置页骨架，done）

**Status:** done（2026-12-11）

- [x] 配置：`specialistsFirst` 布尔字段（volatile，默认 `true`）；纯层 `defaultConfig` / `normalizeConfig` / `applyAction` / `planWrite` 双份（宿主与界面内联）同步；`toggleSpecialistsFirst` 动作与单字段写入。
- [x] 宿主半：主会话 attach 时按 `liveNow() && specialistsFirst` 对自身作用域下 deny 掩码 `['subagent']`；`loader/volatile-update` 后重算（开/关实时切换，开关关闭时 lift 掩码）；scope 死亡时清理。
- [x] 宿主半：插件子代理（`pendingChildren` 命中）一律 deny `['subagent','subagent_fork','workflow']`；只读子代理的允许列表不变。
- [x] 委派说明：开关开启时末尾追加一段，指向 `subagent_fork` / `workflow`；关闭时不出现。
- [x] 设置页：总开关下方新行「专家委派优先」及中英文说明；总开关关闭时置灰（复用 `-muted`），自身开关实时写回。
- [x] 文档：`README` 设置表与「Using delegation」；`GLOSSARY` 新增专家委派 / 通用委派 / 专家委派优先；ADR `docs/adr/0001-default-to-specialist-delegation.md`；spec B/G/H 与测试决策同步。
- [x] 测试：config（默认值、往返、写计划）、client-interface（7 个开关、文案、总开关关闭态）、host-half（五个 volatile 字段）、readonly-tools（主会话 deny、子代理叶化、开关关闭时无掩码、关闭态创建补挂载、实时 lift/restrict）；`npm test` 全绿（318）。

## Comments

- 来源：2026-12-11 grilling，用户裁决「单开关：专家委派优先默认开；开启后只否定 `subagent`，保留 fork/workflow；专家子代理 deny 三件」。设计取舍与替代方案见 ADR 0001（双开关、全隐藏整族、只改提示词三条被否）。
- 实现口径：掩码用 `restrict({ deny })` 而不是隐藏工具注册；宿主工具 DSL 的 restrict 在作用域内与已有 allow 掩码取交集，从下一次工具组装生效，返回 disposer 解除；名称未知时静默降级（旧宿主）。
- 已知边界：`subagent_fork` / `workflow` 仍可起子代理（用户裁决保留）；叶化由子代理侧 deny 保证，不依赖父侧。
- 观测到的宿主行为：`Config` 字段以 accessor 形式注入 `apply(ctx, config)`，宿主半读 `config.specialistsFirst?.get?.()`；`buildRoutingText` 第二参数保持默认 `false`，旧调用方不受影响。
- 收尾审查（2026-12-11）三条 finding 的修复：①补实时切换测试（总开关/专家开关互切时掩码 lift/restrict）；②关闭 delegation 时创建的主会话在切回时补挂载（`pendingParents` 有界 FIFO ≤50，`syncParentSurfaces` 内挂载）；③主会话作用域 `restrict` 的实机效果仍需重启桌面后人工验证。测试 316 → 318。
- 2026-12-20（ticket 32 实现附注）：hatch 指路职责已随路由优先级条款移入两分支共用的纪律区，分支注只留一句——若后续再动 generic-subagent 出路文案，先看 ticket 32 的共用条款。
