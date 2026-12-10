const KEYS = {
  apiKey: "cadence_gemini_api_key",
  preferences: "cadence_preferences",
  dailyTopic: "cadence_daily_topic",
  sessions: "cadence_sessions",
  favorites: "cadence_favorites",
};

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
    const key = value.trim();
    if (key) localStorage.setItem(KEYS.apiKey, key);
    else localStorage.removeItem(KEYS.apiKey);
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

export function getDailyTopic() {
  return read(KEYS.dailyTopic, null);
}

export function saveDailyTopic(topic) {
  return write(KEYS.dailyTopic, topic);
}

export function getSessions() {
  const sessions = read(KEYS.sessions, []);
  return Array.isArray(sessions) ? sessions : [];
}

export function saveSession(session) {
  const sessions = getSessions().filter((item) => item.id !== session.id);
  sessions.unshift(session);
  const trimmed = sessions.slice(0, 30);
  if (write(KEYS.sessions, trimmed)) return { saved: true, recordingSaved: true };

  const withoutAudio = { ...session, audioData: null, audioMime: null, recordingLost: true };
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
  return Array.isArray(favorites) ? favorites : [];
}

export function toggleFavorite(recast, sessionId, topicTitle) {
  const favorites = getFavorites();
  const index = favorites.findIndex((item) => item.id === recast.id);
  if (index >= 0) {
    favorites.splice(index, 1);
    write(KEYS.favorites, favorites);
    return false;
  }
  favorites.unshift({ ...recast, sessionId, topicTitle, favoritedAt: new Date().toISOString() });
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
