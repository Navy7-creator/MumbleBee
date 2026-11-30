/**
 * AudioWorkletProcessor for low-latency 16kHz mono PCM16 capture.
 * Downsamples from the browser AudioContext sampleRate (e.g., 44.1kHz / 48kHz)
 * to 16,000 Hz and emits ~40ms frames (640 samples) alongside RMS level.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.frameSamples = 640; // 40ms @ 16kHz
    this.buffer = new Int16Array(this.frameSamples);
    this.bufferIndex = 0;
    this.phase = 0;
    this.active = true;

    this.port.onmessage = (event) => {
      if (event.data && typeof event.data.active === 'boolean') {
        this.active = event.data.active;
      }
    };
  }

  process(inputs) {
    if (!this.active) return true;
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    const ratio = sampleRate / this.targetRate;
    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      sumSq += channel[i] * channel[i];
    }
    const rms = Math.sqrt(sumSq / channel.length);

    while (this.phase < channel.length) {
      const idx = Math.floor(this.phase);
      const frac = this.phase - idx;
      const s0 = channel[idx];
      const s1 = idx + 1 < channel.length ? channel[idx + 1] : s0;
      const interpolated = s0 + (s1 - s0) * frac;

      const clamped = Math.max(-1, Math.min(1, interpolated));
      this.buffer[this.bufferIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      if (this.bufferIndex >= this.frameSamples) {
        const out = this.buffer.slice(0);
        this.port.postMessage({ type: 'audio', pcm16: out.buffer, rms }, [out.buffer]);
        this.bufferIndex = 0;
      }

      this.phase += ratio;
    }

    this.phase -= channel.length;
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
