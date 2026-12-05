// Audio PCM utilities for Gemini Live API (16kHz input, 24kHz output, Int16 LE)

export function downsampleTo16kHz(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return input;
  const ratio = sourceRate / 16000;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const weight = srcIndex - low;
    result[i] = input[low] * (1 - weight) + input[high] * weight;
  }
  return result;
}

export function float32ToPcm16Base64(floatSamples: Float32Array): string {
  const bytes = new Uint8Array(floatSamples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < floatSamples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function pcm24kBase64ToAudioBuffer(
  ctx: AudioContext,
  base64: string,
): { buffer: AudioBuffer; rms: number } {
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const sampleCount = byteLength / 2;
  const buffer = ctx.createBuffer(1, Math.max(1, sampleCount), 24000);
  const channel = buffer.getChannelData(0);

  let sumSq = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    const f = val / 32768;
    channel[i] = f;
    sumSq += f * f;
  }

  const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
  return { buffer, rms };
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

// Subtle acoustic tones via Web Audio API (no external audio files)
export function playAcousticCue(kind: 'connect' | 'disconnect' | 'timer'): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'connect') {
      playTone(440, 0, 0.14, 0.06);
      playTone(659.25, 0.08, 0.22, 0.06);
    } else if (kind === 'disconnect') {
      playTone(523.25, 0, 0.12, 0.05);
      playTone(349.23, 0.08, 0.2, 0.05);
    } else if (kind === 'timer') {
      playTone(587.33, 0, 0.22, 0.09);
      playTone(880, 0.18, 0.28, 0.09);
      playTone(587.33, 0.5, 0.22, 0.09);
      playTone(880, 0.68, 0.36, 0.09);
    }

    window.setTimeout(() => {
      void ctx.close();
    }, 1500);
  } catch {
    // ignore audio autoplay restrictions
  }
}
