// Pure helpers and content for the four-step dictation workout. No DOM access
// here so the diffing, segmentation and challenge rules stay unit-testable.

export const DICTATION_MODEL = "gemini-3.5-flash-lite";
export const TEN_ARTICLE_GOAL = 10;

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

// Twelve real excerpts from public speeches, interviews and open knowledge
// sources. The texts are kept as exact quotations; only the teaching
// annotations are added later (and Gemini is never allowed to rewrite them).
export const CURATED_LIBRARY = [
  {
    id: "curated-ted-jobs-2005",
    topic: "ted",
    title: "Stay hungry, stay foolish",
    speaker: "Steve Jobs",
    year: 2005,
    sourceLabel: "来源：Stanford 2005 · Steve Jobs",
    sourceUrl: "https://news.stanford.edu/2005/06/12/youve-got-find-love-jobs-says/",
    sentences: [
      "I am honored to be with you today at your commencement from one of the finest universities in the world.",
      "I never graduated from college.",
      "Truth be told, this is the closest I've ever gotten to a college graduation.",
      "Today I want to tell you three stories from my life.",
      "That's it.",
      "No big deal.",
      "Just three stories.",
    ],
  },
  {
    id: "curated-ted-emma-watson-2014",
    topic: "ted",
    title: "Gender equality is your issue too",
    speaker: "Emma Watson",
    year: 2014,
    sourceLabel: "来源：UN HeForShe 2014 · Emma Watson",
    sourceUrl: "https://www.unwomen.org/en/news/stories/2014/9/emma-watson-speech-at-the-heforshe-campaign-launch",
    sentences: [
      "I am reaching out to you because I need your help.",
      "We want to end gender inequality, and to do this we need everyone involved.",
      "This is the first campaign of its kind at the UN.",
      "We want to try and galvanize as many men and boys as possible to be advocates for change.",
      "And we don't just want to talk about it, we want to make sure it is tangible.",
    ],
  },
  {
    id: "curated-ted-jk-rowling-2008",
    topic: "ted",
    title: "The fringe benefits of failure",
    speaker: "J.K. Rowling",
    year: 2008,
    sourceLabel: "来源：Harvard 2008 · J.K. Rowling",
    sourceUrl: "https://news.harvard.edu/gazette/story/2008/06/text-of-j-k-rowling-speech/",
    sentences: [
      "It is impossible to live without failing at something, unless you live so cautiously that you might as well not have lived at all—in which case, you fail by default.",
      "The knowledge that you have emerged wiser and stronger from setbacks means that you are, ever after, secure in your ability to survive.",
      "You will never truly know yourself, or the strength of your relationships, until both have been tested by adversity.",
      "Such knowledge is a true gift, for all that it is painfully won, and it has been worth more than any qualification I ever earned.",
      "So given a Time Turner, I would tell my 21-year-old self that personal happiness lies in knowing that life is not a check-list of acquisition or achievement.",
    ],
  },
  {
    id: "curated-interview-feynman-1981",
    topic: "interview",
    title: "The pleasure of finding things out",
    speaker: "Richard Feynman",
    year: 1981,
    sourceLabel: "来源：BBC 1981 · Richard Feynman",
    sourceUrl: "https://www.bbc.co.uk/programmes/p018dvyg",
    sentences: [
      "I have a friend who's an artist and he's sometimes taken a view which I don't agree with very well.",
      "He'll hold up a flower and say 'look how beautiful it is,' and I'll agree.",
      "Then he says 'I as an artist can see how beautiful this is but you as a scientist take this all apart and it becomes a dull thing,' and I think that he's kind of nutty.",
      "First of all, the beauty that he sees is available to other people and to me too, I believe.",
      "Although I may not be quite as refined aesthetically as he is, I can appreciate the beauty of a flower.",
      "At the same time, I see much more about the flower than he sees.",
      "I could imagine the cells in there, the complicated actions inside, which also have a beauty.",
    ],
  },
  {
    id: "curated-interview-michelle-obama-2016",
    topic: "interview",
    title: "When they go low, we go high",
    speaker: "Michelle Obama",
    year: 2016,
    sourceLabel: "来源：DNC 2016 · Michelle Obama",
    sourceUrl: "https://www.npr.org/2016/07/25/487409276/transcript-michelle-obamas-speech-at-the-democratic-national-convention",
    sentences: [
      "When they go low, we go high.",
      "That is the story of this country.",
      "That is the story of generations of people who felt the lash of bondage, the shame of servitude, the sting of segregation, but who kept on striving and hoping and doing what needed to be done so that today I wake up every morning in a house that was built by slaves.",
      "And I watch my daughters, two beautiful, intelligent, black young women, playing with their dogs on the White House lawn.",
      "And because of Hillary Clinton, my daughters and all our sons and daughters now take for granted that a woman can be president of the United States.",
    ],
  },
  {
    id: "curated-interview-elon-musk-2012",
    topic: "interview",
    title: "Reason from first principles",
    speaker: "Elon Musk",
    year: 2012,
    sourceLabel: "来源：Foundation 20 · Elon Musk",
    sourceUrl: "https://www.youtube.com/watch?v=JVH2nH5S6Vk",
    sentences: [
      "I think it's important to reason from first principles rather than by analogy.",
      "The normal way we conduct our lives is we reason by analogy.",
      "We are doing this because it's like something else that was done, or it is like what other people are doing.",
      "With first principles you boil things down to the most fundamental truths you can imagine and then reason up from there.",
      "That takes a lot more mental energy.",
    ],
  },
  {
    id: "curated-news-hurricane-frances",
    topic: "news",
    title: "Hurricane Frances reaches Florida",
    year: 2004,
    sourceLabel: "来源：Wikipedia Featured · Hurricane Frances · 2026-12-11",
    sourceUrl: "https://en.wikipedia.org/wiki/Hurricane_Frances",
    sentences: [
      "Hurricane Frances was the second of four Atlantic hurricanes to affect the U.S. state of Florida during the 2004 season.",
      "A deadly and destructive tropical cyclone, Frances also struck the Bahamas and other portions of the Southeastern United States.",
      "A Cape Verde hurricane, it formed on August 25 from a tropical wave in the tropical Atlantic Ocean.",
      "Within 18 hours of developing, the depression strengthened into Tropical Storm Frances, the sixth named storm of the season.",
      "By late the next day, Frances attained hurricane status, and it strengthened further to a major hurricane by August 27.",
      "On the following day, Frances became a Category 4 hurricane on the Saffir-Simpson scale, attaining maximum sustained winds of 145 mph (230 km/h).",
      "At the time, the hurricane was passing about 135 mi (215 km) north of Saint Thomas, U.S. Virgin Islands.",
    ],
  },
  {
    id: "curated-news-map",
    topic: "news",
    title: "How maps shape the modern world",
    sourceLabel: "来源：Wikipedia Featured · Map · 2026-12-06",
    sourceUrl: "https://en.wikipedia.org/wiki/Map",
    sentences: [
      "A map is a representation or abstraction of geographic reality.",
      "Maps are used for a wide range of purposes, including navigation, scientific research, governance, and warfare.",
      "A common use is route planning, which enables users to find their way to their destination.",
      "Specialized maps called charts are used for nautical navigation and aviation.",
      "Scientists use maps to organize spatial data in fields such as geology, meteorology, seismology and demographics.",
      "Governments use maps for administrative functions such as census, electoral districts, property taxation, dispatching police, and coordinating disaster relief.",
      "Military and security organizations use maps for mission planning, surveillance, border management, logistics, and intelligence analysis.",
    ],
  },
  {
    id: "curated-news-fremantle-prison",
    topic: "news",
    title: "Fremantle Prison closes its gates",
    year: 1991,
    sourceLabel: "来源：Wikipedia Featured · Fremantle Prison · 2026-11-29",
    sourceUrl: "https://en.wikipedia.org/wiki/Fremantle_Prison",
    sentences: [
      "Fremantle Prison, sometimes referred to as Fremantle Gaol or Fremantle Jail, is a former Australian prison and World Heritage Site in Fremantle, Western Australia.",
      "The site includes the prison cellblocks, gatehouse, perimeter walls, cottages, and tunnels.",
      "It was initially used to hold convicts transported from Britain, but was transferred to the colonial government in 1886 for use for locally sentenced prisoners.",
      "Royal Commissions in 1898 and 1911 instigated some reform to the prison system, but significant changes did not begin until the 1960s.",
      "The government department in charge of the prison underwent several reorganisations in the 1970s and 1980s, but the culture of Fremantle Prison was resistant to change.",
      "Growing prisoner discontent culminated in a 1988 riot with guards taken hostage and a fire that caused $1.8 million worth of damage.",
      "The prison closed in 1991, replaced by the new maximum-security Casuarina Prison.",
    ],
  },
  {
    id: "curated-science-photosynthesis",
    topic: "science",
    title: "How photosynthesis powers life",
    sourceLabel: "来源：Wikipedia · Photosynthesis",
    sourceUrl: "https://en.wikipedia.org/wiki/Photosynthesis",
    sentences: [
      "Photosynthesis is a system of biological processes by which photopigment-bearing autotrophic organisms, such as most plants, algae and cyanobacteria, convert light energy—typically from sunlight—into the chemical energy necessary to fuel their metabolism.",
      "The term photosynthesis usually refers to oxygenic photosynthesis, a process that releases oxygen as a byproduct of water splitting.",
      "Photosynthetic organisms store the converted chemical energy within the bonds of intracellular organic compounds, typically carbohydrates like sugars, starches, phytoglycogen and cellulose.",
      "When needing to use this stored energy, an organism's cells then metabolize the organic compounds through cellular respiration.",
      "Photosynthesis plays a critical role in producing and maintaining the oxygen content of the Earth's atmosphere, and it supplies most of the biological energy necessary for complex life on Earth.",
      "Some organisms also perform anoxygenic photosynthesis, which does not produce oxygen.",
    ],
  },
  {
    id: "curated-science-black-hole",
    topic: "science",
    title: "What is a black hole?",
    sourceLabel: "来源：Wikipedia · Black hole",
    sourceUrl: "https://en.wikipedia.org/wiki/Black_hole",
    sentences: [
      "A black hole is an astronomical body so compact that its gravity prevents anything, including light, from escaping.",
      "Albert Einstein's theory of general relativity, which describes gravitation as the curvature of spacetime, predicts that any sufficiently compact mass will form a black hole.",
      "The boundary of no escape is called the event horizon.",
      "In general relativity, crossing a black hole's event horizon traps an object inside but produces no locally detectable change.",
      "General relativity also predicts that every black hole should have a central singularity, where the curvature of spacetime is infinite.",
      "Objects whose gravitational fields are too strong for light to escape were first considered in the 18th century.",
      "In 1916, the first solution of general relativity that would characterise a black hole was found.",
    ],
  },
  {
    id: "curated-science-jwst",
    topic: "science",
    title: "The James Webb Space Telescope",
    sourceLabel: "来源：Wikipedia · James Webb Space Telescope",
    sourceUrl: "https://en.wikipedia.org/wiki/James_Webb_Space_Telescope",
    sentences: [
      "The James Webb Space Telescope (JWST) is a space telescope designed to conduct infrared astronomy.",
      "It is the largest telescope in space, and is equipped with high-resolution and high-sensitivity instruments, allowing it to view objects too old, distant, or faint for the Hubble Space Telescope.",
      "This enables investigations across many fields of astronomy and cosmology, such as observation of the first stars and the formation of the first galaxies, and detailed atmospheric characterization of potentially habitable exoplanets.",
      "Despite Webb's mirror diameter being 2.7 times larger than that of the Hubble Space Telescope, it produces images of comparable resolution because it observes in the infrared spectrum, which has longer wavelengths than the Hubble's visible spectrum.",
      "The longer the wavelength the telescope is designed to observe, the larger the information-gathering surface required to achieve the desired resolution.",
      "The Webb was launched on 25 December 2021 on an Ariane 5 rocket from Kourou, French Guiana.",
      "In January 2022, it arrived at its destination, a solar orbit near the Sun–Earth L2 Lagrange point, about 1.5 million kilometers (930,000 mi) from Earth.",
    ],
  },
];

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
    .slice(0, 12);
  if (!sentences.length) return null;
  const topic = TOPIC_IDS.has(meta.topic) ? meta.topic : "news";
  const difficulty = ["B1", "B2", "C1"].includes(meta.difficulty) ? meta.difficulty : "B2";
  return {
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
  };
}

function curatedPool(topicId) {
  const topic = TOPIC_IDS.has(topicId) ? topicId : "news";
  return CURATED_LIBRARY.filter((entry) => entry.topic === topic);
}

export function createCuratedArticle(topicId = "news", difficulty = "B2", { excludeIds = [] } = {}) {
  const topic = TOPIC_IDS.has(topicId) ? topicId : "news";
  const pool = curatedPool(topic);
  const fresh = pool.filter((entry) => !excludeIds.includes(entry.id));
  const entry = (fresh.length ? fresh : pool)[0];
  return normalizeDictationArticle(
    { title: entry.title, sentences: entry.sentences.map((text) => ({ text })) },
    {
      id: entry.id,
      topic,
      difficulty,
      sourceKind: "curated",
      sourceLabel: entry.sourceLabel,
      sourceUrl: entry.sourceUrl,
      speaker: entry.speaker,
      year: entry.year,
    },
  );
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

function usableSentences(parts, limit = 7) {
  const seen = new Set();
  const output = [];
  for (const raw of Array.isArray(parts) ? parts : [parts]) {
    for (const piece of splitIntoSentences(stripHtml(raw))) {
      const text = cleanText(piece).replace(/\s*\[…\]$/, "");
      if (text.length < 18 || text.length > 300) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      output.push(text);
      if (output.length >= limit) return output;
    }
  }
  return output;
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
      let texts = usableSentences(featured.extract || "");
      let usedNews = false;
      if (texts.length < 5) {
        const news = (payload?.news || []).map((item) => item.story || "");
        texts = usableSentences([featured.extract || "", ...news]);
        usedNews = texts.length > usableSentences(featured.extract || "").length;
      }
      if (texts.length < 5) continue;
      const label = `来源：Wikipedia ${usedNews ? "Featured + In the News" : "Featured"} · ${title} · ${dateKey}`;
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
      let texts = usableSentences(item.summary || "");
      let usedWiki = "";
      if (texts.length < 5) {
        const topic = SCIENCE_TOPICS[rotation % SCIENCE_TOPICS.length];
        try {
          const summary = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic)}`, { timeout: 8000 });
          const combined = usableSentences([item.summary || "", summary.extract || ""]);
          if (combined.length > texts.length) {
            texts = combined;
            usedWiki = topic;
          }
        } catch {
          // A short Spaceflight summary stays usable if Wikipedia is unavailable.
        }
      }
      if (texts.length < 5) continue;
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

export async function loadRealArticle({ apiKey = "", topic = "news", difficulty = "B2", rotation = 0, excludeIds = [] } = {}) {
  let article = null;
  let notice = "";
  if (topic === "news") {
    try {
      article = await fetchWikipediaNewsArticle({ rotation, excludeIds, difficulty });
    } catch {
      article = createCuratedArticle("news", difficulty, { excludeIds });
      notice = "Wikipedia 实时抓取暂不可用，已切换到精选真实新闻原文。";
    }
  } else if (topic === "science") {
    try {
      article = await fetchSpaceflightScienceArticle({ rotation, excludeIds, difficulty });
    } catch {
      article = createCuratedArticle("science", difficulty, { excludeIds });
      notice = "Spaceflight News 实时抓取暂不可用，已切换到精选真实科普原文。";
    }
  } else {
    article = createCuratedArticle(topic, difficulty, { excludeIds });
  }
  if (!article) {
    article = createCuratedArticle(topic, difficulty, { excludeIds });
    notice = notice || "已切换到精选真实原文。";
  }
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

export function progressCount(progress) {
  const completed = Array.isArray(progress?.completed) ? progress.completed : [];
  return Math.min(TEN_ARTICLE_GOAL, new Set(completed.map((entry) => entry.id).filter(Boolean)).size);
}

export function addCompletionToProgress(progress, entry) {
  const completed = Array.isArray(progress?.completed) ? progress.completed.slice() : [];
  const index = completed.findIndex((item) => item.id === entry.id);
  if (index >= 0) completed[index] = { ...completed[index], ...entry };
  else completed.unshift(entry);
  return { version: 1, completed: completed.slice(0, 50) };
}
