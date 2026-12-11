// Background "review copilot" for live calls.
// It runs on gemini-3.5-flash-lite over plain REST, completely outside the audio
// pipeline, so a slow or failed request can never stall the conversation.

export const COPILOT_MODEL = "gemini-3.5-flash-lite";
export const COPILOT_TIMEOUT_MS = 12000;

const EMPTY_RECAST = Object.freeze({
  needsRecast: false,
  user_said: "",
  native_way: "",
  tip_zh: "",
  category: "",
});

const EMPTY_GEM = Object.freeze({
  hasGem: false,
  expression: "",
  meaning_zh: "",
  tip_zh: "",
  example_from_coach: "",
  category: "",
});

const CATEGORY_RECAST = ["搭配", "语气", "句型", "用词", "发音相关表达"];
const CATEGORY_GEM = ["习语", "搭配", "句型", "语气", "用词"];

const DIFFICULTY_HINTS = {
  B1: "B1 learner: prioritize high-frequency, simple, speakable fixes. Keep the recast short and easy to reuse.",
  B2: "B2 learner: upgrade collocations, linking and tone so the sentence sounds naturally fluent, not textbook.",
  C1: "C1 learner: sharpen nuance, register and idiomatic precision; only suggest genuinely more native wording.",
};

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

export function normalizeRecastAnalysis(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_RECAST };
  const result = {
    needsRecast: raw.needsRecast === true,
    user_said: clean(raw.user_said),
    native_way: clean(raw.native_way),
    tip_zh: clean(raw.tip_zh),
    category: clean(raw.category) || "地道表达",
  };
  if (!result.needsRecast || !result.user_said || !result.native_way || !result.tip_zh) {
    return { ...EMPTY_RECAST };
  }
  return result;
}

export function normalizeGemAnalysis(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_GEM };
  const result = {
    hasGem: raw.hasGem === true,
    expression: clean(raw.expression),
    meaning_zh: clean(raw.meaning_zh),
    tip_zh: clean(raw.tip_zh),
    example_from_coach: clean(raw.example_from_coach),
    category: clean(raw.category) || "教练金句",
  };
  if (!result.hasGem || !result.expression || !result.meaning_zh || !result.tip_zh) {
    return { ...EMPTY_GEM };
  }
  return result;
}

const RECAST_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    needsRecast: { type: "boolean" },
    user_said: { type: "string" },
    native_way: { type: "string" },
    tip_zh: { type: "string" },
    category: { type: "string", enum: CATEGORY_RECAST },
  },
  required: ["needsRecast", "user_said", "native_way", "tip_zh", "category"],
};

const GEM_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    hasGem: { type: "boolean" },
    expression: { type: "string" },
    meaning_zh: { type: "string" },
    tip_zh: { type: "string" },
    example_from_coach: { type: "string" },
    category: { type: "string", enum: CATEGORY_GEM },
  },
  required: ["hasGem", "expression", "meaning_zh", "tip_zh", "example_from_coach", "category"],
};

function difficultyHint(difficulty) {
  return DIFFICULTY_HINTS[difficulty] || DIFFICULTY_HINTS.B2;
}

function extractJSON(payload) {
  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(cleaned);
}

async function requestCopilotJSON(apiKey, prompt, schema) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${COPILOT_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), COPILOT_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0.35,
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return extractJSON(await response.json());
  } catch {
    // The copilot is a silent background enhancer: network or quota failures
    // must never surface as call interruptions.
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function analyzeUserTurnForRecast({
  apiKey,
  userText,
  difficulty,
  topicTitle,
  existingRecasts = [],
} = {}) {
  const text = clean(userText);
  const key = String(apiKey || "").trim();
  if (!key || !text) return { ...EMPTY_RECAST };
  const previous = (Array.isArray(existingRecasts) ? existingRecasts : [])
    .map((item) => clean(typeof item === "string" ? item : item?.native_way))
    .filter(Boolean)
    .slice(-12);
  const prompt = `You are Cadence's meticulous recast copilot. A live voice coach just heard one learner turn and may have missed a correction; review it now, silently.

${difficultyHint(difficulty)}
Topic: ${clean(topicTitle) || "everyday conversation"}
Learner said: ${JSON.stringify(text)}
Earlier recasts already shown (never repeat them): ${JSON.stringify(previous)}

Decide whether there is a clearly better native way to express exactly the same meaning.
needsRecast = true when the learner's sentence has any grammar slip, Chinglish, unnatural collocation, stiff tone, or a more idiomatic native alternative — even a small collocation, rhythm or tone upgrade counts. Use false only when the wording is already natural, the fragment is too short to judge, or your suggestion would merely duplicate an earlier recast.
Rules:
- Preserve the learner's intended meaning exactly; never invent new content or a new topic.
- native_way must be one natural, speakable English sentence (18 words or fewer), never a lecture or explanation.
- tip_zh is one short Simplified Chinese note about the nuance or collocation, 30 Chinese characters or fewer.
- category must be exactly one of ${CATEGORY_RECAST.join(" / ")}.
- user_said must quote the learner's wording as given.
Return the JSON object only.`;
  return normalizeRecastAnalysis(await requestCopilotJSON(key, prompt, RECAST_RESPONSE_SCHEMA));
}

export async function extractCoachExpressions({
  apiKey,
  coachText,
  difficulty,
  existingPhrases = [],
} = {}) {
  const text = clean(coachText);
  const key = String(apiKey || "").trim();
  if (!key || !text) return { ...EMPTY_GEM };
  const previous = (Array.isArray(existingPhrases) ? existingPhrases : [])
    .map((item) => clean(typeof item === "string" ? item : item?.native_way || item?.english))
    .filter(Boolean)
    .slice(-30);
  const prompt = `You curate at most one learning highlight from one spoken turn of an English conversation coach. Review the turn silently and pick only what a learner would genuinely want to reuse.

${difficultyHint(difficulty)}
Coach just said: ${JSON.stringify(text)}
Expressions and highlights already shown (never repeat them): ${JSON.stringify(previous)}

hasGem = true only when the coach used a genuinely valuable, reusable expression: a natural idiom, a vivid collocation, a useful sentence pattern, or a tactful phrase worth learning. Set false when the turn is plain or generic, mostly filler, too basic, merely repeats an existing item, or the wording is not worth a card.
Rules:
- expression must be copied verbatim from the coach text and be 12 words or fewer.
- meaning_zh is a concise Simplified Chinese meaning.
- tip_zh is one practical usage note in Simplified Chinese, 30 Chinese characters or fewer.
- example_from_coach must be the exact sentence from the coach turn that contains the expression.
- category must be exactly one of ${CATEGORY_GEM.join(" / ")}.
Return the JSON object only.`;
  return normalizeGemAnalysis(await requestCopilotJSON(key, prompt, GEM_RESPONSE_SCHEMA));
}
