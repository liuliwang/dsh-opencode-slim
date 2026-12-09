# 07: 按方案指派模型与推理强度、不可用回退

**What to build:** 用户在设置里给某个智能体指定模型和推理强度之后，委派给它的子代理就真的跑在那个模型和那个档位上。如果那个模型在启动前就被发现用不了，委派照样进行（改用主会话的模型），并在工具返回里写明原因；如果模型只在运行中才报错，主会话收到一条错误通知，不自动重试。

**Blocked by:** 04（智能体行：模型与推理强度）、06（委派：slim_delegate、委派说明与智能体提示词）

**Status:** done (implemented by implementer-07, merged to integration/slim @b2f8242, lead 2026-12-09；233 tests green (全仓)；预检可拦截项已记录于 Comments；双供应商实测延至 ticket 09)

- [x] 指派为具体模型和档位时，子代理以该模型和推理强度运行（在 Desktop 里从子代理的模型显示确认）；指派为「跟随主会话」时不带模型选项，沿用主会话的模型。（A 层已验证 spawn spec 的 `agentOptions`；Desktop 显示确认归入 09）
- [x] 档位为「默认」时只指定模型，不带推理强度。
- [x] 启动前做与内置 `subagent` 工具相同的模型路由预检；预检不通过即「不可用」：仍然启动子代理，改用主会话的模型，返回结果里带原因。
- [x] 运行期才失败的模型：主会话收到一条错误通知；不重试，不产生重复的子代理。（由宿主 settlement 通知路径承担；本插件无 settlement 监听、无重试，A 层已断言）
- [x] 在设置页改了指派之后，下一次委派就按新值执行。
- [x] 指派不受「子代理委派」页模型白名单的限制。
- [x] A 层测试覆盖：指派 → 子代理的模型选项（`inherit` 不带；指定模型带模型与档位；「默认」档位不带推理强度）；预检失败 → 回退并在结果里写明原因。
- [ ] 已装进当前 Desktop profile，用两个不同供应商的模型各委派一次，确认子代理实际用的模型。（install deferred (wave) — 安装与双供应商实测归入 09）

## Comments

- 依据：spec「D. 委派工具」的执行步骤与失败处理、「E. 子代理组装」的模型一步、「B. 配置」末尾关于白名单的说明；`research/dsh-wiring.md`（内置工具的预检与模型选项）、`research/dsh-config-facts.md`、`research/dsh-impl-facts.md`（模型目录与路由失败的记录方式）。
- 「不可用」的三种来源（供应商不可路由、目录里有失败记录、模型已不在目录中）里，预检能拦下哪些以宿主实现为准；拦不下的按「运行期失败」处理。
- 实现核实（checkout 反编译源）：预检实际拦下的是「供应商不可路由」（`llm.resolveCallConfig` 抛 `NO_ADAPTER`，含未知模型 `UNKNOWN_MODEL`、档位不支持 `UNSUPPORTED_REASONING_EFFORT`，见 dsh-llm `index.ts:913` 起）与 llm 服务缺失；「目录里有失败记录」「模型已不在目录」是设置页 UI 层的目录态，不进入预检输入，按运行期失败处理。`llm.resolveCallConfig` 的注册表校验即权威门槛。
- 运行期失败路径：子代理以 `stopReason: 'error'` 收尾时，dsh-subagent manager（`manager.ts:1104-1141`）通过 `notifySettlement` 向父会话注入 settlement 通知（`continuation-messages.ts:106-176`）；本插件不监听 settlement、不重试、不产生替代子代理。
