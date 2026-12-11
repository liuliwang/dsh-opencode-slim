# 12: 未连接态的通用化指引与置灰口径

**What to build:** 外部工具区在「未连接」（snapshot 无任何已连接服务）时的呈现按用户裁决收口：①三个智能体行的下拉禁用 + 置灰（沿用 `client.js` 既有 `-trigger:disabled` 样式，不新增状态）；②浮层/按钮的指引文案从「安装/打开 MCP 连接器」一类特定说法改为**通用**指引——任何用户、任何接入方式下都成立：告诉用户去「DSH 设置 → MCP 服务」配置并连接至少一个服务，本插件即可用；③「未连接」卡片/提示带一句**中性**背景说明：连接状态长时间异常时，去「DSH 设置 → MCP 服务」确认服务连接——**不归因宿主**（13-E 已证原「宿主行为」归因不成立）。中英文两份文案都要落 `client.js` 词典并过 B 层文案测试。

**Blocked by:** 05（外部工具勾选列表，done）

**Status:** done（2026-12-11）

- [x] 「未连接」时三个智能体行触发器禁用且视觉置灰（复用现有 disabled 样式，补齐中英文 aria/label 一致性）。
- [x] 指引文案通用化：不出现「连接器」专属措辞；指向宿主 MCP 服务配置入口；zh/en 各一版，进 client.js 词典。
- [x] 背景句（连接异常时提示检查「MCP 服务」连接，不归因宿主）出现在「未连接」提示的次要位置（小字/次行），zh/en。
- [x] 纯函数与文案测试更新（`external-tools-ui.test.js` 或对应文件），覆盖：0 连接 → 禁用 + 新文案；有连接 → 不出现指引。
- [x] `npm test` 全绿；不动宿主半（index.js/typert.js 无 diff）。

## Comments

- 来源：2026-12-11 grilling（ticket 05 第四轮排障之后），用户对「0 连接怎么呈现」的三选一裁决：置灰 + 通用化指引 + 背景句。
- 前置事实（05 第四轮）：未连接的根因是宿主半服务构造失败（已修，见 ticket 13 Comments 的根因更正）；本 ticket 只管客户端呈现层，不碰 face。
- 背景：原设计假定「重启后未连接」源于宿主（桌面连接器不自动重连），故文案写「属宿主行为、与本插件无关」。13-E 已证那次重启失败实为插件自身 wire 声明（vision 参数 `src-json`）被 gateway 拒绝——归因不成立。2026-12-11 code review 收口：用户可见文案改为中性（检查 MCP 服务连接），不再出现宿主归因。
- 落地：`derivePageState` 新增 `externalGuidance`（ready 快照 0 连接或非 fatal 快照失败为 true；loading/fatal 不出卡）；`DelegationSection` 在 master 卡下方渲染 `-svchint` 卡（引导句 + 小字背景句，zh/en 键 `notConnectedGuide`/`notConnectedHostNote`）；触发器禁用复用 ticket 05/13 既有口径。测试：external-tools-ui.test.js 两例（0 连接 → 卡 + 三触发器禁用 + 全文无「连接器」字样；有连接 → 无卡），dictionaries 键清单补齐 5 键。
