import test from "node:test";
import assert from "node:assert/strict";

import {
  addCompletionToProgress,
  annotateRealArticle,
  blobToBase64,
  buildDictationPassageText,
  cleanAudioMimeType,
  createCuratedArticle,
  createCustomArticle,
  CURATED_LIBRARY,
  dictationPassageCacheKey,
  DICTATION_TOPICS,
  dictationFavoriteCard,
  fetchSpaceflightScienceArticle,
  fetchWikipediaNewsArticle,
  joinAudioSamplesWithGaps,
  loadRealArticle,
  normalizeShadowingScore,
  progressCount,
  scoreDelta,
  scoreShadowingRecording,
  splitIntoSentences,
  textsPreserved,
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

function withFetch(mock, run) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  return Promise.resolve().then(run).finally(() => { globalThis.fetch = original; });
}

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

test("curated library contains twelve real sourced excerpts across four topics", () => {
  assert.equal(CURATED_LIBRARY.length, 12);
  assert.equal(DICTATION_TOPICS.length, 4);
  for (const topic of DICTATION_TOPICS) {
    const entries = CURATED_LIBRARY.filter((entry) => entry.topic === topic.id);
    assert.ok(entries.length >= 3, `${topic.id} needs three sources`);
    for (const entry of entries) {
      assert.ok(entry.sourceLabel.startsWith("来源："));
      assert.match(entry.sourceUrl, /^https?:\/\//);
      assert.ok(entry.sentences.length >= 5 && entry.sentences.length <= 7);
      for (const sentence of entry.sentences) assert.ok(sentence.length > 3);
    }
  }
  const first = createCuratedArticle("ted", "B2");
  const second = createCuratedArticle("ted", "B2", { excludeIds: [first.id] });
  assert.notEqual(first.id, second.id);
  assert.equal(first.sourceKind, "curated");
  assert.ok(first.sourceLabel.startsWith("来源："));
  assert.ok(first.sentences.length >= 5);
});

test("custom pasted text is split into a playable unannotated article", () => {
  const article = createCustomArticle("This is one. This is two! And this is three?", "B1");
  assert.equal(article.sentences.length, 3);
  assert.equal(article.difficulty, "B1");
  assert.equal(article.sourceKind, "custom");
  assert.equal(article.topicLabel, "自定义原文");
  assert.equal(article.sourceLabel, "来源：我的粘贴原文");
  assert.equal(createCustomArticle("   ", "B2"), null);
});

test("ten-article progress persists, deduplicates and caps the badge at ten", () => {
  const first = { id: "a", title: "A", topic: "news", topicLabel: "新闻播报", difficulty: "B2", accuracy: 88, sentenceCount: 6, source: "curated", completedAt: new Date().toISOString() };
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
  const article = createCuratedArticle("ted", "B2");
  const sentence = { ...article.sentences[0], keyExpr: { phrase: "stay hungry", zh: "保持渴望" } };
  const card = dictationFavoriteCard(article, sentence, 0);
  assert.ok(card);
  assert.equal(card.type, "coach_gem");
  assert.equal(card.category, "精听表达");
  const active = toggleFavorite(card, `dictation-${article.id}`, article.title);
  assert.equal(active, true);
  const [favorite] = getFavorites();
  assert.equal(favorite.id, card.id);
  assert.equal(favorite.native_way, "stay hungry");
  assert.equal(favorite.example_from_coach, sentence.text);
  assert.equal(toggleFavorite(card, `dictation-${article.id}`, article.title), false);
  assert.equal(getFavorites().length, 0);
});

test("public news and science fetchers keep real source labels and 5-7 sentences", async () => {
  const wikiSentences = [
    "A new transit plan was approved by the city council on Tuesday evening.",
    "The plan adds two bus lanes and a late-night shuttle across the river.",
    "Officials said the changes should shorten average commutes by nine minutes.",
    "Construction will begin in March and last for roughly eighteen months.",
    "Residents can review the full route map on the council website this week.",
  ];
  await withFetch(async (url, options) => {
    assert.match(String(url), /en\.wikipedia\.org\/api\/rest_v1\/feed\/featured/);
    assert.equal(options.headers.Accept, "application/json");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        tfa: {
          titles: { normalized: "Test Featured Article" },
          extract: wikiSentences.join(" "),
          content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Test_Featured_Article" } },
        },
        news: [],
      }),
    };
  }, async () => {
    const article = await fetchWikipediaNewsArticle({ difficulty: "C1" });
    assert.equal(article.sourceKind, "wikipedia");
    assert.equal(article.difficulty, "C1");
    assert.match(article.sourceLabel, /^来源：Wikipedia Featured/);
    assert.equal(article.sourceUrl, "https://en.wikipedia.org/wiki/Test_Featured_Article");
    assert.ok(article.sentences.length >= 5 && article.sentences.length <= 7);
  });

  const spaceSummary = [
    "NASA tested a new guidance system during a recent sounding rocket flight.",
    "The system uses a compact sensor to track the rocket's orientation in real time.",
    "Engineers say the test produced cleaner data than their previous design.",
    "A second flight is planned for later this year from the same launch range.",
    "The team will publish the full results after the follow-up mission.",
  ].join(" ");
  await withFetch(async (url) => {
    assert.match(String(url), /spaceflightnewsapi\.net/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        results: [{ id: 77, title: "NASA tests new guidance system", summary: spaceSummary, news_site: "NASA", published_at: "2026-12-11T10:00:00Z", url: "https://www.nasa.gov/example" }],
      }),
    };
  }, async () => {
    const article = await fetchSpaceflightScienceArticle({ difficulty: "B1" });
    assert.equal(article.sourceKind, "spaceflight");
    assert.equal(article.difficulty, "B1");
    assert.match(article.sourceLabel, /^来源：Spaceflight News · NASA/);
    assert.equal(article.sourceUrl, "https://www.nasa.gov/example");
    assert.ok(article.sentences.length >= 5 && article.sentences.length <= 7);
  });
});

test("loadRealArticle prefers live sources and falls back to curated real text", async () => {
  await withFetch(async () => {
    throw new Error("network down");
  }, async () => {
    const { article, notice } = await loadRealArticle({ topic: "news", difficulty: "B2", rotation: 0 });
    assert.equal(article.sourceKind, "curated");
    assert.match(article.sourceLabel, /^来源：Wikipedia Featured/);
    assert.match(notice, /精选真实新闻原文/);
  });

  const { article, notice } = await loadRealArticle({ topic: "interview", difficulty: "B2" });
  assert.equal(article.sourceKind, "curated");
  assert.match(article.sourceLabel, /^来源：/);
  assert.match(notice, /未配置 Gemini Key/);
});

test("Gemini annotation never rewrites the real source sentences", async () => {
  const article = createCuratedArticle("ted", "B2");
  const originalTexts = article.sentences.map((sentence) => sentence.text);
  await withFetch(async (url, options) => {
    assert.match(String(url), /generativelanguage\.googleapis\.com/);
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    const sent = JSON.parse(body.contents[0].parts[0].text.split("Sentences:")[1]);
    assert.deepEqual(sent, originalTexts);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                sentences: originalTexts.map((_, index) => ({
                  text: index === 0 ? "This text was changed by the model." : originalTexts[index],
                  chunks: [originalTexts[index]],
                  zh: `翻译 ${index + 1}`,
                  listeningTrap: "注意连读",
                  keyExpr: { phrase: `phrase ${index + 1}`, zh: "表达" },
                })),
              }),
            }],
          },
        }],
      }),
    };
  }, async () => {
    const result = await annotateRealArticle(article, { apiKey: "unit" });
    assert.equal(textsPreserved(article.sentences, result.article.sentences), true);
    assert.deepEqual(result.article.sentences.map((sentence) => sentence.text), originalTexts);
    assert.equal(result.article.sentences[0].zh, "翻译 1");
    assert.equal(textsPreserved(article.sentences, [{ ...article.sentences[0], text: "changed" }]), false);
  });
});

test("audio mime cleaning and base64 conversion are robust", async () => {
  assert.equal(cleanAudioMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(cleanAudioMimeType("audio/mp4;codecs=mp4a.40.2"), "audio/mp4");
  assert.equal(cleanAudioMimeType(""), "audio/webm");
  assert.equal(cleanAudioMimeType("video/webm"), "audio/webm");
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" });
  assert.equal(await blobToBase64(blob), Buffer.from([1, 2, 3]).toString("base64"));
  assert.equal(await blobToBase64(null), "");
});

test("shadowing score request carries inline audio and normalizes/clamps the JSON", async () => {
  const article = createCuratedArticle("ted", "B2");
  const blob = new Blob([new Uint8Array([9, 8, 7])], { type: "audio/webm;codecs=opus" });
  let captured = null;
  const scorePayload = {
    overall: 120,
    grade: "A+!",
    summary: "节奏很好，个别辅音还可以更清楚。",
    dimensions: {
      accent: { score: 91, comment: "th 音已经稳定。" },
      fluency: { score: 87, comment: "意群之间可以少停半拍。" },
      intonation: { score: 82, comment: "句尾降调更自然。" },
      accuracy: { score: 96, comment: "原文覆盖很完整。" },
    },
    wordTips: [
      { word: "through", issue: "th 发成了 s", fix: "舌尖轻触上齿，再送气。" },
      { word: "really", issue: "重音偏后", fix: "把重音放在第一音节。" },
      { word: "world", issue: "尾音吞掉", fix: "收尾时保留清晰的 l。" },
      { word: "extra", issue: "忽略", fix: "忽略" },
    ],
    highlight: "你把最后一句的节奏压得很稳。",
    nextGoal: "下一遍把 through 和 world 各读三遍。",
  };
  await withFetch(async (url, options) => {
    captured = { url: String(url), body: JSON.parse(options.body) };
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(scorePayload) }] } }] }),
    };
  }, async () => {
    const result = await scoreShadowingRecording({
      apiKey: "unit",
      audioBlob: blob,
      mimeType: "audio/webm;codecs=opus",
      article,
      recordingDuration: 9.4,
      referenceDuration: 10.1,
    });
    assert.equal(result.ok, true);
    assert.equal(result.mimeType, "audio/webm");
    assert.equal(captured.body.contents[0].parts[0].inlineData.mimeType, "audio/webm");
    assert.equal(captured.body.contents[0].parts[0].inlineData.data, Buffer.from([9, 8, 7]).toString("base64"));
    assert.equal(captured.body.generationConfig.responseMimeType, "application/json");
    assert.match(captured.body.contents[0].parts[1].text, /Learner recording duration: 9\.4 seconds/);
    assert.match(captured.body.contents[0].parts[1].text, /Reference recording duration: 10\.1 seconds/);
    assert.ok(captured.body.contents[0].parts[1].text.includes(article.sentences[0].text));
    assert.equal(result.score.overall, 100);
    assert.equal(result.score.grade, "A+!");
    assert.equal(result.score.dimensions.accent.score, 91);
    assert.equal(result.score.wordTips.length, 3);
  });
});

test("shadowing score delta and failures degrade without throwing", async () => {
  assert.deepEqual(scoreDelta(86, 80), { delta: 6, direction: "up", label: "+6 分 ↑" });
  assert.deepEqual(scoreDelta(78, 80), { delta: -2, direction: "down", label: "-2 分 ↓" });
  assert.deepEqual(scoreDelta(80, 80), { delta: 0, direction: "same", label: "持平" });
  assert.equal(scoreDelta(80, null).label, "首次评分");

  const normalized = normalizeShadowingScore({ overall: 130, grade: "", dimensions: { accent: { score: -4, comment: "x" } } });
  assert.equal(normalized.overall, 100);
  assert.equal(normalized.dimensions.accent.score, 0);
  assert.equal(normalized.dimensions.fluency.score, 0);
  assert.equal(normalized.grade, "A");

  const article = createCuratedArticle("ted", "B2");
  const blob = new Blob([new Uint8Array([1])], { type: "audio/webm" });
  await withFetch(async () => ({ ok: false, status: 500, json: async () => ({}) }), async () => {
    const result = await scoreShadowingRecording({ apiKey: "unit", audioBlob: blob, mimeType: "audio/webm", article });
    assert.equal(result.ok, false);
    assert.match(result.error, /不可用/);
  });
  await withFetch(async () => { throw new Error("network"); }, async () => {
    const result = await scoreShadowingRecording({ apiKey: "unit", audioBlob: blob, mimeType: "audio/webm", article });
    assert.equal(result.ok, false);
    assert.match(result.error, /失败/);
  });
  const noKey = await scoreShadowingRecording({ apiKey: "", audioBlob: blob, mimeType: "audio/webm", article });
  assert.equal(noKey.ok, false);
  assert.match(noKey.error, /Gemini Key/);
});

test("Step 1 passage text and cache identity keep the article continuous and voice-specific", () => {
  const article = createCuratedArticle("ted", "B2");
  const passage = buildDictationPassageText(article);
  assert.equal(passage, article.sentences.map((sentence) => sentence.text).join(" "));
  assert.equal(passage.includes("\n"), false);
  const first = dictationPassageCacheKey(article, { model: "model-a", voice: "Aoede" });
  const same = dictationPassageCacheKey(article, { model: "model-a", voice: "Aoede" });
  const otherVoice = dictationPassageCacheKey(article, { model: "model-a", voice: "Kore" });
  assert.equal(first, same);
  assert.notEqual(first, otherVoice);
  assert.match(first, /^passage::model-a::Aoede::/);

  const chunks = [Float32Array.from([1, 2]), Float32Array.from([3])];
  const merged = joinAudioSamplesWithGaps(chunks, { sampleRate: 4, gapSeconds: 0.25 });
  assert.deepEqual(Array.from(merged), [1, 2, 0, 3]);
  assert.equal(joinAudioSamplesWithGaps([]).length, 0);
});
