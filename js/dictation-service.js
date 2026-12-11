// Pure helpers and content for the four-step dictation workout. No DOM access
// here so the diffing, segmentation and challenge rules stay unit-testable.

import { CORPUS_TOTAL, DICTATION_CORPUS, corpusEntryById } from "./dictation-corpus.js";

export const DICTATION_MODEL = "gemini-3.5-flash-lite";
export const TEN_ARTICLE_GOAL = 10;
export const CORPUS_LIBRARY_SIZE = CORPUS_TOTAL;

// A "standard long" passage is 10-15 sentences and roughly 2-3 minutes of
// speech. The short warm-up keeps only the first six sentences for a commute.
export const LONG_PASSAGE_MIN_SENTENCES = 10;
export const LONG_PASSAGE_MAX_SENTENCES = 15;
export const SHORT_WARMUP_SENTENCES = 6;
export const LONG_PASSAGE_MIN_WORDS = 200;
export const LONG_PASSAGE_TARGET_MIN_WORDS = 240;
export const LONG_PASSAGE_TARGET_MAX_WORDS = 380;

// Step 1 pre-synthesises the passage in 5-sentence runs, then glues the audio
// together with one short natural breath so playback never waits mid-passage.
export const PASSAGE_SEGMENT_SENTENCES = 5;
export const PASSAGE_SEGMENT_BREATH_SECONDS = 0.35;

export const DICTATION_TOPICS = [
  { id: "news", label: "新闻播报", hint: "事实密集，练数字与人名" },
  { id: "science", label: "科技科普", hint: "因果清晰，练术语与连接" },
  { id: "interview", label: "深度访谈", hint: "自然口语，练语气与停顿" },
  { id: "ted", label: "TED 演讲", hint: "观点推进，练节奏与重音" },
];

export const DICTATION_DIFFICULTIES = [
  { value: "B1", label: "B1 清晰慢速" },
  { value: "B2", label: "B2 自然语流" },
  { value: "C1", label: "C1 母语密度" },
];

const TOPIC_IDS = new Set(DICTATION_TOPICS.map((topic) => topic.id));

// The 12 classic excerpts live in the bundled 42-passage corpus so the
// catalogue, the challenge and the default long passage all share one source
// of truth. Kept as an alias for callers that only need the curated subset.
export const CURATED_LIBRARY = DICTATION_CORPUS.filter((entry) => entry.id.startsWith("curated-"));

const SCIENCE_TOPICS = ["Photosynthesis", "Black hole", "James Webb Space Telescope", "CRISPR", "Vaccine", "Plate tectonics"];
const DAY_MS = 86400000;

const ABBREVIATIONS = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|a\.m|p\.m|U\.S)\./gi;
const ABBREVIATION_DOT = "\u0001";

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function hashText(value) {
  let hash = 2166136261;
  for (const character of String(value || "")) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function topicLabel(topicId) {
  return DICTATION_TOPICS.find((topic) => topic.id === topicId)?.label || "精听";
}

export function buildDictationPassageText(article) {
  return (Array.isArray(article?.sentences) ? article.sentences : [])
    .map((sentence) => String(sentence?.text || "").trim())
    .filter(Boolean)
    .join(" ");
}

// Stable passage identity: one article + one coach voice = one cached take.
export function dictationPassageCacheKey(article, { model = "", voice = "" } = {}) {
  const passage = buildDictationPassageText(article);
  return `passage::${model}::${voice}::${article?.id || "article"}::${hashText(passage)}`;
}

// Pre-synthesis fallback: concatenate sentence PCM with a natural 0.25s breath.
export function joinAudioSamplesWithGaps(chunks, { sampleRate = 24000, gapSeconds = 0.25 } = {}) {
  const parts = (Array.isArray(chunks) ? chunks : []).filter((chunk) => chunk?.length);
  if (!parts.length) return new Float32Array(0);
  const gapSamples = Math.max(0, Math.round(sampleRate * gapSeconds));
  const total = parts.reduce((sum, chunk) => sum + chunk.length, 0) + gapSamples * (parts.length - 1);
  const merged = new Float32Array(total);
  let offset = 0;
  parts.forEach((chunk, index) => {
    merged.set(chunk, offset);
    offset += chunk.length;
    if (index < parts.length - 1) offset += gapSamples;
  });
  return merged;
}

export function splitIntoSentences(text) {
  const raw = String(text || "").replace(/\r/g, "").trim();
  if (!raw) return [];
  const lines = raw.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const sentences = [];
  for (const line of lines) {
    const protectedLine = line.replace(ABBREVIATIONS, (match) => match.replace(/\.$/, ABBREVIATION_DOT));
    const boundary = /([.!?][")'”’\]]?)\s+(?=[A-Z0-9"“'(\[])/g;
    let start = 0;
    let match;
    while ((match = boundary.exec(protectedLine))) {
      const end = match.index + match[1].length;
      const sentence = protectedLine.slice(start, end).replaceAll(ABBREVIATION_DOT, ".").trim();
      if (sentence) sentences.push(sentence);
      start = match.index + match[0].length;
    }
    const rest = protectedLine.slice(start).replaceAll(ABBREVIATION_DOT, ".").trim();
    if (rest) sentences.push(rest);
  }
  return sentences;
}

export function tokenizeWords(text) {
  return String(text || "").match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g)?.map((word) => ({
    word: word.replace(/’/g, "'"),
    normalized: word.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9']/g, ""),
  })) || [];
}

function pushGap(tokens, extras, expectedGap, actualGap) {
  const paired = Math.min(expectedGap.length, actualGap.length);
  for (let index = 0; index < paired; index += 1) {
    tokens.push({
      word: expectedGap[index].word,
      normalized: expectedGap[index].normalized,
      status: "wrong",
      actual: actualGap[index].word,
    });
  }
  for (let index = paired; index < expectedGap.length; index += 1) {
    tokens.push({ word: expectedGap[index].word, normalized: expectedGap[index].normalized, status: "missed" });
  }
  for (let index = paired; index < actualGap.length; index += 1) {
    extras.push({ word: actualGap[index].word, normalized: actualGap[index].normalized });
  }
}

// Word-level LCS diff. Case, curly quotes and ordinary punctuation are ignored
// while the learner's original spelling is preserved for the visual report.
export function wordDiff(expectedText, actualText) {
  const expected = tokenizeWords(expectedText);
  const actual = tokenizeWords(actualText);
  const rows = expected.length + 1;
  const columns = actual.length + 1;
  const table = Array.from({ length: rows }, () => new Uint16Array(columns));
  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      table[row][column] = expected[row - 1].normalized && expected[row - 1].normalized === actual[column - 1].normalized
        ? table[row - 1][column - 1] + 1
        : Math.max(table[row - 1][column], table[row][column - 1]);
    }
  }
  const pairs = [];
  let row = expected.length;
  let column = actual.length;
  while (row > 0 && column > 0) {
    if (expected[row - 1].normalized && expected[row - 1].normalized === actual[column - 1].normalized) {
      pairs.unshift([row - 1, column - 1]);
      row -= 1;
      column -= 1;
    } else if (table[row - 1][column] >= table[row][column - 1]) {
      row -= 1;
    } else {
      column -= 1;
    }
  }

  const tokens = [];
  const extras = [];
  let previousExpected = -1;
  let previousActual = -1;
  for (const [expectedIndex, actualIndex] of pairs) {
    pushGap(
      tokens,
      extras,
      expected.slice(previousExpected + 1, expectedIndex),
      actual.slice(previousActual + 1, actualIndex),
    );
    tokens.push({ word: expected[expectedIndex].word, normalized: expected[expectedIndex].normalized, status: "correct" });
    previousExpected = expectedIndex;
    previousActual = actualIndex;
  }
  pushGap(tokens, extras, expected.slice(previousExpected + 1), actual.slice(previousActual + 1));

  const correct = tokens.filter((token) => token.status === "correct").length;
  const accuracy = expected.length ? Math.round((correct / expected.length) * 100) : 0;
  return {
    tokens,
    extras,
    accuracy,
    expectedCount: expected.length,
    actualCount: actual.length,
    correctCount: correct,
    missedCount: tokens.filter((token) => token.status === "missed").length,
    wrongCount: tokens.filter((token) => token.status === "wrong").length,
  };
}

function basicChunks(text) {
  const parts = cleanText(text).match(/[^,;:—–]+[,;:—–]?/g)?.map((part) => part.trim()).filter(Boolean) || [];
  return parts.length ? parts : [cleanText(text)];
}

function normalizeChunks(text, chunks) {
  const source = cleanText(text);
  const list = Array.isArray(chunks) ? chunks.map(cleanText).filter(Boolean) : [];
  const reconstructed = list.join(" ").replace(/\s+/g, " ").trim().toLowerCase();
  const normalizedText = source.toLowerCase();
  if (!list.length || (reconstructed !== normalizedText && !normalizedText.includes(reconstructed))) {
    return basicChunks(source);
  }
  return list;
}

export function normalizeDictationSentence(sentence) {
  if (!sentence || typeof sentence !== "object") return null;
  const text = cleanText(sentence.text);
  if (!text) return null;
  const keyExpr = sentence.keyExpr && typeof sentence.keyExpr === "object"
    ? { phrase: cleanText(sentence.keyExpr.phrase), zh: cleanText(sentence.keyExpr.zh) }
    : { phrase: "", zh: "" };
  return {
    text,
    chunks: normalizeChunks(text, sentence.chunks),
    zh: cleanText(sentence.zh),
    listeningTrap: cleanText(sentence.listeningTrap),
    keyExpr,
  };
}

export function normalizeDictationArticle(payload, meta = {}) {
  if (!payload || typeof payload !== "object") return null;
  const sentences = (Array.isArray(payload.sentences) ? payload.sentences : [])
    .map(normalizeDictationSentence)
    .filter(Boolean)
    .slice(0, LONG_PASSAGE_MAX_SENTENCES);
  if (!sentences.length) return null;
  const topic = TOPIC_IDS.has(meta.topic) ? meta.topic : "news";
  const difficulty = ["B1", "B2", "C1"].includes(meta.difficulty) ? meta.difficulty : "B2";
  const article = {
    id: meta.id || `dictation-${topic}-${difficulty}-${hashText(sentences.map((sentence) => sentence.text).join(" "))}`,
    title: cleanText(payload.title) || cleanText(meta.title) || "Cadence 精听练习",
    topic,
    topicLabel: topicLabel(topic),
    difficulty,
    source: meta.sourceKind || payload.sourceKind || meta.source || "curated",
    sourceKind: meta.sourceKind || payload.sourceKind || "curated",
    sourceLabel: cleanText(meta.sourceLabel || payload.sourceLabel) || "来源：真实公开原文",
    sourceUrl: String(meta.sourceUrl || payload.sourceUrl || "").trim(),
    speaker: cleanText(meta.speaker || payload.speaker),
    year: Number(meta.year || payload.year) || null,
    sentences,
    fullSentences: sentences.slice(),
    fullSentenceCount: sentences.length,
    lengthMode: "long",
  };
  return article;
}

const WORD_PATTERN = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g;

export function countWords(text) {
  return String(text || "").match(WORD_PATTERN)?.length || 0;
}

function corpusWordCount(entry) {
  return Number(entry?.wordCount) || countWords((entry?.sentences || []).join(" "));
}

export function corpusEntryMeta(entry) {
  const sentences = Array.isArray(entry?.sentences) ? entry.sentences : [];
  const wordCount = corpusWordCount(entry);
  return {
    id: entry?.id || "",
    title: entry?.title || "",
    topic: entry?.topic || "news",
    difficulty: entry?.difficulty || "B2",
    sourceName: entry?.sourceName || "",
    sourceUrl: entry?.sourceUrl || "",
    sentenceCount: sentences.length,
    wordCount,
    estMinutes: Number(entry?.estMinutes) || Math.max(0.5, Math.round((wordCount / 132) * 10) / 10),
  };
}

export function corpusEntriesFor({ topic = "all", difficulty = "all", lengthMode = "long" } = {}) {
  return DICTATION_CORPUS.filter((entry) => {
    if (topic !== "all" && entry.topic !== topic) return false;
    if (difficulty !== "all" && entry.difficulty !== difficulty) return false;
    if (lengthMode === "long" && (entry.sentences.length < LONG_PASSAGE_MIN_SENTENCES || entry.sentences.length > LONG_PASSAGE_MAX_SENTENCES)) return false;
    return true;
  });
}

function difficultyRank(entry) {
  return entry.difficulty === "C1" ? 0 : entry.difficulty === "B2" ? 1 : 2;
}

export function createCorpusArticle({
  entryId = "",
  topic = "all",
  difficulty = "all",
  lengthMode = "long",
  excludeIds = [],
  rotation = 0,
} = {}) {
  let entry = entryId ? corpusEntryById(entryId) : null;
  if (!entry) {
    const pool = corpusEntriesFor({ topic, difficulty, lengthMode });
    const fresh = pool.filter((item) => !excludeIds.includes(item.id));
    const candidates = (fresh.length ? fresh : pool).slice().sort((left, right) => {
      if (lengthMode === "long") {
        // Prefer B2/C1 passages that actually run past two minutes before
        // falling back to the shortest long passages.
        const leftShort = Number(left.estMinutes || 0) < 2 ? 1 : 0;
        const rightShort = Number(right.estMinutes || 0) < 2 ? 1 : 0;
        if (leftShort !== rightShort) return leftShort - rightShort;
        const rank = difficultyRank(left) - difficultyRank(right);
        if (rank) return rank;
        return Number(right.wordCount || 0) - Number(left.wordCount || 0);
      }
      return 0;
    });
    if (!candidates.length) return null;
    entry = candidates[((Number(rotation) || 0) % candidates.length + candidates.length) % candidates.length];
  }
  const fullSentences = entry.sentences.map((text) => normalizeDictationSentence({ text })).filter(Boolean);
  if (!fullSentences.length) return null;
  const limit = lengthMode === "short" ? SHORT_WARMUP_SENTENCES : LONG_PASSAGE_MAX_SENTENCES;
  const sentences = fullSentences.slice(0, limit);
  const article = normalizeDictationArticle(
    { title: entry.title, sentences },
    {
      id: entry.id,
      topic: entry.topic,
      difficulty: entry.difficulty,
      sourceKind: "curated",
      sourceLabel: entry.sourceLabel,
      sourceUrl: entry.sourceUrl,
      speaker: entry.speaker,
      year: entry.year,
    },
  );
  if (!article) return null;
  article.sourceName = entry.sourceName;
  article.lengthMode = lengthMode;
  article.fullSentences = fullSentences;
  article.fullSentenceCount = fullSentences.length;
  article.estMinutes = Number(entry.estMinutes) || Math.max(0.5, Math.round((corpusWordCount(entry) / 132) * 10) / 10);
  return article;
}

// Backwards-compatible entry point: "curated" now means "bundled real source".
export function createCuratedArticle(topicId = "news", difficulty = "B2", { excludeIds = [], lengthMode = "long", rotation = 0 } = {}) {
  const topic = topicId === "all" || TOPIC_IDS.has(topicId) ? topicId : "news";
  return createCorpusArticle({ topic, difficulty, lengthMode, excludeIds, rotation });
}

export function createCustomArticle(text, difficulty = "B2") {
  const sentences = splitIntoSentences(text);
  if (!sentences.length) return null;
  const article = normalizeDictationArticle(
    {
      title: "我的精听原文",
      sentences: sentences.map((sentence) => ({ text: sentence })),
    },
    {
      id: `custom-${hashText(sentences.join(" "))}`,
      topic: "news",
      difficulty,
      sourceKind: "custom",
      sourceLabel: "来源：我的粘贴原文",
      sourceUrl: "",
      title: "我的精听原文",
    },
  );
  if (article) article.topicLabel = "自定义原文";
  return article;
}

function usableSentences(parts, limit = LONG_PASSAGE_MAX_SENTENCES) {
  const seen = new Set();
  const output = [];
  for (const raw of Array.isArray(parts) ? parts : [parts]) {
    for (const piece of splitIntoSentences(stripHtml(raw))) {
      const text = cleanText(piece).replace(/\s*\[…\]$/, "");
      if (text.length < 18 || text.length > 600) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      output.push(text);
      if (output.length >= limit) return output;
    }
  }
  return output;
}

// Pick the most listenable 10-15 sentence window out of a longer extract.
// Windows whose word count lands in 240-380 are preferred; otherwise the
// richest window still wins so the caller can decide whether to fall back.
export function selectLongPassageSentences(sentences, {
  minSentences = LONG_PASSAGE_MIN_SENTENCES,
  maxSentences = LONG_PASSAGE_MAX_SENTENCES,
  minWords = LONG_PASSAGE_TARGET_MIN_WORDS,
  maxWords = LONG_PASSAGE_TARGET_MAX_WORDS,
  targetWords = 308,
} = {}) {
  const list = (Array.isArray(sentences) ? sentences : []).map(cleanText).filter(Boolean);
  if (!list.length) return [];
  let best = null;
  for (let start = 0; start < list.length; start += 1) {
    let words = 0;
    const hardLimit = Math.min(list.length, start + maxSentences);
    for (let end = start; end < hardLimit; end += 1) {
      words += countWords(list[end]);
      const count = end - start + 1;
      if (count < minSentences) continue;
      const inRange = words >= minWords && words <= maxWords;
      const score = (inRange ? 100000 : 0) + count * 100 - Math.abs(words - targetWords);
      if (!best || score > best.score) {
        best = { score, sentences: list.slice(start, end + 1), wordCount: words, inRange };
      }
      if (words > maxWords * 1.2 && count >= maxSentences) break;
    }
  }
  const chosen = best?.sentences || [];
  if (chosen.length < minSentences) {
    return list.length <= maxSentences ? list : list.slice(0, maxSentences);
  }
  return chosen;
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJson(url, { timeout = 12000 } = {}) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`公开 API 返回 ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw new Error("公开 API 请求超时");
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function wikiDate(date) {
  return `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${String(date.getUTCDate()).padStart(2, "0")}`;
}

async function fetchWikipediaFullExtract(title) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&redirects=1&titles=${encodeURIComponent(title)}`;
  const payload = await fetchJson(url, { timeout: 9000 });
  const pages = payload?.query?.pages;
  if (!pages || typeof pages !== "object") return "";
  return Object.values(pages).map((page) => page?.extract || "").join("\n");
}

export async function fetchWikipediaNewsArticle({ rotation = 0, excludeIds = [], difficulty = "B2" } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const offset = (rotation + attempt * 6) % 30;
    const date = new Date(Date.now() - offset * DAY_MS);
    const dateKey = date.toISOString().slice(0, 10);
    try {
      const payload = await fetchJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${wikiDate(date)}`, { timeout: 8000 });
      const featured = payload?.tfa || {};
      const title = cleanText(featured.titles?.normalized || featured.title || "Wikipedia Featured Article");
      const id = `wiki-${dateKey}-${hashText(title)}`;
      if (excludeIds.includes(id)) continue;
      const featuredTexts = usableSentences(featured.extract || "");
      let texts = selectLongPassageSentences(featuredTexts);
      let usedNews = false;
      let usedFullArticle = false;
      if (texts.length < LONG_PASSAGE_MIN_SENTENCES) {
        try {
          const fullText = await fetchWikipediaFullExtract(title);
          const fullSelection = selectLongPassageSentences(usableSentences(fullText));
          if (fullSelection.length > texts.length) {
            texts = fullSelection;
            usedFullArticle = true;
          }
        } catch {
          // The featured extract still works when the full-article API fails.
        }
      }
      if (texts.length < LONG_PASSAGE_MIN_SENTENCES) {
        const news = (payload?.news || []).map((item) => item.story || "");
        const combined = selectLongPassageSentences(usableSentences([featured.extract || "", ...news]));
        if (combined.length > texts.length) {
          texts = combined;
          usedNews = true;
        }
      }
      if (texts.length < LONG_PASSAGE_MIN_SENTENCES) continue;
      const sourceKind = usedFullArticle ? "Featured 全文" : usedNews ? "Featured + In the News" : "Featured";
      const label = `来源：Wikipedia ${sourceKind} · ${title} · ${dateKey}`;
      const sourceUrl = featured.content_urls?.desktop?.page || featured.content_urls?.mobile?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`;
      return normalizeDictationArticle(
        { title, sentences: texts.map((text) => ({ text })) },
        { id, topic: "news", difficulty, sourceKind: "wikipedia", sourceLabel: label, sourceUrl },
      );
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("Wikipedia Featured 暂无可用文章");
}

export async function fetchSpaceflightScienceArticle({ rotation = 0, excludeIds = [], difficulty = "B2" } = {}) {
  let lastError = null;
  try {
    const payload = await fetchJson("https://api.spaceflightnewsapi.net/v4/articles/?limit=20", { timeout: 12000 });
    const results = Array.isArray(payload?.results) ? payload.results.filter((item) => item?.summary && item?.title) : [];
    for (let attempt = 0; attempt < results.length; attempt += 1) {
      const item = results[(rotation + attempt) % results.length];
      const id = `spaceflight-${item.id}`;
      if (excludeIds.includes(id)) continue;
      let texts = selectLongPassageSentences(usableSentences(item.summary || ""));
      let usedWiki = "";
      const shortOnWords = countWords(texts.join(" ")) < LONG_PASSAGE_TARGET_MIN_WORDS;
      if (texts.length < LONG_PASSAGE_MIN_SENTENCES || shortOnWords) {
        const topic = SCIENCE_TOPICS[rotation % SCIENCE_TOPICS.length];
        try {
          const summary = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic)}`, { timeout: 8000 });
          const combined = selectLongPassageSentences(usableSentences([item.summary || "", summary.extract || ""]));
          if (combined.length > texts.length) {
            texts = combined;
            usedWiki = topic;
          }
        } catch {
          // A short Spaceflight summary stays usable if Wikipedia is unavailable.
        }
      }
      if (texts.length < LONG_PASSAGE_MIN_SENTENCES) continue;
      const date = cleanText(String(item.published_at || "").slice(0, 10));
      const label = `来源：Spaceflight News · ${cleanText(item.news_site || "NASA")}${date ? ` · ${date}` : ""}${usedWiki ? ` + Wikipedia · ${usedWiki}` : ""}`;
      return normalizeDictationArticle(
        { title: item.title, sentences: texts.map((text) => ({ text })) },
        { id, topic: "science", difficulty, sourceKind: "spaceflight", sourceLabel: label, sourceUrl: item.url || "" },
      );
    }
    throw new Error("Spaceflight News 暂无可用长摘要");
  } catch (error) {
    lastError = error;
    throw lastError;
  }
}

export function textsPreserved(before, after) {
  const beforeTexts = (Array.isArray(before) ? before : []).map((sentence) => sentence.text);
  const afterTexts = (Array.isArray(after) ? after : []).map((sentence) => sentence.text);
  return beforeTexts.length === afterTexts.length && beforeTexts.every((text, index) => text === afterTexts[index]);
}

const ANNOTATION_SCHEMA = {
  type: "OBJECT",
  properties: {
    sentences: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          chunks: { type: "ARRAY", items: { type: "STRING" } },
          zh: { type: "STRING" },
          listeningTrap: { type: "STRING" },
          keyExpr: {
            type: "OBJECT",
            properties: { phrase: { type: "STRING" }, zh: { type: "STRING" } },
            required: ["phrase", "zh"],
          },
        },
        required: ["chunks", "zh", "listeningTrap", "keyExpr"],
      },
    },
  },
  required: ["sentences"],
};

function buildAnnotationPrompt(sentences, difficulty) {
  return `You are annotating an English dictation passage for a Chinese learner at CEFR ${difficulty}.
The following sentences are REAL source quotations. You MUST preserve every sentence exactly, word for word, including punctuation and capitalisation. Never rewrite, shorten, correct or modernise the text. Return exactly one annotation object per sentence, in the same order.
For each sentence provide: chunks (natural thought groups that concatenate back to that exact sentence), zh (a faithful Simplified Chinese translation), listeningTrap (one short Simplified Chinese note about a real liaison, weak form, elision or dropped sound), and keyExpr (one useful modern expression from the sentence plus its Chinese meaning).
Return only JSON under the requested schema. Sentences:
${JSON.stringify(sentences)}`;
}

async function requestGeminiJson({ apiKey, prompt, schema, timeout = 45000 }) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${DICTATION_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error("Gemini Key 无效或没有生成权限。");
      if (response.status === 429) throw new Error("Gemini 请求过于频繁或额度不足。");
      throw new Error(`Gemini 标注服务暂时不可用（${response.status}）。`);
    }
    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
    if (!text.trim()) throw new Error("Gemini 没有返回标注内容。");
    return JSON.parse(text);
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Gemini 标注请求超时。");
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function annotateRealArticle(article, { apiKey, difficulty = article?.difficulty || "B2" } = {}) {
  const key = String(apiKey || "").trim();
  if (!key || !article?.sentences?.length) return { article, notice: "" };
  try {
    const payload = await requestGeminiJson({
      apiKey: key,
      prompt: buildAnnotationPrompt(article.sentences.map((sentence) => sentence.text), difficulty),
      schema: ANNOTATION_SCHEMA,
      timeout: 50000,
    });
    const annotated = Array.isArray(payload?.sentences) ? payload.sentences : [];
    if (!annotated.length) return { article, notice: "Gemini 没有返回标注，已保留真实原句与基础分句。" };
    const sentences = article.sentences.map((sentence, index) => {
      const item = annotated[index];
      return normalizeDictationSentence({ ...(item || {}), text: sentence.text }) || sentence;
    });
    const next = { ...article, sentences };
    if (!textsPreserved(article.sentences, next.sentences)) {
      return { article, notice: "标注结果改动了原句，已自动丢弃并保留真实原文。" };
    }
    return { article: next, notice: annotated.length < article.sentences.length ? "部分句子未返回标注，已保留基础分句。" : "" };
  } catch (error) {
    return { article, notice: `${error.message || "教学标注失败"} 已保留真实原句与基础分句。` };
  }
}

export async function enrichCustomArticle(article, { apiKey, difficulty = "B2" } = {}) {
  if (!apiKey) return { article, notice: "未配置 Gemini Key，先按原文盲听听写，翻译与陷阱留白。" };
  return annotateRealArticle(article, { apiKey, difficulty });
}

export function sliceArticleLength(article, lengthMode = "long") {
  if (!article) return null;
  const full = Array.isArray(article.fullSentences) && article.fullSentences.length
    ? article.fullSentences
    : article.sentences;
  const limit = lengthMode === "short" ? SHORT_WARMUP_SENTENCES : LONG_PASSAGE_MAX_SENTENCES;
  return {
    ...article,
    sentences: full.slice(0, limit),
    fullSentences: full.slice(),
    fullSentenceCount: full.length,
    lengthMode,
  };
}

export async function loadRealArticle({ apiKey = "", topic = "news", difficulty = "B2", rotation = 0, excludeIds = [], lengthMode = "long" } = {}) {
  let article = null;
  let notice = "";
  if (topic === "news") {
    try {
      article = await fetchWikipediaNewsArticle({ rotation, excludeIds, difficulty });
    } catch {
      article = createCuratedArticle("news", difficulty, { excludeIds, lengthMode });
      notice = "Wikipedia 实时抓取暂不可用，已切换到精选真实新闻原文。";
    }
  } else if (topic === "science") {
    try {
      article = await fetchSpaceflightScienceArticle({ rotation, excludeIds, difficulty });
    } catch {
      article = createCuratedArticle("science", difficulty, { excludeIds, lengthMode });
      notice = "Spaceflight News 实时抓取暂不可用，已切换到精选真实科普原文。";
    }
  } else {
    article = createCuratedArticle(topic, difficulty, { excludeIds, lengthMode });
  }
  if (!article) {
    article = createCuratedArticle(topic, difficulty, { excludeIds, lengthMode });
    notice = notice || "已切换到精选真实原文。";
  }
  article = sliceArticleLength(article, lengthMode);
  if (!article) throw new Error("暂时没有可用原文");
  const key = String(apiKey || "").trim();
  if (key) {
    const annotated = await annotateRealArticle(article, { apiKey: key, difficulty });
    article = annotated.article;
    if (annotated.notice) notice = [notice, annotated.notice].filter(Boolean).join(" ");
  } else if (!notice) {
    notice = "未配置 Gemini Key：真实原文可盲听，意群为基础切分，翻译与陷阱留白。";
  }
  return { article, notice };
}

const SCORE_DIMENSION_KEYS = ["accent", "fluency", "intonation", "accuracy"];
export const SCORE_DIMENSION_LABELS = {
  accent: "口音与发音清晰度",
  fluency: "流利度与语速",
  intonation: "语调与连读弱读",
  accuracy: "准确度与完整度",
};

const SCORE_SCHEMA = {
  type: "OBJECT",
  properties: {
    overall: { type: "INTEGER" },
    grade: { type: "STRING" },
    summary: { type: "STRING" },
    dimensions: {
      type: "OBJECT",
      properties: {
        accent: { type: "OBJECT", properties: { score: { type: "INTEGER" }, comment: { type: "STRING" } }, required: ["score", "comment"] },
        fluency: { type: "OBJECT", properties: { score: { type: "INTEGER" }, comment: { type: "STRING" } }, required: ["score", "comment"] },
        intonation: { type: "OBJECT", properties: { score: { type: "INTEGER" }, comment: { type: "STRING" } }, required: ["score", "comment"] },
        accuracy: { type: "OBJECT", properties: { score: { type: "INTEGER" }, comment: { type: "STRING" } }, required: ["score", "comment"] },
      },
      required: ["accent", "fluency", "intonation", "accuracy"],
    },
    wordTips: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { word: { type: "STRING" }, issue: { type: "STRING" }, fix: { type: "STRING" } },
        required: ["word", "issue", "fix"],
      },
    },
    highlight: { type: "STRING" },
    nextGoal: { type: "STRING" },
  },
  required: ["overall", "grade", "summary", "dimensions", "wordTips", "highlight", "nextGoal"],
};

export function cleanAudioMimeType(mimeType) {
  const base = String(mimeType || "").split(";")[0].trim().toLowerCase();
  if (["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav"].includes(base)) return base;
  return "audio/webm";
}

export async function blobToBase64(blob) {
  if (!blob) return "";
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        resolve(result.includes(",") ? result.split(",").pop() : result);
      };
      reader.onerror = () => reject(new Error("无法读取录音数据"));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return globalThis.btoa(binary);
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function gradeFor(score) {
  if (score >= 92) return "A";
  if (score >= 86) return "A-";
  if (score >= 80) return "B+";
  if (score >= 74) return "B";
  if (score >= 68) return "B-";
  if (score >= 60) return "C+";
  if (score >= 50) return "C";
  return "D";
}

export function normalizeShadowingScore(payload) {
  const dimensions = {};
  for (const key of SCORE_DIMENSION_KEYS) {
    const entry = payload?.dimensions?.[key] || {};
    dimensions[key] = {
      score: clampScore(entry.score),
      comment: cleanText(entry.comment),
    };
  }
  const dimensionAverage = Math.round(SCORE_DIMENSION_KEYS.reduce((sum, key) => sum + dimensions[key].score, 0) / SCORE_DIMENSION_KEYS.length);
  const overall = payload?.overall === undefined || payload?.overall === null ? dimensionAverage : clampScore(payload.overall);
  const wordTips = (Array.isArray(payload?.wordTips) ? payload.wordTips : [])
    .filter((tip) => tip && typeof tip === "object")
    .slice(0, 3)
    .map((tip) => ({ word: cleanText(tip.word), issue: cleanText(tip.issue), fix: cleanText(tip.fix) }))
    .filter((tip) => tip.word);
  return {
    overall,
    grade: cleanText(payload?.grade).slice(0, 4) || gradeFor(overall),
    summary: cleanText(payload?.summary) || "这次跟读已经留下一条可比较的轨迹。",
    dimensions,
    wordTips,
    highlight: cleanText(payload?.highlight) || "你完整地跟下了这一段。",
    nextGoal: cleanText(payload?.nextGoal) || "下一遍先放慢半拍，把每个意群的首词咬清楚。",
  };
}

export function scoreDelta(current, previous) {
  const currentValue = Math.round(Number(current) || 0);
  if (previous === null || previous === undefined || Number.isNaN(Number(previous))) {
    return { delta: 0, direction: "same", label: "首次评分" };
  }
  const delta = currentValue - Math.round(Number(previous) || 0);
  return {
    delta,
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
    label: delta > 0 ? `+${delta} 分 ↑` : delta < 0 ? `${delta} 分 ↓` : "持平",
  };
}

export async function scoreShadowingRecording({ apiKey, audioBlob, mimeType, article, recordingDuration = 0, referenceDuration = 0 } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) return { ok: false, error: "请先在设置中填入 Gemini Key，再使用 AI 口音打分。" };
  if (!audioBlob) return { ok: false, error: "还没有可评分的录音。" };
  const cleanMime = cleanAudioMimeType(mimeType);
  let audioBase64 = "";
  try {
    audioBase64 = await blobToBase64(audioBlob);
  } catch {
    return { ok: false, error: "无法读取这段录音，请重新录一遍。" };
  }
  if (!audioBase64) return { ok: false, error: "这段录音是空的，请重新录一遍。" };
  const originalText = (article?.sentences || []).map((sentence) => sentence.text).join(" ");
  const prompt = `You are an English pronunciation and shadowing coach. Listen to the learner's recording and score how well they shadowed this exact passage.

ORIGINAL PASSAGE (do not correct or rewrite it):
"""${originalText}"""

Learner recording duration: ${Number(recordingDuration || 0).toFixed(1)} seconds.
Reference recording duration: ${Number(referenceDuration || 0).toFixed(1)} seconds.

Score the learner on four dimensions, each 0-100: accent (pronunciation clarity and individual sounds), fluency (pace, pauses and connected speech), intonation (stress, rhythm, linking and weak forms), accuracy (how completely and correctly they reproduced the original words).
Also give an overall score 0-100, a letter grade, a one-sentence Chinese summary, 2-3 concrete word tips (word, issue, fix), one Chinese highlight sentence, and one concrete next goal for the next take. Be specific, honest and encouraging. Return only the JSON shape requested by the schema.`;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${DICTATION_MODEL}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { inlineData: { mimeType: cleanMime, data: audioBase64 } },
            { text: prompt },
          ],
        }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: SCORE_SCHEMA,
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return { ok: false, error: "Gemini Key 无效或没有评分权限。" };
      if (response.status === 429) return { ok: false, error: "AI 口音评分请求过于频繁或额度不足，请稍后再试。" };
      return { ok: false, error: `AI 口音评分暂时不可用（${response.status}）。` };
    }
    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
    if (!text.trim()) return { ok: false, error: "AI 没有返回评分内容，请再试一次。" };
    return { ok: true, score: normalizeShadowingScore(JSON.parse(text)), mimeType: cleanMime };
  } catch (error) {
    return {
      ok: false,
      error: error.name === "AbortError" ? "AI 口音评分超时，请稍后再试。" : "AI 口音评分失败，请检查网络后重试。",
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function dictationFavoriteCard(article, sentence, index) {
  const phrase = cleanText(sentence?.keyExpr?.phrase);
  if (!phrase) return null;
  return {
    id: `dict-${hashText((article?.id || "article") + ":" + index + ":" + phrase)}`,
    type: "coach_gem",
    native_way: phrase,
    meaning_zh: cleanText(sentence?.keyExpr?.zh),
    tip_zh: cleanText(sentence?.zh),
    example_from_coach: cleanText(sentence?.text),
    category: "精听表达",
    source: "dictation",
  };
}

// Split a passage into 5-sentence pre-synthesis runs. A 14-sentence long
// passage becomes 3 runs (5 + 5 + 4); each run is rendered as one continuous
// TTS turn so the joined buffer still sounds like a single broadcast.
export function passageSegments(sentences, { sentencesPerSegment = PASSAGE_SEGMENT_SENTENCES } = {}) {
  const list = (Array.isArray(sentences) ? sentences : [])
    .map((sentence) => cleanText(typeof sentence === "string" ? sentence : sentence?.text))
    .filter(Boolean);
  const size = Math.max(1, Math.floor(Number(sentencesPerSegment) || PASSAGE_SEGMENT_SENTENCES));
  const groups = [];
  for (let start = 0; start < list.length; start += size) {
    const items = list.slice(start, start + size);
    groups.push({
      index: groups.length,
      start,
      end: start + items.length - 1,
      sentences: items,
      text: items.join(" "),
    });
  }
  return groups;
}

export function joinPassageSegments(chunks, {
  sampleRate = 24000,
  gapSeconds = PASSAGE_SEGMENT_BREATH_SECONDS,
} = {}) {
  return joinAudioSamplesWithGaps(chunks, { sampleRate, gapSeconds });
}

// Streaming Step 1 playback: start audio after roughly 0.3s of the first
// segment is buffered, then append every later PCM chunk onto one Web Audio
// timeline while the remaining segments keep synthesising in the background.
export const STREAM_FIRST_CHUNK_SECONDS = 0.3;
export const STREAM_SEGMENT_GAP_SECONDS = 0.3;
export const STREAM_LEAD_SECONDS = 0.12;
export const STREAM_RESYNC_LEAD_SECONDS = 0.02;

function concatSamples(parts) {
  const total = (Array.isArray(parts) ? parts : []).reduce((sum, part) => sum + (part?.length || 0), 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const part of Array.isArray(parts) ? parts : []) {
    if (!part?.length) continue;
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

// Dependency-injected streamer so the relay rules stay unit-testable without a
// browser: synthesizeSegment supplies PCM through onChunk/onTurnComplete and
// scheduleChunk receives the exact AudioContext start time for every chunk.
export function createPassageStreamer({
  segments = [],
  sampleRate = 24000,
  rate = 1,
  leadSeconds = STREAM_LEAD_SECONDS,
  firstChunkSeconds = STREAM_FIRST_CHUNK_SECONDS,
  segmentGapSeconds = STREAM_SEGMENT_GAP_SECONDS,
  getNow = () => 0,
  synthesizeSegment,
  scheduleChunk,
  onStarted,
  onSegmentComplete,
  onComplete,
  onError,
} = {}) {
  const list = (Array.isArray(segments) ? segments : []).filter((segment) => segment && segment.text);
  const safeRate = Math.max(0.25, Number(rate) || 1);
  const firstChunkSamples = Math.max(1, Math.round(firstChunkSeconds * sampleRate));
  const segmentChunks = list.map(() => []);
  let pending = [];
  let pendingSamples = 0;
  let started = false;
  let stopped = false;
  let finished = false;
  let nextStartTime = 0;
  let currentSegment = -1;
  let activeCancel = null;
  let activeResolve = null;
  const gapApplied = new Set();

  function now() {
    const value = Number(getNow());
    return Number.isFinite(value) ? value : 0;
  }

  function flush(force = false) {
    if (stopped || !pending.length) return false;
    if (!started) {
      if (!force && pendingSamples < firstChunkSamples) return false;
      started = true;
      nextStartTime = now() + Math.max(0, Number(leadSeconds) || 0);
      onStarted?.({ at: nextStartTime, segmentIndex: currentSegment });
    }
    let scheduled = 0;
    for (const samples of pending) {
      if (!samples?.length) continue;
      if (currentSegment > 0 && !gapApplied.has(currentSegment)) {
        gapApplied.add(currentSegment);
        nextStartTime = Math.max(nextStartTime, now() + STREAM_RESYNC_LEAD_SECONDS) + Math.max(0, segmentGapSeconds);
      }
      const duration = samples.length / sampleRate / safeRate;
      const startAt = Math.max(nextStartTime, now() + STREAM_RESYNC_LEAD_SECONDS);
      scheduleChunk?.({ samples, startAt, rate: safeRate, duration, segmentIndex: currentSegment });
      nextStartTime = startAt + duration;
      scheduled += 1;
    }
    pending = [];
    pendingSamples = 0;
    return scheduled > 0;
  }

  function runSegment(index) {
    return new Promise((resolve, reject) => {
      currentSegment = index;
      let settled = false;
      const settle = (error) => {
        if (settled) return;
        settled = true;
        activeResolve = null;
        activeCancel = null;
        if (error) reject(error);
        else resolve();
      };
      activeResolve = () => settle(null);
      if (stopped) {
        settle(null);
        return;
      }
      const handle = synthesizeSegment?.({
        segment: list[index],
        index,
        onChunk(samples) {
          if (stopped || settled || !samples?.length) return;
          segmentChunks[index].push(samples);
          pending.push(samples);
          pendingSamples += samples.length;
          flush(false);
        },
        onTurnComplete() {
          if (stopped || settled) {
            settle(null);
            return;
          }
          flush(true);
          onSegmentComplete?.({ index, segment: list[index] });
          settle(null);
        },
        onError(error) {
          if (stopped) {
            settle(null);
            return;
          }
          settle(error || new Error("分段原声中断"));
        },
      });
      activeCancel = typeof handle?.cancel === "function" ? () => handle.cancel() : null;
      if (stopped) activeCancel?.();
    });
  }

  async function run() {
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (stopped) return null;
        await runSegment(index);
      }
      if (stopped) return null;
      finished = true;
      flush(true);
      const segmentBuffers = segmentChunks.map(concatSamples);
      const samples = joinAudioSamplesWithGaps(segmentBuffers, { sampleRate, gapSeconds: segmentGapSeconds });
      onComplete?.({ samples, segmentBuffers, totalSamples: samples.length, totalDuration: samples.length / sampleRate });
      return samples;
    } catch (error) {
      if (!stopped) onError?.(error);
      return null;
    } finally {
      activeCancel = null;
    }
  }

  return {
    start: run,
    stop() {
      if (stopped) return;
      stopped = true;
      pending = [];
      pendingSamples = 0;
      const cancel = activeCancel;
      activeCancel = null;
      cancel?.();
      const resolve = activeResolve;
      activeResolve = null;
      resolve?.();
    },
    isStarted: () => started,
    isStopped: () => stopped,
    isFinished: () => finished,
    getReceivedSamples() {
      return joinAudioSamplesWithGaps(segmentChunks.map(concatSamples), { sampleRate, gapSeconds: segmentGapSeconds });
    },
    getNextStartTime: () => nextStartTime,
  };
}

export function completedArticleCount(progress) {
  const completed = Array.isArray(progress?.completed) ? progress.completed : [];
  return new Set(completed.map((entry) => entry.id).filter(Boolean)).size;
}

// Ten-article challenge without the old hard ceiling: every 10 completed
// passages start a new round while the badge row still lights the current one.
export function challengeProgress(progress, {
  goal = TEN_ARTICLE_GOAL,
  libraryTotal = CORPUS_LIBRARY_SIZE,
} = {}) {
  const safeGoal = Math.max(1, Math.floor(Number(goal) || TEN_ARTICLE_GOAL));
  const total = Math.min(Math.max(0, Math.floor(Number(libraryTotal) || CORPUS_LIBRARY_SIZE)), completedArticleCount(progress));
  return {
    round: Math.floor(total / safeGoal) + 1,
    inRound: total % safeGoal,
    total,
    goal: safeGoal,
    libraryTotal,
  };
}

export function progressCount(progress) {
  return completedArticleCount(progress);
}

export function addCompletionToProgress(progress, entry) {
  const completed = Array.isArray(progress?.completed) ? progress.completed.slice() : [];
  const index = completed.findIndex((item) => item.id === entry.id);
  if (index >= 0) completed[index] = { ...completed[index], ...entry };
  else completed.unshift(entry);
  return { version: 1, completed: completed.slice(0, 50) };
}
