class CadencePCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pending = new Float32Array(2048);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    let position = 0;
    while (position < input.length) {
      const count = Math.min(this.pending.length - this.offset, input.length - position);
      this.pending.set(input.subarray(position, position + count), this.offset);
      this.offset += count;
      position += count;
      if (this.offset === this.pending.length) {
        const chunk = this.pending.slice();
        this.port.postMessage(chunk.buffer, [chunk.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor("cadence-pcm-processor", CadencePCMProcessor);
