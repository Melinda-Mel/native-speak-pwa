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
