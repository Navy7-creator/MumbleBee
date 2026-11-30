/**
 * AudioWorkletProcessor for low-latency 24kHz mono PCM16 playback.
 * Supports instant ring-buffer flush on barge-in (interruption) and
 * linear resampling to the AudioContext output sampleRate + rate scaling (e.g. 0.75x).
 */
class PcmPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sourceRate = 24000;
    this.playbackRate = 1.0;
    this.capacity = 24000 * 30; // 30s ring buffer
    this.ring = new Float32Array(this.capacity);
    this.readPos = 0;
    this.writePos = 0;
    this.count = 0;
    this.phase = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'flush') {
        this.readPos = 0;
        this.writePos = 0;
        this.count = 0;
        this.phase = 0;
        this.port.postMessage({ type: 'flushed' });
        return;
      }

      if (msg.type === 'setRate' && typeof msg.rate === 'number') {
        this.playbackRate = Math.max(0.5, Math.min(1.5, msg.rate));
        return;
      }

      if (msg.type === 'enqueue' && msg.pcm16) {
        const int16 = new Int16Array(msg.pcm16);
        for (let i = 0; i < int16.length; i++) {
          if (this.count >= this.capacity) {
            this.readPos = (this.readPos + 1) % this.capacity;
            this.count--;
          }
          this.ring[this.writePos] = int16[i] / 32768;
          this.writePos = (this.writePos + 1) % this.capacity;
          this.count++;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const channel = output[0];
    const step = (this.sourceRate / sampleRate) * this.playbackRate;

    for (let i = 0; i < channel.length; i++) {
      if (this.count <= 1) {
        channel[i] = 0;
        continue;
      }

      const s0 = this.ring[this.readPos];
      const nextPos = (this.readPos + 1) % this.capacity;
      const s1 = this.ring[nextPos];
      channel[i] = s0 + (s1 - s0) * this.phase;

      this.phase += step;
      while (this.phase >= 1 && this.count > 0) {
        this.phase -= 1;
        this.readPos = (this.readPos + 1) % this.capacity;
        this.count--;
      }
    }

    // Mirror mono to additional output channels if stereo
    for (let ch = 1; ch < output.length; ch++) {
      output[ch].set(channel);
    }
    return true;
  }
}

registerProcessor('pcm-playback-processor', PcmPlaybackProcessor);
