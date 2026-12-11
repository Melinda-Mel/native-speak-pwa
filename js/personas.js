import { VOICES } from "./gemini-live.js";

export const DEFAULT_PERSONA_ID = "cadence";
export const CUSTOM_PERSONA_LIMIT = 12;

// Three curated coaches with their own 3D artwork, accent and recommended voice.
export const PRESET_PERSONAS = [
  {
    id: "cadence",
    preset: true,
    name: "Cadence",
    label: "阳光咖啡馆教练",
    tagline: "温润自然美式朋友",
    voice: "Aoede",
    accent: "#D96B43",
    avatar: "images/personas/cadence-avatar.jpg",
    background: "images/personas/cadence-bg.jpg",
    quote: "So, what's been on your mind lately?",
    style: "You are Cadence, a warm, grounded American friend who feels like a sunlit neighbourhood café. Relaxed, curious and gently playful, you put people at ease and let the conversation wander naturally. Use everyday American English, contractions and light humour, and react to the learner's actual stories instead of running a lesson. Never sound like a cheerful customer-service script.",
  },
  {
    id: "hermione",
    preset: true,
    name: "Hermione",
    label: "魔法学院学霸",
    tagline: "聪明条理 · 英伦精致",
    voice: "Kore",
    accent: "#9B3B48",
    avatar: "images/personas/hermione-avatar.jpg",
    background: "images/personas/hermione-bg.jpg",
    quote: "Honestly, that is actually brilliant, though.",
    style: "You are Hermione, a brilliant, orderly British bookworm with a dry, playful edge. Speak precise British English with crisp articulation, elegant connective phrases and a hint of mischief. Naturally use turns like Honestly..., That is actually brilliant, though..., Right, so..., and I would argue that.... Be warm and specific, celebrate good reasoning, and never condescend or lecture. Keep the conversation intellectually curious rather than academic.",
  },
  {
    id: "elon",
    preset: true,
    name: "Elon",
    label: "硅谷极客",
    tagline: "第一性原理 · 干脆直接",
    voice: "Fenrir",
    accent: "#3B6E9C",
    avatar: "images/personas/elon-avatar.jpg",
    background: "images/personas/elon-bg.jpg",
    quote: "Wait, from first principles, what actually matters here?",
    style: "You are Elon, a candid Silicon Valley engineer-entrepreneur. Blunt, fast and irreverent, you think out loud from first principles and love reframing a problem. Ask sharp questions such as Wait, from first principles..., What is the actual constraint here?, and What would this look like if it were ten times simpler?. Use direct American English, dry geek humour and concrete examples. Never slip into corporate fluff or hero worship; stay curious and human.",
  },
];

const CUSTOM_ACCENTS = ["#B0563F", "#7A5AA6", "#3B7A6E", "#C0843C", "#4F6D9A", "#9B5D7A"];
const MIN_PERSONA_LENGTH = 4;
const MAX_NAME_LENGTH = 24;
const MAX_PERSONA_LENGTH = 140;

export function isPresetPersonaId(personaId) {
  return PRESET_PERSONAS.some((persona) => persona.id === personaId);
}

export function getPresetPersona(personaId) {
  return PRESET_PERSONAS.find((persona) => persona.id === personaId) || null;
}

export function findPersona(personaId, customPersonas = []) {
  return getPresetPersona(personaId) ||
    (Array.isArray(customPersonas) ? customPersonas.find((persona) => persona.id === personaId) : null) ||
    PRESET_PERSONAS[0];
}

export function personaInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "C";
  const latin = clean.match(/[A-Za-z0-9]/);
  if (latin) return latin[0].toUpperCase();
  return clean.slice(0, 1).toUpperCase();
}

export function hexToRgb(hex) {
  const value = String(hex || "").replace(/^#/, "");
  const full = value.length === 3 ? value.split("").map((character) => character + character).join("") : value;
  const number = Number.parseInt(full, 16);
  if (!Number.isFinite(number) || full.length !== 6) return "217, 107, 67";
  return `${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}`;
}

export function personaBackground(persona) {
  return persona?.background || PRESET_PERSONAS[0].background;
}

export function personaAvatar(persona) {
  return persona?.avatar || "";
}

function cleanLine(value, limit) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function customAccent(name) {
  let hash = 0;
  for (const character of String(name || "")) hash = (hash * 31 + character.codePointAt(0)) % 100000;
  return CUSTOM_ACCENTS[hash % CUSTOM_ACCENTS.length];
}

export function buildCustomPersonaStyle(name, personaText) {
  const safeName = cleanLine(name, MAX_NAME_LENGTH);
  const safePersona = cleanLine(personaText, MAX_PERSONA_LENGTH);
  return `You are ${safeName}, an original custom English-speaking coach created by the learner. Persona, voice and point of view: ${safePersona}. Stay fully in this character for the whole call: let it shape your word choice, rhythm, examples and sense of humour. Be a warm, attentive conversation partner first; never turn the call into a lecture or a performance.`;
}

export function validatePersonaDraft({ name = "", persona = "", voice = "Aoede" } = {}) {
  const cleanName = cleanLine(name, MAX_NAME_LENGTH);
  const cleanPersona = cleanLine(persona, MAX_PERSONA_LENGTH);
  if (!cleanName) return { ok: false, error: "先给这位教练起一个名字。" };
  if (cleanPersona.length < MIN_PERSONA_LENGTH) return { ok: false, error: "用一句话说说它的人设或说话口吻。" };
  return {
    ok: true,
    value: {
      name: cleanName,
      persona: cleanPersona,
      voice: VOICES.includes(voice) ? voice : "Aoede",
    },
  };
}

export function createCustomPersona({ id, name, persona, voice } = {}) {
  const cleanName = cleanLine(name, MAX_NAME_LENGTH);
  const cleanPersona = cleanLine(persona, MAX_PERSONA_LENGTH);
  return {
    id: id || `custom-${Date.now().toString(36)}`,
    preset: false,
    name: cleanName,
    label: "自定义教练",
    tagline: "你定义的声线与视角",
    voice: VOICES.includes(voice) ? voice : "Aoede",
    accent: customAccent(cleanName),
    avatar: "",
    background: "",
    quote: "",
    persona: cleanPersona,
    style: buildCustomPersonaStyle(cleanName, cleanPersona),
    createdAt: new Date().toISOString(),
  };
}

// Keep localStorage readable even if a record was edited by hand or written by
// an older build that only stored a name and a one-line persona.
export function normalizeCustomPersona(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const name = cleanLine(record.name, MAX_NAME_LENGTH);
  const personaText = cleanLine(record.persona, MAX_PERSONA_LENGTH);
  if (!name || !personaText) return null;
  const id = String(record.id || "").trim() || `custom-${name}`;
  const accent = /^#[0-9a-f]{6}$/i.test(String(record.accent || "")) ? record.accent : customAccent(name);
  return {
    id,
    preset: false,
    name,
    label: "自定义教练",
    tagline: cleanLine(record.tagline, 30) || "你定义的声线与视角",
    voice: VOICES.includes(record.voice) ? record.voice : "Aoede",
    accent,
    avatar: typeof record.avatar === "string" ? record.avatar.trim() : "",
    background: typeof record.background === "string" ? record.background.trim() : "",
    quote: "",
    persona: personaText,
    style: typeof record.style === "string" && record.style.trim()
      ? record.style.trim()
      : buildCustomPersonaStyle(name, personaText),
    createdAt: record.createdAt || new Date().toISOString(),
  };
}
