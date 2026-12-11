// Pure helpers for the two kinds of live conversation learning cards.
// Kept free of DOM and storage access so the same rules can be unit tested in Node.

export const CARD_TYPE_RECAST = "recast";
export const CARD_TYPE_COACH_GEM = "coach_gem";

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
  const typeTag = live
    ? ""
    : `<span class="card-type-tag ${gem ? "is-gem" : "is-recast"}">${gem ? "教练金句" : "地道改写"}</span>`;
  const badge = live && gem ? '<span class="gem-badge">教练刚用了</span>' : "";
  const body = gem
    ? `${badge}
      <h3 class="coach-gem-expression">${safeTitle}</h3>
      <p class="gem-meaning">${escapeHTML(card?.meaning_zh || "")}</p>
      ${card?.example_from_coach ? `<p class="gem-example">“${escapeHTML(card.example_from_coach)}”</p>` : ""}
      <p class="tip">${escapeHTML(card?.tip_zh || "")}</p>
      <span class="category-tag">${category}</span>`
    : `<p class="you-said">${live ? "<strong>You said</strong>" : "<span>You said</span>"}${escapeHTML(card?.user_said || "")}</p>
      <h3>${safeTitle}</h3>
      <p class="tip">${escapeHTML(card?.tip_zh || "")}</p>
      <span class="category-tag">${category}</span>`;

  return `
    <article class="${live ? "recast-card" : "review-recast"}${gem ? (live ? " coach-gem-card" : " coach-gem-review") : ""}" data-recast-id="${id}" data-card-type="${type}">
      ${typeTag}${body}
      <button class="recast-listen-button" type="button" data-listen-recast="${id}" aria-label="朗读${actionLabel}">${icon("volume")}</button>
      <button class="favorite-button${favorite ? " active" : ""}" type="button" data-favorite="${id}" data-session-id="${safeSessionId}" data-topic-title="${safeTopicTitle}" aria-label="${favorite ? "取消收藏" : "收藏"}${actionLabel}" aria-pressed="${favorite}">${icon("star")}</button>
    </article>
  `;
}
