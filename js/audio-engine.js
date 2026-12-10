function floatToPCM16(samples) {
  const pcm = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return pcm;
}

function resampleTo16k(samples, sourceRate) {
  if (sourceRate === 16000) return samples;
  const ratio = sourceRate / 16000;
  const length = Math.max(1, Math.floor((samples.length - 1) / ratio) + 1);
  const output = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio;
    const left = Math.min(Math.floor(position), samples.length - 1);
    const right = Math.min(left + 1, samples.length - 1);
    const fraction = position - left;
    output[index] = samples[left] + (samples[right] - samples[left]) * fraction;
  }
  return output;
}

function pcmToBase64(pcm) {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function base64ToFloat32(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
  const samples = new Float32Array(pcm.length);
  for (let index = 0; index < pcm.length; index += 1) samples[index] = pcm[index] / 0x8000;
  return samples;
}

function recordingMimeType() {
  if (!window.MediaRecorder) return "";
  const candidates = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

export class AudioEngine {
  constructor({ onAudioChunk, onError } = {}) {
    this.onAudioChunk = onAudioChunk;
    this.onError = onError;
    this.context = null;
    this.stream = null;
    this.captureNode = null;
    this.micSource = null;
    this.outputGain = null;
    this.analyser = null;
    this.recordDestination = null;
    this.recorder = null;
    this.recordedChunks = [];
    this.playbackSources = new Set();
    this.pendingPlayback = [];
    this.nextPlayTime = 0;
    this.micLevel = 0;
    this.micMuted = false;
    this.coachMuted = false;
    this.started = false;
    this.recordingRequested = true;
    this.lifecycle = 0;
  }

  start({ recording = true } = {}) {
    this.recordingRequested = recording;
    const lifecycle = ++this.lifecycle;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return Promise.reject(new Error("当前浏览器不支持 Web Audio，请使用最新版 Safari。"));
    if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new Error("当前浏览器无法访问麦克风，请在 HTTPS 或主屏幕环境中重试。"));

    this.context = new AudioContextClass({ latencyHint: "interactive" });
    const resumePromise = this.context.resume();
    const mediaPromise = navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });

    return this.finishStart(mediaPromise, resumePromise, lifecycle);
  }

  async finishStart(mediaPromise, resumePromise, lifecycle) {
    try {
      const [stream] = await Promise.all([mediaPromise, resumePromise]);
      if (lifecycle !== this.lifecycle || !this.context) {
        stream.getTracks().forEach((track) => track.stop());
        throw new DOMException("Audio start cancelled", "AbortError");
      }
      this.stream = stream;
      await this.context.resume();
      this.setupPlayback();
      this.setupRecording();
      await this.setupCapture();
      this.started = true;
      for (const chunk of this.pendingPlayback) this.playBase64PCM(chunk);
      this.pendingPlayback = [];
      return this;
    } catch (error) {
      await this.stop();
      if (error.name === "AbortError") throw new Error("音频初始化已取消。");
      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        throw new Error("麦克风权限未开启。请在 Safari 设置中允许 Cadence 使用麦克风后重试。");
      }
      if (error.name === "NotFoundError") throw new Error("没有找到可用的麦克风，请检查设备连接。");
      throw new Error("音频初始化失败，请关闭其他通话应用后重试。");
    }
  }

  setupPlayback() {
    this.outputGain = this.context.createGain();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.72;
    this.outputGain.connect(this.analyser);
    this.analyser.connect(this.context.destination);
  }

  setupRecording() {
    if (!this.recordingRequested || !window.MediaRecorder) return;
    try {
      this.recordDestination = this.context.createMediaStreamDestination();
      this.analyser.connect(this.recordDestination);
      const mimeType = recordingMimeType();
      this.recorder = new MediaRecorder(this.recordDestination.stream, mimeType ? { mimeType } : undefined);
      this.recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size) this.recordedChunks.push(event.data);
      });
    } catch {
      this.recorder = null;
      this.recordDestination = null;
    }
  }

  async setupCapture() {
    this.micSource = this.context.createMediaStreamSource(this.stream);
    this.muteGain = this.context.createGain();
    this.muteGain.gain.value = 0;
    this.muteGain.connect(this.context.destination);
    if (this.recordDestination) this.micSource.connect(this.recordDestination);

    if (this.context.audioWorklet) {
      try {
        await this.context.audioWorklet.addModule(new URL("./pcm-worklet.js", import.meta.url));
        this.captureNode = new AudioWorkletNode(this.context, "cadence-pcm-processor", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        this.captureNode.port.onmessage = (event) => this.handleSamples(new Float32Array(event.data));
        this.micSource.connect(this.captureNode);
        this.captureNode.connect(this.muteGain);
      } catch {
        this.captureNode = null;
      }
    }

    if (!this.captureNode) {
      this.captureNode = this.context.createScriptProcessor(2048, 1, 1);
      this.captureNode.onaudioprocess = (event) => {
        this.handleSamples(event.inputBuffer.getChannelData(0));
        event.outputBuffer.getChannelData(0).fill(0);
      };
      this.micSource.connect(this.captureNode);
      this.captureNode.connect(this.muteGain);
    }

    if (this.recorder) this.recorder.start(1000);
  }

  handleSamples(samples) {
    let energy = 0;
    for (let index = 0; index < samples.length; index += 1) energy += samples[index] * samples[index];
    this.micLevel = Math.sqrt(energy / samples.length);
    if (this.micMuted || !this.started && !this.onAudioChunk) return;
    const resampled = resampleTo16k(samples, this.context.sampleRate);
    this.onAudioChunk?.(pcmToBase64(floatToPCM16(resampled)));
  }

  playBase64PCM(base64) {
    if (!this.context || this.context.state === "closed") return;
    if (!this.started || !this.outputGain) {
      this.pendingPlayback.push(base64);
      return;
    }
    try {
      const samples = base64ToFloat32(base64);
      if (!samples.length) return;
      const buffer = this.context.createBuffer(1, samples.length, 24000);
      buffer.copyToChannel(samples, 0);
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.outputGain);
      const now = this.context.currentTime;
      const startAt = this.nextPlayTime > now ? this.nextPlayTime : now + 0.04;
      source.start(startAt);
      this.nextPlayTime = startAt + buffer.duration;
      this.playbackSources.add(source);
      source.addEventListener("ended", () => {
        this.playbackSources.delete(source);
        source.disconnect();
        if (!this.playbackSources.size) this.nextPlayTime = 0;
      }, { once: true });
    } catch {
      this.onError?.(new Error("一段教练音频未能播放，通话仍会继续。"));
    }
  }

  clearPlayback() {
    for (const source of this.playbackSources) {
      try { source.stop(); } catch { /* Source already ended. */ }
      source.disconnect();
    }
    this.playbackSources.clear();
    this.nextPlayTime = 0;
  }

  setMicMuted(muted) {
    this.micMuted = muted;
    if (muted) this.micLevel = 0;
  }

  setCoachMuted(muted) {
    this.coachMuted = muted;
    if (this.outputGain) this.outputGain.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
  }

  getLevels() {
    let output = 0;
    if (this.analyser && this.playbackSources.size) {
      const values = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(values);
      let energy = 0;
      for (let index = 0; index < values.length; index += 1) energy += values[index] * values[index];
      output = Math.sqrt(energy / values.length);
    }
    return { input: this.micMuted ? 0 : this.micLevel, output };
  }

  async stop() {
    this.lifecycle += 1;
    this.started = false;
    this.clearPlayback();
    let recordingPromise = Promise.resolve(null);
    if (this.recorder && this.recorder.state !== "inactive") {
      recordingPromise = new Promise((resolve) => {
        const timeout = window.setTimeout(() => resolve(null), 2500);
        this.recorder.addEventListener("stop", () => {
          window.clearTimeout(timeout);
          const type = this.recorder.mimeType || this.recordedChunks[0]?.type || "audio/webm";
          resolve(this.recordedChunks.length ? new Blob(this.recordedChunks, { type }) : null);
        }, { once: true });
        try { this.recorder.stop(); } catch { resolve(null); }
      });
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    try { this.captureNode?.disconnect(); } catch { /* Already disconnected. */ }
    try { this.micSource?.disconnect(); } catch { /* Already disconnected. */ }
    const recording = await recordingPromise;
    if (this.context && this.context.state !== "closed") {
      try { await this.context.close(); } catch { /* Closing is best-effort on iOS. */ }
    }
    this.context = null;
    this.stream = null;
    this.captureNode = null;
    this.recorder = null;
    this.recordedChunks = [];
    this.pendingPlayback = [];
    return recording;
  }
}
