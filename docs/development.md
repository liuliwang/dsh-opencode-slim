# 开发与测试

README 只保留最简开发入口；本文是维护者视角的细节。

## 命令

```sh
npm install      # dev 依赖（react, react-dom, happy-dom）+ 唯一运行时依赖 zod
npm test         # prepare-test-env + node --test test/，一条命令跑全部层
npm run check    # 提交门禁：全部 .js 语法检查 + 全量测试
```

- `npm run check` 依次执行 `scripts/check-syntax.mjs`（对所有 JS 做语法检查）、`scripts/prepare-test-env.mjs`、`node --test test/`。
- pre-commit hook 经 `git config core.hooksPath scripts/hooks` 生效，`scripts/hooks/pre-commit` 跑的就是同一道门禁。
- Registry 备注：开发安装默认 `registry.npmjs.org`；不可达时加 `--registry=https://registry.npmmirror.com` 重跑。
- DSH 沙箱备注：workspace-write 档下 prepare-test-env 重建 `node_modules\@deepseek-ai` junction（部分指向工作区外的 `Temp\dsh-extracted`）会被拒 EPERM；在 danger-full-access 档跑一次即可，属环境限制而非门禁失败。
- 新 worktree 引导：`node_modules\.dsh-host` 是 git-ignored 的 junction，新 worktree 天然没有——先 junction 主仓库同目录（`mklink /J node_modules\.dsh-host <主仓库>\node_modules\.dsh-host`）再 `npm install`；worktree 里的 git 写操作（commit/restore）碰的是工作区外的主 `.git`，受限沙箱下需放开一次。
- worktree 收尾：链接 worktree 里 `git switch main` 必败（main 被主仓检出占用），改走 `git fetch origin` 后 `git switch --detach origin/main`，再删已合并分支（本地 `-d` + `git push origin --delete`）；detach 前必须先 fetch，直接 detach 到未拉取的远端 tip 会报 unable to read tree。
- 动 main 前先 `git fetch origin` 并核对 `HEAD..origin/main`：远端可能已由别的 PR 携带同样的补丁（5534c56 就这样被 rebase 判定 already-upstream 而丢弃）。
- 重出示意稿：`node scripts/render-design-shots.mjs [名字前缀…]` 把 `design/*/*.html` 渲染成 `design/*/img/*.png`。脚本自动做两件事——把 `<c-…>` 槽位替换为 `components/<名>.html` 片段（裸开 HTML 槽位是空的：该元素由设计工作台注入），按 `dsh-design` meta 的 `WxH` 定截图尺寸；无头浏览器取 Edge/Chrome 常见安装位，可用 `DSH_RENDER_BROWSER` 覆盖。
- 测试数量不要写死进文档（会漂移），以 `npm test` 的输出为准。

## 发版

发版链已全自动且单 workflow 化（ADR 0010 追记）：bump package.json → commit → push `vX.Y.Z` tag，release.yml 一个 run 内完成建 release 页（幂等）→ npm publish（trusted publishing，约 1 分钟）。

- **tag 名必须等于 `v` + package.json version**：release.yml 有守卫，不一致直接红、publish job 不执行。不 bump 就打 tag 的后果不是报错而是静默漏发——publish job 的幂等守卫查的是 package.json version，旧版本已在 registry 就跳过，结果是「release 页建成而 npm 没有新包」。
- **npm 侧登记**：trusted publishing 校验调用方 workflow 文件名（官方 troubleshooting 原文），登记的 workflow 是 release.yml（合并前为 publish.yml，v1.1.4 起生效）。
- **验证顺序**：Actions run 日志里的 `+ dsh-opencode-slim@X.Y.Z` 行是发包成功的权威信号；npm registry 元数据有分钟级传播延迟，`npm view` 读不到新版本先等 1–2 分钟再判，别误判为发布失败。
- **重放**：发包失败或需重验绑定，走 Actions → release → 对应 run → Re-run all jobs（release / publish 两道幂等守卫保证不重建、不重发）。
- npm README 的图片 URL 锚定在 tag 上（mermaid 一律出图后插入，见 ADR 0001 的出图约束；npm README 由 `scripts/build-npm-readme.mjs` 构建）：改 README 或图后确认产物随代码进 main，再打 tag。

## 桌面联调链路

- 部署形态：`profiles/desktop/package.json` 以 `"link:<repo>"` 钉住本仓库，profile 的 node_modules 是指向工作区的 Junction——工作区就是插件的运行源，不经 app.asar（asar 只用于**读**宿主源码，见 `scripts/asar-extract.mjs`）。
- 宿主破坏性变更的第一手说明随 asar 分发：`read` 工具可直接读 asar 内文件，升级指南在 `dsh/node_modules/@deepseek-ai/dsh/docs/upgrade-guide/<版本>/<topic>/guide.md`（每个 topic 是目录，内含 guide.md）；列目录、复杂探测才需要解包或 Electron+ELECTRON_RUN_AS_NODE。宿主版本不匹配类症状**先读指南再考古**（0.3.0 会话靠多轮 asar 考古才撞见这份指南）。
- 客户端半改动（client.js、locale、cordis.patch.yml 的 client 段）：桌面 forwarder 对 `/plugins/` 响应 no-store，GUI `Ctrl+R` 刷新即生效。
- 宿主半改动（index.js、typert.js、package.json）：模块随 App 主进程装载，需重启 App 才生效。
- 改完的人工 smoke：`node scripts/boot-check.cjs <gui-port>`（见 [browser-probes.md](agents/browser-probes.md)），再按面走查——宿主半改动后三处都要过：①模型下拉确认目录加载；②外部工具行打开弹层确认服务与工具列出（走 serverTools 枚举）；③只读专家子代理的工具白名单仍生效（走 delegation 面）。0.3.0 升级会话（issue 23/24）证明只验①会让 ②③ 的静默失效漏到用户眼前。

## 测试分层地图

19 个测试文件（`test/*.test.js`）+ `test/helpers/`（fake-require、plugin-ctx 的 inject-guard fake、dom、host-module-hook）：

- `manifest.test.js` — 清单、patch 文件（[cordis.patch.yml](../cordis.patch.yml)）、locale 元数据、许可文档。
- `host-half.test.js`、`delegation.test.js` — A 层 fake-host：`index.js` 按 Cordis loader 的方式以原生 ESM 加载；覆盖委派目录、提示词、工具 schema、spawn 记账、live-config 选择器与子代理规则。
- `config.test.js` — 纯配置层（宿主半与客户端半共享逻辑的唯一事实源）。
- `typert.test.js` — typert face：endpoints、codecs、registry 声明（含 watch 可取消流等标注）。
- `scheme.test.js` / `model-effort.test.js` / `external-tools.test.js` / `readonly-tools.test.js` — 领域纯函数：方案 CRUD 与回落、档位锁定与备选链、外部工具四态、只读掩码。
- `parity.test.js` — 宿主 `config.js` 纯层与客户端逐字镜像跑同一输入电池，断言逐字节一致。
- `client-interface.test.js` / `scheme-ui.test.js` / `model-effort-ui.test.js` / `fallback-settings-ui.test.js` / `external-tools-ui.test.js` — B 层客户端 UI：`client.js` 以 **classic script 在 `node:vm` 上下文**求值，`fakeRequire` 只解析宿主 React 种子，在 happy-dom 里经 `act` 驱动。
- `external-tools-wire.test.js` — 外部工具的 wire/typert face（registry 端点声明与客户端内联端点的一致性）。
- `import-discipline.test.js` — 宿主半导入纪律：先静态导入 test/helpers/host-module-hook.js，宿主模块一律 `await import()`。
- `inject-realm.test.js` — inject 声明覆盖扫描 + inject-guard fake（见 CODING_STANDARDS.md 的服务流动规则）。
- `repo-hygiene.test.js` — git 索引卫生：artifact 与凭据形文件（`tmp-debug/`、`ui-mock/`、`host-diag.log` 等）不入库、生产源无 diag 探针；外加文档门禁——README 禁绝对个人路径（`<repo>` 占位符替代）、双语 README 标题结构一致。

## 客户端半约束

- **DOM：happy-dom。** 纯 JavaScript（Windows 上无原生构建），足以覆盖 mount → render → click → text。React 种子经 `react@^18.3.1` dev 依赖与宿主 React 18.3.1 对齐。
- **`__test` 约定。** 客户端工厂可在 `__test` 上暴露纯的、与宿主无关的部件供测试取用；loader 忽略未知键。保持 `__test` 无宿主耦合副作用。
- **Top-level purity。** 求值 `client.js` 时 harness 会扣住 `document`；一切副作用都必须在物化时的工厂内运行（`<style data-plugin="dsh-opencode-slim">` 标签的注入与清除也在此时发生）。
- **Client language。** `client.js` 是手写 classic-script JavaScript（无打包器、无 import/export、无 JSX）。宿主 React 种子：`react`、`react/jsx-runtime`。
- **vm realm 数组比较。** 在 client.js 的 vm 上下文内捕获的数组，先 `Array.from(...)` 再交给 `assert.deepStrictEqual`——跨 realm 的 Array 原型不同，直接比较恒判不等。
- **zod 的两副面孔。** 宿主半 `typert.js` 以 ESM 直接 `import zod`（package.json 声明 `zod ^4.6.6`）；客户端半把 zod 当宿主共享模块懒解析，缺失时惰性降级——codec 工厂不构建，页面只校验「create 是函数」且从不调用。
