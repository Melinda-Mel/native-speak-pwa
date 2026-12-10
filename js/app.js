import {
  clearLearningData,
  deleteSession,
  getApiKey,
  getDailyTopic,
  getFavorites,
  getPreferences,
  getSessions,
  isFavorite,
  saveApiKey,
  savePreferences,
  saveSession,
  toggleFavorite,
} from "./store.js";
import { DIFFICULTIES, getTopic, SCENARIOS, testConnection } from "./topic-service.js";
import { GeminiLiveClient, LIVE_MODELS, VOICES } from "./gemini-live.js";
import { AudioEngine, base64ToFloat32 } from "./audio-engine.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const NOVELTY_VOICES = new Set([
  "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Eddy", "Flo", "Fred",
  "Good News", "Grandma", "Grandpa", "Jester", "Junior", "Kathy", "Organ", "Ralph", "Reed", "Rocko",
  "Sandy", "Shelley", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
].map((name) => name.toLowerCase()));
const NATURAL_VOICE = /Natural|Online|Enhanced|Premium|Samantha|Alex|Daniel|Google US English|Aria|Jenny/i;
const VOICE_PREVIEW_GREETING = "Hi, I'm your Cadence coach. It's really nice to meet you.";

const state = {
  preferences: getPreferences(),
  topic: getDailyTopic(),
  view: "home",
  reviewTab: "sessions",
  expandedSessions: new Set(),
  topicRequest: 0,
  topicLoading: false,
  call: null,
  audioEngine: null,
  liveClient: null,
  voicePreview: null,
  orbFrame: null,
  toastTimer: null,
  clearDataArmed: false,
  clearKeyArmed: false,
};

function showToast(message, duration = 4200) {
  const toast = $("#toast");
  window.clearTimeout(state.toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  state.toastTimer = window.setTimeout(() => { toast.hidden = true; }, duration);
}

function showView(view) {
  if (state.call && !$("#call-view").hidden) return;
  if (view !== "settings" && state.voicePreview) void stopVoicePreview();
  state.view = view;
  for (const name of ["home", "review", "settings"]) $(`#view-${name}`).hidden = name !== view;
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  $(".settings-button").classList.toggle("active", view === "settings");
  if (view === "review") renderReview();
  if (view === "settings") fillSettings();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function renderDate() {
  const formatted = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(new Date());
  $("#today-date").textContent = `${formatted} · 留十分钟给真实表达`;
}

function renderPreferenceControls() {
  $("#difficulty-options").innerHTML = DIFFICULTIES.map((item) => `
    <button class="segment ${state.preferences.difficulty === item.value ? "active" : ""}" type="button" data-difficulty="${item.value}" aria-pressed="${state.preferences.difficulty === item.value}">${item.label}</button>
  `).join("");
  $("#scenario-options").innerHTML = SCENARIOS.map((item) => `
    <button class="scenario-chip ${state.preferences.scenario === item.value ? "active" : ""}" type="button" data-scenario="${item.value}" aria-pressed="${state.preferences.scenario === item.value}">${item.label}</button>
  `).join("");
}

function renderKeyState() {
  $("#key-banner").hidden = Boolean(getApiKey());
}

function setTopicLoading(loading) {
  state.topicLoading = loading;
  $("#topic-card").setAttribute("aria-busy", String(loading));
  $("#topic-card").style.opacity = loading && state.topic ? ".65" : "1";
  $("#refresh-topic").disabled = loading;
  $("#refresh-topic").classList.toggle("loading", loading);
  $("#start-call").disabled = loading || !state.topic;
  $("#topic-progress").hidden = !loading || Boolean(state.topic);
  if (loading && !state.topic) $("#topic-source").textContent = "正在准备今日话题";
}

async function loadTopic({ force = false } = {}) {
  const request = ++state.topicRequest;
  setTopicLoading(true);
  try {
    const { topic, notice } = await getTopic({
      apiKey: getApiKey(),
      difficulty: state.preferences.difficulty,
      scenario: state.preferences.scenario,
      force,
    });
    if (request !== state.topicRequest) return;
    state.topic = topic;
    renderTopic();
    if (notice) showToast(notice, 6500);
  } catch {
    if (request === state.topicRequest) showToast("话题加载失败，请再点一次“换一个”。 ");
  } finally {
    if (request === state.topicRequest) setTopicLoading(false);
  }
}

function renderTopic() {
  const topic = state.topic;
  if (!topic) return;
  const difficulty = DIFFICULTIES.find((item) => item.value === state.preferences.difficulty)?.label || state.preferences.difficulty;
  const scenario = SCENARIOS.find((item) => item.value === state.preferences.scenario)?.label || state.preferences.scenario;
  $("#topic-source").textContent = topic.source === "gemini" ? "Gemini 为你生成" : "Cadence 内置题库";
  $("#topic-source").style.color = topic.source === "gemini" ? "var(--sage)" : "var(--muted)";
  $("#topic-title").textContent = topic.topicTitle;
  $("#topic-meta").textContent = `${scenario} · ${difficulty}`;
  $("#topic-prompt").textContent = topic.topicPrompt;
  $("#coach-opening").textContent = topic.coachOpening;
  $("#phrase-count").textContent = `${topic.phrases.length} 句`;
  $("#phrase-list").innerHTML = topic.phrases.map((phrase, index) => `
    <article class="phrase-item">
      <div class="phrase-main">
        <span class="phrase-number">${String(index + 1).padStart(2, "0")}</span>
        <div>
          <button class="phrase-toggle" type="button" aria-expanded="${index === 0}" aria-controls="phrase-detail-${index}" data-phrase-toggle="${index}">
            <span><span class="phrase-english">${escapeHTML(phrase.english)}</span><span class="phrase-meaning">${escapeHTML(phrase.meaningZh)}</span></span>
            ${icon("chevron")}
          </button>
        </div>
        <button class="listen-phrase" type="button" data-listen-phrase="${index}" aria-label="朗读：${escapeHTML(phrase.english)}">${icon("play")}</button>
      </div>
      <div id="phrase-detail-${index}" class="phrase-detail" ${index === 0 ? "" : "hidden"}>
        <p><strong>地道在哪：</strong>${escapeHTML(phrase.nuanceTip)}</p>
        <p>${escapeHTML(phrase.example)}</p>
      </div>
    </article>
  `).join("");
}

function selectEnglishVoice(voices) {
  const english = voices.filter((voice) => {
    const lang = String(voice.lang || "");
    return /^en([-_]|$)/i.test(lang) && !NOVELTY_VOICES.has(String(voice.name).toLowerCase());
  });
  const enUS = english.filter((voice) => voice.lang.replace(/_/g, "-").toLowerCase() === "en-us");
  return english.find((voice) => NATURAL_VOICE.test(voice.name)) || enUS[0] || english[0] || null;
}

function speakEnglish(text, button) {
  const synthesis = window.speechSynthesis;
  if (!synthesis) {
    showToast("当前浏览器没有系统朗读功能，可在通话中听教练示范。");
    return;
  }
  synthesis.cancel();
  const speak = (voices) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.88;
    utterance.voice = selectEnglishVoice(voices);
    $$(".listen-phrase.playing, #preview-voice.playing").forEach((item) => item.classList.remove("playing"));
    button?.classList.add("playing");
    utterance.onend = utterance.onerror = () => button?.classList.remove("playing");
    synthesis.speak(utterance);
  };
  const voices = synthesis.getVoices();
  if (voices.length) {
    speak(voices);
    return;
  }
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    window.clearTimeout(timeout);
    speak(synthesis.getVoices());
  };
  const timeout = window.setTimeout(start, 600);
  synthesis.addEventListener?.("voiceschanged", start, { once: true });
}

function setVoicePreviewButton(label, disabled = false) {
  const button = $("#preview-voice");
  button.disabled = disabled;
  button.innerHTML = `${icon("play")}${label}`;
}

async function stopVoicePreview(preview = state.voicePreview) {
  if (!preview || preview.stopping) return;
  preview.stopping = true;
  const isCurrent = state.voicePreview === preview;
  if (isCurrent) state.voicePreview = null;
  window.clearTimeout(preview.timeout);
  preview.live?.close();
  for (const source of preview.sources) {
    try { source.stop(); } catch { }
    try { source.disconnect(); } catch { }
  }
  preview.sources.clear();
  if (preview.context.state !== "closed") {
    try { await preview.context.close(); } catch { }
  }
  if (isCurrent) setVoicePreviewButton("试听教练音色");
}

function playVoicePreviewAudio(preview, base64) {
  if (state.voicePreview !== preview || preview.context.state === "closed") return;
  try {
    const samples = base64ToFloat32(base64);
    if (!samples.length) return;
    const buffer = preview.context.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);
    const source = preview.context.createBufferSource();
    source.buffer = buffer;
    source.connect(preview.context.destination);
    const now = preview.context.currentTime;
    const startAt = preview.nextPlayTime > now ? preview.nextPlayTime : now + 0.04;
    preview.nextPlayTime = startAt + buffer.duration;
    preview.receivedAudio = true;
    preview.sources.add(source);
    source.addEventListener("ended", () => {
      preview.sources.delete(source);
      source.disconnect();
      if (preview.turnComplete && !preview.sources.size) void stopVoicePreview(preview);
    }, { once: true });
    source.start(startAt);
  } catch {
    showToast("音色音频播放失败，请重试。");
    void stopVoicePreview(preview);
  }
}

async function previewCoachVoice() {
  if (state.voicePreview) return;
  const button = $("#preview-voice");
  const apiKey = $("#api-key-input").value.trim() || getApiKey();
  if (!apiKey) {
    showToast("填入 API Key 可试听真实教练音色，当前使用自然系统语音。");
    speakEnglish(VOICE_PREVIEW_GREETING, button);
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    showToast("当前浏览器无法播放教练音色，请使用最新版 Safari。");
    return;
  }
  window.speechSynthesis?.cancel();
  button.classList.remove("playing");
  let context;
  try {
    context = new AudioContextClass({ latencyHint: "interactive" });
  } catch {
    showToast("音频初始化失败，请重试。");
    return;
  }
  const resumePromise = context.resume();
  const preview = {
    context,
    live: null,
    sources: new Set(),
    nextPlayTime: 0,
    turnComplete: false,
    receivedAudio: false,
    connected: false,
    stopping: false,
    timeout: null,
  };
  state.voicePreview = preview;
  setVoicePreviewButton("正在连接教练音色…", true);
  preview.timeout = window.setTimeout(() => {
    if (state.voicePreview !== preview) return;
    showToast("音色试听响应超时，请检查网络或切换模型后重试。");
    void stopVoicePreview(preview);
  }, 20000);
  const live = new GeminiLiveClient(apiKey, {
    onReady: () => {
      if (state.voicePreview !== preview) return;
      preview.connected = true;
      setVoicePreviewButton("正在播放教练音色…", true);
      preview.live?.sendClientContent(`Please say exactly this one warm greeting and nothing else: "${VOICE_PREVIEW_GREETING}"`);
    },
    onAudio: (audio) => playVoicePreviewAudio(preview, audio),
    onTurnComplete: () => {
      if (state.voicePreview !== preview) return;
      preview.turnComplete = true;
      preview.live?.close();
      if (!preview.receivedAudio) showToast("教练已回复，但没有收到音频，请切换模型后重试。");
      if (!preview.sources.size) void stopVoicePreview(preview);
    },
    onError: (error) => {
      if (preview.connected && state.voicePreview === preview) showToast(error.message);
    },
    onClose: ({ manual }) => {
      if (!manual && state.voicePreview === preview) {
        if (!preview.turnComplete) showToast("音色试听连接中断，请重试。");
        void stopVoicePreview(preview);
      }
    },
  });
  preview.live = live;
  try {
    await Promise.all([
      resumePromise,
      live.connect({
        model: $("#model-select").value,
        voice: $("#voice-select").value,
        topic: state.topic,
        preferences: state.preferences,
        systemInstruction: "You are Cadence, an English speaking coach recording a voice preview. Speak one short, warm, natural English greeting. Do not ask a question, teach, add explanations, or call a tool.",
      }),
    ]);
  } catch (error) {
    if (state.voicePreview === preview) showToast(error.message || "音色试听连接失败，请重试。");
    await stopVoicePreview(preview);
  }
}

function fillSettings() {
  $("#api-key-input").value = getApiKey();
  $("#model-select").value = state.preferences.model;
  $("#voice-select").value = state.preferences.voice;
  $("#recording-toggle").checked = state.preferences.saveRecording;
}

function renderSettingsOptions() {
  $("#model-select").innerHTML = LIVE_MODELS.map((model) => `<option value="${model.value}">${model.label}</option>`).join("");
  $("#voice-select").innerHTML = VOICES.map((voice) => `<option value="${voice}">${voice}</option>`).join("");
  fillSettings();
}

function saveCallPreferences() {
  state.preferences = {
    ...state.preferences,
    model: $("#model-select").value,
    voice: $("#voice-select").value,
    saveRecording: $("#recording-toggle").checked,
  };
  savePreferences(state.preferences);
}

function formatDuration(seconds = 0) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function formatSessionDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "一次练习";
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function recastTemplate(recast, sessionId, topicTitle, dark = false) {
  const favorite = isFavorite(recast.id);
  return `
    <article class="${dark ? "recast-card" : "review-recast"}" data-recast-id="${recast.id}">
      <p class="you-said">${dark ? "<strong>You said</strong>" : "<span>You said</span>"}${escapeHTML(recast.user_said)}</p>
      <h3>${escapeHTML(recast.native_way)}</h3>
      <p class="tip">${escapeHTML(recast.tip_zh)}</p>
      <span class="category-tag">${escapeHTML(recast.category || "地道表达")}</span>
      <button class="favorite-button ${favorite ? "active" : ""}" type="button" data-favorite="${recast.id}" data-session-id="${sessionId}" data-topic-title="${escapeHTML(topicTitle)}" aria-label="${favorite ? "取消收藏" : "收藏"}这条改写" aria-pressed="${favorite}">${icon("star")}</button>
    </article>
  `;
}

function transcriptTemplate(transcript) {
  if (!transcript?.length) return "";
  return `<div class="transcript-log"><h3>对话片段</h3>${transcript.slice(-16).map((turn) => `
    <p class="transcript-turn ${turn.role === "user" ? "from-user" : "from-coach"}"><strong>${turn.role === "user" ? "你" : "Cadence"}</strong><span>${escapeHTML(turn.text)}</span></p>
  `).join("")}</div>`;
}

function renderReview() {
  const sessions = getSessions();
  const favorites = getFavorites();
  $("#session-count").textContent = sessions.length;
  $("#favorite-count").textContent = favorites.length;
  $$("[data-review-tab]").forEach((button) => {
    const active = button.dataset.reviewTab === state.reviewTab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });

  if (state.reviewTab === "favorites") {
    $("#review-content").innerHTML = favorites.length ? favorites.map((recast) => `
      <section class="favorite-group">
        <h2>${escapeHTML(recast.topicTitle || "Cadence 练习")}</h2>
        <p>收藏于 ${formatSessionDate(recast.favoritedAt)}</p>
        ${recastTemplate(recast, recast.sessionId || "", recast.topicTitle || "Cadence 练习")}
      </section>
    `).join("") : emptyState("star", "留住那句“我也想这样说”。", "通话中或复盘时点亮星标，地道改写就会收进这里。", "");
    return;
  }

  if (!sessions.length) {
    $("#review-content").innerHTML = emptyState("book", "第一段对话，值得期待。", "结束一次实时通话后，话题、地道改写、预习命中与录音会自动收进这里。", '<button class="secondary-button" type="button" data-view="home">去今日话题</button>');
    return;
  }

  $("#review-content").innerHTML = sessions.map((session) => {
    const expanded = state.expandedSessions.has(session.id);
    return `
      <article class="session-item" data-session="${session.id}">
        <div class="session-summary">
          <div>
            <p class="session-date">${formatSessionDate(session.endedAt)}</p>
            <h2>${escapeHTML(session.topicTitle)}</h2>
            <p class="session-stats">${formatDuration(session.duration)} · ${session.recasts?.length || 0} 条改写 · ${session.usedPhraseIds?.length || 0} 句预习命中${session.audioData ? " · 可回听" : ""}</p>
          </div>
          <button class="session-expand" type="button" data-expand-session="${session.id}" aria-expanded="${expanded}" aria-label="${expanded ? "收起" : "展开"}本次复盘">${icon("chevron")}</button>
        </div>
        <div class="session-detail" ${expanded ? "" : "hidden"}>
          ${session.audioData ? `<div class="session-audio"><strong>回听这次对话</strong><p>录音只保存在当前浏览器。</p><audio controls preload="none" data-session-audio="${session.id}"></audio></div>` : '<p class="field-note">本次没有保存录音，文字复盘仍可查看。</p>'}
          ${transcriptTemplate(session.transcript)}
          <div class="recast-review-list">
            ${session.recasts?.length ? session.recasts.map((recast) => recastTemplate(recast, session.id, session.topicTitle)).join("") : '<p class="field-note">这次没有产生改写卡。下次继续自然表达就好。</p>'}
          </div>
          <div class="session-footer-actions"><button class="text-button danger-text" type="button" data-delete-session="${session.id}">${icon("trash")} 删除这条记录</button></div>
        </div>
      </article>
    `;
  }).join("");
  for (const audio of $$('[data-session-audio]')) {
    const session = sessions.find((item) => item.id === audio.dataset.sessionAudio);
    if (session?.audioData) audio.src = session.audioData;
  }
}

function emptyState(iconName, title, copy, action) {
  return `<div class="empty-state"><div class="empty-illustration">${icon(iconName)}</div><h2>${title}</h2><p>${copy}</p>${action}</div>`;
}

function handleFavorite(recastId, sessionId, topicTitle) {
  let recast = state.call?.recasts.find((item) => item.id === recastId);
  if (!recast) {
    for (const session of getSessions()) {
      recast = session.recasts?.find((item) => item.id === recastId);
      if (recast) break;
    }
  }
  recast ||= getFavorites().find((item) => item.id === recastId);
  if (!recast) return;
  toggleFavorite(recast, sessionId, topicTitle);
  $$(`[data-favorite="${CSS.escape(recastId)}"]`).forEach((button) => {
    const active = isFavorite(recastId);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", `${active ? "取消收藏" : "收藏"}这条改写`);
  });
  if (state.view === "review" && !$("#view-review").hidden) renderReview();
}

function blobToDataURL(blob) {
  return new Promise((resolve) => {
    if (!blob) { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

function resetCallUI() {
  const call = state.call;
  $("#call-status").textContent = "正在连接";
  $("#call-timer").textContent = "00:00";
  $("#orb-caption").textContent = "正在接通你的教练…";
  $("#live-user-text").textContent = "";
  $("#live-coach-text").textContent = "";
  $("#recast-list").innerHTML = '<p class="recast-empty">地道改写会在这里轻轻出现。<br>现在，只管说你想说的。</p>';
  $("#call-view").classList.remove("connected");
  $("#phrase-dock-toggle").setAttribute("aria-expanded", "true");
  $("#call-phrase-list").hidden = false;
  $("#call-phrase-list").innerHTML = state.topic.phrases.map((phrase) => `
    <span class="call-phrase" id="call-${phrase.id}" title="${escapeHTML(phrase.english)}">${icon("check")}<span>${escapeHTML(phrase.english)}</span></span>
  `).join("");
  $("#used-phrase-count").textContent = `0 / ${state.topic.phrases.length} 已用上`;
  for (const selector of ["#mute-mic", "#mute-coach"]) {
    $(selector).setAttribute("aria-pressed", "false");
  }
  $("#mute-mic use").setAttribute("href", "#i-mic");
  $("#mute-mic span").textContent = "静音";
  $("#mute-coach use").setAttribute("href", "#i-volume");
  $("#mute-coach span").textContent = "声音";
  $("#end-call").disabled = false;
  $("#end-call-top").disabled = false;
  $("#call-view").hidden = false;
  $("#app-shell").inert = true;
  document.body.classList.add("call-active");
  document.querySelector('meta[name="theme-color"]').content = "#151412";
  startOrb();
  call.timer = window.setInterval(() => {
    $("#call-timer").textContent = formatDuration((Date.now() - call.startedAt) / 1000);
  }, 1000);
}

function setCallStatus(status, caption) {
  if (!state.call) return;
  $("#call-status").textContent = status;
  if (caption) $("#orb-caption").textContent = caption;
}

function appendTranscript(role, text) {
  const call = state.call;
  if (!call || !text) return;
  if (role === "user") {
    call.userBuffer += text;
    $("#live-user-text").textContent = `你 · ${call.userBuffer}`;
  } else {
    call.coachBuffer += text;
    $("#live-coach-text").textContent = call.coachBuffer;
  }
}

function finalizeTranscript() {
  const call = state.call;
  if (!call) return;
  if (call.userBuffer.trim()) call.transcript.push({ role: "user", text: call.userBuffer.trim() });
  if (call.coachBuffer.trim()) call.transcript.push({ role: "coach", text: call.coachBuffer.trim() });
  call.userBuffer = "";
  call.coachBuffer = "";
  $("#live-user-text").textContent = "";
  $("#live-coach-text").textContent = "";
}

function handleToolCall(call) {
  const active = state.call;
  if (!active || !call?.name) return;
  const args = call.args || {};
  if (call.name === "log_recast") {
    if (!args.user_said || !args.native_way || !args.tip_zh) return;
    const recast = {
      id: uid(),
      user_said: String(args.user_said),
      native_way: String(args.native_way),
      tip_zh: String(args.tip_zh),
      category: String(args.category || "地道表达"),
      createdAt: new Date().toISOString(),
    };
    active.recasts.push(recast);
    $("#recast-list .recast-empty")?.remove();
    $("#recast-list").insertAdjacentHTML("beforeend", recastTemplate(recast, active.id, state.topic.topicTitle, true));
    $("#recast-list").scrollTo({ top: $("#recast-list").scrollHeight, behavior: "smooth" });
  }
  if (call.name === "mark_phrase_used") {
    const validPhrase = state.topic.phrases.find((phrase) => phrase.id === args.phrase_id);
    if (!validPhrase || active.usedPhraseIds.has(args.phrase_id)) return;
    active.usedPhraseIds.add(args.phrase_id);
    $(`#call-${args.phrase_id}`)?.classList.add("used");
    $("#used-phrase-count").textContent = `${active.usedPhraseIds.size} / ${state.topic.phrases.length} 已用上`;
  }
}

async function startCall() {
  if (state.call || state.topicLoading || !state.topic) return;
  if (!getApiKey()) {
    showView("settings");
    showToast("先粘贴并保存 Gemini API Key，就能开始实时通话。", 5500);
    window.setTimeout(() => $("#api-key-input").focus(), 250);
    return;
  }

  state.call = {
    id: uid(),
    startedAt: Date.now(),
    recasts: [],
    usedPhraseIds: new Set(),
    transcript: [],
    userBuffer: "",
    coachBuffer: "",
    timer: null,
    connected: false,
    ending: false,
  };
  resetCallUI();

  const engine = new AudioEngine({
    onAudioChunk: (chunk) => state.liveClient?.sendAudio(chunk),
    onError: (error) => showToast(error.message),
  });
  state.audioEngine = engine;
  const audioPromise = engine.start({ recording: state.preferences.saveRecording });
  const live = new GeminiLiveClient(getApiKey(), {
    onReady: () => {
      if (!state.call || state.call.ending) return;
      state.call.connected = true;
      $("#call-view").classList.add("connected");
      setCallStatus("实时通话中", "教练正在开口，接下来顺其自然…");
      live.sendClientContent(`The call is connected. Begin now by saying today's coach opening exactly as written: "${state.topic.coachOpening}" Do not add a preamble or ask another question.`);
    },
    onAudio: (audio) => {
      engine.playBase64PCM(audio);
      setCallStatus("实时通话中", "教练正在说话，你可以随时打断");
    },
    onInterrupted: () => {
      engine.clearPlayback();
      finalizeTranscript();
      setCallStatus("实时通话中", "我在听，你接着说");
    },
    onInputTranscription: (text) => appendTranscript("user", text),
    onOutputTranscription: (text) => appendTranscript("coach", text),
    onTurnComplete: () => {
      finalizeTranscript();
      setCallStatus("实时通话中", "我在听，慢慢来");
    },
    onToolCall: handleToolCall,
    onError: (error) => {
      if (state.call && !state.call.ending) showToast(error.message);
    },
    onClose: ({ manual }) => {
      if (!manual && state.call && !state.call.ending) {
        showToast("实时连接意外中断，已为你整理本次复盘。", 6000);
        void endCall({ review: true });
      }
    },
  });
  state.liveClient = live;

  try {
    await Promise.all([
      audioPromise,
      live.connect({
        model: state.preferences.model,
        voice: state.preferences.voice,
        topic: state.topic,
        preferences: state.preferences,
      }),
    ]);
    if (state.call && !state.call.ending) setCallStatus("实时通话中", "我在听，你可以先打个招呼");
  } catch (error) {
    if (state.call && !state.call.ending) {
      showToast(error.message || "通话未能开始，请重试。", 6500);
      await endCall({ save: false, review: false });
    }
  }
}

async function endCall({ save = true, review = true } = {}) {
  const call = state.call;
  if (!call || call.ending) return;
  call.ending = true;
  window.clearInterval(call.timer);
  setCallStatus("正在保存", "把这十分钟收进你的复盘本…");
  $("#end-call").disabled = true;
  $("#end-call-top").disabled = true;
  state.liveClient?.close();
  let recording = null;
  try {
    recording = await state.audioEngine?.stop();
  } catch {
    recording = null;
  }

  let saved = false;
  let recordingSaved = false;
  const shouldSave = save && (call.connected || call.recasts.length || call.transcript.length || call.userBuffer || call.coachBuffer);
  if (shouldSave) {
    finalizeTranscript();
    const audioData = await blobToDataURL(recording);
    const record = {
      id: call.id,
      topicTitle: state.topic.topicTitle,
      difficulty: state.preferences.difficulty,
      scenario: state.preferences.scenario,
      startedAt: new Date(call.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      duration: Math.max(1, Math.round((Date.now() - call.startedAt) / 1000)),
      recasts: call.recasts,
      usedPhraseIds: [...call.usedPhraseIds],
      transcript: call.transcript,
      audioData,
      audioMime: recording?.type || null,
    };
    const result = saveSession(record);
    saved = result.saved;
    recordingSaved = result.recordingSaved;
  }

  cancelAnimationFrame(state.orbFrame);
  state.orbFrame = null;
  state.liveClient = null;
  state.audioEngine = null;
  state.call = null;
  $("#call-view").hidden = true;
  $("#app-shell").inert = false;
  document.body.classList.remove("call-active");
  document.querySelector('meta[name="theme-color"]').content = "#FAF7F2";

  if (saved) {
    state.reviewTab = "sessions";
    showView(review ? "review" : "home");
    showToast(recording && !recordingSaved ? "改写与对话已保存；存储空间不足，录音未能保存。" : "这次对话已收进复盘本。", 5500);
  } else {
    showView("home");
    if (shouldSave) showToast("浏览器存储空间不足，本次复盘未能保存。请清理旧记录后重试。", 6500);
  }
}

function startOrb() {
  const canvas = $("#voice-orb");
  const context = canvas.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let energy = 0;
  let lastReducedFrame = 0;
  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(160, Math.round(canvas.getBoundingClientRect().width));
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  const draw = (time) => {
    if (!state.call) { resizeObserver.disconnect(); return; }
    state.orbFrame = requestAnimationFrame(draw);
    if (reducedMotion && time - lastReducedFrame < 100) return;
    lastReducedFrame = time;
    const levels = state.audioEngine?.getLevels() || { input: 0, output: 0 };
    const target = Math.min(1, Math.max(levels.input, levels.output) * 5.2);
    energy += (target - energy) * (target > energy ? 0.22 : 0.075);
    const width = canvas.width;
    const center = width / 2;
    const base = width * 0.265;
    const pulse = reducedMotion ? 0 : Math.sin(time * 0.0015) * width * 0.006;
    context.clearRect(0, 0, width, width);

    const halo = context.createRadialGradient(center, center, base * 0.25, center, center, width * 0.49);
    halo.addColorStop(0, `rgba(239, 157, 96, ${0.21 + energy * 0.12})`);
    halo.addColorStop(0.48, `rgba(217, 107, 67, ${0.12 + energy * 0.09})`);
    halo.addColorStop(1, "rgba(217, 107, 67, 0)");
    context.fillStyle = halo;
    context.fillRect(0, 0, width, width);

    context.save();
    context.shadowColor = "rgba(231, 128, 69, .45)";
    context.shadowBlur = width * (0.045 + energy * 0.03);
    context.beginPath();
    const points = 160;
    for (let index = 0; index <= points; index += 1) {
      const angle = (index / points) * Math.PI * 2;
      const texture = reducedMotion ? 0 : Math.sin(angle * 5 + time * 0.0018) * (0.8 + energy * 3.2) + Math.cos(angle * 3 - time * 0.0012) * 1.2;
      const radius = base + pulse + texture + energy * width * 0.035;
      const x = center + Math.cos(angle) * radius;
      const y = center + Math.sin(angle) * radius;
      if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.closePath();
    const light = context.createRadialGradient(center - base * 0.32, center - base * 0.38, base * 0.05, center, center, base * 1.1);
    light.addColorStop(0, "#ffe0a8");
    light.addColorStop(0.36, "#eea064");
    light.addColorStop(0.76, "#c8673f");
    light.addColorStop(1, "#743a28");
    context.fillStyle = light;
    context.fill();
    context.shadowBlur = 0;
    context.clip();

    context.lineWidth = Math.max(1, width * 0.003);
    for (let line = -3; line <= 3; line += 1) {
      context.beginPath();
      const yBase = center + line * base * 0.22;
      for (let x = center - base; x <= center + base; x += 5) {
        const wave = Math.sin((x - center) * 0.035 + time * 0.004 + line) * energy * base * 0.12;
        if (x === center - base) context.moveTo(x, yBase + wave); else context.lineTo(x, yBase + wave);
      }
      context.strokeStyle = `rgba(255, 235, 198, ${0.1 + energy * 0.22})`;
      context.stroke();
    }
    context.restore();

    if (state.call.connected && !state.call.ending) {
      $("#orb-caption").textContent = levels.output > 0.015 ? "教练正在说话，你可以随时打断" : levels.input > 0.015 ? "我在听，你接着说" : "我在听，慢慢来";
    }
  };
  state.orbFrame = requestAnimationFrame(draw);
}

function toggleMic() {
  if (!state.audioEngine || !state.call) return;
  state.audioEngine.context?.resume();
  const button = $("#mute-mic");
  const muted = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(muted));
  state.audioEngine.setMicMuted(muted);
  button.querySelector("use").setAttribute("href", muted ? "#i-mic-off" : "#i-mic");
  button.querySelector("span").textContent = muted ? "已静音" : "静音";
  button.setAttribute("aria-label", muted ? "取消麦克风静音" : "静音麦克风");
}

function toggleCoach() {
  if (!state.audioEngine || !state.call) return;
  const button = $("#mute-coach");
  const muted = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(muted));
  state.audioEngine.setCoachMuted(muted);
  button.querySelector("use").setAttribute("href", muted ? "#i-volume-off" : "#i-volume");
  button.querySelector("span").textContent = muted ? "已静音" : "声音";
  button.setAttribute("aria-label", muted ? "打开教练声音" : "关闭教练声音");
}

async function handleConnectionTest() {
  const button = $("#test-connection");
  const result = $("#connection-result");
  button.disabled = true;
  button.textContent = "正在连接…";
  result.hidden = true;
  const response = await testConnection($("#api-key-input").value);
  button.disabled = false;
  button.textContent = "测试连接";
  result.textContent = response.message;
  result.className = `connection-result ${response.ok ? "success" : "error"}`;
  result.hidden = false;
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) showView(viewButton.dataset.view);
    const favorite = event.target.closest("[data-favorite]");
    if (favorite) handleFavorite(favorite.dataset.favorite, favorite.dataset.sessionId, favorite.dataset.topicTitle);
  });

  $("#difficulty-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-difficulty]");
    if (!button || button.dataset.difficulty === state.preferences.difficulty) return;
    state.preferences.difficulty = button.dataset.difficulty;
    savePreferences(state.preferences);
    renderPreferenceControls();
    void loadTopic();
  });
  $("#scenario-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-scenario]");
    if (!button || button.dataset.scenario === state.preferences.scenario) return;
    state.preferences.scenario = button.dataset.scenario;
    savePreferences(state.preferences);
    renderPreferenceControls();
    void loadTopic();
  });
  $("#refresh-topic").addEventListener("click", () => void loadTopic({ force: true }));
  $("#phrase-list").addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-phrase-toggle]");
    if (toggle) {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      $(`#phrase-detail-${toggle.dataset.phraseToggle}`).hidden = expanded;
    }
    const listen = event.target.closest("[data-listen-phrase]");
    if (listen) speakEnglish(state.topic.phrases[Number(listen.dataset.listenPhrase)].example, listen);
  });
  $("#start-call").addEventListener("click", startCall);
  $("#end-call").addEventListener("click", () => void endCall());
  $("#end-call-top").addEventListener("click", () => void endCall());
  $("#mute-mic").addEventListener("click", toggleMic);
  $("#mute-coach").addEventListener("click", toggleCoach);
  $("#phrase-dock-toggle").addEventListener("click", () => {
    const button = $("#phrase-dock-toggle");
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    $("#call-phrase-list").hidden = expanded;
  });

  $("#settings-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const saved = saveApiKey($("#api-key-input").value);
    saveCallPreferences();
    renderKeyState();
    showToast(saved ? "设置已保存到当前浏览器。" : "浏览器阻止了本地存储，请检查 Safari 隐私设置。");
    if (saved) void loadTopic();
  });
  $("#toggle-key").addEventListener("click", () => {
    const input = $("#api-key-input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    $("#toggle-key").setAttribute("aria-label", show ? "隐藏 API Key" : "显示 API Key");
  });
  $("#clear-key").addEventListener("click", () => {
    if (!state.clearKeyArmed) {
      state.clearKeyArmed = true;
      $("#clear-key").textContent = "再点一次确认清除";
      window.setTimeout(() => { state.clearKeyArmed = false; $("#clear-key").textContent = "清除 Key"; }, 4000);
      return;
    }
    saveApiKey("");
    $("#api-key-input").value = "";
    state.clearKeyArmed = false;
    $("#clear-key").textContent = "清除 Key";
    $("#connection-result").hidden = true;
    renderKeyState();
    void loadTopic();
    showToast("API Key 已从当前浏览器清除。 ");
  });
  $("#test-connection").addEventListener("click", handleConnectionTest);
  $("#model-select").addEventListener("change", saveCallPreferences);
  $("#voice-select").addEventListener("change", saveCallPreferences);
  $("#recording-toggle").addEventListener("change", saveCallPreferences);
  $("#preview-voice").addEventListener("click", previewCoachVoice);
  $("#clear-learning-data").addEventListener("click", () => {
    if (!state.clearDataArmed) {
      state.clearDataArmed = true;
      $("#clear-learning-data").textContent = "再点一次，确认永久清除";
      window.setTimeout(() => {
        state.clearDataArmed = false;
        $("#clear-learning-data").innerHTML = `${icon("trash")}清除全部学习记录`;
      }, 5000);
      return;
    }
    const cleared = clearLearningData();
    state.clearDataArmed = false;
    $("#clear-learning-data").innerHTML = `${icon("trash")}清除全部学习记录`;
    showToast(cleared ? "通话、改写收藏与录音已从本机清除。" : "清除失败，请检查浏览器存储权限。");
  });

  $$("[data-review-tab]").forEach((button) => button.addEventListener("click", () => {
    state.reviewTab = button.dataset.reviewTab;
    renderReview();
  }));
  $("#review-content").addEventListener("click", (event) => {
    const expand = event.target.closest("[data-expand-session]");
    if (expand) {
      const id = expand.dataset.expandSession;
      if (state.expandedSessions.has(id)) state.expandedSessions.delete(id); else state.expandedSessions.add(id);
      renderReview();
    }
    const remove = event.target.closest("[data-delete-session]");
    if (remove) {
      if (remove.dataset.armed !== "true") {
        remove.dataset.armed = "true";
        remove.textContent = "再点一次确认删除";
        return;
      }
      if (deleteSession(remove.dataset.deleteSession)) {
        state.expandedSessions.delete(remove.dataset.deleteSession);
        renderReview();
        showToast("这条复盘已删除。 ");
      }
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.call && state.audioEngine?.context?.state === "suspended") {
      showToast("返回通话后，点一下麦克风按钮即可恢复音频。 ");
    }
  });
  window.addEventListener("pagehide", () => {
    void stopVoicePreview();
    state.liveClient?.close();
    state.audioEngine?.stream?.getTracks().forEach((track) => track.stop());
  });
}

async function init() {
  renderDate();
  renderPreferenceControls();
  renderSettingsOptions();
  renderKeyState();
  bindEvents();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    const register = () => navigator.serviceWorker.register("./sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
  await loadTopic();
}

void init();
