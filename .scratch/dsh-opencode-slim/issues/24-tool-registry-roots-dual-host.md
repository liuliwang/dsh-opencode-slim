# 24: 0.3.0 升级后外部工具卡「未连接（连接异常）」——tool-registry-roots 双宿主适配

**What to build:** 桌面 DSH 升到 0.3.0-rc.1 后设置页外部工具卡恒显「未连接（连接异常）」：face 已注册、服务活着，但 snapshot rpc 服务端丑抛——0.3.0（升级指南 v0.2.3-alpha.2 `tool-registry-roots`）删除了 `ctx.tools.definitions()`，插件两处调用直接 TypeError：index.js serverTools（external-tools snapshot/watch 端点）与 delegation.js restrictReadOnlyChild（只读白名单 allow 枚举，守卫静默返回 → issue 08 在 0.3.0 整体失效）。按 ADR 0006 双宿主模式适配：枚举改 `getAll()`（新）→ `definitions()`（旧）回退链，`getAll()` 在 scope 无选中 root 时 THROWING（TOOL_REGISTRY_UNAVAILABLE）须按「当前无工具可见」消化为 `[]`，不得让单点枚举炸掉整个 snapshot。

**Status:** done（2026-12-13）

- [x] 根因勘察：asar 直读 0.3.0-rc.1 dsh-tool-registry——`getAll(scope)` 在、`definitions()` 已删；`restrict({allow})` 契约不变（scoped ctx、空 allow 数组合法）；`mcpManager`/`tools`/`subagents` 服务名与 `tools/change`、`mcp-manager/status` 事件全未变
- [x] index.js：新增 `toolDefinitions(tools)`（getAll 优先 + try/catch→[]；回退 definitions()；数组校验），serverTools 改用
- [x] delegation.js：`restrictReadOnlyChild` 重构——守卫只查 `restrict`，`enumerate` 闭包（getAll(agent.ctx) + try/catch→[]，回退 definitions(agent.ctx)，两者皆无→return），allow() 走 enumerate()；只读白名单在 0.3.0 恢复生效
- [x] 测试 +3：typert「getAll 驱动 snapshot 同 legacy + getAll 抛出时落 13-A fallback（{id,tools:[]}）」；readonly-tools「getAll 枚举驱动同一 allow mask」「getAll 抛出 → 全隐藏 mask 不炸」「getAll-only 无 restrict 静默 no-op」
- [x] 门禁 `npm run check` 381/381 全绿

## Comments

- 症状定性与 issue 13/12 区分：不是 mount 三振「挂载未就绪」、不是 rpc 三振「服务未响应」——是服务端单点 TypeError 按无分类 fatal 渲染。教训：服务端任何辅助读取都不得裸抛穿透 face。
- 模型目录无恙的原因：走宿主 models 面（v0.2.3-alpha.3 `models.catalog()`，插件客户端已按新 API 实现）。
- 0.2.2-rc.5 peers 上的回归安全：getAll 分支在 0.2.x 不存在（走 definitions 旧路），真实回归由 mock 用例覆盖；restrict({allow}) 两代契约一致。
- 实机验收（2026-12-13 用户确认）：重启桌面应用后设置页外部工具卡正常列出 MCP 服务器与工具，连接异常消失；只读白名单随 delegation.js 修复一并恢复。
