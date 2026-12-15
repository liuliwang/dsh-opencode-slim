# Spec: 设置页「智能体团队」布局与文案定稿（2026-12-12 grilling 增量）

**Status:** ready-for-human（26–30 已实现合入 docs/settings-page-polish，待 review / 人工验收）

> 本文件是 2026-12-12 示意稿定稿轮的增量 spec（to-spec 产出）。实现决策的权威来源是 feature spec `.scratch/dsh-opencode-slim/spec.md` 的「H. 设置页『智能体团队』与对话页入口行」节（2026-12-12 定稿版）；本文件补齐问题陈述、用户故事与测试口径。可执行拆解见 issues 21（骨架，无阻塞）、22（文案 + popover + composer 改名，blocked by 21）。术语遵循 GLOSSARY.md（2026-12-12 改名注记版）。

## Problem Statement

设置页「智能体委派」分区把五个智能体的全部指派塞在一张单卡多行平表里：内容宽 564px 下「启用 | 智能体 | 模型 | 推理强度 | 备选模型 | 备选强度 | 外部工具」七列互相挤压，主指派与备选指派在视觉上没有层级；每行说明都是整段长句，页脚还挂一段集中脚注，读到控件要先读完三段文字；功能命名口径混乱——插件叫「智能体委派 / 多智能体方案 / 专家委派优先」，宿主自带开关却叫「Team 模式」，同一功能在对话页输入框菜单里又叫回「智能体委派」。用户定位某个设置的成本高，两处入口的名字还对不上。

## Solution

按已定稿的示意稿重排设置页：页级一张卡放三行全局设置（智能体团队名称 / 启用智能体团队 / 智能体团队优先），之下以小节标题「子智能体设置」分隔，每个智能体独立一张卡——名称行单行（中文名、等宽代号、速记职责、「只读」chip、启用开关），中部三列网格（模型 | 推理强度 | 外部工具），底部缩进子行放备选模型与备选强度，主/备层级一眼可辨。说明文案整体缩短到一行，长解释挪进「?」popover，模型不可用红字缩成一句可行动的话，集中脚注删除（各概念在出现处自解释）。界面命名统一为「智能体团队」口径，设置页与对话页入口行同名同开关、状态实时同步。行为、数据流与委派逻辑一律不变。

## User Stories

1. As a 设置页使用者, I want 每个智能体的指派收进独立卡片, so that 单个智能体的模型、强度、备选、外部工具在视觉上归组，不再跨七列对读。
2. As a 设置页使用者, I want 名称行一行看完中文名、代号、速记职责、只读标记和启用开关, so that 五个智能体的启停状态一屏扫完。
3. As a 设置页使用者, I want 备选模型与备选强度放在缩进子行并与主网格视觉分层, so that 「主指派」和「备选指派」不会混为一谈。
4. As a 设置页使用者, I want 页级三行说明各缩到一句, so that 不读长段就能直接操作开关与方案下拉。
5. As a 设置页使用者, I want 「智能体团队优先」的完整语义（fork / workflow 出路、关闭后果）收进「?」popover, so that 行面干净而深究有门。
6. As a 设置页使用者, I want 模型不可用红字只有一句可行动的话, so that 立刻知道派任务时会发生什么、设置是否保留。
7. As a 设置页使用者, I want 集中脚注移除、概念在出现处自解释（锁定态显示「跟随」、红字讲回退、按钮状态讲外部工具）, so that 不用在页脚与控件间来回对照。
8. As a 只读智能体使用者, I want 侦察 / 顾问 / 观察卡上带「只读」chip, so that 不用记哪三个智能体不能改文件。
9. As a 停用了某个智能体的使用者, I want 该卡其余控件置灰但设置保留, so that 随时开关而不丢指派。
10. As a 键盘与读屏用户, I want popover 焦点进出受管理、点外或 Esc 可关, so that 借助辅助技术也能安全使用。
11. As a 英文界面用户, I want 全部改名与缩短文案都有对应英文（"Agent team" / "Follow main session" 等）, so that 界面双语完整。
12. As a 深色模式用户, I want 新卡片、popover、注记只引用主题变量, so that 深浅两主题观感一致。
13. As a 对话页用户, I want 输入框菜单里的插件行与设置页同名（「智能体团队」）、同款开关、状态实时同步, so that 两处入口不会名字对不上或状态打架。
14. As a 对话页用户, I want 点击插件行不误关菜单, so that 开关动作顺手且可预期。
15. As a 实现与维护者, I want 界面命名与代码概念标识符（delegation / scheme / specialists-first）分离, so that 改名不波及委派逻辑与既有测试语义。

## Implementation Decisions

全部细节以 spec.md H 节（2026-12-12 定稿）为准，此处只列决策面：

- 布局骨架：页级卡三行 + 小节标题「子智能体设置」+ 每智能体一张卡（名称行 / 三列网格 / 缩进备选子行）；红字与注记跨网格整行。定稿基准为已过检示意稿（设置页弹窗 564px 与填充模式 736px、对话页 composer 行，浅深两主题，check / look 两轮 0 问题）。
- 命名：界面层四处改名——「智能体委派」→「智能体团队」（en "Agent team"）、「多智能体方案」→「智能体团队名称」、「专家委派优先」→「智能体团队优先」、总开关标签「启用智能体团队」；对话页入口行同步。代码概念标识符与委派逻辑不改名（词汇表已注记界面名映射）。
- 文案：五段页级文案缩短（逐字见 spec H）；红字缩为「该模型当前不可用，派任务时会改用备选或主会话模型」（替换上一轮落地的长文案）；集中脚注整段移除；新增速记职责（≤10 字）与观察卡灰注记「当前模型不支持图片输入」双语键。
- popover：「智能体团队优先」行说明旁「?」图标，全文与交互（点击展开、点外 / Esc 收起、焦点管理）逐字见 spec H；控件自写，类名加插件前缀，只引用宿主主题色变量。
- 不变式：状态推导与配置写回（纯函数 + 版本校验）、锁定规则（跟随主会话 → 强度锁定；备选跟随 → 备选强度锁定）、外部工具四态按钮、方案下拉三按钮置灰规则、保存与重载提示、对话页行行为（toggleMaster 共享、stopPropagation、未就绪不渲染、老宿主跳过）全部维持现状；运行期备选回退语义继续受 ADR 0001 约束，本增量不触碰。
- ADR：本轮布局决策不立 ADR（可逆；卡式是 564px 内容宽下七列放不下的直接解），理由记录在 spec H 节首段。
- 口径默认（如需另改先过用户）：composer 行 meta 维持「已启用 {n}/{total} 名专家」；行内开关维持与设置页同款 40×24。

## Testing Decisions

- 测试 seam 沿用 feature spec 既有两层中的**面板层**：状态推导纯函数本增量不改（其既有测试原样保持绿），改动集中在渲染与交互，因此在模拟浏览器环境里真实渲染、真实点击面板组件，断言画面文字、状态与写回——这是现有最高层 seam，不新增 seam。
- 好测试只断言外部行为：新骨架下各卡渲染（名称行要素、chip、网格列、缩进子行）、停用置灰与设置保留、锁定态文案、popover 展开收起与焦点、红字与注记出现条件、双语快照；不断言内部 DOM 类名之外的实现细节。
- Prior art：17 号 ticket 已按同一模式更新过面板渲染 / 操作写回 / 双语测试（备选两列），21、22 沿用其测试写法；15 / 17 既有测试作为回归底线保持绿。

## Out of Scope

- 状态推导、配置写回、版本校验、委派运行时行为与备选回退链（ADR 0001）的任何改动。
- 对话页入口行除文案与命名外的行为改动（含「名专家」计数口径变更、开关尺寸变更——均按口径默认，另改须过用户）。
- 代码概念标识符与内部 API 的改名（delegation / scheme / specialists-first 及语言表键名以外的符号）。
- 设置分区在导航中的位置调整（维持「模型」之后、「内置插件」之前）。
- 英文速记职责的具体措辞定稿（ticket 21 实现时自拟等长短句，验收过目即可，不阻塞）。

## Further Notes

- 本增量来自一轮 grilling + 示意稿迭代：四轮推荐制问答锁定骨架 / 锁定态 / 缩进 / 文案治理 / popover / 对话页口径；示意稿六屏（设置页浅深、填充模式含 popover、对话页启停两态）经 check / look 两轮真实渲染检查归零。
- 模型下拉、外部工具勾选浮层、方案命名输入框等控件全部自写的约束不变（DSH 规定插件不得引用宿主现成控件）。
- 中英语言表为唯一文案来源；GLOSSARY.md 已同步界面名注记，spec 与 ticket 引用术语时按新表。

## 增量：设置页美化定稿（2026-12-15 grilling 增量）

**Status:** ready-for-human（26–30 已实现合入 docs/settings-page-polish，待 review / 人工验收）

> 2026-12-15 追问轮（Q1–Q14）产出的视觉与轻交互定稿。范围：设置分区内部（页级卡、专家卡、自检行、方案弹窗、备选链面板）；不动行为、数据流与委派逻辑。设计图纸已重出并过检：`design/slim-delegation/img/settings.png`（1280 页级卡+专家卡）、`settings-fill.png`（768 填充态）、`settings-detail.png`（新增细节样张屏：备选链面板三态 / 删除确认弹窗 / 自检运行态）。出处：`design/slim-delegation/components/slim-settings.html` 与 `design/slim-delegation/settings-detail.html`；出图命令 `node scripts/render-design-shots.mjs settings`。

### 决策（按主题，Q1–Q14 汇总）

1. **备选链面板**（替代旧「缩进两列」表述）：专家卡底部改为全宽内嵌面板——浅底（bg-embed）+ border-l3 + 圆角 8 + 内距 10/12；首行 caption「备选模型链」（复用 -cellcaption）；每条链一行：序号圆徽标（-fbno，16px，interactive-bg-hover 底、10px 字）+ 备选模型/备选强度两下拉（-trigger，flex:1 均分，无列 caption，语义靠 aria-label）+ 行尾移除钮；下方全宽「添加备选」条（dashed 虚线边，hover 转蓝色，与宿主 models 页空态惯例一致）；空态仅剩引导句 + 添加条；锁定组整面板（含注记行）一并置灰，注记文案不变（2026-12-15 review 澄清：置灰是整面板视觉态，「注记行不变」指文案不变）；满 3 条时注记「最多 3 条，已满」且添加钮置灰（禁用而非隐藏）。
2. **移除钮改图标**：-fbremove 由「移除」文字钮改为 22px ghost 图标钮（×，12px 线稿），hover 底 hover-danger、字 state-error；aria-label 保留 `agent.name · 移除 n`。
3. **方案行**：三个 -ib 图标钮去边框改 ghost（28px 命中区不变，hover 底 interactive-bg-hover）；下拉之后追加「默认」小徽标（复用 -chip；直接复用既有键 schemeNameDefault——方案下拉对出厂方案本就显示「默认」，徽标与下拉名一致，无需新键），解释重命名/删除为何置灰。
4. **自检行微打磨**：结果块行距统一 4px；状态词上色——「正常」state-success-primary、「不可用」state-danger（2026-12-15 review 澄清：按「状态词与圆点同色」上位口径取 -dot is-bad 同款令牌，而非字面 state-error；新类 -docstate + is-ok/is-bad，与 -dot is-bad 同构）；hint 缩进与 dot 中心对齐（padding-left 14px）；运行中按钮文案 doctorRunning 且追加三点脉冲（新类 -dotrun：3 个 4px 圆点 currentColor，opacity 0.3↔1 循环 1.2s 依次延迟 0.2s；`prefers-reduced-motion` 下静止）。
5. **删除确认钮**：-btndanger 升级为红实底（bg state-error、字 label-primary-foreground），取消钮保持 ghost；弹窗保持锚定 popover 形态（不升居中模态）；宿主无 danger-solid hover 令牌，不定义 hover 变色，focus-visible 用 --dsw-focus-ring-color。
6. **微交互**：-aduty 增加 title 属性承载职责全文（原生 tooltip，零 JS）；插件 slot 的 meta.title 若仍为旧口径则同步为「智能体团队」。
7. **不动项**：总开关/优先/策略行（已达标）；页级卡含策略行与自检行共五行，图纸已补齐与实机对齐。

### 图纸类 → 客户端类映射

| 图纸（design 源） | 客户端（client.js） | 说明 |
|---|---|---|
| .slim-fb / -fbcap / -fbrow / -fbno / -fbx / -fbadd / -fbnote | -fbpanel / -cellcaption / -fbentry / -fbno / -fbremove / -fbadd / -fbnote | 面板族：结构已在（issue 17/ticket 05），0 CSS，本轮补样式并小幅改构 |
| .slim-btn / .slim-btnd | -btn / -btndanger | ghost / 红实底 |
| .slim-ok / .slim-bad（状态词） | -docstate is-ok / is-bad（新增） | 状态词上色 |
| .slim-dots | -dotrun（新增） | 运行中三点脉冲 |
| .slim-chip「默认」 | -chip（复用） | 复用既有键 schemeNameDefault（出厂方案在方案下拉已同名显示） |
| .slim-ib ghost | -ib | 去边框 + hover 底（改样式） |
| .slim-dres | 结果块容器 | 行距 4px、hint 缩进（改样式） |

### 文案

- 新增双语键：仅 `fallbackEmptyGuide`（主模型不可用时按顺序改用备选。/ Used in order when the primary model is unavailable.）。出厂方案徽标不新增键：复用既有 `schemeNameDefault`（默认 / Default，page copy 已映射为 schemeDefault）。票 30 验收就地修追加（图纸 settings-detail.png 对齐）：`schemeDeleteTitle` 改为带方案名「删除方案「{name}」？」、`schemeDeleteMessage` 改为「方案里的模型分配会一并清除，此操作不能撤销。」、新增 `schemeDeleteConfirm`（确认删除 / Delete）。
- 既有键复用：fallbackChainColumn、fallbackCapNote、fallbackAdd、fallbackRemove、doctorOk、doctorBad、doctorRunning；策略/自检行 desc 以语言表现有 strategyDescription / doctorDescription 为准（图纸措辞仅示意）。

### 增量的 Out of Scope 与测试口径

- 不立 ADR：本轮全部为可逆的视觉与轻交互决策，无不可逆取舍。
- GLOSSARY.md 不需新增：未引入新领域概念（出厂方案、备选链均为既有术语的界面呈现）。
- 测试口径沿用面板层 seam：真实渲染断言备选链面板结构（行/徽标/移除钮/添加条/空态引导句/满态禁用）、出厂徽标出现条件（schemeIsFactory）、-aduty title 属性、doctor 状态词类与 -dotrun 元素、meta.title 口径；颜色不断言具体值，由「禁裸色值」扫描门兜底；issue 15/17/21/22 既有测试保持绿。
