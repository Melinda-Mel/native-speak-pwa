import { getCachedPhraseImage, saveCachedPhraseImage } from "./store.js";

export const COGVIEW_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/images/generations";
export const COGVIEW_MODEL = "cogview-3-flash";
export const COGVIEW_SIZE = "1152x768";
export const CINEMATIC_FILM_PROMPT = "Cinematic 35mm American TV drama film still, authentic candid moment, rich warm film lighting, shallow depth of field, vivid storytelling, strictly no text, no subtitles, no watermarks. Prefer cinematic street views, atmospheric interiors, symbolic everyday objects, natural light and shadow, or over-the-shoulder and hands-only framing. Avoid close-up human faces and never render a detailed frontal face.";

const SCENARIO_MOOD = {
  daily: "Set it in an ordinary, warmly lit everyday home or neighborhood moment.",
  work: "Set it in a believable modern workplace with quiet human detail.",
  travel: "Set it in an evocative real travel location with cinematic depth.",
  opinion: "Frame it like an intimate conversation scene that leaves room for thought.",
  emotion: "Keep the performance subtle and emotionally honest, like a quiet dramatic beat.",
};

const CLEAN_PROMPT_LIMIT = 900;
const IMAGE_REQUEST_GAP_MS = 600;
const RATE_LIMIT_RETRY_DELAY_MS = 2500;
let lastImageRequestFinishedAt = 0;
let imageRequestTail = Promise.resolve();

const sleep = (ms) => new Promise((resolve) => globalThis.setTimeout(resolve, ms));

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function sceneDescription(phrase) {
  const visualPrompt = cleanText(phrase?.visualPrompt);
  if (visualPrompt) return visualPrompt.slice(0, CLEAN_PROMPT_LIMIT);
  const english = cleanText(phrase?.english);
  const meaning = cleanText(phrase?.meaningZh);
  const example = cleanText(phrase?.example);
  const parts = [];
  if (english) parts.push(`A candid, specific life moment that instantly conveys the English expression "${english}"`);
  if (meaning) parts.push(`the feeling of ${meaning}`);
  if (example) parts.push(`the situation: ${example}`);
  return parts.join(", ").slice(0, CLEAN_PROMPT_LIMIT) || "A warm, ordinary human moment full of small cinematic detail";
}

export function buildPhraseScenePrompt(phrase, scenario) {
  const mood = SCENARIO_MOOD[scenario] || "";
  const scene = sceneDescription(phrase).replace(/[.。]+$/, "");
  return `${CINEMATIC_FILM_PROMPT} Scene: ${scene}.${mood ? ` ${mood}` : ""} 16:9 widescreen composition, photorealistic, natural body language, composition focused on the setting, gesture and atmosphere rather than a frontal face.`;
}

function abortError() {
  const error = new Error("生图等待超时，请稍后重试。");
  error.code = "timeout";
  return error;
}

async function performCogViewRequest({ apiKey, prompt, size = COGVIEW_SIZE, timeout = 90000 }) {
  const key = String(apiKey || "").trim();
  if (!key) {
    const error = new Error("请先在设置中填入智谱 CogView API Key。");
    error.code = "missing_key";
    throw error;
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeout);
  const post = () => fetch(COGVIEW_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: COGVIEW_MODEL,
      prompt,
      size,
    }),
    signal: controller.signal,
  });
  const readPayload = async (response) => {
    try {
      return await response.json();
    } catch {
      return null;
    }
  };
  try {
    let response = await post();
    let payload = await readPayload(response);
    if (response.status === 429) {
      await sleep(RATE_LIMIT_RETRY_DELAY_MS);
      response = await post();
      payload = await readPayload(response);
    }
    if (!response.ok) {
      const detail = cleanText(payload?.error?.message || payload?.message || "");
      const error = new Error(
        response.status === 401 || response.status === 403
          ? "智谱 API Key 无效或没有 CogView-3-Flash 生图权限。"
          : response.status === 429
            ? "智谱生图请求偏快，已自动排队重试，稍等即可"
            : response.status === 400
              ? `生图请求被拒绝${detail ? `：${detail}` : "，请检查 Key 权限或提示词后重试。"}`
              : `智谱生图服务暂时不可用（${response.status}），请稍后重试。`,
      );
      error.code = response.status === 401 || response.status === 403 ? "auth" : response.status === 429 ? "rate_limit" : "request";
      error.status = response.status;
      throw error;
    }
    const url = payload?.data?.[0]?.url;
    if (typeof url !== "string" || !url) {
      const error = new Error("智谱返回了空画面，请点“换一帧”重试。");
      error.code = "empty";
      throw error;
    }
    return url;
  } catch (error) {
    if (error.name === "AbortError") throw abortError();
    if (error instanceof TypeError) {
      const networkError = new Error("无法连接智谱生图服务，请检查网络或浏览器限制。");
      networkError.code = "network";
      throw networkError;
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * CogView-3-Flash free tier allows only one request at a time. Every request
 * goes through this serialized gate and waits ~600ms after the previous image.
 */
export function requestCogViewImage(options) {
  const task = async () => {
    const gap = IMAGE_REQUEST_GAP_MS - (Date.now() - lastImageRequestFinishedAt);
    if (lastImageRequestFinishedAt && gap > 0) await sleep(gap);
    try {
      return await performCogViewRequest(options);
    } finally {
      lastImageRequestFinishedAt = Date.now();
    }
  };
  const result = imageRequestTail.then(task, task);
  imageRequestTail = result.then(() => undefined, () => undefined);
  return result;
}

export async function generatePhraseSceneImage({ apiKey, phrase, scenario, force = false } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) {
    const error = new Error("请先在设置中填入智谱 CogView API Key。");
    error.code = "missing_key";
    throw error;
  }
  const cacheKey = cleanText(phrase?.english || phrase?.meaningZh || phrase?.id || "");
  if (!force && cacheKey) {
    const cached = getCachedPhraseImage(cacheKey);
    if (cached) return cached;
  }
  const url = await requestCogViewImage({
    apiKey: key,
    prompt: buildPhraseScenePrompt(phrase, scenario),
  });
  if (cacheKey) saveCachedPhraseImage(cacheKey, url);
  return url;
}

/**
 * Generate scene images strictly one at a time. `onImageReady(phraseId, url)` is
 * called once per image, letting the UI fade cards in one at a time.
 */
export function queuePhraseSceneImages({
  apiKey,
  phrases,
  scenario,
  concurrency = 1,
  force = false,
  onImageStart,
  onImageReady,
  onImageError,
} = {}) {
  const queue = Array.isArray(phrases) ? phrases.filter(Boolean).slice() : [];
  const limit = 1;
  let cancelled = false;

  const worker = async () => {
    while (!cancelled) {
      const phrase = queue.shift();
      if (!phrase) return;
      try {
        const cacheKey = cleanText(phrase.english || phrase.meaningZh || phrase.id || "");
        const cached = !force && cacheKey ? getCachedPhraseImage(cacheKey) : "";
        if (cached) {
          if (!cancelled) onImageReady?.(phrase.id, cached, { cached: true });
          continue;
        }
        if (!cancelled) onImageStart?.(phrase.id, phrase);
        const url = await generatePhraseSceneImage({ apiKey, phrase, scenario, force });
        if (!cancelled) onImageReady?.(phrase.id, url, { cached: false });
      } catch (error) {
        if (!cancelled) onImageError?.(phrase.id, error, phrase);
      }
    }
  };

  const done = Promise.all(Array.from({ length: Math.min(limit, queue.length) }, () => worker())).then(() => undefined);
  return {
    done,
    cancel() {
      cancelled = true;
      queue.length = 0;
    },
  };
}

export async function testImageConnection(apiKey) {
  if (!String(apiKey || "").trim()) return { ok: false, message: "请先粘贴智谱 API Key，再测试生图连接。" };
  try {
    const url = await requestCogViewImage({
      apiKey,
      prompt: buildPhraseScenePrompt({
        english: "a small everyday moment that feels quietly hopeful",
        meaningZh: "一个安静而充满希望的小瞬间",
        example: "A woman opens her apartment window to let the morning light in.",
      }, "daily"),
    });
    return { ok: true, message: "连接成功，CogView-3-Flash 已生成一张测试画面。", url };
  } catch (error) {
    return { ok: false, message: error.message || "生图连接失败，请稍后重试。" };
  }
}

export const PIXAR_3D_STYLE = "Premium Pixar-style / Disney-style 3D animated feature film look, soft subsurface skin shading, expressive rounded features, tactile materials, gentle cinematic volumetric light, warm bright palette, clean composition, high detail, no text, no subtitles, no watermark, no logos, no UI, no real identifiable person, original character design.";

export const PERSONA_SCENE_SIZE = "864x1152";

function personaPromptSubject(persona) {
  const name = cleanText(persona?.name).slice(0, 40);
  const description = cleanText(persona?.persona).slice(0, 220);
  return description
    ? `An original character named ${name}: ${description}`
    : `An original friendly English-conversation coach character named ${name || "Cadence"}`;
}

export function buildPersonaAvatarPrompt(persona) {
  return `${PIXAR_3D_STYLE} Square character portrait, head and shoulders, centered, looking toward the viewer with a warm approachable expression, friendly eyes, clear personality in the styling. ${personaPromptSubject(persona)} Bright airy background with a soft warm gradient. Do not depict a real celebrity or existing copyrighted character.`;
}

export function buildPersonaScenePrompt(persona) {
  return `${PIXAR_3D_STYLE} Vertical environment concept art for the character's personal world: ${personaPromptSubject(persona)}. Show a bright, airy, inviting 3D scene that fits this character's personality and daily world, with soft morning light, layered depth and a clear open foreground for conversation UI. Empty environment with no people, no characters, no text, no logos.`;
}

export async function generatePersonaAvatar({ apiKey, persona } = {}) {
  return requestCogViewImage({
    apiKey,
    prompt: buildPersonaAvatarPrompt(persona),
    size: "1024x1024",
  });
}

export async function generatePersonaScene({ apiKey, persona } = {}) {
  return requestCogViewImage({
    apiKey,
    prompt: buildPersonaScenePrompt(persona),
    size: PERSONA_SCENE_SIZE,
  });
}

// One avatar and one scene, strictly back to back through the shared CogView
// queue so a 429 on the first image still gets the built-in retry before the
// second request is attempted.
export async function generatePersonaImages({ apiKey, persona, onAvatar, onScene } = {}) {
  const avatar = await generatePersonaAvatar({ apiKey, persona });
  onAvatar?.(avatar);
  const background = await generatePersonaScene({ apiKey, persona });
  onScene?.(background);
  return { avatar, background };
}
