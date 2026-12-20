# npm 复活发布：版本号重启至 1.1.0 并迁移 trusted publishing 发布通道

2026-12-15 人工把 dsh-opencode-slim 从 npm 整包删除（墓碑：0.0.0-stage 与 1.0.0–1.0.3，均 unpublish 于北京时间 13:53:52）。npm 政策是版本号一经发布即永久烧毁、不可复用，整包删除后包名还有 24 小时冷却（2026-12-16 13:53:52 解冻）——因此「重新发布」不是发回旧版本，而是换新版本号重启：package.json 仅将 version 改为 1.1.0，其余元数据（repository.url、engines、exports、files、dsh 块、依赖）一律不动。发布通道同时迁移：新增 .github/workflows/publish.yml（触发 release published，permissions `id-token: write` + `contents: read`；Node 24——trusted publishing 硬要求 npm ≥11.5.1，Node 22 自带的 npm 10 不满足；checkout 设 `fetch-depth: 0`，因 scripts/publish-npm.mjs 发布前校验本地存在 `refs/tags/v{version}`——README 图片 URL 锚定在 tag 上，见 ADR 0001 的 mermaid 出图约束），workflow 内置幂等守卫：npm view 查到该版本已在 registry 即跳过发布，使「手动首发 v1.1.0 后补建 release」这类重放安全。时序受 npm 平台约束：trusted publisher 登记入口在 npmjs.com 的既有包设置页，包不存在时无从配置（鸡生蛋），故 v1.1.0 仍在终端以 npm run publish:npm 手动首发（2FA 授权走交互式 TTY）；发布成功后立刻在包设置页登记 GitHub Actions trusted publisher（liuliwang/dsh-opencode-slim，workflow publish.yml，environment 留空），当天打 tag v1.1.1 并建 release 触发 CI 发布 v1.1.1——新配置须在 2 天内完成一次成功发布否则过期——绑定验证成功后把包的 Publishing access 收紧为「Require 2FA and disallow tokens」：trusted publishing 走 OIDC 不受影响，automation token 从此不可用，形成无人值守但不可伪造的发布通道。

## Considered Options

- **顺延旧序列发 1.0.4 并保持纯手动发布**：拒绝。1.0.0–1.0.3 已烧毁且墓碑永久留在 registry 历史，1.0.4 会紧跟一串缺失的版本；用 1.1.0 的整数跳变标记重启断点更诚实。纯手动通道也无可审计的发布流水线，长期依赖个人终端。
- **v1.1.0 首发即用 CI + trusted publishing**：拒绝。trusted publisher 登记在 npmjs.com 的包设置页，包此刻不存在、无页面可配置；跳过手动首发在平台上不可行。
- **1.1.0 手动首发 → 登记 trusted publisher → 1.1.1 CI 发布完成绑定 → 收紧 Publishing access（本决策）**：采纳。尊重平台先后约束，以一天为过渡期换到长期可信通道；幂等守卫让补建 release 与误触发都安全，2 天绑定窗口内完成验证并收紧令牌面。

## 追记（2026-12-16）：tag 全自动闭环

本 ADR 的发布链此前差最后一环——release 页须人工在网页创建（v1.1.0 为补建、v1.1.2 漏建导致 npm 发包需手动 dispatch）。新增 .github/workflows/release.yml（触发 `push: tags: v*`，`contents: write`，`gh release create --verify-tag --generate-notes --title $TAG`，内置幂等守卫：release 已存在即跳过——release 网页「新建 tag 发布」同样会推 tag 触发本 workflow，不会成环）。发版流程自此收敛为「bump + commit + push tag」一步：release 页自动出现并反挂 publish.yml 自动发包；notes 仍可网页精修，workflow_dispatch 重放通道不变。

## 追记（2026-12-20）：release/publish 合并为单 workflow，npm 登记随迁

v1.1.3 实测暴露拆分方案的缺口：release.yml 用 `GH_TOKEN: ${{ github.token }}`（GITHUB_TOKEN）创建 release 页，而 GitHub 规定 GITHUB_TOKEN 触发的事件不级联触发其他 workflow——publish.yml 的 release 事件永不触发，发包须手动 dispatch 补救（v1.1.2 是靠 release 页网页创建、以个人 token 触发才偶然躲过）。修复选择把 publish steps 内联进 release.yml 成单 workflow（push tag → 校验 → 建 release → publish 同一 run 串行，`needs` 保证校验红灯不发包）；「publish.yml 改 workflow_call 由 release 调用」被否：npm trusted publishing 校验的是「调用方」workflow 文件名而非实际执行 npm publish 的 workflow（官方文档 troubleshooting 原文；npm/documentation#1755 的作者与 2026-11 实证评论同口径），workflow_call 拆分下登记口径在调用方/被调方两种语义间存在分歧，内联则调用方=被调方=release.yml，两种实现语义下都成立。npm 侧登记（2FA 墙后，仅人工可操作）的 workflow 文件名随之从 publish.yml 改为 release.yml；2026-09 起 npm 支持每包最多 10 条 trusted publisher，旧条目可保留至 v1.1.4 发布验证成功后清理。重放通道从 publish.yml 的 workflow_dispatch 改为 Actions 页 re-run（release/publish 两道幂等守卫不变，re-run 安全）。
