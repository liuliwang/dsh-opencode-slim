# 04: doctor 主会话链单列一行

**What to build:** doctor 体检覆盖主会话备用链条目的可用性，报告为主会话链单列一行，一次体检即可看到链条目可用性。

**Blocked by:** 01（备用链核心贯通：config 字段 + 回退器 + waterfall 监听器）

**Status:** ready-for-agent

- [ ] doctor 报告含主会话链一行，逐条目可用性结论与专家链条目同款判定
- [ ] 沿用既有 doctor 测试先例新增断言
- [ ] doctor 之外不新增 UI 面
