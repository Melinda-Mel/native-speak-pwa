# Cadence

Cadence 是一款 Mobile-first 的 AI 地道英语实时语音教练 PWA。纯静态 HTML、CSS 和原生 ES Modules，无构建步骤，可直接托管到 GitHub Pages。

## 本地运行

需要通过 HTTP(S) 打开，不能直接使用 `file://`：

```sh
python3 -m http.server 8080
```

然后访问 `http://localhost:8080`。麦克风与 Service Worker 在 localhost 或 HTTPS 下可用；iPhone 真机通话请使用 GitHub Pages HTTPS，并从 Safari「添加到主屏幕」。

## 使用

1. 在设置页粘贴自己的 Gemini API Key。Key 仅保存到当前浏览器 `localStorage` 的 `cadence_gemini_api_key`，仓库不包含任何凭据。
2. 选择 B1 / B2 / C1 难度与练习场景。联网且有 Key 时由 `gemini-3.5-flash-lite` 生成话题和 6–8 句预习表达；无 Key 或请求失败时使用内置题库。
3. 允许麦克风权限，开始 Gemini Live 双向音频通话。教练会通过 Function Calling 弹出地道改写卡并点亮预习句。
4. 挂断后，对话片段、改写、预习命中与可用录音会保存在本机复盘本，支持收藏、回听和删除。

## 隐私与限制

- 不提交、硬编码或在页面中预置 API Key。
- API 请求直接从浏览器发送到 Google，不经过中转服务器；Service Worker 只处理同源静态 GET 请求。
- 复盘与录音只保存在浏览器本地。存储配额不足时优先保留文字记录；清理 Safari 网站数据会删除它们。
- 录音使用浏览器 MediaRecorder 支持的音频格式；不支持时仍保留文字复盘。
- 实际 Live 模型权限、语音效果与连接质量取决于用户账号、网络和 Safari 版本。

## 文件

- `js/app.js`：视图、通话状态、复盘与交互
- `js/store.js`：本机持久化
- `js/topic-service.js`：话题生成与内置题库
- `js/gemini-live.js`：Live WebSocket 与 Function Calling
- `js/audio-engine.js` / `js/pcm-worklet.js`：PCM 采集、播放、打断与录音
- `sw.js`：静态资源缓存，不拦截 API 请求
