// npm 页 README 变体生成器。
// GitHub 渲染 ```mermaid 代码块，npmjs.com 不渲染（只显示源码），且不加载相对路径图片。
// 本脚本把 README.md 转成 npm 变体：
//   1. 每个 mermaid 块 → 对应的预渲染 PNG（raw.githubusercontent.com 绝对 URL，按 tag 锚定）
//   2. 相对路径图片（design/slim-delegation/img/*.png）→ 同 tag 的 raw 绝对 URL
// 用法：
//   node scripts/build-npm-readme.mjs            # 输出预览 README.npm.md
//   node scripts/build-npm-readme.mjs --write    # 直接覆写 README.md（publish-npm.mjs 内部走这条）
import { readFileSync, writeFileSync } from "node:fs";

const README = "README.md";
const RAW_BASE = "https://raw.githubusercontent.com/liuliwang/dsh-opencode-slim";
const DIAGRAMS = [
  "mermaid-1-team.png",
  "mermaid-2-resolution.png",
  "mermaid-3-sequence.png",
  "mermaid-4-gating.png",
];
const DIAGRAM_ALTS = [
  "插件团队总览图",
  "模型解析链示意图",
  "委派时序图",
  "只读门禁示意图",
];

export function buildNpmReadme(source, version) {
  const rawBase = `${RAW_BASE}/v${version}`;
  let diagramIndex = 0;
  let mermaidCount = 0;

  const replaced = source.replace(
    /^```mermaid\r?\n([\s\S]*?)^```$/gm,
    (block) => {
      const n = diagramIndex++;
      if (n >= DIAGRAMS.length) return block; // 超出已知图数，保守保留原块
      mermaidCount++;
      return `![${DIAGRAM_ALTS[n]}](${rawBase}/docs/img/${DIAGRAMS[n]})`;
    },
  );

  const text = replaced.replaceAll(
    "](./design/slim-delegation/img/",
    `](${rawBase}/design/slim-delegation/img/`,
  );
  const imageCount =
    (text.match(/raw\.githubusercontent\.com\/liuliwang\/dsh-opencode-slim\/v[^)]+\/design\//g) ?? [])
      .length;

  return { text, mermaidCount, imageCount };
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, "/")}`).href;
if (invokedDirectly) {
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const source = readFileSync(README, "utf8");
  const { text, mermaidCount, imageCount } = buildNpmReadme(source, version);
  const out = process.argv.includes("--write") ? README : "README.npm.md";
  writeFileSync(out, text);
  console.log(
    `${out}: mermaid 块替换 ${mermaidCount} 处，图片绝对化 ${imageCount} 处（锚定 tag v${version}）`,
  );
}
