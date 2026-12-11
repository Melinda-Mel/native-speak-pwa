import test from "node:test";
import assert from "node:assert/strict";

import {
  addCompletionToProgress,
  createCustomArticle,
  createOfflineArticle,
  DICTATION_TOPICS,
  dictationFavoriteCard,
  generateDictationArticle,
  progressCount,
  splitIntoSentences,
  wordDiff,
} from "../js/dictation-service.js";
import {
  clearDictationProgress,
  getDictationProgress,
  getFavorites,
  saveDictationProgress,
  toggleFavorite,
} from "../js/store.js";

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
test.beforeEach(() => storage.clear());

test("sentence splitter keeps abbreviations and decimal points intact", () => {
  const sentences = splitIntoSentences("I use e.g. this one. Dr. Smith agreed! Isn't it 3.5? Yes.");
  assert.deepEqual(sentences, [
    "I use e.g. this one.",
    "Dr. Smith agreed!",
    "Isn't it 3.5?",
    "Yes.",
  ]);
  assert.deepEqual(splitIntoSentences("First line\nSecond line"), ["First line", "Second line"]);
  assert.deepEqual(splitIntoSentences("   "), []);
});

test("word diff ignores case and punctuation but marks wrong, missed and extra words", () => {
  const punctuation = wordDiff("That's a fair point.", "that’s a fair point!");
  assert.equal(punctuation.accuracy, 100);
  assert.equal(punctuation.tokens.every((token) => token.status === "correct"), true);

  const wrong = wordDiff("I really like it.", "I very like it.");
  assert.equal(wrong.accuracy, 75);
  assert.equal(wrong.tokens[1].status, "wrong");
  assert.equal(wrong.tokens[1].actual, "very");

  const missed = wordDiff("I really like it", "I like it");
  assert.equal(missed.tokens[1].status, "missed");
  assert.equal(missed.missedCount, 1);
  assert.equal(missed.accuracy, 75);

  const extra = wordDiff("I like it", "I really like it");
  assert.equal(extra.extras.length, 1);
  assert.equal(extra.extras[0].word, "really");
  assert.equal(extra.accuracy, 100);

  assert.equal(wordDiff("", "anything").tokens.length, 0);
});

test("offline dictation covers all four topics with complete teaching fields", () => {
  assert.equal(DICTATION_TOPICS.length, 4);
  for (const topic of DICTATION_TOPICS) {
    const article = createOfflineArticle(topic.id, "B2");
    assert.equal(article.sentences.length, 6);
    assert.equal(article.source, "offline");
    assert.ok(article.title);
    for (const sentence of article.sentences) {
      assert.ok(sentence.text);
      assert.ok(sentence.chunks.length >= 1);
      assert.ok(sentence.zh);
      assert.ok(sentence.listeningTrap);
      assert.ok(sentence.keyExpr.phrase);
      assert.ok(sentence.keyExpr.zh);
    }
  }
});

test("custom pasted text is split into a playable article", () => {
  const article = createCustomArticle("This is one. This is two! And this is three?", "B1");
  assert.equal(article.sentences.length, 3);
  assert.equal(article.difficulty, "B1");
  assert.equal(article.source, "custom");
  assert.equal(article.topicLabel, "自定义原文");
  assert.equal(createCustomArticle("   ", "B2"), null);
});

test("ten-article progress persists, deduplicates and caps the badge at ten", () => {
  const first = { id: "a", title: "A", topic: "news", topicLabel: "新闻播报", difficulty: "B2", accuracy: 88, sentenceCount: 6, source: "offline", completedAt: new Date().toISOString() };
  const second = { ...first, id: "b", title: "B" };
  let progress = addCompletionToProgress({ version: 1, completed: [] }, first);
  progress = addCompletionToProgress(progress, second);
  progress = addCompletionToProgress(progress, { ...first, accuracy: 95 });
  assert.equal(progress.completed.length, 2);
  assert.equal(progress.completed.find((entry) => entry.id === "a").accuracy, 95);
  assert.equal(progressCount(progress), 2);

  saveDictationProgress(progress);
  const stored = getDictationProgress();
  assert.equal(stored.completed.length, 2);
  assert.equal(stored.completed[0].title, "B");
  assert.equal(stored.version, 1);

  const twelve = { version: 1, completed: Array.from({ length: 12 }, (_, index) => ({ id: `x-${index}`, title: `X ${index}`, completedAt: new Date().toISOString() })) };
  assert.equal(progressCount(twelve), 10);

  clearDictationProgress();
  assert.equal(getDictationProgress().completed.length, 0);
});

test("dictation key expressions enter the existing favorites store", () => {
  const article = createOfflineArticle("ted", "B2");
  const card = dictationFavoriteCard(article, article.sentences[0], 0);
  assert.ok(card);
  assert.equal(card.type, "coach_gem");
  assert.equal(card.category, "精听表达");
  const active = toggleFavorite(card, `dictation-${article.id}`, article.title);
  assert.equal(active, true);
  const [favorite] = getFavorites();
  assert.equal(favorite.id, card.id);
  assert.equal(favorite.native_way, card.native_way);
  assert.equal(favorite.example_from_coach, article.sentences[0].text);
  assert.equal(toggleFavorite(card, `dictation-${article.id}`, article.title), false);
  assert.equal(getFavorites().length, 0);
});

test("online dictation JSON is normalized and falls back to the offline passage", async () => {
  const originalFetch = globalThis.fetch;
  const payload = {
    title: "Mock science brief",
    sentences: [
      { text: "Plants release water through tiny pores.", chunks: ["Plants release water", "through tiny pores."], zh: "植物通过微孔释放水分。", listeningTrap: "release water 连读。", keyExpr: { phrase: "release water", zh: "释放水分" } },
      { text: "This keeps the air around them cooler.", chunks: ["This keeps the air", "around them cooler."], zh: "这会让周围的空气更凉爽。", listeningTrap: "around them 的 d 与 th 相接。", keyExpr: { phrase: "keep the air cooler", zh: "让空气更凉爽" } },
    ],
  };
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
  });
  try {
    const { article, notice } = await generateDictationArticle({ apiKey: "unit-test-online", topic: "science", difficulty: "C1" });
    assert.equal(notice, "");
    assert.equal(article.source, "gemini");
    assert.equal(article.difficulty, "C1");
    assert.equal(article.sentences.length, 2);
    assert.equal(article.sentences[0].chunks.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  try {
    const { article, notice } = await generateDictationArticle({ apiKey: "unit-test-online", topic: "science", difficulty: "C1" });
    assert.equal(article.source, "offline");
    assert.match(notice, /离线/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
