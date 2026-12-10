import { getDailyTopic, localDateKey, saveDailyTopic } from "./store.js";

export const DIFFICULTIES = [
  { value: "B1", label: "B1 顺畅开口" },
  { value: "B2", label: "B2 自然流利" },
  { value: "C1", label: "C1 母语地道" },
];

export const SCENARIOS = [
  { value: "daily", label: "日常闲聊" },
  { value: "work", label: "职场沟通" },
  { value: "travel", label: "旅行生活" },
  { value: "opinion", label: "深度观点" },
  { value: "emotion", label: "情绪表达" },
];

const SCENE_CONTENT = {
  daily: {
    topics: {
      B1: ["The joy of a slow morning", "聊聊一个不用赶时间的早晨。你通常会做什么？哪些小事会让你心情变好？", "What does your ideal slow morning look like? Mine usually starts with coffee and absolutely no alarms."],
      B2: ["The art of a good tangent", "从最近的一件小事聊起，看它把对话带到哪里。练习自然接话、补充细节和转移话题。", "What’s something small that made your day a little better recently? I’ll start—mine was finding a bakery I’d never noticed before."],
      C1: ["Why ordinary days stay with us", "谈论平凡日常为什么有时比大事件更难忘，用细节、语气和联想讲出个人感受。", "Do you find that oddly ordinary moments sometimes stay with you longer than big occasions? Tell me about one."],
    },
    phrases: [
      ["It’s been one of those days.", "今天状况不断／挺有滋味的一天。", "语气可正可负，后面接一件具体小事，对方就自然懂了。", "It’s been one of those days—nothing major, just lots of little surprises."],
      ["That rings a bell.", "听起来有点印象。", "比 I remember 更轻，表示模糊印象而非记得一清二楚。", "The café’s name rings a bell, but I can’t quite place it."],
      ["I’m just winding down.", "我正慢慢放松下来。", "适合晚上不想继续安排活动时，不必解释成“很累”。", "I’m just winding down with a podcast and some tea."],
      ["That’s a nice change of pace.", "换个节奏真不错。", "用来评价与平常不同、让人新鲜或放松的体验。", "Cooking at home was a nice change of pace."],
      ["I didn’t mean to bring the mood down.", "我不是故意扫兴的。", "分享沉重话题后自然缓和气氛，比 Sorry 更具体。", "I didn’t mean to bring the mood down—there was a funny ending, too."],
      ["There’s more to it than that.", "事情没那么简单／还有别的原因。", "温和补充背景，避免直接反驳对方。", "There’s more to it than that; we’d also planned to see an old friend."],
      ["You just made me think of something.", "你刚让我想到一件事。", "顺着对方的话自然转入相关故事的好接话句。", "You just made me think of something that happened last weekend."],
    ],
  },
  work: {
    topics: {
      B1: ["A better way to start the week", "分享你的工作周如何开始，练习说明优先级、寻求配合和给出简单更新。", "What’s the first thing you usually do when your workweek begins?"],
      B2: ["The meeting that could have been an email", "谈一次低效会议或沟通经历，练习委婉表达不同意见、澄清重点和推动行动。", "When was the last time a meeting genuinely earned its place in your calendar?"],
      C1: ["The invisible work behind good work", "讨论那些不显眼却决定成果质量的工作，练习表达分寸、认可与组织洞察。", "What kind of work tends to go unnoticed in your field, even though everything depends on it?"],
    },
    phrases: [
      ["Let’s take a step back.", "我们先退一步看看整体。", "讨论过细或卡住时，温和地拉回全局。", "Let’s take a step back and look at what we’re trying to solve."],
      ["Just to play devil’s advocate…", "我只是换个反方角度看看……", "提前说明不是唱反调，能让不同意见更柔和。", "Just to play devil’s advocate, what if the deadline moved instead?"],
      ["We’re on the same page.", "我们的理解一致。", "用于确认共同理解，不只是赞同某个观点。", "I think we’re on the same page about the priorities."],
      ["That’s a fair point.", "你说得有道理。", "承认对方合理之处，同时保留继续讨论的空间。", "That’s a fair point; we may need a simpler first version."],
      ["I’ll circle back once I know more.", "我了解更多后再回来同步。", "比 I’ll tell you later 更专业，也给出明确后续。", "I’ll circle back once I know more about the budget."],
      ["Let’s not reinvent the wheel.", "没必要从头再做一遍。", "建议复用已有方案，口语与职场讨论都常用。", "Let’s not reinvent the wheel; last quarter’s template still works."],
      ["There’s a small window of opportunity here.", "这里有一个短暂的机会窗口。", "适合强调及时行动，而不必夸张成 urgent。", "There’s a small window of opportunity before the schedule fills up."],
    ],
  },
  travel: {
    topics: {
      B1: ["Getting pleasantly lost", "描述一次在陌生地方走错路或临时改变计划的经历，练习问路、选择和讲故事。", "Would you rather follow a detailed travel plan or see where the day takes you?"],
      B2: ["The place behind the postcard", "聊一处旅行地超出攻略或照片的真实面貌，练习具体描述与个人评价。", "Tell me about a place that felt completely different from its photos."],
      C1: ["What we borrow from the places we visit", "讨论旅行如何悄悄改变习惯、口味或看世界的方式，练习抽象表达与文化观察。", "Has a place ever changed a small habit of yours after you came home?"],
    },
    phrases: [
      ["We stumbled upon this little place.", "我们偶然发现了这个小地方。", "stumble upon 强调偶然发现，常用在餐厅、街区和小店。", "We stumbled upon this little place down a side street."],
      ["It was well worth the detour.", "绕点路也很值得。", "detour 是绕路，这个表达自然带出推荐语气。", "The viewpoint was well worth the detour."],
      ["I’d rather take my time.", "我宁愿慢慢逛／不着急。", "委婉拒绝赶行程，比 I don’t want to hurry 更自然。", "I’d rather take my time and really look around."],
      ["Let’s play it by ear.", "到时候看情况再说。", "适合还没决定具体安排时，语气轻松。", "We can book dinner later; let’s play it by ear."],
      ["The place had a lived-in feel.", "这个地方很有生活气息。", "比 not touristy 更有画面，指真实有人生活的质感。", "The neighborhood had a lived-in feel, with laundry hanging from the balconies."],
      ["That’s all part of the adventure.", "这也是旅行体验的一部分。", "遇到小意外时轻松接受，常带幽默语气。", "Wrong train? That’s all part of the adventure."],
      ["I could get used to this.", "我还挺能适应／享受这种生活的。", "表示某体验好到让你想继续，通常带愉快语气。", "Breakfast on the terrace? I could get used to this."],
    ],
  },
  opinion: {
    topics: {
      B1: ["Does convenience make life better?", "选一件让生活更便利的技术或服务，说清好处、代价和你的立场。", "What’s one modern convenience you genuinely wouldn’t want to give up?"],
      B2: ["Are we losing the joy of being bored?", "讨论无聊是否有价值，练习提出观点、举例、让步和回应相反意见。", "When was the last time you were bored without immediately reaching for your phone?"],
      C1: ["The quiet cost of optimizing everything", "探讨效率文化如何改变生活选择，练习 nuanced argument、限定范围与抽象类比。", "Is there anything in your life that became worse once you tried to optimize it?"],
    },
    phrases: [
      ["I see where you’re coming from.", "我理解你的出发点。", "先理解再表达不同意见，不等于完全赞同。", "I see where you’re coming from, but I’d look at it differently."],
      ["That’s only half the picture.", "这只是事情的一面。", "指出遗漏信息，比 That’s wrong 更有讨论空间。", "Convenience matters, but that’s only half the picture."],
      ["It depends on how you look at it.", "这取决于你怎么看。", "引出自己的角度，适合复杂、没有单一答案的话题。", "It depends on how you look at it—saved time can also become more screen time."],
      ["I’d argue the opposite.", "我反而持相反观点。", "正式但不过激地提出相反立场。", "I’d argue the opposite: limits can sometimes make us more creative."],
      ["To some extent, that’s true.", "在某种程度上确实如此。", "用于有限度认同，为 but 后面的补充留空间。", "To some extent, that’s true, but not everyone has the same choices."],
      ["There’s a trade-off involved.", "其中存在取舍。", "trade-off 指得到一个好处需要放弃另一样东西。", "There’s a trade-off involved between speed and depth."],
      ["Let’s not throw the baby out with the bathwater.", "别因否定问题而连有价值的部分也丢掉。", "提醒保留好的部分，适合讨论改革与取舍。", "Let’s fix the system, but not throw the baby out with the bathwater."],
    ],
  },
  emotion: {
    topics: {
      B1: ["A small thing that lifted my mood", "分享一个让心情变好的瞬间，练习描述情绪变化与表达感谢。", "What’s something that can usually lift your mood, even on a difficult day?"],
      B2: ["The feeling I didn’t have words for", "描述一种复杂或难以言说的感受，练习不夸张地表达矛盾情绪。", "Have you ever felt relieved and disappointed at the same time? What was happening?"],
      C1: ["The emotional lives we edit out", "讨论人们如何隐藏或修饰真实感受，练习细腻、克制又有层次的自我表达。", "What emotion do people around you tend to edit out of everyday conversation?"],
    },
    phrases: [
      ["I’ve been feeling a bit out of sorts.", "我最近有点不在状态。", "比 sad 更轻也更模糊，适合不想具体解释时。", "I’ve been feeling a bit out of sorts this week."],
      ["It took a weight off my shoulders.", "这让我如释重负。", "形容压力或担忧被解除，不一定真的完成了任务。", "Finally talking about it took a weight off my shoulders."],
      ["I’m torn between the two.", "我在两者之间很纠结。", "强调两种选择或感受都在拉扯你。", "I’m torn between wanting a change and missing what I have now."],
      ["It’s slowly sinking in.", "我慢慢意识到／消化这件事。", "常用于消息、变化或情绪逐渐变得真实。", "The news is good; it’s just slowly sinking in."],
      ["That meant more than you know.", "那对我的意义比你想象的大。", "真诚表达感谢，适合对方一个看似很小的举动。", "Your message meant more than you know."],
      ["I don’t want to make a big deal out of it.", "我不想把事情弄得太夸张。", "分享感受前先降低压力，不代表感受不重要。", "I don’t want to make a big deal out of it, but it did bother me."],
      ["I’m relieved, but there’s a bittersweet side to it.", "我松了口气，但也有些苦乐参半。", "一层里同时保留两种真实情绪，比 happy but sad 更细腻。", "I’m relieved, but there’s a bittersweet side to leaving."],
    ],
  },
};

const ALTERNATES = {
  daily: ["A story from this week", "从本周一个有意思的小片段聊起，练习铺垫、细节和自然接话。", "What’s a little story from your week that you would tell a friend?"],
  work: ["Disagreeing without friction", "围绕一次意见不同的合作经历，练习既保持立场又不制造摩擦。", "When did you last disagree with a colleague and feel the conversation actually improved the work?"],
  travel: ["A taste of somewhere new", "从一道菜、一顿早餐或一种当地口味聊起旅行记忆。", "What food instantly takes you back to a place you visited?"],
  opinion: ["Is less really more?", "从生活里的一个具体选择出发，讨论“少”何时是自由、何时是限制。", "Where in your life does having less genuinely feel like having more?"],
  emotion: ["When a small gesture stays with you", "聊一个被理解或被善意打动的时刻，练习具体而克制地表达感激。", "What small gesture from someone has stayed with you longer than they probably realize?"],
};

function offlineTopic(difficulty, scenario, variant = 0) {
  const scene = SCENE_CONTENT[scenario] || SCENE_CONTENT.daily;
  const base = variant % 2 === 0 ? scene.topics[difficulty] : ALTERNATES[scenario];
  const [topicTitle, topicPrompt, coachOpening] = base;
  return {
    topicTitle,
    topicPrompt,
    coachOpening,
    phrases: scene.phrases.map(([english, meaningZh, nuanceTip, example], index) => ({
      id: `phrase-${index + 1}`,
      english,
      meaningZh,
      nuanceTip,
      example,
    })),
    source: "offline",
  };
}

function topicDateMatches(topic, date, difficulty, scenario) {
  return topic?.date === date && topic?.difficulty === difficulty && topic?.scenario === scenario;
}

function extractJSON(response) {
  const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(clean);
}

function normalizeTopic(raw, source = "gemini") {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.phrases)) throw new Error("题库响应格式不完整");
  const phrases = raw.phrases.slice(0, 8).map((phrase, index) => ({
    id: `phrase-${index + 1}`,
    english: String(phrase.english || "").trim(),
    meaningZh: String(phrase.meaningZh || "").trim(),
    nuanceTip: String(phrase.nuanceTip || "").trim(),
    example: String(phrase.example || "").trim(),
  })).filter((phrase) => phrase.english && phrase.meaningZh && phrase.nuanceTip && phrase.example);
  const normalized = {
    topicTitle: String(raw.topicTitle || "").trim(),
    topicPrompt: String(raw.topicPrompt || "").trim(),
    coachOpening: String(raw.coachOpening || "").trim(),
    phrases,
    source,
  };
  if (!normalized.topicTitle || !normalized.topicPrompt || !normalized.coachOpening || phrases.length < 6) {
    throw new Error("题库响应缺少必要内容");
  }
  return normalized;
}

async function fetchWithTimeout(url, options, timeout = 22000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function requestGeneratedTopic(apiKey, difficulty, scenario) {
  const scenarioLabel = SCENARIOS.find((item) => item.value === scenario)?.label || "日常闲聊";
  const prompt = `Create one fresh English conversation practice topic and preview phrase deck for a Simplified Chinese speaker.
Difficulty: ${difficulty}. B1 means easy-to-use fluent expressions; B2 means natural everyday nuance; C1 means subtle, native-like precision.
Scenario: ${scenarioLabel}.
Return only JSON with exactly this shape: {"topicTitle":"short engaging English title","topicPrompt":"one or two Simplified Chinese sentences inviting a personal conversation","coachOpening":"one warm English opening turn with one question","phrases":[{"id":"phrase-1","english":"natural reusable expression","meaningZh":"concise Simplified Chinese meaning","nuanceTip":"short Simplified Chinese nuance or usage tip","example":"natural English example sentence"}]}.
Provide 6 to 8 phrases. Avoid textbook clichés unless they are genuinely common. Do not include pronunciation guides, scoring, markdown, or extra fields.`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.9 },
    }),
  });
  if (!response.ok) {
    if (response.status === 400) throw new Error("话题生成请求未通过，请检查 API Key 与模型权限。");
    if (response.status === 401 || response.status === 403) throw new Error("API Key 无效或没有 Gemini 权限，请在设置中检查。");
    if (response.status === 429) throw new Error("当前额度不足或请求过多，请稍后重试。");
    throw new Error("话题服务暂时不可用，已为你保留离线练习。");
  }
  return normalizeTopic(extractJSON(await response.json()));
}

export async function getTopic({ apiKey, difficulty, scenario, force = false } = {}) {
  const date = localDateKey();
  const cached = getDailyTopic();
  const previousVariant = topicDateMatches(cached, date, difficulty, scenario) ? cached.variant || 0 : 0;
  if (!force && topicDateMatches(cached, date, difficulty, scenario)) {
    if (!apiKey && cached.source === "offline") return { topic: cached, notice: "" };
    if (apiKey && cached.source === "gemini") return { topic: cached, notice: "" };
  }

  if (apiKey) {
    try {
      const topic = await requestGeneratedTopic(apiKey, difficulty, scenario);
      const record = { ...topic, date, difficulty, scenario, generatedAt: new Date().toISOString(), variant: 0 };
      saveDailyTopic(record);
      return { topic: record, notice: "" };
    } catch (error) {
      if (!force && topicDateMatches(cached, date, difficulty, scenario) && cached.source === "gemini") {
        return { topic: cached, notice: error.message };
      }
      const topic = { ...offlineTopic(difficulty, scenario, force ? previousVariant + 1 : 0), date, difficulty, scenario, variant: force ? previousVariant + 1 : 0 };
      saveDailyTopic(topic);
      return { topic, notice: `${error.message} 当前使用内置题库。` };
    }
  }

  const variant = force ? previousVariant + 1 : previousVariant;
  const topic = { ...offlineTopic(difficulty, scenario, variant), date, difficulty, scenario, variant };
  saveDailyTopic(topic);
  return { topic, notice: "" };
}

export async function testConnection(apiKey) {
  if (!apiKey.trim()) return { ok: false, message: "请先粘贴 API Key，再测试连接。" };
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const response = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with exactly: OK" }] }],
        generationConfig: { maxOutputTokens: 32, temperature: 0 },
      }),
    }, 15000);
    if (!response.ok) {
      if (response.status === 400) return { ok: false, message: "请求格式或 API Key 未被接受，请检查后重试。" };
      if (response.status === 401 || response.status === 403) return { ok: false, message: "API Key 无效或没有访问 Gemini 的权限。" };
      if (response.status === 429) return { ok: false, message: "连接成功，但当前额度不足或请求过于频繁。" };
      return { ok: false, message: `服务返回 ${response.status}，请稍后重试。` };
    }
    const payload = await response.json();
    if (!payload.candidates?.length) return { ok: false, message: "已连接服务，但没有收到有效回复，请检查模型权限。" };
    return { ok: true, message: "连接成功。API Key 可用于生成今日话题。" };
  } catch (error) {
    return { ok: false, message: error.name === "AbortError" ? "连接超时，请检查网络后重试。" : "网络连接失败，请检查网络或浏览器限制。" };
  }
}
