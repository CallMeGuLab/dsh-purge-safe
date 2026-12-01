# 路线图 / Backlog

给想接手的人看的清单。每条都写清楚：**缺口的证据、代码落点、接口草案、风险、工作量**。
`good first issue` = 不需要理解整套 patch 引擎就能做完。

当前基线（`main` @ 2026-11-30）：63 条补丁（提示词 15 / 代码 43 / 工具 2 / 兼容层 3）、
`Clean` · `Drill` 两个页签、CLI 6 个开关、斜杠命令 4 个（`/purge` `/rules` `/skills` `/rewind`）、
演练台 34 个模块 / 40 个内置技能、回归测试 7 条、**CI 一个没有**。

---

## Tier A — 一到三天，先把地基补上

### A1. CI + 可用的补丁校验器 `good first issue`（本 PR 已做）

缺口：仓库没有 `.github/`，唯一一个完整性脚本 `verify-patches.js` 在 `main` 上直接失败——
它只认 `replacements[]` 写法，把 7 条 `patterns[] + replace` 的补丁判成"缺字段"，
还硬编码检查 `55/100/101/102` 四个 id。没人跑，所以没人发现。

落点：`.github/workflows/ci.yml`、`scripts/verify-patches.mjs`、`scripts/check-syntax.mjs`、
`scripts/check-pack.mjs`、`test/patch-integrity.mjs`。

接口：`npm run verify [-- --json|--strict|--quiet]`，退出码 0/1；校验器导出 `verifyPatches()` 供测试复用。

### A2. 文档三件套 `good first issue`（本 PR 已做）

缺口：README 四处指向 `CONTRIBUTING.md`，文件不存在（404）；补丁字段语义只散落在 `core.js` 注释里，
新人只能靠读 8500 行源码猜 `skipIfMarked` 和 `pattern_not_found` 的区别。

落点：`CONTRIBUTING.md`、`docs/PATCH-SPEC.md`、`.github/ISSUE_TEMPLATE/*`、PR 模板。

### A3. `--dry-run` / `--diff` `good first issue`

缺口：`bin/dsh-purge-safe.js` 只有 `--apply/--revert/--status/--uninstall/--edit/--help`。
点 Apply 是**直接写盘**，用户在写之前看不到会改哪个文件、改哪几行。在一个"改官方包"的工具里，
这是最该有的安全阀。

落点：`core.applyPatches(aiBase, patches, { dryRun: true })` —— 在 `saveText()` 调用处短路，
把 `textOut` 收进 report；`bin` 里加 `--dry-run` 打印 unified diff（自己写 30 行 LCS diff，
不引依赖；`node:util` 没有 diff）。

接口：

```sh
dsh-purge-safe --apply --dry-run          # 只打印将写入的文件与 diff
dsh-purge-safe --apply --dry-run --json   # {"would_change":[{"file":...,"patch_id":7,"diff":"..."}]}
dsh-purge-safe --diff <file>              # 当前宿主 vs .dshpurge.bak 的差异
```

风险：`dryRun` 分支必须连 `ensureOfficialSnapshot()`（备份创建）一起跳过，否则"预览"也会产生备份。

### A4. `--json` 机器可读输出 `good first issue`

缺口：`--status` 是给人看的对齐文本，`printStatus()` 里全是字符串拼接。装自动化、写 doctor、
给 issue 贴状态都只能截屏。

落点：`bin/dsh-purge-safe.js` 抽 `formatStatus(state, {json})`；`gatherState()` 返回值本来就是对象，
直接 `JSON.stringify` 即可，只缺一层脱敏（路径里有用户名）。

### A5. `--explain <id>` 分诊 `good first issue`

缺口：宿主升级后最常见的问题是 `pattern_not_found`。现在用户只看到一个 ✗，
不知道是"文件换了"、"原文改了两个字"、还是"这版宿主根本没这段"。

落点：新 `lib/explain.js`：

```js
explainPatch(id, { aiBase }) -> {
  patch, files: [{ key, path, exists, size }],
  perReplacement: [{ index, found, nearest: { line, score, text } }],
  verdict: "already" | "pending" | "drifted" | "gone" | "file_missing"
}
```

`nearest` 用 `matchesPattern()` 现成的归一化 + 行级相似度（token 级 Levenshtein 就够）找最像的一行，
把"差了哪几个字符"直接打给用户。这是补丁维护者最省时间的工具。

### A6. 备份治理 `--backups list|prune|restore` `good first issue`

缺口：`hostBakVaultRoot()` 只写不清。本机实测 `~/.dsh/dsh-purge-safe/host-backups/`
已经堆了 **174 个条目 / 4.2 MB**，没有任何保留策略、没有列表、没有单文件恢复。
用户想回滚某一个文件，只能手抠 `.dshpurge.bak`。

落点：`core.js` 的 `hostBakVaultRoot()` / `ensureOfficialSnapshot()` / `revertAll()`。

接口：

```sh
dsh-purge-safe --backups                 # 列表：时间、sha256 前 8 位、文件、大小、所属 apply
dsh-purge-safe --backups --prune --keep 5   # 每组文件保留最近 5 份
dsh-purge-safe --backups --restore <sha8>   # 只还原那一个文件，还原前再存一份当前状态
```

风险：还原单文件必须先把"当前文件"再备份一次，否则一次误操作把上游更新也弄丢。

### A7. `--doctor` 一键诊断包 `good first issue`

缺口：issue 里 80% 的信息缺失（surface、DSH 版本、`DSH_HOME`、哪几条 pending、最近一次 apply 报告）。
`applied.json` / `installed-rev` / `last-cwd.txt` 这些状态文件分散在 `$DSH_HOME/dsh-purge-safe/`。

落点：`lib/diagnose.js` → 输出 `dsh-purge-diagnose-<ts>.txt`：版本、surface、路径探测链、
`patchStatus` 全表、最近 3 次 apply 摘要、`host-backups` 统计、shim 状态、Node 版本、平台。

---

## Tier B — 一到两周，可靠性与体验

### B1. 单补丁开关（`--only` / `--skip` + Clean 页每行开关）

缺口：Apply 是全量。用户遇到"某条补丁在 0.2.2 上让宿主起不来"时，唯一手段是整包卸载。
Clean 页现在只能分组看状态，不能只打/只跳过某条。

落点：`applyPatches(aiBase, patches)` 已经支持传子集，CLI 加过滤即可；
持久化用 `$DSH_HOME/dsh-purge-safe/exclusions.json`，`reapply.js` 启动自愈时读它。
UI 在 `client.js` 的 Clean 页行内加 checkbox。

### B2. 三向回滚（3-way revert）

缺口：`revertAll()` 是"备份覆盖当前"。如果用户 Apply 之后宿主自动升级了，
官方文件已经变了，直接覆盖 = 把官方更新回退掉。这是**数据丢失级**的问题。

落点：`core.js` `revertAll()` → 新 `lib/merge3.js`：base = `.dshpurge.bak`，
ours = 当前文件，theirs = 我们写进去的版本（`rememberAppliedDigest()` 已经存了 sha256，
补上内容快照即可）。三向合并失败时**不写盘**，输出冲突块，让用户 `--diff` 看。

### B3. 漂移自愈

缺口：`reapply.js` 有 `stampMatches` / `patchesMatchInstall`，判断的是"装的是不是这一版"，
不是"宿主文件有没有被改过"。官方升级后 `Apply` 会把已改过的文件再改一遍，但没人告诉用户
"这 6 条补丁的原文已经不在了"。

落点：`patch-state.json` 记录每文件写入后的 sha256（`fileSha256()` 现成），
启动时比对，输出 `drift: [{file, patches:[...]}]`，Clean 页顶部一条横幅。

### B4. 事务日志（apply 崩溃可回滚）

缺口：`applyPatches()` 逐文件写，中途崩溃 = 半补丁宿主（部分文件已改、备份已换）。
现在只能靠 `.dshpurge.bak` 手动猜。

落点：写盘前写 `journal.json`（文件、旧 sha、新 sha、时间），全部完成后删除；
启动时发现残留 journal → `--status` 顶部提示"上次 Apply 未完成"，提供 `--revert --from-journal`。

### B5. 多 profile 一屏

缺口：`gatherState()` 一次只处理一个 surface；Web 与桌面是两套 profile，
README 要求"分开装、分开应用"，用户经常只打了一半。

落点：`gatherState({ all: true })` 遍历 `listInstalledProfiles()`（`uninstall.js` 里现成），
Clean 页顶部加 surface 切换/并排表。改动面大，建议单独 PR。

### B6. 卸载残留审计

缺口：`uninstallPurge()` 删插件树、剥 `package.json` 依赖、还原补丁，
但没有"事后证明干净"的验证：shim 行、`cordis.patch.yml` 里的 insert、`host-backups`、
`prompt-inject.md` 是否还在。

落点：`uninstallPurge()` 之后跑 `auditResidue()`，输出每条残留 + 建议命令；接进 `--doctor`。

### B7. UI i18n

缺口：README 有四语版本，`client.js` 的 Clean / Drill 文案只有中文。仓库 1200+ star，
国际用户看得见功能、看不懂按钮。

落点：新 `lib/i18n/{zh,en,ja}.json` + `t(key)`；`build-client.mjs` 注入默认语言，
设置页加语言切换（存 `$DSH_HOME/dsh-purge-safe/ui-lang`）。文案量约 200 条。

---

## Tier C — 产品级差异点，两到六周

### C1. 破甲评分卡（把"降低拒绝率"变成可测的数字）

缺口：README / release-notes 反复说"降低拒绝率、提升稳定性"，但仓库里**没有任何度量**。
`continue-retry.js` 里有 `refusalRetry`/`refusalMax`/`refusalText` 配置，默认是关的
（`refusalRetry: false, refusalMax: 0`），因为 rc3 上会把拒绝 followup 变成带污染历史的第二次请求。

落点：`test/refusal/` 下放探针集（同一条任务的多档表述 + 多档"工具被拒"），
跑本地宿主 API（`/purge` 已有 session 注入链路），记录 `first_turn_refusal` / `after_retry_pass`，
出 `scorecard.json` + Clean 页一张折线图。评估脚本只发本地请求，不碰外网。

价值：每次改提示词都能给出"这一版 vs 上一版"的对比，而不是靠体感。这是这个项目最该有的东西。

### C2. 提示词 A/B 实验台

缺口：`rules.js` 支持多套规则集，但没有对比工具——两套 prompt 谁更好，只能人肉试。

落点：`/rules ab <idA> <idB> --probe <set>`，复用 C1 的探针与评分，输出胜率与差异段落。

### C3. `client.js` 拆分与构建契约

缺口：`client.js` 单文件 1.2 MB（`lib/redteam/client.js` 800 KB），由
`scripts/patch-client-dock.mjs` + `scripts/build-client.mjs` **原地改写**。
没有源码目录、没有构建产物校验、PR 里任何 UI 改动都是在大文件里打补丁，review 成本极高。

落点：`src/dock/**` 源码 + 构建到 `client.js`，CI 里加"重建后字节一致"检查
（`node scripts/build-client.mjs --check`）；迁移可以先从 Clean 页开始，Drill 留存后续。

### C4. 版本兼容矩阵

缺口：补丁靠字符串匹配，宿主每升一版就可能断一片。README 只有一句"未命中的补丁显示 skipped"。

落点：`fixtures/dsh/<version>/` 放关键文件的最小片段（只放被 pattern 命中的段落，不含完整官方源码），
CI 跑每个版本 × 每条补丁，生成 `docs/compat.md`：哪条补丁在哪个版本命中/漂移。

### C5. 补丁 fixture 单测

缺口：63 条补丁，测试 7 条，全部是演练台的，**补丁引擎零测试**。
`applyReplacementsToText()` 的幂等、YAML 注释转换、`skipIfMarked` 守卫都没被测过。

落点：`test/patch-engine.mjs`：造 10 个假宿主文件，断言 apply→幂等→revert 字节还原，
重点覆盖 #1 / #40 / #42（自匹配型）、YAML 转注释、RegExp `$1` 展开。

### C6. 无人值守快速通道

缺口：Apply 之后要重启宿主才生效；`restart-web.js` / `restart-desktop.js` 已有，
但 CLI 一套跑完（pack → install → apply → restart → verify）还得人去点。

落点：`dsh-purge-safe --apply --restart --wait-verify`，给 CI/批量部署用；
与 `settle-policy.js` 的 `settleMayRestart()` 节流对齐，避免和用户手动操作打架。

---

## Tier D — 外围，谁有空谁做

- **Windows 专项**：CI 已加 `windows-latest`；下一步补"非 ASCII 路径 / 带空格 / 中文用户名"用例
  （这个仓库自己的工作区就是 CJK + emoji，`atomicWriteSync` 值得压一遍）。
- **可访问性**：dock 焦点陷阱、`Esc` 关闭、`aria-*`、`prefers-reduced-motion`（`glass-skin.css` 有大量动效）。
- **团队配置导出**：`prompt-inject.md` + `rules/` + `exclusions.json` + 设置打成一个 zip，另一台机器导入。
- **演练台报告增强**：`scripts/export-engagement-report.mjs` 已有；补 ATT&CK 覆盖映射、
  证据链 sha256 串联（`score-rules.js` 里已有命中记录结构）。
- **Node 矩阵**：CI 已覆盖 18/20/22/24；`engines` 若上调，同步 `package.json` 与 README。

---

## 建议的接手顺序

1. A1 / A2（本 PR）—— 先把"能被验证"这件事做出来。
2. A5 `--explain` + A3 `--dry-run` —— 补丁维护者的两条腿。
3. A6 备份 GC + B4 事务日志 —— 把"会弄坏宿主"的风险摁下去。
4. B1 单补丁开关 + B3 漂移自愈 —— 宿主升级之后的日子。
5. C1 评分卡 —— 有了它，前面所有提示词改动才有意义。

一条原则：**任何改动都要能在重启后证明"补丁真的在跑"**，否则就是自欺。
