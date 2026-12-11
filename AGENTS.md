## Agent skills

### Coding standards

Review 与改代码前读 repo 根目录 `CODING_STANDARDS.md`（宿主监听器不抛错、插件服务只经声明域流动）。

### Issue tracker

Issues 以本地 markdown 文件形式存放在 `.scratch/<feature-slug>/` 下。See `docs/agents/issue-tracker.md`.

### Triage labels

使用五个 canonical triage roles，label 与 role 同名：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。See `docs/agents/triage-labels.md`.

### Review delegation

把 review、调研或报告汇总委托给子代理前读 `docs/agents/delegated-reviews.md`（专家子代理无本地文件工具面；引用委托产出须配回执 receipt）。

### Domain docs

Single-context：repo 根目录 `GLOSSARY.md` + `docs/adr/`。See `docs/agents/domain.md`.
