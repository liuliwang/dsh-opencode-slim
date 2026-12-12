# 19: retro 收口第二波（文档指针与双源治理）

**What to build:** 2026-12-12 retro 产出的前三项改进：① `.scratch` 里的 research 实证记录升格为稳定 reference（git 不收 `.scratch`，而 CODING_STANDARDS 引用的 R7/R7b 实证住在易失区且路径已断链）；② ticket 16 的宿主激活接口核实结论从票 Comments 升格为 docs reference，避免下次触碰激活/子代理生命周期时重复提取 app.asar；③ GLOSSARY 与 spec 术语表的双源治理——GLOSSARY 回缩为「定义+指针」，行为与流程细节只在 spec 一处，消除措辞变化时的双改义务（ticket 18 已踩过一次）。

**Blocked by:** 无

**Status:** done (lead, 2026-12-12，npm test 349 绿)

- [x] `git mv .scratch/dsh-opencode-slim/research docs/research`（整批，含 upstream/ 与兄弟文件相对引用），CODING_STANDARDS.md 的 R7/R7b 指针更新为新路径。
- [x] 新增 `docs/host-subagent-activation.md`：`SubagentActivation` 类型形状与 stopReason 枚举、settle 顺序（notifySettlement → lifecycle 事件 → result resolve）及其含义（result 上观察到 error 时宿主已完成通知注入）、`result` reject 语义、`exec.signal` abort 语义、核实方法（asar-extract 命令）与版本/日期锚点；ticket 16 Comments 加回指针。
- [x] GLOSSARY.md 头部声明改为「收术语定义，行为细节只留 spec」；备选模型行回缩为定义+「运行期失败重派见 spec D 节」指针，spec.md 术语行不动。
- [x] `npm test` 全绿（349 通过/0 失败；research 移动不触碰测试断言，repo-hygiene 禁收清单不含 docs/research）。

- 附注：AGENTS.md 新增「Host interface facts」指针段触达 docs/host-subagent-activation.md。

## Comments

- 来源：2026-12-12 retro 六项候选中的 1/2/3（4-6 候选暂缓或已否决：helpers 索引、review 过时注释提示、同步盘 git 噪音一行——需要时再开票）。
- GLOSSARY 定位澄清：其价值是「统一用词不换同义词」+英文标识列，不是 spec 术语表的逐字镜像；「逐字收录」义务是双源的根源。
