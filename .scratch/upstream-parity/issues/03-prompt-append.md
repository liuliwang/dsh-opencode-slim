# 03: P1 每专家 prompt 定制——promptAppend 单轨追加

**What to build:** 上游 slim 支持 inline prompt / @文件 / 内置+append 三轨定制；DSH 无 `<agent>.md` 约定，落单轨：每个专家指派新增 `promptAppend` 字符串字段（追加到出厂提示词之后的自定义指令），专家卡加「补充指令」多行文本框，委派时专家分区 prompt = 出厂 prompt + RETURN_CONVENTION +（非空时）追加段。运行期重派的子代理同样携带追加段。

**Blocked by:** None（can start immediately，但建议在票 05 之前合入，避免 AssignmentSchema 冲突）

**Status:** ready-for-agent

- [ ] `config.js`：`defaultAssignment` 增 `promptAppend: ''`；`normalizeAssignment` 把非 string 矫回 `''`（trim 外侧空白但不空串化中间内容）；`applyAction` 增 `setPromptAppend`（agent ∈ AGENT_IDS，value 为 string，任意长度，空串=清除）；`client.js` 镜像逐字同步（parity 守住）。
- [ ] `index.js` `AssignmentSchema` 增 `promptAppend: z.string().default('')`（否则宿主 volatile commit 拒写）。
- [ ] `delegation.js`：`pendingChildren` 条目增 `promptAppend`（reserveChild 签名扩展）；`attachSpecialistSection(agent, code, promptAppend)`——非空时 text = `buildSpecialistPrompt(code) + '\n\n' + promptAppend.trim()`，空时行为与现状一致；`createDelegateTool` execute 从现读 assignment 取值传入；`armRuntimeRespawn` 重派时同样传入（新读 assignment）。
- [ ] `client.js` 专家卡备选子行下方新增整行：caption「补充指令」+ 多行 textarea（控件自写，主题变量，无 label 关联可访问名）；zh `promptAppendLabel: '补充指令'`、placeholder「追加到出厂提示词之后的自定义指令（留空则不改）」，en 等义；commit 时机与现有一致（change/blur 一次性写入，不逐键写版本）；值经 `setPromptAppend` 动作。
- [ ] A 层测试：归一化默认/修复；`setPromptAppend` 写入与清除；fake-host 委派带 promptAppend 的专家 → 专家分区含追加段、不带时不含；重派子代理分区同样含追加段。
- [ ] B 层测试：textarea 渲染现值、blur 提交、停用专家卡仍可编辑（配置存活语义，与模型下拉一致）；parity 测试绿。
- [ ] 主 spec「B. 配置」指派字段表与「C. 专家目录」各补 promptAppend 一句；`npm run check` 全绿。

## Comments

- 依据：上游 `docs/research/upstream/src__agents__orchestrator.ts:20-36`（resolvePrompt：inline > file > builtin，append 追加语义）与 `:39-76`（buildOrchestratorPrompt 追加段位置在正文之后）；评审报告 §1 差异 19（prompt 定制三轨）；spec 共同设计决策 1（单轨）。
- 追加位置定在 RETURN_CONVENTION 之后（最靠近委派出口），与上游「append 最后生效」语义一致；不 trim 内部换行，保留用户排版。
- textarea 与现有控件同样走插件自绘 + 主题变量（--dsw-alias-*），禁裸色值（workspace 指令）。
