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

const OFFLINE_ARTICLES = {
  news: {
    title: "Library hours stretch into the evening",
    sentences: [
      {
        text: "The city's public libraries are extending their opening hours to nine in the evening.",
        chunks: ["The city's public libraries", "are extending their opening hours", "to nine in the evening."],
        zh: "市立公共图书馆将开放时间延长到晚上九点。",
        listeningTrap: "extending their 连读成 /ɪkˈstendɪŋ ðeər/，their 的 th 轻而快，不要漏掉。",
        keyExpr: { phrase: "extend opening hours", zh: "延长开放时间" },
      },
      {
        text: "The change follows a six-month pilot that drew thousands of after-work visitors.",
        chunks: ["The change follows a six-month pilot", "that drew thousands of after-work visitors."],
        zh: "这一变化源于一项为期六个月的试点，试点吸引了数千名下班后的访客。",
        listeningTrap: "six-month pilot 中 t 与 p 相邻，别自己加一个元音；after-work 连读成 /ˈæftərwɜːrk/。",
        keyExpr: { phrase: "follow a pilot", zh: "在一项试点之后推出" },
      },
      {
        text: "Officials say the later closing time gives residents a quiet place to study and unwind.",
        chunks: ["Officials say the later closing time", "gives residents a quiet place", "to study and unwind."],
        zh: "官员表示，更晚的闭馆时间给居民提供了一个安静学习、放松的地方。",
        listeningTrap: "gives residents a 三个词连贯，/z/ 与 /r/ 之间不要断开；study and unwind 的 and 会弱读。",
        keyExpr: { phrase: "a quiet place to unwind", zh: "一个安静放松的地方" },
      },
      {
        text: "The extra hours will initially apply to five branches in the city centre.",
        chunks: ["The extra hours", "will initially apply", "to five branches in the city centre."],
        zh: "延长后的开放时间最初将适用于市中心的五家分馆。",
        listeningTrap: "initially 重音在第二音节 /ɪˈnɪʃəli/；apply to 连读成 /əˈplaɪ tə/。",
        keyExpr: { phrase: "initially apply to", zh: "最初适用于" },
      },
      {
        text: "A small café area in each building will stay open alongside the reading rooms.",
        chunks: ["A small café area in each building", "will stay open", "alongside the reading rooms."],
        zh: "每栋建筑里的小咖啡区将与阅览室一同保持开放。",
        listeningTrap: "café area 连读成 /kæˈfeɪ ˈeriə/；alongside 的重音在第二音节。",
        keyExpr: { phrase: "alongside the reading rooms", zh: "与阅览室一同开放" },
      },
      {
        text: "Residents can check the new timetable on the council's website.",
        chunks: ["Residents can check the new timetable", "on the council's website."],
        zh: "居民可以在市议会网站上查看新的开放时间表。",
        listeningTrap: "can 在句中弱读成 /kən/；council's website 的 s 与 w 连读。",
        keyExpr: { phrase: "check the timetable", zh: "查看时间表" },
      },
    ],
  },
  science: {
    title: "Why city trees cool the streets",
    sentences: [
      {
        text: "Trees cool city streets by releasing water vapour through their leaves.",
        chunks: ["Trees cool city streets", "by releasing water vapour", "through their leaves."],
        zh: "树木通过叶片释放水蒸气，为城市街道降温。",
        listeningTrap: "releasing water 连读，water 的美式发音带闪音 /ˈwɔːtər/；through their 的 th 连续出现。",
        keyExpr: { phrase: "release water vapour", zh: "释放水蒸气" },
      },
      {
        text: "This process, known as transpiration, works a little like sweating.",
        chunks: ["This process, known as transpiration,", "works a little like sweating."],
        zh: "这个过程叫作蒸腾作用，原理有点像出汗。",
        listeningTrap: "process, known as 中 known as 连读成 /noʊn əz/；transpiration 重音在第三音节。",
        keyExpr: { phrase: "known as", zh: "被称为" },
      },
      {
        text: "A single mature tree can move dozens of litres of water into the air each day.",
        chunks: ["A single mature tree", "can move dozens of litres of water", "into the air each day."],
        zh: "一棵成熟的树每天能把数十升水送入空气中。",
        listeningTrap: "dozens of 弱读成 /ˈdʌzənz əv/；litres of water 中 of 的 v 很轻。",
        keyExpr: { phrase: "dozens of litres", zh: "数十升" },
      },
      {
        text: "The shade from its branches also keeps asphalt and concrete from heating up.",
        chunks: ["The shade from its branches", "also keeps asphalt and concrete", "from heating up."],
        zh: "树枝投下的阴影也能阻止沥青和混凝土升温。",
        listeningTrap: "asphalt and concrete 三词连读，and 弱读；heating up 有连读 /ˈhiːtɪŋ ʌp/。",
        keyExpr: { phrase: "keep something from heating up", zh: "防止某物升温" },
      },
      {
        text: "Researchers found that streets with continuous tree cover were several degrees cooler.",
        chunks: ["Researchers found", "that streets with continuous tree cover", "were several degrees cooler."],
        zh: "研究人员发现，拥有连续树冠的街道温度低了好几度。",
        listeningTrap: "found that 中 d 与 th 相接，只做口型不重读；continuous 重音在第二音节。",
        keyExpr: { phrase: "continuous tree cover", zh: "连续的树冠覆盖" },
      },
      {
        text: "Planting the right species in the right place matters as much as planting more trees.",
        chunks: ["Planting the right species in the right place", "matters as much as", "planting more trees."],
        zh: "在合适的地方种合适的树种，和种更多的树同样重要。",
        listeningTrap: "matters as much as 连成一片，as 弱读；species 的 /ʃ/ 不要发成 /s/。",
        keyExpr: { phrase: "matters as much as", zh: "和……同样重要" },
      },
    ],
  },
  interview: {
    title: "A chef on learning to slow down",
    sentences: [
      {
        text: "I used to think a busy kitchen was the only place I could feel at home.",
        chunks: ["I used to think", "a busy kitchen was the only place", "I could feel at home."],
        zh: "我以前觉得，忙碌的厨房是我唯一能感到自在的地方。",
        listeningTrap: "used to 读成 /ˈjuːstə/，d 不单独发音；could feel 的 d 与 f 相接很轻。",
        keyExpr: { phrase: "feel at home", zh: "感到自在、宾至如归" },
      },
      {
        text: "Then I opened a tiny restaurant with just eight tables and everything changed.",
        chunks: ["Then I opened a tiny restaurant", "with just eight tables", "and everything changed."],
        zh: "后来我开了一家只有八张桌子的小餐馆，一切都变了。",
        listeningTrap: "opened a 连读成 /ˈoʊpənd ə/；just eight 的 t 与 e 连读。",
        keyExpr: { phrase: "everything changed", zh: "一切都变了" },
      },
      {
        text: "Honestly, I had to learn to slow down before the food started to taste better.",
        chunks: ["Honestly, I had to learn to slow down", "before the food", "started to taste better."],
        zh: "说实话，我得先学会慢下来，食物的味道才开始变好。",
        listeningTrap: "had to 读成 /ˈhætə/；started to 的 d 与 t 合成一个轻促的音。",
        keyExpr: { phrase: "slow down", zh: "放慢节奏" },
      },
      {
        text: "Now I spend more time talking to the farmers who grow what we serve.",
        chunks: ["Now I spend more time", "talking to the farmers", "who grow what we serve."],
        zh: "现在我会花更多时间和种植我们所供应食材的农民聊天。",
        listeningTrap: "talking to 连读成 /ˈtɔːkɪŋ tə/；what we 的 t 与 w 连接。",
        keyExpr: { phrase: "grow what we serve", zh: "种植我们所供应的食材" },
      },
      {
        text: "That connection shows up on the plate in ways I never expected.",
        chunks: ["That connection shows up on the plate", "in ways I never expected."],
        zh: "这种联系以我从未想过的方式呈现在餐盘上。",
        listeningTrap: "shows up on 连成 /ʃoʊz ʌp ɑːn/；never expected 的 r 与 e 连读。",
        keyExpr: { phrase: "show up on the plate", zh: "呈现在餐盘上" },
      },
      {
        text: "The business is smaller, but the team is happier and the guests can feel it.",
        chunks: ["The business is smaller,", "but the team is happier", "and the guests can feel it."],
        zh: "生意规模小了，但团队更快乐，客人也能感受到。",
        listeningTrap: "but the 的 t 几乎不发音；guests can 的 ts 与 k 相接。",
        keyExpr: { phrase: "the guests can feel it", zh: "客人能感受到" },
      },
    ],
  },
  ted: {
    title: "The quiet power of small habits",
    sentences: [
      {
        text: "Most of us believe that big changes require big decisions.",
        chunks: ["Most of us believe", "that big changes", "require big decisions."],
        zh: "我们大多数人都相信，巨大的改变需要巨大的决定。",
        listeningTrap: "Most of us 连读成 /moʊst əv əs/；require 重音在第二音节。",
        keyExpr: { phrase: "require big decisions", zh: "需要重大的决定" },
      },
      {
        text: "But the research tells a different story.",
        chunks: ["But the research", "tells a different story."],
        zh: "但研究讲述的是另一个故事。",
        listeningTrap: "But the 的 t 轻到几乎消失；tells a 连读成 /telz ə/。",
        keyExpr: { phrase: "tell a different story", zh: "说明另一种情况" },
      },
      {
        text: "Small habits, repeated consistently, shape far more of our lives than occasional bursts of effort.",
        chunks: ["Small habits, repeated consistently,", "shape far more of our lives", "than occasional bursts of effort."],
        zh: "持续重复的小习惯，对我们生活的影响远大于偶尔的努力爆发。",
        listeningTrap: "far more of 连读；bursts of effort 中 of 弱读，effort 重音在第一音节。",
        keyExpr: { phrase: "occasional bursts of effort", zh: "偶尔的努力爆发" },
      },
      {
        text: "The trick is to make the first step almost too easy to skip.",
        chunks: ["The trick is to make the first step", "almost too easy to skip."],
        zh: "诀窍在于把第一步做得简单到几乎无法跳过。",
        listeningTrap: "trick is to 连读成 /trɪk ɪz tə/；too easy 之间加一个轻微的 /w/ 过渡。",
        keyExpr: { phrase: "too easy to skip", zh: "简单到难以跳过" },
      },
      {
        text: "When a habit is tied to something you already do, it becomes part of the day.",
        chunks: ["When a habit is tied to something", "you already do,", "it becomes part of the day."],
        zh: "当一个习惯与你已经在做的事情绑在一起，它就会成为日常的一部分。",
        listeningTrap: "tied to 读成 /taɪd tə/；becomes part of 的 ts 与 p 相接。",
        keyExpr: { phrase: "be tied to something", zh: "与某事绑定" },
      },
      {
        text: "Over time, those tiny choices can change how we work, learn and live.",
        chunks: ["Over time,", "those tiny choices can change", "how we work, learn and live."],
        zh: "随着时间推移，这些微小的选择能改变我们工作、学习和生活的方式。",
        listeningTrap: "Over time 连读成 /ˈoʊvər taɪm/；choices can 的 s 与 k 相接。",
        keyExpr: { phrase: "tiny choices", zh: "微小的选择" },
      },
    ],
  },
};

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

function normalizeChunks(text, chunks) {
  const source = cleanText(text);
  const list = Array.isArray(chunks) ? chunks.map(cleanText).filter(Boolean) : [];
  const reconstructed = list.join(" ").replace(/\s+/g, " ").trim().toLowerCase();
  const normalizedText = source.toLowerCase();
  if (!list.length || (reconstructed !== normalizedText && !normalizedText.includes(reconstructed))) {
    return [source];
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
    source: meta.source || "gemini",
    sentences,
  };
}

export function createOfflineArticle(topicId = "news", difficulty = "B2") {
  const topic = TOPIC_IDS.has(topicId) ? topicId : "news";
  const source = OFFLINE_ARTICLES[topic];
  return normalizeDictationArticle(
    { title: source.title, sentences: source.sentences },
    {
      id: `offline-${topic}-${difficulty}`,
      topic,
      difficulty,
      source: "offline",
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
      source: "custom",
      title: "我的精听原文",
    },
  );
  if (article) article.topicLabel = "自定义原文";
  return article;
}

const DICTATION_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    sentences: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          chunks: { type: "ARRAY", items: { type: "STRING" } },
          zh: { type: "STRING" },
          listeningTrap: { type: "STRING" },
          keyExpr: {
            type: "OBJECT",
            properties: { phrase: { type: "STRING" }, zh: { type: "STRING" } },
            required: ["phrase", "zh"],
          },
        },
        required: ["text", "chunks", "zh", "listeningTrap", "keyExpr"],
      },
    },
  },
  required: ["title", "sentences"],
};

function buildGenerationPrompt(topicId, difficulty) {
  const topic = DICTATION_TOPICS.find((item) => item.id === topicId) || DICTATION_TOPICS[0];
  return `You are an English dictation editor for a Chinese learner at CEFR ${difficulty}.
Write one coherent, factual, natural English passage for the topic "${topic.label}" (${topic.id}).
Requirements:
- Exactly 6 or 7 sentences, roughly 90-150 words total, about 1-2 minutes when read aloud.
- This is a dictation passage: every sentence must be worth hearing twice and contain natural connected speech.
- Each sentence needs: text (the exact sentence), chunks (natural thought groups that concatenate back to the text), zh (a faithful Simplified Chinese translation), listeningTrap (one short Simplified Chinese note naming a real liaison, weak form, elision or dropped sound), keyExpr (one useful modern expression from the sentence plus its Chinese meaning).
- Do not use markdown, labels, or extra commentary. Return only the JSON shape requested by the schema.`;
}

function buildAnnotationPrompt(sentences, difficulty) {
  return `You are an English dictation editor preparing a custom passage for a Chinese learner at CEFR ${difficulty}.
Annotate each sentence below without changing its text, order or punctuation.
For every sentence provide chunks (natural thought groups), zh (faithful Simplified Chinese translation), listeningTrap (one short Simplified Chinese note about a real liaison, weak form, elision or dropped sound), and keyExpr (one useful modern expression and its Chinese meaning).
Return only JSON. Sentences:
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
          temperature: 0.65,
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error("Gemini Key 无效或没有生成权限。");
      if (response.status === 429) throw new Error("Gemini 请求过于频繁或额度不足。");
      throw new Error(`Gemini 精听选材暂时不可用（${response.status}）。`);
    }
    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
    if (!text.trim()) throw new Error("Gemini 没有返回精听内容。");
    return JSON.parse(text);
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Gemini 精听选材超时。");
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function generateDictationArticle({ apiKey, topic = "news", difficulty = "B2" } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) return { article: createOfflineArticle(topic, difficulty), notice: "未配置 Gemini Key，已使用离线精选短文。" };
  try {
    const payload = await requestGeminiJson({
      apiKey: key,
      prompt: buildGenerationPrompt(topic, difficulty),
      schema: DICTATION_SCHEMA,
    });
    const article = normalizeDictationArticle(payload, {
      topic,
      difficulty,
      source: "gemini",
    });
    if (!article) throw new Error("Gemini 返回的精听内容不完整。");
    return { article, notice: "" };
  } catch (error) {
    return {
      article: createOfflineArticle(topic, difficulty),
      notice: `${error.message || "精听选材失败"} 已切换到离线精选短文。`,
    };
  }
}

export async function enrichCustomArticle(article, { apiKey, difficulty = "B2" } = {}) {
  const key = String(apiKey || "").trim();
  if (!key || !article?.sentences?.length) return { article, notice: key ? "" : "未配置 Gemini Key，先按原文盲听听写。" };
  try {
    const payload = await requestGeminiJson({
      apiKey: key,
      prompt: buildAnnotationPrompt(article.sentences.map((sentence) => sentence.text), difficulty),
      schema: DICTATION_SCHEMA,
      timeout: 50000,
    });
    const annotated = Array.isArray(payload?.sentences) ? payload.sentences : [];
    const sentences = article.sentences.map((sentence, index) => {
      const item = annotated[index];
      const normalized = normalizeDictationSentence({ ...item, text: sentence.text });
      return normalized || sentence;
    });
    return {
      article: { ...article, sentences },
      notice: annotated.length ? "" : "Gemini 没有返回完整注解，已保留原文。",
    };
  } catch (error) {
    return { article, notice: `${error.message || "自动补全失败"} 已保留原文，可继续盲听。` };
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
