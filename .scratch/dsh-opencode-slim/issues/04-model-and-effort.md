# 04: 智能体行：模型与推理强度

**What to build:** 用户在每个智能体行上给它选模型和推理强度。模型下拉的第一项是「跟随主会话」，其后是按供应商分组的模型；选了具体模型之后，推理强度下拉可以选「默认」或该模型声明的档位；模型为「跟随主会话」时，推理强度锁定显示「跟随」。所选的模型现在用不了时，下拉框标红、行下有提示，设置保留。改动立即保存。

**Blocked by:** 02（设置页分区、总开关与配置层）

**Status:** done (implemented by implementer-04, merged to integration/slim @fa658c2, lead 2026-12-09；192 tests green (全仓)；视觉人工验收延至 ticket 09)

- [x] 模型下拉：第一项「跟随主会话」（英文 "Follow main session"），其后是按供应商分组的模型，当前选中项有标记；选项来自会话的模型目录。
- [x] 选择具体模型，写入「供应商 + 模型」一对值；选择「跟随主会话」，写入 `inherit`。
- [x] 不可用的模型在列表里带「当前不可用」标记；当前选中的模型不可用时，下拉框标红，行下显示：「这个模型现在用不了。派任务时会改用主会话的模型，这里的设置会保留。」
- [x] 推理强度下拉：第一项「默认」，其后是模型目录里该模型声明的档位；选择即写入 `effort`。
- [x] 模型为「跟随主会话」时，推理强度控件锁定显示「跟随」，不能打开。
- [x] 智能体停用时，这两个控件置灰。
- [x] 供应商适配器更新或设置文档变化之后，模型目录刷新，页面随之更新，不需要重开设置。
- [x] 「不可用」的判定与 spec 术语表一致：供应商不可路由、目录里有失败记录、或模型已不在目录中。
- [x] 自写的分组下拉控件：当前项标记、不可用标记、键盘操作、Esc 关闭。
- [x] 状态推导（选项列表、分组、当前项、是否锁定、是否不可用）和「选择 → 配置改动」是纯函数；B 层测试覆盖以上各条和中英文文案。
- [ ] 已装进当前 Desktop profile，人工看过下拉展开和标红状态的真实效果。（install deferred (wave)；留到 09 验收）

## Comments

- 依据：spec「B. 配置」的 `model` / `effort`、「H. 设置页」的模型与推理强度两格、「术语」的「不可用」；已审示意稿第二张图（模型下拉按供应商分组、推理强度下拉、继承与不可用两种状态）。
- 事实：会话的模型目录与推理强度档位从宿主的模型目录接口取得（`research/dsh-wiring.md`、`research/dsh-config-facts.md`）；目录刷新时机见 spec「H. 数据来源」。
- 与 03 改同一个页面组件和语言表；按编号顺序做，或由 lead 安排串行。
- 实现（implementer-04, 2026-12-09）：目录接口为 `remote.session.modelCatalog()`（ok 布尔 + `{ groups: [{ id, name, models: [{ id, name, reasoning: { efforts: [{ id, name }], defaultEffort } }] }] }`；档位是 `model.reasoning.efforts`，无档位的模型只有「默认」）。刷新事件已对源码核实：`llm/adapters-updated`、`settings/document-updated`（宿主 `remote.$on`），`connection/reset` 清空目录回 idle；无推事件时的兜底是每次 recompute 重读——本实现两者都有。状态推导/动作映射全部在 `config.js` 纯层并有宿主↔客户端 parity 镜像。
