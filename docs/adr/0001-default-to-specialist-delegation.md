# 默认隐藏 subagent，保留 fork 与 workflow

插件新增「专家委派优先」开关并默认打开：主会话的 `subagent` 被工具掩码隐藏，路由说明倾向 `orchestrator`；`subagent_fork`、`workflow` 与消息族工具保留。专家子代理则隐藏全部三个 spawn 工具。选择只禁 `subagent` 而不是全家，是因为「随手起一个任意子代理」和「继承当前上下文续跑 / 脚本级扇出」是两种不同用途：前者可由五类专家替代，后者没有专家版对应物，全禁会让升级即丢能力且没有退路；保留两条后门换来默认开也不会被用户当成插件故障。

**Considered Options**

- 全禁三个 spawn 工具：出口唯一，但默认开即删掉 fork 与 workflow 能力，属于用户可感知的破坏。
- 纯提示词软策略：零能力损失，但「只能委派给专家」不成立，模型仍可按旧习惯调用 `subagent`。

**Consequences**

- 默认配置下 `subagent` 从工具面消失；升级后模型可能先撞一次 `UNKNOWN_TOOL`，需要路由说明兜住。
- 「只能 5 个」仅在常规新建代理路径成立；`subagent_fork` 与 `workflow` 仍能生成 5 类之外的代理，这是有意保留的自由度。

> 2026-12-20 补注：委派工具已由 `slim_delegate` 更名为 `orchestrator`（ticket 34），本决策不受影响。
