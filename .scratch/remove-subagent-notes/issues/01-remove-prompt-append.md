# 01: 移除每专家「补充说明」（promptAppend）全链

**What to build:** 按用户决策（grill 访谈 2026-12-15），把票 03 引入的 `promptAppend` 从插件设置页整体拿掉：专家卡的补充说明编辑器行（textarea + 保存按钮）、`setPromptAppend` 动作、配置字段与 schema、委派时的追加段注入一并移除；对含残留字段的存量配置做静默清洗（读到 schema-valid 形状即丢弃该键，模式与 ADR 0008 旧槽迁移一致），不做迁移保留。定制面收窄为「选模型 / 选档位 / 选专家」，方案管理仍由设置页承担，不引入任何暗配置通道。

**Blocked by:** None（直接建在 main 顶 30a9589 之上，worktree feat-remove-subagent-notes）

**Status:** done (implemented by lead in worktree feat-remove-subagent-notes, 2026-12-15；npm run check 402/402 green)

- [x] ADR：`docs/adr/0009-remove-prompt-append.md`（决策、理由、后果、替代方案否决记录）。
- [x] `config.js`：`defaultAssignment` 删 `promptAppend`；`normalizeAssignment` 显式 `delete out.promptAppend;`（带 ADR 0009 注释）；`applyAction` 删 `setPromptAppend` 分支；头注释与 `planWrite` 注释同步。
- [x] `client.js`：`-aprompt` CSS 规则、镜像 defaultAssignment/normalize、`setPromptAppend` action 路由、视图载荷两个键、专家卡编辑器 UI 块、zh/en 文案键（补充说明/保存说明/已 saved 三键 × 2 语言）、props 与 actions 映射全删；镜像 normalize 同样显式 delete。
- [x] `index.js`：`AssignmentSchema` 删 `promptAppend` 行。
- [x] `delegation.js`：`reserveChild` 签名缩回 `(childId, code, externalTools)`，execute 与 `armRuntimeRespawn` 两个调用点同步；`attachSpecialistSection(agent, code)` 删追加段；`pendingChildren` 条目与 `wireDelegation` attach 调用同步。
- [x] 测试同步 6 文件：config.test.js（票 03 块 + fixture）、delegation.test.js（追加段 verbatim / 重派携带 / observer fallback 三个票 03-05 测试 + fake reserveChild 签名 + fixtures）、fallback-settings-ui.test.js（captions 数组、 recording helper、编辑器整块 63 行）、client-interface.test.js（文案字典断言、按钮清单删「保存说明」）、parity.test.js / model-effort.test.js（fixture）。
- [x] 历史留痕：`.scratch/upstream-parity/issues/03-prompt-append.md` 与主 spec「共同设计决策 1」各补 2026-12-15 closure 备注（指向 ADR 0009）；README.md / README.en.md「明确不支持」清单各加一行。

## Comments

- 决策依据：docs/adr/0009-remove-prompt-append.md；用户确认记录见本 worktree 会话（「同意，立 ADR 0009，两处历史文件补 closure 备注，README 中英各加一行不支持条目」「确认，开工」）。
- 存量配置清洗走读取路径（normalize），存储里的旧键不会报错也不会再被读取；`typert.js` 四处 `sourceLocation` 行号因 index.js 删行同步 -3（唯一非预期牵连）。
- 门禁：`npm run check` 402/402（首跑 401/1 失败即上述 sourceLocation 漂移，修正后全绿）。
