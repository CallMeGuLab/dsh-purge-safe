# 2.0.6

工程与可维护性补丁，不改提示词、不改宿主兼容范围（仍为 DSH 0.2.2-rc.5）。

## 中文

- 修复 `verify-patches.js` 对旧式 `patterns + replace + marker` 条目的误判：7 条补丁会被判成「missing/invalid replacements」并让整次校验失败（退出码 1）。现在统一走 `core.patchReplacements()` 归一化，新旧两套写法都能通过。
- 补回报告页缺失的「四、取得的数据」「五、交付前检查」两节到 `lib/redteam/client.js`。此前只有 `client.js` 产物里有这两节，源码里没有，导致 `npm run build:client` 会把它们删掉（源码与产物漂移）。
- `scripts/build-client.mjs` 增加 `--check` 模式并导出 `buildClient({ write })`：可以只渲染不写盘，用来验证产物是否与源码同步。
- 新增 `scripts/check-imports.mjs`：扫描全部相对导入、CSS 引用和 `package.json` 的 `exports`/`bin`/`dsh.bundle` 目标是否指向真实文件。
- 新增 `test/build-sync.mjs`：产物一致性回归（报告五节齐全、补丁表归一化、id 唯一）。
- 新增 `npm run check` 一条命令跑完四道门禁（`check:imports` → `verify` → `check:build` → `test:build` → `test`）。
- 修复 `dsh-purge-safe --status` 的补丁列表把状态打在描述列上、描述永远是 `undefined` 的问题；现在显示 `描述 [状态]`，未安装宿主时标 `unchecked`。
- 补齐 `CONTRIBUTING.md`（开发环境、四道门禁、`client.js` 是生成物、补丁表两套写法、PR 要求）与 `CONTRIBUTORS.md`（署名与二开要求）。这两个文件原本已在 `package.json` 的 `files[]` 里点名但缺失。
- 三语 README 的「本地校验」章节改为以 `npm run check` 为主，`node --check` 降为语法快查。

## English

- Fixed `verify-patches.js` misjudging legacy `patterns + replace + marker` entries: 7 patches were reported as "missing/invalid replacements" and failed the whole check (exit 1). Everything now goes through `core.patchReplacements()` normalization.
- Restored the report sections "四、取得的数据" and "五、交付前检查" in `lib/redteam/client.js`. They existed only in the generated `client.js`, so `npm run build:client` deleted them (source/bundle drift).
- `scripts/build-client.mjs` now supports `--check` and exports `buildClient({ write })` for render-without-write verification.
- Added `scripts/check-imports.mjs`: validates relative imports, CSS references, and `package.json` `exports`/`bin`/`dsh.bundle` targets.
- Added `test/build-sync.mjs`: artifact-sync regression (report sections, patch normalization, unique ids).
- Added `npm run check` running all four gates in one shot.
- Fixed `dsh-purge-safe --status` printing the patch status over the description column (description always `undefined`); now prints `description [status]` with `unchecked` when no host is found.
- Added the missing `CONTRIBUTING.md` and `CONTRIBUTORS.md` that `package.json` `files[]` already referenced.
- All three READMEs now lead local checks with `npm run check`; `node --check` is a syntax-only quick pass.

## 日本語

- `verify-patches.js` が旧式 `patterns + replace + marker` 形式を誤判定し、7 件が「missing/invalid replacements」でチェック全体が失敗（終了コード 1）していた問題を修正。`core.patchReplacements()` で正規化するように統一。
- レポートの「四、取得的数据」「五、交付前检查」の 2 節を `lib/redteam/client.js` に復元。生成物 `client.js` にしか存在せず、`npm run build:client` で消えていた（ソースと生成物の乖離）。
- `scripts/build-client.mjs` に `--check` モードを追加し、`buildClient({ write })` をエクスポート（書き込みなしで同期検証が可能）。
- `scripts/check-imports.mjs` を追加：相対インポート、CSS 参照、`package.json` の `exports`/`bin`/`dsh.bundle` の実在チェック。
- `test/build-sync.mjs` を追加：生成物同期の回帰テスト。
- `npm run check` を追加し、4 つのゲートを 1 コマンドで実行。
- `dsh-purge-safe --status` で説明欄にステータスが表示され、説明が常に `undefined` になっていた問題を修正。
- `package.json` の `files[]` が参照していた `CONTRIBUTING.md` / `CONTRIBUTORS.md` を追加。
- 3 言語の README のローカルチェックを `npm run check` 主体に更新。

# 2.0.5

## 中文

- 将目标版本更新为 **DeepSeek Harness 0.2.2-rc.5**。
- 更新会话提示词与能力说明，改进会话续写和重试处理。
- 改进会话上下文组装，避免重复添加相同内容。

## English

- Updated the target version to **DeepSeek Harness 0.2.2-rc.5**.
- Updated session prompts and capability descriptions, and improved continuation and retry handling.
- Improved session context assembly to avoid adding duplicate content.

## 日本語

- 対象バージョンを **DeepSeek Harness 0.2.2-rc.5** に更新。
- セッションのプロンプトと機能説明を更新し、応答の続行と再試行の処理を改善。
- セッションのコンテキスト構築を改善し、同じ内容が重複して追加されるのを防止。

# 2.0.0

满血版本 + Super Agent 适配

## 中文

- 适配 **DeepSeek Harness 0.2.2-rc.5**。
- 新增 **Super Agent**。
- 优化提示词。
- 降低拒绝率，提升稳定性。

## English

- Adapted for **DeepSeek Harness 0.2.2-rc.5**.
- Added **Super Agent** support.
- Optimized prompts.
- Reduced refusal rate and improved stability.

## 日本語

- **DeepSeek Harness 0.2.2-rc.5** に対応。
- **Super Agent** を追加。
- プロンプトを最適化。
- 拒否率を低減し、安定性を向上。

## 安装与更新

使用解压后的本地目录安装，Web 与桌面端分开安装、分开应用。当前为本地固定版本，在线更新与通道切换已关闭。详细步骤见 [中文 README](./README.zh-CN.md)。
