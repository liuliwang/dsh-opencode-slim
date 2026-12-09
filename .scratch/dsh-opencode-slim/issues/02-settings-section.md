# 02: 设置页分区、总开关与配置层

**What to build:** 用户打开「设置」，在「模型」和「内置插件」之间看到新的分区「智能体委派」：标题、简介、方案行、总开关行、五个智能体的行和脚注。关掉总开关，下面所有行置灰，设置保留，重新打开后恢复；每个智能体行上的启用开关可以单独停用它，停用后该行置灰、设置保留。所有改动立即保存，重启 DSH 后还在。

这张 ticket 同时把**完整的配置结构**定下来（总开关、当前方案、多套方案、每个智能体的指派），后面的 ticket 只在它上面加界面，不再改结构。此时模型、推理强度、外部工具三格只显示当前值（「跟随主会话」「跟随」「全部」），还不能操作；方案也只有出厂的「默认」，方案行只显示名称和置灰的按钮。

**Blocked by:** 01（包骨架与安装冒烟）

**Status:** resolved (2026-12-09；重启后人工验收延至 ticket 09)

- [x] 配置按 spec「B. 配置」完整落地：`enabled`、`activeScheme`、`schemes`，以及每个智能体的 `{ enabled, model, effort, externalTools }`，默认值与 spec 一致；全部是可热改（volatile）字段；读取时归一化（缺失的智能体条目补默认值、未知字段保留、`activeScheme` 指向不存在的方案时回到 `default`）。（config.js + index.js Config schema；19 项 A 层测试。volatile 只放三个顶层字段——schemastery 不允许 volatile 嵌在 volatile 字段内部，方案子树按普通值随 `schemes` 走）
- [x] 插件声明「自带设置页」，「设置」里没有多出一张自动生成的表单页。（宿主半 `ctx.inject(['settings'], child => child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)))`——从 app.asar 提取的全部带设置页的官方宿主半（含 dsh-client-ui-settings-models 的宿主半）都是这个形状，apply 不返回释放函数，由模块系统随 inject 释放）
- [x] 「智能体委派」分区排在「模型」之后、「内置插件」之前；英文界面叫 "Agent delegation"，位置相同。（slot 注册 `order: 12`，模型 10、内置插件 15；B 层测试断言）
- [x] 页面显示：标题「智能体委派」、简介「给每个智能体指定用什么模型。改完自动保存，马上生效。」、方案行（此时只有「默认」，按钮置灰）、总开关行「启用智能体委派」及其说明、按固定顺序（侦察、顾问、设计、修复、观察）排列的五个智能体行（启用开关；「中文名 代号」；下面一句职责）、脚注。（中英文整页渲染测试逐项断言，含文案原文比对）
- [x] 总开关：切换立即写入 `enabled`；关闭时其余控件置灰；重新打开后各项设置原样恢复；重启 DSH 后状态保持。（写入带 expectedRevision；置灰行保留全部格子内容；持久化由 Config volatile 字段落 profile patch 承担。重启保持项与装机器项一样留待实机）
- [x] 每个智能体的启用开关：切换立即写入该智能体的 `enabled`；停用的行置灰，它的模型等设置不被改动；重启后保持。（planWrite 用一条 `set schemes` 原子替换整个方案，天然不碰其他字段）
- [x] 模型 / 推理强度 / 外部工具三格显示当前值但不可操作（由 04、05 交付）。（显示「跟随主会话」「跟随」「全部」；只读格子无交互）
- [x] 每次写入都带版本校验；发现别处已经改过时，重新载入并提示「设置已更新，已为你重新载入」。（订阅 ConfigForm 快照，比对 revision；版本不符的 mutate 抛错后页面保持原值，下一次外部变更照常提示重新载入）
- [x] 开关是插件自写的控件：只引用宿主主题色变量，类名带插件前缀，带 `role="switch"` 与 `aria-checked`，键盘可以操作。（开关是原生 `<button role="switch">`；样式表测试断言：颜色只出现在 `var(--dsw-*)` 引用上、所有选择器都带 `.dsh-opencode-slim-` 前缀、有 ：focus-visible 焦点环）
- [x] 「（配置、语言）→ 页面状态」与「用户操作 → 配置改动」是纯函数，组件只负责渲染和转发操作。（derivePageState / applyAction / planWrite 为纯函数；parity 测试证明宿主半与界面半两份镜像产出逐字节一致的序列化文档）
- [x] 所有界面文字走插件自己的语言表，跟随 DSH 界面语言；英文界面里智能体显示 Explorer / Oracle / Designer / Fixer / Observer，「跟随主会话」显示 "Follow main session"。（locale.register('opencode-slim', { zh, en })，section label 绑同一名空间）
- [x] 测试：A 层覆盖配置默认值、归一化、校验、写回；B 层覆盖中英文标题与各行文案、总开关、单个启用开关、停用行置灰且设置保留、带版本号写回。`npm test` 全绿。（63/63：8 清单 + 7 宿主半 + 19 配置 + 5 parity + 24 界面）
- [ ] 已装进当前 Desktop profile，人工看过真实效果（配色、布局、与宿主页面是否协调）。（已从本 worktree 安装成功并启用：junction 改指 `02-settings-section`，返回 restart-required；「重启 DSH → 设置里人工看效果」留给 lead / 用户）

## Comments

- 依据：spec「B. 配置」「H. 设置页」「I. 宿主半接线要点」「Testing Decisions」；`research/dsh-ui-patterns.md`（设置外壳、分区注册与顺序、行与开关的样式写法）、`research/dsh-buildfree-plugin.md` R1（volatile 配置、自带设置页的写法）、`research/dsh-config-facts.md`、`research/dsh-runtime.md`。
- 已知事实：`settings.configure` 的 `auto: false` 必须写在 `ctx.inject(['settings'], …)` 里并用 `effect` 包住返回的释放函数；同一个插件实例调用两次会抛错；只有含 volatile 字段的配置才会被自动生成表单。
- 需要先验证的未决项：界面半怎样读到本插件配置的当前值（设置通道是否够用；不够就由插件自己的宿主半接口提供，见 spec「I」）；版本校验的实现方式。
- 现有分区的顺序：模型 10、内置插件 15。新分区的 `order` 取两者之间，不写死其他数字。
- **实测（impl-02, 2026-12-09）：版本校验用 ConfigForm 自带的 expectedRevision** — `form.mutate(ops, expectedRevision)` 传入订阅时看到的 revision；宿主在版本不符时抛 `SettingsConflictError`（`dsh-settings/src/index.ts:45`）。界面半的策略：自己的写入若与本地观察一致，则静默并入并撤掉「重新载入」提示；外部变更（revision 变了但不是自己写的）→ 重新派生页面 + 显示「设置已更新，已为你重新载入」。
- **实测：宿主半 settings.configure 的官方形状** — 用临时探针（`scan-host-halves.mjs`，见仓库根 .scratch）从 app.asar 提取了所有带设置页的官方宿主半源码，全部是 `ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })`；apply 返回 void，模块系统自行释放 inject effect。据此修正了 ticket-01 时期猜测的「返回释放函数」写法。
- **实测：volatile 字段只能放顶层** — schemastery 的 volatile 修饰不允许出现在 volatile 字段嵌套结构内部，因此 `schemes` 数组里的指派对象是普通值：整包 `schemes` 标 volatile，方案内字段靠 config.js 归一化兜底。写回用一条 `set ['schemes']` 原子替换整个方案（`dsh-config-facts.md` 的 whole-dictionary replace 建议）。
- **测试底座注记：** 界面半在 `node:vm` 经典脚本域里求值，其对象与 ESM 宿主域的 `Object.prototype` 不同源，`deepStrictEqual` 会拒绝结构相同的对象——跨域比较一律走 JSON 序列化（parity 与界面测试都用这个约定）。`for (var …)` 闭包陷阱被界面测试当场抓出（每行的 onToggle 都指向了循环最后一个智能体），已用每行独立作用域修复——这正是 B 层「点开关 → 断言动作参数」测试存在的意义。
- **装机步骤（待 lead / 用户）：** profile 目前链接的是 01 worktree（NTFS junction）。要让本 ticket 的成果上桌面：`plugin_manager install_bundle --target "C:\Users\79937\dsh-slim-worktrees\02-settings-section"`（junction 会改指本目录，返回 restart-required），重启 DSH，然后到「设置 → 智能体委派」人工看配色、布局与宿主协调度。测试全绿（63/63）但实机渲染未经本代理验证。
- **实测（impl-02, 2026-12-09）：装机已完成** — `remove_bundle dsh-opencode-slim`（摘掉指向 01 worktree 的 junction）→ `install_bundle "C:\Users\79937\dsh-slim-worktrees\02-settings-section"`，两步都成功。pnpm 记录 `+ dsh-opencode-slim 0.0.0 <- ..\..\..\dsh-slim-worktrees\02-settings-section`，只装生产依赖（清理 48 个无关包），启用成功，`application: restart-required`（package-moved）。同名包换目录安装必须先 remove 再 install（`already-installed` 不会自动改链）。剩余动作：重启 DSH → 人工验收设置页效果。

- **Resolved (lead, 2026-12-09):** impl-02 on slim/02-settings-section (80e232c..b5699b7), ff-merged into integration/slim; `npm test` 63/63 green. B 层抓到并修复 for(var) 闭包陷阱。实测：换目录重装必须先 remove_bundle 再 install_bundle（junction 已指向 02 worktree，restart-required）。延至 ticket 09：重启后设置页人工验收。
