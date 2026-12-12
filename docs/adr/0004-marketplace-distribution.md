# 插件上架走社区目录收录主路径：仓库转公开、发布 npm、engines 声明窄范围

「能在插件市场直接搜索安装」涉及三个市场面，其中 Market Pro 市场与官方「发现」页共用同一数据来源——社区目录 bruc3van/awesome-dsh-plugin-pro（收录 = 同时进两个市场），npm 直装是任何安装入口的兜底。本决定确定主路径与配套：

- **覆盖面**：Market Pro + 官方发现页，目录收录一次动作双覆盖；不自建订阅索引。
- **仓库转公开**：目录每日快照只抓公开仓库，private 是收录与 git 安装的硬阻断；插件为 MIT 开源分发性质，npm 发布后源码本就随包公开。
- **发布 npm**：包 `dsh-opencode-slim` 首发 1.0.0；npm 是市场 feed 安装映射与详情页 README 读取的主通道，git 源（pinned commit）每次更新都需索引侧重打。
- **engines 声明窄范围** `>=0.2.2-rc.5 <0.2.3`：插件绑定 rc.5 的设置分区 API、模型菜单 options slot、tools DSL、typert markers 与 spawn options，上游 rc 间接口常变；该 semver 范围恰好涵盖 rc.5+ 与 0.2.2 正式版、排除 0.2.3*。
- **版本策略**：minor = 上游功能同步、patch = 本地修复；兼容性由 engines 表达而非版本号。
- **收录方式**：不走「作者自荐」PR——该通道 CI 硬门槛 stargazers_count > 10，0★ 直接拒；被动路径（公开 + `dsh-plugin` topic + description → 每日快照 → 人工核实）无星数门槛。>10★ 后可考虑 SHOWCASE 自荐位；≥10 个发布版本且持续维护 2 个月后可挑战首页精选。

## Considered Options

- **保持 private、只发 npm**：拒绝。永远进不了目录与发现页，git 安装与源码审计不可用，「市场搜索」目标落空。
- **自建 format-1 订阅索引**：拒绝。官方发现页不内置索引，自托管索引只对主动添加 URL 的用户可见；目录收录已覆盖其唯一公共实例（dsh-market-pro.com/index.json）。
- **engines 声明整个 0.2.x**：拒绝。rc 早期接口不稳定，宽范围把装上即半坏的风险转嫁给用户。
- **首发改 0.x / 版本号跟随上游**：拒绝。1.0.0 已声明且从未发布，改号无收益；上游版本号是宿主版本，不能表达插件自身演进。

依据：市场机制核清于宿主源码 @deepseek-ai/dsh-plugin-market（format-1 索引 schema、详情读取链、engines 兼容性标注）与 awesome-dsh-plugin-pro CONTRIBUTING.md；决策访谈 2026-12-12（术语见 GLOSSARY「市场面 / 订阅索引 / 目录收录」）；npm 包名占用与仓库可见性当日实测。
