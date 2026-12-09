# 06: 委派：slim_delegate、委派说明与智能体提示词

**What to build:** 这是插件的主干线。总开关打开时，用户在普通会话里让主智能体把一件事交给某个智能体（或者主智能体自己决定委派）：主智能体的工具里有 `slim_delegate`，选项里列着每个已启用的智能体和一句职责；调用后立刻返回「已经派给谁」，随后一个全新的子代理带着该智能体的提示词开始工作，它的最终回答在主会话里以完成通知出现。这张 ticket 里所有智能体都跟随主会话的模型；指派模型由 07 交付，工具限制由 08 交付。关掉总开关或停用全部智能体，工具和委派说明都消失。

**Blocked by:** 02（设置页分区、总开关与配置层）

**Status:** done (implemented by implementer-06, merged to integration/slim @8a54357, lead 2026-12-09；91 tests green；真实会话实测延至 ticket 09 集中验收)

- [x] 总开关打开且至少一个智能体启用时，主会话里主智能体的工具里有 `slim_delegate`：`agent` 是已启用智能体的枚举，每个值带一句英文职责说明；`task` 必填；`cwd` 可选。
- [x] 调用后立即返回：智能体代号、子代理名、实际使用的模型（此时恒为跟随主会话），并说明结果稍后以完成通知送达。
- [x] 被委派的子代理是全新上下文（看不到主会话的对话）；名字是智能体代号，重名时依次加 `-2`、`-3`；标签是「智能体名 · 任务首行」；它的系统提示词里有该智能体的提示词分区。
- [x] 子代理的最终回答以完成通知出现在主会话；可以同时发起多个委派，互不阻塞。
- [x] 主会话的系统提示词里有委派说明：紧跟在内置 `subagent` 工具说明之后（顺序取宿主给出的该分区顺序 +1，不写死数字），只列出已启用的智能体，内容符合 spec「G. 委派说明」。
- [x] 有父会话的子代理，既没有 `slim_delegate` 也没有委派说明；总开关关闭或五个智能体全部停用时，两者都不注册；在设置页改动之后，下一轮对话就生效，不用重启。
- [x] 五个提示词从 upstream 原文移植：保持英文，按 spec「C. 智能体目录」改写成 DSH 语境，末尾加统一的返回约定；NOTICE 与 README 的来源声明仍然成立。
- [x] 子代理的组装在它的第一次请求发出之前完成，按预先保留的子代理 id 匹配「这是本插件启动的子代理」（spec「E. 子代理组装」的提示词一步）。
- [x] A 层测试覆盖：注册条件（总开关、全部停用、有父会话）；枚举与职责说明；启动参数（后端、标签、名字、投递方式、预先保留的 id）；提示词分区只加给本插件启动的子代理；返回内容的形状。
- [ ] 已装进当前 Desktop profile，在真实会话里委派成功一次（例如派给侦察一个只读的小任务），完成通知回到主会话。

## Comments

- 依据：spec「C. 智能体目录」「D. 委派工具」「E. 子代理组装」「G. 委派说明」「I. 宿主半接线要点」；`research/dsh-wiring.md`（子代理启动接口与内置工具的做法）、`research/dsh-tools-and-prompts.md`（工具定义的形状、提示词分区接口、内置工具实现示例）、`research/dsh-config-facts.md`（子代理组装接口）、`research/dsh-buildfree-plugin.md` R1（`agent/created` 的调用形状）；upstream 提示词原文在 `research/upstream/`。
- 已知事实：提示词分区通过智能体自己的作用域注册，全局注册会进到每一个智能体；同名全局分区会抛错；`exec` 里取参数用 `exec.arguments`；工具定义必须带 `output`。
- 未决项：智能体作用域的键值怎么取（需要限制工具时才用到，留给 08）。
- 这张 ticket 与 03、04、05 互不依赖，可以并行；它只动宿主半、提示词和 README 的用法一节。
- **交付注记（implementer-06, 2026-12-09）**：91/91 tests green（`npm test`）。实现中的实测契约：① cordis 以 `apply(ctx, config)` 双参调用模块（`Fiber.start: runtime.callback(this.ctx, config)`），`config` 是经 `Config` schema 验证后的 fiber 配置；② dsh-tools 工具 DSL 的 `required` 只允许逐属性声明（编译后提升为对象上的 `required` 数组，标量节点只留 type+annotations）；`oneOf` 至少两个分支且分支内禁 `required`，单启用智能体编译为一元 `enum`（职责说明放属性 description）；`isConcurrencySafe` 编译后先验 args 再转调谓词；③ 枚举在 attach 时按已启用集合编译，`execute` 每次调用重读活配置——会话中途停用某智能体会得到可操作的运行时错误，attach 时就不在集合里的智能体由 schema 校验直接拒绝（`must be one of [...]`）。**未完成**：最后一项（真实会话实测委派）需要 junction 指回本 worktree + DSH 重启后人工验证，留待 lead 安排。
