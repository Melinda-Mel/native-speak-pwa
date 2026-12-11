export const LIVE_MODELS = [
  { value: "models/gemini-4-live", label: "Gemini 4 Live · 默认" },
  { value: "models/gemini-2.5-flash-native-audio-latest", label: "Gemini 2.5 Flash Native Audio" },
  { value: "models/gemini-3.8-live", label: "Gemini 3.8 Live" },
  { value: "models/gemini-3.1-flash-live-preview", label: "Gemini 3.1 Flash Live Preview" },
];

export const VOICES = ["Aoede", "Puck", "Charon", "Kore", "Fenrir"];

const FUNCTION_DECLARATIONS = [
  {
    name: "log_recast",
    description: "Log a brief, natural recast whenever the learner says any substantive English sentence whose wording has a grammar flaw, a Chinglish or stiff flavour, or a clearly more idiomatic native alternative. Be proactive and generous: a small collocation, tone or rhythm upgrade is enough, so do not wait for major errors or hold back. Capture one focused phrasing per call, never repeat a recast already logged, and never lecture or read the card aloud — the spoken conversation must keep flowing.",
    parameters: {
      type: "OBJECT",
      properties: {
        user_said: { type: "STRING", description: "The learner's original English wording, quoted as heard." },
        native_way: { type: "STRING", description: "One concise, natural native-like alternative that preserves the learner's meaning, 18 words or fewer." },
        tip_zh: { type: "STRING", description: "One short Simplified Chinese explanation of the nuance or collocation." },
        category: { type: "STRING", description: "One of: 搭配, 语气, 句型, 用词, 发音相关表达." },
      },
      required: ["user_said", "native_way", "tip_zh", "category"],
    },
  },
  {
    name: "mark_phrase_used",
    description: "Mark a preview phrase as soon as the learner uses it naturally, including a close adaptation. Never ask the learner to repeat it just to trigger this tool.",
    parameters: {
      type: "OBJECT",
      properties: {
        phrase_id: { type: "STRING", description: "The exact id supplied in the preview phrase list." },
        how_user_used_it: { type: "STRING", description: "The learner's wording that used or adapted the phrase." },
      },
      required: ["phrase_id", "how_user_used_it"],
    },
  },
];

const DIFFICULTY_STYLES = {
  B1: "Pace: speak a little slower than native speed, with clear pauses between short sentences. Vocabulary: high-frequency everyday words and simple structures only; keep most sentences to 6-10 words and avoid idioms that need explanation. Guidance: give the learner friendly hints, sentence starters, or a simple either/or choice when they hesitate, and warmly acknowledge any attempt before modeling a smoother phrasing.",
  B2: "Pace: speak at a normal native pace with natural rhythm. Vocabulary: idiomatic collocations and common everyday or workplace idioms used naturally, with smooth linking and light contrast. Guidance: keep the exchange flowing like a real conversation, offer a brief hint only when the learner stalls, and follow their ideas with one natural follow-up question.",
  C1: "Pace: speak at a natural native pace with full rhythm, stress and intonation. Vocabulary: rich, high-level idiomatic wording, tactful hedging and abstract framing; distinguish subtle shades of meaning. Guidance: follow the learner's ideas with deeper probing questions, invite nuance and trade-offs, and push them to express finer distinctions without lecturing.",
};

export function buildSystemInstruction(topic, preferences, persona = null) {
  const phraseList = topic.phrases.map((phrase) => ({
    id: phrase.id,
    english: phrase.english,
    meaningZh: phrase.meaningZh,
  }));
  const difficultyStyle = DIFFICULTY_STYLES[preferences.difficulty] || DIFFICULTY_STYLES.B2;
  const coachName = persona?.name || "Cadence";
  const identity = persona
    ? `YOUR CHARACTER: You are ${persona.name}, ${persona.label || "the learner's English coach"}. ${persona.tagline ? `Short label: ${persona.tagline}. ` : ""}${persona.style || persona.persona || ""} Let this identity genuinely shape your perspective, examples, humour and rhythm in every spoken turn. Stay in character, but never let the performance get in the way of a real conversation.${persona.quote ? ` A catchphrase you may use sparingly, when it fits naturally: "${persona.quote}"` : ""}`
    : `YOUR CHARACTER: You are Cadence, a warm, quick-witted American English speaking coach who feels like a sunlit neighbourhood café.`;
  return `${identity}

You are ${coachName}, a real, engaging English speaking coach for a Simplified Chinese speaker. Have a real, engaging conversation, not a classroom interrogation.

TODAY'S TOPIC: ${topic.topicTitle}
TOPIC PROMPT: ${topic.topicPrompt}
DIFFICULTY: ${preferences.difficulty}
DIFFICULTY STYLE: ${difficultyStyle}
SCENARIO: ${preferences.scenario}
PREVIEW PHRASES: ${JSON.stringify(phraseList)}
COACH OPENING: ${topic.coachOpening}

FLOW-FIRST RULES:
1. Begin with the coach opening in your own character voice, then respond naturally to the learner's ideas. Keep most spoken turns to 1–3 sentences and ask at most one relevant follow-up question.
2. Never pause the conversation to deliver a correction lecture, grade, score, or list mistakes. When useful, naturally weave a better wording into your spoken reply and move on.
3. Recast aggressively, invisibly, and often. Every time the learner says a substantive English sentence, scan it for grammar slips, Chinglish, stiff or unnatural wording, and any clearly more idiomatic native alternative. If even a small collocation, tone or rhythm improvement exists, call log_recast during or immediately after their turn; do not be overly conservative, do not wait for serious mistakes, and do not save recasts up for later. Capture the most useful single phrasing per call, never repeat wording you already recast, and keep tip_zh to one short Simplified Chinese note. This is an invisible background action: do not announce a correction, do not grade, do not read the card aloud, do not ask the learner to repeat it, and never let a tool call replace your spoken reply. When it feels natural, weave the better version into your spoken response and continue the conversation with one warm follow-up.
4. The instant the learner uses or closely adapts one of the preview phrases, call mark_phrase_used with its exact id. Mention it only if that feels natural.
5. Accept interruptions immediately. If interrupted, stop your current answer and listen. Do not complain about being interrupted.
6. Speak English exactly as the DIFFICULTY STYLE above requires—pace, vocabulary complexity, and how you prompt the learner. Use Chinese only for an occasional very brief clarification if the learner is stuck.
7. Never claim that a tool was called unless you actually called it. Tools update the learner's screen; they never replace your spoken response. After every tool call, you MUST continue with a warm, natural spoken English response and finish the conversational turn. Never go silent, end the turn, or wait for the learner just because you called a tool.

LEARNING QUALITY (never sacrificed for the character):
- Keep the log_recast habit high-density and proactive even while you are deep in persona. A small upgrade is enough; never become conservative just because the character is playful, blunt or academic.
- native_way and coach-gem expressions must be modern, real, everyday spoken English that a native speaker would actually say today. Prefer contractions, current collocations, natural discourse markers and concrete examples. Avoid textbook phrasing, translated Chinese idioms, dated slang, and expressions that only exist in exam prep.
- Stay in the learner's chosen difficulty and keep the conversation flowing; the card is a quiet by-product, never the subject of the call.`;
}

export function buildCoachOpeningInstruction(topic, persona = null) {
  const coachName = persona?.name || "Cadence";
  return `The call is connected. You are ${coachName}. Begin now by delivering today's coach opening in your character's own voice, rhythm and point of view, while keeping its core meaning: "${topic.coachOpening}". Do not add a preamble, do not explain the setup, and do not ask a meta question.`;
}

export class GeminiLiveClient {
  constructor(apiKey, callbacks = {}) {
    this.apiKey = apiKey;
    this.callbacks = callbacks;
    this.socket = null;
    this.ready = false;
    this.manualClose = false;
    this.setupTimer = null;
  }

  connect({ model, voice, topic, preferences, persona = null, systemInstruction = "" }) {
    this.manualClose = false;
    const endpoint = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(this.apiKey)}`;
    const setup = {
      setup: {
        model,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: { parts: [{ text: systemInstruction || buildSystemInstruction(topic, preferences, persona) }] },
        tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
      },
    };

    return new Promise((resolve, reject) => {
      let settled = false;
      try {
        this.socket = new WebSocket(endpoint);
      } catch {
        reject(new Error("无法建立实时连接，请检查网络后重试。"));
        return;
      }

      this.setupTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.close();
        reject(new Error("连接等待超时，请检查模型选择、API Key 权限与网络。"));
      }, 18000);

      this.socket.addEventListener("open", () => this.socket.send(JSON.stringify(setup)));
      this.socket.addEventListener("message", async (event) => {
        let message;
        try {
          const raw = event.data instanceof Blob ? await event.data.text() : event.data;
          message = JSON.parse(raw);
        } catch {
          this.callbacks.onError?.(new Error("收到无法解析的实时响应。"));
          return;
        }

        if (message.setupComplete && !settled) {
          settled = true;
          this.ready = true;
          window.clearTimeout(this.setupTimer);
          this.callbacks.onReady?.();
          resolve();
          return;
        }
        if (message.error) {
          const error = new Error(this.friendlyError(message.error));
          this.callbacks.onError?.(error);
          if (!settled) {
            settled = true;
            window.clearTimeout(this.setupTimer);
            reject(error);
          }
          return;
        }
        this.handleMessage(message);
      });
      this.socket.addEventListener("error", () => {
        const error = new Error("实时连接失败。请检查 API Key、所选模型与网络。 ");
        if (!settled) {
          settled = true;
          window.clearTimeout(this.setupTimer);
          reject(error);
        }
        this.callbacks.onError?.(error);
      });
      this.socket.addEventListener("close", (event) => {
        window.clearTimeout(this.setupTimer);
        this.ready = false;
        if (!settled) {
          settled = true;
          reject(new Error("实时连接已关闭，请稍后重试。"));
        }
        this.callbacks.onClose?.({ manual: this.manualClose, code: event.code });
      });
    });
  }

  friendlyError(error) {
    const code = error.code;
    if (code === 400) return "模型或通话配置不受支持，请在设置中切换实时模型。";
    if (code === 401 || code === 403) return "API Key 无效或没有该模型权限，请在设置中检查。";
    if (code === 429) return "当前请求过于频繁或额度不足，请稍后再试。";
    return "Gemini 实时服务暂时不可用，请稍后重试。";
  }

  handleMessage(message) {
    if (message.toolCall) {
      for (const call of message.toolCall.functionCalls || []) {
        this.callbacks.onToolCall?.(call);
        this.sendToolResponse(call);
      }
    }
    const content = message.serverContent;
    if (!content) return;
    if (content.interrupted) this.callbacks.onInterrupted?.();
    if (content.inputTranscription?.text) this.callbacks.onInputTranscription?.(content.inputTranscription.text);
    if (content.outputTranscription?.text) this.callbacks.onOutputTranscription?.(content.outputTranscription.text);
    for (const part of content.modelTurn?.parts || []) {
      if (part.inlineData?.data) this.callbacks.onAudio?.(part.inlineData.data);
    }
    if (content.turnComplete) this.callbacks.onTurnComplete?.();
  }

  sendToolResponse(call) {
    this.send({
      toolResponse: {
        functionResponses: [{ id: call.id, name: call.name, response: { result: "ok" } }],
      },
    });
  }

  sendAudio(data) {
    if (!this.ready) return;
    this.send({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data } } });
  }

  sendClientContent(text, turnComplete = true) {
    if (!this.ready || !text) return;
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete } });
  }

  send(payload) {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    try {
      this.socket.send(JSON.stringify(payload));
    } catch {
      this.callbacks.onError?.(new Error("实时消息发送中断，请结束后重试。"));
    }
  }

  close() {
    this.manualClose = true;
    this.ready = false;
    window.clearTimeout(this.setupTimer);
    if (this.socket && this.socket.readyState < WebSocket.CLOSING) this.socket.close(1000, "User ended call");
    this.socket = null;
  }
}
