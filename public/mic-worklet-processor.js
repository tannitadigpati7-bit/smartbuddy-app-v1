/**
 * AudioWorkletProcessor for microphone capture.
 * Runs on the dedicated audio thread for low-latency, zero-deprecation PCM capture.
 * Optimized with TypedArrays to eliminate garbage collection stutters.
 */
class MicWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 4096; // Adjust if needed (4096 samples @ 16kHz = ~256ms chunk)
    this.buffer = new Float32Array(this.bufferSize);
    this.cursor = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input.length || !input[0]) return true;

    const channelData = input[0];

    // Accumulate samples into the pre-allocated buffer
    for (let i = 0; i < channelData.length; i++) {
      if (this.cursor < this.bufferSize) {
        this.buffer[this.cursor++] = channelData[i];
      }
    }

    // When the buffer is full, process and post it to the main thread
    if (this.cursor >= this.bufferSize) {
      const pcm16 = new Int16Array(this.bufferSize);
      let rms = 0;
      
      // Convert Float32 [-1.0, 1.0] to Int16 PCM
      for (let i = 0; i < this.bufferSize; i++) {
        const s = Math.max(-1, Math.min(1, this.buffer[i]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        rms += s * s;
      }
      
      const volume = Math.sqrt(rms / this.bufferSize);

      // Transfer the buffer ownership to avoid copy overhead
      this.port.postMessage(
        {
          type: 'pcm',
          buffer: pcm16.buffer,
          volume: volume
        },
        [pcm16.buffer]
      );

      // Reset cursor for the next chunk
      this.cursor = 0;
    }

    return true; // Keep the processor alive
  }
}

registerProcessor('mic-worklet-processor', MicWorkletProcessor);
