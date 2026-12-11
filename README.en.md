<div align="center">

🌐 [简体中文](./README.md) · **English**

# Cadence

### More native. More you.
**An AI English speaking coach that talks *with* you, not *at* you.**

**Live Voice** &nbsp;·&nbsp; **Invisible Recasts** &nbsp;·&nbsp; **Cinematic Cards** &nbsp;·&nbsp; **4-Step Dictation**

[![PWA](https://img.shields.io/badge/PWA-installable-4A7C59?style=flat-square&logo=pwa&logoColor=white)](https://melinda-mel.github.io/native-speak-pwa/)
[![Zero Backend](https://img.shields.io/badge/backend-zero-D96B43?style=flat-square)](#privacy)
[![Gemini Live](https://img.shields.io/badge/Gemini-Live%20Voice-4285F4?style=flat-square&logo=google&logoColor=white)](#features)
[![42 Real Passages](https://img.shields.io/badge/42-Real%20Passages-9B3B48?style=flat-square)](#features)
[![MIT](https://img.shields.io/badge/license-MIT-6E6A63?style=flat-square)](./LICENSE)

**No scripted answers. No awkward chatbot small talk.**<br>
Cadence pairs Gemini Live's native voice with invisible recasts that quietly turn "I very like it" into what a native speaker would actually say. Every call ends in a personal review deck — never a lecture.<br>
Then 42 real long-form passages and a four-dimension AI accent score turn "I understood it" into "I can say it."

[**🚀 Try the Live Demo →**](https://melinda-mel.github.io/native-speak-pwa/)

[Why Cadence](#why) · [Four core experiences](#features) · [Privacy & BYOK](#privacy) · [30-second setup](#quick-start)

<sub>No install. Open it in your phone browser. Your API key never leaves your device.</sub>

</div>

---

> **TL;DR** — Cadence is a mobile-first, zero-backend English speaking PWA. Low-latency Gemini Live voice turns real conversations into native-sounding English, while cinematic phrase cards and a 42-passage dictation studio close the loop from input to output.

## 📸 Product tour

| Today · Personas & cinematic phrase deck | Live call · Bilingual flow, recasts & gems |
|:---:|:---:|
| <img src="./docs/screenshots/home-preview.png" width="720" alt="Cadence home screen with the Cadence, Hermione and Elon 3D coach switcher, B1/B2/C1 levels, cinematic phrase cards and a fixed Start Call button"> | <img src="./docs/screenshots/live-call.png" width="240" alt="Cadence live call screen with a 76px breathing avatar halo, soft 3D glass background, bilingual conversation, terracotta recast card and sage coach-gem card"> |
| *Swap between Cadence, Hermione and Elon, pick B1–C1 and a scenario, and preview phrases that already feel like film stills.* | *High-density correction without interrupting the flow: orange recasts + green "coach just used" gems.* |

| Dictation studio · 42 real passages & word-level red/green diff |
|:---:|
| <a href="./docs/screenshots/dictation-score.png"><img src="./docs/screenshots/dictation-score.png" width="760" alt="Cadence dictation studio with a 42-passage real-source library, round-two ten-passage challenge, Wikipedia source, and word-level red/green dictation diff"></a> |
| *Pick any of 42 real long-form passages, turn off the transcript, and rebuild it sentence by sentence. Round-based challenges, streaming audio, word-level diffs and a four-dimension accent score are all built in.* |

---

<a id="why"></a>

## 😮‍💨 Why Cadence?

Most speaking apps don't have a content problem. They have a **practice-design problem**.

| The usual speaking app | The Cadence way |
| --- | --- |
| **Scripted role-play**: fixed prompts, mechanical follow-ups, and the illusion breaks after three turns. | **Real two-way voice**: Gemini Live native audio, interruptible at any moment. The coach follows your story instead of reading a script. |
| **No real correction**: you get a cheerful "Good job!" and the same Chinglish comes back next week. | **Invisible dual-engine coaching**: terracotta recast cards and sage "coach just used" gems appear in the background, then land in your review deck. |
| **Memorize and forget**: a word list today, `I very like it` again tomorrow. | **A real input → output loop**: cinematic preview → live call → native recast → four-step dictation → four-dimension accent score. |
| **Listening that doesn't stick**: one-minute clips that feel productive but never train connected speech. | **42 real 2–3 minute passages**: blind listening, word-level red/green diffs and phrase-group shadowing. Train the ear and the mouth. |

Cadence is not a machine for producing textbook answers.<br>
It does one thing: **make your next sentence sound more native — and still sound like you.**

---

<a id="features"></a>

## ✨ Four core experiences

### 1) 🎙️ Native low-latency voice & real personas

- **Gemini Live native two-way audio**: not speech-to-text followed by a synthetic voice. It feels like a phone call, and you can interrupt at any time. The coach stops and listens.
- **Three hand-crafted 3D coaches**: **Cadence** from a sunlit neighbourhood café, **Hermione** the brilliant magical-school bookworm, and **Elon** the first-principles Silicon Valley geek. Each has a distinct voice, personality, Pixar-style avatar and 3D scene.
- **Build your own character**: give it a name and a one-line persona; it becomes a custom coach. With a Zhipu key, it can also generate a custom 3D avatar and scene.
- **A call UI worth staying in**: 76px / 82px breathing avatar halos, translucent 3D glass backgrounds, bilingual conversation flow and live captions.
- **B1 / B2 / C1 speaking strategies**: from "get the sentence out" to "native density", the same topic can be practised at three different levels.

### 2) ✨ Invisible dual-engine recasts & coach-gem capture

Most AI coaches interrupt you to correct you — and the moment they interrupt, you forget what you were saying. Cadence moves correction into the background:

- **Terracotta "native recast" cards**: you say `I very like this café`; it quietly offers `I'm really into this café`, with a short Chinese note, without stealing your turn.
- **Sage "coach just used" gems**: every high-value expression the coach says is captured live, ready to favourite and shadow.
- **Function-calling dual engine**: `log_recast` upgrades your phrasing while `mark_phrase_used` lights up preview phrases. Both are quiet background actions; neither breaks the conversation.
- **Review the moment you hang up**: topic, transcript, recasts, gems, phrase hits and available audio are saved to your local review deck, with favourites, playback and delete.

### 3) 🎬 Cinematic context phrase cards

- **Enter through the image, not the word list**: every preview expression comes with a film-still-style scene card that opens full screen.
- **Zhipu CogView-3-Flash, free to generate**: add your own Zhipu key and every phrase gets a bespoke visual. The same phrase reuses its local cache, so refreshing never burns extra credits.
- **Real coach voices**: tap once and hear the current coach read the phrase in character — not a generic TTS voice.
- **B1 / B2 / C1 × five scenarios**: everyday chat, workplace, travel, deep opinions and emotions, plus 6–8 preview expressions so you always have something to say.

### 4) 🎧 Four-step dictation studio

> Blind listen → Dictate → Diagnose → Shadow. Master one passage before moving on.

- **42 real-source passages**: 30 Wikipedia long reads of 10–15 sentences plus 12 classic speeches, interviews and reports. Every passage keeps its original English and names its real `sourceName` and `sourceUrl`.
- **Live public APIs too**: Wikipedia Featured and Spaceflight News are fetched on demand and windowed into 10–15 sentence, 240–380 word stretches.
- **Streaming audio that starts fast**: each passage is pre-synthesised in five-sentence runs. The first ~0.3s of audio starts playback immediately; later runs relay in the background with a single 0.30s breath between them, so a 2–3 minute passage plays as one continuous broadcast.
- **Blind listening + word-level red/green diff**: no transcript first, just your ears. After you submit, every word is marked correct, wrong or missed, with phrase groups, Chinese meaning and a listening trap.
- **✨ Four-dimension AI accent score**: record your shadowing and Gemini scores pronunciation, fluency, intonation and accuracy, with word-level tips and a concrete next goal.
- **Endless ten-passage rounds**: finish 10 and the next round starts automatically: "Round R · Y / 10 this round · X / 42 completed".
- **Long-passage autosave**: every submitted sentence is written to `localStorage`. Refresh or reopen the same passage and Cadence resumes exactly where you stopped; one tap restarts the passage from scratch.

---

<a id="privacy"></a>

## 🔒 Zero backend & BYOK privacy

**No server. No account. No silent upload.**

- **A fully static frontend**: HTML + CSS + native ES Modules. No build step, no framework, hosted directly on GitHub Pages.
- **BYOK (Bring Your Own Key)**: your Gemini and Zhipu keys live only in this browser's `localStorage`. They are never uploaded to a Cadence server — because there is no Cadence server.
- **Requests go straight to the official APIs**: voice to Google Gemini Live over WebSocket, topic / dictation annotation / accent scoring to Gemini REST, scene images to Zhipu CogView. Nothing is proxied.
- **One-link device sync**: the settings page can generate a `#setup=` link that carries your keys to your phone browser, fills them in and clears the URL afterwards.
- **Reviews, favourites, recordings, dictation drafts and image caches** stay on your device. Clearing Safari website data removes them too.
- **The Service Worker only caches same-origin static assets**. It never intercepts or caches API requests.

| Key | Used for | Stored at |
| --- | --- | --- |
| Gemini API Key | Live voice, daily topics, dictation annotation, AI accent scoring | `localStorage.cadence_gemini_api_key` |
| Zhipu API Key | CogView-3-Flash scene stills / custom coach artwork | `localStorage.cadence_zhipu_api_key` |

> ⚠️ A `#setup=` link contains your keys. Send it only to your own devices; never share it publicly or commit it.<br>
> This repository contains no real API keys. Every screenshot uses safe demo data.

---

<a id="quick-start"></a>

## ⚡ 30-second quick start

1. **Open the demo**: <https://melinda-mel.github.io/native-speak-pwa/>
2. **Add your Gemini key**: grab one from [Google AI Studio](https://aistudio.google.com/apikey), paste it into Settings → Gemini API Key, and save. The key is written only to your browser.
3. **Optional: add a Zhipu key**: get one from [Zhipu Open Platform](https://bigmodel.cn/) to unlock cinematic scene images and custom coach artwork. CogView-3-Flash has a free tier.
4. **Pick a level and scenario**: B1 / B2 / C1 × everyday chat, workplace, travel, deep opinions or emotions.
5. **Start the call**: allow microphone access and talk like you would to a friend. Mistakes are fine; the recast happens quietly in the background.
6. **Head to the dictation studio**: choose one of the 42 real passages and run a full blind listen → dictate → diagnose → shadow loop.

> **Is the free tier enough?** Gemini's free tier can run live voice, topic generation and dictation / scoring; Zhipu's CogView-3-Flash offers free image generation. Exact quotas and model availability depend on your account and region.

<details>
<summary><strong>📱 iPhone Safari: add Cadence to your Home Screen for a full-screen PWA</strong></summary>

1. Open <https://melinda-mel.github.io/native-speak-pwa/> in **Safari** (HTTPS required).
2. Tap the Share button → **Add to Home Screen**.
3. Launch Cadence from the Home Screen for a full-screen, address-bar-free experience. Microphone access, offline caching and local review data all keep working.
4. If you already saved keys in the browser, generate a `#setup=` link from Settings → Sync to phone, then open it in mobile Safari to fill the keys automatically.

</details>

---

## 🛠️ Architecture & local development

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

- **Vanilla JavaScript, all the way down**: no React, no bundler, no `node_modules`. Clone it and run it.
- **A native Web Audio pipeline**: 24kHz playback, 16kHz capture, PCM streaming, echo cancellation and interruptible playback.
- **Dual-engine live correction**: Gemini Live Function Calling plus local card rendering. Correction happens in the background, never as a takeover.
- **Offline-first**: the Service Worker caches the app shell and static assets, so the cached app still opens when the network drops.
- **Privacy-first**: reviews, recordings, dictation drafts and image URL caches are written only to `localStorage`. No telemetry.

### Run locally

```bash
git clone https://github.com/Melinda-Mel/native-speak-pwa.git
cd native-speak-pwa
python3 -m http.server 8080
# open http://localhost:8080
```

> Serve it over HTTP(S); double-clicking `file://` will not work. Microphone access and the Service Worker require `localhost` or HTTPS. On a physical iPhone, use the GitHub Pages HTTPS URL.

### Checks and tests

```bash
# Syntax check
for file in js/*.js sw.js tests/*.mjs; do node --check "$file"; done

# Unit tests: corpus, sentence/word counts, multi-round progress,
# draft recovery, streaming segments, learning-card rules
node --test tests/*.test.mjs
```

---

## 📁 Project structure

```text
.
├── index.html                  # App shell and inline SVG icons
├── css/styles.css              # Design system, responsive layout, motion
├── js/
│   ├── app.js                  # Views, call state, review, interactions
│   ├── gemini-live.js          # Gemini Live WebSocket + Function Calling
│   ├── audio-engine.js         # PCM capture / playback / interruption / recording
│   ├── pcm-worklet.js          # AudioWorklet microphone capture
│   ├── topic-service.js        # Topic generation and built-in prompt library
│   ├── image-service.js        # CogView scene generation and caching
│   ├── personas.js             # Three 3D coaches and custom characters
│   ├── learning-cards.js       # Native recast and coach-gem cards
│   ├── dictation-corpus.js     # 42 real-source dictation passages
│   ├── dictation-service.js    # Sentence splitting, diff, streaming, 4D scoring
│   ├── dictation-view.js       # Dictation studio UI
│   └── store.js                # localStorage persistence
├── tests/                      # node:test unit tests
├── docs/screenshots/           # Product screenshots
├── sw.js                       # Service Worker static cache
└── manifest.json               # PWA manifest
```

---

## 🤝 Contributing

Ideas, bug reports and pull requests are welcome.

- Found an unnatural English phrase, a broken source URL or a listening trap that is impossible to hear? Open an issue.
- Want to add a coach, a real passage or a scenario? Send a PR.
- If Cadence got you to say one more sentence in English today, a ⭐️ helps the next learner find it.

## 📄 License

[MIT](./LICENSE) © Cadence contributors

<div align="center">
<sub>Gemini and Google AI Studio are trademarks of Google LLC. Zhipu / CogView are trademarks of Zhipu AI. Cadence is an independent project and is not affiliated with either company.</sub>
<br><br>
<sub>Made with ☕, Web Audio, and a lot of talking to yourself.</sub>
</div>
