// npm 发布包装器：发布前把 README.md 临时换成 npm 变体（mermaid→预渲染图、图片→raw 绝对 URL），
// 发布结束（无论成败）恢复原版。在**用户自己的终端**运行：
//   npm run publish:npm
// 需要交互式 TTY：2FA 安全密钥授权与浏览器回调都在当前终端完成。
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { buildNpmReadme } from "./build-npm-readme.mjs";

const README = "README.md";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;

// tag 必须已存在：npm 变体里的图片 URL 锚定在 v{version} tag 上，tag 缺失会导致 npm 页破图。
let tagOk = true;
try {
  // 不走 shell：cmd.exe 会把 ^{commit} 的 ^ 当转义符吞掉；refs/tags/ 写法也免转义。
  execFileSync("git", ["rev-parse", "--verify", "--quiet", `refs/tags/v${version}`], { stdio: "pipe" });
} catch {
  tagOk = false;
}
if (!tagOk) {
  console.error(`[publish:npm] 本地缺少 tag v${version}：先提交并推送代码与 docs/img 图片，再打 tag 重跑。`);
  process.exit(1);
}

const original = readFileSync(README, "utf8");
const { text, mermaidCount, imageCount } = buildNpmReadme(original, version);
console.log(`[publish:npm] README 变体就绪（mermaid 替换 ${mermaidCount} 处，图片绝对化 ${imageCount} 处）`);

let code = 1;
try {
  writeFileSync(README, text);
  const result = spawnSync("npm", ["publish"], { stdio: "inherit", shell: true });
  code = result.status ?? 1;
} finally {
  writeFileSync(README, original);
  console.log("[publish:npm] README.md 已恢复为 GitHub 原版");
}
process.exit(code);
