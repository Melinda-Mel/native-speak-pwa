// Pure helpers for the two kinds of live conversation learning cards.
// Kept free of DOM and storage access so the same rules can be unit tested in Node.

export const CARD_TYPE_RECAST = "recast";
export const CARD_TYPE_COACH_GEM = "coach_gem";

// The live feed only follows new content while the reader is within this many
// pixels of the bottom; further up, scrolling belongs to the reader.
export const FEED_BOTTOM_THRESHOLD_PX = 60;

export function shouldStickToBottom(metrics, threshold = FEED_BOTTOM_THRESHOLD_PX) {
  const scrollHeight = Number(metrics?.scrollHeight) || 0;
  const scrollTop = Math.max(0, Number(metrics?.scrollTop) || 0);
  const clientHeight = Number(metrics?.clientHeight) || 0;
  return scrollHeight - scrollTop - clientHeight <= threshold;
}

export function cardType(card) {
  return card?.type === CARD_TYPE_COACH_GEM ? CARD_TYPE_COACH_GEM : CARD_TYPE_RECAST;
}

export function cardPrimaryText(card) {
  return String(card?.native_way || card?.expression || "").replace(/\s+/g, " ").trim();
}

export function normalizeCardText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/'/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Two utterances count as the same thought when they are (nearly) identical or
// share almost all of their meaningful words. Used both for duplicate cards and
// for matching a Live log_recast back to the learner turn that produced it.
export function textsAreSimilar(left, right, threshold = 0.66) {
  const a = normalizeCardText(left);
  const b = normalizeCardText(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 10 && longer.includes(shorter)) return true;
  const wordsA = new Set(a.split(" ").filter((word) => word.length > 1));
  const wordsB = new Set(b.split(" ").filter((word) => word.length > 1));
  if (!wordsA.size || !wordsB.size) return false;
  let overlap = 0;
  for (const word of wordsA) {
    if (wordsB.has(word)) overlap += 1;
  }
  return overlap / Math.min(wordsA.size, wordsB.size) >= threshold;
}

export function isDuplicateCard(cards, candidate) {
  const type = cardType(candidate);
  const primary = cardPrimaryText(candidate);
  if (!primary) return true;
  return (Array.isArray(cards) ? cards : []).some((card) => (
    cardType(card) === type && textsAreSimilar(cardPrimaryText(card), primary, 0.8)
  ));
}

export function learningCardLabel(card) {
  return cardType(card) === CARD_TYPE_COACH_GEM ? "教练金句" : "地道改写";
}

export function countLearningCards(cards) {
  let recasts = 0;
  let gems = 0;
  for (const card of Array.isArray(cards) ? cards : []) {
    if (cardType(card) === CARD_TYPE_COACH_GEM) gems += 1;
    else recasts += 1;
  }
  return { recasts, gems };
}

const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));

const noIcon = () => "";

// One renderer for both card types and both places they appear:
// context "live" -> warm feed card, context "review" -> review/favorites card.
export function renderLearningCard(card, {
  context = "live",
  sessionId = "",
  topicTitle = "",
  favorite = false,
  icon = noIcon,
} = {}) {
  const type = cardType(card);
  const gem = type === CARD_TYPE_COACH_GEM;
  const live = context === "live";
  const id = escapeHTML(card?.id || "");
  const safeTitle = escapeHTML(String(card?.native_way || "").trim());
  const safeSessionId = escapeHTML(sessionId);
  const safeTopicTitle = escapeHTML(topicTitle);
  const category = escapeHTML(card?.category || (gem ? "教练金句" : "地道表达"));
  const actionLabel = gem ? "这句金句" : "这条改写";
  const typeLabel = gem ? (live ? "教练刚用了" : "教练金句") : "地道改写";
  const typeTag = `<span class="card-type-tag ${gem ? "is-gem" : "is-recast"}">${typeLabel}</span>`;
  const listenButton = `<button class="recast-listen-button" type="button" data-listen-recast="${id}" aria-label="朗读${actionLabel}">${icon("volume")}</button>`;
  const favoriteButton = `<button class="favorite-button${favorite ? " active" : ""}" type="button" data-favorite="${id}" data-session-id="${safeSessionId}" data-topic-title="${safeTopicTitle}" aria-label="${favorite ? "取消收藏" : "收藏"}${actionLabel}" aria-pressed="${favorite}">${icon("star")}</button>`;
  const actions = `${listenButton}${favoriteButton}`;

  let body;
  if (gem) {
    body = `
      <h3 class="coach-gem-expression">${safeTitle}</h3>
      <p class="gem-meaning">${escapeHTML(card?.meaning_zh || "")}</p>
      ${card?.example_from_coach ? `<p class="gem-example">“${escapeHTML(card.example_from_coach)}”</p>` : ""}
      <p class="tip">${escapeHTML(card?.tip_zh || "")}</p>
      ${live ? "" : `<span class="category-tag">${category}</span>`}`;
  } else {
    body = live
      ? `<p class="you-said"><strong>You said</strong><span class="you-said-text">${escapeHTML(card?.user_said || "")}</span></p>
        <h3 class="recast-native"><span class="recast-arrow" aria-hidden="true">→</span><span>${safeTitle}</span></h3>
        <p class="tip">${escapeHTML(card?.tip_zh || "")}</p>`
      : `<p class="you-said"><span>You said</span>${escapeHTML(card?.user_said || "")}</p>
        <h3>${safeTitle}</h3>
        <p class="tip">${escapeHTML(card?.tip_zh || "")}</p>
        <span class="category-tag">${category}</span>`;
  }

  const topLine = live
    ? `<div class="card-topline">
        <div class="card-topline-left">${typeTag}<span class="card-category">${category}</span></div>
        <div class="card-actions">${actions}</div>
      </div>`
    : "";

  return `
    <article class="${live ? "recast-card" : "review-recast"}${gem ? (live ? " coach-gem-card" : " coach-gem-review") : ""}" data-recast-id="${id}" data-card-type="${type}">
      ${live ? topLine : `${typeTag}${body}${actions}`}
      ${live ? body : ""}
    </article>
  `;
}
