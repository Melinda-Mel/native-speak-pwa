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

// 14 张本地水彩小插画。sceneId 既是图片 id，也是生成话题时模型需要回填的字段。
// keywords 同时覆盖英文表达与中文语义，用于缓存旧话题或模型漏选时的兜底匹配。
export const PHRASE_ILLUSTRATIONS = [
  {
    id: "slow-morning-tea",
    src: "./images/phrases/slow-morning-tea.jpg",
    alt: "清晨阳光窗台上的热茶",
    promptHint: "slow morning, hot tea on a sunlit windowsill",
    keywords: ["morning", "sunrise", "sunlight", "window", "tea", "coffee", "slow", "quiet", "ritual", "home", "起床", "早晨", "清晨", "阳光", "窗", "热茶", "茶", "慢", "安静", "日常", "习惯"],
    scenarioHint: ["daily", "emotion"],
  },
  {
    id: "recharge-battery",
    src: "./images/phrases/recharge-battery.jpg",
    alt: "扶手椅上和小猫一起放松充电",
    promptHint: "warm armchair, cat, resting and recharging",
    keywords: ["recharge", "rest", "relax", "break", "tired", "exhausted", "burnout", "cat", "cozy", "armchair", "weekend", "wind down", "充电", "休息", "放松", "累", "疲惫", "周末", "猫", "舒适", "偷懒"],
    scenarioHint: ["daily", "emotion", "work"],
  },
  {
    id: "cafe-chat",
    src: "./images/phrases/cafe-chat.jpg",
    alt: "街角咖啡馆里两位朋友聊天",
    promptHint: "two friends chatting at a corner cafe",
    keywords: ["cafe", "café", "coffee", "friends", "friend", "chat", "talk", "catch up", "conversation", "meet", "gossip", "咖啡馆", "咖啡", "朋友", "聊天", "聊聊", "见面", "约", "闲聊", "叙旧"],
    scenarioHint: ["daily", "travel"],
  },
  {
    id: "work-compass",
    src: "./images/phrases/work-compass.jpg",
    alt: "木桌上笔记本、指南针与咖啡",
    promptHint: "notebook, compass and coffee on a wooden desk",
    keywords: ["work", "project", "plan", "priority", "deadline", "meeting", "direction", "goal", "compass", "notebook", "focus", "工作", "项目", "计划", "优先级", "截止", "会议", "方向", "目标", "指南针", "笔记本", "任务"],
    scenarioHint: ["work", "opinion"],
  },
  {
    id: "team-same-page",
    src: "./images/phrases/team-same-page.jpg",
    alt: "两双手一起看同一份方案",
    promptHint: "two pairs of hands reviewing the same plan",
    keywords: ["team", "same page", "align", "alignment", "agree", "collaborate", "collaboration", "together", "colleague", "plan", "共识", "团队", "一致", "对齐", "合作", "同事", "一起", "方案", "同步"],
    scenarioHint: ["work"],
  },
  {
    id: "window-opportunity",
    src: "./images/phrases/window-opportunity.jpg",
    alt: "拱形窗外金色日出与飞鸟",
    promptHint: "arched window opening onto a golden sunrise and birds",
    keywords: ["opportunity", "chance", "hope", "hopeful", "new", "begin", "beginning", "future", "dream", "open", "sunrise", "window", "机会", "希望", "新的", "开始", "未来", "梦想", "窗", "日出", "可能", "打开"],
    scenarioHint: ["opinion", "travel", "work", "emotion"],
  },
  {
    id: "scenic-detour",
    src: "./images/phrases/scenic-detour.jpg",
    alt: "海边山路上停着的复古单车",
    promptHint: "vintage bicycle on a scenic coastal mountain road",
    keywords: ["detour", "travel", "trip", "road", "route", "bike", "cycle", "scenery", "view", "wander", "explore", "coast", "sea", "journey", "绕路", "旅行", "路", "骑车", "单车", "风景", "弯道", "海边", "探索", "逛", "绕道"],
    scenarioHint: ["travel"],
  },
  {
    id: "train-window",
    src: "./images/phrases/train-window.jpg",
    alt: "复古火车窗外的山丘与日落",
    promptHint: "hills and sunset seen through a vintage train window",
    keywords: ["train", "railway", "journey", "window", "landscape", "hills", "sunset", "travel", "passing", "distance", "nostalgia", "火车", "列车", "旅途", "窗外", "山丘", "日落", "旅行", "远方", "路上", "移动"],
    scenarioHint: ["travel", "emotion"],
  },
  {
    id: "luggage-map",
    src: "./images/phrases/luggage-map.jpg",
    alt: "皮质旅行包、折叠地图与草帽",
    promptHint: "leather travel bag, folded map and straw hat",
    keywords: ["luggage", "bag", "backpack", "suitcase", "map", "pack", "packing", "trip", "destination", "vacation", "holiday", "adventure", "hat", "行李", "旅行包", "地图", "打包", "出发", "度假", "目的地", "草帽", "旅程"],
    scenarioHint: ["travel"],
  },
  {
    id: "balance-scales",
    src: "./images/phrases/balance-scales.jpg",
    alt: "天平上称量怀表与绿叶",
    promptHint: "scales weighing a pocket watch against a green leaf",
    keywords: ["balance", "trade-off", "tradeoff", "weigh", "weight", "choose", "choice", "decision", "decide", "priority", "cost", "value", "time", "取舍", "权衡", "天平", "平衡", "选择", "决定", "代价", "价值", "时间", "分量"],
    scenarioHint: ["opinion", "work", "emotion"],
  },
  {
    id: "quiet-reflection",
    src: "./images/phrases/quiet-reflection.jpg",
    alt: "公园长椅上安静看云思考",
    promptHint: "sitting quietly on a park bench, watching clouds and reflecting",
    keywords: ["reflect", "reflection", "think", "thinking", "ponder", "quiet", "alone", "cloud", "clouds", "park", "hindsight", "feel", "feeling", "calm", "反思", "回想", "思考", "安静", "独处", "云", "公园", "情绪", "感受", "事后", "沉淀"],
    scenarioHint: ["emotion", "opinion", "daily"],
  },
  {
    id: "light-bulb-book",
    src: "./images/phrases/light-bulb-book.jpg",
    alt: "散发暖光与嫩叶的精装书",
    promptHint: "hardcover book glowing warmly with a fresh green leaf",
    keywords: ["idea", "insight", "inspiration", "inspired", "learn", "learning", "book", "read", "realize", "realization", "creative", "creativity", "understand", "灵感", "想法", "洞察", "领悟", "明白", "学习", "书", "阅读", "创意", "点亮"],
    scenarioHint: ["opinion", "work", "daily"],
  },
  {
    id: "weight-lifted",
    src: "./images/phrases/weight-lifted.jpg",
    alt: "掌心羽毛随风轻轻升起",
    promptHint: "a feather lifting from an open palm in the breeze",
    keywords: ["relief", "relieved", "release", "let go", "light", "lighter", "free", "freedom", "burden", "lift", "breathe", "forgive", "peace", "释怀", "放下", "轻松", "如释重负", "解脱", "负担", "呼吸", "原谅", "和解", "松口气"],
    scenarioHint: ["emotion"],
  },
  {
    id: "bittersweet-sunset",
    src: "./images/phrases/bittersweet-sunset.jpg",
    alt: "金色水面日落与木栈道",
    promptHint: "golden sunset over water beside a wooden boardwalk",
    keywords: ["bittersweet", "sunset", "mixed feelings", "goodbye", "farewell", "memory", "memories", "nostalgia", "beautiful", "sad", "lake", "water", "evening", "苦乐参半", "日落", "复杂", "告别", "回忆", "美好", "感伤", "湖", "水面", "黄昏", "舍不得"],
    scenarioHint: ["emotion", "travel"],
  },
];

const ILLUSTRATION_BY_ID = new Map(PHRASE_ILLUSTRATIONS.map((illustration) => [illustration.id, illustration]));

export function getPhraseIllustration(sceneId) {
  return ILLUSTRATION_BY_ID.get(String(sceneId || "")) || null;
}

function matchText(value) {
  return String(value || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
}

function keywordHit(text, keyword) {
  const needle = matchText(keyword);
  if (!needle) return false;
  if (/^[\x00-\x7f]+$/.test(needle)) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(text);
  }
  return text.includes(needle);
}

function scoreIllustration(phrase, illustration, scenario) {
  const weightedFields = [
    [phrase.english, 3],
    [phrase.meaningZh, 2.5],
    [phrase.nuanceTip, 1],
    [phrase.example, 1],
  ];
  let score = 0;
  for (const [value, weight] of weightedFields) {
    const text = matchText(value);
    if (!text) continue;
    for (const keyword of illustration.keywords) {
      if (keywordHit(text, keyword)) score += weight;
    }
  }
  if (illustration.scenarioHint.includes(scenario)) score += 2;
  return score;
}

/**
 * Assign one of the local illustrations to every phrase. Explicit valid sceneIds
 * win first (as returned by Gemini), then the best keyword match fills the rest.
 * The returned array never reuses an illustration for the same phrase deck.
 */
export function assignPhraseIllustrations(phrases, scenario) {
  const source = Array.isArray(phrases) ? phrases : [];
  const used = new Set();
  const assigned = source.map((phrase) => {
    const explicit = getPhraseIllustration(phrase?.sceneId);
    if (explicit && !used.has(explicit.id)) {
      used.add(explicit.id);
      return { ...phrase, sceneId: explicit.id };
    }
    return { ...phrase, sceneId: "" };
  });
  for (let index = 0; index < assigned.length; index += 1) {
    if (assigned[index].sceneId) continue;
    let best = null;
    let bestScore = -1;
    for (const illustration of PHRASE_ILLUSTRATIONS) {
      if (used.has(illustration.id)) continue;
      const score = scoreIllustration(assigned[index], illustration, scenario);
      if (score > bestScore) {
        bestScore = score;
        best = illustration;
      }
    }
    if (!best) break;
    used.add(best.id);
    assigned[index] = { ...assigned[index], sceneId: best.id };
  }
  return assigned;
}

function withPhraseIllustrations(topic, scenario) {
  if (!topic || !Array.isArray(topic.phrases)) return topic;
  return {
    ...topic,
    phrases: assignPhraseIllustrations(topic.phrases, topic.scenario || scenario),
  };
}

const SCENE_CONTENT = {
  daily: {
    topics: {
      B1: ["The joy of a slow morning", "聊聊一个不用赶时间的早晨。你通常会做什么？哪些小事会让你心情变好？", "What does your ideal slow morning look like? Mine usually starts with coffee and absolutely no alarms."],
      B2: ["The art of a good tangent", "从最近的一件小事聊起，看它把对话带到哪里。练习自然接话、补充细节和转移话题。", "What’s something small that made your day a little better recently? I’ll start—mine was finding a bakery I’d never noticed before."],
      C1: ["Why ordinary days stay with us", "谈论平凡日常为什么有时比大事件更难忘，用细节、语气和联想讲出个人感受。", "Do you find that oddly ordinary moments sometimes stay with you longer than big occasions? Tell me about one."],
    },
    phrases: {
      B1: [
        ["I usually take it easy.", "我通常会放松一下。", "描述固定习惯时用 usually，简单自然。", "On Sundays, I usually take it easy at home."],
        ["That sounds like fun.", "听起来挺有意思。", "回应别人的计划，比 OK 更热情。", "A picnic by the river? That sounds like fun."],
        ["Can you give me a hand?", "你能帮我一下吗？", "请人帮忙的日常说法，比 help me 更口语。", "Can you give me a hand with these bags?"],
        ["I’m not really into it.", "我不太感兴趣。", "委婉表达不喜欢，比 I hate it 柔和。", "I’m not really into horror movies."],
        ["Let’s grab a coffee sometime.", "有空一起喝杯咖啡吧。", "轻松发出邀约，sometime 让时间更灵活。", "Let’s grab a coffee sometime next week."],
        ["It’s up to you.", "你决定就好。", "把选择交给对方，简单又礼貌。", "We can eat at home or go out—it’s up to you."],
      ],
      B2: [
        ["It’s been one of those days.", "今天状况不断／挺有滋味的一天。", "语气可正可负，后面接一件具体小事，对方就自然懂了。", "It’s been one of those days—nothing major, just lots of little surprises."],
        ["That rings a bell.", "听起来有点印象。", "比 I remember 更轻，表示模糊印象而非记得一清二楚。", "The café’s name rings a bell, but I can’t quite place it."],
        ["I’m just winding down.", "我正慢慢放松下来。", "适合晚上不想继续安排活动时，不必解释成“很累”。", "I’m just winding down with a podcast and some tea."],
        ["That’s a nice change of pace.", "换个节奏真不错。", "用来评价与平常不同、让人新鲜或放松的体验。", "Cooking at home was a nice change of pace."],
        ["There’s more to it than that.", "事情没那么简单／还有别的原因。", "温和补充背景，避免直接反驳对方。", "There’s more to it than that; we’d also planned to see an old friend."],
        ["You just made me think of something.", "你刚让我想到一件事。", "顺着对方的话自然转入相关故事的好接话句。", "You just made me think of something that happened last weekend."],
      ],
      C1: [
        ["It’s funny how the smallest things stick with you.", "有意思的是，最小的事反而最难忘。", "用 It’s funny how 引出联想，比 I think 更自然留白。", "It’s funny how the smallest things stick with you—a song, a smell, a mug."],
        ["There’s a quiet pleasure in doing nothing much.", "无所事事里也有一种安静的快乐。", "quiet pleasure 把平凡体验说得克制而有味道。", "There’s a quiet pleasure in doing nothing much on a Sunday."],
        ["I didn’t realize how much I’d been carrying until I stopped.", "直到停下来，我才意识到自己背负了多少。", "用 didn’t realize...until 表达后知后觉的自我觉察。", "I didn’t realize how much I’d been carrying until I stopped for a week."],
        ["Some days just ask to be taken slowly.", "有些日子就是在提醒你慢一点。", "拟人化 ask to，把感受说得含蓄有画面。", "Some days just ask to be taken slowly, and I’m learning to listen."],
        ["It’s the kind of thing you only notice in hindsight.", "这种事往往事后才看得清。", "in hindsight 表示事后回看，适合反思式表达。", "It’s the kind of thing you only notice in hindsight, once the noise dies down."],
        ["I’d forgotten how grounding a simple routine can be.", "我忘了简单的日常有多让人安定。", "grounding 指让人踏实，比 relaxing 更有层次。", "I’d forgotten how grounding a simple routine can be."],
      ],
    },
  },
  work: {
    topics: {
      B1: ["A better way to start the week", "分享你的工作周如何开始，练习说明优先级、寻求配合和给出简单更新。", "What’s the first thing you usually do when your workweek begins?"],
      B2: ["The meeting that could have been an email", "谈一次低效会议或沟通经历，练习委婉表达不同意见、澄清重点和推动行动。", "When was the last time a meeting genuinely earned its place in your calendar?"],
      C1: ["The invisible work behind good work", "讨论那些不显眼却决定成果质量的工作，练习表达分寸、认可与组织洞察。", "What kind of work tends to go unnoticed in your field, even though everything depends on it?"],
    },
    phrases: {
      B1: [
        ["Can we talk about this later?", "我们能晚点再谈这个吗？", "需要时间时礼貌推迟，不给对方压力。", "Can we talk about this later? I want to give it proper thought."],
        ["I’ll finish it by Friday.", "我周五前会完成。", "给承诺加明确时间，简单直接。", "I’ll finish it by Friday and send you the file."],
        ["Could you explain that again?", "你能再解释一遍吗？", "没听懂时礼貌请求重复。", "Could you explain that again? I want to make sure I got it."],
        ["That works for me.", "这样我可以。", "接受安排时比 OK 更明确。", "Tuesday morning works for me."],
        ["I need a little more time.", "我需要多一点时间。", "说明进度而不显得推脱。", "I need a little more time to check the numbers."],
        ["Let’s keep it simple.", "我们简单点来吧。", "提出简化方案，语气平稳。", "Let’s keep it simple and start with one goal."],
      ],
      B2: [
        ["Let’s take a step back.", "我们先退一步看看整体。", "讨论过细或卡住时，温和地拉回全局。", "Let’s take a step back and look at what we’re trying to solve."],
        ["Just to play devil’s advocate…", "我只是换个反方角度看看……", "提前说明不是唱反调，能让不同意见更柔和。", "Just to play devil’s advocate, what if the deadline moved instead?"],
        ["We’re on the same page.", "我们的理解一致。", "用于确认共同理解，不只是赞同某个观点。", "I think we’re on the same page about the priorities."],
        ["That’s a fair point.", "你说得有道理。", "承认对方合理之处，同时保留继续讨论的空间。", "That’s a fair point; we may need a simpler first version."],
        ["I’ll circle back once I know more.", "我了解更多后再回来同步。", "比 I’ll tell you later 更专业，也给出明确后续。", "I’ll circle back once I know more about the budget."],
        ["Let’s not reinvent the wheel.", "没必要从头再做一遍。", "建议复用已有方案，口语与职场讨论都常用。", "Let’s not reinvent the wheel; last quarter’s template still works."],
      ],
      C1: [
        ["The project is sound; it’s the sequencing I’d push back on.", "项目本身没问题，我想质疑的是推进顺序。", "先肯定再限定质疑点，专业且克制。", "The project is sound; it’s the sequencing I’d push back on."],
        ["I’d rather flag this now than untangle it later.", "我宁愿现在提出来，也不想以后收拾烂摊子。", "I’d rather...than 表达权衡与预判，适合职场沟通。", "I’d rather flag this now than untangle it later."],
        ["There’s an unspoken assumption we should surface.", "有个没被说出口的假设，我们该摆到桌面上。", "surface 指把隐含问题显性化，比 say 更精准。", "There’s an unspoken assumption we should surface before we commit."],
        ["Let’s not let the perfect be the enemy of the good.", "别因为追求完美而耽误了可行方案。", "经典权衡表达，适合推进决策。", "Let’s not let the perfect be the enemy of the good—ship the first version."],
        ["I can live with the trade-off if we document it.", "只要记录下来，这个取舍我可以接受。", "live with the trade-off 表示有保留地接受。", "I can live with the trade-off if we document it clearly."],
        ["That gives us some room to maneuver.", "这给了我们一些回旋余地。", "room to maneuver 指灵活调整的空间，正式但自然。", "A two-week buffer gives us some room to maneuver."],
      ],
    },
  },
  travel: {
    topics: {
      B1: ["Getting pleasantly lost", "描述一次在陌生地方走错路或临时改变计划的经历，练习问路、选择和讲故事。", "Would you rather follow a detailed travel plan or see where the day takes you?"],
      B2: ["The place behind the postcard", "聊一处旅行地超出攻略或照片的真实面貌，练习具体描述与个人评价。", "Tell me about a place that felt completely different from its photos."],
      C1: ["What we borrow from the places we visit", "讨论旅行如何悄悄改变习惯、口味或看世界的方式，练习抽象表达与文化观察。", "Has a place ever changed a small habit of yours after you came home?"],
    },
    phrases: {
      B1: [
        ["How do I get to the station?", "去车站怎么走？", "最直接的问路句，清楚好懂。", "Excuse me, how do I get to the station?"],
        ["I’d like to check in, please.", "我想办理入住。", "酒店前台的固定礼貌句。", "Hi, I’d like to check in, please."],
        ["How much is it?", "这个多少钱？", "买东西问价的高频短句。", "How much is it for one night?"],
        ["Can I have the menu, please?", "可以给我菜单吗？", "餐厅点单的礼貌请求。", "Can I have the menu, please?"],
        ["Is it far from here?", "离这里远吗？", "问距离的日常表达。", "Is it far from here, or can I walk?"],
        ["I’m just looking, thanks.", "我只是看看，谢谢。", "逛店时礼貌拒绝推销。", "I’m just looking, thanks."],
      ],
      B2: [
        ["We stumbled upon this little place.", "我们偶然发现了这个小地方。", "stumble upon 强调偶然发现，常用在餐厅、街区和小店。", "We stumbled upon this little place down a side street."],
        ["It was well worth the detour.", "绕点路也很值得。", "detour 是绕路，这个表达自然带出推荐语气。", "The viewpoint was well worth the detour."],
        ["I’d rather take my time.", "我宁愿慢慢逛／不着急。", "委婉拒绝赶行程，比 I don’t want to hurry 更自然。", "I’d rather take my time and really look around."],
        ["Let’s play it by ear.", "到时候看情况再说。", "适合还没决定具体安排时，语气轻松。", "We can book dinner later; let’s play it by ear."],
        ["The place had a lived-in feel.", "这个地方很有生活气息。", "比 not touristy 更有画面，指真实有人生活的质感。", "The neighborhood had a lived-in feel, with laundry hanging from the balconies."],
        ["That’s all part of the adventure.", "这也是旅行体验的一部分。", "遇到小意外时轻松接受，常带幽默语气。", "Wrong train? That’s all part of the adventure."],
      ],
      C1: [
        ["The place has a way of slowing you down.", "这个地方有种让人慢下来的魔力。", "have a way of 表达某地或事物的独特影响，含蓄生动。", "The town has a way of slowing you down within a day."],
        ["It’s the kind of detour you end up recommending.", "这种绕路，最后反而会被你推荐给别人。", "end up + doing 描述意外而自然的结果。", "It’s the kind of detour you end up recommending to everyone."],
        ["There’s something quietly generous about the way people host you there.", "那里的人待客有种不张扬的慷慨。", "quietly generous 把文化观察说得细腻克制。", "There’s something quietly generous about the way people host you there."],
        ["I left with the sense that I’d only skimmed the surface.", "离开时我觉得自己只看到了皮毛。", "skim the surface 指浅尝辄止，比 didn’t see much 更形象。", "I left with the sense that I’d only skimmed the surface."],
        ["The trip recalibrated what I consider a good day.", "这趟旅行重新校准了我对好日子的定义。", "recalibrate 用于抽象改变，精准而有分量。", "The trip recalibrated what I consider a good day."],
        ["Some places stay with you as a mood rather than a memory.", "有些地方留在你心里，不是记忆，而是一种情绪。", "rather than 对比，提升表达的抽象层次。", "Some places stay with you as a mood rather than a memory."],
      ],
    },
  },
  opinion: {
    topics: {
      B1: ["Does convenience make life better?", "选一件让生活更便利的技术或服务，说清好处、代价和你的立场。", "What’s one modern convenience you genuinely wouldn’t want to give up?"],
      B2: ["Are we losing the joy of being bored?", "讨论无聊是否有价值，练习提出观点、举例、让步和回应相反意见。", "When was the last time you were bored without immediately reaching for your phone?"],
      C1: ["The quiet cost of optimizing everything", "探讨效率文化如何改变生活选择，练习 nuanced argument、限定范围与抽象类比。", "Is there anything in your life that became worse once you tried to optimize it?"],
    },
    phrases: {
      B1: [
        ["I think so too.", "我也这么想。", "简单同意，日常讨论常用。", "I think so too—it saves a lot of time."],
        ["I’m not sure about that.", "我不太确定。", "温和表示怀疑，不直接否定。", "I’m not sure about that; it depends on the person."],
        ["For me, it’s simple.", "对我来说很简单。", "说明个人立场，避免代表所有人。", "For me, it’s simple: I’d rather have less."],
        ["What do you think?", "你怎么看？", "把话题递回去，让对话继续。", "What do you think about working from home?"],
        ["It has good and bad sides.", "它有好的地方也有不好的地方。", "基础权衡表达，适合入门讨论。", "Social media has good and bad sides."],
        ["I agree with you.", "我同意你。", "直接赞同，清楚不绕弯。", "I agree with you—convenience matters."],
      ],
      B2: [
        ["I see where you’re coming from.", "我理解你的出发点。", "先理解再表达不同意见，不等于完全赞同。", "I see where you’re coming from, but I’d look at it differently."],
        ["That’s only half the picture.", "这只是事情的一面。", "指出遗漏信息，比 That’s wrong 更有讨论空间。", "Convenience matters, but that’s only half the picture."],
        ["It depends on how you look at it.", "这取决于你怎么看。", "引出自己的角度，适合复杂、没有单一答案的话题。", "It depends on how you look at it—saved time can also become more screen time."],
        ["I’d argue the opposite.", "我反而持相反观点。", "正式但不过激地提出相反立场。", "I’d argue the opposite: limits can sometimes make us more creative."],
        ["To some extent, that’s true.", "在某种程度上确实如此。", "用于有限度认同，为 but 后面的补充留空间。", "To some extent, that’s true, but not everyone has the same choices."],
        ["There’s a trade-off involved.", "其中存在取舍。", "trade-off 指得到一个好处需要放弃另一样东西。", "There’s a trade-off involved between speed and depth."],
      ],
      C1: [
        ["The more I think about it, the less convinced I am by that framing.", "越想越觉得这个框架说服不了我。", "the more...the less 结构，表达渐进式质疑。", "The more I think about it, the less convinced I am by that framing."],
        ["It’s a seductive argument precisely because it’s half true.", "这个论点之所以迷人，恰恰因为它对了一半。", "seductive 与 half true 组合，适合剖析似是而非的观点。", "It’s a seductive argument precisely because it’s half true."],
        ["I’d want to separate the intent from the incentive.", "我想把意图和激励分开看。", "分离概念是高阶观点讨论常用的分析动作。", "I’d want to separate the intent from the incentive before judging it."],
        ["That line of reasoning only holds under very specific conditions.", "这条推理只在很特定的条件下成立。", "holds under conditions 表示有条件成立，限定精准。", "That line of reasoning only holds under very specific conditions."],
        ["There’s a cost we tend to leave out of the ledger.", "有一项代价常被我们从账本里省略。", "ledger 作隐喻，让抽象代价更具体。", "There’s a cost we tend to leave out of the ledger—attention."],
        ["I’d rather sit with the ambiguity than force a clean answer.", "我宁愿保留这种模糊，也不想硬给一个干净答案。", "sit with the ambiguity 表达对复杂性的克制接纳。", "I’d rather sit with the ambiguity than force a clean answer."],
      ],
    },
  },
  emotion: {
    topics: {
      B1: ["A small thing that lifted my mood", "分享一个让心情变好的瞬间，练习描述情绪变化与表达感谢。", "What’s something that can usually lift your mood, even on a difficult day?"],
      B2: ["The feeling I didn’t have words for", "描述一种复杂或难以言说的感受，练习不夸张地表达矛盾情绪。", "Have you ever felt relieved and disappointed at the same time? What was happening?"],
      C1: ["The emotional lives we edit out", "讨论人们如何隐藏或修饰真实感受，练习细腻、克制又有层次的自我表达。", "What emotion do people around you tend to edit out of everyday conversation?"],
    },
    phrases: {
      B1: [
        ["I feel a lot better now.", "我现在感觉好多了。", "简单描述情绪好转。", "I feel a lot better now, thanks for asking."],
        ["That made my day.", "那让我一整天都很开心。", "小事带来的大快乐，非常口语。", "Your message made my day."],
        ["I’m a little nervous.", "我有点紧张。", "直接说出情绪，简单自然。", "I’m a little nervous about the interview."],
        ["I’m really happy for you.", "我真为你高兴。", "真诚祝福，适合朋友间。", "You got the job? I’m really happy for you."],
        ["I need some time alone.", "我需要一点独处时间。", "清楚表达需要，不伤人。", "I need some time alone to think."],
        ["Thanks for listening.", "谢谢你听我说。", "表达感谢，结束倾诉时很自然。", "Thanks for listening—I feel lighter now."],
      ],
      B2: [
        ["I’ve been feeling a bit out of sorts.", "我最近有点不在状态。", "比 sad 更轻也更模糊，适合不想具体解释时。", "I’ve been feeling a bit out of sorts this week."],
        ["It took a weight off my shoulders.", "这让我如释重负。", "形容压力或担忧被解除，不一定真的完成了任务。", "Finally talking about it took a weight off my shoulders."],
        ["I’m torn between the two.", "我在两者之间很纠结。", "强调两种选择或感受都在拉扯你。", "I’m torn between wanting a change and missing what I have now."],
        ["It’s slowly sinking in.", "我慢慢意识到／消化这件事。", "常用于消息、变化或情绪逐渐变得真实。", "The news is good; it’s just slowly sinking in."],
        ["That meant more than you know.", "那对我的意义比你想象的大。", "真诚表达感谢，适合对方一个看似很小的举动。", "Your message meant more than you know."],
        ["I don’t want to make a big deal out of it.", "我不想把事情弄得太夸张。", "分享感受前先降低压力，不代表感受不重要。", "I don’t want to make a big deal out of it, but it did bother me."],
      ],
      C1: [
        ["I’m relieved, but there’s a bittersweet side to it.", "我松了口气，但也有些苦乐参半。", "一层里同时保留两种真实情绪，比 happy but sad 更细腻。", "I’m relieved, but there’s a bittersweet side to leaving."],
        ["I keep circling back to how I felt that day.", "我总是不由自主地回想那天的感受。", "circle back to 用于思绪反复回到某处，细腻。", "I keep circling back to how I felt that day."],
        ["It’s a feeling I can describe but not quite name.", "这种感觉我能描述，却说不准该叫什么。", "describe but not name 表达难以命名的情绪。", "It’s a feeling I can describe but not quite name."],
        ["There’s an honesty in admitting you’re not okay.", "承认自己不好过，本身就是一种诚实。", "抽象名词开头，适合深度情绪表达。", "There’s an honesty in admitting you’re not okay."],
        ["I’ve made peace with the parts I can’t change.", "我已经和不能改变的部分和解了。", "make peace with 表示接纳，比 accept 更有过程感。", "I’ve made peace with the parts I can’t change."],
        ["What I felt wasn’t loud; it was just persistent.", "我的感受并不激烈，只是一直在。", "用对比句给情绪以克制的层次。", "What I felt wasn’t loud; it was just persistent."],
      ],
    },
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
  const phraseSet = scene.phrases[difficulty] || scene.phrases.B2;
  return {
    topicTitle,
    topicPrompt,
    coachOpening,
    phrases: phraseSet.map(([english, meaningZh, nuanceTip, example], index) => ({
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
    sceneId: typeof phrase.sceneId === "string" ? phrase.sceneId.trim() : "",
    visualPrompt: typeof phrase.visualPrompt === "string" ? phrase.visualPrompt.trim() : "",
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

const ILLUSTRATION_SCENE_IDS = PHRASE_ILLUSTRATIONS.map((illustration) => illustration.id);
const ILLUSTRATION_CATALOG = PHRASE_ILLUSTRATIONS
  .map((illustration) => `- ${illustration.id}: ${illustration.promptHint}`)
  .join("\n");

const TOPIC_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    topicTitle: { type: "string" },
    topicPrompt: { type: "string" },
    coachOpening: { type: "string" },
    phrases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          english: { type: "string" },
          meaningZh: { type: "string" },
          nuanceTip: { type: "string" },
          example: { type: "string" },
          sceneId: { type: "string", enum: ILLUSTRATION_SCENE_IDS },
          visualPrompt: { type: "string" },
        },
        required: ["id", "english", "meaningZh", "nuanceTip", "example", "sceneId", "visualPrompt"],
      },
    },
  },
  required: ["topicTitle", "topicPrompt", "coachOpening", "phrases"],
};

async function requestGeneratedTopic(apiKey, difficulty, scenario) {
  const scenarioLabel = SCENARIOS.find((item) => item.value === scenario)?.label || "日常闲聊";
  const prompt = `Create one fresh English conversation practice topic and preview phrase deck for a Simplified Chinese speaker.
Difficulty: ${difficulty} (CEFR). Calibrate the whole deck and coach opening to this level:
- B1 (fluent first steps): high-frequency everyday short sentences and basic phrasal verbs; plain, direct structures; each sentence roughly 6-10 words; zero obscure vocabulary. The goal is daring to speak and keeping it smooth.
- B2 (natural fluency): idiomatic verb-noun collocations, common everyday and workplace idioms, natural linking and contrast; register that fits the context.
- C1 (native-like precision): nuanced high-level idioms, hedged, tactful or weighing structures, and abstract insight; precise, distinctive wording.
Every phrase, meaningZh, nuanceTip and example must clearly belong to the requested level, and the three levels must not read like the same deck.
Scenario: ${scenarioLabel}.

Illustration catalog. Each phrase card shows one small watercolor illustration, so choose the sceneId whose visual mood best matches the phrase's image and emotional nuance:
${ILLUSTRATION_CATALOG}

Choose exactly one sceneId from the catalog for every phrase. Spread the choices across the deck and never reuse a sceneId within the same deck; there are 14 illustrations for at most 8 phrases.

For every phrase also write visualPrompt: one vivid English sentence describing a cinematic 35mm American TV drama film still that makes the expression instantly understandable. Favor cinematic street views, atmospheric interiors, symbolic everyday objects, natural light and shadow, over-the-shoulder framing, or hands-only gestures. Avoid close-up human faces; if a person appears, keep the face turned away, partial, or softly out of focus, and never describe a detailed frontal portrait. Keep it photorealistic, emotionally honest and self-contained. Never mention text, subtitles, captions, watermarks, logos or written words in the scene.

Return only JSON with exactly this shape: {"topicTitle":"short engaging English title","topicPrompt":"one or two Simplified Chinese sentences inviting a personal conversation","coachOpening":"one warm English opening turn with one question","phrases":[{"id":"phrase-1","english":"natural reusable expression","meaningZh":"concise Simplified Chinese meaning","nuanceTip":"short Simplified Chinese nuance or usage tip","example":"natural English example sentence","sceneId":"one id from the illustration catalog","visualPrompt":"one cinematic English scene sentence favoring setting, gesture or object over a close-up face, no text in frame"}]}.
Provide 6 to 8 phrases. Avoid textbook clichés unless they are genuinely common. Do not include pronunciation guides, scoring, markdown, or extra fields.`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: TOPIC_RESPONSE_SCHEMA, temperature: 0.9 },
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
    if ((!apiKey && cached.source === "offline") || (apiKey && cached.source === "gemini")) {
      const topic = withPhraseIllustrations(cached, scenario);
      saveDailyTopic(topic);
      return { topic, notice: "" };
    }
  }

  if (apiKey) {
    try {
      const topic = withPhraseIllustrations(await requestGeneratedTopic(apiKey, difficulty, scenario), scenario);
      const record = { ...topic, date, difficulty, scenario, generatedAt: new Date().toISOString(), variant: 0 };
      saveDailyTopic(record);
      return { topic: record, notice: "" };
    } catch (error) {
      if (!force && topicDateMatches(cached, date, difficulty, scenario) && cached.source === "gemini") {
        const topic = withPhraseIllustrations(cached, scenario);
        saveDailyTopic(topic);
        return { topic, notice: error.message };
      }
      const topic = withPhraseIllustrations({ ...offlineTopic(difficulty, scenario, force ? previousVariant + 1 : 0), date, difficulty, scenario, variant: force ? previousVariant + 1 : 0 }, scenario);
      saveDailyTopic(topic);
      return { topic, notice: `${error.message} 当前使用内置题库。` };
    }
  }

  const variant = force ? previousVariant + 1 : previousVariant;
  const topic = withPhraseIllustrations({ ...offlineTopic(difficulty, scenario, variant), date, difficulty, scenario, variant }, scenario);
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
