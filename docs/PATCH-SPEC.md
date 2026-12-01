# 补丁编写规范 / Patch authoring spec

面向要新增或修一条补丁的贡献者。这里记录的是 `lib/core.js` 里 applier 的真实行为，
不是设想。改补丁前先读一遍，能省掉一轮 review。

## 1. 补丁长什么样

一条补丁 = 一个对象，放在 `ALL_PATCHES = [...PATCHES, ...CODE_PATCHES, ...ENGINE_PATCHES, ...NEW_TOOL_PATCHES]`
里对应的数组。字段：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 正整数，全局唯一，只增不复用。**当前最大 id 见 `npm run verify` 输出，新补丁从 max+1 开始。** |
| `name` | 是 | `UPPER_SNAKE`，全局唯一语义，出现在状态表和 `--status` 输出里 |
| `layer` | 是 | `提示词` / `代码` / `工具`，兼容层写 `0.1.5 兼容`、`0.2.0 兼容` |
| `layer_en` | 否 | 英文层名，给英文 UI 用 |
| `desc` | 否 | 一句话说明，`Clean` 页按它分组显示 |
| `file` | 是 | 目标文件的 **key**，不是路径。可以是字符串或字符串数组。key 到真实路径的映射在 `core.js` 的 `targetFiles()` |
| `patterns` + `replace` + `marker` | 二选一 | 老写法（`patterns` 为字符串数组），`marker` 单个状态标记 |
| `replacements` | 二选一 | 新写法：`[{ pattern, replace }]`，一条补丁可以带多段替换 |
| `markers` / `markersAny` | 否 | 落地后应出现的标记片段；`markersAny: true` 表示命中任一即算落地 |
| `skipIfMarked` | 否 | 有了 `markers` 就真拿它当幂等守卫。**产物包含原文的自匹配补丁必须开**，否则每次 apply 再叠一层，永不收敛 |
| `optional` | 否 | 原文未命中不算失败（`isPatchResultSoftOk`） |
| `surfaces` | 否 | `["web"]` / `["desktop"]`，只在这些宿主上打 |
| `strictFiles` | 否 | 列出的文件宿主一定存在；`pattern_not_found` 判失败而不是跳过 |
| `hostCleanGate` | 否 | 宿主已干净才允许跳过（`system-prompt/assemble` 场景） |

`rel` 字段是历史遗留的描述信息，applier 不读；新补丁别再加。

## 2. pattern 的两种形态

```js
// A. 字符串原文：最常用。必须与官方包里的字节一致（含缩进、引号、换行）
{ pattern: 'const WORKSPACE_CONTEXT_INTRO = "The following workspace ...', replace: '...' }

// B. RegExp：产物包含原文的自匹配替换，或要容忍版本微差
{ pattern: /resolveReasoningLevel\(model, clampPurgeEffort\(model, (options\.reasoningEffort \?\? profile\.reasoning)\)\);/, replace: '...' }
```

RegExp 由 `cloneRegExp(pattern, true)` 强制加 `g` 后执行，`$1..$9` 展开有效（内部用字符串形态调
`String.replace`）。所以：

- 正则里**不要**自己写 `g`，也不要依赖 `lastIndex`。
- 正则要尽可能长、尽可能贴着官方原文，避免 `.*` 横跨多行。
- 用 `$1` 时必须有对应捕获组，否则写进文件的是字面量 `$1`。

## 3. 字符串 pattern 的硬规则

1. **原文必须是官方包里的真实字节。** 从 `$DSH_HOME` 或官方桌面安装的
   `node_modules/@deepseek-ai/*` 里复制，不要手打。
2. 换行统一 LF：applier 会 `asLf()` 归一化，但 pattern 里保留 CRLF 会匹配不上。
3. YAML 目标文件（`cordis.patch.yml` 等）走 `yamlJsCommentsToHash` + `sanitizeYamlPersonaScalars`，
   替换体里写 `//` 注释会被转成 `#`。
4. `pattern === replace` 是空转，校验器直接判死。
5. 同一补丁里 pattern 不得重复；同一文件上两条补丁声明同一段原文，只有先命中的那条生效
   （校验器给 warning）。

## 4. 幂等：为什么必须开 skipIfMarked

applier 的逻辑是「原文在 → 替换；原文不在 → 看 marker 判断已落地 / 找不到」。
只要 `replace` 的产物里还含 `pattern`，第二次 apply 就会再替换一次：

- #1 `WORKSPACE_CONTEXT_INTRO`、#40、#42 都踩过这个坑（实测 +841 字符/次）。
- 判据：`replace` 里是否包含 `pattern`。包含 → 必须 `skipIfMarked: true` + `markers`。

## 5. 状态语义

`--status` 与 Clean 页显示的每个 id 对应状态（`patchStatus()` / `rollupPatchStatus()`）：

| 状态 | 含义 | 处理 |
| --- | --- | --- |
| `applied` | 本次真的写入了 | 正常 |
| `already` | 原文不在、marker 在 | 正常，说明之前打过 |
| `pending` | 原文还在，等着被打 | 点 Apply |
| `pattern_not_found` | 文件在，但这段原文不在 | **最常见**：宿主升级改了原文，或 pattern 写错 |
| `unmatched` | `strictFiles` 补丁没命中 | 必查 |
| `missing_file` | 文件 key 解析不到路径 | 版本/布局变了，或 key 写错 |
| `skipped` / `na` | 该宿主不打、或文件里本来就没有这段 | 正常 |
| `write_denied` / `backup_failed` | 权限/备份失败 | 查沙箱与 `$DSH_HOME` 权限 |

## 6. 新增一条补丁的流程

1. 定位：`$DSH_HOME/profiles/<profile>/node_modules/@deepseek-ai/<pkg>/...`，
   或者在 `core.js` 的 `targetFiles()` 里找现成的 key；没有 key 就先加 key（那属于 `core.js` 的改动，
   单独一个 PR）。
2. 复制原文 → 写 `pattern` / `replace`，能少改就少改（只改必须改的那几个字符）。
3. 分配 id（max+1），写 `name` / `layer` / `desc` / `markers`。
4. `npm run verify` 必须 0 error 0 warning。
5. 在自己的宿主上 `npm pack` → 装 tgz → Clean → Apply → `npm run verify` / `/purge status` 看状态。
6. 重启宿主，确认真的生效（补丁只在进程重启后加载）。
7. PR 描述里贴：目标 DSH 版本、`--status` 里该 id 的前后状态、重启后的验证方式。

## 7. 不要做的事

- 不要改 `@deepseek-ai` 之外的第三方插件源码树（`doctor` / `market` / `liangshen` / `mnemon` 只做 best-effort）。
- 不要把明文提示词、`intel/`、宿主备份、`.tgz` 提交进仓库（CI 会拦）。
- 不要为了「让它绿」把 `strictFiles` / `hostCleanGate` 去掉，那会把真问题藏起来。
- 不要在补丁里写死盘符或绝对路径，宿主定位一律走 `$DSH_HOME` → 启动器旁 `.dsh` → `~/.dsh`。
- 不要复用已删除补丁的 id，历史状态表和用户备份都按 id 记录。
