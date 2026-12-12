# 模型目录刷新采用触发源收窄 + stale-while-revalidate

设置页里模型下拉的卡顿有两个叠加来源：一是 `settings/document-updated` 事件在**每次任意设置写入**后都触发 `loadCatalog()`，把模型列表整个清空重建（约 6 组 × 每组数十行的 DOM 全量重绘）；二是刷新期间目录 store 被置为 `loading`，派生层把「目录未就绪」渲染成空白降级态，用户看到 `zai · …` 闪变。本决定把刷新收敛为两条纪律：

1. **触发源收窄**：只有 `llm/adapters-updated`（适配器真的变了）才重拉目录；`settings/document-updated` 不再触发——目录内容与设置文档无关，每次设置写入都重拉是纯浪费。
2. **stale-while-revalidate**：store 已 `ready` 时刷新不清空——不置 `loading`、不触发降级派生，旧列表原样留在屏上直到新数据落地再整体替换；非 ready（首载、失败后重试）保持原有 loading 行为；拉取真失败仍置 `error`，现状的降级派生保留。

## Considered Options

- **维持全量清空 + loading（现况）**：拒绝。每次无关设置写入都让下拉闪变一次，选中模型后目录重建掉帧，是本次修复的直接动机。
- **对重拉做防抖/节流**：拒绝。只掩盖触发源问题（无关写入仍会触发），且每次真实重拉依旧清空，闪变只是变少不变无。
- **目录加 TTL 缓存**：拒绝。`llm/adapters-updated` 已经是精确的失效信号，TTL 只会引入信号之外的过期窗口，没有收益。
- **只收窄触发源、不动刷新语义**：拒绝。适配器更新（真实场景）发生时下拉照样闪变，用户感知最明显的正是那一刻。

依据：实现见 `client.js` `loadCatalog()`（生成号守卫：刷新途中到达的旧响应按代数丢弃）；测试 `test/model-effort-ui.test.js`「catalog refresh is stale-while-revalidate」与「settings/document-updated is not a catalog refresh trigger」。
