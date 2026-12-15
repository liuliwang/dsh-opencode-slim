# 移除每专家补充说明（promptAppend 定制轨）

上游对齐票 03 曾按上游 slim 的 prompt 定制能力落了单轨追加：指派字段 `promptAppend`（追加在专家出厂提示词之后的自由文本），设置页专家卡带「补充说明」多行编辑器，委派与运行期重派都把非空值 trim 一次后接在出厂提示词之后。实机使用后决定**整体移除**该轨：设置页每张专家卡因此多出整行编辑器，卡片密度明显上升，而该轨实际使用频次低——专家行为主要由模型选择与职责提示词决定，追加文本在多数场景与 task 内容重复。宿主的 AgentOptions 面只有 `{provider, model, reasoningEffort?}`（README 已知限制），追加轨无法进入 spawn 选项，只能经 `systemPrompt.section` 附加，链路收益撑不起常驻控件成本。删除范围：`AssignmentSchema` 字段、纯配置层的字段与 `setPromptAppend` 动作、client.js 逐字镜像与 UI 行、委派链的 `reserveChild` 签名与追加段逻辑。兼容立场：旧配置里已存的 `promptAppend` 值在读取时由 `normalizeAssignment` 显式丢弃，下一次 whole-schemes 写入即收敛到新形状（与 ADR 0008 的旧槽迁移同一「一次写入收敛」模式），不做迁移提示。专家回到**纯出厂提示词**；定制需求退回通用答案——派任务时把要求写进 task，或改仓库里的职责提示词。历史记录保留：为何做过见 `.scratch/upstream-parity/issues/03-prompt-append.md`，为何没了见本决策。

## Considered Options

- **维持现状（保留编辑器）**：拒绝。实机观感是五张专家卡各多一整行，密度成本每次打开设置页都要付，而写入次数趋近于零——收益不足以抵消。
- **保留字段、撤掉 UI（仅配置文件可写）**：拒绝。无界面的暗配置不可发现、不可验证，与「方案管理由设置页承担」的产品立场冲突（README 命令族行的同一逻辑）。
- **整体移除（本决策）**：采纳。配置面、UI、委派链一次删净，测试与文档同步收敛；旧值静默丢弃并在 README 已知限制里说明「不提供」的立场，诚实且可预期。
