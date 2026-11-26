# 上传与发布

## 更新到 GitHub

本仓库已配置好 Git 与凭证，改完代码执行：

```powershell
cd "$env:USERPROFILE\Desktop\dsh-linglong-voice"
git add -A
git commit -m "说明这次改了什么"
git push
```

## 发 npm（可选）

当前包名 `dsh-linglong-voice`，未占用时可直接发布：

```powershell
npm login
npm publish --access public
```

发布后别人直接：

```
plugin_manager install_bundle dsh-linglong-voice
```

注意：改包名时必须同时改 `client.js` 第一行的模块 id（`id: 'dsh-linglong-voice'`），二者必须完全一致，否则客户端面板加载不出来。

## 系列命名

玲珑系列统一前缀：

- 主包：`dsh-linglong-voice`（玲珑语音）
- 后续：`dsh-linglong-*`（例如字幕、朗读、播客）
- 仓库：`dsh-linglong-<模块>`
- 中文名统一叫「玲珑 ××」

## 从旧版迁移

旧包名 `dsh-voice-duplex`，仓库 `dsh-voice-duplex`。升级步骤：

1. `plugin_manager remove_bundle @local/dsh-voice-duplex`（或旧包名）
2. 安装新包
3. 重启 DSH
4. API Key 会从 `~/.dsh/voice-duplex.json` 自动读取；本地设置（音色、语速、唤醒词等）同样自动迁移
