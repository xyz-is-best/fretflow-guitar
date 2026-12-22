import type {
  ChordDefinition,
  ChordDetectionFrame,
  ChordMatch,
  ChordNoteStatus,
  NoteName,
} from '../types';
import {
  CHORD_LIBRARY,
  STANDARD_MIDI,
  getSoundingChord,
  midiToFreq,
  pcToEnharmonic,
} from '../music/musicTheory';
import { computeRms } from './pitchDetector';

/**
 * Dual-Resolution Constant-Q-Inspired Guitar Chromagram Extractor.
 *
 * Key upgrades over naive single-window FFT/Goertzel:
 * 1. Uses a LONG Blackman-Harris-like window (~170-210 ms / 8192-10240 samples)
 *    for low strings (D2–B3, MIDI 38..59) where semitones are only 4.9–7.8 Hz apart!
 *    A shorter window (4096 samples) keeps treble transients (C4–E5) crisp and fast.
 * 2. Caches Hann windows & Goertzel coefficients per (N, sampleRate, concertA4),
 *    eliminating thousands of Math.cos calls per frame.
 * 3. Computes BOTH a 12-bin Pitch Class Profile (chroma) AND bass-note (root register)
 *    energy so subset/shared-pitch chords like Em vs G, Am vs C, and Dsus2 vs Asus4
 *    separate cleanly!
 */

const MIN_MIDI = 38; // Drop D2
const MAX_MIDI = 76; // High E5
const NOTE_COUNT = MAX_MIDI - MIN_MIDI + 1;
const BASS_SPLIT_MIDI = 59; // B3

interface CachedCoeff {
  sampleRate: number;
  concertA4: number;
  windowLenBass: number;
  windowLenTreble: number;
  hannBass: Float32Array;
  hannTreble: Float32Array;
  coeffs: Float32Array; // 2 * cos(omega) per MIDI
  midis: number[];
}

let coeffCache: CachedCoeff | null = null;

function buildHann(N: number): Float32Array {
  const w = new Float32Array(N);
  const denom = Math.max(1, N - 1);
  for (let i = 0; i < N; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
  }
  return w;
}

function getCache(sampleRate: number, bassLen: number, trebleLen: number, concertA4: number): CachedCoeff {
  if (
    coeffCache &&
    coeffCache.sampleRate === sampleRate &&
    coeffCache.windowLenBass === bassLen &&
    coeffCache.windowLenTreble === trebleLen &&
    coeffCache.concertA4 === concertA4
  ) {
    return coeffCache;
  }
  const coeffs = new Float32Array(NOTE_COUNT);
  const midis: number[] = [];
  for (let i = 0; i < NOTE_COUNT; i++) {
    const midi = MIN_MIDI + i;
    midis.push(midi);
    const freq = midiToFreq(midi, concertA4);
    coeffs[i] = 2 * Math.cos((2 * Math.PI * freq) / sampleRate);
  }
  coeffCache = {
    sampleRate,
    concertA4,
    windowLenBass: bassLen,
    windowLenTreble: trebleLen,
    hannBass: buildHann(bassLen),
    hannTreble: buildHann(trebleLen),
    coeffs,
    midis,
  };
  return coeffCache;
}

function goertzelMag(samples: Float32Array, coeff: number): number {
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  const N = samples.length;
  for (let i = 0; i < N; i++) {
    s0 = samples[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return Math.sqrt(Math.max(0, power)) / N;
}

export interface GuitarSpectralProfile {
  chroma: number[]; // 12-bin normalized (0..1)
  noteEnergies: Float32Array; // MIDI 38..76 normalized
  bassEnergyByPc: Float32Array; // Lowest-octave energy (D2..E3) for bass disambiguation
  bassPc: number; // Strongest low-register pitch class (-1 if silent)
}

/**
 * Extracts exact-frequency multi-resolution guitar spectrum + bass register energy.
 * If a longer bassBuffer is supplied (e.g. 8192 samples from AudioEngine's ring buffer),
 * low strings get 2× finer frequency resolution (separating E2/F2/F#2/A2 cleanly!).
 */
export function extractGuitarProfile(
  buffer: Float32Array,
  sampleRate: number,
  concertA4 = 440,
  bassBuffer?: Float32Array
): GuitarSpectralProfile {
  const trebleLen = buffer.length;
  const effectiveBass = bassBuffer && bassBuffer.length >= trebleLen ? bassBuffer : buffer;
  const bassLen = effectiveBass.length;
  const cache = getCache(sampleRate, bassLen, trebleLen, concertA4);

  // Prepare DC-removed windowed treble buffer
  const wTreble = new Float32Array(trebleLen);
  let meanT = 0;
  for (let i = 0; i < trebleLen; i++) meanT += buffer[i];
  meanT /= trebleLen;
  for (let i = 0; i < trebleLen; i++) {
    wTreble[i] = (buffer[i] - meanT) * cache.hannTreble[i];
  }

  // Prepare DC-removed windowed bass buffer
  let wBass = wTreble;
  if (effectiveBass !== buffer) {
    wBass = new Float32Array(bassLen);
    let meanB = 0;
    for (let i = 0; i < bassLen; i++) meanB += effectiveBass[i];
    meanB /= bassLen;
    for (let i = 0; i < bassLen; i++) {
      wBass[i] = (effectiveBass[i] - meanB) * cache.hannBass[i];
    }
  }

  // Compute raw magnitudes across guitar MIDI 38..76
  const rawEnergies = new Float32Array(NOTE_COUNT);
  for (let i = 0; i < NOTE_COUNT; i++) {
    const midi = MIN_MIDI + i;
    const targetBuf = midi <= BASS_SPLIT_MIDI ? wBass : wTreble;
    rawEnergies[i] = goertzelMag(targetBuf, cache.coeffs[i]);
  }

  // Harmonic deconvolution pass: subtract expected overtone bleed from lower fundamentals
  // (2nd=+12, 3rd=+19, 4th=+24, 5th=+28). Prevents E3's 3rd harmonic (B4) from turning C into Cmaj7!
  // We cap subtraction so genuine unison/octave/5th strings that are MUCH louder than an overtone survive!
  const cleanEnergies = new Float32Array(NOTE_COUNT);
  // First normalize raw energies so harmonic thresholds are scale-invariant
  let maxRaw = 0;
  for (let i = 0; i < NOTE_COUNT; i++) {
    if (rawEnergies[i] > maxRaw) maxRaw = rawEnergies[i];
  }
  const scale = maxRaw > 1e-9 ? 1 / maxRaw : 0;

  const normRaw = new Float32Array(NOTE_COUNT);
  for (let i = 0; i < NOTE_COUNT; i++) {
    normRaw[i] = rawEnergies[i] * scale;
  }

  // Iterative top-down / bottom-up harmonic suppression:
  // Use clean fundamentals only (avoid double-subtracting from already-suppressed harmonics).
  for (let i = 0; i < NOTE_COUNT; i++) {
    let e = normRaw[i];
    if (i >= 12) e -= cleanEnergies[i - 12] * 0.42; // 2nd harmonic (octave)
    if (i >= 19) e -= cleanEnergies[i - 19] * 0.34; // 3rd harmonic (perfect 5th — e.g. E->B, A->E!)
    if (i >= 24) e -= cleanEnergies[i - 24] * 0.22; // 4th harmonic (2 octaves)
    if (i >= 28) e -= cleanEnergies[i - 28] * 0.16; // 5th harmonic (major 3rd!)
    cleanEnergies[i] = e > 0.03 ? e : 0;
  }

  // Fold into 12-bin Pitch Class Profile with gentle power compression
  const chromaRaw = new Float32Array(12);
  const bassEnergyByPc = new Float32Array(12);

  for (let i = 0; i < NOTE_COUNT; i++) {
    const midi = MIN_MIDI + i;
    const pc = midi % 12;
    const val = cleanEnergies[i];
    if (val <= 0) continue;

    // Slight boost for core chord voicing zone (A2–G4)
    const weight = midi <= 67 ? 1.0 : 0.85;
    chromaRaw[pc] += Math.pow(val * weight, 0.88);

  // Track true low-register bass notes (D2..F#3, MIDI 38..54 — covers Fmaj7 bass F3!)
    if (midi <= 54) {
      bassEnergyByPc[pc] = Math.max(bassEnergyByPc[pc], val);
    }
  }

  // Normalize chroma 0..1
  let maxChroma = 0;
  for (let pc = 0; pc < 12; pc++) {
    if (chromaRaw[pc] > maxChroma) maxChroma = chromaRaw[pc];
  }
  const chroma = new Array<number>(12).fill(0);
  if (maxChroma > 1e-9) {
    for (let pc = 0; pc < 12; pc++) {
      chroma[pc] = chromaRaw[pc] / maxChroma;
    }
  }

  // Identify strongest bass pitch class (for root disambiguation: Dsus2 vs Asus4, Em vs G, Am vs C)
  let bassPc = -1;
  let maxBass = 0;
  for (let pc = 0; pc < 12; pc++) {
    if (bassEnergyByPc[pc] > maxBass) {
      maxBass = bassEnergyByPc[pc];
      bassPc = pc;
    }
  }
  if (maxBass < 0.14) {
    // Fallback to lower-mid range (F3..D4) when only high strings ring (like D, Dm, Dsus4!)
    let maxMid = 0;
    for (let midi = 50; midi <= 59; midi++) {
      const e = cleanEnergies[midi - MIN_MIDI];
      if (e > maxMid) {
        maxMid = e;
        bassPc = midi % 12;
      }
    }
  }

  // Normalize bassEnergyByPc
  let normBassMax = 0;
  for (let pc = 0; pc < 12; pc++) {
    if (bassEnergyByPc[pc] > normBassMax) normBassMax = bassEnergyByPc[pc];
  }
  if (normBassMax > 1e-9) {
    for (let pc = 0; pc < 12; pc++) {
      bassEnergyByPc[pc] /= normBassMax;
    }
  }

  return { chroma, noteEnergies: cleanEnergies, bassEnergyByPc, bassPc };
}

/**
 * Convenience 12-bin chroma helper (preserves clean public API).
 */
export function extractGuitarChroma(
  buffer: Float32Array,
  sampleRate: number,
  concertA4 = 440,
  bassBuffer?: Float32Array
): number[] {
  return extractGuitarProfile(buffer, sampleRate, concertA4, bassBuffer).chroma;
}

/**
 * Scores a candidate chord against a normalized 12-bin chroma + optional bass register.
 * Carefully balances triad precision vs 7th/sus/power chord specificity so overtones
 * never hijack pure open chords like C, Em, Am, D, or F!
 */
export function scoreChordAgainstChroma(
  chroma: number[],
  chord: ChordDefinition,
  bassContext?: { bassPc: number; bassEnergyByPc?: ArrayLike<number> },
  baseMidis: [number, number, number, number, number, number] = STANDARD_MIDI
): ChordMatch {
  const sounding = getSoundingChord(chord, baseMidis);
  const targetPcs = new Set(sounding.pitchClasses);
  const isPower = chord.quality === '5';

  // Determine the expected lowest pitch class of this chord shape under active tuning + capo
  let expectedBassPc = sounding.rootPc;
  for (let s = 0; s < 6; s++) {
    if (chord.frets[s] >= 0) {
      expectedBassPc = (baseMidis[s] + chord.frets[s]) % 12;
      break;
    }
  }

  let matchedWeighted = 0;
  let targetWeightSum = 0;
  let intrusivePenalty = 0;

  const noteStatuses: ChordNoteStatus[] = [];
  const intrusiveNotes: NoteName[] = [];

  for (let pc = 0; pc < 12; pc++) {
    const energy = chroma[pc] ?? 0;
    if (targetPcs.has(pc)) {
      const isRoot = pc === sounding.rootPc;
      const weight = isRoot ? 1.3 : 1.0;
      targetWeightSum += weight;
      const contrib = Math.min(1, energy / 0.36);
      matchedWeighted += contrib * weight;

      let status: ChordNoteStatus['status'] = 'missing';
      if (energy >= 0.30) status = 'strong';
      else if (energy >= 0.13) status = 'weak';

      noteStatuses.push({
        pc,
        noteName: pcToEnharmonic(pc, chord.id) as NoteName,
        energy,
        status,
      });
    } else {
      // Zero dead-zone penalty for clear non-chord notes (stronger for power chords)
      if (energy > 0.22) {
        intrusivePenalty += (energy - 0.18) * (isPower ? 1.05 : 0.78);
        if (energy > 0.36) {
          intrusiveNotes.push(pcToEnharmonic(pc, chord.id) as NoteName);
        }
      }
    }
  }

  noteStatuses.sort((a, b) => {
    if (a.pc === sounding.rootPc) return -1;
    if (b.pc === sounding.rootPc) return 1;
    return a.pc - b.pc;
  });

  const recall = targetWeightSum > 0 ? matchedWeighted / targetWeightSum : 0;

  // Cosine similarity with binary template (naturally penalizes extra unused chord tones!)
  let dot = 0;
  let normC = 0;
  const normT = Math.sqrt(sounding.pitchClasses.length);
  for (let pc = 0; pc < 12; pc++) {
    const e = chroma[pc] ?? 0;
    normC += e * e;
    if (targetPcs.has(pc)) dot += e;
  }
  const cosine = normC > 1e-8 && normT > 0 ? dot / (Math.sqrt(normC) * normT) : 0;

  // Require ALL chord tones to actually stand above overtone floor (≥0.28) before favoring a 4-note chord!
  const missingCount = noteStatuses.filter((n) => n.status === 'missing').length;
  const weakForExtra =
    sounding.pitchClasses.length >= 4
      ? noteStatuses.filter((n) => n.energy < 0.28).length
      : 0;

  const completenessFactor =
    missingCount === 0
      ? 1.0
      : Math.max(0.42, 1 - missingCount * 0.24);

  // Subtle bass-note match bonus/penalty (solves Em vs G, Am vs C, Dsus2 vs Asus4!)
  let bassAdjust = 0;
  if (bassContext && bassContext.bassPc >= 0) {
    if (bassContext.bassPc === expectedBassPc || bassContext.bassPc === sounding.rootPc) {
      bassAdjust += 0.085;
    } else if (bassContext.bassEnergyByPc) {
      const targetBassE = bassContext.bassEnergyByPc[expectedBassPc] ?? 0;
      const heardBassE = bassContext.bassEnergyByPc[bassContext.bassPc] ?? 0;
      if (heardBassE > 0.7 && targetBassE < 0.25) {
        bassAdjust -= 0.07;
      }
    }
  }

  const overtoneGuard = weakForExtra * 0.065;
  const triadPreference = sounding.pitchClasses.length === 3 ? 0.032 : 0;

  const rawConfidence =
    (recall * 0.50 + cosine * 0.50 + triadPreference + bassAdjust - overtoneGuard) *
      completenessFactor -
    intrusivePenalty * 0.34;

  const confidence = Math.max(0, Math.min(1, rawConfidence));
  const score = Math.round(confidence * 100);

  let diagnosticHint = 'Clean ring! Every note is singing evenly.';
  const missingNotes = noteStatuses.filter((n) => n.status === 'missing').map((n) => n.noteName);
  const weakNotes = noteStatuses.filter((n) => n.status === 'weak').map((n) => n.noteName);

  if (missingNotes.length > 0) {
    diagnosticHint = `Missing ${missingNotes.join(', ')} — arch your fingers higher so that string rings clearly.`;
  } else if (intrusiveNotes.length > 0) {
    diagnosticHint = `Extra note${intrusiveNotes.length > 1 ? 's' : ''} heard (${intrusiveNotes.join(', ')}) — mute unused bass strings.`;
  } else if (weakNotes.length > 0) {
    diagnosticHint = `${weakNotes.join(', ')} sounds quiet — press slightly closer to the fret wire.`;
  }

  return {
    chord,
    score,
    confidence,
    noteStatuses,
    intrusiveNotes,
    diagnosticHint,
  };
}

/**
 * Full chord detection pass with spectral-delta onset tracking and bass-aware ranking.
 */
export class ChordRecognizer {
  private prevRms = 0;
  private prevHighEnergy = 0;
  private lastOnsetTime = 0;
  private smoothedChroma: number[] = new Array(12).fill(0);
  private smoothedBassPc = -1;

  analyze(
    buffer: Float32Array,
    sampleRate: number,
    options: {
      rmsThreshold?: number;
      concertA4?: number;
      candidateChords?: ChordDefinition[];
      nowMs?: number;
      bassBuffer?: Float32Array;
      baseMidis?: [number, number, number, number, number, number];
    } = {}
  ): ChordDetectionFrame {
    const rmsThreshold = options.rmsThreshold ?? 0.012;
    const concertA4 = options.concertA4 ?? 440;
    const candidates = options.candidateChords ?? CHORD_LIBRARY;
    const baseMidis = options.baseMidis ?? STANDARD_MIDI;
    const nowMs =
      options.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());

    const rms = computeRms(buffer);

    // Low-mid envelope transient proxy (avoids Nyquist/2 white-noise false onsets!)
    let highDiffSum = 0;
    for (let i = 2; i < buffer.length; i += 2) {
      const avgCur = 0.5 * (buffer[i] + buffer[i - 1]);
      const avgPrev = 0.5 * (buffer[i - 2] + (buffer[i - 3] ?? buffer[i - 2]));
      const d = avgCur - avgPrev;
      highDiffSum += d * d;
    }
    const highEnergy = Math.sqrt(highDiffSum / Math.max(1, (buffer.length - 2) / 2));

    const rmsDelta = rms - this.prevRms;
    const highDelta = highEnergy - this.prevHighEnergy;
    const onsetThreshold = Math.max(rmsThreshold * 1.15, this.prevRms * 0.45);
    const onsetDetected =
      rms > rmsThreshold * 1.3 &&
      (rmsDelta > onsetThreshold || highDelta > Math.max(0.015, this.prevHighEnergy * 0.72)) &&
      nowMs - this.lastOnsetTime > 165;

    const onsetStrength = onsetDetected
      ? Math.min(1, Math.max(rmsDelta / Math.max(0.02, rms), highDelta / Math.max(0.02, highEnergy)))
      : 0;

    if (onsetDetected) {
      this.lastOnsetTime = nowMs;
      this.smoothedChroma = this.smoothedChroma.map((v) => v * 0.22);
    }
    this.prevRms = rms * 0.65 + this.prevRms * 0.35;
    this.prevHighEnergy = highEnergy * 0.6 + this.prevHighEnergy * 0.4;

    if (rms < rmsThreshold) {
      this.smoothedChroma = this.smoothedChroma.map((v) => v * 0.72);
      this.smoothedBassPc = -1;
      return {
        chroma: [...this.smoothedChroma],
        bassPc: -1,
        bassEnergyByPc: new Array(12).fill(0),
        bestMatch: null,
        topMatches: [],
        rms,
        onsetDetected: false,
        onsetStrength: 0,
      };
    }

    const profile = extractGuitarProfile(buffer, sampleRate, concertA4, options.bassBuffer);

    const alpha = onsetDetected ? 0.85 : 0.48;
    for (let pc = 0; pc < 12; pc++) {
      this.smoothedChroma[pc] = profile.chroma[pc] * alpha + this.smoothedChroma[pc] * (1 - alpha);
    }
    if (profile.bassPc >= 0) {
      this.smoothedBassPc = profile.bassPc;
    }

    const bassContext = {
      bassPc: this.smoothedBassPc,
      bassEnergyByPc: profile.bassEnergyByPc,
    };

    const matches = candidates
      .map((chord) => scoreChordAgainstChroma(this.smoothedChroma, chord, bassContext, baseMidis))
      .sort((a, b) => b.score - a.score);

    const bestMatch = matches[0] && matches[0].score >= 42 ? matches[0] : null;

    return {
      chroma: [...this.smoothedChroma],
      bassPc: this.smoothedBassPc,
      bassEnergyByPc: Array.from(profile.bassEnergyByPc),
      bestMatch,
      topMatches: matches.slice(0, 4),
      rms,
      onsetDetected,
      onsetStrength,
    };
  }

  reset(): void {
    this.prevRms = 0;
    this.prevHighEnergy = 0;
    this.lastOnsetTime = 0;
    this.smoothedChroma.fill(0);
    this.smoothedBassPc = -1;
  }
}
