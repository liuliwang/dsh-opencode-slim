# 15: 备选模型字段与委派回退链

**What to build:** 用户在设置里给某个智能体配好备选模型后，委派时如果指派的模型在启动前就被发现用不了，就自动改用备选模型（带它的推理强度）继续启动；备选也没配或也用不了时，改用「跟随主会话」。工具返回里写明完整原因（指派的模型为什么不可用、最终用了哪个）。主指派是「跟随主会话」时，备选设置不生效。

**Blocked by:** None（can start immediately）

**Status:** ready-for-agent

- [ ] 指派新增 `fallbackModel` / `fallbackEffort` 字段：默认 `inherit` / `default`；归一化把坏值矫回默认；方案复制与新建完整带上这两个字段；`model` 为 `inherit` 时备选字段不生效。
- [ ] 委派预检按「指派模型 → 备选模型 → 跟随主会话」回退：指派预检不通过、备选已配置且备选预检通过 → 以备选模型与备选强度启动；备选未配置或备选预检也不通过 → 「跟随主会话」。
- [ ] 工具返回写明：实际使用的模型，以及触发回退时的完整原因。
- [ ] 运行期才失败的模型：维持 07 既有行为（错误通知、不重试）；本票不改此行为。
- [ ] A 层测试覆盖：归一化；三级链路各分支；`inherit` 主指派不读备选字段；备选启动时带上备选强度（`default` 不带）。
- [ ] 07 的既有测试保持绿。

## Comments

- 依据：spec「术语」表（备选模型）、「B. 配置」（`fallbackModel` / `fallbackEffort`）、「D. 委派工具」第 2 步、「Testing Decisions」备选链条目；`docs/adr/0001-fallback-model-chain.md`。
- 备选预检复用 07 的预检助手（与内置 `subagent` 相同的检查）；「provider-failed / model-missing」类目录态仍只在设置页 UI 层判定，不进预检（见 07 Comments 实现核实）。
