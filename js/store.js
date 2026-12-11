import { cardType } from "./learning-cards.js";
import { CUSTOM_PERSONA_LIMIT, normalizeCustomPersona } from "./personas.js";

const KEYS = {
  apiKey: "cadence_gemini_api_key",
  zhipuApiKey: "cadence_zhipu_api_key",
  preferences: "cadence_preferences",
  dailyTopic: "cadence_daily_topic",
  sessions: "cadence_sessions",
  favorites: "cadence_favorites",
  phraseImages: "cadence_phrase_images_v1",
  activePersonaId: "cadence_active_persona_id",
  customPersonas: "cadence_custom_personas_v1",
  geminiVerified: "cadence_gemini_verified_v1",
  zhipuVerified: "cadence_zhipu_verified_v1",
  dictationProgress: "cadence_dictation_progress_v1",
  dictationDrafts: "cadence_dictation_drafts_v1",
};

const VERIFICATION_KEYS = {
  gemini: "geminiVerified",
  zhipu: "zhipuVerified",
};

// Older records stored plain recasts without a type; normalizing on read keeps
// them rendering as "地道改写" while new coach gems keep their own type.
export function normalizeLearningCard(card) {
  if (!card || typeof card !== "object") return card;
  return { ...card, type: cardType(card) };
}

function normalizeSession(session) {
  if (!session || typeof session !== "object") return session;
  return {
    ...session,
    recasts: Array.isArray(session.recasts) ? session.recasts.map(normalizeLearningCard) : [],
  };
}

export const PHRASE_IMAGE_CACHE_LIMIT = 60;
const PHRASE_IMAGE_CACHE_VERSION = 1;

export const DEFAULT_PREFERENCES = {
  difficulty: "B2",
  scenario: "daily",
  model: "models/gemini-4-live",
  voice: "Aoede",
  saveRecording: true,
};

function read(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function getApiKey() {
  try {
    return localStorage.getItem(KEYS.apiKey) || "";
  } catch {
    return "";
  }
}

export function saveApiKey(value) {
  try {
    const key = String(value || "").trim();
    const previous = localStorage.getItem(KEYS.apiKey) || "";
    if (key) localStorage.setItem(KEYS.apiKey, key);
    else localStorage.removeItem(KEYS.apiKey);
    if (previous !== key) clearKeyVerified("gemini");
    return true;
  } catch {
    return false;
  }
}

export function getZhipuApiKey() {
  try {
    return localStorage.getItem(KEYS.zhipuApiKey) || "";
  } catch {
    return "";
  }
}

export function saveZhipuApiKey(value) {
  try {
    const key = String(value || "").trim();
    const previous = localStorage.getItem(KEYS.zhipuApiKey) || "";
    if (key) localStorage.setItem(KEYS.zhipuApiKey, key);
    else localStorage.removeItem(KEYS.zhipuApiKey);
    if (previous !== key) clearKeyVerified("zhipu");
    return true;
  } catch {
    return false;
  }
}

export function isKeyVerified(kind) {
  const key = VERIFICATION_KEYS[kind];
  return key ? read(KEYS[key], false) === true : false;
}

export function markKeyVerified(kind) {
  const key = VERIFICATION_KEYS[kind];
  return key ? write(KEYS[key], true) : false;
}

export function clearKeyVerified(kind) {
  const key = VERIFICATION_KEYS[kind];
  if (!key) return false;
  try {
    localStorage.removeItem(KEYS[key]);
    return true;
  } catch {
    return false;
  }
}

export function importApiKeys({ geminiKey = "", zhipuKey = "" } = {}) {
  const geminiSaved = typeof geminiKey === "string" && geminiKey.trim() ? saveApiKey(geminiKey) : false;
  const zhipuSaved = typeof zhipuKey === "string" && zhipuKey.trim() ? saveZhipuApiKey(zhipuKey) : false;
  return { geminiSaved, zhipuSaved };
}

export function normalizePhraseImageKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function nextPhraseImageUsedAt(images) {
  let latest = 0;
  for (const entry of Object.values(images)) {
    const usedAt = typeof entry === "object" ? entry?.usedAt || 0 : 0;
    if (usedAt > latest) latest = usedAt;
  }
  return Math.max(Date.now(), latest + 1);
}

function readPhraseImageCache() {
  const saved = read(KEYS.phraseImages, null);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  if (saved.version !== PHRASE_IMAGE_CACHE_VERSION || typeof saved.images !== "object" || !saved.images) {
    return {};
  }
  return saved.images;
}

export function getCachedPhraseImage(phraseText) {
  const key = normalizePhraseImageKey(phraseText);
  if (!key) return "";
  const images = readPhraseImageCache();
  const entry = images[key];
  const url = typeof entry === "string" ? entry : entry?.url;
  if (typeof url !== "string" || !url) return "";
  if (typeof entry === "object" && entry) {
    const now = Date.now();
    if (!entry.usedAt || now - entry.usedAt > 30000) {
      images[key] = { ...entry, usedAt: nextPhraseImageUsedAt(images) };
      write(KEYS.phraseImages, { version: PHRASE_IMAGE_CACHE_VERSION, images });
    }
  }
  return url;
}

export function getCachedPhraseImageCount() {
  return Object.keys(readPhraseImageCache()).length;
}

export function saveCachedPhraseImage(phraseText, url) {
  const key = normalizePhraseImageKey(phraseText);
  if (!key || typeof url !== "string" || !url.trim()) return false;
  const images = readPhraseImageCache();
  images[key] = { url: url.trim(), usedAt: nextPhraseImageUsedAt(images) };
  const trimmed = Object.fromEntries(
    Object.entries(images)
      .sort((left, right) => (right[1]?.usedAt || 0) - (left[1]?.usedAt || 0))
      .slice(0, PHRASE_IMAGE_CACHE_LIMIT),
  );
  return write(KEYS.phraseImages, { version: PHRASE_IMAGE_CACHE_VERSION, images: trimmed });
}

export function clearPhraseImageCache() {
  try {
    localStorage.removeItem(KEYS.phraseImages);
    return true;
  } catch {
    return false;
  }
}

export function getPreferences() {
  const saved = read(KEYS.preferences, {});
  return { ...DEFAULT_PREFERENCES, ...(saved && typeof saved === "object" ? saved : {}) };
}

export function savePreferences(preferences) {
  return write(KEYS.preferences, { ...getPreferences(), ...preferences });
}

export function getActivePersonaId() {
  const saved = read(KEYS.activePersonaId, "");
  return typeof saved === "string" ? saved : "";
}

export function saveActivePersonaId(personaId) {
  return write(KEYS.activePersonaId, String(personaId || ""));
}

export function getCustomPersonas() {
  const saved = read(KEYS.customPersonas, []);
  return Array.isArray(saved) ? saved.map(normalizeCustomPersona).filter(Boolean) : [];
}

export function saveCustomPersonas(personas) {
  const normalized = (Array.isArray(personas) ? personas : []).map(normalizeCustomPersona).filter(Boolean).slice(0, CUSTOM_PERSONA_LIMIT);
  return write(KEYS.customPersonas, normalized);
}

export function upsertCustomPersona(persona) {
  const normalized = normalizeCustomPersona(persona);
  if (!normalized) return null;
  const personas = getCustomPersonas();
  const index = personas.findIndex((item) => item.id === normalized.id);
  if (index >= 0) personas[index] = normalized;
  else personas.unshift(normalized);
  return saveCustomPersonas(personas) ? normalized : null;
}

export function updateCustomPersona(personaId, patch = {}) {
  const personas = getCustomPersonas();
  const index = personas.findIndex((item) => item.id === personaId);
  if (index < 0) return null;
  const updated = normalizeCustomPersona({ ...personas[index], ...patch });
  if (!updated) return null;
  personas[index] = updated;
  return saveCustomPersonas(personas) ? updated : null;
}

export function deleteCustomPersona(personaId) {
  const personas = getCustomPersonas();
  const remaining = personas.filter((item) => item.id !== personaId);
  if (remaining.length === personas.length) return false;
  return saveCustomPersonas(remaining);
}

function normalizeDictationEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const id = String(entry.id || "").trim();
  const title = String(entry.title || "").trim().slice(0, 140);
  if (!id || !title) return null;
  return {
    id,
    title,
    topic: String(entry.topic || "").trim().slice(0, 24),
    topicLabel: String(entry.topicLabel || "").trim().slice(0, 32),
    difficulty: ["B1", "B2", "C1"].includes(entry.difficulty) ? entry.difficulty : "B2",
    accuracy: Math.max(0, Math.min(100, Math.round(Number(entry.accuracy) || 0))),
    sentenceCount: Math.max(0, Math.min(50, Math.round(Number(entry.sentenceCount) || 0))),
    source: String(entry.source || "offline").trim().slice(0, 16),
    completedAt: Number.isNaN(new Date(entry.completedAt).getTime())
      ? new Date().toISOString()
      : new Date(entry.completedAt).toISOString(),
  };
}

export function normalizeDictationProgress(progress) {
  const source = progress && typeof progress === "object" && !Array.isArray(progress) ? progress : {};
  const completed = (Array.isArray(source.completed) ? source.completed : [])
    .map(normalizeDictationEntry)
    .filter(Boolean)
    .slice(0, 50);
  return { version: 1, completed };
}

export function getDictationProgress() {
  return normalizeDictationProgress(read(KEYS.dictationProgress, { version: 1, completed: [] }));
}

export function saveDictationProgress(progress) {
  return write(KEYS.dictationProgress, normalizeDictationProgress(progress));
}

export function clearDictationProgress() {
  try {
    localStorage.removeItem(KEYS.dictationProgress);
    localStorage.removeItem(KEYS.dictationDrafts);
    return true;
  } catch {
    return false;
  }
}

const DICTATION_DRAFT_VERSION = 1;
const DICTATION_DRAFT_LIMIT = 40;

function normalizeDraftSentence(sentence) {
  if (!sentence || typeof sentence !== "object") return null;
  const text = String(sentence.text || "").trim();
  if (!text) return null;
  return {
    text,
    chunks: Array.isArray(sentence.chunks) ? sentence.chunks.map((chunk) => String(chunk || "").trim()).filter(Boolean).slice(0, 30) : [],
    zh: String(sentence.zh || "").trim().slice(0, 1200),
    listeningTrap: String(sentence.listeningTrap || "").trim().slice(0, 600),
    keyExpr: sentence.keyExpr && typeof sentence.keyExpr === "object"
      ? { phrase: String(sentence.keyExpr.phrase || "").trim().slice(0, 160), zh: String(sentence.keyExpr.zh || "").trim().slice(0, 240) }
      : { phrase: "", zh: "" },
  };
}

function normalizeDraftArticle(article) {
  if (!article || typeof article !== "object") return null;
  const sentences = (Array.isArray(article.sentences) ? article.sentences : []).map(normalizeDraftSentence).filter(Boolean).slice(0, 15);
  if (!sentences.length) return null;
  const fullSentences = (Array.isArray(article.fullSentences) ? article.fullSentences : sentences).map(normalizeDraftSentence).filter(Boolean).slice(0, 15);
  return {
    id: String(article.id || "").trim().slice(0, 180),
    title: String(article.title || "").trim().slice(0, 140),
    topic: String(article.topic || "").trim().slice(0, 24),
    topicLabel: String(article.topicLabel || "").trim().slice(0, 32),
    difficulty: ["B1", "B2", "C1"].includes(article.difficulty) ? article.difficulty : "B2",
    source: String(article.source || "offline").trim().slice(0, 16),
    sourceKind: String(article.sourceKind || "curated").trim().slice(0, 16),
    sourceLabel: String(article.sourceLabel || "来源：真实公开原文").trim().slice(0, 300),
    sourceUrl: String(article.sourceUrl || "").trim().slice(0, 500),
    speaker: String(article.speaker || "").trim().slice(0, 120),
    year: Number(article.year) || null,
    lengthMode: article.lengthMode === "short" ? "short" : "long",
    estMinutes: Number(article.estMinutes) || 0,
    sentences,
    fullSentences,
    fullSentenceCount: Math.max(sentences.length, Math.min(15, Math.round(Number(article.fullSentenceCount) || fullSentences.length))),
  };
}

function normalizeDraftResult(result) {
  if (!result || typeof result !== "object") return null;
  const tokens = (Array.isArray(result.tokens) ? result.tokens : []).slice(0, 400).map((token) => {
    const status = ["correct", "wrong", "missed"].includes(token?.status) ? token.status : "missed";
    const row = {
      word: String(token?.word || "").slice(0, 48),
      normalized: String(token?.normalized || "").slice(0, 48),
      status,
    };
    if (status === "wrong" && token?.actual) row.actual = String(token.actual).slice(0, 48);
    return row;
  }).filter((token) => token.word);
  const extras = (Array.isArray(result.extras) ? result.extras : []).slice(0, 200).map((item) => ({
    word: String(item?.word || "").slice(0, 48),
    normalized: String(item?.normalized || "").slice(0, 48),
  })).filter((item) => item.word);
  return {
    tokens,
    extras,
    accuracy: Math.max(0, Math.min(100, Math.round(Number(result.accuracy) || 0))),
    expectedCount: Math.max(0, Math.min(400, Math.round(Number(result.expectedCount) || 0))),
    actualCount: Math.max(0, Math.min(400, Math.round(Number(result.actualCount) || 0))),
    correctCount: Math.max(0, Math.min(400, Math.round(Number(result.correctCount) || 0))),
    missedCount: Math.max(0, Math.min(400, Math.round(Number(result.missedCount) || 0))),
    wrongCount: Math.max(0, Math.min(400, Math.round(Number(result.wrongCount) || 0))),
  };
}

function normalizeDraftAnswers(answers, sentenceCount) {
  const output = {};
  if (!answers || typeof answers !== "object") return output;
  for (const [key, value] of Object.entries(answers)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= sentenceCount) continue;
    const text = String(value || "").trim().slice(0, 1200);
    if (text) output[index] = text;
  }
  return output;
}

function normalizeDraftResults(results, sentenceCount) {
  const output = {};
  if (!results || typeof results !== "object") return output;
  for (const [key, value] of Object.entries(results)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= sentenceCount) continue;
    const normalized = normalizeDraftResult(value);
    if (normalized) output[index] = normalized;
  }
  return output;
}

function normalizeDictationDraft(articleId, draft) {
  const raw = draft && typeof draft === "object" ? draft : {};
  const article = normalizeDraftArticle(raw.article);
  const id = String(articleId || raw.articleId || article?.id || "").trim().slice(0, 180);
  if (!id || !article) return null;
  const sentenceCount = article.sentences.length;
  const index = Math.max(0, Math.min(sentenceCount - 1, Math.round(Number(raw.index) || 0)));
  const step = Number(raw.step) === 3 ? 3 : 2;
  const updatedAt = Number.isNaN(new Date(raw.updatedAt).getTime())
    ? new Date().toISOString()
    : new Date(raw.updatedAt).toISOString();
  return {
    articleId: id,
    article,
    index,
    step,
    answers: normalizeDraftAnswers(raw.answers, sentenceCount),
    results: normalizeDraftResults(raw.results, sentenceCount),
    updatedAt,
  };
}

function readDictationDrafts() {
  const saved = read(KEYS.dictationDrafts, null);
  if (!saved || typeof saved !== "object" || Array.isArray(saved) || saved.version !== DICTATION_DRAFT_VERSION) return {};
  if (!saved.drafts || typeof saved.drafts !== "object" || Array.isArray(saved.drafts)) return {};
  return saved.drafts;
}

export function getDictationDrafts() {
  const drafts = readDictationDrafts();
  const output = {};
  for (const [id, draft] of Object.entries(drafts)) {
    const normalized = normalizeDictationDraft(id, draft);
    if (normalized) output[id] = normalized;
  }
  return output;
}

export function getDictationDraft(articleId) {
  const id = String(articleId || "").trim();
  if (!id) return null;
  return getDictationDrafts()[id] || null;
}

export function getLatestDictationDraft() {
  const drafts = Object.values(getDictationDrafts());
  if (!drafts.length) return null;
  return drafts.sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))[0];
}

export function saveDictationDraft(draft) {
  const normalized = normalizeDictationDraft(draft?.articleId, draft);
  if (!normalized) return false;
  const drafts = readDictationDrafts();
  drafts[normalized.articleId] = normalized;
  const trimmed = Object.fromEntries(
    Object.entries(drafts)
      .map(([id, item]) => [id, normalizeDictationDraft(id, item)])
      .filter(([, item]) => item)
      .sort(([, left], [, right]) => new Date(right.updatedAt) - new Date(left.updatedAt))
      .slice(0, DICTATION_DRAFT_LIMIT),
  );
  return write(KEYS.dictationDrafts, { version: DICTATION_DRAFT_VERSION, drafts: trimmed });
}

export function clearDictationDraft(articleId) {
  const id = String(articleId || "").trim();
  if (!id) return false;
  const drafts = readDictationDrafts();
  if (!(id in drafts)) return true;
  delete drafts[id];
  return write(KEYS.dictationDrafts, { version: DICTATION_DRAFT_VERSION, drafts });
}

export function clearDictationDrafts() {
  try {
    localStorage.removeItem(KEYS.dictationDrafts);
    return true;
  } catch {
    return false;
  }
}

export function getDailyTopic() {
  return read(KEYS.dailyTopic, null);
}

export function saveDailyTopic(topic) {
  return write(KEYS.dailyTopic, topic);
}

export function getSessions() {
  const sessions = read(KEYS.sessions, []);
  return Array.isArray(sessions) ? sessions.map(normalizeSession) : [];
}

export function saveSession(session) {
  const normalized = normalizeSession(session);
  const sessions = getSessions().filter((item) => item.id !== normalized.id);
  sessions.unshift(normalized);
  const trimmed = sessions.slice(0, 30);
  if (write(KEYS.sessions, trimmed)) return { saved: true, recordingSaved: true };

  const withoutAudio = { ...normalized, audioData: null, audioMime: null, recordingLost: true };
  const retry = [withoutAudio, ...trimmed.slice(1)];
  return {
    saved: write(KEYS.sessions, retry),
    recordingSaved: false,
  };
}

export function deleteSession(id) {
  const sessions = getSessions().filter((session) => session.id !== id);
  const favorites = getFavorites().filter((item) => item.sessionId !== id);
  return write(KEYS.sessions, sessions) && write(KEYS.favorites, favorites);
}

export function getFavorites() {
  const favorites = read(KEYS.favorites, []);
  return Array.isArray(favorites) ? favorites.map(normalizeLearningCard) : [];
}

export function toggleFavorite(recast, sessionId, topicTitle) {
  const favorites = getFavorites();
  const index = favorites.findIndex((item) => item.id === recast.id);
  if (index >= 0) {
    favorites.splice(index, 1);
    write(KEYS.favorites, favorites);
    return false;
  }
  favorites.unshift({ ...normalizeLearningCard(recast), sessionId, topicTitle, favoritedAt: new Date().toISOString() });
  write(KEYS.favorites, favorites.slice(0, 100));
  return true;
}

export function isFavorite(id) {
  return getFavorites().some((item) => item.id === id);
}

export function clearLearningData() {
  try {
    localStorage.removeItem(KEYS.sessions);
    localStorage.removeItem(KEYS.favorites);
    localStorage.removeItem(KEYS.dictationProgress);
    localStorage.removeItem(KEYS.dictationDrafts);
    return true;
  } catch {
    return false;
  }
}

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
