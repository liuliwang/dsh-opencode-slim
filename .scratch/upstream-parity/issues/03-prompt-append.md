# 03: P1 每专家 prompt 定制——promptAppend 单轨追加

**What to build:** 上游 slim 支持 inline prompt / @文件 / 内置+append 三轨定制；DSH 无 `<agent>.md` 约定，落单轨：每个专家指派新增 `promptAppend` 字符串字段（追加到出厂提示词之后的自定义指令），专家卡加「补充指令」多行文本框，委派时专家分区 prompt = 出厂 prompt + RETURN_CONVENTION +（非空时）追加段。运行期重派的子代理同样携带追加段。

**Blocked by:** None（can start immediately，但建议在票 05 之前合入，避免 AssignmentSchema 冲突）

**Status:** done (implemented by lead in worktree feat-opencode-slim-review-report, 2026-12-13；npm run check 393/393 green)

- [x] `config.js`：`defaultAssignment` 增 `promptAppend: ''`；`normalizeAssignment` 把非 string 矫回 `''`（原样保留字符串，不 trim 存储）；`applyAction` 增 `setPromptAppend`（走 `withSpecialistField`，agent ∈ AGENT_IDS，value 为 string，任意长度）；`client.js` 镜像逐字同步（parity 守住）。
- [x] `index.js` `AssignmentSchema` 增 `promptAppend: z.string().default('')`。
- [x] `delegation.js`：`pendingChildren` 条目增 `promptAppend`（`reserveChild(childId, code, externalTools, promptAppend)`，delegation.js:999）；`attachSpecialistSection(agent, code, promptAppend)` 非空时 `prompt += '\n\n' + promptAppend.trim()`（delegation.js:819-824）；execute 与 `armRuntimeRespawn`（delegation.js:465、657）都从现读 assignment 取值传入。
- [x] `client.js` 专家卡备选子行下方新增整行：caption「补充说明」/ "Extra instructions" + 多行 textarea + 显式「保存说明」按钮（保存后 2s 内显示「已保存」；再次编辑立即恢复）；textarea 非受控（`defaultValue` + `onInput` + key 携带存储值重挂载，与方案对话框同一模式）；值经 `setPromptAppend` 动作。
- [x] A 层测试：归一化默认/修复（config.test.js:215）；`setPromptAppend` 写入与方案复制存活（:233-248）；专家分区追加段 verbatim、空值字节等同基线（delegation.test.js:421、438）；重派子代理携带最新 assignment 的追加段（:459-492）。
- [x] B 层测试：fallback-settings-ui.test.js 四个新测试（verbatim 存储、折叠回写后禁用+已保存+重挂载显示存储值、停用专家置灰、en 文案）；client-interface.test.js 按钮清单补「保存说明」。
- [x] 主 spec「B. 配置」指派字段表补 promptAppend 行；`npm run check` 全绿（393/393）。

## Comments

- 依据：上游 `docs/research/upstream/src__agents__orchestrator.ts:20-36`（resolvePrompt：inline > file > builtin，append 追加语义）与 `:39-76`（buildOrchestratorPrompt 追加段位置在正文之后）；评审报告 §1 差异 19（prompt 定制三轨）；spec 共同设计决策 1（单轨）。
- 追加位置定在 RETURN_CONVENTION 之后（最靠近委派出口），与上游「append 最后生效」语义一致；不 trim 内部换行，保留用户排版。
- textarea 与现有控件同样走插件自绘 + 主题变量（--dsw-alias-*），禁裸色值（workspace 指令）。
- as-built 与原设计两处偏离（2026-12-13，lead 实测后定案）：①caption 用「补充说明」而非「补充指令」（按钮成对出现更自然）；②提交时机从 change/blur 一次性写入改为显式保存按钮——受控 textarea 的合成 input 事件在本测试 harness（happy-dom + React 19）不触发 React 的 onChange 变更检测（input 与 textarea 均如此，探针 .scratch/probe-textarea*.mjs 已验证；2026-12-14 确认留档——探针的删除路径被 Composer Plus 删除护栏拦截（用户批准语两轮均不放行），改为由维护者手动删除，文件保留在 .scratch/ 与 repo 根，均为未跟踪状态），非受控 + onInput 是 scheme-ui.test.js 早已验证的唯一可行路径，顺带换来显式保存语义（上游 TUI 也是显式提交）。
- 2026-12-15 closure：本票实现的 promptAppend 全链（字段/动作/UI/委派追加）已被 ADR 0009 整体移除（worktree feat-remove-subagent-notes），「共同设计决策 1 定制面单轨」随之作废。本文件留作历史记录——为何做过见本票，为何没了见 docs/adr/0009-remove-prompt-append.md。
