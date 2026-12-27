# CODING_STANDARDS.md

Review 时必读。规则按可判定性分两类：机械规则已由测试固化，review 只核对测试存在；判断规则写在这里，review 时逐条对照。

## 判断规则

### 1. 宿主生命周期监听器不得抛错

`ctx.on('agent/created', …)` 等宿主生命周期事件的监听器体内，任何未捕获异常都会让**整个会话创建失败**（宿主串行执行监听，一个 reject 全体中断）——影响远超本插件自身。

- 所有 attach 类工作（工具注册、section 注入、 restrict 应用）必须逐项 try/catch 降级：单项失败只影响该项，其他功能照常挂载。
- 失败路径只降级、不重抛；记录用 `ctx.logger`，不要依赖控制台。
- 依据与实证：R7b（`agent/created` 监听域抛错中断会话创建，2026-12-10 实机探针验证）；实现样例 `delegation.js` attachSurface 的逐项 try/catch。

### 2. 插件服务只经声明域流动

跨域读取插件服务（`agent.ctx.X`、`child.X`、任意监听域的 `ctx.X`）会被 cordis inject 守卫静默拒绝（返回 undefined 或抛 `cannot get property … without inject`），且**fake host 测不出来**——曾经 253/253 绿测与宿主静默失效共存。

- 声明 `export const inject = ['…']` 后，只在插件自身上下文（apply/wireDelegation 收到的 `ctx`）读取这些服务。
- 机械强制：`test/inject-realm.test.js`（声明覆盖源码扫描 + inject 子上下文函数体扫描 + agent 域白名单）与 `test/helpers/plugin-ctx.js` 的 inject-guard 保真 fake（child 未声明读法抛错）。
- fake host 的对齐纪律：`test/helpers/plugin-ctx.js` 只提供声明过的服务；给 fake 增加任何未声明服务都是倒退。
- 原理与实证：R7 / R7b（`docs/research/dsh-buildfree-plugin.md`），实机探针 2026-12-10。

### 3. 注入宿主服务的链式属性读必须守卫

DSH 0.3.0 起 cordis 把对注入宿主服务的链式属性读（如 `ctx.remote.models`）按点分服务路径解析，未声明的路径直接抛 `cannot get property … without inject` 并让整个 client entry 失活；0.2.2 上同写法静默返回 undefined。

- 对宿主服务的探测读必须整段 try/catch，失败路径降级为 null，绝不让异常逃出 apply。
- 宿主新 face 的特性检测走运行时 fork `ctx.inject(['…'], cb)`（官方客户端包同款模式），静态 inject 列表保持旧宿主可装载——静态放宽等于让旧宿主赌一个未知注入条目。
- 每条守卫 + fork 必须带双宿主回归测试（0.2.2 直载面 + 0.3.0 抛错面），样例 `test/client-interface.test.js` 的 0.3.0 models face 区块。
- 依据与实证：ADR-0006；2026-12-13 实机（插件页 banner `cannot get property "remote.models" without inject`）。

### 4. 宿主数据形态契约：RPC 信封与 volatile config

宿主给插件的数据自带两种形态包装，裸读都**静默退化**而非报错——issue 25 两段根因（7ce0f74 / d8106c2）证明 fake fixture 用普通对象时测试全绿、实机失效：

- **Connection unary RPC 结果是 `{ok, value}` 信封**：client 侧消费必须经 `unwrapRpc`（client.js，`__test` 已导出）；裸读信封壳得到 undefined，所有判定走 else 分支（自检恒显「不可用」）。机械强制：envelope 扫描测试断言 `response.ok === true` 全文唯一（只许出现在 unwrapRpc 内）。
- **插件 face 收到的宿主 config 是 volatile**：每个声明字段是带 `.get()` 的 ref。裸读拿到 ref 当值——`schemes` 判空 → 全部退化出厂默认（指派被报成「跟随主会话」）。读取必须经 `liveConfigSnapshot`（delegation.js，refs 拆值 / 裸对象透传，`liveActiveScheme` 是正确范本）。
- **face 级测试的 config fixture 必须 volatile 形态**（`test/helpers/volatile-config.js`）；普通对象 fixture 掩盖退化，等于把规则 2 的历史教训重演一遍。
- 长驻宿主 GUI document 下，`ensureStylesheet` 对已存在 `<style>` 必须**就地刷新 textContent**（3be0ef5：短路复用让新 CSS 永不生效，无约束 svg 按 SVG 默认渲染成大黑三角）；测试 `client-interface.test.js` 的 ensureStylesheet 区块锁死该行为。

### 5. 服务快照是双半镜像；软依赖边界只声明一种形状

doctor/snapshot 视图的字段在 `config.js`（协议半）与 `client.js`（渲染半）各有一份构造，`test/parity.test.js` 穷举只是最后防线——PR #18 两次只改一半到门禁才炸，review 又抓到一次形状冗余：

- 改快照/doctor 字段时同批改三处：`config.js` 半、`client.js` 渲染半（含文案 keys）、parity/穷举期望值；字段缺席时的默认值三处一致（票 05 `chainSupported` 原型加了镜像半没加；票 03 删「备注」漏双语半）。
- 软依赖数据结构只声明一种形状，调用方负责把输入适配到唯一形状（`record()` 的 `?? entry` 双形状分支是 review 删的——门禁测不出形状冗余）。
- 可能缺席的输入的默认值进构造器字面量，守卫通过之后才读 raw 属性（票 05 把赋值移到守卫前 → `Cannot read properties of undefined`；穷举提前 return 路径漏默认字段的修法相同）。
- 依据与实证：PR #18 review 报告 + 票 05 门禁三轮失败（26a4087 / d0a8de5）。

## 机械规则

- `npm test` 全绿（零依赖 node:test，一条命令跑完）；`npm run check` = 语法扫描 + 全量测试，是本地一键门禁。
- pre-commit hook（`scripts/hooks/pre-commit`，经 `git config core.hooksPath scripts/hooks` 启用）在本地提交前跑同一套 `npm test`；换机器/重克隆后重新执行该 git config 一行。
- 宿主半测试遵守导入纪律：先静态导入 `test/helpers/host-module-hook.js`，宿主模块一律动态 `await import`（静态导入在 link 期解析、绕过 hook）。
- 仓库卫生两条已测试固化：生产源码只携带生产接线（diag 探测桩归档在 `.scratch/dsh-opencode-slim/tmp-debug/`，永久化的探测升级为真模块+真测试）、git 索引不收 artifact 与凭据形文件（tmp-debug/、ui-mock/、host-diag.log、*.baiduyun.uploading.cfg、cookie*）——`test/repo-hygiene.test.js`。
