# Spec：设置页选模型卡顿修复（model-select-perf）

2026-12-12 /grill-with-docs 产出。症状：设置页每选一次模型，整页短暂显示原始 `provider · model` 标签（如 `zai · glm-5.3-flash`）再变回显示名，且大目录下悬停/滚动掉帧；写失败时静默无反馈。

## 根因（已核实）

1. **写入级联回显延迟**（主因）：每次设置写入触发 `settings/document-updated` 与 `llm/adapters-updated` 双事件 → `loadCatalog()` 先把 catalog store 置 `loading`（view=null）→ 派生页 modelEntries=null、模型标签降级为原始字符串 → 全量重拉目录 + 全供应商 vision 查询落地后才恢复。
2. **无乐观更新**：写入 UI 只能等宿主折回；写失败被静默吞掉。
3. **Dropdown 全列表重渲染**：每行 `onMouseEnter → setHighlight` 触发所有选项重渲染。

## 已定决策（两轮 grilling 全部接受推荐）

- Q2 触发源收窄：只保留 `llm/adapters-updated` + `connection/reset` + 手动；移除 `settings/document-updated → loadCatalog`。
- Q5 stale-while-revalidate：刷新期间保留旧条目/标签/勾选，落地无缝替换；真失败才降级为现状 error/降级标签。
- Q3 乐观更新 + 失败回滚提示；写入版本校验纪律不变；不自动重试。自写入用 promise 链串行化（快速连点不互相踩版本）。
- Q4 悬停高亮：推荐「纯 CSS :hover」后经实现评估改为 **OptionRow 组件 + react.memo**（保留「悬停行 + Enter 即选中」行为，纯 CSS 会让 Enter 落回键盘位置造成交互回退）；大目录窗口化暂不做。
- Q6 记录 ADR 0002（目录刷新策略）、ADR 0003（设置页乐观更新）。
- Q8 验证：npm test 全绿 + 更新锁定旧行为的测试 + 新增测试 + 用户实机验收。

## Out of scope

- 目录窗口化/虚拟滚动（目录规模未证实需要）。
- 写失败自动重试。
- vision 查询策略（仍随目录落地后全量一发）。
