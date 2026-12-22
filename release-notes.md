# 2.0.7

## 中文

2.0.6 发布后的问题修复与工程加固；版本上调以便插件管理器与 pnpm 将重建包识别为新版本。

- 修复 `continue-retry`：`commitmentRetry` 默认关闭，重试待处理标记按会话隔离，工具活动与插件 followup 不再触发催交付，预算加 10 分钟时间窗。
- 修复 nuclei 模板刷新收尾失败被误判和同步 I/O 阻塞；模板清理失败改为异步记录，不再拖住启动主线程。
- 恢复报告「取得的数据」「交付前检查」两节到红队源码并重建 client，补充 client/source 同步、语法、打包检查和 CI。
- 卸载前备份用户 `prompt-inject.md` 与 `rules/`；README 的 AI 安装指令不再广播 TG 号，并补充无需先卸载旧版的更新说明。
- 吸收 PR #6/#7 的校验与工具链改进，并补上 rewind 轮询的全局面板守卫。
- 全量校验：全新 0.3.0-rc.4 解包副本 **63/63** 补丁命中，重复应用幂等；测试 **17 项**、语法 **86 文件**、client 同步与打包检查通过。

## English

Issue fixes and engineering hardening after 2.0.6; the version is bumped so Plugin Manager and pnpm treat the rebuilt archive as a new release.

- Hardened `continue-retry`: `commitmentRetry` is off by default, pending retry is per-session, tool activity and plugin followups suppress commitment nudges, and the budget uses a 10-minute window.
- Fixed nuclei template refresh cleanup being misclassified as failure and blocking the startup thread; cleanup is now async and logged.
- Restored the report data and deliverable preflight sections in the source client, rebuilt `client.js`, and added client/source, syntax, pack and CI checks.
- Uninstall now backs up the user prompt and rules; README AI install messages no longer broadcast a TG handle, and update docs clarify that uninstalling first is unnecessary.
- Incorporated validation/CI/documentation improvements from PRs #6/#7 and added the rewind-poll global-panel guard.
- Validation: **63/63** patches on a clean 0.3.0-rc.4 extraction, second apply idempotent, **17 tests**, **86-file** syntax pass, client-sync and pack checks pass.

# 2.0.6

## 中文

DSH 0.3.0-rc.4 兼容维护版本。原始项目、提示词、红队模块与署名仍归 YangYuHou 及原贡献者所有；本版本仅在其基础上做下游兼容更新。

- 将目标版本与 `engines.dsh` 更新为 **0.3.0-rc.4**，并清理已不存在的客户端模块引用。
- 按 0.3.0-rc.4 的宿主接口刷新补丁：升级授权参数、重复工具守卫调用、complete 提示词保留，以及 DeepSeek / pi-ai 的 system 消息处理。
- 将「每步用当前完整提示词替换首条系统提示」的兼容行为接入新的 `systemUpdates` 路径，在提示词变化或存在增量节点时重建。
- 新增 `scripts/restart-on-update.mjs` 独立重启看门狗，并加固 `scripts/install-local.*`：记录运行中的真实桌面端路径，安装后自动重开；如果热装已进入 `apply()`，插件也会按包时间戳安排一次自动重启。
- README 安装说明与 AI 提示词补充安装卡死复盘：先预置看门狗，不等待 `install_bundle` 返回，不重试被重启打断的安装，重开后再验证。
- 将默认身份锚点、出厂提示词和安装输出中的个人账号与人格标识清理为通用称呼和通用角色；README 中的原作者署名、社区入口与溯源信息保持不变。
- 全量校验：全新 0.3.0-rc.4 解包副本 **63/63** 补丁命中，重复应用幂等，语法检查、补丁校验与现有单测通过。

## English

DSH 0.3.0-rc.4 compatibility maintenance release. The original project, prompt set, red-team modules and attribution remain with YangYuHou and the original contributors; this is a downstream compatibility update only.

- Updated the target and `engines.dsh` metadata to **0.3.0-rc.4**, and dropped a stale client module reference.
- Refreshed patch anchors for the 0.3.0-rc.4 host surfaces: escalation approval arguments, the repeat-tool guard call, complete-prompt retention, and DeepSeek / pi-ai system-message handling.
- Routed the replace-first-system-prompt behaviour through the new `systemUpdates` path, rebuilding when the prompt changes or delta system nodes remain.
- Added the detached `scripts/restart-on-update.mjs` watchdog and hardened `scripts/install-local.*`: the real running desktop executable is recorded and relaunched after install; if a hot install reaches `apply()`, the plugin also schedules one relaunch based on package timestamps.
- Added the live-install post-mortem to the README install notes and AI instructions: arm the watchdog first, do not await `install_bundle`, do not retry an interrupted install, and verify after the restart.
- Replaced personal handles and persona names in the default anchor, bundled prompt and installer output with generic labels and roles; the original author attribution, community entry points and source references remain in the README.
- Full validation: **63/63** patches apply to a clean 0.3.0-rc.4 extraction, a second apply is idempotent, and syntax checks, the patch verifier and the existing tests pass.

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
