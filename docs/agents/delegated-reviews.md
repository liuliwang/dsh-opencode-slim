# 委托审查（delegated reviews）

把 review、调研、multi-source 汇总委托给子代理时，按本页执行。

## 环境事实

本环境的 `slim_delegate` 专家子代理（explorer / oracle / observer）**不带文件读与 shell 工具面**——它们只有网络搜索、GitHub MCP、图片读取。委托它们审查本地代码、diff 或 spec，任务必然失败：子代理看不到文件，只能拒绝或编造。

- 本地代码 / spec / diff 的审查由 lead 亲自执行（`read`、`grep`、`git diff` 都可用，成本低于一轮失败委托）。
- 确需委托时，把全部输入内联进任务消息（diff 全文、spec 全文、standards 全文），让子代理做纯 read-and-compare。

## 回执纪律（receipt discipline）

每条进入报告或压缩摘要的委托产出，必须能指出它的来源回执——哪条 completion notice，或哪条工具输出。事故案例（2026-12-11，ticket 10 review）：Standards 轴子代理实际 blocked，其"报告"却出现在汇总里，7 条 findings 中 6 条经核为伪。本节即该事故的整改。

1. 汇总多源报告前，逐源确认回执已在 context：收到了哪条 notice，或 lead 亲跑时用了哪些工具调用（grep/read 的输出行）。
2. 某源报告 blocked（子代理拒做、工具面不足、失败）时，该源改由 lead 亲跑，最终报告标注执行者（"lead-run"）与亲跑用的证据。
3. 压缩摘要只记录已收到的内容：摘要里每条「某子代理报告了 X」都配对一条真实 notice；配不出 = 删掉该句。
4. 亲核时逐条验证：文件行号引用要打开文件核对，标准条款引用要读标准原文（本仓库曾出现过引用不存在的 CODING_STANDARDS 规则的 findings）。

**完成 criterion**：最终报告中的每条 finding 都能回答「这条来自哪条回执」；answer 不出的 finding 不写入报告。
