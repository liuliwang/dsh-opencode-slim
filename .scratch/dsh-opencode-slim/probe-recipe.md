# 实机冒烟探针配方（smoke-probe recipe）

> 适用：任何插件行为改动的人工验收走查之前。来源：2026-12-10 排障（R6/R7 误诊 → R7b 实机探针一击定位）。
> 背景（inject 守卫、宿主生命周期行为）见 `research/` 下的 R7b 节。

## 站位规则

**人工走查之前，先实机冒烟。** 测试全绿只覆盖 fake host；fake 与真实宿主的服务域差异（inject 守卫、生命周期事件时序、子代理 scope）只有实机能证明。

## 配方（四步）

### 1. 插桩

在疑似代码路径入口/出口写**文件探针**，不要只靠 console.log（宿主 stdout 会被吞掉，文件是持久的）：

```js
// 临时探针——验收后删除
import fs from 'node:fs';
const PROBE = process.env.TEMP + '\\opencode-slim-probe.log';
function probe(where, detail) {
  try { fs.appendFileSync(PROBE, `${new Date().toISOString()} ${where} ${JSON.stringify(detail)}\n`); } catch {}
}
probe('attach:enter', { agentId: agent?.id });
```

### 2. 热重挂

不动 DSH 主进程，让宿主重新 apply 插件：

- `plugin_manager` 工具，action `set_plugin`，先 `enabled:false` 再 `enabled:true`。
- 若疑点在宿主生命周期事件（agent/created 等），改用完整重启 DSH。

### 3. 免人工造一个真会话

`schedule_create`：`target: "new_once"`，`RRULE:FREQ=DAILY;COUNT=1` + 近未来的 DTSTART——调度器会自动开一个全新会话，`agent/created` 随之触发，全程无需人操作。

### 4. 读探针 + 清理

- 读探针文件。**预期行缺失 = 该路径在真宿主上没跑到**——这就是结论，不要先入为主归因。
- 清理：删除插桩（不进提交）、删除调度任务、恢复插件启用状态。

## 历史案例

R7b：探针证明 `ctx.subagents` 在真宿主返回 undefined（agent 域读取被 inject 守卫拒绝），fake host 却一直放行——253/253 绿测与宿主静默失效共存。修复提交 d3a2b1b；防复发：`test/inject-realm.test.js` + `test/helpers/plugin-ctx.js`（声明驱动 fake）。
