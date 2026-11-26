# dsh-voice-duplex

DSH（DeepSeek Harness）的语音对讲插件：点按钮或喊唤醒词开始，你一句我一句，回答用豆包语音合成 3.0 念出来，朗读中再喊一次唤醒词即可打断。

## 功能

- **语音 / 按钮唤醒**：常驻本地关键词监听，只送本地识别判断，不产生费用
- **对讲循环**：说完停顿 1.25 秒自动发送，回答播完自动回到聆听
- **唤醒词打断**：朗读中重复唤醒词立即停播；不靠音量阈值，噪音不会误触发
- **18 个中文音色**：豆包 3.0 预置音色，面板内切换，切换即试听
- **语速 1–2×**：通过 `voice_settings.speed` 传给服务端
- **多语言识别**：自动 / 中文 / English / 粤语 / 日语 / 韩语
- **静默退出**：唤醒后 10–120 秒无声音自动退出聆听
- **设置内填写 API Key**：存于本机 `~/.dsh/voice-duplex.json`，浏览器拿不到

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

## 配置

1. 面板右侧 ⚙ → 粘贴豆包语音合成 3.0 的 API Key → 保存
2. 在 [豆包语音控制台](https://console.volcengine.com/speech/app) 的「API Key」页创建 key；应用需开通「语音合成 3.0」

## 实现要点

- 识别：官方包的 SenseVoice-small，本地 CPU 推理，整段识别
- 合成：Host 侧代理 `voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming`，按句切分播放
- 打断：朗读时开一路本地识别循环，命中唤醒词即停播
- Agent 与工具链完全复用 DSH 自身，不替换对话模型

架构细节见 [docs/方案.md](docs/方案.md)，安装与排障见 [INSTALL.md](INSTALL.md)。

## 注意

- 云端合成失败会在状态栏提示原因，不会静默退回系统语音
- API Key 只存本机，请勿把 `~/.dsh/voice-duplex.json` 分享出去
- 若要发布到 npm，请把 `package.json` 的 `name` 与 `client.js` 里的模块 id 同时改名，二者必须一致

## License

MIT
