# 06: 修复——verdict 异步落定导致设置卡永久锁死

**What to build:** 有能力宿主（dsh-llm 拦截契约可解析）上设置页「主会话备用链」分区不再被「当前宿主版本不支持」锁死；无契约宿主仍诚实显示不支持；不影响既有各票行为。

**Status:** done

- [x] verdict 异步落定后回盖 face 实例，face 卸载时清引用
  - 根因：wireFallbackChain 是 async（探测经宿主路由表懒加载 dsh-llm），apply 同步读 Promise 的 supported 恒为 undefined，`chainSupported = wire.supported === true` 把 false 永久盖到 face——设置页在有能力宿主上同样锁死。修法：settle holder + `chainWire.then` 回盖（构造先于落定与晚于落定两种顺序都覆盖），卸载器置空。
- [x] store mount 的 effect 语义误用一并修正
  - cordis effect 体立即执行、返回函数才被 fiber collect 为卸载器；原写法在 apply 时空转 close（无害）、卸载时反而不关 handle。改为 `ctx.effect(() => () => { fallbackStore.close(); })`。
- [x] peerDependencies 补 `@deepseek-ai/dsh-llm` 声明
  - link 安装形态下裸导入经宿主路由表解析只认 peer 名单（buildfree routeLinked）。
- [x] 测试与门禁
  - 新增：真实 dsh-llm 探测路径 verdict 翻 true 且三监听器（llm/stream、agent/request-finish、session/event）确实挂上（与委派中继自有监听器共存，containment 断言）；无 ctx.on 宿主诚实 false；mount 假宿主改为真实 effect 语义后断言卸载器注册。`npm run check` 473/473 绿。
- [x] 实机部署
  - 修复版 index.js 部署到 desktop profile 副本（pnpm 硬链接安装：先删目录项再拷新文件，不污染 pnpm store），重启桌面端生效。
