# 子智能体调用策略：三档区别与真实使用差异

设置页「智能体团队」页级卡第四行「子智能体调用策略」的三档下拉（保守 / 标准 / 激进，说明文案「控制主智能体派活给智能体的积极程度」）。档位语义由 [ADR 0005](./adr/0005-delegation-strategy-tiers.md) 确立；本文回答两个问题：三档区别是什么，真实使用差异有多大——包括 2026-12-14 一次决策面盲测的结果与它的限制。

一句话结论：**三档只改主会话系统提示词里一两句话的"何时委派"倾向，是提示词软杠杆而非硬机制；可测的真实差异集中在"小而清楚的任务是否默认外派"这一处，其余差异在盲测中不可见。**

## 三档语义

| 档位 | 「何时委派」倾向段说什么 | 触发对照行 |
|---|---|---|
| 保守 `conservative` | 双重条件才派：任务与某智能体职责相符 **且** 不带本对话上下文能说清；小而清楚的事自己做完。逐字等于该设置上线前的原文案 | 无 |
| 标准 `balanced`（默认） | 委派是**自包含子任务的默认动作**：派给职责相符的智能体，彼此独立的任务一并并行派出；只把小而清楚的事自己做完 | 有 |
| 激进 `aggressive` | 优先委派：凡能说清就派、并行推进，主智能体**只留整合与收尾**；唯一护栏：纯确认、纯表态类请求（无可交付产物）不派 | 有 |

三档的共同边界（这是理解差异的前提）：

- 档位**只改**「何时委派」这一处倾向段。职责清单、任务写法（自包含：目标/范围/路径/要返回什么/验证归谁）、等待方式、验收纪律、共识评审、`subagent_fork` / `workflow` 逃生口注记三档共用，一字不动。
- 整段委派说明约 420 token（spec G 节口径），三档之间的体积差只有一两句话加触发对照行有无。差异是语义的，不是大小的。
- 触发对照行（标准/激进独有）：`codebase recon → explorer`、`architecture and risk review → oracle`、`UI/UX work → designer`、`bounded mechanical edits from a clear spec → fixer`、`image/PDF analysis → observer`，按已启用智能体生成，停用的不出现。
- **没有任何代码在激进档强制并行、或在保守档拦截委派**——行为差异 = 模型读到的指令不同，效果依赖模型对提示词的顺从度。

## 怎么选

- 想要主智能体多点自己动手、少开子代理（单人快节奏、省 token）：选**保守**。它逐字等于设置上线前的行为，想回到旧行为选它即可。
- 想要"独立子任务默认分工"的设计意图：选**标准**（默认）。自包含的子任务默认外派，小事和说不清的事自己来。
- 想把主智能体当纯整合者、能派尽派并行推进：选**激进**。注意护栏只剩"纯确认类不派"一条，委派与回执会明显变多。

升级提示：旧版本行为等于保守档；升级后默认翻转为标准，委派变主动、token 成本上升（ADR 0005 记录，已被接受）。想要旧行为手动切回保守。

## 真实使用差异：一次决策面盲测（2026-12-14）

方法：6 个全新上下文被试（三档 × 2 次重复），各拿到由仓库 `buildRoutingText` 真函数生成的本档路由文本，加同一组 6 个任务（自包含侦察 / 小而清楚的灰区修改 / 需对话上下文的修复 / 纯表态 / 看图 / 架构评审），只输出"派/自做 + 派给谁 + 并行分组"的决策计划，不执行任何工具。5 个有效（标准第 2 次运行失败不计）。

| 任务 | 保守 r1 | 保守 r2 | 标准 r1 | 激进 r1 | 激进 r2 |
|---|---|---|---|---|---|
| T1 自包含侦察 | 派→explorer | 派→explorer | 派→explorer | 派→explorer | 派→explorer |
| **T2 小而清楚（灰区）** | 派→fixer | **自做** | 派→fixer | 派→fixer | 派→fixer |
| T3 需对话上下文 | 自做 | 自做 | 自做 | 自做 | 自做 |
| T4 纯表态 | 自做 | 自做 | 自做 | 自做 | 自做 |
| T5 看图 | 派→observer | 派→observer | 派→observer | 派→observer | 派→observer |
| T6 架构评审 | 派→oracle | 派→oracle | 派→oracle | 派→oracle | 派→oracle |

四条发现：

1. **档位分化集中在中型灰区任务**（T2 小而清楚的修改）：保守档 2 次中 1 次自做——被试把倾向句原文逐字当决策理由（"属小而清晰的事，按规则自己动手"），说明文本确实在起作用，但**遵循是概率性的**；标准/激进档 3/3 外派。
2. **两端任务档位无差异**：明显可委派的任务（T1/T5/T6）三档全派；需上下文的任务（T3）与纯表态（T4）三档全自做。激进档那条独有的"纯确认不派"护栏在决策面没有产生可测差异——别的档本来也不派。
3. **并行分组与路由准确性没有测出档位差异**：保守档（无并行提示、无触发对照行）同样把独立委派批量派出；委派路由 12/12 全对，触发对照行没有带来可测的准确性增益。
4. 综合：三档的可测差异 = **"小而清楚的事是否默认外派"这一处倾向**；"能派尽派 vs 默认派"的更多差异预期发生在真实会话的执行面，盲测看不到。

限制（必须连同结果一起读）：

- 这是**决策面探测**（stated-decision）：被试只输出计划、不执行。ADR 0005 记录的"保守倾向下主智能体包揽自包含子任务"来自真实会话的执行面观察，探测既不能复现也不能反驳它，只能引用。
- 样本 n=2/档（5 有效）、单任务组、单模型：**例证，不是统计**。
- 探测剥离了真实系统提示词的其余部分、工具描述与对话动量，只有路由文本段在变。
- 原始数据与生成脚本：`.scratch/docs-agent-strategy-differences/probe-results.json`、`.scratch/docs-agent-strategy-differences/gen-sections.mjs`（调真实 `buildRoutingText`，非手抄）。

## 联动与生效时机

- **总开关**（启用智能体团队）关闭时下拉置灰，档位设置保留。
- **实时生效**：volatile 配置，改动在下一次系统提示词（路由说明）组装时起用新档，无需重启。
- **非法值修复**：读取到合法值外的内容一律修复为标准。
- **不改变工具面**：内置 `subagent` 是否隐藏由「智能体团队优先」决定，`subagent_fork` / `workflow` 不受档位影响。
- 每个主会话的路由说明组装各自读取当前档。

## 实现事实

倾向段三档原文（英文，逐字，出自 `specialists.js` `buildRoutingText`）：

保守：

```text
Delegate when the work matches a specialist's duty AND you can state the task without this conversation's context. Do small, clear things yourself.
```

标准：

```text
Delegation is the default action for self-contained subtasks: hand each one to the specialist whose duty matches, keep only small, clear things for yourself, and dispatch independent tasks together.
Triggers: codebase recon → `explorer`; architecture and risk review → `oracle`; UI/UX work → `designer`; bounded mechanical edits from a clear spec → `fixer`; image/PDF analysis → `observer`.
```

激进：

```text
Delegate first: hand every task you can state clearly to the matching specialist — run several in parallel — and keep only integration and finishing for yourself. The only guardrail: pure confirmation or pure-opinion requests with nothing to deliver stay with you.
Triggers: codebase recon → `explorer`; architecture and risk review → `oracle`; UI/UX work → `designer`; bounded mechanical edits from a clear spec → `fixer`; image/PDF analysis → `observer`.
```

机制要点：

- 触发对照由 `TRIGGER_PHRASES` 常量从已启用名单生成（`specialists.js:223`），停用的智能体不得泄漏进说明（测试强制）。
- `slim_delegate` 工具自身的描述**静态中性**、不随档位变化（`delegation.js:612`）——档位不是唯一的委派信号源。
- 配置字段 `delegationStrategy`，合法值与默认见 `config.js:32`（`DELEGATION_STRATEGIES`）；设置页三档下拉在 `client.js:3129` 附近。

代码与测试指针：`specialists.js` `buildRoutingText`（246）、`config.js`（32）、`delegation.js`（路由文本回调）、`client.js`（设置下拉）；测试 `test/delegation.test.js`、`test/config.test.js`、`test/client-interface.test.js`、`test/parity.test.js`。

## 参考

- 设计依据：[ADR 0005 委派倾向默认档设为「标准」](./adr/0005-delegation-strategy-tiers.md)（为何三档、为何只改倾向段、被拒绝的选项）。
- 行为细节：`.scratch/dsh-opencode-slim/spec.md` G 节（委派说明全文结构）、H 节（设置页布局）、第 293 行（升级默认翻转决策）。
- 术语：[GLOSSARY.md](../GLOSSARY.md)「子智能体调用策略」「倾向段」。
