# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

纯静态 HTML、CSS 与原生 ES Modules，零构建步骤；部署到 GitHub Pages，并作为 iPhone Safari 主屏幕 PWA 使用。

## Users

- 已确认：需要练习 B1–C1 地道英语口语的学习者。
- 从中文释义与产品文案推断：主要面向中文母语者，常在日常闲聊、职场、旅行、深度观点或情绪表达场景中练习。

## Product Purpose

Cadence 每天围绕一个适合当前难度与场景的话题，先提供 6–8 句可立即使用的地道表达，再通过 Gemini Live API 进行可自然打断的实时语音练习。AI 教练以“心流优先”的方式自然接话并改写，同时把改写与预习句命中沉淀到屏幕上和本地复盘本中。

## Positioning

不是逐句打断评分的口语考试工具，而是在持续对话中即时给出“You said → Native way + 中文点拨”的轻量语音教练；预习表达会在真实使用中自动点亮。

## Operating Context

移动优先，主要运行于 iPhone Safari 的 HTTPS / 主屏幕环境。用户先选择难度与场景、预习表达，再授权麦克风开始通话，结束后在本地复盘、收藏与回听。

## Capabilities and Constraints

- 每日话题与预习句由 `gemini-3.5-flash-lite` 生成；无 API Key 或离线时使用内置题库。
- 实时语音使用 Gemini Live API 双向音频 WebSocket，支持输入/输出转写、Function Calling 与自然打断。
- API Key 只能由用户在设置页输入并保存到当前浏览器 `localStorage`，严禁进入仓库。
- 复盘记录、偏好、收藏与通话录音只保存在本机浏览器。
- 纯静态资源可由轻量 Service Worker 缓存，不拦截 API 请求。
- 实际 Gemini 模型可用性与实时音频质量依赖用户凭据、网络和浏览器能力。

## Brand Commitments

产品名为 Cadence。视觉必须为 Warm Editorial：日间温润纸感、赤陶暖橙与鼠尾草绿；标题和英文例句使用优雅衬线体；通话界面使用沉浸暖黑与随声音呼吸的暖光球体。

## Evidence on Hand

任务规格提供了已验证的 Gemini 文本及实时端点、模型选项、配色与技术约束。仓库初始仅有 `README.md`，没有现成用户数据、商业证明或媒体资产。

## Product Principles

1. 保持对话心流，纠正服务于表达而不是阻断表达。
2. 每次练习只推进少量、可复用的地道表达。
3. 学习痕迹自动沉淀，复盘不打断练习。
4. 凭据与学习数据由用户本机掌控。
5. 无 Key、离线或浏览器降级时仍提供清晰可恢复的下一步。

## Accessibility & Inclusion

需支持安全区、触控目标、键盘焦点、减少动态效果偏好，并为实时状态与改写卡提供可读文本。
