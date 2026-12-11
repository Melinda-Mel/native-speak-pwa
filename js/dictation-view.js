import { base64ToFloat32 } from "./audio-engine.js";
import { GeminiLiveClient } from "./gemini-live.js";
import {
  addCompletionToProgress,
  createCustomArticle,
  DICTATION_DIFFICULTIES,
  DICTATION_TOPICS,
  dictationFavoriteCard,
  enrichCustomArticle,
  loadRealArticle,
  progressCount,
  SCORE_DIMENSION_LABELS,
  scoreDelta,
  scoreShadowingRecording,
  TEN_ARTICLE_GOAL,
  tokenizeWords,
  topicLabel,
  wordDiff,
} from "./dictation-service.js";
import {
  getApiKey,
  getDictationProgress,
  getPreferences,
  isFavorite,
  saveDictationProgress,
  toggleFavorite,
} from "./store.js";

const COACH_VOICE_INSTRUCTION = "Read the English sentence in the user's message aloud exactly as written, in a warm, natural native-speaker tone. Never greet, ask a question, translate, explain, comment, or add any extra words. Speak that one sentence only, then finish the turn.";
const TTS_TIMEOUT_MS = 20000;
const AUDIO_CACHE_LIMIT = 80;
const RATES = [0.8, 1, 1.15];
const NOVELTY_VOICES = new Set([
  "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Eddy", "Flo", "Fred",
  "Good News", "Grandma", "Grandpa", "Jester", "Junior", "Kathy", "Organ", "Ralph", "Reed", "Rocko",
  "Sandy", "Shelley", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
].map((name) => name.toLowerCase()));
const NATURAL_VOICE = /Natural|Online|Enhanced|Premium|Samantha|Alex|Daniel|Google US English|Aria|Jenny/i;
const MASK_STOP_WORDS = new Set([
  "a", "an", "the", "i", "im", "i'm", "you", "youre", "you're", "we", "they", "he", "she", "it", "its", "it's",
  "is", "am", "are", "was", "were", "be", "been", "being", "to", "of", "in", "on", "at", "for", "with", "and",
  "or", "but", "so", "that", "thats", "that's", "this", "these", "those", "there", "here", "as", "from", "my",
  "your", "our", "me", "us", "them", "just", "really", "very", "do", "does", "did", "have", "has", "had", "can",
  "could", "would", "should", "will", "shall", "than", "then", "too", "about", "into", "not", "no", "yes", "what",
  "when", "where", "who", "how", "why", "if", "while", "before", "after",
]);

const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function formatCompletedDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "已记录";
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(date);
}

function rateLabel(rate) {
  return rate === 1 ? "1.0x" : `${rate}x`;
}

function estimateDuration(text, rate = 1) {
  const words = tokenizeWords(text).length;
  return Math.max(1.4, (words / 2.45 + 0.35) / rate);
}

function mergeSamples(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function pickSystemVoice(voices) {
  const english = voices.filter((voice) => {
    const lang = String(voice.lang || "");
    return /^en([-_]|$)/i.test(lang) && !NOVELTY_VOICES.has(String(voice.name).toLowerCase());
  });
  const enUS = english.filter((voice) => voice.lang.replace(/_/g, "-").toLowerCase() === "en-us");
  return english.find((voice) => NATURAL_VOICE.test(voice.name)) || enUS[0] || english[0] || null;
}

function createDictationAudio({ getStatus }) {
  const cache = new Map();
  let context = null;
  let source = null;
  let utterance = null;
  let activeLive = null;
  let activeResolve = null;
  let runToken = 0;
  let geminiUnavailable = false;

  async function ensureContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!context) {
      try {
        context = new AudioContextClass({ latencyHint: "interactive" });
      } catch {
        return null;
      }
    }
    if (context.state === "suspended") await context.resume().catch(() => {});
    return context;
  }

  function stop() {
    runToken += 1;
    activeLive?.close();
    activeLive = null;
    if (source) {
      try { source.stop(); } catch { }
      try { source.disconnect(); } catch { }
      source = null;
    }
    if (utterance) {
      utterance = null;
      window.speechSynthesis?.cancel();
    }
    if (activeResolve) {
      const resolve = activeResolve;
      activeResolve = null;
      resolve(0);
    }
  }

  function cacheBuffer(key, buffer) {
    if (!key) return;
    cache.delete(key);
    cache.set(key, buffer);
    while (cache.size > AUDIO_CACHE_LIMIT) cache.delete(cache.keys().next().value);
  }

  function cacheKey(text, prefs) {
    return `${prefs.model}::${prefs.voice}::${text}`;
  }

  async function synthesize(text) {
    const apiKey = getApiKey();
    const prefs = getPreferences();
    return new Promise((resolve, reject) => {
      const chunks = [];
      let settled = false;
      let live = null;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (error) reject(error);
        else resolve(mergeSamples(chunks));
        live?.close();
      };
      const timeout = window.setTimeout(() => finish(new Error("教练语音加载超时")), TTS_TIMEOUT_MS);
      live = new GeminiLiveClient(apiKey, {
        onReady: () => {
          live.sendClientContent(`Read this English sentence aloud exactly as written, word for word, and add nothing else: ${JSON.stringify(text)}`);
        },
        onAudio: (audio) => {
          try {
            const samples = base64ToFloat32(audio);
            if (samples.length) chunks.push(samples);
          } catch {
            // Ignore a malformed audio chunk and keep waiting for the turn end.
          }
        },
        onTurnComplete: () => finish(chunks.length ? null : new Error("教练没有返回音频")),
        onError: (error) => finish(error || new Error("教练语音连接失败")),
        onClose: ({ manual }) => {
          if (!manual && !settled) finish(new Error("教练语音连接中断"));
        },
      });
      activeLive = live;
      live.connect({
        model: prefs.model,
        voice: prefs.voice,
        topic: { phrases: [] },
        preferences: prefs,
        systemInstruction: COACH_VOICE_INSTRUCTION,
      }).catch((error) => finish(error));
    });
  }

  async function playSystem(text, rate, token) {
    if (token !== runToken) return 0;
    const synthesis = window.speechSynthesis;
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      getStatus?.("当前浏览器不支持语音播放。");
      return 0;
    }
    synthesis.cancel();
    const voices = synthesis.getVoices();
    const item = new SpeechSynthesisUtterance(text);
    item.lang = "en-US";
    item.rate = Math.min(2, rate * 0.9);
    item.voice = pickSystemVoice(voices);
    const duration = estimateDuration(text, rate);
    return new Promise((resolve) => {
      activeResolve = resolve;
      item.onend = item.onerror = () => {
        if (activeResolve === resolve) activeResolve = null;
        if (utterance === item) utterance = null;
        resolve(duration);
      };
      utterance = item;
      synthesis.speak(item);
    });
  }

  async function play(text, rate = 1) {
    stop();
    const token = runToken;
    const prefs = getPreferences();
    const key = cacheKey(text, prefs);
    let buffer = cache.get(key);
    if (!buffer && !geminiUnavailable && getApiKey()) {
      getStatus?.("正在加载教练原声…");
      try {
        const samples = await synthesize(text);
        if (token !== runToken) return 0;
        const audioContext = await ensureContext();
        if (!audioContext) {
          geminiUnavailable = true;
          return playSystem(text, rate, token);
        }
        if (!samples?.length) throw new Error("教练没有返回音频");
        buffer = audioContext.createBuffer(1, samples.length, 24000);
        buffer.copyToChannel(samples, 0);
        cacheBuffer(key, buffer);
      } catch {
        if (token !== runToken) return 0;
        geminiUnavailable = true;
        getStatus?.("教练原声暂不可用，已切换系统语音。");
        return playSystem(text, rate, token);
      }
    }
    if (token !== runToken) return 0;
    if (!buffer) {
      return playSystem(text, rate, token);
    }
    const audioContext = await ensureContext();
    if (!audioContext) return playSystem(text, rate, token);
    if (token !== runToken) return 0;
    const duration = buffer.duration / rate;
    return new Promise((resolve) => {
      try {
        source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        source.connect(audioContext.destination);
        activeResolve = resolve;
        source.addEventListener("ended", () => {
          if (source) {
            try { source.disconnect(); } catch { }
            source = null;
          }
          if (activeResolve === resolve) activeResolve = null;
          resolve(duration);
        }, { once: true });
        source.start();
      } catch {
        resolve(0);
      }
    });
  }

  function durationFor(text, rate = 1) {
    const prefs = getPreferences();
    const buffer = cache.get(cacheKey(text, prefs));
    return buffer ? buffer.duration / rate : estimateDuration(text, rate);
  }

  return { play, stop, durationFor, ensureContext };
}

export function createDictationView({ mount, showToast = () => {} } = {}) {
  if (!mount) throw new Error("Dictation view needs a mount element.");

  const state = {
    selection: { topic: "news", difficulty: "B2" },
    article: null,
    step: 1,
    rate: 1,
    heard: 0,
    index: 0,
    draft: "",
    result: null,
    hintIndex: 0,
    wordbank: false,
    mask: false,
    customOpen: false,
    customText: "",
    loadTurn: 0,
    seenIds: new Set(),
    loading: false,
    notice: "",
    progress: getDictationProgress(),
    completed: false,
    sentenceAccuracies: {},
    playing: false,
    playRun: 0,
    audioStatus: "",
    focusInput: false,
    recordingActive: false,
    recording: null,
    scoring: false,
    score: null,
    scoreError: "",
    lastScoreByArticle: {},
    recorder: null,
    recordStream: null,
    recordChunks: [],
    recordStartedAt: 0,
    discardRecording: false,
    recordTimer: null,
    revealTimers: new Map(),
  };

  const audio = createDictationAudio({
    getStatus: (message) => {
      state.audioStatus = message || "";
      const element = mount.querySelector("[data-audio-status]");
      if (element) element.textContent = state.audioStatus;
    },
  });

  function setAudioStatus(message) {
    state.audioStatus = message || "";
    const element = mount.querySelector("[data-audio-status]");
    if (element) element.textContent = state.audioStatus;
  }

  function currentSentence() {
    return state.article?.sentences?.[state.index] || null;
  }

  function sourceLabel() {
    if (!state.article) return "";
    if (state.article.sourceKind === "wikipedia") return "实时 Wikipedia";
    if (state.article.sourceKind === "spaceflight") return "实时 Spaceflight News";
    if (state.article.sourceKind === "custom") return "我的原文";
    return "精选真实原文";
  }

  function sourceLineMarkup() {
    const label = state.article?.sourceLabel || "来源：真实公开原文";
    const url = String(state.article?.sourceUrl || "");
    if (/^https?:\/\//i.test(url)) {
      return `<a class="dictation-source-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`;
    }
    return `<span class="dictation-source-link">${escapeHTML(label)}</span>`;
  }

  function rateButtons() {
    return `<div class="dictation-rate-row" role="group" aria-label="播放速度">${RATES.map((rate) => `
      <button class="dictation-rate ${state.rate === rate ? "active" : ""}" type="button" data-action="set-rate" data-rate="${rate}" aria-pressed="${state.rate === rate}">${rateLabel(rate)}</button>
    `).join("")}</div>`;
  }

  function challengeMarkup() {
    const count = progressCount(state.progress);
    const completed = state.progress.completed || [];
    const dots = Array.from({ length: TEN_ARTICLE_GOAL }, (_, index) => `
      <span class="dictation-dot${index < count ? " done" : ""}" title="${index < count ? "已啃透" : "待解锁"}">${index < count ? icon("check") : ""}</span>
    `).join("");
    const list = completed.length ? `
      <div class="dictation-completed">
        <div class="dictation-completed-heading"><strong>已完成篇目</strong><span>${completed.length} 篇记录</span></div>
        <ul>${completed.slice(0, 10).map((entry) => `
          <li>
            <span class="dictation-completed-title">${escapeHTML(entry.title)}</span>
            <span class="dictation-completed-meta">${escapeHTML(entry.topicLabel || topicLabel(entry.topic))} · ${escapeHTML(entry.difficulty || "B2")} · ${entry.accuracy || 0}%</span>
            <time>${formatCompletedDate(entry.completedAt)}</time>
          </li>
        `).join("")}</ul>
      </div>` : "";
    return `
      <section class="dictation-challenge" aria-labelledby="dictation-challenge-title">
        <div class="dictation-challenge-top">
          <div>
            <h2 id="dictation-challenge-title">十篇精听挑战</h2>
            <p class="dictation-challenge-count">已啃透 <strong>${count}</strong> / ${TEN_ARTICLE_GOAL} 篇</p>
            <p>十篇法则：盲听 · 听写 · 诊断 · 跟读，一篇啃透再换下一篇。</p>
          </div>
          <div class="dictation-dots" aria-label="十篇精听进度">${dots}</div>
        </div>
        ${list}
      </section>`;
  }

  function pickerMarkup() {
    const topics = DICTATION_TOPICS.map((topic) => `
      <button class="dictation-topic ${state.selection.topic === topic.id ? "active" : ""}" type="button" data-action="select-topic" data-topic="${topic.id}" aria-pressed="${state.selection.topic === topic.id}">
        <strong>${topic.label}</strong><small>${topic.hint}</small>
      </button>
    `).join("");
    const difficulties = DICTATION_DIFFICULTIES.map((item) => `
      <button class="segment ${state.selection.difficulty === item.value ? "active" : ""}" type="button" data-action="select-difficulty" data-difficulty="${item.value}" aria-pressed="${state.selection.difficulty === item.value}">${item.label}</button>
    `).join("");
    const hasKey = Boolean(getApiKey());
    return `
      <section class="dictation-picker">
        <div class="dictation-picker-heading">
          <div><h2>今天精听哪一篇？</h2><p>先盲听，再逐句听写，最后对着意群跟读。</p></div>
          <span class="dictation-source-badge">真实出处 · 免 Key 拉取</span>
        </div>
        <p class="dictation-label">题材</p>
        <div class="dictation-topic-grid">${topics}</div>
        <p class="dictation-label">难度</p>
        <div class="segmented-control dictation-difficulty">${difficulties}</div>
        <div class="dictation-picker-actions">
          <button class="primary-button dictation-start" type="button" data-action="start-article" ${state.loading ? "disabled" : ""}>${state.loading ? "正在拉取真实原文…" : "开始真实原文精听"}</button>
          <button class="secondary-button" type="button" data-action="toggle-custom" aria-expanded="${state.customOpen}">${icon("link")}粘贴自己的原文</button>
        </div>
        <p class="field-note">新闻与科普优先实时拉取 Wikipedia / Spaceflight News 公开 API；TED 与访谈来自精选真实现场原文。${hasKey ? "Gemini 只补意群、翻译与连读陷阱，绝不改写原句。" : "未配置 Gemini Key 也能练；翻译与陷阱会留白。"}</p>
        ${state.notice ? `<p class="dictation-notice" role="status">${escapeHTML(state.notice)}</p>` : ""}
        ${state.customOpen ? `
          <div class="dictation-custom">
            <label for="dictation-custom-text">粘贴一段英文原文</label>
            <textarea id="dictation-custom-text" rows="5" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Paste any English paragraph. Cadence will split it into sentences.">${escapeHTML(state.customText)}</textarea>
            <div class="dictation-custom-actions">
              <span>按句切分${hasKey ? " · 自动补全意群/翻译/连读陷阱" : " · 无 Key 先盲听"}</span>
              <button class="primary-button compact" type="button" data-action="submit-custom" ${state.loading ? "disabled" : ""}>${state.loading ? "正在补全…" : "按句切分并开始"}</button>
            </div>
          </div>` : ""}
      </section>`;
  }

  function stepRailMarkup() {
    const steps = ["盲听", "听写", "诊断", "跟读"];
    return `<ol class="dictation-steps">${steps.map((label, index) => {
      const number = index + 1;
      const status = state.step === number ? "active" : state.step > number ? "done" : "";
      return `<li class="${status}"><span>${state.step > number ? icon("check") : number}</span><small>${label}</small></li>`;
    }).join("")}</ol>`;
  }

  function articleHeadMarkup() {
    const article = state.article;
    const minutes = Math.max(1, Math.round(article.sentences.reduce((sum, sentence) => sum + estimateDuration(sentence.text), 0) / 60));
    return `
      <header class="dictation-article-head">
        <div class="dictation-head-actions">
          <button class="dictation-back" type="button" data-action="change-article" ${state.loading ? "disabled" : ""}>${icon("refresh")}${state.loading ? "正在换…" : "换一篇"}</button>
          <button class="dictation-head-link" type="button" data-action="back-to-picker">选材</button>
        </div>
        <div>
          <div class="dictation-source-row"><span class="dictation-source-badge">${sourceLabel()}</span>${sourceLineMarkup()}</div>
          <h2>${escapeHTML(article.title)}</h2>
          <p>${escapeHTML(article.topicLabel || topicLabel(article.topic))} · ${escapeHTML(article.difficulty)} · ${article.sentences.length} 句 · 约 ${minutes} 分钟</p>
        </div>
      </header>
      ${stepRailMarkup()}
      ${state.notice ? `<p class="dictation-notice" role="status">${escapeHTML(state.notice)}</p>` : ""}`;
  }

  function stepOneMarkup() {
    return `
      <section class="dictation-panel dictation-blind">
        <div class="dictation-blind-card">
          <button class="dictation-play-big${state.playing ? " is-playing" : ""}" type="button" data-action="${state.playing ? "stop-audio" : "play-all"}" aria-label="${state.playing ? "停止播放" : "播放全文"}">${icon(state.playing ? "volume-off" : "play")}</button>
          <p class="dictation-panel-title">${state.playing ? "正在播放全文…" : "全文盲听"}</p>
          <p class="dictation-panel-copy">原文已隐藏。先听两遍，抓住大意、语气和意群边界。</p>
          ${rateButtons()}
          <p class="dictation-pass-count">已听 <strong>${state.heard}</strong> 遍</p>
          <p class="dictation-audio-status" data-audio-status>${escapeHTML(state.audioStatus)}</p>
        </div>
        <button class="primary-button dictation-next" type="button" data-action="go-step2">开始逐句听写 ${icon("arrow")}</button>
      </section>`;
  }

  function hintMarkup() {
    const sentence = currentSentence();
    if (!sentence || !state.hintIndex) return "";
    const words = tokenizeWords(sentence.text);
    if (state.hintIndex > words.length) return "";
    const hint = words.slice(0, state.hintIndex).map((item) => item.word).join(" ");
    return `<p class="dictation-hint-line">${icon("key")}提示 ${state.hintIndex} 词：<strong>${escapeHTML(hint)}</strong></p>`;
  }

  function wordbankMarkup() {
    const sentence = currentSentence();
    if (!state.wordbank || !sentence) return "";
    return `
      <div class="dictation-wordbank">
        <span>点词块加入输入框</span>
        <div>${sentence.chunks.map((chunk, index) => `<button type="button" data-action="add-chunk" data-index="${index}">${escapeHTML(chunk)}</button>`).join("")}</div>
      </div>`;
  }

  function stepTwoMarkup() {
    const sentence = currentSentence();
    if (!sentence) return "";
    const total = state.article.sentences.length;
    return `
      <section class="dictation-panel dictation-typing">
        <div class="dictation-sentence-progress"><span>第 ${state.index + 1} / ${total} 句</span><small>${state.index === 0 ? "先听清，再落笔" : "保持意群节奏"}</small></div>
        <div class="dictation-listen-row">
          <button class="dictation-replay" type="button" data-action="replay-sentence">${icon("volume")}重播本句</button>
          ${rateButtons()}
        </div>
        <p class="dictation-audio-status" data-audio-status>${escapeHTML(state.audioStatus)}</p>
        <label class="dictation-answer-label" for="dictation-answer">听到什么就写什么</label>
        <input id="dictation-answer" class="dictation-answer" type="text" value="${escapeHTML(state.draft)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Type what you hear…">
        ${hintMarkup()}
        <div class="dictation-tools">
          <button class="dictation-tool" type="button" data-action="hint">${icon("key")}提示 1 词</button>
          <label class="dictation-switch"><span>词块点选</span><input type="checkbox" data-action="toggle-wordbank" ${state.wordbank ? "checked" : ""}><span class="dictation-switch-track" aria-hidden="true"></span></label>
          <button class="dictation-tool" type="button" data-action="clear-draft">清空</button>
        </div>
        ${wordbankMarkup()}
        <button class="primary-button dictation-submit" type="button" data-action="submit-answer">提交对照 ${icon("arrow")}</button>
        <p class="dictation-footnote">Enter 提交 · 拼写不用怕，错在哪个词会红绿标出来</p>
      </section>`;
  }

  function diffMarkup(result) {
    return result.tokens.map((token) => {
      if (token.status === "correct") return `<span class="dict-word correct">${escapeHTML(token.word)}</span>`;
      if (token.status === "wrong") return `<del class="dict-word wrong" title="你写成了 ${escapeHTML(token.actual || "")}">${escapeHTML(token.word)}</del>`;
      return `<span class="dict-word missed">${escapeHTML(token.word)}</span>`;
    }).join(" ");
  }

  function stepThreeMarkup() {
    const sentence = currentSentence();
    const result = state.result;
    if (!sentence || !result) return "";
    const favorite = dictationFavoriteCard(state.article, sentence, state.index);
    const isSaved = favorite ? isFavorite(favorite.id) : false;
    const last = state.index >= state.article.sentences.length - 1;
    const accuracyClass = result.accuracy >= 85 ? "high" : result.accuracy >= 55 ? "mid" : "low";
    return `
      <section class="dictation-panel dictation-diagnosis">
        <div class="dictation-accuracy ${accuracyClass}"><strong>${result.accuracy}%</strong><span>本句听写准确率</span></div>
        <p class="dictation-label">逐词对照</p>
        <p class="dictation-diff">${diffMarkup(result)}</p>
        ${result.extras.length ? `<p class="dictation-extras">多写：${result.extras.map((item) => `<del>${escapeHTML(item.word)}</del>`).join(" ")}</p>` : ""}
        <div class="dictation-detail">
          <p><span>意群</span>${sentence.chunks.map((chunk) => escapeHTML(chunk)).join(" <em>/</em> ")}</p>
          <p><span>中文</span>${escapeHTML(sentence.zh || "暂无翻译")}</p>
          <p><span>失聪陷阱</span>${escapeHTML(sentence.listeningTrap || "暂无点拨")}</p>
          ${favorite ? `<p class="dictation-keyexpr"><span>核心表达</span><strong>${escapeHTML(favorite.native_way)}</strong>${favorite.meaning_zh ? ` · ${escapeHTML(favorite.meaning_zh)}` : ""}</p>` : ""}
        </div>
        <div class="dictation-diagnosis-actions">
          ${favorite ? `<button class="dictation-favorite${isSaved ? " active" : ""}" type="button" data-action="favorite" aria-pressed="${isSaved}">${icon("star")}${isSaved ? "已收藏" : "收藏核心表达"}</button>` : ""}
          <button class="dictation-tool" type="button" data-action="retype">${icon("refresh")}重写本句</button>
          <button class="dictation-tool" type="button" data-action="replay-sentence">${icon("volume")}再听一遍</button>
          <button class="primary-button dictation-next" type="button" data-action="next-sentence">${last ? "进入第 4 步" : "下一句"} ${icon("arrow")}</button>
        </div>
      </section>`;
  }

  function maskChunk(chunk) {
    return (chunk.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*|[^A-Za-z0-9]+/g) || []).map((piece) => {
      if (!/[A-Za-z0-9]/.test(piece)) return escapeHTML(piece);
      const normalized = piece.toLowerCase().replace(/’/g, "'");
      if (MASK_STOP_WORDS.has(normalized) || piece.length <= 2) return escapeHTML(piece);
      return `<span class="dict-masked-word"><span class="dict-mask-preview">${escapeHTML(piece.slice(0, 1))}<span aria-hidden="true">••</span></span><span class="dict-mask-full">${escapeHTML(piece)}</span></span>`;
    }).join("");
  }

  function shadowSentenceMarkup(sentence, index) {
    const masked = state.mask;
    const chunks = sentence.chunks.map((chunk) => masked ? maskChunk(chunk) : escapeHTML(chunk)).join('<span class="dict-chunk-slash">/</span>');
    return `
      <article class="dictation-shadow-sentence${masked ? " masked" : ""}" data-sentence-index="${index}">
        <button class="dictation-sentence-play" type="button" data-action="play-sentence" data-index="${index}" aria-label="原速播放第 ${index + 1} 句">${icon("play")}</button>
        <p class="dictation-sentence-text" ${masked ? 'data-action="reveal-sentence"' : 'data-action="play-sentence"'} data-index="${index}">${chunks}</p>
      </article>`;
  }

  function originalDurationSeconds() {
    if (!state.article) return 0;
    return state.article.sentences.reduce((sum, sentence) => sum + audio.durationFor(sentence.text, 1), 0);
  }


  function scoreMarkup() {
    if (state.scoring) {
      return `<div class="dictation-score-loading" role="status">${icon("volume")}AI 正在细听你的发音与节奏…</div>`;
    }
    if (state.scoreError) {
      return `<p class="dictation-score-error" role="status">${escapeHTML(state.scoreError)}</p>`;
    }
    const score = state.score;
    if (!score) return "";
    const delta = score.delta || { direction: "same", label: "首次评分" };
    const dimensions = Object.keys(SCORE_DIMENSION_LABELS).map((key) => {
      const item = score.dimensions?.[key] || { score: 0, comment: "" };
      const value = Math.max(0, Math.min(100, Math.round(item.score || 0)));
      return `
        <div class="dictation-dimension">
          <div class="dictation-dimension-head"><span>${SCORE_DIMENSION_LABELS[key]}</span><strong>${value}</strong></div>
          <div class="dictation-score-bar"><span style="width: ${value}%"></span></div>
          <p>${escapeHTML(item.comment || "下一遍继续留意这里的节奏。")}</p>
        </div>`;
    }).join("");
    const tips = (score.wordTips || []).length
      ? `<div class="dictation-wordtips"><h4>逐词诊断</h4>${score.wordTips.map((tip) => `
          <div class="dictation-wordtip"><strong>${escapeHTML(tip.word)}</strong><p>${escapeHTML(tip.issue)}</p><small>${escapeHTML(tip.fix)}</small></div>
        `).join("")}</div>`
      : "";
    return `
      <section class="dictation-score-card" aria-label="AI 口音评分类">
        <div class="dictation-score-top">
          <div class="dictation-score-overall"><strong>${score.overall}</strong><span>综合得分</span></div>
          <span class="dictation-grade">${escapeHTML(score.grade)}</span>
          <span class="dictation-delta ${delta.direction}">${escapeHTML(delta.label)}</span>
        </div>
        <p class="dictation-score-summary">${escapeHTML(score.summary)}</p>
        <div class="dictation-dimensions">${dimensions}</div>
        ${tips}
        <div class="dictation-score-notes">
          <p><span>亮点</span>${escapeHTML(score.highlight)}</p>
          <p><span>下次目标</span>${escapeHTML(score.nextGoal)}</p>
        </div>
      </section>`;
  }

  async function scoreRecording() {
    if (!state.recording?.blob) {
      showToast("先录一段跟读，再让 AI 细听。");
      return;
    }
    if (state.scoring) return;
    if (!getApiKey()) {
      state.score = null;
      state.scoreError = "未配置 Gemini Key，暂时无法使用 AI 口音打分；你仍可一键对比原声。";
      render();
      return;
    }
    const articleId = state.article?.id || "article";
    const previous = state.lastScoreByArticle[articleId];
    state.scoring = true;
    state.scoreError = "";
    state.score = null;
    render();
    const result = await scoreShadowingRecording({
      apiKey: getApiKey(),
      audioBlob: state.recording.blob,
      mimeType: state.recording.mimeType,
      article: state.article,
      recordingDuration: state.recording.duration,
      referenceDuration: originalDurationSeconds(),
    });
    state.scoring = false;
    if (!result.ok) {
      state.scoreError = result.error || "AI 口音评分失败，请稍后再试。";
      render();
      showToast(state.scoreError, 6000);
      return;
    }
    const delta = scoreDelta(result.score.overall, previous);
    state.lastScoreByArticle[articleId] = result.score.overall;
    state.score = { ...result.score, previousOverall: previous ?? null, delta };
    render();
  }

  function recordingMarkup() {
    if (!state.recording) return "";
    const original = originalDurationSeconds();
    const delta = state.recording.duration - original;
    const comparison = Math.abs(delta) < Math.max(1, original * 0.18)
      ? "节奏贴合，继续保持同速。"
      : delta > 0
        ? "比原声慢一些，试着跟着意群往前推。"
        : "比原声快，放慢一点会更清楚。";
    return `
      <div class="dictation-recording-result">
        <audio id="dictation-recording-audio" controls preload="metadata" src="${escapeHTML(state.recording.url)}"></audio>
        <div class="dictation-compare-row">
          <button class="dictation-tool" type="button" data-action="compare-recording">${icon("volume")}一键对比：原声 → 我的录音</button>
          <button class="dictation-score-button" type="button" data-action="score-recording" ${state.scoring ? "disabled" : ""}>${state.scoring ? "AI 正在细听你的发音与节奏…" : "✨ AI 口音打分"}</button>
          <p><strong>录音 ${state.recording.duration.toFixed(1)}s</strong> · 原声约 ${original.toFixed(1)}s · ${comparison}</p>
        </div>
        ${scoreMarkup()}
      </div>`;
  }

  function stepFourMarkup() {
    const completed = state.completed;
    const count = progressCount(state.progress);
    return `
      <section class="dictation-panel dictation-shadow">
        <div class="dictation-shadow-head">
          <div><h3>意群原速跟读</h3><p>按意群（/）读顺，再用遮罩背诵把实词找回来。</p></div>
          <label class="dictation-switch"><span>遮罩背诵</span><input type="checkbox" data-action="toggle-mask" ${state.mask ? "checked" : ""}><span class="dictation-switch-track" aria-hidden="true"></span></label>
        </div>
        <p class="dictation-footnote">${state.mask ? "实词已遮罩。点击任意句子可短暂查看 2.6 秒。" : "点击句子或播放键，按原速跟读。打开遮罩后只留首字母与虚词。"}</p>
        <div class="dictation-shadow-list">${state.article.sentences.map(shadowSentenceMarkup).join("")}</div>
        <div class="dictation-record-card">
          <div><h3>录下你的版本</h3><p>录完可一键对比原声，或让 AI 从口音、流利度与语调打分。</p></div>
          <button class="secondary-button ${state.recordingActive ? "recording" : ""}" type="button" data-action="toggle-record">${state.recordingActive ? icon("stop") : icon("mic")}${state.recordingActive ? "停止录音" : "开始录音"}</button>
          ${state.recordingActive ? `<p class="dictation-record-timer" id="dictation-record-time">录音中 · 0.0s</p>` : ""}
          ${recordingMarkup()}
        </div>
        <button class="primary-button dictation-complete" type="button" data-action="complete" ${completed ? "disabled" : ""}>${completed ? `已计入十篇挑战 · ${count} / ${TEN_ARTICLE_GOAL}` : "完成本篇精听，点亮十篇挑战"}</button>
        <p class="dictation-footnote">完成会保存篇目、题材、难度与本次听写准确率。</p>
      </section>`;
  }

  function render() {
    const body = state.article
      ? `${articleHeadMarkup()}${state.step === 1 ? stepOneMarkup() : state.step === 2 ? stepTwoMarkup() : state.step === 3 ? stepThreeMarkup() : stepFourMarkup()}`
      : pickerMarkup();
    mount.innerHTML = `<div class="dictation-shell">${challengeMarkup()}${body}</div>`;
    if (state.focusInput) {
      state.focusInput = false;
      window.requestAnimationFrame(() => mount.querySelector("#dictation-answer")?.focus());
    }
  }

  function resetArticle(article, notice = "") {
    audio.stop();
    stopRecording();
    if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
    state.recording = null;
    state.article = article;
    state.step = 1;
    state.heard = 0;
    state.index = 0;
    state.draft = "";
    state.result = null;
    state.hintIndex = 0;
    state.wordbank = false;
    state.mask = false;
    state.playing = false;
    state.playRun += 1;
    state.audioStatus = "";
    state.notice = notice;
    state.completed = (state.progress.completed || []).some((entry) => entry.id === article.id);
    state.sentenceAccuracies = {};
    state.focusInput = false;
    state.scoring = false;
    state.score = null;
    state.scoreError = "";
    render();
  }

  function practiceExcludeIds(extra = []) {
    return [...new Set([
      ...(state.progress.completed || []).map((entry) => entry.id),
      ...state.seenIds,
      ...extra,
    ])].filter(Boolean);
  }

  async function loadArticle({ topic, difficulty, excludeCurrent = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    state.notice = "";
    if (!state.article) state.customOpen = false;
    render();
    const excludeIds = practiceExcludeIds(excludeCurrent && state.article ? [state.article.id] : []);
    let result;
    try {
      result = await loadRealArticle({
        apiKey: getApiKey(),
        topic: topic || state.selection.topic,
        difficulty: difficulty || state.selection.difficulty,
        rotation: state.loadTurn,
        excludeIds,
      });
    } catch {
      state.loading = false;
      showToast("真实原文加载失败，请稍后再试。", 6000);
      render();
      return;
    }
    const { article, notice } = result;
    state.loadTurn += 1;
    state.loading = false;
    if (!article) {
      showToast("暂时没有拉到可用原文，请稍后再试。", 6000);
      render();
      return;
    }
    state.seenIds.add(article.id);
    resetArticle(article, notice || "");
    if (notice) showToast(notice, 6000);
  }

  async function startArticle() {
    await loadArticle({ topic: state.selection.topic, difficulty: state.selection.difficulty });
  }

  async function changeArticle() {
    if (!state.article) return;
    await loadArticle({ topic: state.article.topic, difficulty: state.article.difficulty, excludeCurrent: true });
  }

  async function submitCustom() {
    if (state.loading) return;
    const plain = createCustomArticle(state.customText, state.selection.difficulty);
    if (!plain) {
      showToast("先粘贴一段完整的英文原文。");
      return;
    }
    state.loading = true;
    render();
    let article = plain;
    let notice = "";
    if (getApiKey()) {
      const enriched = await enrichCustomArticle(plain, { apiKey: getApiKey(), difficulty: state.selection.difficulty });
      article = enriched.article;
      notice = enriched.notice;
    } else {
      notice = "无 Key：按原文盲听听写，意群与翻译暂留白。";
    }
    state.loading = false;
    state.customText = "";
    resetArticle(article, notice);
    if (notice) showToast(notice, 6000);
  }

  async function playWholeArticle() {
    if (!state.article || state.playing) return;
    state.playRun += 1;
    const run = state.playRun;
    state.playing = true;
    setAudioStatus("准备播放全文…");
    render();
    let heardSeconds = 0;
    for (let index = 0; index < state.article.sentences.length; index += 1) {
      if (run !== state.playRun) return;
      setAudioStatus(`正在播放第 ${index + 1} / ${state.article.sentences.length} 句`);
      const duration = await audio.play(state.article.sentences[index].text, state.rate);
      if (run !== state.playRun) return;
      heardSeconds += duration;
    }
    if (run !== state.playRun) return;
    state.playing = false;
    state.heard += 1;
    state.listenSeconds = heardSeconds;
    setAudioStatus("");
    render();
  }

  function stopPlayback() {
    state.playRun += 1;
    state.playing = false;
    audio.stop();
    setAudioStatus("");
    render();
  }

  async function playOriginalFull(withRecording = false) {
    if (!state.article) return;
    state.playRun += 1;
    const run = state.playRun;
    setAudioStatus("正在播放原声全文…");
    for (const sentence of state.article.sentences) {
      if (run !== state.playRun) return;
      await audio.play(sentence.text, 1);
    }
    if (run !== state.playRun) return;
    setAudioStatus("");
    if (withRecording) {
      const recording = mount.querySelector("#dictation-recording-audio");
      if (recording) {
        try {
          recording.currentTime = 0;
          await recording.play();
        } catch {
          showToast("录音回放失败，请点下方播放键重试。");
        }
      }
    }
  }

  async function replayCurrent(rate = state.rate) {
    const sentence = currentSentence();
    if (!sentence) return;
    setAudioStatus(`正在播放 ${rateLabel(rate)}…`);
    await audio.play(sentence.text, rate);
    setAudioStatus("");
  }

  function submitAnswer() {
    const sentence = currentSentence();
    if (!sentence) return;
    const answer = state.draft.trim();
    if (!answer) {
      showToast("先写下你听到的内容，再提交对照。");
      return;
    }
    state.result = wordDiff(sentence.text, answer);
    state.sentenceAccuracies[state.index] = state.result.accuracy;
    state.step = 3;
    render();
  }

  function nextSentence() {
    if (!state.article) return;
    if (state.index >= state.article.sentences.length - 1) {
      state.step = 4;
      state.result = null;
      render();
      return;
    }
    state.index += 1;
    state.draft = "";
    state.result = null;
    state.hintIndex = 0;
    state.step = 2;
    state.focusInput = true;
    render();
  }

  function toggleFavoriteCurrent() {
    const sentence = currentSentence();
    const card = sentence ? dictationFavoriteCard(state.article, sentence, state.index) : null;
    if (!card) {
      showToast("本句还没有可收藏的核心表达。");
      return;
    }
    const active = toggleFavorite(card, `dictation-${state.article.id}`, state.article.title);
    showToast(active ? "已收藏到复盘 · 收藏表达。" : "已取消收藏。");
    render();
  }

  function completeArticle() {
    if (!state.article || state.completed) return;
    const accuracies = Object.values(state.sentenceAccuracies);
    const accuracy = accuracies.length
      ? Math.round(accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length)
      : 0;
    const entry = {
      id: state.article.id,
      title: state.article.title,
      topic: state.article.topic,
      topicLabel: state.article.topicLabel,
      difficulty: state.article.difficulty,
      accuracy,
      sentenceCount: state.article.sentences.length,
      source: state.article.source,
      completedAt: new Date().toISOString(),
    };
    state.progress = addCompletionToProgress(state.progress, entry);
    const saved = saveDictationProgress(state.progress);
    state.completed = true;
    const count = progressCount(state.progress);
    if (saved) showToast(`已点亮 ${count} / ${TEN_ARTICLE_GOAL} 篇。${count >= TEN_ARTICLE_GOAL ? "十篇挑战完成！" : ""}`, 6000);
    else showToast("本篇完成，但浏览器阻止了进度保存。", 6000);
    render();
  }

  function clearRevealTimer(card) {
    const timer = state.revealTimers.get(card);
    if (timer) window.clearTimeout(timer);
    state.revealTimers.delete(card);
  }

  function revealSentence(target) {
    const card = target.closest(".dictation-shadow-sentence");
    if (!card) return;
    card.classList.add("revealed");
    clearRevealTimer(card);
    state.revealTimers.set(card, window.setTimeout(() => {
      card.classList.remove("revealed");
      state.revealTimers.delete(card);
    }, 2600));
  }

  function stopRecordingTracks() {
    state.recordStream?.getTracks?.().forEach((track) => track.stop());
    state.recordStream = null;
    state.recorder = null;
    state.recordChunks = [];
    state.recordingActive = false;
    window.clearInterval(state.recordTimer);
    state.recordTimer = null;
  }

  function stopRecording() {
    state.discardRecording = true;
    const recorder = state.recorder;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { }
    }
    stopRecordingTracks();
  }

  async function toggleRecording() {
    if (state.recordingActive) {
      const recorder = state.recorder;
      state.discardRecording = false;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      state.recordingActive = false;
      window.clearInterval(state.recordTimer);
      state.recordTimer = null;
      render();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      showToast("当前浏览器不支持麦克风录音跟读。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      state.discardRecording = false;
      const recorder = new MediaRecorder(stream);
      state.recordStream = stream;
      state.recordChunks = chunks;
      state.recorder = recorder;
      state.recordStartedAt = Date.now();
      if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
      state.recording = null;
      state.score = null;
      state.scoreError = "";
      state.scoring = false;
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data?.size) chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        if (state.discardRecording) {
          stopRecordingTracks();
          state.discardRecording = false;
          render();
          return;
        }
        const duration = Math.max(0.1, (Date.now() - state.recordStartedAt) / 1000);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        state.recording = { url, duration, blob, mimeType: recorder.mimeType || "audio/webm" };
        state.score = null;
        state.scoreError = "";
        state.scoring = false;
        stopRecordingTracks();
        render();
      }, { once: true });
      recorder.start();
      state.recordingActive = true;
      state.recordTimer = window.setInterval(() => {
        const element = mount.querySelector("#dictation-record-time");
        if (element) element.textContent = `录音中 · ${((Date.now() - state.recordStartedAt) / 1000).toFixed(1)}s`;
      }, 200);
      render();
    } catch {
      showToast("无法打开麦克风，请检查浏览器权限。");
      stopRecordingTracks();
    }
  }

  async function handleAction(action, target) {
    switch (action) {
      case "select-topic":
        state.selection.topic = target.dataset.topic;
        render();
        break;
      case "select-difficulty":
        state.selection.difficulty = target.dataset.difficulty;
        render();
        break;
      case "set-rate":
        state.rate = Number(target.dataset.rate) || 1;
        render();
        break;
      case "start-article":
        await startArticle();
        break;
      case "toggle-custom":
        state.customOpen = !state.customOpen;
        render();
        break;
      case "submit-custom":
        await submitCustom();
        break;
      case "back-to-picker":
        stopPlayback();
        state.article = null;
        state.notice = "";
        state.result = null;
        state.step = 1;
        render();
        break;
      case "change-article":
        await changeArticle();
        break;
      case "play-all":
        await playWholeArticle();
        break;
      case "stop-audio":
        stopPlayback();
        break;
      case "go-step2":
        stopPlayback();
        state.step = 2;
        state.index = 0;
        state.draft = "";
        state.result = null;
        state.hintIndex = 0;
        state.focusInput = true;
        render();
        break;
      case "replay-sentence":
        await replayCurrent();
        break;
      case "compare-recording":
        await playOriginalFull(true);
        break;
      case "score-recording":
        await scoreRecording();
        break;
      case "hint": {
        const sentence = currentSentence();
        const words = sentence ? tokenizeWords(sentence.text) : [];
        if (state.hintIndex < words.length) state.hintIndex += 1;
        else showToast("本句的词已经提示完啦。");
        render();
        break;
      }
      case "clear-draft":
        state.draft = "";
        state.focusInput = true;
        render();
        break;
      case "add-chunk": {
        const sentence = currentSentence();
        const chunk = sentence?.chunks?.[Number(target.dataset.index)];
        if (chunk) {
          state.draft = `${state.draft}${state.draft ? " " : ""}${chunk}`.trim();
          state.focusInput = true;
          render();
        }
        break;
      }
      case "submit-answer":
        submitAnswer();
        break;
      case "retype":
        state.result = null;
        state.step = 2;
        state.focusInput = true;
        render();
        break;
      case "next-sentence":
        nextSentence();
        break;
      case "favorite":
        toggleFavoriteCurrent();
        break;
      case "play-sentence": {
        const sentence = state.article?.sentences?.[Number(target.dataset.index)];
        if (sentence) {
          setAudioStatus("正在播放原声…");
          await audio.play(sentence.text, 1);
          setAudioStatus("");
        }
        break;
      }
      case "reveal-sentence":
        revealSentence(target);
        break;
      case "toggle-record":
        await toggleRecording();
        break;
      case "complete":
        completeArticle();
        break;
      default:
        break;
    }
  }

  mount.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target || target.tagName === "INPUT") return;
    const action = target.dataset.action;
    if (action === "toggle-wordbank" || action === "toggle-mask") return;
    event.preventDefault();
    void handleAction(action, target);
  });

  mount.addEventListener("change", (event) => {
    const action = event.target.dataset.action;
    if (action === "toggle-wordbank") {
      state.wordbank = event.target.checked;
      state.focusInput = true;
      render();
    } else if (action === "toggle-mask") {
      state.mask = event.target.checked;
      render();
    }
  });

  mount.addEventListener("input", (event) => {
    if (event.target.id === "dictation-answer") state.draft = event.target.value;
    else if (event.target.id === "dictation-custom-text") state.customText = event.target.value;
  });

  mount.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (event.target.id === "dictation-answer") {
      event.preventDefault();
      submitAnswer();
    }
  });

  render();

  return {
    refresh() {
      stopPlaybackIfNeeded();
      state.progress = getDictationProgress();
      if (state.article) state.completed = (state.progress.completed || []).some((entry) => entry.id === state.article.id);
      render();
    },
    setActive(active) {
      if (!active) {
        stopPlaybackIfNeeded();
      }
    },
    stop() {
      stopPlaybackIfNeeded();
      if (state.recordingActive) stopRecording();
    },
    destroy() {
      stopPlaybackIfNeeded();
      stopRecording();
      if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
      for (const timer of state.revealTimers.values()) window.clearTimeout(timer);
      state.revealTimers.clear();
    },
  };

  function stopPlaybackIfNeeded() {
    audio.stop();
    state.playRun += 1;
    state.playing = false;
    state.audioStatus = "";
  }
}
