import test from "node:test";
import assert from "node:assert/strict";

import {
  addCompletionToProgress,
  annotateRealArticle,
  blobToBase64,
  buildDictationPassageText,
  challengeProgress,
  cleanAudioMimeType,
  countWords,
  createCorpusArticle,
  createCuratedArticle,
  createCustomArticle,
  createPassageStreamer,
  CURATED_LIBRARY,
  dictationPassageCacheKey,
  DICTATION_TOPICS,
  dictationFavoriteCard,
  fetchSpaceflightScienceArticle,
  fetchWikipediaNewsArticle,
  joinAudioSamplesWithGaps,
  joinPassageSegments,
  loadRealArticle,
  LONG_PASSAGE_MAX_SENTENCES,
  LONG_PASSAGE_MIN_SENTENCES,
  normalizeShadowingScore,
  passageSegments,
  progressCount,
  scoreDelta,
  scoreShadowingRecording,
  selectLongPassageSentences,
  STREAM_FIRST_CHUNK_SECONDS,
  STREAM_SEGMENT_GAP_SECONDS,
  SHORT_WARMUP_SENTENCES,
  sliceArticleLength,
  splitIntoSentences,
  textsPreserved,
  wordDiff,
} from "../js/dictation-service.js";
import { CORPUS_TOTAL, DICTATION_CORPUS } from "../js/dictation-corpus.js";
import {
  clearDictationDraft,
  clearDictationProgress,
  getDictationDraft,
  getDictationProgress,
  getFavorites,
  getLatestDictationDraft,
  saveDictationDraft,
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

test("bundled corpus holds 42 real sourced passages with long 10-15 sentence defaults", () => {
  assert.equal(DICTATION_CORPUS.length, 42);
  assert.equal(CORPUS_TOTAL, 42);
  assert.equal(CURATED_LIBRARY.length, 12);
  assert.equal(DICTATION_TOPICS.length, 4);
  const ids = new Set(DICTATION_CORPUS.map((entry) => entry.id));
  assert.equal(ids.size, 42);
  const long = DICTATION_CORPUS.filter((entry) => entry.sentences.length >= LONG_PASSAGE_MIN_SENTENCES && entry.sentences.length <= LONG_PASSAGE_MAX_SENTENCES);
  assert.ok(long.length >= 30, `expected at least 30 long passages, got ${long.length}`);
  for (const entry of DICTATION_CORPUS) {
    assert.ok(entry.title.length > 3);
    assert.ok(entry.sourceName.length > 3);
    assert.match(entry.sourceUrl, /^https?:\/\//);
    assert.ok(["B1", "B2", "C1"].includes(entry.difficulty));
    assert.ok(["news", "science", "ted", "interview"].includes(entry.topic));
    assert.ok(entry.sentences.length >= 5 && entry.sentences.length <= 15);
    for (const sentence of entry.sentences) {
      assert.equal(sentence, sentence.trim());
      assert.equal(sentence.includes("\n"), false);
      assert.ok(sentence.length > 3);
    }
  }
  for (const entry of long) {
    const words = countWords(entry.sentences.join(" "));
    assert.ok(words >= 200 && words <= 430, `${entry.id} has ${words} words`);
    assert.ok(entry.estMinutes >= 1.4, `${entry.id} needs a long runtime`);
    assert.equal(entry.sentences.length >= 10, true);
  }
  // Exact-quotation spot checks: these sentences must never be reworded.
  const feynman = DICTATION_CORPUS.find((entry) => entry.id === "real-interview-01");
  assert.equal(feynman.sentences[0], "Richard Phillips Feynman (; May 11, 1918 – February 15, 1988) was an American theoretical physicist.");
  assert.ok(feynman.sentences[10].includes("Surely You're Joking, Mr. Feynman! (1985)"));
  const climate = DICTATION_CORPUS.find((entry) => entry.id === "real-news-01");
  assert.equal(climate.sentences[0], "Present-day climate change includes both global warming—the ongoing increase in global average temperature—and its wider effects on Earth's climate system.");

  const defaults = createCorpusArticle({ topic: "news", difficulty: "B2" });
  assert.equal(defaults.sourceKind, "curated");
  assert.ok(defaults.sourceLabel.startsWith("来源："));
  assert.ok(defaults.sentences.length >= LONG_PASSAGE_MIN_SENTENCES && defaults.sentences.length <= LONG_PASSAGE_MAX_SENTENCES);
  assert.ok(defaults.estMinutes >= 2);
  assert.equal(defaults.lengthMode, "long");

  const short = createCorpusArticle({ entryId: "real-news-03", lengthMode: "short" });
  assert.equal(short.sentences.length, SHORT_WARMUP_SENTENCES);
  assert.ok(short.fullSentenceCount >= 10);
  const restored = sliceArticleLength(short, "long");
  assert.equal(restored.sentences.length, short.fullSentenceCount);
  assert.deepEqual(restored.sentences.map((sentence) => sentence.text), restored.fullSentences.map((sentence) => sentence.text));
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

test("ten-article progress persists, deduplicates and rolls into unbounded rounds", () => {
  const first = { id: "a", title: "A", topic: "news", topicLabel: "新闻播报", difficulty: "B2", accuracy: 88, sentenceCount: 6, source: "curated", completedAt: new Date().toISOString() };
  const second = { ...first, id: "b", title: "B" };
  let progress = addCompletionToProgress({ version: 1, completed: [] }, first);
  progress = addCompletionToProgress(progress, second);
  progress = addCompletionToProgress(progress, { ...first, accuracy: 95 });
  assert.equal(progress.completed.length, 2);
  assert.equal(progress.completed.find((entry) => entry.id === "a").accuracy, 95);
  assert.equal(progressCount(progress), 2);

  const nine = { version: 1, completed: Array.from({ length: 9 }, (_, index) => ({ id: `x-${index}`, title: `X ${index}`, completedAt: new Date().toISOString() })) };
  assert.deepEqual(challengeProgress(nine), { round: 1, inRound: 9, total: 9, goal: 10, libraryTotal: 42 });
  const ten = { version: 1, completed: Array.from({ length: 10 }, (_, index) => ({ id: `x-${index}`, title: `X ${index}`, completedAt: new Date().toISOString() })) };
  assert.deepEqual(challengeProgress(ten), { round: 2, inRound: 0, total: 10, goal: 10, libraryTotal: 42 });
  const twentyThree = { version: 1, completed: Array.from({ length: 23 }, (_, index) => ({ id: `x-${index}`, title: `X ${index}`, completedAt: new Date().toISOString() })) };
  assert.deepEqual(challengeProgress(twentyThree), { round: 3, inRound: 3, total: 23, goal: 10, libraryTotal: 42 });
  const huge = { version: 1, completed: Array.from({ length: 55 }, (_, index) => ({ id: `x-${index}`, title: `X ${index}`, completedAt: new Date().toISOString() })) };
  assert.deepEqual(challengeProgress(huge), { round: 5, inRound: 2, total: 42, goal: 10, libraryTotal: 42 });

  saveDictationProgress(progress);
  const stored = getDictationProgress();
  assert.equal(stored.completed.length, 2);
  assert.equal(stored.completed[0].title, "B");
  assert.equal(stored.version, 1);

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

test("public news and science fetchers return 10-15 sentence long passages", async () => {
  const wikiSentences = Array.from({ length: 14 }, (_, index) => (
    `City planners added bus lane number ${index + 1} so that riders could cross the river before the morning rush hour.`
  ));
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
    assert.ok(article.sentences.length >= 10 && article.sentences.length <= 15);
    const words = countWords(article.sentences.map((sentence) => sentence.text).join(" "));
    assert.ok(words >= 240 && words <= 380, `${words} words`);
  });

  const spaceSummary = Array.from({ length: 13 }, (_, index) => (
    `Engineers checked the guidance sensor number ${index + 1} during a long sounding rocket flight over the quiet desert range while the team watched.`
  )).join(" ");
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
    assert.ok(article.sentences.length >= 10 && article.sentences.length <= 15);
    const words = countWords(article.sentences.map((sentence) => sentence.text).join(" "));
    assert.ok(words >= 240 && words <= 380, `${words} words`);
  });
});

test("featured extract shortfalls fall back to the full Wikipedia article extract", async () => {
  const fullSentences = Array.from({ length: 14 }, (_, index) => (
    `The featured article adds background sentence ${index + 1} about the bishop and the medieval city where he worked for many years.`
  ));
  let actionCalls = 0;
  await withFetch(async (url) => {
    if (String(url).includes("action=query")) {
      actionCalls += 1;
      return { ok: true, status: 200, json: async () => ({ query: { pages: { 7: { extract: fullSentences.join(" ") } } } }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        tfa: {
          titles: { normalized: "Robert de Chesney" },
          extract: "Robert de Chesney was a twelfth-century English Bishop of Lincoln. He was the brother of an important royal official. Educated at Oxford or Paris, he became Archdeacon of Leicester.",
          content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Robert_de_Chesney" } },
        },
        news: [],
      }),
    };
  }, async () => {
    const article = await fetchWikipediaNewsArticle({ difficulty: "B2" });
    assert.equal(actionCalls, 1);
    assert.ok(article.sentences.length >= 10 && article.sentences.length <= 15);
    assert.match(article.sourceLabel, /Featured 全文/);
    const words = countWords(article.sentences.map((sentence) => sentence.text).join(" "));
    assert.ok(words >= 240 && words <= 380, `${words} words`);
  });
});

test("long passage window selector prefers 240-380 word stretches", () => {
  const sentences = Array.from({ length: 20 }, (_, index) => (
    `Sentence ${index + 1} keeps adding one more useful fact about the same long running story for careful listeners.`
  ));
  const chosen = selectLongPassageSentences(sentences);
  assert.ok(chosen.length >= 10 && chosen.length <= 15);
  const words = countWords(chosen.join(" "));
  assert.ok(words >= 240 && words <= 380, `${words} words`);
});

test("loadRealArticle prefers live sources and falls back to curated real text", async () => {
  await withFetch(async () => {
    throw new Error("network down");
  }, async () => {
    const { article, notice } = await loadRealArticle({ topic: "news", difficulty: "B2", rotation: 0 });
    assert.equal(article.sourceKind, "curated");
    assert.match(article.sourceLabel, /^来源：Wikipedia/);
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

test("long step 1 passages split into 5-sentence runs and join with 0.35s breaths", () => {
  const fourteen = Array.from({ length: 14 }, (_, index) => `Sentence number ${index + 1} for the segmented passage.`);
  const segments = passageSegments(fourteen);
  assert.deepEqual(segments.map((segment) => segment.sentences.length), [5, 5, 4]);
  assert.equal(segments.length, 3);
  assert.equal(segments[0].text, fourteen.slice(0, 5).join(" "));
  assert.deepEqual(segments.map((segment) => segment.start), [0, 5, 10]);
  assert.deepEqual(segments.map((segment) => segment.end), [4, 9, 13]);
  assert.deepEqual(passageSegments([]), []);
  assert.deepEqual(passageSegments(["One.", "Two.", "Three."], { sentencesPerSegment: 2 }).map((segment) => segment.sentences.length), [2, 1]);

  // A single 0.35s breath at 20 Hz = 7 silence samples between segments.
  const merged = joinPassageSegments([Float32Array.from([1, 2]), Float32Array.from([3]), Float32Array.from([4, 5])], { sampleRate: 20 });
  assert.equal(merged.length, 2 + 7 + 1 + 7 + 2);
  assert.deepEqual(Array.from(merged), [1, 2, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 4, 5]);
  assert.equal(joinPassageSegments([]).length, 0);
});

test("dictation drafts persist sentence index, answers and diff results", () => {
  const article = createCorpusArticle({ entryId: "real-news-03", lengthMode: "long" });
  const answer = "Cities grow quickly and change the way people live";
  const result = wordDiff(article.sentences[0].text, answer);
  const saved = saveDictationDraft({
    articleId: article.id,
    article,
    index: 4,
    step: 3,
    answers: { 0: answer, 4: "half answered sentence" },
    results: { 0: result },
    updatedAt: "2026-12-12T10:00:00.000Z",
  });
  assert.equal(saved, true);
  const draft = getDictationDraft(article.id);
  assert.ok(draft);
  assert.equal(draft.articleId, article.id);
  assert.equal(draft.index, 4);
  assert.equal(draft.step, 3);
  assert.equal(draft.answers[0], answer);
  assert.equal(draft.answers[4], "half answered sentence");
  assert.equal(draft.results[0].accuracy, result.accuracy);
  assert.equal(draft.results[0].tokens.length, result.tokens.length);
  assert.equal(draft.article.sentences.length, article.sentences.length);
  assert.equal(draft.article.fullSentenceCount, article.fullSentenceCount);
  assert.equal(getLatestDictationDraft().articleId, article.id);

  assert.equal(clearDictationDraft(article.id), true);
  assert.equal(getDictationDraft(article.id), null);
  assert.equal(getLatestDictationDraft(), null);
});

test("draft storage clamps indexes and keeps only the newest drafts", () => {
  const article = createCorpusArticle({ entryId: "real-news-07", lengthMode: "long" });
  saveDictationDraft({
    articleId: article.id,
    article,
    index: 999,
    step: 3,
    answers: { 999: "outside", 0: "inside" },
    results: { 999: { accuracy: 120 } },
  });
  const draft = getDictationDraft(article.id);
  assert.equal(draft.index, article.sentences.length - 1);
  assert.deepEqual(draft.answers, { 0: "inside" });
  assert.deepEqual(draft.results, {});
});

test("streaming Step 1 starts playback from the first buffered chunk without waiting for later segments", async () => {
  const events = [];
  const adapters = [];
  let now = 0;
  const streamer = createPassageStreamer({
    segments: [
      { index: 0, text: "Segment one." },
      { index: 1, text: "Segment two." },
      { index: 2, text: "Segment three." },
    ],
    sampleRate: 1000,
    rate: 1,
    leadSeconds: 0.1,
    firstChunkSeconds: STREAM_FIRST_CHUNK_SECONDS,
    segmentGapSeconds: STREAM_SEGMENT_GAP_SECONDS,
    getNow: () => now,
    synthesizeSegment: ({ index, onChunk, onTurnComplete, onError }) => {
      events.push(`synth-${index}@${now}`);
      adapters.push({ index, onChunk, onTurnComplete, onError });
      return { cancel: () => events.push(`cancel-${index}`) };
    },
    scheduleChunk: ({ startAt, samples, segmentIndex }) => {
      events.push({ startAt, seconds: samples.length / 1000, segmentIndex });
    },
    onStarted: () => events.push("started"),
  });
  const run = streamer.start();
  assert.equal(adapters.length, 1);
  assert.equal(events.some((event) => event === "started"), false);

  // Below the 0.3s anti-jitter threshold, nothing plays yet.
  adapters[0].onChunk(new Float32Array(200));
  assert.equal(events.some((event) => event === "started"), false);
  assert.equal(adapters.length, 1);

  // Reaching 0.3s starts audio immediately, while segments 2 and 3 have not
  // even been requested yet.
  adapters[0].onChunk(new Float32Array(150));
  const firstSchedule = events.find((event) => typeof event === "object");
  assert.ok(firstSchedule);
  assert.equal(firstSchedule.startAt, 0.1);
  assert.equal(firstSchedule.segmentIndex, 0);
  assert.ok(events.includes("started"));
  assert.equal(adapters.length, 1);
  assert.equal(events.filter((event) => typeof event === "string" && event.startsWith("synth-")).length, 1);
  const firstSegmentEnd = streamer.getNextStartTime();

  // Segment 1's turnComplete kicks off segment 2 in the background while the
  // first chunk is still far from finished.
  now = 0.02;
  adapters[0].onTurnComplete();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(adapters.length, 2);
  assert.ok(events.includes("synth-1@0.02"));

  adapters[1].onChunk(new Float32Array(400));
  const relaySchedule = events.filter((event) => typeof event === "object").at(-1);
  assert.ok(Math.abs((relaySchedule.startAt - firstSegmentEnd) - STREAM_SEGMENT_GAP_SECONDS) < 1e-9);

  adapters[1].onTurnComplete();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(adapters.length, 3);
  adapters[2].onChunk(new Float32Array(250));
  adapters[2].onTurnComplete();
  await run;
  assert.equal(streamer.isFinished(), true);
  await new Promise((resolve) => setTimeout(resolve, 0));
});

test("completed stream fills the full-passage cache so a replay opens no new segment connections", async () => {
  const segments = [
    { index: 0, text: "Segment one." },
    { index: 1, text: "Segment two." },
    { index: 2, text: "Segment three." },
  ];
  const cache = new Map();
  let connections = 0;
  const streamer = createPassageStreamer({
    segments,
    sampleRate: 1000,
    rate: 1,
    leadSeconds: 0.1,
    segmentGapSeconds: 0.3,
    getNow: () => 0,
    synthesizeSegment: ({ index, onChunk, onTurnComplete }) => {
      connections += 1;
      onChunk(new Float32Array(400));
      onTurnComplete();
      return { cancel() {} };
    },
    scheduleChunk: () => {},
    onComplete: ({ samples }) => cache.set("passage::voice", samples),
  });
  await streamer.start();
  assert.equal(connections, 3);
  assert.equal(streamer.isFinished(), true);
  const cached = cache.get("passage::voice");
  assert.ok(cached);
  assert.equal(cached.length, 400 * 3 + 300 * 2);

  function replay() {
    if (cache.has("passage::voice")) return cache.get("passage::voice");
    connections += 3;
    return null;
  }
  assert.equal(replay(), cached);
  assert.equal(connections, 3);
  assert.equal(streamer.getReceivedSamples().length, cached.length);
});

test("stopping a streaming passage cancels in-flight synthesis and ignores late chunks", async () => {
  const events = [];
  let adapter = null;
  const streamer = createPassageStreamer({
    segments: [{ index: 0, text: "Segment one." }, { index: 1, text: "Segment two." }],
    sampleRate: 1000,
    getNow: () => 0,
    synthesizeSegment: ({ index, onChunk, onTurnComplete }) => {
      adapter = { index, onChunk, onTurnComplete };
      return { cancel: () => events.push(`cancel-${index}`) };
    },
    scheduleChunk: ({ samples, segmentIndex }) => events.push(`schedule-${segmentIndex}-${samples.length}`),
    onStarted: () => events.push("started"),
  });
  const run = streamer.start();
  adapter.onChunk(new Float32Array(400));
  assert.ok(events.includes("started"));
  streamer.stop();
  assert.equal(streamer.isStopped(), true);
  assert.ok(events.includes("cancel-0"));
  const scheduledBefore = events.filter((event) => String(event).startsWith("schedule-")).length;
  adapter.onChunk(new Float32Array(400));
  adapter.onTurnComplete();
  await run;
  const scheduledAfter = events.filter((event) => String(event).startsWith("schedule-")).length;
  assert.equal(scheduledAfter, scheduledBefore);
  assert.equal(streamer.isFinished(), false);
});

test("streaming schedule applies the selected playback rate to every chunk", async () => {
  const scheduled = [];
  const streamer = createPassageStreamer({
    segments: [{ index: 0, text: "Segment one." }, { index: 1, text: "Segment two." }],
    sampleRate: 1000,
    rate: 2,
    leadSeconds: 0,
    firstChunkSeconds: 0.1,
    segmentGapSeconds: 0.3,
    getNow: () => 0,
    synthesizeSegment: ({ onChunk, onTurnComplete }) => {
      onChunk(new Float32Array(400));
      onTurnComplete();
      return { cancel() {} };
    },
    scheduleChunk: ({ startAt, duration, rate }) => scheduled.push({ startAt, duration, rate }),
  });
  await streamer.start();
  assert.equal(scheduled.length, 2);
  assert.deepEqual(scheduled.map((item) => item.rate), [2, 2]);
  assert.deepEqual(scheduled.map((item) => item.duration), [0.2, 0.2]);
  assert.ok(Math.abs(scheduled[0].startAt - 0.02) < 1e-9);
  assert.ok(Math.abs(scheduled[1].startAt - 0.52) < 1e-9);
});
