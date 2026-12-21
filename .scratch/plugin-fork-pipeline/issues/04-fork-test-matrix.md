# 04 · fork 模式测试矩阵

Status: ready-for-human

Type: task

Blocked by: 01, 02

## 完成标准

- [ ] spawn 路径既有门禁零改动通过。
- [ ] inheritContext=true：`startActivation` 无 `agentOptions` 断言；receipt 文案断言。
- [ ] fork 未挂载：如实失败与错误透传路径有断言。
- [ ] 看门器对 fork 不重派有断言；长度闸全绿。
