## Agent skills

### Coding standards

Review 与改代码前读 repo 根目录 `CODING_STANDARDS.md`（宿主监听器不抛错、插件服务只经声明域流动）。

### Local dev

本地命令、测试地图、门禁排查 → repo 根目录 `docs/development.md`。

### Design tokens

改 `design/` 下设计稿、或把设计还原进插件 UI 前，读 `docs/research/dsh-ui-patterns.md` 的「Theme tokens」节（§5：--dsh-* → --dsw-alias-* 映射与色值规范；UI 色值一律走宿主 alias 变量，禁止裸色值）。重出 `design/` 示意稿截图用 `node scripts/render-design-shots.mjs`（槽位注入 + 无头出图已固化在脚本里，裸开 HTML 槽位是空的，勿手工重探配方）。

### Issue tracker

Issues 以本地 markdown 文件形式存放在 `.scratch/<feature-slug>/` 下。See `docs/agents/issue-tracker.md`.

### Triage labels

使用五个 canonical triage roles，label 与 role 同名：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。See `docs/agents/triage-labels.md`.

### Review delegation

把 review、调研或报告汇总委托给子代理前读 `docs/agents/delegated-reviews.md`（专家子代理无本地文件工具面；引用委托产出须配回执 receipt）。

### Domain docs

Single-context：repo 根目录 `GLOSSARY.md` + `docs/adr/`。See `docs/agents/domain.md`.

### Host source & live probes

DSH 宿主源码在安装目录 `app.asar` 内（提取：`node scripts/asar-extract.mjs <app.asar> <path> <dest>`）；桌面 GUI 的客户端故障用 `node scripts/boot-check.cjs <gui-port>` 抓 console。See `docs/agents/browser-probes.md`（含扫描纪律：全树/全字节扫描前先写过滤脚本）。

### Host interface facts

动子代理激活/重派等宿主接口逻辑前，先读 `docs/host-subagent-activation.md`（已核实的类型形状、settle 顺序与 signal 语义；版本锚点在文件头，宿主升级后须重新核实）。

写 inject 解析器的 fake 或静态注入列表的兼容装载逻辑前，读 `docs/research/dsh-buildfree-plugin.md` 的 R7b/R9/R11（声明域守卫、inject child 闭域、缺席服务在 0.2.2 宽容解析、0.3.0 拒绝）。

### Workspace quirks

本仓库在网盘同步目录内：写文件偶发 EIO（`ReplaceFileW` Win32 32/1175），等待数秒后原样重试即可；这不是沙箱拒绝，不要改写路径或权限。
