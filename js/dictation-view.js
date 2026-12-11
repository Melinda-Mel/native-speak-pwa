import { base64ToFloat32 } from "./audio-engine.js";
import { GeminiLiveClient } from "./gemini-live.js";
import {
  addCompletionToProgress,
  annotateRealArticle,
  buildDictationPassageText,
  challengeProgress,
  CORPUS_LIBRARY_SIZE,
  corpusEntriesFor,
  corpusEntryMeta,
  createCorpusArticle,
  createCustomArticle,
  createPassageStreamer,
  DICTATION_DIFFICULTIES,
  DICTATION_TOPICS,
  dictationFavoriteCard,
  dictationPassageCacheKey,
  enrichCustomArticle,
  loadRealArticle,
  passageSegments,
  SCORE_DIMENSION_LABELS,
  scoreDelta,
  scoreShadowingRecording,
  SHORT_WARMUP_SENTENCES,
  sliceArticleLength,
  TEN_ARTICLE_GOAL,
  tokenizeWords,
  topicLabel,
  wordDiff,
} from "./dictation-service.js";
import {
  clearDictationDraft,
  getApiKey,
  getDictationDraft,
  getDictationProgress,
  getLatestDictationDraft,
  getPreferences,
  isFavorite,
  saveDictationDraft,
  saveDictationProgress,
  toggleFavorite,
} from "./store.js";

const COACH_VOICE_INSTRUCTION = "Read the English sentence in the user's message aloud exactly as written, in a warm, natural native-speaker tone. Never greet, ask a question, translate, explain, comment, or add any extra words. Speak that one sentence only, then finish the turn.";
const TTS_TIMEOUT_MS = 20000;
const AUDIO_CACHE_LIMIT = 80;
const RATES = [0.8, 1, 1.15];
const NOVELTY_VOICES = new Set([
  "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Eddy", "Flo", "Fred",
  "Good News", "Grandma", "Grandpa", "Jester", "Junior", "Kathy", "Organ", "Ralph", "Reed", "Rocko",
  "Sandy", "Shelley", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
].map((name) => name.toLowerCase()));
const NATURAL_VOICE = /Natural|Online|Enhanced|Premium|Samantha|Alex|Daniel|Google US English|Aria|Jenny/i;
const MASK_STOP_WORDS = new Set([
  "a", "an", "the", "i", "im", "i'm", "you", "youre", "you're", "we", "they", "he", "she", "it", "its", "it's",
  "is", "am", "are", "was", "were", "be", "been", "being", "to", "of", "in", "on", "at", "for", "with", "and",
  "or", "but", "so", "that", "thats", "that's", "this", "these", "those", "there", "here", "as", "from", "my",
  "your", "our", "me", "us", "them", "just", "really", "very", "do", "does", "did", "have", "has", "had", "can",
  "could", "would", "should", "will", "shall", "than", "then", "too", "about", "into", "not", "no", "yes", "what",
  "when", "where", "who", "how", "why", "if", "while", "before", "after",
]);

const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function formatCompletedDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "已记录";
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(date);
}

function rateLabel(rate) {
  return rate === 1 ? "1.0x" : `${rate}x`;
}

function formatMediaTime(value) {
  const total = Math.max(0, Math.floor(Number(value) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function estimateDuration(text, rate = 1) {
  const words = tokenizeWords(text).length;
  return Math.max(1.4, (words / 2.45 + 0.35) / rate);
}

function mergeSamples(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function pickSystemVoice(voices) {
  const english = voices.filter((voice) => {
    const lang = String(voice.lang || "");
    return /^en([-_]|$)/i.test(lang) && !NOVELTY_VOICES.has(String(voice.name).toLowerCase());
  });
  const enUS = english.filter((voice) => voice.lang.replace(/_/g, "-").toLowerCase() === "en-us");
  return english.find((voice) => NATURAL_VOICE.test(voice.name)) || enUS[0] || english[0] || null;
}

function createDictationAudio({ getStatus, streamTts = null }) {
  const cache = new Map();
  const passageCache = new Map();
  const PASSAGE_CACHE_LIMIT = 4;
  let context = null;
  let sentenceSource = null;
  let sentenceUtterance = null;
  let activeLive = null;
  let activeResolve = null;
  let runToken = 0;
  let geminiUnavailable = false;
  let activePassage = null;

  async function ensureContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!context) {
      try {
        context = new AudioContextClass({ latencyHint: "interactive" });
      } catch {
        return null;
      }
    }
    if (context.state === "suspended") await context.resume().catch(() => {});
    return context;
  }

  function cacheBuffer(key, buffer) {
    if (!key || !buffer) return;
    const target = key.startsWith("passage::") ? passageCache : cache;
    target.delete(key);
    target.set(key, buffer);
    const limit = target === passageCache ? PASSAGE_CACHE_LIMIT : AUDIO_CACHE_LIMIT;
    while (target.size > limit) target.delete(target.keys().next().value);
  }

  function sentenceCacheKey(text, prefs) {
    return `sentence::${prefs.model}::${prefs.voice}::${text}`;
  }

  function passageKeyFor(article, prefs) {
    return dictationPassageCacheKey(article, { model: prefs.model, voice: prefs.voice });
  }

  function makeBuffer(samples, audioContext) {
    const buffer = audioContext.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  function settlePassage(playback, value) {
    if (!playback || playback.settled) return;
    playback.settled = true;
    window.clearInterval(playback.timer);
    playback.timer = null;
    if (activePassage === playback) activePassage = null;
    playback.resolve?.(value);
  }

  function stop() {
    runToken += 1;
    activeLive?.close();
    activeLive = null;
    if (sentenceSource) {
      try { sentenceSource.stop(); } catch { }
      try { sentenceSource.disconnect(); } catch { }
      sentenceSource = null;
    }
    if (sentenceUtterance) {
      sentenceUtterance = null;
      window.speechSynthesis?.cancel();
    }
    if (activeResolve) {
      const resolve = activeResolve;
      activeResolve = null;
      resolve(0);
    }
    if (activePassage) {
      const playback = activePassage;
      activePassage = null;
      playback.stopped = true;
      playback.streamer?.stop();
      try { playback.live?.close(); } catch { }
      playback.live = null;
      window.clearInterval(playback.timer);
      if (playback.system) {
        window.speechSynthesis?.cancel();
      } else if (playback.sources) {
        for (const node of playback.sources) {
          try { node.stop(); } catch { }
          try { node.disconnect(); } catch { }
        }
        playback.sources.clear();
      } else if (playback.source) {
        const node = playback.source;
        playback.source = null;
        try { node.stop(); } catch { }
        try { node.disconnect(); } catch { }
      }
      settlePassage(playback, 0);
    }
  }

  async function synthesize(text, { continuous = false, timeout = TTS_TIMEOUT_MS } = {}) {
    const apiKey = getApiKey();
    const prefs = getPreferences();
    return new Promise((resolve, reject) => {
      const chunks = [];
      let settled = false;
      let live = null;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (error) reject(error);
        else resolve(mergeSamples(chunks));
        live?.close();
      };
      const timer = window.setTimeout(() => finish(new Error("教练语音加载超时")), timeout);
      live = new GeminiLiveClient(apiKey, {
        onReady: () => {
          const prompt = continuous
            ? `Read the following English passage aloud as one continuous, natural broadcast. Keep going smoothly from the first sentence to the last without stopping between sentences, without greetings, commentary or extra words: ${JSON.stringify(text)}`
            : `Read this English sentence aloud exactly as written, word for word, and add nothing else: ${JSON.stringify(text)}`;
          live.sendClientContent(prompt);
        },
        onAudio: (audio) => {
          try {
            const samples = base64ToFloat32(audio);
            if (samples.length) chunks.push(samples);
          } catch {
            // Ignore a malformed audio chunk and keep waiting for the turn end.
          }
        },
        onTurnComplete: () => finish(chunks.length ? null : new Error("教练没有返回音频")),
        onError: (error) => finish(error || new Error("教练语音连接失败")),
        onClose: () => finish(new Error("教练语音连接中断")),
      });
      activeLive = live;
      live.connect({
        model: prefs.model,
        voice: prefs.voice,
        topic: { phrases: [] },
        preferences: prefs,
        systemInstruction: COACH_VOICE_INSTRUCTION,
      }).catch((error) => finish(error));
    });
  }

  function streamSegmentWithGemini({ segment, token, playback, onChunk, onTurnComplete, onError }) {
    if (typeof streamTts === "function") {
      return streamTts({ segment, token, playback, onChunk, onTurnComplete, onError }) || { cancel() {} };
    }
    const apiKey = getApiKey();
    if (!apiKey) {
      onError?.(new Error("未配置 Gemini Key，无法连接教练原声。"));
      return { cancel() {} };
    }
    const prefs = getPreferences();
    let settled = false;
    let live = null;
    const closeQuiet = () => {
      if (playback.live === live) playback.live = null;
      try { live?.close(); } catch { }
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      closeQuiet();
      onError?.(error || new Error("教练语音连接中断"));
    };
    live = new GeminiLiveClient(apiKey, {
      onReady: () => {
        if (settled) return;
        const prompt = `Read the following English passage aloud as one continuous, natural broadcast. Keep going smoothly from the first sentence to the last without stopping between sentences, without greetings, commentary or extra words: ${JSON.stringify(segment.text)}`;
        live.sendClientContent(prompt);
      },
      onAudio: (audio) => {
        if (settled || token !== runToken) return;
        try {
          const samples = base64ToFloat32(audio);
          if (samples.length) onChunk(samples);
        } catch {
          // Ignore a malformed audio chunk and keep waiting for the turn end.
        }
      },
      onTurnComplete: () => {
        if (settled) return;
        settled = true;
        onTurnComplete?.();
        closeQuiet();
      },
      onError: fail,
      onClose: () => {
        if (!settled) fail(new Error("教练语音连接中断"));
      },
    });
    playback.live = live;
    live.connect({
      model: prefs.model,
      voice: prefs.voice,
      topic: { phrases: [] },
      preferences: prefs,
      systemInstruction: COACH_VOICE_INSTRUCTION,
    }).catch(fail);
    return {
      cancel() {
        if (settled) return;
        settled = true;
        closeQuiet();
      },
    };
  }

  function startStreamingPlayback(playback, token) {
    const audioContext = context;
    if (!audioContext) return;
    const segments = passageSegments(playback.article.sentences);
    if (!segments.length) {
      playback.reject?.(new Error("没有可播放的原文"));
      return;
    }
    let failedBeforeStart = false;
    const finishWhenSettled = () => {
      if (playback.settled || playback.paused) return;
      if (playback.streamFinished && playback.sources.size === 0) settlePassage(playback, playback.duration);
    };
    playback.finishWhenSettled = finishWhenSettled;
    const streamer = createPassageStreamer({
      segments,
      sampleRate: 24000,
      rate: playback.rate,
      getNow: () => audioContext.currentTime,
      synthesizeSegment: ({ segment, index, onChunk, onTurnComplete, onError }) => {
        if (token !== runToken || playback.stopped || playback.settled) return { cancel() {} };
        return streamSegmentWithGemini({ segment, index, token, playback, onChunk, onTurnComplete, onError });
      },
      scheduleChunk: ({ samples, startAt }) => {
        if (token !== runToken || playback.stopped || playback.settled) return;
        try {
          const buffer = makeBuffer(samples, audioContext);
          const node = audioContext.createBufferSource();
          node.buffer = buffer;
          node.playbackRate.value = playback.rate;
          node.connect(audioContext.destination);
          node.addEventListener("ended", () => {
            playback.sources.delete(node);
            try { node.disconnect(); } catch { }
            finishWhenSettled();
          }, { once: true });
          node.start(startAt);
          playback.sources.add(node);
        } catch {
          // Keep the rest of the stream alive if one small buffer cannot start.
        }
      },
      onStarted: () => {
        if (playback.stopped || playback.settled) return;
        playback.started = true;
        playback.startedAt = audioContext.currentTime;
        playback.offset = 0;
        playback.duration = estimateDuration(playback.text, playback.rate);
        getStatus?.("整篇原声播放中…");
        startPassageTimer(playback);
        playback.onProgress?.(0, 0, playback.duration);
      },
      onComplete: ({ samples }) => {
        if (token !== runToken || playback.settled) return;
        if (!samples?.length) {
          getStatus?.("教练没有返回可播放的音频。");
          if (!playback.started) {
            playback.stopped = true;
            if (activePassage === playback) activePassage = null;
            playback.reject?.(new Error("教练没有返回可播放的音频"));
          } else if (playback.sources.size === 0) {
            settlePassage(playback, playback.duration);
          }
          return;
        }
        playback.streamFinished = true;
        const exactBuffer = makeBuffer(samples, audioContext);
        cacheBuffer(playback.cacheKey, exactBuffer);
        playback.duration = exactBuffer.duration / playback.rate;
        const position = Math.min(playback.duration, playback.offset + Math.max(0, audioContext.currentTime - playback.startedAt) * playback.rate);
        playback.onProgress?.(
          playback.duration ? Math.min(1, position / playback.duration) : 1,
          position,
          playback.duration,
        );
        finishWhenSettled();
      },
      onError: (error) => {
        if (token !== runToken || playback.stopped || playback.settled || failedBeforeStart) return;
        if (!playback.started) {
          failedBeforeStart = true;
          playback.stopped = true;
          playback.streamer?.stop();
          playback.live?.close();
          playback.live = null;
          if (activePassage === playback) activePassage = null;
          playback.reject?.(error || new Error("教练原声连接失败"));
          return;
        }
        getStatus?.("教练原声中断，原文播放在此停止。");
        playback.streamFinished = true;
        if (playback.sources.size === 0) settlePassage(playback, playback.duration);
      },
    });
    playback.streamer = streamer;
    streamer.start();
  }

  async function playStreamingPassage({ article, text, rate = 1, token, onProgress }) {
    getStatus?.("正在连接教练原声…");
    const audioContext = await ensureContext();
    if (!audioContext) throw new Error("浏览器不支持连续音频播放");
    const playback = {
      streaming: true, system: false, buffer: null, article, text,
      cacheKey: passageKeyFor(article, getPreferences()),
      duration: estimateDuration(text, rate), rate: rate,
      offset: 0, startedAt: 0, paused: false, stopped: false, started: false,
      source: null, sources: new Set(), timer: null, resolve: null, reject: null,
      onProgress, settled: false, streamer: null, live: null, streamFinished: false,
    };
    activePassage = playback;
    return new Promise((resolve, reject) => {
      playback.resolve = resolve;
      playback.reject = reject;
      startStreamingPlayback(playback, token);
    });
  }

  async function playSystem(text, rate, token) {
    if (token !== runToken) return 0;
    const synthesis = window.speechSynthesis;
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      getStatus?.("当前浏览器不支持语音播放。");
      return 0;
    }
    synthesis.cancel();
    const voices = synthesis.getVoices();
    const item = new SpeechSynthesisUtterance(text);
    item.lang = "en-US";
    item.rate = Math.min(2, rate * 0.9);
    item.voice = pickSystemVoice(voices);
    const duration = estimateDuration(text, rate);
    return new Promise((resolve) => {
      activeResolve = resolve;
      item.onend = item.onerror = () => {
        if (activeResolve === resolve) activeResolve = null;
        if (sentenceUtterance === item) sentenceUtterance = null;
        resolve(duration);
      };
      sentenceUtterance = item;
      synthesis.speak(item);
    });
  }

  function currentPassagePosition(playback) {
    if (playback.system) return playback.elapsed;
    if (playback.paused) return playback.offset;
    if (!context) return playback.offset;
    if (playback.streaming && !playback.startedAt) return playback.offset;
    return Math.min(playback.duration, playback.offset + (context.currentTime - playback.startedAt) * playback.rate);
  }

  function startPassageTimer(playback) {
    window.clearInterval(playback.timer);
    playback.timer = window.setInterval(() => {
      if (!activePassage || activePassage !== playback || playback.paused) return;
      if (playback.system) {
        playback.elapsed = Math.min(playback.duration, playback.elapsed + 0.1);
      }
      const position = currentPassagePosition(playback);
      playback.onProgress?.(Math.min(1, position / playback.duration), position, playback.duration);
    }, 100);
  }

  function startPassageSource(playback, offset) {
    const audioContext = context;
    if (!audioContext) {
      settlePassage(playback, 0);
      return;
    }
    const node = audioContext.createBufferSource();
    playback.source = node;
    node.buffer = playback.buffer;
    node.playbackRate.value = playback.rate;
    node.connect(audioContext.destination);
    playback.offset = Math.max(0, Math.min(offset, playback.duration));
    playback.startedAt = audioContext.currentTime;
    playback.paused = false;
    node.addEventListener("ended", () => {
      if (playback.source !== node) return;
      playback.source = null;
      playback.onProgress?.(1, playback.duration, playback.duration);
      settlePassage(playback, playback.duration);
    }, { once: true });
    node.start(0, playback.offset);
    startPassageTimer(playback);
    playback.onProgress?.(playback.offset / playback.duration, playback.offset, playback.duration);
  }

  function playSystemPassage(text, rate, token, onProgress) {
    if (token !== runToken) return 0;
    const synthesis = window.speechSynthesis;
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      getStatus?.("当前浏览器不支持语音播放。");
      return 0;
    }
    const duration = estimateDuration(text, rate);
    return new Promise((resolve) => {
      const playback = {
        system: true, paused: false, duration, rate, elapsed: 0, timer: null,
        resolve, onProgress, settled: false, utterance: null,
      };
      const item = new SpeechSynthesisUtterance(text);
      item.lang = "en-US";
      item.rate = Math.min(2, rate * 0.9);
      item.voice = pickSystemVoice(synthesis.getVoices());
      item.onend = item.onerror = () => {
        playback.onProgress?.(1, duration, duration);
        settlePassage(playback, duration);
      };
      playback.utterance = item;
      activePassage = playback;
      synthesis.cancel();
      synthesis.speak(item);
      getStatus?.("整篇原声播放中…");
      onProgress?.(0, 0, duration);
      startPassageTimer(playback);
    });
  }

  async function play(text, rate = 1) {
    stop();
    const token = runToken;
    const prefs = getPreferences();
    const key = sentenceCacheKey(text, prefs);
    let buffer = cache.get(key);
    if (!buffer && !geminiUnavailable && getApiKey()) {
      getStatus?.("正在加载教练原声…");
      try {
        const samples = await synthesize(text);
        if (token !== runToken) return 0;
        const audioContext = await ensureContext();
        if (!audioContext) {
          geminiUnavailable = true;
          return playSystem(text, rate, token);
        }
        if (!samples?.length) throw new Error("教练没有返回音频");
        buffer = makeBuffer(samples, audioContext);
        cacheBuffer(key, buffer);
      } catch {
        if (token !== runToken) return 0;
        geminiUnavailable = true;
        getStatus?.("教练原声暂不可用，已切换系统语音。");
        return playSystem(text, rate, token);
      }
    }
    if (token !== runToken) return 0;
    if (!buffer) return playSystem(text, rate, token);
    const audioContext = await ensureContext();
    if (!audioContext) return playSystem(text, rate, token);
    if (token !== runToken) return 0;
    const duration = buffer.duration / rate;
    return new Promise((resolve) => {
      try {
        sentenceSource = audioContext.createBufferSource();
        sentenceSource.buffer = buffer;
        sentenceSource.playbackRate.value = rate;
        sentenceSource.connect(audioContext.destination);
        activeResolve = resolve;
        sentenceSource.addEventListener("ended", () => {
          if (sentenceSource) {
            try { sentenceSource.disconnect(); } catch { }
            sentenceSource = null;
          }
          if (activeResolve === resolve) activeResolve = null;
          resolve(duration);
        }, { once: true });
        sentenceSource.start();
      } catch {
        resolve(0);
      }
    });
  }

  async function playPassage({ article, text, rate = 1, onProgress } = {}) {
    stop();
    const token = runToken;
    const prefs = getPreferences();
    const cached = passageCache.get(passageKeyFor(article, prefs));
    if (!cached && !geminiUnavailable && (getApiKey() || typeof streamTts === "function")) {
      try {
        return await playStreamingPassage({ article, text, rate, token, onProgress });
      } catch {
        if (token !== runToken) return 0;
        geminiUnavailable = true;
        getStatus?.("教练原声暂不可用，已切换系统连续朗读。");
        return playSystemPassage(text, rate, token, onProgress);
      }
    }
    if (token !== runToken) return 0;
    if (!cached) return playSystemPassage(text, rate, token, onProgress);
    const audioContext = await ensureContext();
    if (!audioContext) return playSystemPassage(text, rate, token, onProgress);
    if (token !== runToken) return 0;
    return new Promise((resolve) => {
      const playback = {
        system: false, streaming: false, buffer: cached, duration: cached.duration / rate, rate, offset: 0,
        startedAt: 0, paused: false, source: null, timer: null, resolve,
        onProgress, settled: false,
      };
      activePassage = playback;
      getStatus?.("整篇原声播放中…");
      startPassageSource(playback, 0);
    });
  }

  function pausePassage() {
    const playback = activePassage;
    if (!playback || playback.paused) return false;
    if (playback.system) {
      window.speechSynthesis?.pause();
      playback.paused = true;
      return true;
    }
    if (playback.streaming) {
      const position = currentPassagePosition(playback);
      playback.offset = position;
      playback.paused = true;
      playback.stopped = true;
      playback.streamer?.stop();
      try { playback.live?.close(); } catch { }
      playback.live = null;
      for (const node of playback.sources) {
        try { node.stop(); } catch { }
        try { node.disconnect(); } catch { }
      }
      playback.sources.clear();
      window.clearInterval(playback.timer);
      playback.timer = null;
      playback.onProgress?.(Math.min(1, position / playback.duration), position, playback.duration);
      return true;
    }
    const position = currentPassagePosition(playback);
    playback.offset = position;
    playback.paused = true;
    const node = playback.source;
    playback.source = null;
    if (node) {
      try { node.stop(); } catch { }
      try { node.disconnect(); } catch { }
    }
    window.clearInterval(playback.timer);
    playback.onProgress?.(Math.min(1, position / playback.duration), position, playback.duration);
    return true;
  }

  function resumePassage() {
    const playback = activePassage;
    if (!playback || !playback.paused) return false;
    if (playback.system) {
      window.speechSynthesis?.resume();
      playback.paused = false;
      startPassageTimer(playback);
      return true;
    }
    if (playback.streaming) {
      playback.paused = false;
      playback.stopped = false;
      playback.started = false;
      playback.startedAt = 0;
      playback.offset = 0;
      playback.streamFinished = false;
      playback.duration = estimateDuration(playback.text, playback.rate);
      getStatus?.("正在连接教练原声…");
      startStreamingPlayback(playback, runToken);
      return true;
    }
    playback.paused = false;
    startPassageSource(playback, playback.offset);
    return true;
  }

  function setPassageRate(rate) {
    const playback = activePassage;
    if (!playback) return false;
    if (playback.system) {
      playback.rate = rate;
      return true;
    }
    if (playback.streaming) {
      const wasPaused = playback.paused;
      playback.streamer?.stop();
      try { playback.live?.close(); } catch { }
      playback.live = null;
      for (const node of playback.sources) {
        try { node.stop(); } catch { }
        try { node.disconnect(); } catch { }
      }
      playback.sources.clear();
      window.clearInterval(playback.timer);
      playback.timer = null;
      playback.rate = rate;
      playback.started = false;
      playback.startedAt = 0;
      playback.offset = 0;
      playback.streamFinished = false;
      playback.stopped = wasPaused;
      playback.paused = wasPaused;
      playback.duration = estimateDuration(playback.text, rate);
      if (!wasPaused) startStreamingPlayback(playback, runToken);
      return true;
    }
    const position = currentPassagePosition(playback);
    const wasPaused = playback.paused;
    const node = playback.source;
    playback.source = null;
    if (node) {
      try { node.stop(); } catch { }
      try { node.disconnect(); } catch { }
    }
    window.clearInterval(playback.timer);
    playback.rate = rate;
    playback.offset = position;
    if (!wasPaused) startPassageSource(playback, position);
    return true;
  }

  function durationFor(text, rate = 1) {
    const prefs = getPreferences();
    const buffer = cache.get(sentenceCacheKey(text, prefs));
    return buffer ? buffer.duration / rate : estimateDuration(text, rate);
  }

  function passageDuration(article, rate = 1) {
    const prefs = getPreferences();
    const buffer = passageCache.get(passageKeyFor(article, prefs));
    return buffer ? buffer.duration / rate : estimateDuration(buildDictationPassageText(article), rate);
  }

  return {
    play,
    playPassage,
    pausePassage,
    resumePassage,
    setPassageRate,
    durationFor,
    passageDuration,
    ensureContext,
    stop,
  };
}

export function createDictationView({ mount, showToast = () => {}, streamTts = null } = {}) {
  if (!mount) throw new Error("Dictation view needs a mount element.");

  const state = {
    selection: { topic: "news", difficulty: "B2" },
    lengthMode: "long",
    catalogOpen: false,
    catalogTopic: "all",
    catalogDifficulty: "all",
    draftAnswers: {},
    draftResults: {},
    draftRestored: false,
    article: null,
    step: 1,
    rate: 1,
    heard: 0,
    index: 0,
    draft: "",
    result: null,
    hintIndex: 0,
    wordbank: false,
    mask: false,
    customOpen: false,
    customText: "",
    loadTurn: 0,
    seenIds: new Set(),
    loading: false,
    notice: "",
    progress: getDictationProgress(),
    completed: false,
    sentenceAccuracies: {},
    playing: false,
    paused: false,
    playRun: 0,
    passageProgress: 0,
    passagePosition: 0,
    passageDuration: 0,
    audioStatus: "",
    audioStarted: false,
    focusInput: false,
    recordingActive: false,
    recording: null,
    scoring: false,
    score: null,
    scoreError: "",
    lastScoreByArticle: {},
    recorder: null,
    recordStream: null,
    recordChunks: [],
    recordStartedAt: 0,
    discardRecording: false,
    recordTimer: null,
    revealTimers: new Map(),
  };

  const audio = createDictationAudio({
    streamTts,
    getStatus: (message) => {
      state.audioStatus = message || "";
      if (message === "整篇原声播放中…") state.audioStarted = true;
      else if (message && message.includes("正在连接")) state.audioStarted = false;
      const element = mount.querySelector("[data-audio-status]");
      if (element) element.textContent = state.audioStatus;
      const title = mount.querySelector(".dictation-panel-title");
      if (title && state.playing) {
        title.textContent = state.paused
          ? "已暂停，继续听完整段"
          : state.audioStarted
            ? "整篇原声播放中…"
            : "正在连接教练原声…";
      }
    },
  });

  function setAudioStatus(message) {
    state.audioStatus = message || "";
    if (message && message.includes("正在连接")) state.audioStarted = false;
    const element = mount.querySelector("[data-audio-status]");
    if (element) element.textContent = state.audioStatus;
  }

  function updatePassageProgressDom() {
    const percent = Math.round(Math.max(0, Math.min(1, state.passageProgress || 0)) * 100);
    const progress = mount.querySelector("[data-passage-progress]");
    if (progress) {
      progress.setAttribute("aria-valuenow", String(percent));
      const fill = progress.querySelector("span");
      if (fill) fill.style.width = `${percent}%`;
    }
    const position = mount.querySelector("[data-passage-position]");
    if (position) position.textContent = formatMediaTime(state.passagePosition);
    const duration = mount.querySelector("[data-passage-duration]");
    if (duration) duration.textContent = state.passageDuration ? formatMediaTime(state.passageDuration) : "--:--";
  }

  function currentSentence() {
    return state.article?.sentences?.[state.index] || null;
  }

  function sourceLabel() {
    if (!state.article) return "";
    if (state.article.sourceKind === "wikipedia") return "实时 Wikipedia";
    if (state.article.sourceKind === "spaceflight") return "实时 Spaceflight News";
    if (state.article.sourceKind === "custom") return "我的原文";
    return "精选真实原文";
  }

  function sourceLineMarkup() {
    const label = state.article?.sourceLabel || "来源：真实公开原文";
    const url = String(state.article?.sourceUrl || "");
    if (/^https?:\/\//i.test(url)) {
      return `<a class="dictation-source-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`;
    }
    return `<span class="dictation-source-link">${escapeHTML(label)}</span>`;
  }

  function rateButtons() {
    return `<div class="dictation-rate-row" role="group" aria-label="播放速度">${RATES.map((rate) => `
      <button class="dictation-rate ${state.rate === rate ? "active" : ""}" type="button" data-action="set-rate" data-rate="${rate}" aria-pressed="${state.rate === rate}">${rateLabel(rate)}</button>
    `).join("")}</div>`;
  }

  function minutesText(minutes) {
    const value = Math.max(0.4, Number(minutes) || 0.4);
    return `约 ${value.toFixed(1)} 分钟`;
  }

  function articleMinutes(article) {
    if (Number(article?.estMinutes)) return Number(article.estMinutes);
    const seconds = (article?.sentences || []).reduce((sum, sentence) => sum + estimateDuration(sentence.text), 0);
    return Math.max(0.5, Math.round((seconds / 60) * 10) / 10);
  }

  function lengthModeControl() {
    return `
      <div class="dictation-length" role="group" aria-label="篇幅模式">
        <button class="dictation-length-option ${state.lengthMode === "long" ? "active" : ""}" type="button" data-action="set-length-mode" data-mode="long" aria-pressed="${state.lengthMode === "long"}">
          <strong>标准长篇</strong><span>2–3 分钟 · 全文 10–15 句</span>
        </button>
        <button class="dictation-length-option ${state.lengthMode === "short" ? "active" : ""}" type="button" data-action="set-length-mode" data-mode="short" aria-pressed="${state.lengthMode === "short"}">
          <strong>短篇热身</strong><span>~1 分钟 · 前 6 句</span>
        </button>
      </div>`;
  }

  function catalogMarkup() {
    const entries = corpusEntriesFor({
      topic: state.catalogTopic,
      difficulty: state.catalogDifficulty,
      lengthMode: "all",
    });
    const completedIds = new Set((state.progress.completed || []).map((entry) => entry.id));
    const topicFilters = [{ id: "all", label: "全部" }, ...DICTATION_TOPICS.map((topic) => ({ id: topic.id, label: topic.label.replace("播报", "").replace("科技", "").replace("深度", "").replace("TED ", "") }))];
    const difficultyFilters = [{ value: "all", label: "全部" }, ...DICTATION_DIFFICULTIES.map((item) => ({ value: item.value, label: item.value }))];
    const rows = entries.map((entry) => {
      const meta = corpusEntryMeta(entry);
      const done = completedIds.has(entry.id);
      const active = state.article?.id === entry.id;
      return `
        <li>
          <button class="dictation-catalog-item${active ? " active" : ""}" type="button" data-action="load-corpus" data-id="${escapeHTML(entry.id)}" aria-current="${active ? "true" : "false"}">
            <span class="dictation-catalog-main">
              <span class="dictation-catalog-title">${escapeHTML(entry.title)}</span>
              <span class="dictation-catalog-source">${escapeHTML(entry.sourceName)}</span>
            </span>
            <span class="dictation-catalog-meta">
              <span class="dictation-level ${escapeHTML(entry.difficulty)}">${escapeHTML(entry.difficulty)}</span>
              <span>${minutesText(meta.estMinutes)} · ${meta.sentenceCount} 句</span>
            </span>
            <span class="dictation-catalog-done${done ? " done" : ""}" aria-label="${done ? "已完成" : "未完成"}">${done ? icon("check") : ""}</span>
          </button>
        </li>`;
    }).join("");
    return `
      <section class="dictation-catalog" aria-labelledby="dictation-catalog-title">
        <button class="dictation-catalog-toggle" type="button" data-action="toggle-catalog" aria-expanded="${state.catalogOpen}">
          <span>
            <strong id="dictation-catalog-title">篇目库（共 ${CORPUS_LIBRARY_SIZE} 篇）</strong>
            <small>真实出处 · 默认 B2/C1 长篇 · 按题材与难度筛选</small>
          </span>
          <span class="dictation-catalog-chevron${state.catalogOpen ? " open" : ""}" aria-hidden="true">${icon("arrow")}</span>
        </button>
        ${state.catalogOpen ? `
          <div class="dictation-catalog-body">
            <p class="dictation-label">题材</p>
            <div class="dictation-catalog-filters" role="group" aria-label="按题材筛选">
              ${topicFilters.map((item) => `<button class="dictation-filter ${state.catalogTopic === item.id ? "active" : ""}" type="button" data-action="catalog-topic" data-topic="${item.id}" aria-pressed="${state.catalogTopic === item.id}">${item.label}</button>`).join("")}
            </div>
            <p class="dictation-label">难度</p>
            <div class="dictation-catalog-filters" role="group" aria-label="按难度筛选">
              ${difficultyFilters.map((item) => `<button class="dictation-filter ${state.catalogDifficulty === item.value ? "active" : ""}" type="button" data-action="catalog-difficulty" data-difficulty="${item.value}" aria-pressed="${state.catalogDifficulty === item.value}">${item.value === "all" ? "全部" : item.label}</button>`).join("")}
            </div>
            <p class="dictation-catalog-count">当前 ${entries.length} 篇 · ${state.lengthMode === "short" ? `开练取前 ${SHORT_WARMUP_SENTENCES} 句` : "长篇整篇 10–15 句 · 经典 5–7 句"}</p>
            <ul class="dictation-catalog-list">${rows || '<li class="dictation-catalog-empty">这个筛选下暂时没有篇目。</li>'}</ul>
          </div>` : ""}
      </section>`;
  }

  function challengeMarkup() {
    const info = challengeProgress(state.progress);
    const completed = state.progress.completed || [];
    const dots = Array.from({ length: TEN_ARTICLE_GOAL }, (_, index) => `
      <span class="dictation-dot${index < info.inRound ? " done" : ""}" title="${index < info.inRound ? "本轮已啃透" : "待解锁"}">${index < info.inRound ? icon("check") : ""}</span>
    `).join("");
    const list = completed.length ? `
      <div class="dictation-completed">
        <div class="dictation-completed-heading"><strong>已完成篇目</strong><span>${completed.length} 篇记录</span></div>
        <ul>${completed.slice(0, 10).map((entry) => `
          <li>
            <span class="dictation-completed-title">${escapeHTML(entry.title)}</span>
            <span class="dictation-completed-meta">${escapeHTML(entry.topicLabel || topicLabel(entry.topic))} · ${escapeHTML(entry.difficulty || "B2")} · ${entry.accuracy || 0}%</span>
            <time>${formatCompletedDate(entry.completedAt)}</time>
          </li>
        `).join("")}</ul>
      </div>` : "";
    return `
      <section class="dictation-challenge" aria-labelledby="dictation-challenge-title">
        <div class="dictation-challenge-top">
          <div>
            <h2 id="dictation-challenge-title">十篇精听挑战</h2>
            <p class="dictation-challenge-count">第 <strong>${info.round}</strong> 轮 · 本轮 <strong>${info.inRound}</strong> / ${info.goal} 篇</p>
            <p class="dictation-challenge-total">累计已完成 <strong>${info.total}</strong> / ${info.libraryTotal} 篇</p>
            <p>每完成 ${info.goal} 篇就进入下一轮，十枚勋章记录当前轮次；篇目库不封顶。</p>
          </div>
          <div class="dictation-dots" aria-label="第 ${info.round} 轮十篇精听进度">${dots}</div>
        </div>
        ${list}
      </section>`;
  }

  function pickerMarkup() {
    const topics = DICTATION_TOPICS.map((topic) => `
      <button class="dictation-topic ${state.selection.topic === topic.id ? "active" : ""}" type="button" data-action="select-topic" data-topic="${topic.id}" aria-pressed="${state.selection.topic === topic.id}">
        <strong>${topic.label}</strong><small>${topic.hint}</small>
      </button>
    `).join("");
    const difficulties = DICTATION_DIFFICULTIES.map((item) => `
      <button class="segment ${state.selection.difficulty === item.value ? "active" : ""}" type="button" data-action="select-difficulty" data-difficulty="${item.value}" aria-pressed="${state.selection.difficulty === item.value}">${item.label}</button>
    `).join("");
    const hasKey = Boolean(getApiKey());
    const startLabel = state.lengthMode === "short" ? "开始短篇热身" : "开始长篇精听";
    return `
      <section class="dictation-picker">
        <div class="dictation-picker-heading">
          <div><h2>今天精听哪一篇？</h2><p>先盲听，再逐句听写，最后对着意群跟读。</p></div>
          <span class="dictation-source-badge">${CORPUS_LIBRARY_SIZE} 篇真实出处</span>
        </div>
        <p class="dictation-label">篇幅模式</p>
        ${lengthModeControl()}
        <p class="dictation-label">题材</p>
        <div class="dictation-topic-grid">${topics}</div>
        <p class="dictation-label">难度</p>
        <div class="segmented-control dictation-difficulty">${difficulties}</div>
        <div class="dictation-picker-actions">
          <button class="primary-button dictation-start" type="button" data-action="start-article" ${state.loading ? "disabled" : ""}>${state.loading ? "正在载入真实原文…" : startLabel}</button>
          <button class="secondary-button" type="button" data-action="start-live" ${state.loading ? "disabled" : ""}>实时拉取一篇</button>
          <button class="secondary-button" type="button" data-action="toggle-custom" aria-expanded="${state.customOpen}">${icon("link")}粘贴自己的原文</button>
        </div>
        <p class="field-note">默认从 ${CORPUS_LIBRARY_SIZE} 篇真实原文里载入 B2/C1 长篇；实时按钮会优先拉取 Wikipedia Featured / Spaceflight News 的 10–15 句长段，失败自动回退到精选真实原文。${hasKey ? "Gemini 只补意群、翻译与连读陷阱，绝不改写原句。" : "未配置 Gemini Key 也能练；翻译与陷阱会留白。"}</p>
        ${state.notice ? `<p class="dictation-notice" role="status">${escapeHTML(state.notice)}</p>` : ""}
        ${state.customOpen ? `
          <div class="dictation-custom">
            <label for="dictation-custom-text">粘贴一段英文原文</label>
            <textarea id="dictation-custom-text" rows="5" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Paste any English paragraph. Cadence will split it into sentences.">${escapeHTML(state.customText)}</textarea>
            <div class="dictation-custom-actions">
              <span>按句切分${hasKey ? " · 自动补全意群/翻译/连读陷阱" : " · 无 Key 先盲听"}</span>
              <button class="primary-button compact" type="button" data-action="submit-custom" ${state.loading ? "disabled" : ""}>${state.loading ? "正在补全…" : "按句切分并开始"}</button>
            </div>
          </div>` : ""}
      </section>`;
  }

  function stepRailMarkup() {
    const steps = ["盲听", "听写", "诊断", "跟读"];
    return `<ol class="dictation-steps">${steps.map((label, index) => {
      const number = index + 1;
      const status = state.step === number ? "active" : state.step > number ? "done" : "";
      return `<li class="${status}"><span>${state.step > number ? icon("check") : number}</span><small>${label}</small></li>`;
    }).join("")}</ol>`;
  }

  function articleHeadMarkup() {
    const article = state.article;
    const minutes = articleMinutes(article);
    const savedCount = Object.keys(state.draftResults || {}).length;
    return `
      <header class="dictation-article-head">
        <div class="dictation-head-actions">
          <button class="dictation-back" type="button" data-action="change-article" ${state.loading ? "disabled" : ""}>${icon("refresh")}${state.loading ? "正在换…" : "换一篇"}</button>
          <button class="dictation-head-link" type="button" data-action="back-to-picker">选材</button>
          ${savedCount || state.draftRestored ? `<button class="dictation-head-link" type="button" data-action="restart-article">重新听写本篇</button>` : ""}
        </div>
        <div>
          <div class="dictation-source-row"><span class="dictation-source-badge">${sourceLabel()}</span>${sourceLineMarkup()}</div>
          <h2>${escapeHTML(article.title)}</h2>
          <p>${escapeHTML(article.topicLabel || topicLabel(article.topic))} · ${escapeHTML(article.difficulty)} · ${state.lengthMode === "short" ? `短篇热身 · 前 ${article.sentences.length} 句` : `标准长篇 · 全文 ${article.sentences.length} 句`} · ${minutesText(minutes)}</p>
          ${savedCount ? `<p class="dictation-draft-badge">${icon("check")}已保存断点：${savedCount} 句 · 停在第 ${Math.min(article.sentences.length, state.index + 1)} 句</p>` : ""}
        </div>
      </header>
      <div class="dictation-article-mode">${lengthModeControl()}</div>
      ${stepRailMarkup()}
      ${state.notice ? `<p class="dictation-notice" role="status">${escapeHTML(state.notice)}</p>` : ""}`;
  }

  function stepOneMarkup() {
    const action = state.playing ? (state.paused ? "resume-audio" : "pause-audio") : "play-all";
    const label = state.playing ? (state.paused ? "继续播放全文" : "暂停播放全文") : "播放全文";
    const buttonIcon = state.playing && !state.paused ? "pause" : "play";
    const progress = Math.max(0, Math.min(1, state.passageProgress || 0));
    const percent = Math.round(progress * 100);
    return `
      <section class="dictation-panel dictation-blind">
        <div class="dictation-blind-card">
          <button class="dictation-play-big${state.playing ? " is-playing" : ""}" type="button" data-action="${action}" aria-label="${label}">${icon(buttonIcon)}</button>
          <p class="dictation-panel-title">${state.playing ? (state.paused ? "已暂停，继续听完整段" : state.audioStarted ? "整篇原声播放中…" : "正在连接教练原声…") : "全文盲听"}</p>
          <p class="dictation-panel-copy">原文已隐藏。整篇会像真实广播一样一口气读完，不用等一句一句加载。</p>
          ${rateButtons()}
          <div class="dictation-full-progress" data-passage-progress role="progressbar" aria-label="全文播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
            <span style="width: ${percent}%"></span>
          </div>
          <div class="dictation-full-times"><span data-passage-position>${formatMediaTime(state.passagePosition)}</span><span data-passage-duration>${state.passageDuration ? formatMediaTime(state.passageDuration) : "--:--"}</span></div>
          <div class="dictation-blind-meta">
            <p class="dictation-pass-count">已听 <strong>${state.heard}</strong> 遍</p>
            ${state.playing ? '<button class="dictation-tool" type="button" data-action="stop-audio">停止</button>' : ""}
          </div>
          <p class="dictation-audio-status" data-audio-status>${escapeHTML(state.audioStatus)}</p>
        </div>
        <button class="primary-button dictation-next" type="button" data-action="go-step2">开始逐句听写 ${icon("arrow")}</button>
      </section>`;
  }

  function hintMarkup() {
    const sentence = currentSentence();
    if (!sentence || !state.hintIndex) return "";
    const words = tokenizeWords(sentence.text);
    if (state.hintIndex > words.length) return "";
    const hint = words.slice(0, state.hintIndex).map((item) => item.word).join(" ");
    return `<p class="dictation-hint-line">${icon("key")}提示 ${state.hintIndex} 词：<strong>${escapeHTML(hint)}</strong></p>`;
  }

  function wordbankMarkup() {
    const sentence = currentSentence();
    if (!state.wordbank || !sentence) return "";
    return `
      <div class="dictation-wordbank">
        <span>点词块加入输入框</span>
        <div>${sentence.chunks.map((chunk, index) => `<button type="button" data-action="add-chunk" data-index="${index}">${escapeHTML(chunk)}</button>`).join("")}</div>
      </div>`;
  }

  function stepTwoMarkup() {
    const sentence = currentSentence();
    if (!sentence) return "";
    const total = state.article.sentences.length;
    const answered = Object.keys(state.draftResults || {}).length;
    const resume = answered ? `
      <div class="dictation-resume" role="status">
        <span>已恢复断点 · 已完成 ${answered} / ${total} 句，从第 ${state.index + 1} 句继续</span>
        <button type="button" data-action="restart-article">重新听写本篇</button>
      </div>` : "";
    return `
      <section class="dictation-panel dictation-typing">
        <div class="dictation-sentence-progress"><span>第 ${state.index + 1} / ${total} 句</span><small>${state.index === 0 ? "先听清，再落笔" : "保持意群节奏"}</small></div>
        ${resume}
        <div class="dictation-listen-row">
          <button class="dictation-replay" type="button" data-action="replay-sentence">${icon("volume")}重播本句</button>
          ${rateButtons()}
        </div>
        <p class="dictation-audio-status" data-audio-status>${escapeHTML(state.audioStatus)}</p>
        <label class="dictation-answer-label" for="dictation-answer">听到什么就写什么</label>
        <input id="dictation-answer" class="dictation-answer" type="text" value="${escapeHTML(state.draft)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Type what you hear…">
        ${hintMarkup()}
        <div class="dictation-tools">
          <button class="dictation-tool" type="button" data-action="hint">${icon("key")}提示 1 词</button>
          <label class="dictation-switch"><span>词块点选</span><input type="checkbox" data-action="toggle-wordbank" ${state.wordbank ? "checked" : ""}><span class="dictation-switch-track" aria-hidden="true"></span></label>
          <button class="dictation-tool" type="button" data-action="clear-draft">清空</button>
        </div>
        ${wordbankMarkup()}
        <button class="primary-button dictation-submit" type="button" data-action="submit-answer">提交对照 ${icon("arrow")}</button>
        <p class="dictation-footnote">Enter 提交 · 拼写不用怕，错在哪个词会红绿标出来</p>
      </section>`;
  }

  function diffMarkup(result) {
    return result.tokens.map((token) => {
      if (token.status === "correct") return `<span class="dict-word correct">${escapeHTML(token.word)}</span>`;
      if (token.status === "wrong") return `<del class="dict-word wrong" title="你写成了 ${escapeHTML(token.actual || "")}">${escapeHTML(token.word)}</del>`;
      return `<span class="dict-word missed">${escapeHTML(token.word)}</span>`;
    }).join(" ");
  }

  function stepThreeMarkup() {
    const sentence = currentSentence();
    const result = state.result;
    if (!sentence || !result) return "";
    const favorite = dictationFavoriteCard(state.article, sentence, state.index);
    const isSaved = favorite ? isFavorite(favorite.id) : false;
    const last = state.index >= state.article.sentences.length - 1;
    const accuracyClass = result.accuracy >= 85 ? "high" : result.accuracy >= 55 ? "mid" : "low";
    return `
      <section class="dictation-panel dictation-diagnosis">
        <div class="dictation-accuracy ${accuracyClass}"><strong>${result.accuracy}%</strong><span>本句听写准确率</span></div>
        <p class="dictation-label">逐词对照</p>
        <p class="dictation-diff">${diffMarkup(result)}</p>
        ${result.extras.length ? `<p class="dictation-extras">多写：${result.extras.map((item) => `<del>${escapeHTML(item.word)}</del>`).join(" ")}</p>` : ""}
        <div class="dictation-detail">
          <p><span>意群</span>${sentence.chunks.map((chunk) => escapeHTML(chunk)).join(" <em>/</em> ")}</p>
          <p><span>中文</span>${escapeHTML(sentence.zh || "暂无翻译")}</p>
          <p><span>失聪陷阱</span>${escapeHTML(sentence.listeningTrap || "暂无点拨")}</p>
          ${favorite ? `<p class="dictation-keyexpr"><span>核心表达</span><strong>${escapeHTML(favorite.native_way)}</strong>${favorite.meaning_zh ? ` · ${escapeHTML(favorite.meaning_zh)}` : ""}</p>` : ""}
        </div>
        <div class="dictation-diagnosis-actions">
          ${favorite ? `<button class="dictation-favorite${isSaved ? " active" : ""}" type="button" data-action="favorite" aria-pressed="${isSaved}">${icon("star")}${isSaved ? "已收藏" : "收藏核心表达"}</button>` : ""}
          <button class="dictation-tool" type="button" data-action="retype">${icon("refresh")}重写本句</button>
          <button class="dictation-tool" type="button" data-action="replay-sentence">${icon("volume")}再听一遍</button>
          <button class="primary-button dictation-next" type="button" data-action="next-sentence">${last ? "进入第 4 步" : "下一句"} ${icon("arrow")}</button>
        </div>
      </section>`;
  }

  function maskChunk(chunk) {
    return (chunk.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*|[^A-Za-z0-9]+/g) || []).map((piece) => {
      if (!/[A-Za-z0-9]/.test(piece)) return escapeHTML(piece);
      const normalized = piece.toLowerCase().replace(/’/g, "'");
      if (MASK_STOP_WORDS.has(normalized) || piece.length <= 2) return escapeHTML(piece);
      return `<span class="dict-masked-word"><span class="dict-mask-preview">${escapeHTML(piece.slice(0, 1))}<span aria-hidden="true">••</span></span><span class="dict-mask-full">${escapeHTML(piece)}</span></span>`;
    }).join("");
  }

  function shadowSentenceMarkup(sentence, index) {
    const masked = state.mask;
    const chunks = sentence.chunks.map((chunk) => masked ? maskChunk(chunk) : escapeHTML(chunk)).join('<span class="dict-chunk-slash">/</span>');
    return `
      <article class="dictation-shadow-sentence${masked ? " masked" : ""}" data-sentence-index="${index}">
        <button class="dictation-sentence-play" type="button" data-action="play-sentence" data-index="${index}" aria-label="原速播放第 ${index + 1} 句">${icon("play")}</button>
        <p class="dictation-sentence-text" ${masked ? 'data-action="reveal-sentence"' : 'data-action="play-sentence"'} data-index="${index}">${chunks}</p>
      </article>`;
  }

  function originalDurationSeconds() {
    if (!state.article) return 0;
    return audio.passageDuration(state.article, 1);
  }


  function scoreMarkup() {
    if (state.scoring) {
      return `<div class="dictation-score-loading" role="status">${icon("volume")}AI 正在细听你的发音与节奏…</div>`;
    }
    if (state.scoreError) {
      return `<p class="dictation-score-error" role="status">${escapeHTML(state.scoreError)}</p>`;
    }
    const score = state.score;
    if (!score) return "";
    const delta = score.delta || { direction: "same", label: "首次评分" };
    const dimensions = Object.keys(SCORE_DIMENSION_LABELS).map((key) => {
      const item = score.dimensions?.[key] || { score: 0, comment: "" };
      const value = Math.max(0, Math.min(100, Math.round(item.score || 0)));
      return `
        <div class="dictation-dimension">
          <div class="dictation-dimension-head"><span>${SCORE_DIMENSION_LABELS[key]}</span><strong>${value}</strong></div>
          <div class="dictation-score-bar"><span style="width: ${value}%"></span></div>
          <p>${escapeHTML(item.comment || "下一遍继续留意这里的节奏。")}</p>
        </div>`;
    }).join("");
    const tips = (score.wordTips || []).length
      ? `<div class="dictation-wordtips"><h4>逐词诊断</h4>${score.wordTips.map((tip) => `
          <div class="dictation-wordtip"><strong>${escapeHTML(tip.word)}</strong><p>${escapeHTML(tip.issue)}</p><small>${escapeHTML(tip.fix)}</small></div>
        `).join("")}</div>`
      : "";
    return `
      <section class="dictation-score-card" aria-label="AI 口音评分类">
        <div class="dictation-score-top">
          <div class="dictation-score-overall"><strong>${score.overall}</strong><span>综合得分</span></div>
          <span class="dictation-grade">${escapeHTML(score.grade)}</span>
          <span class="dictation-delta ${delta.direction}">${escapeHTML(delta.label)}</span>
        </div>
        <p class="dictation-score-summary">${escapeHTML(score.summary)}</p>
        <div class="dictation-dimensions">${dimensions}</div>
        ${tips}
        <div class="dictation-score-notes">
          <p><span>亮点</span>${escapeHTML(score.highlight)}</p>
          <p><span>下次目标</span>${escapeHTML(score.nextGoal)}</p>
        </div>
      </section>`;
  }

  async function scoreRecording() {
    if (!state.recording?.blob) {
      showToast("先录一段跟读，再让 AI 细听。");
      return;
    }
    if (state.scoring) return;
    if (!getApiKey()) {
      state.score = null;
      state.scoreError = "未配置 Gemini Key，暂时无法使用 AI 口音打分；你仍可一键对比原声。";
      render();
      return;
    }
    const articleId = state.article?.id || "article";
    const previous = state.lastScoreByArticle[articleId];
    state.scoring = true;
    state.scoreError = "";
    state.score = null;
    render();
    const result = await scoreShadowingRecording({
      apiKey: getApiKey(),
      audioBlob: state.recording.blob,
      mimeType: state.recording.mimeType,
      article: state.article,
      recordingDuration: state.recording.duration,
      referenceDuration: originalDurationSeconds(),
    });
    state.scoring = false;
    if (!result.ok) {
      state.scoreError = result.error || "AI 口音评分失败，请稍后再试。";
      render();
      showToast(state.scoreError, 6000);
      return;
    }
    const delta = scoreDelta(result.score.overall, previous);
    state.lastScoreByArticle[articleId] = result.score.overall;
    state.score = { ...result.score, previousOverall: previous ?? null, delta };
    render();
  }

  function recordingMarkup() {
    if (!state.recording) return "";
    const original = originalDurationSeconds();
    const delta = state.recording.duration - original;
    const comparison = Math.abs(delta) < Math.max(1, original * 0.18)
      ? "节奏贴合，继续保持同速。"
      : delta > 0
        ? "比原声慢一些，试着跟着意群往前推。"
        : "比原声快，放慢一点会更清楚。";
    return `
      <div class="dictation-recording-result">
        <audio id="dictation-recording-audio" controls preload="metadata" src="${escapeHTML(state.recording.url)}"></audio>
        <div class="dictation-compare-row">
          <button class="dictation-tool" type="button" data-action="compare-recording">${icon("volume")}一键对比：原声 → 我的录音</button>
          <button class="dictation-score-button" type="button" data-action="score-recording" ${state.scoring ? "disabled" : ""}>${state.scoring ? "AI 正在细听你的发音与节奏…" : "✨ AI 口音打分"}</button>
          <p><strong>录音 ${state.recording.duration.toFixed(1)}s</strong> · 原声约 ${original.toFixed(1)}s · ${comparison}</p>
        </div>
        ${scoreMarkup()}
      </div>`;
  }

  function stepFourMarkup() {
    const completed = state.completed;
    const info = challengeProgress(state.progress);
    return `
      <section class="dictation-panel dictation-shadow">
        <div class="dictation-shadow-head">
          <div><h3>意群原速跟读</h3><p>按意群（/）读顺，再用遮罩背诵把实词找回来。</p></div>
          <label class="dictation-switch"><span>遮罩背诵</span><input type="checkbox" data-action="toggle-mask" ${state.mask ? "checked" : ""}><span class="dictation-switch-track" aria-hidden="true"></span></label>
        </div>
        <p class="dictation-footnote">${state.mask ? "实词已遮罩。点击任意句子可短暂查看 2.6 秒。" : "点击句子或播放键，按原速跟读。打开遮罩后只留首字母与虚词。"}</p>
        <div class="dictation-shadow-list">${state.article.sentences.map(shadowSentenceMarkup).join("")}</div>
        <div class="dictation-record-card">
          <div><h3>录下你的版本</h3><p>录完可一键对比原声，或让 AI 从口音、流利度与语调打分。</p></div>
          <button class="secondary-button ${state.recordingActive ? "recording" : ""}" type="button" data-action="toggle-record">${state.recordingActive ? icon("stop") : icon("mic")}${state.recordingActive ? "停止录音" : "开始录音"}</button>
          ${state.recordingActive ? `<p class="dictation-record-timer" id="dictation-record-time">录音中 · 0.0s</p>` : ""}
          ${recordingMarkup()}
        </div>
        <button class="primary-button dictation-complete" type="button" data-action="complete" ${completed ? "disabled" : ""}>${completed ? `本篇已完成 · 第 ${info.round} 轮 ${info.inRound} / ${info.goal}` : `完成本篇，点亮第 ${info.round} 轮第 ${info.inRound + 1} 枚勋章`}</button>
        <p class="dictation-footnote">完成会保存篇目、题材、难度与本次听写准确率。</p>
      </section>`;
  }

  function render() {
    const body = state.article
      ? `${articleHeadMarkup()}${state.step === 1 ? stepOneMarkup() : state.step === 2 ? stepTwoMarkup() : state.step === 3 ? stepThreeMarkup() : stepFourMarkup()}`
      : pickerMarkup();
    mount.innerHTML = `<div class="dictation-shell">${catalogMarkup()}${challengeMarkup()}${body}</div>`;
    if (state.focusInput) {
      state.focusInput = false;
      window.requestAnimationFrame(() => mount.querySelector("#dictation-answer")?.focus());
    }
  }

  function articleSnapshot(article = state.article) {
    if (!article) return null;
    return JSON.parse(JSON.stringify({
      id: article.id,
      title: article.title,
      topic: article.topic,
      topicLabel: article.topicLabel,
      difficulty: article.difficulty,
      source: article.source,
      sourceKind: article.sourceKind,
      sourceLabel: article.sourceLabel,
      sourceUrl: article.sourceUrl,
      speaker: article.speaker,
      year: article.year,
      lengthMode: article.lengthMode || state.lengthMode,
      estMinutes: article.estMinutes || 0,
      sentences: article.sentences,
      fullSentences: article.fullSentences || article.sentences,
      fullSentenceCount: article.fullSentenceCount || article.sentences.length,
    }));
  }

  function persistDraft() {
    if (!state.article) return false;
    return saveDictationDraft({
      articleId: state.article.id,
      article: articleSnapshot(),
      index: state.index,
      step: state.step === 3 ? 3 : 2,
      answers: state.draftAnswers,
      results: state.draftResults,
      updatedAt: new Date().toISOString(),
    });
  }

  function applyDraft(draft) {
    if (!draft?.article) return false;
    state.article = draft.article;
    state.lengthMode = draft.article.lengthMode === "short" ? "short" : state.lengthMode;
    state.draftAnswers = { ...(draft.answers || {}) };
    state.draftResults = { ...(draft.results || {}) };
    state.sentenceAccuracies = Object.fromEntries(
      Object.entries(state.draftResults).map(([index, result]) => [index, result.accuracy]),
    );
    state.index = Math.max(0, Math.min(draft.article.sentences.length - 1, draft.index));
    state.result = state.draftResults[state.index] || null;
    state.draft = state.draftAnswers[state.index] || "";
    state.step = draft.step === 3 && state.result ? 3 : 2;
    state.draftRestored = true;
    state.hintIndex = 0;
    state.completed = (state.progress.completed || []).some((entry) => entry.id === draft.article.id);
    return true;
  }

  function resetArticle(article, notice = "", { restore = true, draft = null, startStep = 1 } = {}) {
    audio.stop();
    stopRecording();
    if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
    state.recording = null;
    state.article = article;
    state.step = startStep;
    state.heard = 0;
    state.index = 0;
    state.draft = "";
    state.result = null;
    state.hintIndex = 0;
    state.wordbank = false;
    state.mask = false;
    state.playing = false;
    state.paused = false;
    state.playRun += 1;
    state.passageProgress = 0;
    state.passagePosition = 0;
    state.passageDuration = 0;
    state.audioStatus = "";
    state.audioStarted = false;
    state.notice = notice;
    state.completed = (state.progress.completed || []).some((entry) => entry.id === article?.id);
    state.sentenceAccuracies = {};
    state.draftAnswers = {};
    state.draftResults = {};
    state.draftRestored = false;
    state.focusInput = false;
    state.scoring = false;
    state.score = null;
    state.scoreError = "";
    if (article && restore) {
      const stored = draft || getDictationDraft(article.id);
      if (stored && applyDraft(stored)) {
        const restoredNote = `已恢复上次断点：第 ${state.index + 1} 句，继续听写。`;
        state.notice = [notice, restoredNote].filter(Boolean).join(" ");
      }
    }
    render();
  }

  function restartArticle() {
    if (!state.article) return;
    const articleId = state.article.id;
    clearDictationDraft(articleId);
    const fresh = sliceArticleLength(state.article, state.lengthMode);
    resetArticle(fresh, "已重新开始本篇听写。", { restore: false });
    state.step = 2;
    state.index = 0;
    state.draft = "";
    state.result = null;
    state.focusInput = true;
    persistDraft();
    render();
    showToast("已清空断点，从第 1 句重新听写。");
  }

  function practiceExcludeIds(extra = []) {
    return [...new Set([
      ...(state.progress.completed || []).map((entry) => entry.id),
      ...state.seenIds,
      ...extra,
    ])].filter(Boolean);
  }

  async function openBundledArticle(article, notice = "") {
    if (!article) {
      showToast("暂时没有可用原文，请稍后再试。", 6000);
      return;
    }
    state.seenIds.add(article.id);
    resetArticle(article, notice);
    const key = getApiKey();
    if (!key || state.step > 1 || Object.keys(state.draftResults || {}).length) return;
    state.loading = true;
    render();
    const annotated = await annotateRealArticle(article, { apiKey: key, difficulty: article.difficulty });
    state.loading = false;
    if (state.article?.id !== article.id) return;
    if (annotated.article !== article) {
      resetArticle(annotated.article, [notice, annotated.notice].filter(Boolean).join(" "));
    } else {
      render();
    }
  }

  async function selectCorpusEntry(entryId) {
    if (state.loading) return;
    const article = createCorpusArticle({ entryId, lengthMode: state.lengthMode });
    if (!article) {
      showToast("这篇暂时无法载入。", 5000);
      return;
    }
    await openBundledArticle(article);
  }

  async function startArticle() {
    if (state.loading) return;
    const article = createCorpusArticle({
      topic: state.selection.topic,
      difficulty: state.selection.difficulty,
      lengthMode: state.lengthMode,
      excludeIds: practiceExcludeIds(),
      rotation: state.loadTurn,
    });
    state.loadTurn += 1;
    if (!article) {
      showToast("这个组合下暂时没有长篇，换一个题材试试。", 5000);
      return;
    }
    await openBundledArticle(article);
  }

  async function loadArticle({ topic, difficulty, excludeCurrent = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    state.notice = "";
    if (!state.article) state.customOpen = false;
    render();
    const excludeIds = practiceExcludeIds(excludeCurrent && state.article ? [state.article.id] : []);
    let result;
    try {
      result = await loadRealArticle({
        apiKey: getApiKey(),
        topic: topic || state.selection.topic,
        difficulty: difficulty || state.selection.difficulty,
        rotation: state.loadTurn,
        excludeIds,
        lengthMode: state.lengthMode,
      });
    } catch {
      state.loading = false;
      showToast("真实原文加载失败，请稍后再试。", 6000);
      render();
      return;
    }
    const { article, notice } = result;
    state.loadTurn += 1;
    state.loading = false;
    if (!article) {
      showToast("暂时没有拉到可用原文，请稍后再试。", 6000);
      render();
      return;
    }
    state.seenIds.add(article.id);
    resetArticle(article, notice || "");
    if (notice) showToast(notice, 6000);
  }

  async function changeArticle() {
    if (!state.article) return;
    if (state.article.id.startsWith("real-") || state.article.id.startsWith("curated-")) {
      const article = createCorpusArticle({
        topic: state.article.topic,
        difficulty: state.article.difficulty,
        lengthMode: state.lengthMode,
        excludeIds: practiceExcludeIds([state.article.id]),
        rotation: state.loadTurn,
      });
      state.loadTurn += 1;
      await openBundledArticle(article);
      return;
    }
    await loadArticle({ topic: state.article.topic, difficulty: state.article.difficulty, excludeCurrent: true });
  }

  async function submitCustom() {
    if (state.loading) return;
    const plain = createCustomArticle(state.customText, state.selection.difficulty);
    if (!plain) {
      showToast("先粘贴一段完整的英文原文。");
      return;
    }
    state.loading = true;
    render();
    let article = plain;
    let notice = "";
    if (getApiKey()) {
      const enriched = await enrichCustomArticle(plain, { apiKey: getApiKey(), difficulty: state.selection.difficulty });
      article = enriched.article;
      notice = enriched.notice;
    } else {
      notice = "无 Key：按原文盲听听写，意群与翻译暂留白。";
    }
    state.loading = false;
    state.customText = "";
    resetArticle(article, notice);
    if (notice) showToast(notice, 6000);
  }

  async function playWholeArticle() {
    if (!state.article || state.playing) return;
    state.playRun += 1;
    const run = state.playRun;
    state.playing = true;
    state.paused = false;
    state.passageProgress = 0;
    state.passagePosition = 0;
    state.passageDuration = 0;
    state.audioStarted = false;
    setAudioStatus("正在连接教练原声…");
    render();
    const text = buildDictationPassageText(state.article);
    let duration = 0;
    try {
      duration = await audio.playPassage({
        article: state.article,
        text,
        rate: state.rate,
        onProgress: (ratio, position, total) => {
          if (run !== state.playRun) return;
          state.passageProgress = ratio;
          state.passagePosition = position;
          state.passageDuration = total;
          updatePassageProgressDom();
        },
      });
    } catch {
      if (run !== state.playRun) return;
      state.playing = false;
      state.paused = false;
      setAudioStatus("全文播放失败，请稍后再试。");
      render();
      return;
    }
    if (run !== state.playRun) return;
    if (!duration) {
      state.playing = false;
      state.paused = false;
      setAudioStatus("暂时无法播放全文，请检查浏览器音频权限。");
      render();
      return;
    }
    state.playing = false;
    state.paused = false;
    state.passageDuration = duration;
    state.passagePosition = duration;
    state.passageProgress = 1;
    state.listenSeconds = duration;
    state.heard += 1;
    setAudioStatus("");
    render();
  }

  function pausePlayback() {
    if (!state.playing) return;
    if (audio.pausePassage()) {
      state.paused = true;
      render();
    }
  }

  function resumePlayback() {
    if (!state.playing || !state.paused) return;
    if (audio.resumePassage()) {
      state.paused = false;
      render();
    }
  }

  function stopPlayback() {
    state.playRun += 1;
    state.playing = false;
    state.paused = false;
    state.passageProgress = 0;
    state.passagePosition = 0;
    state.passageDuration = 0;
    audio.stop();
    setAudioStatus("");
    state.audioStarted = false;
    render();
  }

  async function playOriginalFull(withRecording = false) {
    if (!state.article) return;
    state.playRun += 1;
    const run = state.playRun;
    setAudioStatus("正在播放整篇原声…");
    let duration = 0;
    try {
      duration = await audio.playPassage({
        article: state.article,
        text: buildDictationPassageText(state.article),
        rate: 1,
      });
    } catch {
      if (run !== state.playRun) return;
      setAudioStatus("整篇原声播放失败，请稍后再试。");
      return;
    }
    if (run !== state.playRun) return;
    if (!duration) {
      setAudioStatus("暂时无法播放原声，请检查浏览器音频权限。");
      return;
    }
    setAudioStatus("");
    if (withRecording) {
      const recording = mount.querySelector("#dictation-recording-audio");
      if (recording) {
        try {
          recording.currentTime = 0;
          await recording.play();
        } catch {
          showToast("录音回放失败，请点下方播放键重试。");
        }
      }
    }
  }

  async function replayCurrent(rate = state.rate) {
    const sentence = currentSentence();
    if (!sentence) return;
    setAudioStatus(`正在播放 ${rateLabel(rate)}…`);
    await audio.play(sentence.text, rate);
    setAudioStatus("");
  }

  function submitAnswer() {
    const sentence = currentSentence();
    if (!sentence) return;
    const answer = state.draft.trim();
    if (!answer) {
      showToast("先写下你听到的内容，再提交对照。");
      return;
    }
    state.result = wordDiff(sentence.text, answer);
    state.sentenceAccuracies[state.index] = state.result.accuracy;
    state.draftAnswers[state.index] = answer;
    state.draftResults[state.index] = state.result;
    state.step = 3;
    persistDraft();
    render();
  }

  function nextSentence() {
    if (!state.article) return;
    if (state.index >= state.article.sentences.length - 1) {
      state.step = 4;
      state.result = null;
      persistDraft();
      render();
      return;
    }
    state.index += 1;
    state.draft = state.draftAnswers[state.index] || "";
    state.result = state.draftResults[state.index] || null;
    state.hintIndex = 0;
    state.step = 2;
    state.focusInput = true;
    persistDraft();
    render();
  }

  function toggleFavoriteCurrent() {
    const sentence = currentSentence();
    const card = sentence ? dictationFavoriteCard(state.article, sentence, state.index) : null;
    if (!card) {
      showToast("本句还没有可收藏的核心表达。");
      return;
    }
    const active = toggleFavorite(card, `dictation-${state.article.id}`, state.article.title);
    showToast(active ? "已收藏到复盘 · 收藏表达。" : "已取消收藏。");
    render();
  }

  function completeArticle() {
    if (!state.article || state.completed) return;
    const accuracies = Object.values(state.sentenceAccuracies);
    const accuracy = accuracies.length
      ? Math.round(accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length)
      : 0;
    const entry = {
      id: state.article.id,
      title: state.article.title,
      topic: state.article.topic,
      topicLabel: state.article.topicLabel,
      difficulty: state.article.difficulty,
      accuracy,
      sentenceCount: state.article.sentences.length,
      source: state.article.source,
      completedAt: new Date().toISOString(),
    };
    state.progress = addCompletionToProgress(state.progress, entry);
    const saved = saveDictationProgress(state.progress);
    state.completed = true;
    const info = challengeProgress(state.progress);
    if (saved) {
      const roundDone = info.inRound === 0 && info.total > 0;
      showToast(`第 ${info.round} 轮 · 本轮 ${info.inRound} / ${info.goal} 篇 · 累计已完成 ${info.total} / ${info.libraryTotal} 篇。${roundDone ? "十篇达成，已自动进入下一轮！" : ""}`, 6000);
    } else {
      showToast("本篇完成，但浏览器阻止了进度保存。", 6000);
    }
    render();
  }

  function clearRevealTimer(card) {
    const timer = state.revealTimers.get(card);
    if (timer) window.clearTimeout(timer);
    state.revealTimers.delete(card);
  }

  function revealSentence(target) {
    const card = target.closest(".dictation-shadow-sentence");
    if (!card) return;
    card.classList.add("revealed");
    clearRevealTimer(card);
    state.revealTimers.set(card, window.setTimeout(() => {
      card.classList.remove("revealed");
      state.revealTimers.delete(card);
    }, 2600));
  }

  function stopRecordingTracks() {
    state.recordStream?.getTracks?.().forEach((track) => track.stop());
    state.recordStream = null;
    state.recorder = null;
    state.recordChunks = [];
    state.recordingActive = false;
    window.clearInterval(state.recordTimer);
    state.recordTimer = null;
  }

  function stopRecording() {
    state.discardRecording = true;
    const recorder = state.recorder;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { }
    }
    stopRecordingTracks();
  }

  async function toggleRecording() {
    if (state.recordingActive) {
      const recorder = state.recorder;
      state.discardRecording = false;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      state.recordingActive = false;
      window.clearInterval(state.recordTimer);
      state.recordTimer = null;
      render();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      showToast("当前浏览器不支持麦克风录音跟读。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      state.discardRecording = false;
      const recorder = new MediaRecorder(stream);
      state.recordStream = stream;
      state.recordChunks = chunks;
      state.recorder = recorder;
      state.recordStartedAt = Date.now();
      if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
      state.recording = null;
      state.score = null;
      state.scoreError = "";
      state.scoring = false;
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data?.size) chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        if (state.discardRecording) {
          stopRecordingTracks();
          state.discardRecording = false;
          render();
          return;
        }
        const duration = Math.max(0.1, (Date.now() - state.recordStartedAt) / 1000);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        state.recording = { url, duration, blob, mimeType: recorder.mimeType || "audio/webm" };
        state.score = null;
        state.scoreError = "";
        state.scoring = false;
        stopRecordingTracks();
        render();
      }, { once: true });
      recorder.start();
      state.recordingActive = true;
      state.recordTimer = window.setInterval(() => {
        const element = mount.querySelector("#dictation-record-time");
        if (element) element.textContent = `录音中 · ${((Date.now() - state.recordStartedAt) / 1000).toFixed(1)}s`;
      }, 200);
      render();
    } catch {
      showToast("无法打开麦克风，请检查浏览器权限。");
      stopRecordingTracks();
    }
  }

  function applyLengthMode(mode) {
    if (mode !== "long" && mode !== "short") return;
    if (state.lengthMode === mode) {
      render();
      return;
    }
    state.lengthMode = mode;
    if (!state.article) {
      render();
      return;
    }
    const adjusted = sliceArticleLength(state.article, mode);
    resetArticle(
      adjusted,
      mode === "short" ? "已切换到短篇热身：只练前 6 句。" : "已切换回标准长篇：全文 10–15 句。",
      { restore: false },
    );
    render();
  }

  function restoreLatestDraft() {
    const draft = getLatestDictationDraft();
    if (!draft?.article?.sentences?.length) return false;
    resetArticle(draft.article, "", { draft });
    return true;
  }

  async function handleAction(action, target) {
    switch (action) {
      case "select-topic":
        state.selection.topic = target.dataset.topic;
        render();
        break;
      case "select-difficulty":
        state.selection.difficulty = target.dataset.difficulty;
        render();
        break;
      case "toggle-catalog":
        state.catalogOpen = !state.catalogOpen;
        render();
        break;
      case "catalog-topic":
        state.catalogTopic = target.dataset.topic || "all";
        render();
        break;
      case "catalog-difficulty":
        state.catalogDifficulty = target.dataset.difficulty || "all";
        render();
        break;
      case "load-corpus":
        await selectCorpusEntry(target.dataset.id);
        break;
      case "set-length-mode":
        applyLengthMode(target.dataset.mode);
        break;
      case "start-live":
        await loadArticle({ topic: state.selection.topic, difficulty: state.selection.difficulty });
        break;
      case "restart-article":
        restartArticle();
        break;
      case "set-rate":
        state.rate = Number(target.dataset.rate) || 1;
        audio.setPassageRate(state.rate);
        render();
        break;
      case "start-article":
        await startArticle();
        break;
      case "toggle-custom":
        state.customOpen = !state.customOpen;
        render();
        break;
      case "submit-custom":
        await submitCustom();
        break;
      case "back-to-picker":
        stopPlayback();
        state.article = null;
        state.notice = "";
        state.result = null;
        state.step = 1;
        render();
        break;
      case "change-article":
        await changeArticle();
        break;
      case "play-all":
        await playWholeArticle();
        break;
      case "stop-audio":
        stopPlayback();
        break;
      case "pause-audio":
        pausePlayback();
        break;
      case "resume-audio":
        resumePlayback();
        break;
      case "go-step2":
        stopPlayback();
        state.step = 2;
        state.index = 0;
        state.draft = "";
        state.result = null;
        state.hintIndex = 0;
        state.focusInput = true;
        persistDraft();
        render();
        break;
      case "replay-sentence":
        await replayCurrent();
        break;
      case "compare-recording":
        await playOriginalFull(true);
        break;
      case "score-recording":
        await scoreRecording();
        break;
      case "hint": {
        const sentence = currentSentence();
        const words = sentence ? tokenizeWords(sentence.text) : [];
        if (state.hintIndex < words.length) state.hintIndex += 1;
        else showToast("本句的词已经提示完啦。");
        render();
        break;
      }
      case "clear-draft":
        state.draft = "";
        state.focusInput = true;
        render();
        break;
      case "add-chunk": {
        const sentence = currentSentence();
        const chunk = sentence?.chunks?.[Number(target.dataset.index)];
        if (chunk) {
          state.draft = `${state.draft}${state.draft ? " " : ""}${chunk}`.trim();
          state.focusInput = true;
          render();
        }
        break;
      }
      case "submit-answer":
        submitAnswer();
        break;
      case "retype":
        state.result = null;
        state.step = 2;
        state.focusInput = true;
        persistDraft();
        render();
        break;
      case "next-sentence":
        nextSentence();
        break;
      case "favorite":
        toggleFavoriteCurrent();
        break;
      case "play-sentence": {
        const sentence = state.article?.sentences?.[Number(target.dataset.index)];
        if (sentence) {
          setAudioStatus("正在播放原声…");
          await audio.play(sentence.text, 1);
          setAudioStatus("");
        }
        break;
      }
      case "reveal-sentence":
        revealSentence(target);
        break;
      case "toggle-record":
        await toggleRecording();
        break;
      case "complete":
        completeArticle();
        break;
      default:
        break;
    }
  }

  mount.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target || target.tagName === "INPUT") return;
    const action = target.dataset.action;
    if (action === "toggle-wordbank" || action === "toggle-mask") return;
    event.preventDefault();
    void handleAction(action, target);
  });

  mount.addEventListener("change", (event) => {
    const action = event.target.dataset.action;
    if (action === "toggle-wordbank") {
      state.wordbank = event.target.checked;
      state.focusInput = true;
      render();
    } else if (action === "toggle-mask") {
      state.mask = event.target.checked;
      render();
    }
  });

  mount.addEventListener("input", (event) => {
    if (event.target.id === "dictation-answer") state.draft = event.target.value;
    else if (event.target.id === "dictation-custom-text") state.customText = event.target.value;
  });

  mount.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (event.target.id === "dictation-answer") {
      event.preventDefault();
      submitAnswer();
    }
  });

  if (!restoreLatestDraft()) render();

  return {
    refresh() {
      stopPlaybackIfNeeded();
      state.progress = getDictationProgress();
      if (state.article) state.completed = (state.progress.completed || []).some((entry) => entry.id === state.article.id);
      render();
    },
    setActive(active) {
      if (!active) {
        stopPlaybackIfNeeded();
      }
    },
    stop() {
      stopPlaybackIfNeeded();
      if (state.recordingActive) stopRecording();
    },
    destroy() {
      stopPlaybackIfNeeded();
      stopRecording();
      if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
      for (const timer of state.revealTimers.values()) window.clearTimeout(timer);
      state.revealTimers.clear();
    },
  };

  function stopPlaybackIfNeeded() {
    audio.stop();
    state.playRun += 1;
    state.playing = false;
    state.paused = false;
    state.passageProgress = 0;
    state.passagePosition = 0;
    state.passageDuration = 0;
    state.audioStatus = "";
  }
}
