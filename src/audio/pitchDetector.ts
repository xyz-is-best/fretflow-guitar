import type { PitchDetectionResult } from '../types';
import { freqToCentsOff, freqToMidiFloat, midiToFreq, midiToNoteInfo } from '../music/musicTheory';

export interface PitchDetectorOptions {
  minFreq?: number;
  maxFreq?: number;
  rmsThreshold?: number;
  clarityThreshold?: number;
  concertA4?: number;
}

// Reusable scratch buffers to eliminate per-frame GC allocation on mobile
let scratchCentered = new Float32Array(0);
let scratchSq = new Float32Array(0);
let scratchNsdf = new Float32Array(0);

function ensureScratch(size: number, maxTau: number): void {
  if (scratchCentered.length < size) {
    scratchCentered = new Float32Array(size);
    scratchSq = new Float32Array(size);
  }
  if (scratchNsdf.length < maxTau + 1) {
    scratchNsdf = new Float32Array(maxTau + 1);
  }
}

/**
 * Computes Root Mean Square (signal loudness) of a time-domain frame.
 */
export function computeRms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const x = buffer[i];
    sum += x * x;
  }
  return Math.sqrt(sum / buffer.length);
}

/**
 * McLeod Pitch Method (MPM) monophonic pitch detector using the
 * Normalized Square Difference Function (NSDF) with parabolic interpolation.
 *
 * Optimizations:
 * - Zero per-frame typed-array allocation (reusable scratch buffers)
 * - DC mean subtracted once prior to correlation loop
 * - minFreq = 65 Hz rejects 60 Hz mains hum while tracking Drop D (73.4 Hz) cleanly
 */
export function detectPitchMPM(
  buffer: Float32Array,
  sampleRate: number,
  options: PitchDetectorOptions = {}
): PitchDetectionResult | null {
  const minFreq = options.minFreq ?? 65;
  const maxFreq = options.maxFreq ?? 1250;
  const rmsThreshold = options.rmsThreshold ?? 0.008;
  const clarityThreshold = options.clarityThreshold ?? 0.72;
  const concertA4 = options.concertA4 ?? 440;

  const rms = computeRms(buffer);
  if (rms < rmsThreshold) return null;

  const size = buffer.length;
  const minTau = Math.max(8, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(Math.floor(size * 0.62), Math.floor(sampleRate / minFreq));
  if (maxTau <= minTau) return null;

  const corrLen = size - maxTau;
  if (corrLen < 128) return null;

  ensureScratch(size, maxTau);

  // Compute & remove DC offset ONCE before the lag loop
  let mean = 0;
  for (let i = 0; i < size; i++) mean += buffer[i];
  mean /= size;

  for (let i = 0; i < size; i++) {
    const v = buffer[i] - mean;
    scratchCentered[i] = v;
    scratchSq[i] = v * v;
  }

  let m0 = 0;
  for (let i = 0; i < corrLen; i++) m0 += scratchSq[i];

  let mTau = 0;
  for (let i = minTau; i < minTau + corrLen; i++) mTau += scratchSq[i];

  for (let tau = minTau; tau <= maxTau; tau++) {
    let acf = 0;
    for (let i = 0; i < corrLen; i++) {
      acf += scratchCentered[i] * scratchCentered[i + tau];
    }
    const denom = m0 + mTau;
    scratchNsdf[tau] = denom > 1e-12 ? (2 * acf) / denom : 0;

    if (tau < maxTau) {
      mTau += scratchSq[tau + corrLen] - scratchSq[tau];
    }
  }

  // Collect positive lobe peak maxima (McLeod key maxima)
  const keyMaxima: Array<{ tau: number; value: number }> = [];
  let inPositive = false;
  let curMaxTau = minTau;
  let curMaxVal = -Infinity;

  for (let tau = minTau; tau <= maxTau; tau++) {
    const val = scratchNsdf[tau];
    if (val > 0) {
      if (!inPositive) {
        inPositive = true;
        curMaxTau = tau;
        curMaxVal = val;
      } else if (val > curMaxVal) {
        curMaxTau = tau;
        curMaxVal = val;
      }
    } else if (inPositive) {
      if (curMaxVal > 0) {
        keyMaxima.push({ tau: curMaxTau, value: curMaxVal });
      }
      inPositive = false;
    }
  }
  if (inPositive && curMaxVal > 0) {
    keyMaxima.push({ tau: curMaxTau, value: curMaxVal });
  }

  if (keyMaxima.length === 0) return null;

  let highestPeak = 0;
  for (const peak of keyMaxima) {
    if (peak.value > highestPeak) highestPeak = peak.value;
  }

  if (highestPeak < clarityThreshold) return null;

  // Dynamic cutoff: choose the FIRST key maximum >= 0.88 * highestPeak
  const cutoff = highestPeak * 0.88;
  const chosen = keyMaxima.find((p) => p.value >= cutoff) ?? keyMaxima[0];

  // Parabolic interpolation around chosen.tau for sub-sample precision
  let refinedTau = chosen.tau;
  if (chosen.tau > minTau && chosen.tau < maxTau) {
    const s0 = scratchNsdf[chosen.tau - 1];
    const s1 = scratchNsdf[chosen.tau];
    const s2 = scratchNsdf[chosen.tau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-10) {
      const shift = (s2 - s0) / denom;
      if (Math.abs(shift) < 1) {
        refinedTau = chosen.tau + shift;
      }
    }
  }

  const frequency = sampleRate / refinedTau;
  if (!Number.isFinite(frequency) || frequency < minFreq || frequency > maxFreq) {
    return null;
  }

  const midiFloat = freqToMidiFloat(frequency, concertA4);
  const midi = Math.round(midiFloat);
  const targetFreq = midiToFreq(midi, concertA4);
  const cents = freqToCentsOff(frequency, targetFreq);
  const noteInfo = midiToNoteInfo(midi);

  return {
    frequency,
    noteName: noteInfo.noteName,
    octave: noteInfo.octave,
    fullNote: noteInfo.fullNote,
    midi,
    pitchClass: noteInfo.pitchClass,
    cents,
    clarity: Math.min(1, Math.max(0, chosen.value)),
    rms,
  };
}

/**
 * Median-based pitch smoother with 1-frame outlier rejection & brief holdover
 * so transient pick clicks or brief buzzes never make the tuner needle jump wildly.
 */
export class PitchSmoother {
  private history: number[] = [];
  private outlierCount = 0;
  private missedFrames = 0;
  private lastOutput: number | null = null;
  private readonly maxSize: number;

  constructor(maxSize = 5) {
    this.maxSize = maxSize;
  }

  push(freq: number): number {
    this.missedFrames = 0;
    if (this.history.length > 0) {
      const last = this.history[this.history.length - 1];
      const ratio = freq / last;
      if (ratio > 1.075 || ratio < 0.93) {
        // Require 2 consecutive jumps before resetting (rejects single-frame octave glitches)
        this.outlierCount++;
        if (this.outlierCount < 2 && this.lastOutput !== null) {
          return this.lastOutput;
        }
        this.outlierCount = 0;
        this.history = [freq];
        this.lastOutput = freq;
        return freq;
      }
    }
    this.outlierCount = 0;
    this.history.push(freq);
    if (this.history.length > this.maxSize) {
      this.history.shift();
    }
    const sorted = [...this.history].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    this.lastOutput = median;
    return median;
  }

  miss(): number | null {
    this.missedFrames++;
    if (this.missedFrames > 2) {
      this.reset();
      return null;
    }
    return this.lastOutput;
  }

  reset(): void {
    this.history = [];
    this.outlierCount = 0;
    this.missedFrames = 0;
    this.lastOutput = null;
  }
}
