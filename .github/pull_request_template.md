## 这个 PR 做了什么

<!-- 一句话。修 bug 就写现象 + 根因；加补丁就写目标宿主版本 + 补丁 id。 -->

## 类型

- [ ] 新补丁 / 修补丁
- [ ] `lib/core.js`（定位 / 备份 / 回滚 / 幂等）
- [ ] CLI / 脚本 / CI
- [ ] UI（`client.js`）
- [ ] 文档

## 验证

- [ ] `npm run ci` 全绿（syntax / verify --strict / test / check:pack）
- [ ] 在真实宿主上 `npm pack` → 安装 tgz → 重启 → `Clean → Apply` → `/purge status` 验证过
- [ ] 涉及补丁的：贴了该 id 改动前后的状态（`applied` / `already` / `pattern_not_found` …）
- [ ] 涉及回滚的：`--revert` 之后宿主的 `.dshpurge.bak` 已清空、文件字节还原

## 影响面

<!-- 会不会动到已有补丁的 id / 显示分组 / 备份格式？会不会让老用户的状态表变脏？ -->

- 新增补丁 id：
- 改动的文件：
- 需要用户做的事（重新 Apply / 重启 / 重新装 tgz）：

## 自查

- [ ] 没有提交明文提示词、`intel/`、`docs/agents/`、`*.tgz` / `*.bak` / 凭据
- [ ] 保留了 `LICENSE` 与 `NOTICE` 的署名要求
- [ ] 一个 PR 只做一件事
