# 23: 模型目录选择卡死「正在加载模型目录…」——自带诊断与就地重试

**What to build:** 设置页模型下拉在目录拉取挂起/服务面未就绪时永远停在「正在加载模型目录…」，无超时、无重试、无原因区分。给它自带诊断：pull 超时 → `error('timeout')`（文案「模型目录加载超时。」）；apply 触发拉取后 10s 仍 `idle`（host fork 未落定）→ `error('face')`（文案「模型目录服务未就绪。」）；`error` 态下拉内嵌「重试」按钮走 `actions.retryCatalog` 重拉；任何 `connection`/`reset` 事件立即清空诊断并重拉（宿主恢复即自愈）。

**Status:** done（2026-12-13）

- [x] round-2 裁决（m00241「全按推荐」）：诊断状态机 + 双文案 + 就地重试 + reset 重拉
- [x] client.js：`CATALOG_PULL_TIMEOUT_MS = 30000`、`CATALOG_FACE_WATCHDOG_MS = 10000`；`catalogErrorSnapshot(reason)`、`clearCatalogFaceWatchdog`/`armCatalogFaceWatchdog`；`loadCatalog` pull 超时与 settle 竞速；`applyAction` 触发拉取处布 face 看门狗
- [x] timer 走 `catalogSchedule`/`catalogCancel` 防御包装（受限 vm 求值域无 timer 全局时不诊断，与旧行为一致；真实宿主域恒有）
- [x] dom.js：listbox `error` 态渲染 `catalogError` 文案 + 「重试」按钮（`data-action="retryCatalog"`，不弹层、不整页刷新）
- [x] 服务面 dispatch 新增 `retryCatalog`；teardown 清所有 timer/watchdog
- [x] 测试：新增 4 用例（timeout 诊断+迟到 settle 退役；face 看门狗诊断+迟到 fork 落定自愈；error 下拉文案+重试按钮路由；`actions.retryCatalog` 重拉并 heal）+ 更新 2 用例到新契约（reset 重拉；error 态 listbox 文本）
- [x] 门禁 `npm run check` 378/378 全绿

## Comments

- 根因（三缺口叠加）：①0.3.0 host 偶发 fork 未落定（ADR 0006 已知）但客户端无检测；②`loadCatalog` pull 挂起无超时；③失败态只有一行文案、无任何动作路径。三者任一命中即永久卡在「正在加载模型目录…」。
- 现场排查：GUI 接管被跳过（m00238），无法实机定位宿主侧 → 按 round-2 裁决转向「修复自带诊断」：客户端不再依赖宿主必达，超时/未就绪自己报，恢复自己拉。
- 文案键：`catalogErrorTimeout`＝「模型目录加载超时。」、`catalogErrorFace`＝「模型目录服务未就绪。」，共用 `catalogError` 兜底文案与 `catalogRetry`＝「重试」按钮。
- 实机验收（2026-12-13 用户确认）：目录加载成功（后续连接异常是独立回归，见 issue 24）；诊断+重试路径作为兜底留存。
