# 玲珑语音 · Linglong Voice

DSH（DeepSeek Harness）的语音对讲插件：点按钮或喊唤醒词开始，你一句我一句，回答用豆包语音合成 3.0 念出来，朗读中再喊一次唤醒词即可打断。

> 玲珑系列（Linglong）的第一个插件。后续插件沿用 `dsh-linglong-*` 命名。

## 功能

- **语音 / 按钮唤醒**：常驻本地关键词监听，只送本地识别判断，不产生费用
- **对讲循环**：说完停顿 1.25 秒自动发送，回答播完自动回到聆听
- **唤醒词打断**：朗读中重复唤醒词立即停播；不靠音量阈值，噪音不会误触发
- **18 个中文音色**：豆包 3.0 预置音色，面板内切换，切换即试听
- **语速 1–2×**：通过 `voice_settings.speed` 传给服务端
- **多语言识别**：自动 / 中文 / English / 粤语 / 日语 / 韩语
- **静默退出**：唤醒后 10–120 秒无声音自动退出聆听
- **全局设置入口**：顶栏「🎙 玲珑语音」按钮，不打开会话也能配置
- **设置实时同步**：顶栏与输入框下方两处面板共享同一份设置
- **API Key 存本机**：`~/.dsh/linglong-voice.json`，浏览器拿不到

## 前置条件

需要先安装官方本地语音识别包：

```
plugin_manager install_bundle @deepseek-ai/dsh-experimental-voice-input-bundle
```

没有它，语音面板不会出现（识别依赖它提供的 `speechToText` 服务）。

## 安装

```
plugin_manager install_bundle <本仓库目录或 dist/*.tgz>
```

装完**重启一次 DSH**，刷新页面。

从旧版 `dsh-voice-duplex` 升级：先卸载旧包，再装本包；旧的 API Key 与本地设置会自动迁移。

## 配置

1. 顶栏「🎙 玲珑语音」或输入框下方 ⚙ → 粘贴豆包语音合成 3.0 的 API Key → 保存
2. 在 [豆包语音控制台](https://console.volcengine.com/speech/app) 的「API Key」页创建 key；应用需开通「语音合成 3.0」

## 实现要点

- 识别：官方包的 SenseVoice-small，本地 CPU 推理，整段识别
- 合成：Host 侧代理 `voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming`，按句切分播放
- 打断：朗读时开一路本地识别循环，命中唤醒词即停播
- Agent 与工具链完全复用 DSH 自身，不替换对话模型

安装与排障见 [INSTALL.md](INSTALL.md)，发布步骤见 [PUBLISH.md](PUBLISH.md)。

## License

MIT
