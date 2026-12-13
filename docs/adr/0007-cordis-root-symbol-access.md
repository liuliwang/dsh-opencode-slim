# ADR 0007：根上下文访问跨代兼容（Context.root 静态符号键）

- 状态：Accepted
- 日期：2026-12-13
- 关联：ADR 0006（双宿主目录面分叉，同一 engines 并集的两条宿主线）

## 背景

宿主 0.3.0-rc.1 上插件装载失败（inventory `fiberPhase: "failed"`），诊断 `cannot get property "root" without inject`。根因：内置 cordis 从 4.1.x（0.2.x 宿主随附）升到 4.2.0（0.3.0 随附）时，根上下文的暴露方式改变了——

- 0.2.x（源码锚点 `vendor/cordis/src/context.ts` @ dsh-v0.2.2-rc.5）：构造器 `this.root = self`，根上下文持有**自有字符串属性** `root`，子上下文沿原型链继承；代理的 `Reflect.has` 检查放行，插件 `ctx.root ?? ctx` 正常工作。
- 0.3.0（`@deepseek-ai/cordis` 4.2.0 `lib/index.js:1926`）：`static root = symbols.root`，构造器改写符号键 `this[symbols.root] = self`；字符串属性**删除**。符号是 special property 直接放行，而字符串 `root` 落进严格解析器——插件两处 `ctx.root` 读取（delegation.js:1138、index.js:268）在 apply 期第一个访问点即抛错。

对照核实：0.2.2-rc.5 的 reflect.ts 与 0.3.0 的 locate() 服务解析语义一致（provisions/committed + inject 声明逐 fiber 上溯），插件其余服务读取不受影响；`ctx.fiber` 在 0.3.0 仍是 mixin accessor（reflect.ts:267 `this.mixin('fiber', ['runtime', 'effect'])`），无需处理。

## 决策

1. 新建共享模块 `root-context.js`：`ROOT_KEY = typeof Context?.root === 'symbol' ? Context.root : 'root'`，模块加载时解析一次；`findRoot(ctx, key)` 纯函数校验（非空、非 ctx 自身、带 `on` 方法）后返回根上下文，否则回退 `ctx`——保留原 `ctx.root ?? ctx` 对最小 fake 宿主的兼容语义。
2. 两处调用点改用 `rootOf(ctx)`（delegation.js 委派接线、index.js 设置 watch），**绝不**在 0.3.0 上盲探字符串 `ctx.root`：代理抛的是带 enhanceError 栈的错误，探不到值，`?? ctx` 永不生效。
3. 按机械规则补 `peerDependencies["@deepseek-ai/cordis": "*"]`（裸导入 @deepseek-ai/* 必须声明 peer，否则宿主树外静默 ERR_MODULE_NOT_FOUND）；`files` 收录 root-context.js。
4. 测试 `test/root-context.test.js`：真实 cordis（prepare-test-env junction，0.3.0 版）断言符号分支 + fake 覆盖 0.2 字符串键分支、fake 回退、非法根回退。

## 备选方案（否决）

- **engines 收窄到 0.3-only**：省掉本模块，但违反 ADR 0006 的用户决策（0.2.2 宿主继续可用是硬要求）。
- **try/catch 盲探 `ctx.root`**：0.3.0 代理对未声明字符串读取抛错而非返回 undefined，回退分支永不生效；且探针模式掩盖后续真实回归。
- **只在 ctx 上监听**：易失配置写入（`loader/volatile-update`）与工具变更可能由其他 fiber 发出，根监听是宿主官方模式（cordis-plugin-loader、dsh-agent-preset-registry 均用 `ctx[Context.root]`），丢根监听会回归「同会话内开关立即生效」。

## 后果

- 两条宿主线上根监听行为不变；fake 宿主测试不变。
- 未来 cordis 若再改符号键形态，唯一修复点是 root-context.js（检索锚点 `Context.root`）。
- `.dsh-host/@deepseek-ai/cordis` 已随宿主依赖就位，prepare-test-env 幂等重连后测试可解析真实模块。
