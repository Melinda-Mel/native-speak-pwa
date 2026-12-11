import {
  clearLearningData,
  deleteCustomPersona,
  deleteSession,
  getActivePersonaId,
  getApiKey,
  getCachedPhraseImage,
  getCustomPersonas,
  getDailyTopic,
  getFavorites,
  getPreferences,
  getSessions,
  getZhipuApiKey,
  importApiKeys,
  isFavorite,
  isKeyVerified,
  markKeyVerified,
  saveActivePersonaId,
  saveApiKey,
  savePreferences,
  saveSession,
  saveZhipuApiKey,
  toggleFavorite,
  updateCustomPersona,
  upsertCustomPersona,
} from "./store.js";
import {
  assignPhraseIllustrations,
  DIFFICULTIES,
  getPhraseIllustration,
  getTopic,
  PHRASE_ILLUSTRATIONS,
  SCENARIOS,
  testConnection,
} from "./topic-service.js";
import { buildCoachOpeningInstruction, GeminiLiveClient, LIVE_MODELS, VOICES } from "./gemini-live.js";
import { AudioEngine, base64ToFloat32 } from "./audio-engine.js";
import { generatePersonaImages, generatePhraseSceneImage, queuePhraseSceneImages, testImageConnection } from "./image-service.js";
import { analyzeUserTurnForRecast, extractCoachExpressions } from "./coach-copilot.js";
import { createDictationView } from "./dictation-view.js";
import {
  createCustomPersona,
  CUSTOM_PERSONA_LIMIT,
  DEFAULT_PERSONA_ID,
  findPersona,
  hexToRgb,
  personaAvatar,
  personaBackground,
  personaInitials,
  PRESET_PERSONAS,
  validatePersonaDraft,
} from "./personas.js";
import {
  CARD_TYPE_COACH_GEM,
  cardType,
  countLearningCards,
  isDuplicateCard,
  normalizeCardText,
  renderLearningCard,
  shouldStickToBottom,
  textsAreSimilar,
} from "./learning-cards.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(text) {
  const normalized = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

function parseSetupPayload(hash = window.location.hash) {
  const match = /^#setup=([A-Za-z0-9_-]+)$/.exec(String(hash || ""));
  if (!match) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(match[1]));
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}

function importKeysFromSetupHash() {
  const payload = parseSetupPayload();
  if (!payload) return null;
  const geminiKey = typeof payload.g === "string" ? payload.g.trim() : "";
  const zhipuKey = typeof payload.z === "string" ? payload.z.trim() : "";
  const applied = importApiKeys({ geminiKey, zhipuKey });
  try {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch {
    window.location.hash = "";
  }
  if (!applied.geminiSaved && !applied.zhipuSaved) {
    showToast("同步链接里没有可用的 Key，请在设置页手动填写。", 6000);
    return null;
  }
  showToast("已自动载入并保存本机密钥，已就绪，可直接开始。", 6000);
  return { ...applied, hasGemini: Boolean(geminiKey), hasZhipu: Boolean(zhipuKey) };
}

function buildSetupLink() {
  const payload = {};
  const geminiKey = getApiKey();
  const zhipuKey = getZhipuApiKey();
  if (geminiKey) payload.g = geminiKey;
  if (zhipuKey) payload.z = zhipuKey;
  if (!payload.g && !payload.z) return "";
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return `${base}#setup=${base64UrlEncode(JSON.stringify(payload))}`;
}

const NOVELTY_VOICES = new Set([
  "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Eddy", "Flo", "Fred",
  "Good News", "Grandma", "Grandpa", "Jester", "Junior", "Kathy", "Organ", "Ralph", "Reed", "Rocko",
  "Sandy", "Shelley", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
].map((name) => name.toLowerCase()));
const NATURAL_VOICE = /Natural|Online|Enhanced|Premium|Samantha|Alex|Daniel|Google US English|Aria|Jenny/i;
const PHRASE_STOP_WORDS = new Set([
  "a", "an", "the", "i", "im", "you", "youre", "we", "they", "he", "she", "it", "its", "is", "am", "are",
  "was", "were", "be", "been", "being", "to", "of", "in", "on", "at", "for", "with", "and", "or", "but", "so",
  "that", "thats", "this", "these", "those", "there", "here", "as", "from", "my", "your", "our", "me", "us",
  "them", "just", "really", "very", "do", "does", "did", "have", "has", "had", "can", "could", "would", "should",
  "will", "shall", "than", "then", "too", "about", "into", "not", "no", "yes",
]);
const voicePreviewGreeting = () => {
  const persona = currentPersona();
  return `Hi, I'm ${persona.name}, your English coach. It's really nice to meet you.`;
};

const state = {
  preferences: getPreferences(),
  topic: getDailyTopic(),
  customPersonas: getCustomPersonas(),
  activePersonaId: getActivePersonaId() || DEFAULT_PERSONA_ID,
  personaImageTasks: new Set(),
  personaDeleteArmed: "",
  personaDeleteTimer: null,
  personaDialogReturnFocus: null,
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
  clearZhipuKeyArmed: false,
  phraseImageQueue: null,
  phraseImageTargets: new Map(),
  dictationView: null,
  lightboxPhraseId: null,
  lightboxReturnFocus: null,
};

function showToast(message, duration = 4200) {
  const toast = $("#toast");
  window.clearTimeout(state.toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  state.toastTimer = window.setTimeout(() => { toast.hidden = true; }, duration);
}

function syncHomeCta() {
  const cta = $(".home-cta-wrap");
  if (cta) cta.hidden = Boolean(state.call) || !$("#call-view").hidden || state.view !== "home";
}

function showView(view) {
  if (state.call && !$("#call-view").hidden) return;
  if (view !== "settings" && state.voicePreview) void stopVoicePreview();
  if (view !== "dictation") state.dictationView?.stop();
  state.view = view;
  for (const name of ["home", "dictation", "review", "settings"]) $(`#view-${name}`).hidden = name !== view;
  $$(".bottom-tab").forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  syncHomeCta();
  if (view === "review") renderReview();
  if (view === "settings") fillSettings();
  if (view === "dictation") state.dictationView?.refresh();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function currentPersona() {
  return findPersona(state.activePersonaId, state.customPersonas);
}

function applyPersonaTheme(persona = currentPersona()) {
  const accent = persona?.accent || PRESET_PERSONAS[0].accent;
  const root = document.documentElement;
  root.style.setProperty("--persona-accent", accent);
  root.style.setProperty("--persona-accent-rgb", hexToRgb(accent));
}

function applyCallPersona(persona = currentPersona()) {
  applyPersonaTheme(persona);
  const name = persona?.name || "Cadence";
  const scene = $("#call-scene-image");
  const avatar = $("#call-avatar-image");
  const initial = $("#call-avatar-initial");
  if (scene) {
    const background = personaBackground(persona);
    delete scene.dataset.fallback;
    if (scene.getAttribute("src") !== background) scene.src = background;
  }
  if (avatar) {
    const src = personaAvatar(persona);
    if (src) {
      avatar.src = src;
      avatar.hidden = false;
      avatar.alt = `${name} 的 3D 头像`;
      if (initial) initial.hidden = true;
    } else {
      avatar.hidden = true;
      if (initial) {
        initial.textContent = personaInitials(name);
        initial.hidden = false;
      }
    }
  }
  const coachName = $("#call-coach-name");
  const coachTagline = $("#call-coach-tagline");
  if (coachName) coachName.textContent = name;
  if (coachTagline) coachTagline.textContent = persona?.tagline || persona?.label || "你的英语教练";
  const callAvatar = $("#call-avatar");
  if (callAvatar) {
    callAvatar.setAttribute("role", "img");
    callAvatar.setAttribute("aria-label", `${name} 的动态 3D 头像`);
  }
}

function personaAvatarMarkup(persona) {
  const source = personaAvatar(persona);
  const initial = escapeHTML(personaInitials(persona.name));
  const image = source
    ? `<img src="${escapeHTML(source)}" alt="" loading="lazy" decoding="async">`
    : "";
  return `<span class="persona-avatar"><span class="persona-initial" aria-hidden="true">${initial}</span>${image}</span>`;
}

function personaChipTemplate(persona) {
  const active = persona.id === state.activePersonaId;
  const generating = state.personaImageTasks.has(persona.id);
  const accent = persona.accent || "#D96B43";
  const label = persona.label || "自定义教练";
  const remove = persona.preset ? "" : `
    <button class="persona-delete" type="button" data-delete-persona="${escapeHTML(persona.id)}" aria-label="删除自定义教练 ${escapeHTML(persona.name)}" title="删除自定义教练">${icon("close")}</button>`;
  return `
    <div class="persona-item${active ? " active" : ""}${persona.preset ? "" : " custom"}${generating ? " is-generating" : ""}" style="--persona-accent:${escapeHTML(accent)};--persona-accent-rgb:${hexToRgb(accent)}">
      <button class="persona-select" type="button" data-persona-select="${escapeHTML(persona.id)}" aria-pressed="${active}" aria-label="选择教练 ${escapeHTML(persona.name)}，${escapeHTML(label)}">
        ${personaAvatarMarkup(persona)}
        <span class="persona-copy"><strong>${escapeHTML(persona.name)}</strong><small>${escapeHTML(label)}</small></span>
        ${generating ? '<span class="persona-generating" aria-hidden="true"></span>' : ""}
      </button>
      ${remove}
    </div>
  `;
}

function renderPersonaSwitcher() {
  const track = $("#persona-track");
  if (!track) return;
  track.innerHTML = [...PRESET_PERSONAS, ...state.customPersonas].map(personaChipTemplate).join("");
}

function scrollActivePersonaIntoView() {
  const rail = $("#persona-track");
  const active = $(".persona-item.active");
  if (!rail || !active) return;
  const left = active.offsetLeft;
  if (left < rail.scrollLeft || left + active.offsetWidth > rail.scrollLeft + rail.clientWidth) {
    rail.scrollTo({ left: Math.max(0, left - 12), behavior: "auto" });
  }
}

function selectPersona(personaId, { applyVoice = true, announce = false } = {}) {
  const persona = findPersona(personaId, state.customPersonas);
  if (!persona) return;
  state.activePersonaId = persona.id;
  saveActivePersonaId(persona.id);
  if (applyVoice && persona.voice && state.preferences.voice !== persona.voice) {
    state.preferences = { ...state.preferences, voice: persona.voice };
    savePreferences(state.preferences);
  }
  const voiceSelect = $("#voice-select");
  if (voiceSelect) voiceSelect.value = state.preferences.voice;
  updatePersonaVoiceNote();
  applyPersonaTheme(persona);
  applyCallPersona(persona);
  renderPersonaSwitcher();
  scrollActivePersonaIntoView();
  window.requestAnimationFrame(scrollActivePersonaIntoView);
  if (state.view === "settings") fillSettings();
  if (announce) showToast(`${persona.name} 已就位 · ${persona.tagline || persona.label}`);
}

function renderPersonaVoiceOptions() {
  const select = $("#persona-voice");
  if (select) select.innerHTML = VOICES.map((voice) => `<option value="${voice}">${voice}</option>`).join("");
}

function personaImageNoteText() {
  return getZhipuApiKey()
    ? "已检测到智谱 Key：创建后会串行生成 3D 头像和专属场景，稍等片刻即可。"
    : "还没有智谱 Key：先用精致 3D 渐变徽章和默认暖色咖啡馆场景，不影响使用。";
}

function openPersonaDialog() {
  const dialog = $("#persona-dialog");
  if (!dialog) return;
  state.personaDialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const form = $("#persona-form");
  form?.reset();
  renderPersonaVoiceOptions();
  const voice = $("#persona-voice");
  if (voice) voice.value = currentPersona().voice || "Aoede";
  const note = $("#persona-image-note");
  if (note) note.textContent = personaImageNoteText();
  dialog.hidden = false;
  document.body.classList.add("persona-dialog-open");
  window.setTimeout(() => $("#persona-name")?.focus(), 40);
}

function closePersonaDialog() {
  const dialog = $("#persona-dialog");
  if (!dialog || dialog.hidden) return;
  dialog.hidden = true;
  document.body.classList.remove("persona-dialog-open");
  state.personaDialogReturnFocus?.focus?.();
  state.personaDialogReturnFocus = null;
}

function resetPersonaDeleteArm() {
  state.personaDeleteArmed = "";
  $$("[data-delete-persona]").forEach((button) => {
    delete button.dataset.armed;
    button.title = "删除自定义教练";
    const persona = state.customPersonas.find((item) => item.id === button.dataset.deletePersona);
    if (persona) button.setAttribute("aria-label", `删除自定义教练 ${persona.name}`);
  });
}

function handleDeletePersona(button) {
  const personaId = button.dataset.deletePersona;
  const persona = state.customPersonas.find((item) => item.id === personaId);
  if (!persona) return;
  if (state.personaDeleteArmed !== personaId) {
    state.personaDeleteArmed = personaId;
    button.dataset.armed = "true";
    button.title = "再点一次删除";
    button.setAttribute("aria-label", `再点一次删除自定义教练 ${persona.name}`);
    showToast(`再点一次删除按钮，删除「${persona.name}」。`);
    window.clearTimeout(state.personaDeleteTimer);
    state.personaDeleteTimer = window.setTimeout(resetPersonaDeleteArm, 3200);
    return;
  }
  window.clearTimeout(state.personaDeleteTimer);
  resetPersonaDeleteArm();
  if (!deleteCustomPersona(personaId)) {
    showToast("删除失败，请检查浏览器存储权限。");
    return;
  }
  state.customPersonas = getCustomPersonas();
  if (state.activePersonaId === personaId) selectPersona(DEFAULT_PERSONA_ID, { announce: false });
  else renderPersonaSwitcher();
  showToast(`已删除「${persona.name}」。`);
}

function syncPersonaImage(personaId, patch) {
  const updated = updateCustomPersona(personaId, patch);
  if (!updated) return;
  state.customPersonas = getCustomPersonas();
  if (state.activePersonaId === personaId) applyCallPersona(updated);
  renderPersonaSwitcher();
}

async function generateCustomPersonaArtwork(persona) {
  const apiKey = getZhipuApiKey();
  if (!apiKey || state.personaImageTasks.has(persona.id)) return;
  state.personaImageTasks.add(persona.id);
  renderPersonaSwitcher();
  try {
    await generatePersonaImages({
      apiKey,
      persona,
      onAvatar: (avatar) => syncPersonaImage(persona.id, { avatar }),
      onScene: (background) => syncPersonaImage(persona.id, { background }),
    });
    if (state.customPersonas.some((item) => item.id === persona.id)) {
      showToast(`${persona.name} 的专属 3D 头像与场景已生成。`, 5200);
    }
  } catch (error) {
    if (state.customPersonas.some((item) => item.id === persona.id)) {
      showToast(error?.message ? `${error.message} 已先用渐变徽章与默认场景。` : "专属 3D 形象生成失败，已先用渐变徽章与默认场景。", 6500);
    }
  } finally {
    state.personaImageTasks.delete(persona.id);
    renderPersonaSwitcher();
    applyCallPersona(currentPersona());
  }
}

function handlePersonaSubmit(event) {
  event.preventDefault();
  if (state.customPersonas.length >= CUSTOM_PERSONA_LIMIT) {
    showToast(`最多保存 ${CUSTOM_PERSONA_LIMIT} 位自定义教练，先删掉一位再创建吧。`, 5500);
    return;
  }
  const validated = validatePersonaDraft({
    name: $("#persona-name")?.value,
    persona: $("#persona-persona")?.value,
    voice: $("#persona-voice")?.value,
  });
  if (!validated.ok) {
    showToast(validated.error, 4800);
    return;
  }
  const persona = createCustomPersona({ id: `custom-${uid()}`, ...validated.value });
  const saved = upsertCustomPersona(persona);
  if (!saved) {
    showToast("自定义教练保存失败，请检查浏览器存储权限。");
    return;
  }
  state.customPersonas = getCustomPersonas();
  selectPersona(saved.id, { announce: false });
  closePersonaDialog();
  const hasKey = Boolean(getZhipuApiKey());
  showToast(hasKey
    ? `${saved.name} 已登上今日教练席，正在串行生成专属 3D 形象…`
    : `${saved.name} 已登上今日教练席，先用渐变徽章与默认咖啡馆场景。`, 6000);
  if (hasKey) void generateCustomPersonaArtwork(saved);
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

function connectionStatusText(kind) {
  const hasKey = kind === "gemini" ? Boolean(getApiKey()) : Boolean(getZhipuApiKey());
  if (!hasKey) return "";
  const verified = isKeyVerified(kind);
  if (kind === "gemini") {
    return verified
      ? "已连接 · 本机已验证，可直接开始实时通话。"
      : "已就绪 · Key 已保存在本机，可直接开始实时通话；测试连接仅用于排障。";
  }
  return verified
    ? "已连接 · 本机已验证，自动生图可直接使用。"
    : "已就绪 · Key 已保存在本机，自动生图可直接使用；测试连接仅用于排障。";
}

function renderConnectionStatus() {
  const geminiKey = getApiKey();
  const zhipuKey = getZhipuApiKey();
  const geminiResult = $("#connection-result");
  if (geminiResult) {
    const text = connectionStatusText("gemini");
    geminiResult.classList.remove("ready", "success", "error");
    if (text) {
      geminiResult.textContent = text;
      geminiResult.classList.add(isKeyVerified("gemini") ? "success" : "ready");
      geminiResult.hidden = false;
    } else {
      geminiResult.textContent = "";
      geminiResult.hidden = true;
    }
  }
  const zhipuResult = $("#zhipu-result");
  if (zhipuResult) {
    const text = connectionStatusText("zhipu");
    zhipuResult.classList.remove("ready", "success", "error");
    if (text) {
      zhipuResult.textContent = text;
      zhipuResult.classList.add(isKeyVerified("zhipu") ? "success" : "ready");
      zhipuResult.hidden = false;
    } else {
      zhipuResult.textContent = "";
      zhipuResult.hidden = true;
    }
  }
  const homeStatus = $("#home-key-status");
  const homeText = $("#home-key-status-text");
  if (!homeStatus || !homeText) return;
  if (!geminiKey && !zhipuKey) {
    homeStatus.hidden = true;
    return;
  }
  const pieces = [];
  if (geminiKey) pieces.push(isKeyVerified("gemini") ? "Gemini 已连接" : "Gemini 已就绪");
  if (zhipuKey) pieces.push(isKeyVerified("zhipu") ? "智谱生图已连接" : "智谱生图已就绪");
  homeText.textContent = `${pieces.join(" · ")}${geminiKey ? " · 可直接开始实时通话" : " · 自动生图可用"}`;
  homeStatus.classList.toggle("is-verified", isKeyVerified("gemini") || isKeyVerified("zhipu"));
  homeStatus.hidden = false;
}

function renderKeyState() {
  $("#key-banner").hidden = Boolean(getApiKey());
  renderConnectionStatus();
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

function phraseFallbackIllustration(phrase, index) {
  return getPhraseIllustration(phrase.sceneId) || PHRASE_ILLUSTRATIONS[index % PHRASE_ILLUSTRATIONS.length];
}

function phraseVisualControl(index, hasZhipuKey) {
  if (hasZhipuKey) {
    return `<button class="phrase-regen" type="button" data-regenerate-phrase="${index}" aria-label="换一帧：重新生成第 ${index + 1} 句的专属画面">${icon("refresh")}<span>换一帧</span></button>`;
  }
  return `<button class="phrase-image-guide" type="button" data-view="settings" aria-label="去设置智谱 Key，为第 ${index + 1} 句生成专属画面">${icon("key")}<span>填 Key · 生图</span></button>`;
}

function setPhraseImageNote(phraseId, message) {
  const target = state.phraseImageTargets.get(phraseId);
  if (!target?.note) return;
  target.note.textContent = message;
  target.note.hidden = !message;
}

function setPhraseImageLoading(phraseId, loading, message = "定格中…") {
  const target = state.phraseImageTargets.get(phraseId);
  if (!target) return;
  target.loading.hidden = !loading;
  if (target.loadingLabel) target.loadingLabel.textContent = message;
  if (target.regen) target.regen.disabled = loading;
  if (loading) setPhraseImageNote(phraseId, "");
}

function refreshLightboxImage(phraseId) {
  if (state.lightboxPhraseId !== phraseId) return;
  const target = state.phraseImageTargets.get(phraseId);
  if (!target) return;
  const image = $("#phrase-lightbox-image");
  if (!image) return;
  image.src = target.img.src;
  image.alt = target.img.alt;
}

function setPhraseImageReady(phraseId, url) {
  const target = state.phraseImageTargets.get(phraseId);
  if (!target) return;
  target.loading.hidden = true;
  if (target.regen) target.regen.disabled = false;
  setPhraseImageNote(phraseId, "");
  target.img.dataset.generated = "true";
  target.img.src = url;
  target.img.alt = `${target.phrase.meaningZh} 的情境画面`;
  target.img.classList.remove("scene-fade");
  void target.img.offsetWidth;
  target.img.classList.add("scene-fade", "scene-ready");
  refreshLightboxImage(phraseId);
}

function setPhraseImageError(phraseId, error) {
  const target = state.phraseImageTargets.get(phraseId);
  if (!target) return;
  target.loading.hidden = true;
  if (target.regen) target.regen.disabled = false;
  const message = error?.code === "auth" || error?.code === "missing_key"
    ? "智谱 Key 无效，请到设置检查"
    : error?.code === "rate_limit"
      ? "生图额度暂时用尽，稍后可换一帧"
      : "AI 画面暂不可用，已保留内置插画";
  setPhraseImageNote(phraseId, message);
}

function openPhraseLightbox(index) {
  const phrase = state.topic?.phrases[index];
  if (!phrase) return;
  const box = $("#phrase-lightbox");
  const image = $("#phrase-lightbox-image");
  const target = state.phraseImageTargets.get(phrase.id);
  const fallback = phraseFallbackIllustration(phrase, index);
  state.lightboxPhraseId = phrase.id;
  state.lightboxReturnFocus = document.activeElement;
  box.dataset.phraseIndex = String(index);
  image.src = target?.img?.src || fallback.src;
  image.alt = target?.img?.alt || fallback.alt;
  $("#phrase-lightbox-en").textContent = phrase.english;
  $("#phrase-lightbox-meaning").textContent = phrase.meaningZh;
  box.hidden = false;
  document.body.classList.add("lightbox-open");
  $("#close-lightbox").focus({ preventScroll: true });
}

function closePhraseLightbox() {
  const box = $("#phrase-lightbox");
  if (!box || box.hidden) return;
  box.hidden = true;
  box.removeAttribute("data-phrase-index");
  state.lightboxPhraseId = null;
  document.body.classList.remove("lightbox-open");
  state.lightboxReturnFocus?.focus?.({ preventScroll: true });
  state.lightboxReturnFocus = null;
}

function startPhraseImageQueue(topic) {
  state.phraseImageQueue?.cancel();
  state.phraseImageQueue = null;
  const apiKey = getZhipuApiKey();
  if (!apiKey || !topic?.phrases?.length) return;
  const pending = topic.phrases.filter((phrase) => !getCachedPhraseImage(phrase.english));
  if (!pending.length) return;
  let authAnnounced = false;
  state.phraseImageQueue = queuePhraseSceneImages({
    apiKey,
    phrases: pending,
    scenario: topic.scenario || state.preferences.scenario,
    onImageStart: (phraseId) => setPhraseImageLoading(phraseId, true),
    onImageReady: (phraseId, url) => setPhraseImageReady(phraseId, url),
    onImageError: (phraseId, error) => {
      setPhraseImageError(phraseId, error);
      if (authAnnounced) return;
      if (error?.code === "auth" || error?.code === "missing_key" || error?.code === "rate_limit") {
        authAnnounced = true;
        state.phraseImageQueue?.cancel();
        showToast(error.message, 7000);
      }
    },
  });
}

function renderTopic() {
  const topic = state.topic;
  if (!topic) return;
  if (!$("#phrase-lightbox").hidden) closePhraseLightbox();
  state.phraseImageQueue?.cancel();
  state.phraseImageQueue = null;
  state.phraseImageTargets = new Map();
  topic.phrases = assignPhraseIllustrations(topic.phrases, topic.scenario || state.preferences.scenario);
  const difficulty = DIFFICULTIES.find((item) => item.value === state.preferences.difficulty)?.label || state.preferences.difficulty;
  const scenario = SCENARIOS.find((item) => item.value === state.preferences.scenario)?.label || state.preferences.scenario;
  $("#topic-source").textContent = topic.source === "gemini" ? "Gemini 为你生成" : "Cadence 内置题库";
  $("#topic-source").style.color = topic.source === "gemini" ? "var(--sage)" : "var(--muted)";
  $("#topic-title").textContent = topic.topicTitle;
  $("#topic-meta").textContent = `${scenario} · ${difficulty}`;
  $("#topic-prompt").textContent = topic.topicPrompt;
  $("#coach-opening").textContent = topic.coachOpening;
  $("#phrase-count").textContent = `${topic.phrases.length} 句`;
  const hasZhipuKey = Boolean(getZhipuApiKey());
  $("#phrase-list").innerHTML = topic.phrases.map((phrase, index) => {
    const illustration = phraseFallbackIllustration(phrase, index);
    const cachedImage = getCachedPhraseImage(phrase.english);
    const imageSrc = cachedImage || illustration.src;
    const imageAlt = cachedImage ? `${phrase.meaningZh} 的情境画面` : illustration.alt;
    return `
    <article class="phrase-card" data-phrase-card="${index}">
      <div class="phrase-row">
        <button class="phrase-frame" type="button" data-open-phrase-frame="${index}" aria-label="放大第 ${index + 1} 句的电影画面">
          <img class="phrase-scene${cachedImage ? " scene-ready" : ""}" data-phrase-image="${index}" src="${escapeHTML(imageSrc)}" data-fallback-src="${escapeHTML(illustration.src)}" data-generated="${cachedImage ? "true" : "false"}" alt="${escapeHTML(imageAlt)}" width="384" height="256" loading="lazy" decoding="async">
          <span class="phrase-loading" data-phrase-loading="${index}" hidden>
            <span class="phrase-loading-beam" aria-hidden="true"></span>
            <span data-loading-label>定格中…</span>
          </span>
        </button>
        <div class="phrase-content">
          <div class="phrase-topline">
            <span class="phrase-number">${String(index + 1).padStart(2, "0")}</span>
            ${phraseVisualControl(index, hasZhipuKey)}
          </div>
          <p class="phrase-english">${escapeHTML(phrase.english)}</p>
          <p class="phrase-meaning">${escapeHTML(phrase.meaningZh)}</p>
          <div class="phrase-actions">
            <button class="phrase-action phrase-listen" type="button" data-listen-phrase="${index}" aria-label="听教练朗读：${escapeHTML(phrase.english)}">${icon("play")}<span>朗读</span></button>
            <button class="phrase-action phrase-toggle" type="button" aria-expanded="false" aria-controls="phrase-detail-${index}" data-phrase-toggle="${index}"><span>展开</span>${icon("chevron")}</button>
          </div>
          <p class="phrase-image-note" data-phrase-note="${index}" hidden></p>
        </div>
      </div>
      <div id="phrase-detail-${index}" class="phrase-detail" hidden>
        <p class="phrase-nuance"><span>地道在哪</span>${escapeHTML(phrase.nuanceTip)}</p>
        <p class="phrase-example"><span>Example</span>${escapeHTML(phrase.example)}</p>
      </div>
    </article>
  `;
  }).join("");
  state.phraseImageTargets = new Map(topic.phrases.map((phrase, index) => {
    const card = document.querySelector(`[data-phrase-card="${index}"]`);
    if (!card) return null;
    const target = {
      phrase,
      index,
      card,
      img: card.querySelector(".phrase-scene"),
      loading: card.querySelector(".phrase-loading"),
      loadingLabel: card.querySelector("[data-loading-label]"),
      note: card.querySelector("[data-phrase-note]"),
      regen: card.querySelector(".phrase-regen"),
    };
    target.img.addEventListener("error", () => {
      if (target.img.dataset.generated !== "true") return;
      target.img.dataset.generated = "false";
      target.img.src = target.img.dataset.fallbackSrc;
      target.img.alt = phraseFallbackIllustration(phrase, index).alt;
      setPhraseImageNote(phrase.id, "AI 画面加载失败，已先用内置插画");
      refreshLightboxImage(phrase.id);
    });
    return [phrase.id, target];
  }).filter(Boolean));
  startPhraseImageQueue(topic);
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
    $$(".listen-phrase.playing, .phrase-listen.playing, .phrase-lightbox-listen.playing, #preview-voice.playing, .recast-listen-button.playing").forEach((item) => item.classList.remove("playing"));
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
  if (!button) return;
  button.disabled = disabled;
  button.innerHTML = `${icon("play")}${label}`;
}

const COACH_VOICE_CACHE_LIMIT = 40;
const coachVoiceAudioCache = new Map();
const COACH_VOICE_INSTRUCTION = "Read the English sentence in the user's message aloud exactly as written, in a warm, natural native-speaker tone. Never greet, ask a question, translate, explain, comment, or add any extra words. Speak that one sentence only, then finish the turn.";

function cacheCoachVoiceAudio(cacheKey, samples) {
  if (!samples?.length) return;
  coachVoiceAudioCache.delete(cacheKey);
  coachVoiceAudioCache.set(cacheKey, samples);
  while (coachVoiceAudioCache.size > COACH_VOICE_CACHE_LIMIT) {
    coachVoiceAudioCache.delete(coachVoiceAudioCache.keys().next().value);
  }
}

function mergeCoachVoiceChunks(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function createCoachVoiceContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  let context;
  try {
    context = new AudioContextClass({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  return { context, resumePromise: context.resume().catch(() => {}) };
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
  if (preview.context?.state !== "closed") {
    try { await preview.context.close(); } catch { }
  }
  if (preview.button) preview.button.classList.remove("playing");
  if (isCurrent && preview.isSettingsPreview) setVoicePreviewButton("试听教练音色");
}

function playCoachVoiceSamples(preview, samples, { lead = 0.04 } = {}) {
  if (!samples.length || state.voicePreview !== preview || preview.context.state === "closed") return;
  try {
    const buffer = preview.context.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);
    const source = preview.context.createBufferSource();
    source.buffer = buffer;
    source.connect(preview.context.destination);
    const now = preview.context.currentTime;
    const startAt = preview.nextPlayTime > now ? preview.nextPlayTime : now + lead;
    preview.nextPlayTime = startAt + buffer.duration;
    preview.receivedAudio = true;
    preview.sources.add(source);
    source.addEventListener("ended", () => {
      preview.sources.delete(source);
      try { source.disconnect(); } catch { }
      if (preview.turnComplete && !preview.sources.size) void stopVoicePreview(preview);
    }, { once: true });
    source.start(startAt);
  } catch {
    showToast("教练语音播放失败，请重试。");
    void stopVoicePreview(preview);
  }
}

async function fallbackToSystemVoice(preview, text, button) {
  if (state.voicePreview !== preview) return;
  await stopVoicePreview(preview);
  speakEnglish(text, button);
}

async function speakWithCoachVoice(text, button, { apiKey, model, voice, isSettingsPreview = false } = {}) {
  const phrase = String(text || "").trim();
  if (!phrase) return;
  const resolvedApiKey = String(apiKey || $("#api-key-input")?.value.trim() || getApiKey() || "").trim();
  const resolvedModel = model || state.preferences.model;
  const resolvedVoice = voice || state.preferences.voice;
  if (state.voicePreview) await stopVoicePreview();
  window.speechSynthesis?.cancel();
  const cacheKey = `${resolvedModel}::${resolvedVoice}::${phrase}`;
  const cached = coachVoiceAudioCache.get(cacheKey);
  const useSystemVoice = () => speakEnglish(phrase, button);
  if (!cached && (!resolvedApiKey || state.call)) {
    if (isSettingsPreview && !resolvedApiKey) showToast("填入 API Key 可试听真实教练音色，当前使用自然系统语音。");
    useSystemVoice();
    return;
  }
  const audioSetup = createCoachVoiceContext();
  if (!audioSetup) {
    if (isSettingsPreview) showToast("当前浏览器无法播放教练音色，请使用最新版 Safari。");
    useSystemVoice();
    return;
  }
  const preview = {
    context: audioSetup.context,
    resumePromise: audioSetup.resumePromise,
    live: null,
    sources: new Set(),
    nextPlayTime: 0,
    turnComplete: false,
    receivedAudio: false,
    connected: false,
    stopping: false,
    timeout: null,
    button: button || null,
    isSettingsPreview,
    chunks: [],
    cacheKey,
  };
  state.voicePreview = preview;
  button?.classList.add("playing");
  if (isSettingsPreview) setVoicePreviewButton("正在连接教练音色…", true);
  await preview.resumePromise;
  if (state.voicePreview !== preview) return;
  if (cached) {
    preview.turnComplete = true;
    if (isSettingsPreview) setVoicePreviewButton("正在播放教练音色…", true);
    playCoachVoiceSamples(preview, cached, { lead: 0 });
    if (!preview.sources.size) void stopVoicePreview(preview);
    return;
  }
  preview.timeout = window.setTimeout(() => {
    if (state.voicePreview !== preview) return;
    showToast("教练语音响应超时，已切换系统语音。");
    void fallbackToSystemVoice(preview, phrase, button);
  }, 20000);
  const live = new GeminiLiveClient(resolvedApiKey, {
    onReady: () => {
      if (state.voicePreview !== preview) return;
      preview.connected = true;
      if (isSettingsPreview) setVoicePreviewButton("正在播放教练音色…", true);
      preview.live?.sendClientContent(`Read this English sentence aloud exactly as written, word for word, and add nothing else: ${JSON.stringify(phrase)}`);
    },
    onAudio: (audio) => {
      if (state.voicePreview !== preview) return;
      let samples;
      try {
        samples = base64ToFloat32(audio);
      } catch {
        return;
      }
      if (!samples.length) return;
      preview.chunks.push(samples);
      playCoachVoiceSamples(preview, samples);
    },
    onTurnComplete: () => {
      if (state.voicePreview !== preview) return;
      window.clearTimeout(preview.timeout);
      preview.turnComplete = true;
      preview.live?.close();
      if (preview.chunks.length) cacheCoachVoiceAudio(preview.cacheKey, mergeCoachVoiceChunks(preview.chunks));
      if (!preview.receivedAudio) {
        showToast("教练没有返回音频，已切换系统语音。");
        void fallbackToSystemVoice(preview, phrase, button);
        return;
      }
      if (!preview.sources.size) void stopVoicePreview(preview);
    },
    onError: (error) => {
      if (preview.connected && state.voicePreview === preview) showToast(error.message);
    },
    onClose: ({ manual }) => {
      if (!manual && state.voicePreview === preview && !preview.turnComplete) {
        showToast("教练语音连接中断，已切换系统语音。");
        void fallbackToSystemVoice(preview, phrase, button);
      }
    },
  });
  preview.live = live;
  try {
    await Promise.all([
      preview.resumePromise,
      live.connect({
        model: resolvedModel,
        voice: resolvedVoice,
        topic: state.topic,
        preferences: state.preferences,
        systemInstruction: COACH_VOICE_INSTRUCTION,
      }),
    ]);
  } catch (error) {
    if (state.voicePreview !== preview) return;
    showToast(error.message || "教练语音连接失败，已切换系统语音。");
    await fallbackToSystemVoice(preview, phrase, button);
  }
}

function previewCoachVoice() {
  void speakWithCoachVoice(voicePreviewGreeting(), $("#preview-voice"), {
    apiKey: $("#api-key-input").value.trim() || getApiKey(),
    model: $("#model-select").value,
    voice: $("#voice-select").value,
    isSettingsPreview: true,
  });
}

function fillSettings() {
  $("#api-key-input").value = getApiKey();
  $("#zhipu-key-input").value = getZhipuApiKey();
  $("#model-select").value = state.preferences.model;
  $("#voice-select").value = state.preferences.voice;
  $("#recording-toggle").checked = state.preferences.saveRecording;
  updatePersonaVoiceNote();
  renderConnectionStatus();
}

function updatePersonaVoiceNote() {
  const persona = currentPersona();
  const note = $("#persona-voice-note");
  if (note) note.textContent = `${persona.name} 推荐 ${persona.voice}；切换教练会自动同步，也可以在这里自由覆盖。`;
}

function renderSettingsOptions() {
  $("#model-select").innerHTML = LIVE_MODELS.map((model) => `<option value="${model.value}">${model.label}</option>`).join("");
  $("#voice-select").innerHTML = VOICES.map((voice) => `<option value="${voice}">${voice}</option>`).join("");
  renderPersonaVoiceOptions();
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
  updatePersonaVoiceNote();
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

function recastTemplate(card, sessionId, topicTitle, dark = false) {
  return renderLearningCard(card, {
    context: dark ? "live" : "review",
    sessionId,
    topicTitle,
    favorite: isFavorite(card.id),
    icon,
  });
}

function transcriptTemplate(transcript, coachName = "Cadence") {
  if (!transcript?.length) return "";
  return `<div class="transcript-log"><h3>对话片段</h3>${transcript.slice(-16).map((turn) => `
    <p class="transcript-turn ${turn.role === "user" ? "from-user" : "from-coach"}"><strong>${turn.role === "user" ? "你" : escapeHTML(coachName)}</strong><span>${escapeHTML(turn.text)}</span></p>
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
    `).join("") : emptyState("star", "留住那句“我也想这样说”。", "通话中或复盘时点亮星标，地道改写与教练金句就会收进这里。", "");
    return;
  }

  if (!sessions.length) {
    $("#review-content").innerHTML = emptyState("book", "第一段对话，值得期待。", "结束一次实时通话后，话题、地道改写、教练金句与录音会自动收进这里。", '<button class="secondary-button" type="button" data-view="home">去今日话题</button>');
    return;
  }

  $("#review-content").innerHTML = sessions.map((session) => {
    const expanded = state.expandedSessions.has(session.id);
    const counts = countLearningCards(session.recasts);
    return `
      <article class="session-item" data-session="${session.id}">
        <div class="session-summary">
          <div>
            <p class="session-date">${formatSessionDate(session.endedAt)}</p>
            <h2>${escapeHTML(session.topicTitle)}</h2>
            <p class="session-stats">${formatDuration(session.duration)} · ${counts.recasts} 条改写${counts.gems ? ` · ${counts.gems} 句教练金句` : ""} · ${session.usedPhraseIds?.length || 0} 句预习命中${session.audioData ? " · 可回听" : ""}</p>
          </div>
          <button class="session-expand" type="button" data-expand-session="${session.id}" aria-expanded="${expanded}" aria-label="${expanded ? "收起" : "展开"}本次复盘">${icon("chevron")}</button>
        </div>
        <div class="session-detail" ${expanded ? "" : "hidden"}>
          ${session.audioData ? `<div class="session-audio"><strong>回听这次对话</strong><p>录音只保存在当前浏览器。</p><audio controls preload="none" data-session-audio="${session.id}"></audio></div>` : '<p class="field-note">本次没有保存录音，文字复盘仍可查看。</p>'}
          ${transcriptTemplate(session.transcript, session.personaName || "Cadence")}
          <div class="recast-review-list">
            ${session.recasts?.length ? session.recasts.map((card) => recastTemplate(card, session.id, session.topicTitle)).join("") : '<p class="field-note">这次没有产生改写或金句卡。下次继续自然表达就好。</p>'}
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

function findRecast(recastId) {
  let recast = state.call?.recasts.find((item) => item.id === recastId);
  if (!recast) {
    for (const session of getSessions()) {
      recast = session.recasts?.find((item) => item.id === recastId);
      if (recast) break;
    }
  }
  return recast || getFavorites().find((item) => item.id === recastId);
}

function handleFavorite(recastId, sessionId, topicTitle) {
  const recast = findRecast(recastId);
  if (!recast) return;
  const actionLabel = cardType(recast) === CARD_TYPE_COACH_GEM ? "这句金句" : "这条改写";
  toggleFavorite(recast, sessionId, topicTitle);
  $$(`[data-favorite="${CSS.escape(recastId)}"]`).forEach((button) => {
    const active = isFavorite(recastId);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", `${active ? "取消收藏" : "收藏"}${actionLabel}`);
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
  $("#call-topic").textContent = state.topic?.topicTitle || "今日话题";
  $("#orb-caption").textContent = "正在接通你的教练…";
  hideNewContentCue();
  $("#recast-list").innerHTML = '<p class="recast-empty">对话与地道改写会在这里出现。<br>现在，只管说你想说的。</p>';
  $("#call-view").classList.remove("connected");
  $("#call-view").dataset.speechState = "idle";
  $("#phrase-hit-hint").hidden = true;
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
  syncHomeCta();
  startVoiceHalo();
  call.timer = window.setInterval(() => {
    $("#call-timer").textContent = formatDuration((Date.now() - call.startedAt) / 1000);
  }, 1000);
}

function setCallStatus(status, caption) {
  if (!state.call) return;
  $("#call-status").textContent = status;
  if (caption) $("#orb-caption").textContent = caption;
}

function feedIsNearBottom(feed = $("#recast-list")) {
  if (!feed) return true;
  return shouldStickToBottom({
    scrollTop: feed.scrollTop,
    scrollHeight: feed.scrollHeight,
    clientHeight: feed.clientHeight,
  });
}

function showNewContentCue() {
  const cue = $("#new-content-cue");
  if (cue) cue.hidden = false;
}

function hideNewContentCue() {
  const cue = $("#new-content-cue");
  if (cue) cue.hidden = true;
}

// New bubbles and cards only pull the feed down while the reader is already
// near the bottom. When they have scrolled up to study a card, nothing moves
// and the "↓ 有新内容" pill offers a way back.
function scrollLiveFeed(smooth = false, { announce = false, force = false } = {}) {
  const call = state.call;
  if (!call) return;
  const feed = $("#recast-list");
  if (!force && call.feedAway) {
    if (announce) showNewContentCue();
    return;
  }
  hideNewContentCue();
  if (call.scrollFrame) cancelAnimationFrame(call.scrollFrame);
  call.scrollFrame = requestAnimationFrame(() => {
    call.scrollFrame = null;
    if (!force && call.feedAway) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    feed.scrollTo({ top: feed.scrollHeight, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
  });
}

function removeListeningBubble() {
  const call = state.call;
  if (!call?.listeningBubble) return;
  call.listeningBubble.remove();
  call.listeningBubble = null;
}

function showListeningBubble() {
  const call = state.call;
  if (!call || call.ending || call.userBuffer || call.listeningBubble) return;
  $("#recast-list .recast-empty")?.remove();
  const message = document.createElement("article");
  message.className = "feed-message from-user listening-bubble streaming";
  message.innerHTML = '<span class="feed-role">你</span><p class="feed-bubble">正在听你说…</p>';
  $("#recast-list").append(message);
  call.listeningBubble = message;
  scrollLiveFeed(true, { announce: true });
}

function normalizeTranscriptWhitespace(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function lastTranscriptTurn(call, role) {
  for (let index = call.transcript.length - 1; index >= 0; index -= 1) {
    const turn = call.transcript[index];
    if (turn.role === role) return turn;
  }
  return null;
}

function appendTranscript(role, text) {
  const call = state.call;
  if (!call || !text) return;
  const bufferKey = role === "user" ? "userBuffer" : "coachBuffer";
  const incoming = text.trim();
  const accumulated = call[bufferKey].trim();
  const hasActiveMessage = Boolean(call.activeMessages[role]);
  if (!hasActiveMessage) {
    const lastTurn = lastTranscriptTurn(call, role);
    if (lastTurn) {
      const lastText = normalizeTranscriptWhitespace(lastTurn.text);
      const normalizedIncoming = normalizeTranscriptWhitespace(incoming);
      if (lastText === normalizedIncoming) return;
      if (normalizedIncoming.length >= 12 && lastText.includes(normalizedIncoming)) return;
    }
  } else if (accumulated) {
    if (incoming.length >= 12 && (accumulated === incoming || accumulated.endsWith(incoming))) return;
  }
  if (role === "user") {
    removeListeningBubble();
    call.lastInputAt = Date.now();
  }
  if (hasActiveMessage && accumulated && incoming.includes(accumulated)) {
    call[bufferKey] = incoming;
  } else {
    call[bufferKey] += text;
  }
  if (role === "user") matchPreviewPhrases(call.userBuffer);
  let message = call.activeMessages[role];
  let createdMessage = false;
  if (!message) {
    $("#recast-list .recast-empty")?.remove();
    message = document.createElement("article");
    message.className = `feed-message from-${role}`;
    message.innerHTML = `<span class="feed-role">${role === "user" ? "你" : escapeHTML(call.personaName || "Cadence")}</span><p class="feed-bubble"></p>`;
    $("#recast-list").append(message);
    call.activeMessages[role] = message;
    createdMessage = true;
  }
  message.classList.add("streaming");
  message.querySelector(".feed-bubble").textContent = call[bufferKey];
  scrollLiveFeed(false, { announce: createdMessage });
}

function finalizeTranscript() {
  const call = state.call;
  if (!call) return;
  const finalized = [];
  for (const role of ["user", "coach"]) {
    const bufferKey = role === "user" ? "userBuffer" : "coachBuffer";
    const text = call[bufferKey].trim();
    if (role === "user" && text) matchPreviewPhrases(text);
    const lastTurn = text ? lastTranscriptTurn(call, role) : null;
    const duplicate = Boolean(lastTurn) && normalizeTranscriptWhitespace(lastTurn.text) === normalizeTranscriptWhitespace(text);
    if (text && !duplicate) {
      call.transcript.push({ role, text });
      finalized.push({ role, text });
      const message = call.activeMessages[role];
      if (message) {
        message.querySelector(".feed-bubble").textContent = text;
        message.classList.remove("streaming");
        message.classList.add("finalized");
      }
    } else if (duplicate) {
      call.activeMessages[role]?.remove();
    }
    call.activeMessages[role] = null;
    call[bufferKey] = "";
  }
  for (const turn of finalized) {
    if (turn.role === "user") scheduleUserTurnReview(call, turn.text);
    else scheduleCoachTurnGem(call, turn.text);
  }
  removeListeningBubble();
  scrollLiveFeed(true);
}

function normalizePhraseText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z])['’]([a-z])/g, "$1$2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function previewPhraseScore(transcript, phrase) {
  const spoken = normalizePhraseText(transcript);
  const target = normalizePhraseText(phrase.english);
  if (!spoken || !target) return 0;
  if (spoken.includes(target)) return 1;
  const spokenWords = new Set(spoken.split(" "));
  const coreWords = [...new Set(target.split(" ").filter((word) => word && !PHRASE_STOP_WORDS.has(word)))];
  if (!coreWords.length) return 0;
  const hits = coreWords.filter((word) => spokenWords.has(word)).length;
  return hits / coreWords.length;
}

function matchesPreviewPhrase(transcript, phrase) {
  return previewPhraseScore(transcript, phrase) >= 0.65;
}

function markPhraseUsed(phrase) {
  const call = state.call;
  if (!call || !phrase || call.usedPhraseIds.has(phrase.id)) return false;
  call.usedPhraseIds.add(phrase.id);
  const capsule = $(`#call-${phrase.id}`);
  capsule?.classList.add("used");
  const count = $("#used-phrase-count");
  count.textContent = `${call.usedPhraseIds.size} / ${state.topic.phrases.length} 已用上`;
  count.classList.remove("pulse");
  void count.offsetWidth;
  count.classList.add("pulse");
  count.onanimationend = () => count.classList.remove("pulse");
  const hint = $("#phrase-hit-hint");
  hint.hidden = true;
  void hint.offsetWidth;
  hint.hidden = false;
  window.clearTimeout(call.phraseHintTimer);
  call.phraseHintTimer = window.setTimeout(() => { hint.hidden = true; }, 1650);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  capsule?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest", inline: "center" });
  return true;
}

function matchPreviewPhrases(transcript) {
  if (!state.call || !transcript.trim()) return;
  for (const phrase of state.topic.phrases) {
    if (!state.call.usedPhraseIds.has(phrase.id) && matchesPreviewPhrase(transcript, phrase)) markPhraseUsed(phrase);
  }
}

function resolveToolPhrase(args) {
  const phrases = state.topic.phrases;
  const rawId = String(args.phrase_id || "");
  const exact = phrases.find((phrase) => phrase.id === rawId);
  if (exact) return exact;
  const normalizedId = normalizePhraseText(rawId);
  const slug = normalizedId.replace(/\s+/g, "_");
  const textual = phrases.find((phrase) => {
    const english = normalizePhraseText(phrase.english);
    return english === normalizedId || english.replace(/\s+/g, "_") === slug ||
      (normalizedId.length >= 6 && (english.includes(normalizedId) || normalizedId.includes(english)));
  });
  if (textual) return textual;
  const howUsed = String(args.how_user_used_it || "");
  let best = null;
  let bestScore = 0.65;
  for (const phrase of phrases) {
    const score = Math.max(previewPhraseScore(rawId, phrase), previewPhraseScore(howUsed, phrase));
    if (score >= bestScore) {
      best = phrase;
      bestScore = score;
    }
  }
  return best;
}

function handleToolCall(call) {
  const active = state.call;
  if (!active || !call?.name) return;
  const args = call.args || {};
  if (call.name === "log_recast") {
    if (!args.user_said || !args.native_way || !args.tip_zh) return;
    const recast = {
      id: uid(),
      type: "recast",
      source: "live",
      user_said: String(args.user_said),
      native_way: String(args.native_way),
      tip_zh: String(args.tip_zh),
      category: String(args.category || "地道表达"),
      createdAt: new Date().toISOString(),
    };
    active.liveRecastTexts.push(recast.user_said);
    if (isDuplicateCard(active.recasts, recast)) return;
    active.recasts.push(recast);
    $("#recast-list .recast-empty")?.remove();
    $("#recast-list").insertAdjacentHTML("beforeend", recastTemplate(recast, active.id, state.topic.topicTitle, true));
    scrollLiveFeed(true, { announce: true });
  }
  if (call.name === "mark_phrase_used") {
    const phrase = resolveToolPhrase(args);
    if (phrase) markPhraseUsed(phrase);
  }
}

const COPILOT_REVIEW_DELAY_MS = 1200;
const COACH_GEM_COOLDOWN_MS = 8000;
const COPILOT_FLUSH_TIMEOUT_MS = 2800;

function countEnglishWords(text) {
  return String(text || "").trim().split(/\s+/).filter((word) => /[a-z0-9]/i.test(word)).length;
}

function hasLiveRecastForTurn(call, userText) {
  return call.liveRecastTexts.some((said) => textsAreSimilar(said, userText));
}

function appendLearningCard(call, card) {
  if (state.call !== call) return;
  call.recasts.push(card);
  $("#recast-list .recast-empty")?.remove();
  $("#recast-list").insertAdjacentHTML("beforeend", recastTemplate(card, call.id, state.topic.topicTitle, true));
  scrollLiveFeed(true, { announce: true });
}

function trackCopilotTask(call, task) {
  call.copilotTasks.add(task);
  task.catch(() => {}).finally(() => call.copilotTasks.delete(task));
}

function scheduleUserTurnReview(call, text) {
  const apiKey = getApiKey();
  if (!apiKey || countEnglishWords(text) < 4) return;
  const run = () => {
    window.clearTimeout(timer);
    call.userReviewTimers.delete(timer);
    if (state.call !== call) return;
    if (hasLiveRecastForTurn(call, text)) return;
    trackCopilotTask(call, reviewUserTurnWithCopilot(call, text, apiKey));
  };
  const timer = window.setTimeout(run, COPILOT_REVIEW_DELAY_MS);
  call.userReviewTimers.set(timer, run);
}

async function reviewUserTurnWithCopilot(call, text, apiKey) {
  const existingRecasts = call.recasts
    .filter((card) => cardType(card) !== CARD_TYPE_COACH_GEM)
    .map((card) => card.native_way)
    .slice(-12);
  const result = await analyzeUserTurnForRecast({
    apiKey,
    userText: text,
    difficulty: state.preferences.difficulty,
    topicTitle: state.topic?.topicTitle || "",
    existingRecasts,
  });
  if (state.call !== call || !result.needsRecast) return;
  if (hasLiveRecastForTurn(call, text)) return;
  const card = {
    id: uid(),
    type: "recast",
    source: "copilot",
    user_said: result.user_said || text,
    native_way: result.native_way,
    tip_zh: result.tip_zh,
    category: result.category || "地道表达",
    createdAt: new Date().toISOString(),
  };
  if (isDuplicateCard(call.recasts, card)) return;
  if (normalizeCardText(card.native_way) === normalizeCardText(card.user_said)) return;
  appendLearningCard(call, card);
}

function scheduleCoachTurnGem(call, text) {
  const apiKey = getApiKey();
  if (!apiKey || countEnglishWords(text) < 6) return;
  const existingPhrases = [
    ...(state.topic?.phrases || []).map((phrase) => phrase.english),
    ...call.recasts.filter((card) => cardType(card) === CARD_TYPE_COACH_GEM).map((card) => card.native_way),
  ].filter(Boolean);
  trackCopilotTask(call, extractCoachGemForTurn(call, text, apiKey, existingPhrases));
}

async function extractCoachGemForTurn(call, text, apiKey, existingPhrases) {
  const result = await extractCoachExpressions({
    apiKey,
    coachText: text,
    difficulty: state.preferences.difficulty,
    existingPhrases,
  });
  if (state.call !== call || !result.hasGem) return;
  if (!normalizeCardText(text).includes(normalizeCardText(result.expression))) return;
  if (Date.now() - call.lastGemAt < COACH_GEM_COOLDOWN_MS) return;
  const card = {
    id: uid(),
    type: CARD_TYPE_COACH_GEM,
    source: "copilot",
    native_way: result.expression,
    meaning_zh: result.meaning_zh,
    tip_zh: result.tip_zh,
    example_from_coach: result.example_from_coach,
    category: result.category || "教练金句",
    createdAt: new Date().toISOString(),
  };
  if (isDuplicateCard(call.recasts, card)) return;
  call.lastGemAt = Date.now();
  appendLearningCard(call, card);
}

async function flushCopilot(call, timeout = COPILOT_FLUSH_TIMEOUT_MS) {
  for (const [timer, run] of [...call.userReviewTimers]) {
    window.clearTimeout(timer);
    call.userReviewTimers.delete(timer);
    run();
  }
  if (!call.copilotTasks.size) return;
  const pending = [...call.copilotTasks];
  let timer = null;
  await Promise.race([
    Promise.allSettled(pending),
    new Promise((resolve) => { timer = window.setTimeout(resolve, timeout); }),
  ]);
  window.clearTimeout(timer);
}

async function startCall() {
  if (state.call || state.topicLoading || !state.topic) return;
  if (!getApiKey()) {
    showView("settings");
    showToast("先粘贴并保存 Gemini API Key，就能开始实时通话。", 5500);
    window.setTimeout(() => $("#api-key-input").focus(), 250);
    return;
  }

  const persona = currentPersona();
  applyCallPersona(persona);
  state.call = {
    id: uid(),
    personaId: persona.id,
    personaName: persona.name,
    startedAt: Date.now(),
    recasts: [],
    liveRecastTexts: [],
    userReviewTimers: new Map(),
    copilotTasks: new Set(),
    lastGemAt: 0,
    usedPhraseIds: new Set(),
    transcript: [],
    userBuffer: "",
    coachBuffer: "",
    activeMessages: { user: null, coach: null },
    listeningBubble: null,
    lastMicActivity: 0,
    lastInputAt: 0,
    orbMode: "idle",
    scrollFrame: null,
    feedAway: false,
    phraseHintTimer: null,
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
      live.sendClientContent(buildCoachOpeningInstruction(state.topic, persona));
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
        persona,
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
  window.clearTimeout(call.phraseHintTimer);
  if (call.scrollFrame) cancelAnimationFrame(call.scrollFrame);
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
    await flushCopilot(call);
    const audioData = await blobToDataURL(recording);
    const record = {
      id: call.id,
      personaId: call.personaId,
      personaName: call.personaName,
      topicTitle: state.topic.topicTitle,
      difficulty: state.preferences.difficulty,
      scenario: state.preferences.scenario,
      startedAt: new Date(call.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      duration: Math.max(1, Math.round((Date.now() - call.startedAt) / 1000)),
      // One array holds both card kinds; older records without a type read as "recast".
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

  for (const timer of call.userReviewTimers.keys()) window.clearTimeout(timer);
  call.userReviewTimers.clear();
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

function startVoiceHalo() {
  const view = $("#call-view");
  const avatar = $("#call-avatar");
  const rings = avatar ? [...avatar.querySelectorAll(".avatar-rings i")] : [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let energy = 0;
  let lastReducedFrame = 0;

  const draw = (time) => {
    const call = state.call;
    if (!call) return;
    state.orbFrame = requestAnimationFrame(draw);
    if (reducedMotion && time - lastReducedFrame < 120) return;
    lastReducedFrame = time;
    const engine = state.audioEngine;
    const levels = engine?.getLevels() || { input: 0, output: 0 };
    const coachPlaying = Boolean(engine?.playbackSources.size) && levels.input < 0.03;
    const coachActive = levels.output > 0.012 || coachPlaying;
    const userActive = !coachActive && (levels.input > 0.014 || Date.now() - call.lastInputAt < 650);
    const mode = coachActive ? "coach" : userActive ? "user" : "idle";
    if (call.connected && !call.ending && levels.input > 0.018 && !coachActive) {
      call.lastMicActivity = time;
      if (!call.userBuffer) showListeningBubble();
    } else if (call.listeningBubble && time - call.lastMicActivity > 900) {
      removeListeningBubble();
    }
    const activeLevel = mode === "coach" ? levels.output : mode === "user" ? levels.input : Math.max(levels.input, levels.output);
    const target = Math.min(1, activeLevel * 5.2);
    energy += (target - energy) * (target > energy ? 0.22 : 0.075);
    if (reducedMotion) energy = 0;
    if (call.orbMode !== mode) {
      call.orbMode = mode;
      view.dataset.speechState = mode;
      const name = call.personaName || "教练";
      avatar?.setAttribute("aria-label", mode === "user"
        ? `${name} 正在听你说话，声波轻柔展开`
        : mode === "coach"
          ? `${name} 正在说话，光环随声音扩散`
          : `${name} 的 3D 头像，静谧倾听`);
    }
    if (call.connected && !call.ending) {
      $("#orb-caption").textContent = mode === "user" ? "你在说 · 我跟着你的声音" : mode === "coach" ? "教练在说 · 随时可以打断" : "静谧倾听 · 慢慢来";
    }
    const spread = mode === "coach" ? 0.1 : mode === "user" ? 0.08 : 0.035;
    const idlePulse = mode === "idle" && !reducedMotion ? (Math.sin(time * 0.0012) * 0.5 + 0.5) * 0.025 : 0;
    rings.forEach((ring, index) => {
      const scale = 1 + idlePulse + energy * spread * (index + 1);
      ring.style.transform = `scale(${scale.toFixed(3)})`;
      ring.style.opacity = String(Math.min(0.9, 0.18 + energy * (mode === "coach" ? 0.48 : 0.3) + index * 0.04));
    });
    if (avatar) {
      avatar.style.setProperty("--avatar-scale", (1 + energy * (mode === "coach" ? 0.035 : 0.02)).toFixed(3));
      avatar.style.setProperty("--voice-energy", energy.toFixed(3));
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
  const testKey = $("#api-key-input").value.trim() || getApiKey();
  button.disabled = true;
  button.textContent = "正在连接…";
  result.hidden = true;
  const response = await testConnection(testKey);
  button.disabled = false;
  button.textContent = "测试连接";
  if (response.ok && testKey) {
    if (saveApiKey(testKey)) {
      markKeyVerified("gemini");
      $("#api-key-input").value = getApiKey();
      renderKeyState();
      void loadTopic({ force: true });
    } else {
      result.textContent = "连接成功，但浏览器阻止保存 Key，请检查隐私设置后重试。";
      result.className = "connection-result error";
      result.hidden = false;
    }
    return;
  }
  result.textContent = response.message;
  result.className = `connection-result ${response.ok ? "success" : "error"}`;
  result.hidden = false;
}

async function handleZhipuConnectionTest() {
  const button = $("#test-zhipu");
  const result = $("#zhipu-result");
  const apiKey = $("#zhipu-key-input").value.trim() || getZhipuApiKey();
  if (!apiKey) {
    result.textContent = "请先粘贴智谱 API Key，再测试生图连接。";
    result.className = "connection-result error";
    result.hidden = false;
    return;
  }
  button.disabled = true;
  button.textContent = "正在生成测试画面…";
  result.hidden = true;
  const response = await testImageConnection(apiKey);
  button.disabled = false;
  button.textContent = "测试生图连接";
  if (response.ok && apiKey) {
    if (saveZhipuApiKey(apiKey)) {
      markKeyVerified("zhipu");
      $("#zhipu-key-input").value = getZhipuApiKey();
      renderKeyState();
      if (state.topic) renderTopic();
    } else {
      result.textContent = "连接成功，但浏览器阻止保存 Key，请检查隐私设置后重试。";
      result.className = "connection-result error";
      result.hidden = false;
    }
    return;
  }
  result.textContent = response.message;
  result.className = `connection-result ${response.ok ? "success" : "error"}`;
  result.hidden = false;
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const personaButton = event.target.closest("[data-persona-select]");
    if (personaButton) {
      selectPersona(personaButton.dataset.personaSelect, { announce: true });
      return;
    }
    const personaDelete = event.target.closest("[data-delete-persona]");
    if (personaDelete) {
      handleDeletePersona(personaDelete);
      return;
    }
    if (event.target.closest("[data-close-persona-dialog]")) {
      closePersonaDialog();
      return;
    }
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) showView(viewButton.dataset.view);
    const favorite = event.target.closest("[data-favorite]");
    if (favorite) handleFavorite(favorite.dataset.favorite, favorite.dataset.sessionId, favorite.dataset.topicTitle);
    const listen = event.target.closest("[data-listen-recast]");
    if (listen) {
      const recast = findRecast(listen.dataset.listenRecast);
      if (recast) void speakWithCoachVoice(recast.native_way, listen);
    }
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
  $("#phrase-list").addEventListener("click", async (event) => {
    const frame = event.target.closest("[data-open-phrase-frame]");
    if (frame) {
      openPhraseLightbox(Number(frame.dataset.openPhraseFrame));
      return;
    }
    const toggle = event.target.closest("[data-phrase-toggle]");
    if (toggle) {
      const index = toggle.dataset.phraseToggle;
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      const label = toggle.querySelector("span");
      if (label) label.textContent = expanded ? "展开" : "收起";
      const detail = $(`#phrase-detail-${index}`);
      if (detail) detail.hidden = expanded;
      return;
    }
    const regen = event.target.closest("[data-regenerate-phrase]");
    if (regen) {
      const index = Number(regen.dataset.regeneratePhrase);
      const phrase = state.topic?.phrases[index];
      const apiKey = getZhipuApiKey();
      if (!phrase) return;
      if (!apiKey) {
        showToast("请先在设置中填入智谱 CogView API Key。");
        showView("settings");
        return;
      }
      setPhraseImageLoading(phrase.id, true, "换帧中…");
      try {
        const url = await generatePhraseSceneImage({
          apiKey,
          phrase,
          scenario: state.topic.scenario || state.preferences.scenario,
          force: true,
        });
        setPhraseImageReady(phrase.id, url);
      } catch (error) {
        setPhraseImageError(phrase.id, error);
        showToast(error.message || "换一帧失败，请稍后再试。", 6000);
      }
      return;
    }
    const listen = event.target.closest("[data-listen-phrase]");
    if (listen) {
      const phrase = state.topic.phrases[Number(listen.dataset.listenPhrase)];
      if (phrase) void speakWithCoachVoice(phrase.english, listen);
    }
  });
  $("#phrase-lightbox").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-lightbox]")) closePhraseLightbox();
  });
  $("#phrase-lightbox-listen").addEventListener("click", () => {
    const index = Number($("#phrase-lightbox").dataset.phraseIndex);
    const phrase = state.topic?.phrases[index];
    if (phrase) void speakWithCoachVoice(phrase.english, $("#phrase-lightbox-listen"));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$("#persona-dialog").hidden) closePersonaDialog();
    else if (!$("#phrase-lightbox").hidden) closePhraseLightbox();
  });
  $("#copy-setup-link").addEventListener("click", async () => {
    const link = buildSetupLink();
    const result = $("#setup-result");
    if (!link) {
      result.textContent = "还没有保存 Key。请先保存 Gemini 或智谱 Key，再复制同步链接。";
      result.className = "connection-result error";
      result.hidden = false;
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      copied = false;
    }
    if (!copied) {
      const field = document.createElement("textarea");
      field.value = link;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      try { copied = document.execCommand("copy"); } catch { copied = false; }
      field.remove();
    }
    result.textContent = copied
      ? "同步链接已复制。链接含密钥，只发给你自己的设备。"
      : "复制失败，请检查浏览器剪贴板权限后重试。";
    result.className = `connection-result ${copied ? "success" : "error"}`;
    result.hidden = false;
    showToast(copied ? "一键同步链接已复制。" : "复制失败，请检查剪贴板权限。", 5000);
  });
  $("#add-persona").addEventListener("click", openPersonaDialog);
  $("#persona-form").addEventListener("submit", handlePersonaSubmit);
  $("#persona-track").addEventListener("error", (event) => {
    if (event.target instanceof HTMLImageElement) event.target.hidden = true;
  }, true);
  $("#call-avatar-image").addEventListener("error", () => {
    const image = $("#call-avatar-image");
    const initial = $("#call-avatar-initial");
    image.hidden = true;
    if (initial) {
      initial.textContent = personaInitials(currentPersona().name);
      initial.hidden = false;
    }
  });
  $("#call-scene-image").addEventListener("error", () => {
    const scene = $("#call-scene-image");
    if (scene.dataset.fallback === "true") return;
    scene.dataset.fallback = "true";
    scene.src = personaBackground(PRESET_PERSONAS[0]);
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
  $("#new-content-cue").addEventListener("click", () => {
    if (state.call) state.call.feedAway = false;
    scrollLiveFeed(true, { force: true });
  });
  $("#recast-list").addEventListener("scroll", () => {
    const feed = $("#recast-list");
    const nearBottom = feedIsNearBottom(feed);
    if (state.call) state.call.feedAway = !nearBottom;
    if (nearBottom) hideNewContentCue();
  }, { passive: true });

  $("#settings-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const geminiSaved = saveApiKey($("#api-key-input").value);
    const zhipuSaved = saveZhipuApiKey($("#zhipu-key-input").value);
    saveCallPreferences();
    renderKeyState();
    showToast(geminiSaved && zhipuSaved ? "设置已保存到当前浏览器。" : "浏览器阻止了本地存储，请检查 Safari 隐私设置。");
    if (geminiSaved) void loadTopic();
    else if (zhipuSaved && state.topic) renderTopic();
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
  $("#toggle-zhipu-key").addEventListener("click", () => {
    const input = $("#zhipu-key-input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    $("#toggle-zhipu-key").setAttribute("aria-label", show ? "隐藏智谱 API Key" : "显示智谱 API Key");
  });
  $("#save-zhipu-key").addEventListener("click", () => {
    const saved = saveZhipuApiKey($("#zhipu-key-input").value);
    renderKeyState();
    showToast(saved ? "智谱生图 Key 已保存到当前浏览器，可直接使用。" : "浏览器阻止了本地存储，请检查隐私设置。");
    if (saved && state.topic) renderTopic();
  });
  $("#clear-zhipu-key").addEventListener("click", () => {
    if (!state.clearZhipuKeyArmed) {
      state.clearZhipuKeyArmed = true;
      $("#clear-zhipu-key").textContent = "再点一次确认清除";
      window.setTimeout(() => {
        state.clearZhipuKeyArmed = false;
        $("#clear-zhipu-key").textContent = "清除 Key";
      }, 4000);
      return;
    }
    saveZhipuApiKey("");
    $("#zhipu-key-input").value = "";
    state.clearZhipuKeyArmed = false;
    $("#clear-zhipu-key").textContent = "清除 Key";
    renderKeyState();
    if (state.topic) renderTopic();
    showToast("智谱生图 Key 已从当前浏览器清除。");
  });
  $("#test-zhipu").addEventListener("click", handleZhipuConnectionTest);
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
    state.phraseImageQueue?.cancel();
    state.dictationView?.destroy();
  });
}

async function init() {
  const imported = importKeysFromSetupHash();
  renderDate();
  renderPreferenceControls();
  renderSettingsOptions();
  state.activePersonaId = currentPersona().id;
  saveActivePersonaId(state.activePersonaId);
  renderPersonaSwitcher();
  applyPersonaTheme();
  applyCallPersona();
  state.dictationView = createDictationView({ mount: $("#dictation-mount"), showToast });
  renderKeyState();
  bindEvents();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    const register = () => navigator.serviceWorker.register("./sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
  await loadTopic({ force: Boolean(imported?.hasGemini) });
}

void init();
