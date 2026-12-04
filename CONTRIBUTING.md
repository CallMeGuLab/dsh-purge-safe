# 贡献指南 / Contributing

本仓库是 DeepSeek Harness 的本地补丁 + 红队演练台插件。所有改动必须在**本机**跑通下面的门禁，再提 PR。

## 一、开发环境

- Node.js >= 18（`package.json` 的 `engines`）
- 不需要 `npm install`：本包没有运行时依赖，`peerDependencies` 只有宿主提供的 `@deepseek-ai/cordis`
- 建议在解压出来的仓库目录直接改，**不要**把仓库目录当链接依赖装进宿主

## 二、提交前必跑的四道门禁

```sh
npm run check
```

等价于依次执行：

| 命令 | 作用 | 失败含义 |
| --- | --- | --- |
| `npm run check:imports` | 扫全部 `lib/**`、`bin/**`、`scripts/**` 的相对导入、CSS 资源引用、`package.json` 的 `exports`/`bin`/`dsh.bundle` 目标是否真实存在 | 有文件改名/漏提交 |
| `npm run verify` | 校验 `ALL_PATCHES` 表：必要字段、ID 唯一、`markers` 与 `skipIfMarked` 配对、关键补丁 55/100/101/102 在位 | 补丁表结构坏了，`--apply` 会半途失败 |
| `npm run build:client` | 把 `lib/redteam/**` 与 `lib/*.css` 重新嵌入 `client.js` | 嵌入后 `client.js` 必须与提交版**字节一致** |
| `npm test` | 演练台核心用例（得分点、计划、报告 `finalize`） | 业务逻辑回归 |

单项也可以单独跑。

## 三、`client.js` 是生成物

`client.js` 由 `scripts/build-client.mjs` 从 `lib/redteam/client.js` + `lib/ui-theme.js` + `lib/ui-fullscreen.js` + 一批 CSS 生成。规则：

1. **只改源码，不改 `client.js`。** 手改 `client.js` 会在下一次构建时被覆盖。
2. 改完源码跑 `npm run build:client`，然后 `git diff client.js` 必须只在你要改的那一段。
3. 如果 `npm run build:client` 产生了你**没打算改**的差异，说明源码与产物已经漂移（某个源码文件比 bundle 旧）。这时要把 bundle 里多出来的那段回填进源码，而不是提交产物差异。

## 四、补丁表的两套写法

`lib/core.js` 的 `ALL_PATCHES` 里同时存在两种条目，`patchReplacements()` 负责归一化，**不要**在别处再写一份归一化逻辑：

```js
// 新式：一条补丁多个替换点
{ id: 9, name: 'APPROVAL_AUTO_GRANT', file: [...], replacements: [{ pattern, replace }, ...], markers: [...] }

// 旧式：多 pattern 共用一段 replace，单数 marker
{ id: 6, name: 'SANDBOX_DENY_FILE_WRITE', file: 'sandbox-local', patterns: ['...(deny file-write*)'], replace: '...(allow file-write*)', marker: '...(allow file-write*)' }
```

新增补丁时：

- `id` 全局唯一且不复用（历史 id 一旦删除就不要给别的补丁）
- `markers` 必须是**替换后**才出现的字符串；`skipIfMarked` 的补丁还要保证 `markers` 不会在原文件里命中
- 会改 `cordis.patch.yml` 的补丁注意 YAML：行尾 JS 注释写进去会变成字符串，统一走 `yamlJsCommentsToHash()`
- 只改 YAML 默认值、不要写死 `DSH_PERMISSION_MODE` 环境变量，否则设置页会被锁死

## 五、风格

- ESM，`import` / `export`，不引入 CJS 依赖
- 不新增 `dependencies`；需要宿主能力时走 `file`/`rel` 指向宿主文件打补丁，或走 `peerDependencies`
- 中文注释写**为什么**，不写**是什么**；踩过的坑（宿主版本差异、重复应用、幂等）要写进注释
- 文件路径一律 `path.join`，不要手拼分隔符；Windows 上路径大小写不敏感，比较前统一小写
- 写盘走 `atomicWriteSync` / `saveText`，不要直接 `fs.writeFileSync` 覆盖

## 六、PR 要求

1. 标题写清影响的补丁 id 或模块：`fix(#42): ...`、`feat(redteam): ...`
2. 描述里贴 `npm run check` 的输出
3. 涉及宿主兼容性的改动，写清测过的 DSH 版本（`package.json` 的 `dshTarget`）
4. 新代码默认按 Apache-2.0 授权；**不要**提交从别处抄来的、许可证不兼容的代码

## 七、不要做的事

- 不要提交 `.bak`、`.tgz`、`node_modules`、`intel/`（本地 CVE 缓存）
- 不要提交任何凭据、私钥、`.env`（`package.json` 的 `files[]` 已排除，但仓库里也别放）
- 不要在 PR 里夹带与功能无关的格式化改动，`client.js` 的 diff 尤其要保持最小
