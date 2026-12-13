# ADR 0006：双宿主目录面分叉（0.2.2 session 面 + 0.3.0 models 面）

- 状态：Accepted
- 日期：2026-12-13
- 关联：ADR 0004（版本策略：minor=上游同步）、ADR 0002（目录刷新策略）、ADR 0005（委派策略分层）

## 背景

DSH 0.2.3-alpha.3 起模型目录迁出 session 面：`remote.session.modelCatalog()` → `remote.models.catalog()`，目录类型改由 `@deepseek-ai/dsh-api-settings-controller/types` 提供，动作改名 `models/catalog`，错误码前缀 `session/` → `models/`（官方升级指南 models-remote）。0.3.0 同时强制客户端 React 19.3（react-19-client-runtime：bundled React 18 副本的元素不渲染），并新增 `llm/models-updated` 目录内容事件与 `list_agents` 容量包装（本插件不消费）。核实过的宿主机制：兼容性求值是标准 `semver.satisfies(range, {includePrerelease: true})`（`dsh-app-boot/src/plugin-compatibility.ts:52`），`||` 并集区间有效；inject 守卫只拦未声明读取，`remote.session` 声明在 0.3.0 仍有效（面还在，仅 modelCatalog 方法迁走）。**2026-12-13 修正**：0.3.0 cordis（`cordis/src/reflect.ts:196`）对注入服务返回值的链式属性读按点分服务路径解析——`ctx.remote.models` 会被当作服务 id `remote.models` 查 inject 表，未声明即抛 AccessError（`cannot get property "remote.models" without inject`），整个模块 entry 失活；早先「聚合面嵌套属性为普通对象读、缺失返回 undefined」的断言在 0.2.2 成立、在 0.3.0 不成立。因此探测 `remote.models` 包 try/catch（caught → null），0.3.0 的取回走**运行时 fork**：apply 内 `ctx.inject(['remote.models'], cb)`（官方客户端包同款，如 remote-connection 的 `ctx.inject(['remote.deviceHub'])`），服务存在即回调交付 face 并触发 `loadCatalog`；0.2.2 无此服务、fork 永远挂起不报错（随模块上下文销毁），目录由 session 面直载。而不是把该 id 静态加进 inject（0.2.2 无此服务，静态声明会让其模块装载承担未验证风险）；服务自有方法（`ctx.locale.register` 等）不受影响，走 `Reflect.has` 短路。注意 0.2.3-alpha.3 起 session 面已无 `modelCatalog()` 方法，0.3.0 上 session 回退不构成可用目录来源——fork 是 0.3.0 唯一目录通道。

原 0.2.2 窄窗口（`>=0.2.2-rc.5 <0.2.3`，ADR 0004）把插件钉死在旧宿主；宿主升级 0.3.0-rc.1 后插件整体拒载。

## 决策

1. **engines.dsh 采用双窗口并集** `">=0.2.2-rc.5 <0.2.3 || >=0.3.0-rc.1"`：同时支持新旧两条宿主线（用户决策：不采纳「只锚定 0.3.0」的推荐项，要求双版本兼容）。
2. **代码按特性探测分叉，不做版本号嗅探**：`loadCatalog` 优先 `remoteModels.catalog()`，缺失时回退 `remoteSession.modelCatalog()`；两面返回同一 `{ok, value}` 信封，归一化层（`normalizeCatalogView`）零改动。`remote.session` 保持注入（0.2.2 需要；0.3.0 上无害），inject 列表与 manifest 断言不变。
3. **采纳 models 面的目录内容事件**：`llm/models-updated` 与既有 `llm/adapters-updated` 并列触发重拉；0.2.2 上该事件永不触发，监听器惰性无害。连接重置仍清空目录（目录跟随连接）。
4. **devDeps React 升至 ^19.3.1**（react / react-dom）：插件 client.js 与测试经宿主共享模块表消费 React，零 API 改动（无 defaultProps / ReactDOM.render / findDOMNode / string refs / createRef，useRef 全部带参）；宿主 React 种子须重新 `npm install`。
5. 分叉成本有界：仅 `loadCatalog` 一个函数 + 两个布尔守卫（resetCatalog / 初始触发），未来宿主行迁移时以新增特性探测分支扩展，不引入运行时版本比较。

## 备选方案（否决）

- **单窗口 `>=0.3.0-rc.1`**：最省代码，但按用户决策否决——0.2.2 宿主继续可用是硬要求。
- **版本号嗅探**（读宿主版本字符串选分支）：脆，依赖宿主暴露版本的稳定性；特性探测对未知中间版本更稳健。
- **双发布包**（0.2.x / 0.3.x 各发一版）：市场与安装面复杂化，junction 本地安装与 bundle 收录都要双份维护；并集区间 + 特性探测以一个包覆盖两线。

## 后果

- 0.3.0 宿主：目录走 models 面，`models/catalog` 错误码随宿主语义；`llm/models-updated` 让目录内容变化（供应商增删）即时反映到下拉。
- 0.2.2 宿主：行为与迁移前逐字一致（session 面 + adapters-updated）。
- 两条线之外的 rc（如未来 0.3.1-rc.x）仍不可用，需再次评估窗口（ADR 0004 版本策略）。
- 测试桩新增 `catalogSurface`（'both' | 'models' | 'session'），分别断言优先级与回退（model-effort-ui.test.js 两个 fork 测试）。
