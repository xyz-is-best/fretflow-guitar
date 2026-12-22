import { describe, expect, it } from 'vitest';
import { detectPitchMPM, PitchSmoother } from '../audio/pitchDetector';
import {
  ChordRecognizer,
  extractGuitarChroma,
  scoreChordAgainstChroma,
} from '../audio/chordDetector';
import {
  CHORD_LIBRARY,
  EASY_CHORD_SWAPS,
  STANDARD_MIDI,
  analyzeChordTransition,
  getChordById,
  getEffectiveBaseMidis,
  midiToFreq,
  pcToEnharmonic,
  resolvePlayableChord,
} from '../music/musicTheory';
import { computeAdaptiveStage, reviewSm2Card } from '../store/sm2';
import { APP_DEFAULTS } from '../config/defaults';
import { SONG_LIBRARY } from '../data/curriculum';
import { ALL_PATH_NODES } from '../data/learningPath';

function makeHarmonicBuffer(
  freqs: number[],
  sampleRate = 48000,
  size = 4096,
  harmonics = [1.0, 0.55, 0.30, 0.14]
): Float32Array {
  const buf = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    let val = 0;
    const t = i / sampleRate;
    for (const f of freqs) {
      for (let h = 0; h < harmonics.length; h++) {
        val += Math.sin(2 * Math.PI * f * (h + 1) * t + f * 0.13) * harmonics[h];
      }
    }
    buf[i] = val / (freqs.length * 1.6);
  }
  return buf;
}

describe('Pitch Detector (MPM)', () => {
  it('detects all 6 standard open guitar strings within ±1.5 cents', () => {
    const sampleRate = 48000;
    for (const midi of STANDARD_MIDI) {
      const targetFreq = midiToFreq(midi);
      const buf = makeHarmonicBuffer([targetFreq], sampleRate, 4096, [1.0, 0.65, 0.35]);
      const result = detectPitchMPM(buf, sampleRate);
      expect(result).not.toBeNull();
      expect(result!.midi).toBe(midi);
      expect(Math.abs(result!.cents)).toBeLessThan(1.5);
    }
  });

  it('detects Drop D (D2 = 73.4 Hz) and Half-Step Down (Eb2 = 77.8 Hz) accurately', () => {
    const sampleRate = 48000;
    for (const midi of [38, 39]) {
      const buf = makeHarmonicBuffer([midiToFreq(midi)], sampleRate, 4096, [1.0, 0.5, 0.25]);
      const result = detectPitchMPM(buf, sampleRate);
      expect(result).not.toBeNull();
      expect(result!.midi).toBe(midi);
      expect(Math.abs(result!.cents)).toBeLessThan(2.0);
    }
  });

  it('rejects 60 Hz mains hum and quiet ambient noise', () => {
    const hum = makeHarmonicBuffer([60], 48000, 4096, [1.0]);
    expect(detectPitchMPM(hum, 48000, { minFreq: 65 })).toBeNull();

    const noise = new Float32Array(4096);
    for (let i = 0; i < noise.length; i++) noise[i] = (Math.random() - 0.5) * 0.004;
    expect(detectPitchMPM(noise, 48000, { rmsThreshold: 0.008 })).toBeNull();
  });

  it('rejects single-frame octave jumps in PitchSmoother', () => {
    const smoother = new PitchSmoother(5);
    expect(smoother.push(110)).toBeCloseTo(110, 1);
    expect(smoother.push(110.2)).toBeCloseTo(110.2, 1);
    // Single octave spike ignored!
    expect(smoother.push(220)).toBeCloseTo(110.2, 1);
  });
});

describe('Dual-Resolution Chord Detector (Bass-Aware)', () => {
  it('accurately identifies core open & barre chords with realistic acoustic harmonics', () => {
    const sampleRate = 48000;
    const coreIds = ['Em', 'Am', 'E', 'A', 'D', 'G', 'C', 'Dm', 'F', 'Bm', 'E7', 'A7', 'D7', 'Cmaj7', 'Fmaj7', 'Cadd9', 'Dsus2', 'Asus4'];
    const failures: string[] = [];
    for (const id of coreIds) {
      const chord = getChordById(id);
      const freqs = chord.frets
        .map((fret, s) => (fret >= 0 ? midiToFreq(STANDARD_MIDI[s] + fret) : null))
        .filter((f): f is number => f !== null);
      const bassBuf = makeHarmonicBuffer(freqs, sampleRate, 8192, [1.0, 0.55, 0.30, 0.14]);
      const trebleBuf = bassBuf.subarray(4096);
      const recognizer = new ChordRecognizer();
      const frame = recognizer.analyze(trebleBuf, sampleRate, {
        nowMs: 1000,
        bassBuffer: bassBuf,
      });
      if (frame.bestMatch?.chord.id !== id) {
        failures.push(`${id} -> got ${frame.bestMatch?.chord.id ?? 'null'} (${frame.bestMatch?.score ?? 0})`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('achieves ≥85% top-1 accuracy across ALL 34 chords with acoustic overtones', () => {
    const sampleRate = 48000;
    let correct = 0;
    const misses: string[] = [];
    for (const chord of CHORD_LIBRARY) {
      const freqs = chord.frets
        .map((fret, s) => (fret >= 0 ? midiToFreq(STANDARD_MIDI[s] + fret) : null))
        .filter((f): f is number => f !== null);
      const bassBuf = makeHarmonicBuffer(freqs, sampleRate, 8192, [1.0, 0.55, 0.30, 0.14]);
      const trebleBuf = bassBuf.subarray(4096);
      const recognizer = new ChordRecognizer();
      const frame = recognizer.analyze(trebleBuf, sampleRate, {
        nowMs: 1000,
        bassBuffer: bassBuf,
      });
      if (frame.bestMatch?.chord.id === chord.id) correct++;
      else misses.push(`${chord.id}->${frame.bestMatch?.chord.id ?? 'null'}(${frame.bestMatch?.score ?? 0})`);
    }
    const pct = Math.round((correct / CHORD_LIBRARY.length) * 100);
    if (misses.length > 0) {
      // eslint-disable-next-line no-console
      console.log(`All-34 accuracy: ${correct}/${CHORD_LIBRARY.length} (${pct}%) | misses: ${misses.join(', ')}`);
    }
    expect(pct).toBeGreaterThanOrEqual(85);
  });

  it('recognizes chords accurately under Capo 2 and Half-Step Down (Eb Std) tunings', () => {
    const sampleRate = 48000;
    for (const cfg of [
      { label: 'Capo 2', base: getEffectiveBaseMidis('standard', 2) },
      { label: 'Eb Std', base: getEffectiveBaseMidis('halfStepDown', 0) },
      { label: 'Drop D', base: getEffectiveBaseMidis('dropD', 0) },
    ]) {
      const testIds = ['Em', 'Am', 'C', 'D', 'G', 'A', 'E', 'Dm'];
      const misses: string[] = [];
      for (const id of testIds) {
        const chord = getChordById(id);
        const freqs = chord.frets
          .map((fret, s) => (fret >= 0 ? midiToFreq(cfg.base[s] + fret) : null))
          .filter((f): f is number => f !== null);
        const bassBuf = makeHarmonicBuffer(freqs, sampleRate, 8192, [1.0, 0.55, 0.30, 0.14]);
        const recognizer = new ChordRecognizer();
        const frame = recognizer.analyze(bassBuf.subarray(4096), sampleRate, {
          nowMs: 1000,
          bassBuffer: bassBuf,
          baseMidis: cfg.base,
        });
        if (frame.bestMatch?.chord.id !== id) {
          misses.push(`${cfg.label} ${id}->${frame.bestMatch?.chord.id ?? 'null'}`);
        }
      }
      expect(misses).toEqual([]);
    }
  });

  it('disambiguates Dsus2 vs Asus4 using bassContext from ChordDetectionFrame', () => {
    const sampleRate = 48000;
    for (const id of ['Dsus2', 'Asus4']) {
      const chord = getChordById(id);
      const other = getChordById(id === 'Dsus2' ? 'Asus4' : 'Dsus2');
      const freqs = chord.frets
        .map((fret, s) => (fret >= 0 ? midiToFreq(STANDARD_MIDI[s] + fret) : null))
        .filter((f): f is number => f !== null);
      const bassBuf = makeHarmonicBuffer(freqs, sampleRate, 8192, [1.0, 0.55, 0.30, 0.14]);
      const recognizer = new ChordRecognizer();
      const frame = recognizer.analyze(bassBuf.subarray(4096), sampleRate, {
        nowMs: 1000,
        bassBuffer: bassBuf,
      });
      const bassCtx = { bassPc: frame.bassPc, bassEnergyByPc: frame.bassEnergyByPc };
      const targetScore = scoreChordAgainstChroma(frame.chroma, chord, bassCtx).score;
      const otherScore = scoreChordAgainstChroma(frame.chroma, other, bassCtx).score;
      expect(targetScore).toBeGreaterThan(otherScore);
    }
  });

  it('flags missing notes cleanly in diagnostic feedback', () => {
    const sampleRate = 48000;
    const cChord = getChordById('C');
    const buf = makeHarmonicBuffer([midiToFreq(48), midiToFreq(52)], sampleRate, 8192, [1.0, 0.25]);
    const chroma = extractGuitarChroma(buf.subarray(4096), sampleRate, 440, buf);
    const match = scoreChordAgainstChroma(chroma, cChord);
    const gStatus = match.noteStatuses.find((n) => n.noteName === 'G');
    expect(gStatus?.status).toBe('missing');
    expect(match.diagnosticHint).toContain('G');
  });
});

describe('Music Theory & Enharmonic Helpers', () => {
  it('detects shared anchor fingers between G and Cadd9', () => {
    const g = getChordById('G');
    const cadd9 = getChordById('Cadd9');
    const analysis = analyzeChordTransition(g, cadd9);
    expect(analysis.anchorFingers.length).toBe(2);
    expect(analysis.anchorFingers.some((a) => a.stringIndex === 4 && a.fret === 3)).toBe(true);
    expect(analysis.anchorFingers.some((a) => a.stringIndex === 5 && a.fret === 3)).toBe(true);
  });

  it('spells sharp keys cleanly (G# in E major / C#m)', () => {
    expect(pcToEnharmonic(8, 'E')).toBe('G#');
    expect(pcToEnharmonic(8, 'F')).toBe('Ab');
  });
});

describe('SM-2 Motor-Skill Spaced Repetition', () => {
  it('expands interval on high accuracy and resets on poor accuracy', () => {
    const t0 = 1_700_000_000_000;
    const r1 = reviewSm2Card(undefined, 'chord:Em', 'chord', 94, t0);
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);

    const r2 = reviewSm2Card(r1, 'chord:Em', 'chord', 92, t0 + 86400000);
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(3);

    const drop = reviewSm2Card(r2, 'chord:Em', 'chord', 40, t0 + 4 * 86400000);
    expect(drop.repetitions).toBe(0);
    expect(drop.intervalDays).toBeLessThan(1);
  });

  it('auto-promotes adaptive stage from Zero (1) to Stage 2 based on chord mastery', () => {
    const baseState = {
      settings: { ...APP_DEFAULTS, skillLevel: 'zero' as const, adaptiveSkill: true },
      cards: {},
      transitions: {},
      sessions: [],
      completedLessons: [],
      xp: 0,
      streakDays: 0,
      lastPracticeDate: null,
      dailyMinutesToday: 0,
      dailyDate: '2026-12-22',
      customSongs: [],
      calibratedNoiseFloor: 0.009,
    };
    expect(computeAdaptiveStage(baseState).stage).toBe(1);

    const progressed = {
      ...baseState,
      cards: {
        'chord:Em': reviewSm2Card(undefined, 'chord:Em', 'chord', 88),
        'chord:Am': reviewSm2Card(undefined, 'chord:Am', 'chord', 84),
        'chord:D': reviewSm2Card(undefined, 'chord:D', 'chord', 79),
      },
    };
    expect(computeAdaptiveStage(progressed).stage).toBe(2);
  });
});

describe('Easy Barre-Free Swaps', () => {
  it('swaps tough barre chords cleanly and detects their audio accurately', () => {
    expect(resolvePlayableChord('F', true).shortName).toBe('Fmaj7');
    expect(resolvePlayableChord('F', false).shortName).toBe('F');
    expect(resolvePlayableChord('Bm', true).shortName).toBe('Bm7');

    const sampleRate = 48000;
    for (const [id, swap] of Object.entries(EASY_CHORD_SWAPS)) {
      const freqs = swap.frets
        .map((fret, s) => (fret >= 0 ? midiToFreq(STANDARD_MIDI[s] + fret) : null))
        .filter((f): f is number => f !== null);
      const bassBuf = makeHarmonicBuffer(freqs, sampleRate, 8192, [1.0, 0.55, 0.30, 0.14]);
      const recognizer = new ChordRecognizer();
      const frame = recognizer.analyze(bassBuf.subarray(4096), sampleRate, {
        nowMs: 1000,
        bassBuffer: bassBuf,
        candidateChords: [swap, getChordById('G'), getChordById('C'), getChordById('Em')],
      });
      expect(frame.bestMatch?.chord.id).toBe(id);
    }
  });
});

describe('Song Library & Learning Path Integrity', () => {
  it('ships 30+ valid playable songs/riffs and every path node resolves cleanly', () => {
    expect(SONG_LIBRARY.length).toBeGreaterThanOrEqual(30);
    const validChordIds = new Set(CHORD_LIBRARY.map((c) => c.id));
    const songIds = new Set(SONG_LIBRARY.map((s) => s.id));

    for (const song of SONG_LIBRARY) {
      expect(song.bpm).toBeGreaterThanOrEqual(45);
      for (const cid of song.chordsUsed) {
        expect(validChordIds.has(cid)).toBe(true);
      }
      if (song.mode === 'chords') {
        expect((song.chordEvents ?? []).length).toBeGreaterThanOrEqual(4);
      } else {
        expect((song.tabEvents ?? []).length).toBeGreaterThanOrEqual(8);
      }
    }

    for (const node of ALL_PATH_NODES) {
      if (node.type === 'song' || node.type === 'tab') {
        expect(songIds.has(node.targetId!)).toBe(true);
      }
      if (node.type === 'chord') {
        expect(validChordIds.has(node.targetId!)).toBe(true);
      }
      if (node.type === 'transition') {
        expect(validChordIds.has(node.fromChord!)).toBe(true);
        expect(validChordIds.has(node.toChord!)).toBe(true);
      }
    }
  });
});
