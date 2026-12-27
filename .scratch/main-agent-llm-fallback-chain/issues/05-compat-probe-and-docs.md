# 05: 兼容探测 + 文档收尾

**What to build:** 宿主不支持拦截契约时功能静默关闭并在设置页分区显示「当前宿主版本不支持」；GLOSSARY 词条收敛为定义加 spec 指针；README 双语同步；全部门禁绿。

**Blocked by:** 02（链走完诚实失败 + 诊断行）、03（设置分区「主会话备用链」）、04（doctor 主会话链单列一行）

**Status:** done

- [x] 特性探测：拦截契约缺失时监听器不注册、功能关闭，设置页分区显示不支持提示；契约支持时此前各票行为无回归
  - wireFallbackChain 支持 false → index.js 不注册两监听器（构造期探测，恒注册无回归）；verdict 经 service.chainSupported 进 snapshot/watch 视图（typert zod+jsonSchema 双 schema），client normalizeServiceSnapshot 回填（undefined→true 兼容旧 payload）、derivePageState 写 mainChain.supported、MainChainPanel 锁面板 + mainChainUnsupportedNote（zh/en 字典）。测试：fallback-chain（supported:false 静默直通 + 无 capability false）、typert（chainSupported 必填 + 视图 verdict）、main-chain-ui（锁面板 + unknown≠broken）。
- [x] GLOSSARY「主会话备用链」词条收敛为定义加 spec 指针
  - 定义 + 「见 spec 与 docs/adr/0013」指针；行为细节归 spec（表头家规）。
- [x] README 中英双语收录该功能，沿用既有双语收录先例
  - 双语各四处：工作原理段、亮点条、设置参考表「主会话备用链」行、FAQ「主会话自己失败呢？」条；另已知限制各一条（llm/stream 契约版本锚定 + llm-retry 链优先后果）。en 版叙述英文、界面词引中文原文。
- [x] 全部测试与门禁通过
  - `npm run check` 全绿（收尾前 468，含本票新增 3 测试 + snapshot 视图与 UI 回归）。
