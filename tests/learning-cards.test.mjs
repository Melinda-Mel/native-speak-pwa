import test from "node:test";
import assert from "node:assert/strict";

import {
  cardType,
  countLearningCards,
  isDuplicateCard,
  renderLearningCard,
  shouldStickToBottom,
  textsAreSimilar,
} from "../js/learning-cards.js";
import {
  analyzeUserTurnForRecast,
  extractCoachExpressions,
  normalizeGemAnalysis,
  normalizeRecastAnalysis,
} from "../js/coach-copilot.js";
import {
  clearKeyVerified,
  deleteCustomPersona,
  deleteSession,
  getActivePersonaId,
  getCustomPersonas,
  getFavorites,
  getSessions,
  isFavorite,
  isKeyVerified,
  markKeyVerified,
  saveActivePersonaId,
  saveApiKey,
  saveSession,
  saveZhipuApiKey,
  toggleFavorite,
  updateCustomPersona,
  upsertCustomPersona,
} from "../js/store.js";
import {
  createCustomPersona,
  findPersona,
  normalizeCustomPersona,
  personaBackground,
  PRESET_PERSONAS,
  validatePersonaDraft,
} from "../js/personas.js";
import { buildCoachOpeningInstruction, buildSystemInstruction } from "../js/gemini-live.js";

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

const fakeIcon = (name) => `[icon:${name}]`;

test("dedupe detects punctuation, curly-apostrophe and near-identical wording", () => {
  const cards = [
    { type: "recast", native_way: "I'm looking forward to it." },
    { type: "coach_gem", native_way: "break the ice" },
  ];
  assert.equal(isDuplicateCard(cards, { type: "recast", native_way: "i’m looking forward to it" }), true);
  assert.equal(isDuplicateCard(cards, { type: "recast", native_way: "looking forward to it" }), true);
  assert.equal(isDuplicateCard(cards, { type: "recast", native_way: "That sounds like a plan." }), false);
  assert.equal(isDuplicateCard(cards, { type: "coach_gem", native_way: "Break the ice!" }), true);
  assert.equal(isDuplicateCard(cards, { type: "coach_gem", native_way: "I'm looking forward to it." }), false);
  assert.equal(isDuplicateCard(cards, { type: "recast", native_way: "" }), true);
});

test("legacy cards without a type behave as recasts", () => {
  assert.equal(cardType({}), "recast");
  assert.equal(cardType({ type: "coach_gem" }), "coach_gem");
  assert.deepEqual(countLearningCards([{ id: "1" }, { id: "2", type: "coach_gem" }]), { recasts: 1, gems: 1 });
});

test("text similarity matches a Live recast back to a learner turn", () => {
  assert.equal(textsAreSimilar("I really like it", "I very like it"), true);
  assert.equal(textsAreSimilar("I really like it", "The weather is lovely today"), false);
  assert.equal(textsAreSimilar("That's a fair point.", "That is a fair point"), true);
});

test("copilot JSON normalization rejects incomplete results", () => {
  assert.deepEqual(
    normalizeRecastAnalysis({}),
    { needsRecast: false, user_said: "", native_way: "", tip_zh: "", category: "" },
  );
  assert.equal(normalizeRecastAnalysis({ needsRecast: true, user_said: "I very like it", native_way: "", tip_zh: "x" }).needsRecast, false);
  const recast = normalizeRecastAnalysis({
    needsRecast: true,
    user_said: "I very like it",
    native_way: "I really like it",
    tip_zh: "用 really 更自然",
    category: "用词",
  });
  assert.deepEqual(recast, {
    needsRecast: true,
    user_said: "I very like it",
    native_way: "I really like it",
    tip_zh: "用 really 更自然",
    category: "用词",
  });
  assert.equal(normalizeGemAnalysis({ hasGem: true, expression: "break the ice", meaning_zh: "", tip_zh: "x" }).hasGem, false);
  assert.equal(normalizeGemAnalysis({
    hasGem: true,
    expression: "break the ice",
    meaning_zh: "打破僵局",
    tip_zh: "初次见面时用",
    example_from_coach: "Let me break the ice.",
    category: "习语",
  }).hasGem, true);
});

test("live feed sticks to the bottom only within the 60px threshold", () => {
  const base = { scrollHeight: 1200, clientHeight: 500, scrollTop: 600 };
  assert.equal(shouldStickToBottom({ ...base, scrollTop: 700 }), true);
  assert.equal(shouldStickToBottom({ ...base, scrollTop: 640 }), true);
  assert.equal(shouldStickToBottom({ ...base, scrollTop: 639 }), false);
  assert.equal(shouldStickToBottom({ scrollHeight: 0, clientHeight: 0, scrollTop: 0 }), true);
  assert.equal(shouldStickToBottom(undefined), true);
});

test("live recast card and coach gem card render with distinct markup", () => {
  const recast = {
    id: "r1",
    type: "recast",
    user_said: "I very like it",
    native_way: "I really like it",
    tip_zh: "really 更自然",
    category: "用词",
  };
  const gem = {
    id: "g1",
    type: "coach_gem",
    native_way: "That's a fair point.",
    meaning_zh: "这话说得在理。",
    tip_zh: "表示认同对方观点",
    example_from_coach: "That's a fair point.",
    category: "习语",
  };

  const liveRecast = renderLearningCard(recast, { context: "live", icon: fakeIcon });
  assert.match(liveRecast, /class="recast-card"/);
  assert.doesNotMatch(liveRecast, /coach-gem-card/);
  assert.match(liveRecast, /data-listen-recast="r1"/);
  assert.match(liveRecast, /data-favorite="r1"/);

  const liveGem = renderLearningCard(gem, { context: "live", icon: fakeIcon });
  assert.match(liveGem, /coach-gem-card/);
  assert.match(liveGem, /教练刚用了/);
  assert.match(liveGem, /That&#39;s a fair point\./);
  assert.match(liveGem, /这话说得在理。/);
  assert.match(liveGem, /表示认同对方观点/);
  assert.match(liveGem, /data-listen-recast="g1"/);
  assert.match(liveGem, /data-favorite="g1"/);

  const reviewRecast = renderLearningCard(recast, { context: "review", sessionId: "s1", topicTitle: "窗口期", icon: fakeIcon });
  assert.match(reviewRecast, /review-recast/);
  assert.match(reviewRecast, /card-type-tag is-recast">地道改写/);
  assert.doesNotMatch(reviewRecast, /教练刚用了/);

  const reviewGem = renderLearningCard(gem, { context: "review", sessionId: "s1", topicTitle: "窗口期", icon: fakeIcon });
  assert.match(reviewGem, /coach-gem-review/);
  assert.match(reviewGem, /card-type-tag is-gem">教练金句/);
  assert.match(reviewGem, /data-session-id="s1"/);
  assert.match(reviewGem, /data-topic-title="窗口期"/);
  assert.doesNotMatch(reviewGem, /教练刚用了/);
});

test("copilot posts JSON-mode generateContent and normalizes replies", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.ok(body.generationConfig.responseSchema);
    const payload = calls.length === 1
      ? {
        needsRecast: true,
        user_said: "I very like it",
        native_way: "I really like it",
        tip_zh: "really 更自然",
        category: "用词",
      }
      : {
        hasGem: true,
        expression: "break the ice",
        meaning_zh: "打破僵局",
        tip_zh: "初次见面时用",
        example_from_coach: "Let me break the ice.",
        category: "习语",
      };
    return {
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    };
  };
  try {
    const recast = await analyzeUserTurnForRecast({
      apiKey: "test-key",
      userText: "I very like it",
      difficulty: "B2",
      topicTitle: "Cafe chat",
    });
    assert.equal(recast.needsRecast, true);
    assert.equal(recast.native_way, "I really like it");
    assert.match(calls[0].url, /models\/gemini-3\.5-flash-lite:generateContent\?key=test-key/);
    assert.match(JSON.parse(calls[0].options.body).contents[0].parts[0].text, /I very like it/);
    assert.match(JSON.parse(calls[0].options.body).contents[0].parts[0].text, /Cafe chat/);

    const gem = await extractCoachExpressions({
      apiKey: "test-key",
      coachText: "Let me break the ice first.",
      difficulty: "B2",
      existingPhrases: ["small talk"],
    });
    assert.equal(gem.hasGem, true);
    assert.equal(gem.expression, "break the ice");
    assert.match(JSON.parse(calls[1].options.body).contents[0].parts[0].text, /small talk/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("copilot failures degrade to empty results instead of throwing", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  try {
    assert.equal((await analyzeUserTurnForRecast({ apiKey: "k", userText: "I very like it" })).needsRecast, false);
    assert.equal((await extractCoachExpressions({ apiKey: "k", coachText: "Let me break the ice." })).hasGem, false);
    assert.equal((await analyzeUserTurnForRecast({ apiKey: "", userText: "hello there" })).needsRecast, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sessions store mixed cards and normalize legacy recasts", () => {
  saveSession({
    id: "session-1",
    topicTitle: "Small talk",
    endedAt: new Date().toISOString(),
    duration: 90,
    recasts: [
      { id: "legacy", user_said: "a", native_way: "b", tip_zh: "c", category: "d" },
      { id: "gem", type: "coach_gem", native_way: "break the ice", meaning_zh: "打破僵局", tip_zh: "开场用" },
    ],
  });
  const [session] = getSessions();
  assert.equal(session.recasts[0].type, "recast");
  assert.equal(session.recasts[1].type, "coach_gem");
  assert.deepEqual(countLearningCards(session.recasts), { recasts: 1, gems: 1 });
});

test("favorites persist coach gems and keep legacy entries readable", () => {
  const gem = {
    id: "gem-1",
    type: "coach_gem",
    native_way: "break the ice",
    meaning_zh: "打破僵局",
    tip_zh: "初次见面时用",
    example_from_coach: "Let me break the ice.",
    category: "习语",
  };
  assert.equal(toggleFavorite(gem, "session-1", "Small talk"), true);
  const [favorite] = getFavorites();
  assert.equal(favorite.type, "coach_gem");
  assert.equal(favorite.meaning_zh, "打破僵局");
  assert.equal(favorite.sessionId, "session-1");
  assert.equal(isFavorite("gem-1"), true);
  assert.equal(toggleFavorite(gem, "session-1", "Small talk"), false);
  assert.equal(isFavorite("gem-1"), false);

  storage.setItem("cadence_favorites", JSON.stringify([{ id: "old", native_way: "an old recast" }]));
  assert.equal(getFavorites()[0].type, "recast");
});

test("deleting a session also removes its gem favorites", () => {
  const gem = {
    id: "gem-2",
    type: "coach_gem",
    native_way: "a blessing in disguise",
    meaning_zh: "因祸得福",
    tip_zh: "看事情的两面",
    category: "习语",
  };
  saveSession({ id: "session-2", topicTitle: "Topic", endedAt: new Date().toISOString(), duration: 10, recasts: [gem] });
  toggleFavorite(gem, "session-2", "Topic");
  assert.equal(deleteSession("session-2"), true);
  assert.equal(getFavorites().length, 0);
});

test("three preset coaches carry 3D artwork, accent and recommended voice", () => {
  assert.equal(PRESET_PERSONAS.length, 3);
  const byId = Object.fromEntries(PRESET_PERSONAS.map((persona) => [persona.id, persona]));
  assert.equal(byId.cadence.voice, "Aoede");
  assert.equal(byId.hermione.voice, "Kore");
  assert.equal(byId.elon.voice, "Fenrir");
  assert.equal(byId.hermione.accent, "#9B3B48");
  assert.equal(byId.elon.accent, "#3B6E9C");
  for (const persona of PRESET_PERSONAS) {
    assert.match(persona.avatar, /^images\/personas\/.+-avatar\.jpg$/);
    assert.match(persona.background, /^images\/personas\/.+-bg\.jpg$/);
  }
  assert.equal(findPersona("missing", []).id, "cadence");
  assert.equal(personaBackground({}), "images/personas/cadence-bg.jpg");
});

test("custom persona drafts validate and persist with local artwork", () => {
  assert.equal(validatePersonaDraft({ name: "", persona: "松弛幽默" }).ok, false);
  assert.equal(validatePersonaDraft({ name: "Mira", persona: "" }).ok, false);
  const draft = validatePersonaDraft({ name: "  Mira  ", persona: "住在大理的数字游民，松弛幽默", voice: "Kore" });
  assert.equal(draft.ok, true);
  assert.equal(draft.value.name, "Mira");
  assert.equal(draft.value.voice, "Kore");

  const custom = createCustomPersona({ id: "custom-mira", ...draft.value });
  assert.equal(custom.preset, false);
  assert.match(custom.accent, /^#[0-9A-F]{6}$/i);
  assert.equal(upsertCustomPersona(custom).id, "custom-mira");
  saveActivePersonaId("custom-mira");
  assert.equal(getActivePersonaId(), "custom-mira");
  assert.equal(getCustomPersonas().length, 1);
  assert.equal(findPersona("custom-mira", getCustomPersonas()).name, "Mira");

  const updated = updateCustomPersona("custom-mira", { avatar: "https://example.com/a.jpg", background: "https://example.com/b.jpg" });
  assert.equal(updated.avatar, "https://example.com/a.jpg");
  assert.equal(getCustomPersonas()[0].background, "https://example.com/b.jpg");
  assert.equal(deleteCustomPersona("custom-mira"), true);
  assert.equal(getCustomPersonas().length, 0);

  const normalized = normalizeCustomPersona({ id: "legacy", name: "Old Coach", persona: "dry humour" });
  assert.equal(normalized.label, "自定义教练");
  assert.match(normalized.style, /Old Coach/);
});

test("system instruction and opening inject the selected persona while protecting recast quality", () => {
  const topic = {
    topicTitle: "Small talk at a café",
    topicPrompt: "Talk about your weekend.",
    coachOpening: "So, what did you get up to this weekend?",
    phrases: [{ id: "p1", english: "That sounds like a plan.", meaningZh: "听起来不错" }],
  };
  const preferences = { difficulty: "B2", scenario: "daily" };
  const hermione = findPersona("hermione", []);
  const instruction = buildSystemInstruction(topic, preferences, hermione);
  assert.match(instruction, /You are Hermione/);
  assert.match(instruction, /Honestly/);
  assert.match(instruction, /high-density/i);
  assert.match(instruction, /modern, real, everyday spoken English/);
  assert.match(instruction, /log_recast/);
  assert.match(instruction, /Small talk at a café/);

  const defaultInstruction = buildSystemInstruction(topic, preferences);
  assert.match(defaultInstruction, /You are Cadence/);

  const opening = buildCoachOpeningInstruction(topic, findPersona("elon", []));
  assert.match(opening, /You are Elon/);
  assert.match(opening, /what did you get up to this weekend/);
});

test("saved keys stay ready and verified status survives reloads until the key changes", () => {
  assert.equal(isKeyVerified("gemini"), false);
  assert.equal(isKeyVerified("zhipu"), false);

  saveApiKey("unit-test-gemini-alpha");
  markKeyVerified("gemini");
  assert.equal(isKeyVerified("gemini"), true);
  saveApiKey("unit-test-gemini-alpha");
  assert.equal(isKeyVerified("gemini"), true);
  saveApiKey("unit-test-gemini-beta");
  assert.equal(isKeyVerified("gemini"), false);

  saveZhipuApiKey("unit-test-zhipu-alpha");
  markKeyVerified("zhipu");
  assert.equal(isKeyVerified("zhipu"), true);
  saveZhipuApiKey("unit-test-zhipu-beta");
  assert.equal(isKeyVerified("zhipu"), false);

  markKeyVerified("gemini");
  assert.equal(clearKeyVerified("gemini"), true);
  assert.equal(isKeyVerified("gemini"), false);
  saveApiKey("");
  saveZhipuApiKey("");
});
