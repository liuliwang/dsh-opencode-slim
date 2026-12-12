# 21: 设置页骨架改造（页级卡 + 每智能体一张卡）

**What to build:** 把设置页「智能体团队」分区从单卡多行平表改为 spec H 2026-12-12 定稿的骨架：标题 + 简介 → 页级卡（三行）→ 小节标题「子智能体设置」→ 每个智能体一张卡。卡三层：①名称行（中文名 + 等宽代号 + 速记职责 + 只读智能体「只读」chip + 右端启用开关）；②三列网格（模型 | 推理强度 | 外部工具，caption 12px 灰 + 控件）；③备选子行（缩进 + 左侧引导线，占满卡宽：备选模型 | 备选强度）。红字提示与灰注记占满网格整行。只改结构与样式，不改状态推导与写回逻辑；现有下拉 / 开关 / 勾选浮层控件全部复用；停用智能体后卡内其余控件置灰、设置保留，锁定规则不变（跟随主会话 → 强度锁定；备选跟随 → 备选强度锁定）。中英双语。定稿基准示意稿：`design/slim-delegation/` 的 settings.html 与 settings-fill.html（弹窗 564px / 填充 736px，浅深两主题过检）。新增语言表键：各智能体速记职责（zh：读代码查资料 / 方案取舍、评风险 / 写界面和交互 / 修问题、改代码 / 看图：截图与图表；en 自拟等长短句）与观察卡灰注记「当前模型不支持图片输入」。

**Blocked by:** None（can start immediately——纯重排，依赖的控件与数据流都已就位）

**Status:** ready-for-human（实现完成，待 review / 人工验收）

- [x] 页级卡三行替换原三行说明区，行结构与示意稿一致（细分隔线隔开）。
- [x] 智能体 7 列平表改为 5 张卡；名称行速记职责与「只读」chip 落位（侦察 / 顾问 / 观察 3 张带 chip）。
- [x] 三列网格 + 备选子行缩进布局（左侧引导线）；564px 内容宽下不横向滚动、不叠字。
- [x] 红字提示与灰注记跨网格整行显示。
- [x] 速记职责与灰注记双语键入语言表；英文界面显示英文速记。
- [x] 停用 / 锁定 / 「当前不可用」标记等既有行为与测试语义保留；面板渲染测试按新 DOM 更新；15 / 17 的既有测试保持绿。

## Comments

- 依据：spec「H. 设置页「智能体团队」与对话页入口行」2026-12-12 定稿 + 示意稿 6 屏（check / look 两轮 0 问题）。
- 布局决策不立 ADR（可逆；卡式是 564px 内容宽下七列放不下的直接解），理由记录在 spec H 节首段。
- 2026-12-12 实现：新类 `-pagecard / -prow / -pinfo / -pacts / -sechead / -arow / -aname / -acode / -aduty / -chip / -agrid / -asub`（client.js `clientCssText` 尾部 ticket 21 段）。方案弹窗改锚到 `-pacts`（原锚 `-card`）。564px 不溢出由 `grid minmax(0,1fr)` + `-cell` 放开 max-width + `-triggervalue` 既有 ellipsis 结构性保证；速记职责 `-aduty` 超长省略。derive 层零改动（visionNote 仍出全句，`model-effort.test.js` 不动）；渲染层把两句长警示换成 `visionShortNote`，正面句原样。新增测试 3 个：页级卡结构、智能体卡三层结构、灰注记改写；muted 断言从 `parentElement` 改 `closest('[class*="-muted"]')`。全量 `npm test` 352/352 绿、`npm run check` 34 文件 0 失败。
