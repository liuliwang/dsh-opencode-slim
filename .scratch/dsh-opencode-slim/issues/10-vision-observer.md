# 10: observer 视觉链路收尾（catalog 带 vision 标记 + 回退不静默 + 路由文案）

**What to build:** 让「给 observer 派图」这条路从"用了才知道行不行"变成"一眼可见、坏了会说"。①设置页模型下拉能给带图片输入的模型打「视觉」标记，observer 行指派非视觉模型时出现软警示（不阻止保存），「跟随主会话」时显示常驻说明；②指派给 observer 的模型预检失败回退主会话模型时，委托结果显式点破「本次看图将失败」；③slim_delegate 路由文案写明图要落盘成 PNG/JPEG 再传完整路径、PDF 先转图片；④README 写明 modlens_read_image 是非视觉环境下的降级路径。不新增配置键，视觉指派复用现有 `specialists.observer.model` + `effort`。

**Blocked by:** 09（已 resolved——0.1.0 已验收，本 ticket 是验收后的增强）

**Status:** done (lead, 2026-12-11；commit 9e7f402，290 tests 全绿；手测三条见 Comments 验证配方，随 0.1.x 后续验收择机执行)

- [x] 宿主半 `slimTools/vision` 端点（direct）：入参 `{providers: string[]}`，对每个 provider `llm.listModels(provider)`，回 `{providers:[{id, models:[{id, vision:boolean}]}], failures:[{id, message}]}`；`vision = Array.isArray(m.inputModalities) && m.inputModalities.includes('image')`；逐 provider try/catch，失败进 failures。加入 strict typert face（typert.js + package.json 已有 exports 不动）。
- [x] `config.js` 纯函数 `mergeVisionIntoCatalog(catalogView, visionView)`：把 vision 按 provider/model id 合并进 catalog 视图，模型条目增派生字段 `vision: true|false|undefined`（failure 或未查询的 provider → undefined）；`findCatalogModel` 透传 vision；client.js 逐字镜像（parity.test.js 保证）。
- [x] `client.js`：设置页在 catalog 就绪后拉一次 vision（providers 取自当前 catalog 分组 id；catalog 变化时重拉）；模型下拉 option 对 `vision===true` 的条目加「视觉」tag；observer 行选中具体模型且 `vision===false` 时在现有 `modelUnavailableHint` 旁追加软警示（弱化样式，不阻止保存）；「跟随主会话」时 observer 行显示常驻说明（default 模型 vision 已知为 false 时点明「主会话模型不支持图片输入」）；文案 key 进 `locale/en.json`、`locale/zh.json`。
- [x] `delegation.js`：`preflightChildRoute` 失败回退分支，当 `specialist === 'observer'` 且指派非 `inherit` 时，在委托结果文本追加显式警告：「已回退主会话模型 <provider/model>；read_image 仅对声明图片输入的模型可用，本次看图将失败」。现有「回退原因」行为不得丢失。
- [x] `specialists.js`：`buildRoutingText` observer 句强化——图先落盘为 PNG/JPEG 再派 observer 并传完整文件路径；PDF 先转图片；observer 需要视觉模型才能用 read_image。
- [x] README：modlens_read_image 降级路径说明（非视觉主会话 + 未配视觉模型时可用，返回文字转录而非原生视觉，依赖用户安装 modlens 插件）。
- [x] 测试：typert.test.js 增 vision 端点用例（host validateTypertManifest + registry claim + codec round-trip + 适配器分发）；config.test.js 增 mergeVisionIntoCatalog fixture（vision true/false/undefined 三态）；既有「指派不可用模型 → 委托结果带回退原因」回归不丢；`npm test` 全绿。

## Comments

- **宿主事实（2026-12-11，app.asar 0.2.2-rc.5 逐行核实，实现第一步的前置假设已裁决）：** `session/modelCatalog` 的 typert 结果 schema（`dsh-api-session-controller/lib/typert.host.js:902-937`）模型条目仅 `{id, name, description?, reasoning?, badge?}`——**不带 inputModalities**，客户端拿不到。但 catalog 构建器 `buildModelCatalog`（`src/catalog.ts:24-48`）投影时丢弃的字段在源头存在：`llm.listModels(provider)` 返回的 `LlmModelInfo` 自带 `inputModalities?: readonly ModelModality[]`（`dsh-llm/src/index.ts:192`）。所以 vision 标记走插件宿主半端点，一次 `listModels` per provider 即可，无需 per-model `resolveModelInfo`（后者可能打网络）。provider id 与 catalog 分组 id 同源（`catalog.ts:24-27`，`llm.listProviders()`）。`llm` 已在插件 inject 声明内（R7b）。
- **验证配方（落地后手测三条 + 单测，判定标准是"只有看到像素才能产出的信息"）：** PIL 生成探针图（白底黑字 `DSH-VISION-OK-12345`，320x96）。①正路径：设置页给 observer 指派带「视觉」标记的模型 → `slim_delegate {agent:'observer', task:'Read <绝对路径>/probe-vision.png and transcribe the text exactly'}` → 子代理出现 read_image 工具卡，OCR 逐字等于探针文本。②负路径：observer 改回「跟随主会话」且主会话为纯文本模型 → 同样委托 → read_image 报 `IMAGE_UNSUPPORTED_MODEL`；改动②生效时委托结果 model 行出现回退警告。③单测回归 + `npm test` 全绿。手测依赖用户装了视觉模型的 provider，随 0.1.x 后续验收择机执行。
- 现状依据：插件已把 `read_image`、`modlens_read_image` 放进 observer 只读白名单、路由文案已有「传完整文件路径」句（`specialists.js:242`）、每专家 assignment → spawn `agentOptions`（`delegation.js:149-157`）、preflight 镜像 dsh-tool-subagent `preflightChildLlmRoute`（model-selection.ts:173-193）。本 ticket 只做三处收尾 + 文案，不动 spawn 管线。
- **实现账（2026-12-11，commit 9e7f402，13 files +903/−35，290 tests 全绿）：**
  - 端点名落地为 `opencodeSlim/vision`（与本 face 既有 `snapshot`/`watch` 命名同族，非 checkbox 草拟的 `slimTools/vision`）。typert.js strict schema（providers/result 各自 typeSymbol + create factory），client.js 侧 `src-json` pass-through codec（registry 校验要求无 create factory 时只能走 pass-through）。
  - `config.js` + client.js 镜像：`normalizeVisionView`（加固 raw payload，永不抛）、`mergeVisionIntoCatalog`（flags key `p\u0000m`，只注释不新增，双输入不突变）、`normalizeCatalogView` 顺带补上 `default` 引用提取（**仅对象形态** `{provider,model}`，紧凑字符串形态一律折叠为 null——实现初期做过字符串展开，被 parity 红测试纠正为单一契约）。
  - client.js：`visionStore`（idle 起步，catalog ready 后取 groups id 拉 vision；同 catalog 刷新事件；generation guard；connection/reset 清回 idle）。`derivePageState` 第 5 参 vision 快照，未就绪 = 全部未知（无 tag 无 note，旧四参调用行为不变）。tag：`vision===true` 且可用 → 「视觉」；不可用优先于视觉 tag。visionNote：仅 observer 行——具体已知非视觉 → 软警示、inherit 跟随的 default 已知非视觉 → 点名提示、default 已知视觉 → 常驻正向说明、其余 null。文案 key 在 client.js 内联 zh/en 词典（本仓库无 locale/*.json 文件，与既有 key 同处）。渲染：`-rowvisionnote` 弱化灰行，`role=alert` 仅留给不可用红警。
  - delegation.js：两个回退分支（llm 缺失 + preflight 失败）在 observer 时追加 caveat「且 child 需要读图时可能同样读不了（read_image 需要视觉模型），请考虑直接派给主会话或改派给 vision-capable 的模型」；非 observer 不加。inherit 无预检故无回退路径，自然不触发。
  - specialists.js：observer enabled 时路由文本加一句「PNG/JPEG 落盘 + 完整路径 + read_image 需要 vision-capable 模型 + PDF 先转图」。
  - 测试落位：mergeVisionIntoCatalog fixture 放 model-effort.test.js（catalog 纯函数用例本就在此文件，config.test.js 只管配置层）；typert/wire/delegation/parity 各有新增，parity 电池对两半跑全输入矩阵。
  - 手测三条（验证配方）未跑：需要用户装视觉模型 provider，随 0.1.x 后续验收执行。
