# 01 — 选模型卡顿五项修复（触发源收窄 / SWR / 乐观更新 / Dropdown memo / 失败提示）

Status: resolved

Type: task

Spec: `.scratch/model-select-perf/spec.md`

## 改动清单

1. `client.js` 移除 `settings/document-updated → loadCatalog` 订阅（保留 `llm/adapters-updated`），更新注释引 ADR 0002。
2. `loadCatalog()` stale-while-revalidate：store 已 `ready` 时刷新不清空（不置 `loading`、不触发降级派生）；非 ready（首载/重试）保持原 loading 行为；真失败仍置 `error`（现状降级保留）。
3. `perform()` 乐观更新：planWrite 成功后立即用 `applyAction` 结果派生页面直写 pageStore（同时清除 reloadNotice/writeFailedNotice）；真实写入经 `writeChain` 串行化，轮到时按最新镜像快照重 plan + 版本校验 mutate；失败回滚到镜像值并置 `writeFailedNotice`（role=alert 提示「更改未保存，请重试」，新 locale key `writeFailed`）；排队中还有后续写入时跳过中间回滚渲染（由后续写入对账）。不自动重试（ADR 0003）。
4. Dropdown：抽出工厂层 `OptionRow`（`react.memo`，宿主 shim 无 memo 时兜底直通）；onMouseEnter/onPick 走 useRef 建立的稳定回调；aria-activedescendant、键盘漫游、「悬停行 + Enter 选中」行为全部保留。窗口化不做。
5. 测试：`test/model-effort-ui.test.js:559` 订阅集合断言改为只有 `llm/adapters-updated`；`:579-584` 改为断言 settings/document-updated **不再**触发重拉；新增 SWR（刷新中途旧条目仍在）、乐观回滚、串行写入测试。

## 验收

- [x] npm test 全绿（含上述测试改动）——358/358（2026-12-12）
- [x] ADR 0002 / 0003 落盘 `docs/adr/`
- [x] CODING_STANDARDS 两条款不回退：无新增会抛错的宿主监听器（仅保留原 `llm/adapters-updated` 监听，同步体只调 promise 链完整的 loadCatalog）；无新增未声明域的插件服务访问（目录读取仍走原声明 remote session 服务）
- [x] 用户实机验收（2026-12-12 用户确认通过）：设置页选模型即时回显、无 `zai · …` 闪变、悬停不掉帧、写失败时出现「更改未保存」提示

## 实现备注（对 spec 的两点落地偏差，均已记录依据）

- Q4 由「纯 CSS :hover」改为 memo 化 OptionRow：纯 CSS 会让 Enter 选中键盘位置而非悬停行（混合键鼠操作回退）；memo 方案行为零变化、掉帧消除。spec 已同步。
- perform 增加写入串行链：现况快速连点第二次写入会以过期 revision 被版本围栏拒绝且静默无感；链式重 plan 让两次点击都落地。属 Q3「写入纪律不变，只改 UI 时序」的必要组成。
