<div align="center">

🌐 **简体中文** · [English](./README.en.md)

# Cadence

### 说得更地道，也更像你自己
**An AI English speaking coach that talks *with* you, not *at* you.**

**原生语音 · Live Voice** &nbsp;·&nbsp; **隐形纠错 · Invisible Recasts** &nbsp;·&nbsp; **电影句库 · Cinematic Cards** &nbsp;·&nbsp; **四步精听 · 4-Step Dictation**

[![PWA](https://img.shields.io/badge/PWA-installable-4A7C59?style=flat-square&logo=pwa&logoColor=white)](https://melinda-mel.github.io/native-speak-pwa/)
[![Zero Backend](https://img.shields.io/badge/backend-zero-D96B43?style=flat-square)](#privacy)
[![Gemini Live](https://img.shields.io/badge/Gemini-Live%20Voice-4285F4?style=flat-square&logo=google&logoColor=white)](#features)
[![42 Real Passages](https://img.shields.io/badge/42-Real%20Passages-9B3B48?style=flat-square)](#features)
[![MIT](https://img.shields.io/badge/license-MIT-6E6A63?style=flat-square)](./LICENSE)

**不背标准答案，不和机器人尬聊。**<br>
用 Gemini Live 原生语音陪你真实对话，在后台悄悄把「中式英语」换成母语者会说的话；聊完自动沉淀成你的复盘本。<br>
再用 42 篇真实英文长文 + 四维 AI 口音打分，把「听得懂」练成「说得出」。

[**🚀 立即在线体验 Live Demo →**](https://melinda-mel.github.io/native-speak-pwa/)

[为什么是 Cadence](#why) · [四大核心体验](#features) · [隐私与 BYOK](#privacy) · [30 秒上手](#quick-start)

<sub>无需安装 · 手机浏览器直接打开 · 你的 API Key 只留在你自己的设备里</sub>

</div>

---

> **EN** — Cadence is a mobile-first, zero-backend PWA for becoming a more native-sounding English speaker. It pairs low-latency Gemini Live voice with invisible recasts, cinematic phrase cards, and a 42-passage dictation studio. Bring your own API key; every byte of learning data stays on your device.

## 📸 一眼心动 / Product tour

| 首页 · 今日教练与电影感句库 | 实时通话 · 双语对话与改写卡 |
|:---:|:---:|
| <img src="./docs/screenshots/home-preview.png" width="720" alt="Cadence 首页：Cadence / Hermione / Elon 三位 3D 教练切换、B1/B2/C1 难度、电影感预习句库与固定开始通话按钮"> | <img src="./docs/screenshots/live-call.png" width="240" alt="Cadence 实时通话页：76px 呼吸光环头像、浅色 3D 场景毛玻璃背景、双语对话流、赤陶橙地道改写卡与鼠尾草绿教练金句卡"> |
| *Cadence / Hermione / Elon 随时换口吻，B1–C1 与场景随心切，预习句自带电影空镜剧照。* | *原生语音通话中进行高密度纠错：橙色「地道改写」+ 绿色「教练刚用了」，不打断表达。* |

| 精听训练馆 · 42 篇真实原文与逐词红绿诊断 |
|:---:|
| <a href="./docs/screenshots/dictation-score.png"><img src="./docs/screenshots/dictation-score.png" width="760" alt="Cadence 精听训练馆：42 篇真实英文原文库筛选、第 2 轮十篇挑战、Wikipedia 真实出处、逐词红绿 Diff 听写诊断"></a> |
| *42 篇真实出处长文随选随练；多轮十篇挑战、流式秒出声盲听、逐词红绿 Diff 与 AI 四维口音打分一次到位。* |

---

<a id="why"></a>

## 😮‍💨 为什么是 Cadence？ / Why Cadence?

大多数口语 App 的问题，不是内容不够，而是**练习方式不对**：

| 传统口语 App | Cadence 的解法 |
| --- | --- |
| **假对话自嗨**：固定剧本、机械追问，聊三句就出戏。 | **真实的双向语音**：Gemini Live 原生音频、可随时打断，教练会接住你的故事，而不是念台词。 |
| **聊完不纠错**：只给一个“说得不错”，下次还是同一句中式英语。 | **不打断心流的双引擎纠错**：后台悄悄生成「地道改写卡」与「教练刚用了」金句卡，聊完自动进复盘本。 |
| **背完就忘**：单词表背了一堆，真到开口还是 I very like it。 | **输入 → 输出闭环**：电影感情境预习 → 真实通话 → 地道改写 → 四步精听听写 → 四维 AI 口音打分。 |
| **泛听没效果**：1 分钟小短文、听个热闹，抓不住连读弱读。 | **42 篇 2–3 分钟真实长文**：逐句盲听、逐词红绿对照、按意群跟读，练的是耳朵和嘴。 |

Cadence 不把你训练成“标准答案复读机”。<br>
它只做一件事：**让下一次开口，更像你，也更像母语者。**

---

<a id="features"></a>

## ✨ 四大核心体验 / Four things that make it different

### 1) 🎙️ 原生低延迟实时语音 + 真实人物角色 / Native low-latency voice & real personas

- **Gemini Live 原生双向音频**：不是语音转文字再合成，而是像打电话一样自然；支持随时打断，教练立刻住口听你说。
- **三位精挑细选的 3D 教练**：阳光咖啡馆的 **Cadence**、魔法学院学霸 **Hermione**、硅谷极客 **Elon**。每位都有独立声线、性格、Pixar 风格头像与专属 3D 场景。
- **自定义任意角色**：给它一个名字和一句话人设，就能生成专属教练；有智谱 Key 时还会生成专属 3D 头像与场景。
- **沉浸式通话界面**：76px / 82px 动态呼吸光环头像、浅色通透的 3D 场景毛玻璃背景、双语对话流与实时字幕。
- **B1 / B2 / C1 三档语速与词汇策略**：从「顺畅开口」到「母语密度」，同一个话题也能练出不同难度。

### 2) ✨ 双引擎不打断纠错 + 教练金句抓取 / Invisible dual-engine recasts

传统 AI 教练一纠错就打断，一打断你就忘了自己要说什么。Cadence 把纠错放到后台：

- **赤陶橙「地道改写卡」**：你说 `I very like this café`，它悄悄递上一句 `I'm really into this café`，配中文点拨，不抢你的话。
- **鼠尾草绿「教练刚用了」金句卡**：把教练刚刚说出的高级表达实时截获，变成可直接收藏、可跟读的语料。
- **Function Calling 驱动的双引擎**：`log_recast` 负责改写与表达升级，`mark_phrase_used` 负责点亮预习句；两者都只做安静的后台动作，不打断对话。
- **聊完即复盘**：话题、逐句对话、改写卡、金句、预习命中与录音自动沉淀到本机复盘本，支持收藏、回听和删除。

### 3) 🎬 美剧电影感情境预习句库 / Cinematic context phrase cards

- **先从画面进入语境**：每句预习表达都配一张电影空镜感剧照闪卡，点开即可全屏查看。
- **智谱 CogView-3-Flash 免费生图**：填了自己的智谱 Key，就能为每句话生成专属画面；同一句话复用本地缓存，刷新不重复消耗额度。
- **真实教练音色点读**：点一下就能听教练用当前角色的声音读出这句话，听到的是“这个人会怎么说”，不是机器朗读。
- **B1 / B2 / C1 × 5 大场景**：日常闲聊、职场沟通、旅行生活、深度观点、情绪表达；再加 6–8 句预习表达，开口前先有弹药。

### 4) 🎧 尚雯婕「四步精听」训练馆 / Four-step dictation studio

> 盲听 → 听写 → 诊断 → 跟读。一篇啃透，再换下一篇。

- **42 篇真实出处英文原文**：30 篇 10–15 句的 Wikipedia 长文 + 12 篇经典演讲 / 访谈 / 报道；每篇保留原始英文句子，标明真实 `sourceName` 与 `sourceUrl`。
- **实时公开 API 也能练**：Wikipedia Featured / Spaceflight News 实时抓取，自动选取 10–15 句、240–380 词的长段。
- **流式秒出声**：整篇按每 5 句预合成，首帧缓冲约 0.3s 就开始播放，后续段落后台无缝接力；段间只留 0.30s 自然气口，2–3 分钟一气呵成。
- **纯盲听 + 逐词红绿 Diff**：不给你看原文，先听后写；提交后每个词用红 / 绿 / 黄标出「写对 / 写错 / 漏听」，并给出意群、中文与失聪陷阱。
- **「✨ AI 口音四维打分」**：录下你的跟读，Gemini 从口音清晰度、流利度、语调连读、准确度四个维度打分，附逐词诊断与下一次目标。
- **多轮十篇挑战，不封顶**：完成 10 篇自动进入下一轮，显示「第 R 轮 · 本轮 Y / 10 篇 · 累计已完成 X / 42 篇」。
- **长篇断点自动保存**：每提交一句就写入 `localStorage`；刷新或切回同一篇，自动回到上次停下的那句，也可以一键「重新听写本篇」。

---

<a id="privacy"></a>

## 🔒 Zero Backend & BYOK 架构

**没有服务器，没有账号，没有偷偷上传。**

- **纯静态前端**：HTML + CSS + 原生 ES Modules，零构建依赖，直接托管在 GitHub Pages。
- **BYOK（Bring Your Own Key）**：Gemini 与智谱 Key 只保存在当前浏览器的 `localStorage`，永不上传 Cadence 的服务器——因为根本没有服务器。
- **请求直达官方 API**：语音走 Google Gemini Live WebSocket，话题 / 精听标注 / 口音打分走 Gemini REST，剧照走智谱 CogView；Cadence 不做中转。
- **一键跨设备同步**：设置页可生成 `#setup=` 链接，把本机 Key 带到手机浏览器；打开后自动填入并清除地址栏痕迹。
- **复盘、收藏、录音、断点、生图缓存**全部只在本机；清除 Safari 网站数据会同时删除它们。
- **Service Worker 只缓存同源静态资源**，不拦截、不缓存任何 API 请求。

| Key | 用途 | 存放位置 |
| --- | --- | --- |
| Gemini API Key | 实时语音、每日话题、精听标注、AI 口音评分 | `localStorage.cadence_gemini_api_key` |
| 智谱 API Key | CogView-3-Flash 情境剧照 / 自定义教练头像 | `localStorage.cadence_zhipu_api_key` |

> ⚠️ `#setup=` 链接里包含密钥，只发给你自己的设备，不要公开分享或提交到仓库。<br>
> 仓库本身不包含任何真实 API Key；所有截图均使用安全演示数据。

---

<a id="quick-start"></a>

## ⚡ 30 秒上手 / Quick start

1. **打开 Demo**：<https://melinda-mel.github.io/native-speak-pwa/>
2. **填入自己的 Gemini Key**：到 [Google AI Studio](https://aistudio.google.com/apikey) 获取，粘贴到「设置 → Gemini API Key」并保存。Key 只写入当前浏览器。
3. **可选：填入智谱 Key**：到 [智谱开放平台](https://bigmodel.cn/) 获取，开启电影感剧照与自定义教练头像。CogView-3-Flash 可免费使用。
4. **选难度与场景**：B1 / B2 / C1 × 日常闲聊 / 职场沟通 / 旅行生活 / 深度观点 / 情绪表达。
5. **开始通话**：允许麦克风权限，像和朋友聊天一样开口。说错也没关系，改写会在你不注意的时候发生。
6. **去精听馆**：选一篇 42 篇真实长文，按「盲听 → 听写 → 诊断 → 跟读」练一轮。

> **免费额度够用吗？** Gemini 免费层即可跑通实时语音、话题生成与精听 / 打分；智谱 CogView-3-Flash 提供免费生图额度。具体额度和模型可用性以官方账号与地区为准。

<details>
<summary><strong>📱 iPhone Safari：添加到主屏幕，获得全屏 PWA 体验</strong></summary>

1. 用 **Safari** 打开 <https://melinda-mel.github.io/native-speak-pwa/>（需 HTTPS）。
2. 点底部分享按钮 → **添加到主屏幕**。
3. 从主屏幕图标启动，即可获得无地址栏的全屏体验；麦克风、Service Worker 离线缓存与本地复盘都会正常工作。
4. 如果之前已在浏览器里填过 Key，可在「设置 → 一键同步到手机」生成 `#setup=` 链接，在手机 Safari 打开即可自动填入。

</details>

---

## 🛠️ 技术架构 / Under the hood

```text
┌────────────────────────────  Browser (static PWA)  ────────────────────────────┐
│                                                                                │
│  Vanilla ES Modules · zero build · zero framework                               │
│                                                                                │
│  Home / Personas        Live Call                 Dictation Studio             │
│  ├─ 3D coach rail       ├─ Web Audio PCM 24kHz    ├─ 42-passage corpus         │
│  ├─ B1/B2/C1            ├─ 16kHz mic capture      ├─ Wikipedia / Spaceflight   │
│  ├─ CogView scene cards ├─ interrupt + halo       ├─ streaming TTS playback    │
│  └─ phrase voice        └─ recast / gem cards     └─ word diff + 4D score      │
│                                                                                │
│  Gemini Live WebSocket · Gemini 3.5 Flash Lite · Zhipu CogView-3-Flash         │
│  Service Worker (cadence-static-v22) · localStorage (keys / review / drafts)   │
│                                                                                │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **纯原生 Vanilla JS**：没有 React、没有打包器、没有 `node_modules`，克隆即可运行。
- **Web Audio 原生音频链路**：24kHz 播放、16kHz 采集、PCM 流式调度、回声消除与可打断播放。
- **双引擎实时纠错**：Gemini Live Function Calling + 本地卡片渲染，纠错在后台发生，不抢话。
- **离线优先**：Service Worker 缓存应用外壳与静态资源；断网时仍可打开已缓存页面。
- **隐私优先**：所有学习记录、录音、精听断点、生图 URL 缓存只写 `localStorage`；没有遥测。

### 本地运行

```bash
git clone https://github.com/Melinda-Mel/native-speak-pwa.git
cd native-speak-pwa
python3 -m http.server 8080
# 打开 http://localhost:8080
```

> 必须通过 HTTP(S) 打开，不能直接双击 `file://`。麦克风与 Service Worker 需要 `localhost` 或 HTTPS；iPhone 真机请使用 GitHub Pages 的 HTTPS 地址。

### 校验与测试

```bash
# 语法检查
for file in js/*.js sw.js tests/*.mjs; do node --check "$file"; done

# 单元测试：精听题库、句数词数、多轮进度、断点恢复、流式分段、卡片规则
node --test tests/*.test.mjs
```

---

## 📁 项目结构

```text
.
├── index.html                  # 应用外壳与内联 SVG 图标
├── css/styles.css              # 设计系统、响应式布局、动效
├── js/
│   ├── app.js                  # 视图、通话状态、复盘、交互
│   ├── gemini-live.js          # Gemini Live WebSocket + Function Calling
│   ├── audio-engine.js         # PCM 采集 / 播放 / 打断 / 录音
│   ├── pcm-worklet.js          # AudioWorklet 麦克风采集
│   ├── topic-service.js        # 话题生成与内置题库
│   ├── image-service.js        # CogView 剧照生成与缓存
│   ├── personas.js             # 三位 3D 教练与自定义角色
│   ├── learning-cards.js       # 地道改写卡 / 教练金句卡
│   ├── dictation-corpus.js     # 42 篇真实出处精听原文
│   ├── dictation-service.js    # 分句、Diff、流式调度、四维评分
│   ├── dictation-view.js       # 精听训练馆 UI
│   └── store.js                # localStorage 持久化
├── tests/                      # node:test 单元测试
├── docs/screenshots/           # 产品展示截图
├── sw.js                       # Service Worker 静态缓存
└── manifest.json               # PWA Manifest
```

---

## 🤝 Contributing

Ideas, bug reports and pull requests are welcome.

- 发现不地道的英文表达、错误的真实出处或难听出来的连读陷阱？开 Issue。
- 想加新的教练角色、精听长文或场景？PR 直接来。
- 如果 Cadence 让你今天多说了一句英语，点一个 ⭐️ 会让下一位学习者更容易找到它。

## 📄 License

[MIT](./LICENSE) © Cadence contributors

<div align="center">
<sub>Gemini and Google AI Studio are trademarks of Google LLC. Zhipu / CogView are trademarks of Zhipu AI. Cadence is an independent project and is not affiliated with either company.</sub>
<br><br>
<sub>Made with ☕, Web Audio, and a lot of talking to yourself.</sub>
</div>
