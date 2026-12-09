# 01: 包骨架与安装冒烟

**What to build:** 用户把插件从本地文件夹装进当前 Desktop profile 后，「设置 → 内置插件」里能看到它：中文界面显示中文标题与描述，英文界面显示英文标题与描述，详情页能打开；宿主半和界面半都加载成功、不报错。此时插件没有任何功能。这张 ticket 同时把后面每一张都要用的底子搭好：包清单契约、测试底座（`npm test` 一条命令跑完；界面测试用的模拟 DOM 环境，以及「挂载组件、按角色和名称查找、点击」的小工具）、README / LICENSE / NOTICE、`GLOSSARY.md`，以及本地 git 仓库的首次提交。

**Blocked by:** None（can start immediately）

**Status:** resolved (2026-12-09；重启后人工验证项延至 ticket 09)

- [ ] 用插件管理器从本地文件夹的绝对路径把 `dsh-opencode-slim` 装进当前 Desktop profile 成功；重启 DSH 后宿主半和界面半都加载成功，DSH 日志里没有来自本插件的错误。（安装半已完成并实测通过；「重启后加载成功」需重启 DSH 后由 lead 验证，见 Comments）
- [x] 包清单符合 spec「A. 包形态」：`exports` 提供 `.` 和 `./client`；`dsh.client` 声明 `platform: 'web'` 及其依赖的宿主客户端包；带 bundle 声明和一条 Loader 行。宿主半是原生 ESM；界面半是免构建的普通脚本，按宿主模块加载器的约定注册，不用 `import` / `export` / JSX。
- [ ] 「设置 → 内置插件」里显示本插件，标题与描述跟随 DSH 界面语言（中、英各一套）；详情页可以打开并显示 README 内容。（依赖重启后的实机验证，本代理无法执行重启）
- [x] 插件运行时零依赖；`npm install` 只安装开发期依赖（`react`、`react-dom` 大版本为 18，一个 DOM 实现）；安装之前不需要任何构建步骤。（实测：profile 侧 pnpm 只装生产依赖并清理了 48 个无关包）
- [x] `npm test` 通过，至少包含两类：清单检查（清单字段合法、`exports` 指向的文件存在、中英文 `meta` 文案齐全、许可与来源声明存在）和测试底座自检（挂载一个最小组件、点击、断言）。（17/17 通过：8 清单 + 4 宿主半 + 5 界面半）
- [ ] README 写明项目是什么、当前状态、来源与许可；LICENSE 为 MIT；NOTICE 注明源自 `alvinunreal/oh-my-opencode-slim`（上游 `code-yeongyu/oh-my-opencode`）。
- [ ] `GLOSSARY.md` 收录 spec「术语」表的全部条目。
- [ ] README 的「开发说明」写清：改了代码之后怎样让 Desktop 里的插件更新（复制还是链接、要不要重装、要不要重启），以这台机器上的实测为准。
- [ ] 工作区根目录就是包根目录；已 `git init` 并完成首次提交；`node_modules` 不入库。

## Comments

- 依据：spec「A. 包形态」「Testing Decisions」；`research/dsh-buildfree-plugin.md` 的 R1、R2、R4、R5；`research/dsh-runtime.md`、`research/dsh-wiring.md`。
- 已知事实（不必重复验证）：界面半是经典脚本，必须调用宿主模块加载器注册工厂，否则报 “loaded without registering”；只能 `require` 宿主的 11 个种子模块；可引用的 React 是 18.3.1；安装要求绝对路径、`dsh.bundle` 声明和可解析的补丁 YAML；内置插件列表的标题与描述取自语言文件里的 `meta`。
- 需要在这张 ticket 里验证并写进 README 的未决项：本地安装是复制还是链接（决定后续 ticket 每次改完要不要重装）；语言文件缺 `meta.title` 时的显示（本插件会提供，记录即可）。
- 不要在本 ticket 里加入任何功能：没有配置字段、没有设置页、没有工具。
- **实测（impl-01, 2026-12-09）：安装是链接不是复制** — profile 的 `node_modules\dsh-opencode-slim` 是 NTFS Junction，指向本 worktree 目录；因此后续 ticket 改完代码只需重启 DSH，无需重装（除非包目录移动或依赖变化）。安装返回 `application: restart-required`（`package-moved`）。
- **实测：** `install_bundle` 从绝对路径成功，pnpm 记录 `+ dsh-opencode-slim 0.0.0 <- ..\..\..\dsh-slim-worktrees\01-package-skeleton`，且只装生产依赖（profile 侧清理了 48 个无关包），证明运行时零依赖成立。
- **未验证项（重启后才能做）：** 「设置 → 内置插件」里出现本插件、双语 meta 显示、详情页打开、宿主半/界面半加载无错误。已把这三项留在未勾选状态，等 lead（或用户）重启 DSH 后验证。
- 模拟 DOM 选型：happy-dom 21.0.4（纯 JS 无原生构建、比 jsdom 轻，满足挂载/点击/文本断言）；React 种子用 dev 依赖 `react@^18.3.1` 与宿主 18.3.1 同版本。已写进 README 开发说明。
- `client.js` 工厂返回可带 `__test`（纯、无宿主耦合的自检用件），loader 忽略多余键；该约定已写进 client.js 注释与 README。

- **Resolved (lead, 2026-12-09):** impl-01 on slim/01-package-skeleton (feddb56..b4f864e), ff-merged into integration/slim; 
pm test 17/17 green (manifest contract, client-half VM loader + simulated DOM, host-half contract). Measured: local install via install_bundle absolute path succeeded; profile 
ode_modules\dsh-opencode-slim is an NTFS junction → the worktree (update = edit worktree + restart DSH, no reinstall unless deps change); install returns pplication: "restart-required". Default npm registry works; DOM impl = happy-dom. Deferred to ticket 09 (need DSH restart + human eyes): plugins-page bilingual entry, details page, both halves live-loading, DSH log clean of this plugin's errors — checkboxes above stay unchecked until then.
