# 15: 备选模型字段与委派回退链

**What to build:** 用户在设置里给某个智能体配好备选模型后，委派时如果指派的模型在启动前就被发现用不了，就自动改用备选模型（带它的推理强度）继续启动；备选也没配或也用不了时，改用「跟随主会话」。工具返回里写明完整原因（指派的模型为什么不可用、最终用了哪个）。主指派是「跟随主会话」时，备选设置不生效。

**Blocked by:** None（can start immediately）

**Status:** done (implemented by fixer @d2c8272 on slim/15-fallback-chain, merged to integration/slim @6a89e84, lead 2026-12-12；326 tests green (全仓，lead 复跑确认)；备选预检复用 07 的预检助手；运行期重派归 16、设置页 UI 归 17；Desktop 双供应商实测延至 09)

- [x] 指派新增 `fallbackModel` / `fallbackEffort` 字段：默认 `inherit` / `default`；归一化把坏值矫回默认；方案复制与新建完整带上这两个字段；`model` 为 `inherit` 时备选字段不生效。
- [x] 委派预检按「指派模型 → 备选模型 → 跟随主会话」回退：指派预检不通过、备选已配置且备选预检通过 → 以备选模型与备选强度启动；备选未配置或备选预检也不通过 → 「跟随主会话」。
- [x] 工具返回写明：实际使用的模型，以及触发回退时的完整原因。
- [x] 运行期才失败的模型：维持 07 既有行为（错误通知、不重试）；本票不改此行为。
- [x] A 层测试覆盖：归一化；三级链路各分支；`inherit` 主指派不读备选字段；备选启动时带上备选强度（`default` 不带）。
- [x] 07 的既有测试保持绿。

## Comments

- 依据：spec「术语」表（备选模型）、「B. 配置」（`fallbackModel` / `fallbackEffort`）、「D. 委派工具」第 2 步、「Testing Decisions」备选链条目；`docs/adr/0001-fallback-model-chain.md`。
- 备选预检复用 07 的预检助手（与内置 `subagent` 相同的检查）；「provider-failed / model-missing」类目录态仍只在设置页 UI 层判定，不进预检（见 07 Comments 实现核实）。
- 实现记录（fixer，2026-12-12）：`config.js` `defaultAssignment`/`normalizeAssignment` 增加两字段（`client.js` 镜像同步，parity 测试守住），`index.js` `AssignmentSchema` 同步 volatile schema（否则宿主 volatile commit 会拒写）；`delegation.js` 新增 `assignmentFallbackOptions`（与 `assignmentAgentOptions` 同构，`model` 为 `inherit` 或备选为 `inherit` 时返回 undefined）与 `routeFailureReason`（预检成功返 null、失败返 `describeRouteFailure` 一行原因），execute 按「主预检 → 备选预检 → 跟随主会话」三级链路落子。note 文案沿用既有风格：备选成功 = 「分配的模型 X 现在用不了（原因），已改用备选模型 Y。」；两级皆败 = 「分配的模型 X 现在用不了（原因），备选模型 Y 也不可用（原因），已改用主会话的模型。」；llm 服务缺失时只报服务缺失一条原因（不冒充备选预检结论），文案与 07 一致。observer 的视觉警示在三级出口全部保留。llm 缺失 + 备选已配置时不逐级重试预检（没有可用的预检服务）。
