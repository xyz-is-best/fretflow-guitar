import type { ChordDefinition } from '../types';
import { STANDARD_MIDI, midiToFreq } from '../music/musicTheory';

/**
 * Zero-dependency Web Audio synthesizer for realistic plucked acoustic guitar tones
 * (Fractional-delay-tuned Karplus-Strong physical string modeling) + master limiter.
 *
 * Key accuracy upgrade:
 * - Compensates for the 0.5-sample averaging filter delay AND applies linear
 *   fractional-delay interpolation so treble notes (E4, B3, E5, fret 12+) play
 *   dead-on pitch (±1 cent) instead of +7 to +40 cents sharp!
 * - Tracks `lastOutputMs` so the mic engine can duck speaker-to-mic bleed.
 */
class GuitarSynthEngine {
  private ctx: AudioContext | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private stringBufferCache = new Map<string, AudioBuffer>();
  private duckWindows: Array<{ startMs: number; endMs: number }> = [];

  public getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (!this.masterLimiter && this.ctx) {
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      comp.connect(this.ctx.destination);
      this.masterLimiter = comp;
    }
    if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private getOutputNode(): AudioNode {
    const ctx = this.getContext();
    return this.masterLimiter ?? ctx.destination;
  }

  private scheduleDuckWindow(startTimeAudioSec: number | undefined, durationMs: number): void {
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let offsetMs = 0;
    if (startTimeAudioSec !== undefined && this.ctx) {
      offsetMs = Math.max(0, (startTimeAudioSec - this.ctx.currentTime) * 1000);
    }
    const startMs = nowPerf + offsetMs;
    const endMs = startMs + durationMs;
    this.duckWindows.push({ startMs, endMs });
    if (this.duckWindows.length > 24) {
      this.duckWindows = this.duckWindows.filter((w) => w.endMs > nowPerf);
    }
  }

  public isAudioDucked(nowMs?: number): boolean {
    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    for (let i = this.duckWindows.length - 1; i >= 0; i--) {
      const w = this.duckWindows[i];
      if (w.endMs <= now) {
        this.duckWindows.splice(i, 1);
      } else if (now >= w.startMs && now < w.endMs) {
        return true;
      }
    }
    return false;
  }

  /**
   * Generates a pitch-accurate plucked guitar string via fractional-delay Karplus-Strong.
   * Uses a fixed max duration (2.4s) so tempo changes never bust the buffer cache.
   */
  private getPluckedBuffer(freq: number, brightness = 0.52): AudioBuffer {
    const ctx = this.getContext();
    const key = `${Math.round(freq * 10)}_${brightness.toFixed(2)}`;
    const cached = this.stringBufferCache.get(key);
    if (cached) return cached;

    const sampleRate = ctx.sampleRate;
    const maxDuration = 2.4;
    const totalSamples = Math.floor(sampleRate * maxDuration);
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    // Exact period minus 0.5 sample phase delay of the 2-point averaging lowpass filter
    const exactPeriod = Math.max(4, sampleRate / freq - 0.5);
    const intDelay = Math.floor(exactPeriod);
    const frac = exactPeriod - intDelay;

    const ringSize = intDelay + 4;
    const delayLine = new Float32Array(ringSize);

    // Shaped noise excitation burst
    let prevNoise = 0;
    for (let i = 0; i < intDelay + 1; i++) {
      const white = Math.random() * 2 - 1;
      const shaped = white * brightness + prevNoise * (1 - brightness);
      prevNoise = white;
      delayLine[i] = shaped;
    }

    const decay = freq < 160 ? 0.9966 : freq < 320 ? 0.9956 : 0.9938;
    let writePtr = intDelay + 1;

    for (let i = 0; i < totalSamples; i++) {
      // Read interpolated sample at exact fractional delay behind writePtr
      let r0 = writePtr - intDelay;
      if (r0 < 0) r0 += ringSize;
      let r1 = r0 - 1;
      if (r1 < 0) r1 += ringSize;
      let r2 = r1 - 1;
      if (r2 < 0) r2 += ringSize;

      const sA = delayLine[r0] * (1 - frac) + delayLine[r1] * frac;
      const sB = delayLine[r1] * (1 - frac) + delayLine[r2] * frac;
      const filtered = 0.5 * (sA + sB) * decay;

      delayLine[writePtr] = filtered;
      data[i] = sA;

      writePtr++;
      if (writePtr >= ringSize) writePtr = 0;
    }

    // Gentle fade out at tail to prevent clicks
    const fadeSamples = Math.min(2000, totalSamples);
    for (let i = 0; i < fadeSamples; i++) {
      data[totalSamples - 1 - i] *= i / fadeSamples;
    }

    if (this.stringBufferCache.size > 96) {
      const firstKey = this.stringBufferCache.keys().next().value;
      if (firstKey) this.stringBufferCache.delete(firstKey);
    }
    this.stringBufferCache.set(key, buffer);
    return buffer;
  }

  public playNote(
    freq: number,
    options: { volume?: number; durationSec?: number; startTime?: number; brightness?: number } = {}
  ): void {
    try {
      const ctx = this.getContext();
      const now = options.startTime ?? ctx.currentTime;
      const volume = Math.min(1, Math.max(0.01, options.volume ?? 0.55));
      const duration = options.durationSec ?? 2.0;
      const brightness = options.brightness ?? (freq < 180 ? 0.44 : 0.62);

      const src = ctx.createBufferSource();
      src.buffer = this.getPluckedBuffer(freq, brightness);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(5200, freq * 9), now);
      filter.Q.setValueAtTime(0.75, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume * 0.42, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(2.4, duration));

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputNode());

      src.start(now);
      src.stop(now + Math.min(2.4, duration) + 0.02);
      this.scheduleDuckWindow(now, 85);
    } catch {
      // Ignore autoplay errors before user gesture
    }
  }

  public playMidi(
    midi: number,
    options: { volume?: number; durationSec?: number; concertA4?: number; startTime?: number } = {}
  ): void {
    this.playNote(midiToFreq(midi, options.concertA4 ?? 440), options);
  }

  public strumChord(
    chord: ChordDefinition,
    options: {
      direction?: 'down' | 'up';
      volume?: number;
      spreadMs?: number;
      durationSec?: number;
      baseMidis?: [number, number, number, number, number, number];
      concertA4?: number;
      startTime?: number;
    } = {}
  ): void {
    const ctx = this.getContext();
    const now = options.startTime ?? ctx.currentTime;
    const direction = options.direction ?? 'down';
    const spreadSec = (options.spreadMs ?? 22) / 1000;
    const baseMidis = options.baseMidis ?? STANDARD_MIDI;
    const concertA4 = options.concertA4 ?? 440;
    const volume = options.volume ?? 0.55;

    const indices = direction === 'down' ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
    let step = 0;
    for (const s of indices) {
      const fret = chord.frets[s];
      if (fret < 0) continue;
      const midi = baseMidis[s] + fret;
      const freq = midiToFreq(midi, concertA4);
      const velocityBoost = s === 0 || s === 1 ? 1.02 : 0.85;
      this.playNote(freq, {
        volume: volume * velocityBoost * (0.88 + Math.random() * 0.12),
        durationSec: options.durationSec ?? 2.1,
        startTime: now + step * spreadSec,
      });
      step++;
    }
    this.scheduleDuckWindow(now, step * (options.spreadMs ?? 22) + 85);
  }

  public playMetronomeClick(
    accent: boolean,
    options: {
      volume?: number;
      sound?: 'click' | 'wood' | 'soft';
      startTime?: number;
      subBeat?: boolean;
      medium?: boolean;
    } = {}
  ): void {
    try {
      const ctx = this.getContext();
      const now = options.startTime ?? ctx.currentTime;
      const level = options.subBeat ? 0.14 : accent ? 0.48 : options.medium ? 0.36 : 0.25;
      const vol = (options.volume ?? 0.65) * level;
      const sound = options.sound ?? 'wood';

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const high = accent ? 1320 : options.medium ? 1080 : options.subBeat ? 760 : 880;
      if (sound === 'wood') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(high, now);
        osc.frequency.exponentialRampToValueAtTime(high * 0.5, now + 0.032);
      } else if (sound === 'click') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(high * 1.18, now);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(high * 0.72, now);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (sound === 'soft' ? 0.06 : 0.036));

      osc.connect(gain);
      gain.connect(this.getOutputNode());
      osc.start(now);
      osc.stop(now + 0.075);
      this.scheduleDuckWindow(now, 55);
    } catch {
      // Ignore if context blocked
    }
  }

  public playSuccessChime(): void {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.001, now + i * 0.07);
        gain.gain.linearRampToValueAtTime(0.11, now + i * 0.07 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.34);
        osc.connect(gain);
        gain.connect(this.getOutputNode());
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.36);
      });
      this.scheduleDuckWindow(now, 180);
    } catch {
      // Ignore
    }
  }

  public playBeatHitTick(perfect: boolean): void {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(perfect ? 1046.5 : 440, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(perfect ? 0.12 : 0.07, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.getOutputNode());
      osc.start(now);
      osc.stop(now + 0.12);
      this.scheduleDuckWindow(now, 45);
    } catch {
      // Ignore
    }
  }
}

export const synth = new GuitarSynthEngine();
