# 参与开发 / Contributing

先说清楚这个仓库是什么：**它不改 DeepSeek Harness 的源码树，只在用户自己的机器上，
对已安装的官方 `@deepseek-ai/*` 包做「原文 → 替换」的清洗，外加提示词注入与规则集。**
所以所有贡献都要围绕一条主线：**在官方宿主升级之后，补丁还能不能正确命中、能不能干净回滚。**

## 欢迎的 PR

- 新增补丁：新版本宿主里某段默认策略又收紧了，补一条；或者旧补丁的原文被官方改掉了，修 pattern。
- 修复 `lib/core.js` 的定位 / 备份 / 回滚 / 幂等逻辑。
- 测试与 CI：补丁 fixture、跨平台、打包体检。
- 文档：`docs/PATCH-SPEC.md`、README 三语同步。
- UI：`client.js` 的 Clean / Drill 页交互、可访问性、i18n。

## 不欢迎的 PR

- 改动 `@deepseek-ai` 之外的第三方插件源码树（`doctor` / `market` / `liangshen` / `mnemon` 只做 best-effort）。
- 提交明文提示词、`intel/`、宿主备份、`.tgz`、任何凭据（`.gitignore` 挡一次，CI 再挡一次）。
- 把 `strictFiles` / `hostCleanGate` / `skipIfMarked` 去掉来「让它变绿」。
- 一次 PR 里混进三件事（修 bug + 重构 + 改文案）。拆开，一个个来。

## 环境

- Node **>= 18**（CI 跑 18 / 20 / 22 / 24）。
- 这个包**没有任何运行时依赖**，不需要 `pnpm install`，也不需要构建步骤。
- 桌面端与 Web 端是两套 profile，各自独立安装、独立 Apply。

## 本地开发循环

```sh
git clone https://github.com/<you>/dsh-purge-safe.git
cd dsh-purge-safe

npm run check:syntax     # 全部 .js/.mjs 过 node --check
npm run verify           # 补丁完整性（结构 / id / 幂等 / 分组引用）
npm test                 # 回归测试
npm run check:pack       # 打包清单体检
npm run ci               # 以上四件事按 CI 顺序跑一遍
```

改完代码要在真实宿主上验证，**必须走 tgz**：

```sh
npm pack                 # 生成 dsh-purge-safe-<version>.tgz
# DSH → Plugins → Add Plugin → Install third-party plugin → 选 tgz → 安装 → Enable now
# 或者：./scripts/install-local.sh --profile desktop
```

**不要**用 `dsh plugin add <仓库目录>`、`pnpm add <目录>`、`file:` 或 `link:` 安装 ——
那会把 profile 链回 Git 工作树，之后 `Apply` 会改到你正在编辑的文件。

补丁只在宿主**重启后**才加载。改完 `lib/*.js` → 重新 pack → 重装 → 重启 → `Clean → Apply` →
`/purge status` 看状态，才算验证完。

## 加一条补丁

完整规则见 [`docs/PATCH-SPEC.md`](docs/PATCH-SPEC.md)。最短路径：

1. 从官方包里复制**原文**（含缩进），不要手打。
2. 分配新 id：从 `npm run verify` 打印的最大 id + 1 开始，**只增不复用**。
3. 写 `name` / `layer` / `desc` / `file`；产物包含原文的自匹配补丁必须 `skipIfMarked: true` + `markers`。
4. `npm run verify` 必须 **0 error**；warning 尽量清零（CI 里 `--strict`）。
5. PR 里贴：目标 DSH 版本、`--status` 里该 id 的前后状态、重启后的验证现象。

## 提交禁区

这些只允许留在本机（`.gitignore` 已挡，CI 的 `hygiene` job 再挡一次）：

- `lib/default-prompt-inject*.md*`（明文默认提示词，只从 `.bak` 加密槽产出 `lib/asset-table.js`）
- `intel/`、`docs/agents/`、`.cursor/`、任何 IDE/AI 工作区配置
- `*.tgz` `*.asar` `*.bak` `*.log`、宿主备份
- `.env*`（`.env.example` / `.sample` / `.template` 例外）、私钥、证书、`credentials.json`

## 归属与授权

- 仓库是 Apache-2.0：fork 与再分发必须保留 `LICENSE` 与 `NOTICE`，并写明来源
  **dsh-purge-safe / YangYuHou**。
- 禁止转售原件、换皮上架、作为商业产品分发。
- 提交即表示你同意以 Apache-2.0 授权你的贡献。

## 语言

中文、英文都收。README 有四份（`README.md` / `.en` / `.ja` / `.zh-CN`），改功能描述时请同步，
至少同步中文与英文。

## 从哪开始

`docs/BACKLOG.md` 里标了 `good first issue` 的条目都是刻意留出来的入口：CI 与校验器、
`--dry-run` / `--json`、备份 GC、`--explain <id>` 分诊、UI i18n。挑一条，开 issue 说一声，
避免两个人同时做同一件。
