# 11 — 测试导入纪律机械固化

Status: resolved

CODING_STANDARDS.md 机械规则 #2（宿主半测试导入纪律）此前只有文字、无测试固化。本 ticket 新增 `test/import-discipline.test.js` 并迁移存量偏差文件。

## 验收

- [x] `test/import-discipline.test.js`：对每个 `test/*.test.js` 检查 ① 无静态 `@deepseek-ai/*` 导入（link 期解析、绕过 hook）；② 动态加载 `@deepseek-ai/*` 或 `../` 仓库源的文件，必须以 `import './helpers/host-module-hook.js';` 为第一行 import。
- [x] `test/typert.test.js` 迁移：hook 第一行；cordis / dsh-typert-loader / dsh-typert-registry 改动态 `await import`。
- [x] `test/external-tools-wire.test.js` 迁移：同纪律（cordis / typert-registry）。
- [x] `npm test` 全绿（308 pass / 0 fail）。

## 实现账

- 红先确认：新检查恰在 typert.test.js 与 external-tools-wire.test.js 上失败，其余全绿——规则范围与存量偏差精确吻合。
- 规则刻意不追溯静态 `import … from '../config.js'`（model-effort / parity 现状被接受：junction 已链接时正常解析，且它们不动态加载宿主模块）——固化的是 CODING_STANDARDS.md:27 原文范围，未加码。
- typert.test.js 头注释同步改写：hook 按需从 asar 提取；`npm run prepare-test-env` 仍为 `npm test` 预链接。
