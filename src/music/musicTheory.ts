import type {
  AnchorAnalysis,
  ChordDefinition,
  NoteName,
  ScaleDefinition,
  StrumPattern,
  TuningDefinition,
} from '../types';

export const NOTE_NAMES: NoteName[] = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

export function noteNameToPc(note: NoteName): number {
  return NOTE_NAMES.indexOf(note);
}

export const SHARP_NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

const SHARP_KEYS = new Set([
  'G', 'D', 'A', 'E', 'B', 'F#', 'C#',
  'Em', 'Bm', 'F#m', 'C#m',
  'E7', 'A7', 'B7', 'D7', 'G7', 'E5', 'A5', 'D5',
]);

export function pcToNoteName(pc: number): NoteName {
  return NOTE_NAMES[((pc % 12) + 12) % 12];
}

/**
 * Context-aware enharmonic note name (e.g., G# in E major / C#m, Bb in F / Dm).
 */
export function pcToEnharmonic(pc: number, keyHint?: string): string {
  const idx = ((pc % 12) + 12) % 12;
  if (keyHint && SHARP_KEYS.has(keyHint)) {
    return SHARP_NOTE_NAMES[idx];
  }
  return NOTE_NAMES[idx];
}

export function getEffectiveBaseMidis(
  tuningId: string,
  capoFret = 0,
  concertA4 = 440
): [number, number, number, number, number, number] {
  const tuning = getTuningById(tuningId, concertA4);
  return tuning.strings.map((s) => s.midi + Math.max(0, Math.min(11, capoFret))) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
}

/**
 * Computes actual sounding pitch classes & bass note for a chord under any tuning + capo!
 * Preserves the chord shape's identity (e.g. playing an Am shape with Capo 2 sounds Bm).
 */
export function getSoundingChord(
  chord: ChordDefinition,
  baseMidis: [number, number, number, number, number, number] = STANDARD_MIDI
): ChordDefinition {
  const pcs = new Set<number>();
  let lowestPc = chord.rootPc;
  let foundLow = false;
  for (let s = 0; s < 6; s++) {
    if (chord.frets[s] >= 0) {
      const pc = (baseMidis[s] + chord.frets[s]) % 12;
      pcs.add(pc);
      if (!foundLow) {
        lowestPc = pc;
        foundLow = true;
      }
    }
  }
  const capoDelta = baseMidis[0] - STANDARD_MIDI[0];
  const isUniformShift = baseMidis.every((m, idx) => m - STANDARD_MIDI[idx] === capoDelta);
  const rootPc = isUniformShift ? ((chord.rootPc + capoDelta) % 12 + 12) % 12 : lowestPc;
  return {
    ...chord,
    rootPc,
    pitchClasses: Array.from(pcs).sort((a, b) => a - b),
  };
}

export function midiToFreq(midi: number, concertA4 = 440): number {
  return concertA4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidiFloat(freq: number, concertA4 = 440): number {
  if (freq <= 0) return 0;
  return 69 + 12 * Math.log2(freq / concertA4);
}

export function midiToNoteInfo(midi: number): {
  noteName: NoteName;
  octave: number;
  fullNote: string;
  pitchClass: number;
} {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const noteName = NOTE_NAMES[pitchClass];
  return { noteName, octave, fullNote: `${noteName}${octave}`, pitchClass };
}

export function freqToCentsOff(freq: number, targetFreq: number): number {
  if (freq <= 0 || targetFreq <= 0) return 0;
  return 1200 * Math.log2(freq / targetFreq);
}

export function buildTuning(
  id: string,
  name: string,
  shortName: string,
  description: string,
  midis: [number, number, number, number, number, number],
  concertA4 = 440
): TuningDefinition {
  const strings = midis.map((midi, index) => {
    const info = midiToNoteInfo(midi);
    return {
      stringNumber: 6 - index,
      index,
      note: info.noteName,
      octave: info.octave,
      midi,
      freq: midiToFreq(midi, concertA4),
      label: `${6 - index} · ${info.noteName}`,
    };
  });
  return { id, name, shortName, description, strings };
}

export const TUNINGS: TuningDefinition[] = [
  buildTuning(
    'standard',
    'Standard (E A D G B E)',
    'Standard',
    '95% of songs and all beginner chords use this tuning.',
    [40, 45, 50, 55, 59, 64]
  ),
  buildTuning(
    'dropD',
    'Drop D (D A D G B E)',
    'Drop D',
    'Low E dropped a whole step for heavy one-finger power chords.',
    [38, 45, 50, 55, 59, 64]
  ),
  buildTuning(
    'halfStepDown',
    'Half-Step Down (Eb Ab Db Gb Bb Eb)',
    'Eb Std',
    'Warmer tension used in classic rock, blues, and easier singing.',
    [39, 44, 49, 54, 58, 63]
  ),
  buildTuning(
    'openG',
    'Open G (D G D G B D)',
    'Open G',
    'Strumming open plays a resonant G major chord — great for slide & blues.',
    [38, 43, 50, 55, 59, 62]
  ),
  buildTuning(
    'dadgad',
    'DADGAD',
    'DADGAD',
    'Dreamy modal Celtic & acoustic fingerstyle tuning.',
    [38, 45, 50, 55, 57, 62]
  ),
];

export function getTuningById(id: string, concertA4 = 440): TuningDefinition {
  const base = TUNINGS.find((t) => t.id === id) ?? TUNINGS[0];
  if (concertA4 === 440) return base;
  return buildTuning(
    base.id,
    base.name,
    base.shortName,
    base.description,
    base.strings.map((s) => s.midi) as [number, number, number, number, number, number],
    concertA4
  );
}

/** Standard tuning MIDI notes for strings 0..5 (low E to high e) */
export const STANDARD_MIDI: [number, number, number, number, number, number] = [
  40, 45, 50, 55, 59, 64,
];

function computePitchClasses(
  frets: [number, number, number, number, number, number],
  baseMidis = STANDARD_MIDI
): number[] {
  const pcs = new Set<number>();
  for (let i = 0; i < 6; i++) {
    if (frets[i] >= 0) {
      pcs.add((baseMidis[i] + frets[i]) % 12);
    }
  }
  return Array.from(pcs).sort((a, b) => a - b);
}

function makeChord(
  def: Omit<ChordDefinition, 'rootPc' | 'pitchClasses'>
): ChordDefinition {
  return {
    ...def,
    rootPc: noteNameToPc(def.root),
    pitchClasses: computePitchClasses(def.frets),
  };
}

export const CHORD_LIBRARY: ChordDefinition[] = [
  // Stage 1: First 10 Minutes & Essential Open Chords
  makeChord({
    id: 'Em',
    name: 'E Minor',
    shortName: 'Em',
    root: 'E',
    quality: 'minor',
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [0, 2, 3, 0, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 1,
    category: 'open',
    nickname: 'Easiest chord ever',
    tip: 'Use middle (2) and ring (3) fingers — this lets you flip into Am or E major in one tiny move.',
    commonMistake: 'Tilting fingers flat and muting the open G string below.',
  }),
  makeChord({
    id: 'Am',
    name: 'A Minor',
    shortName: 'Am',
    root: 'A',
    quality: 'minor',
    frets: [-1, 0, 2, 2, 1, 0],
    fingers: [0, 0, 2, 3, 1, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 1,
    category: 'open',
    nickname: 'Same shape as E, down 1 string',
    tip: 'Keep your index finger right behind fret 1 on the B string so it rings cleanly with minimal pressure.',
    commonMistake: 'Strumming the low E string — aim from the A string down (5 strings).',
  }),
  makeChord({
    id: 'E',
    name: 'E Major',
    shortName: 'E',
    root: 'E',
    quality: 'major',
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [0, 2, 3, 1, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 1,
    category: 'open',
    tip: 'All 6 strings ring! Curve your index finger sharply so the open B string stays crisp.',
    commonMistake: 'Letting the fleshy pad of finger 1 graze the open B string.',
  }),
  makeChord({
    id: 'A',
    name: 'A Major',
    shortName: 'A',
    root: 'A',
    quality: 'major',
    frets: [-1, 0, 2, 2, 2, 0],
    fingers: [0, 0, 2, 1, 3, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 1,
    category: 'open',
    tip: 'Cluster fingers with 1 tucked slightly behind 2 & 3 (or 2-3-4) so everything fits inside fret 2.',
    commonMistake: 'Squeezing out the high e string with finger 3.',
  }),
  makeChord({
    id: 'D',
    name: 'D Major',
    shortName: 'D',
    root: 'D',
    quality: 'major',
    frets: [-1, -1, 0, 2, 3, 2],
    fingers: [0, 0, 0, 1, 3, 2],
    baseFret: 1,
    difficulty: 1,
    stage: 1,
    category: 'open',
    tip: 'Form a tight triangle on the top 3 strings. Strum only the top 4 strings (D, G, B, e).',
    commonMistake: 'Accidentally hitting the low E or A string, which muddies the chord.',
  }),
  // Stage 2: Full Open Chord Palette
  makeChord({
    id: 'G',
    name: 'G Major',
    shortName: 'G',
    root: 'G',
    quality: 'major',
    frets: [3, 2, 0, 0, 3, 3],
    fingers: [2, 1, 0, 0, 3, 4],
    baseFret: 1,
    difficulty: 2,
    stage: 2,
    category: 'open',
    tip: 'Keep ring (3) & pinky (4) anchored on fret 3 (B & e strings) — this fuller rock G locks right into D, Em7, and Cadd9!',
    commonMistake: 'Letting the bottom of finger 1 lightly mute the open D string.',
  }),
  makeChord({
    id: 'C',
    name: 'C Major',
    shortName: 'C',
    root: 'C',
    quality: 'major',
    frets: [-1, 3, 2, 0, 1, 0],
    fingers: [0, 3, 2, 0, 1, 0],
    baseFret: 1,
    difficulty: 2,
    stage: 2,
    category: 'open',
    tip: 'Keep your thumb behind the neck (not wrapped high) to unlock the stretch to fret 3.',
    commonMistake: 'Muting the open G string with finger 2 or the high e string with finger 1.',
  }),
  makeChord({
    id: 'Dm',
    name: 'D Minor',
    shortName: 'Dm',
    root: 'D',
    quality: 'minor',
    frets: [-1, -1, 0, 2, 3, 1],
    fingers: [0, 0, 0, 2, 3, 1],
    baseFret: 1,
    difficulty: 2,
    stage: 2,
    category: 'open',
    tip: 'Move the D major top finger down one fret to F. Strum strings 4–1 only.',
    commonMistake: 'Reaching too far with finger 3 and pulling the string slightly sharp.',
  }),
  makeChord({
    id: 'Em7',
    name: 'E Minor 7',
    shortName: 'Em7',
    root: 'E',
    quality: 'm7',
    frets: [0, 2, 0, 0, 0, 0],
    fingers: [0, 2, 0, 0, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 2,
    category: 'seventh',
    nickname: 'One-finger magic',
    tip: 'Just lift your ring finger off Em! Gorgeous airy sound for pop ballads.',
    commonMistake: 'Playing too softly — let all 6 strings bloom together.',
  }),
  makeChord({
    id: 'Am7',
    name: 'A Minor 7',
    shortName: 'Am7',
    root: 'A',
    quality: 'm7',
    frets: [-1, 0, 2, 0, 1, 0],
    fingers: [0, 0, 2, 0, 1, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 2,
    category: 'seventh',
    tip: 'Am without the ring finger. Instant neo-soul warmth.',
    commonMistake: 'Muting the open G string underneath middle finger 2.',
  }),
  makeChord({
    id: 'Cadd9',
    name: 'C Add 9',
    shortName: 'Cadd9',
    root: 'C',
    quality: 'add9',
    frets: [-1, 3, 2, 0, 3, 3],
    fingers: [0, 2, 1, 0, 3, 4],
    baseFret: 1,
    difficulty: 2,
    stage: 2,
    category: 'suspended',
    nickname: 'Best partner for G',
    tip: 'Leave ring & pinky glued to fret 3 (B & e strings) and drop fingers 1 & 2 down one string from G!',
    commonMistake: 'Strumming the low E string — stay on strings 5 to 1.',
  }),
  makeChord({
    id: 'Dsus4',
    name: 'D Sus 4',
    shortName: 'Dsus4',
    root: 'D',
    quality: 'sus4',
    frets: [-1, -1, 0, 2, 3, 3],
    fingers: [0, 0, 0, 1, 3, 4],
    baseFret: 1,
    difficulty: 1,
    stage: 2,
    category: 'suspended',
    tip: 'Add your pinky directly under your ring finger on the high e string. Resolves beautifully to D.',
    commonMistake: 'Lifting finger 2 when placing the pinky down.',
  }),
  makeChord({
    id: 'Dsus2',
    name: 'D Sus 2',
    shortName: 'Dsus2',
    root: 'D',
    quality: 'sus2',
    frets: [-1, -1, 0, 2, 3, 0],
    fingers: [0, 0, 0, 1, 3, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 2,
    category: 'suspended',
    tip: 'Just lift finger 2 from D major so the high e string rings bright and open.',
    commonMistake: 'Grazing the open high e string with the palm or ring finger.',
  }),
  makeChord({
    id: 'Asus2',
    name: 'A Sus 2',
    shortName: 'Asus2',
    root: 'A',
    quality: 'sus2',
    frets: [-1, 0, 2, 2, 0, 0],
    fingers: [0, 0, 1, 2, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 2,
    category: 'suspended',
    tip: 'Super lush open sound — great substitute for A in modern acoustic songs.',
    commonMistake: 'Touching the open B string with your middle finger.',
  }),
  makeChord({
    id: 'Asus4',
    name: 'A Sus 4',
    shortName: 'Asus4',
    root: 'A',
    quality: 'sus4',
    frets: [-1, 0, 2, 2, 3, 0],
    fingers: [0, 0, 1, 2, 4, 0],
    baseFret: 1,
    difficulty: 2,
    stage: 2,
    category: 'suspended',
    tip: 'Use pinky on B fret 3 while keeping 1 & 2 planted in fret 2.',
    commonMistake: 'Over-gripping the neck with your thumb.',
  }),
  // Stage 3: Dominant 7ths, Maj7, and F Easy
  makeChord({
    id: 'G7',
    name: 'G7',
    shortName: 'G7',
    root: 'G',
    quality: '7',
    frets: [3, 2, 0, 0, 0, 1],
    fingers: [3, 2, 0, 0, 0, 1],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'seventh',
    tip: 'Think of stretching a C shape outward by one string on each side!',
    commonMistake: 'Reaching the stretch too slowly — move fingers 3 and 2 together.',
  }),
  makeChord({
    id: 'C7',
    name: 'C7',
    shortName: 'C7',
    root: 'C',
    quality: '7',
    frets: [-1, 3, 2, 3, 1, 0],
    fingers: [0, 3, 2, 4, 1, 0],
    baseFret: 1,
    difficulty: 3,
    stage: 3,
    category: 'seventh',
    tip: 'Start with a normal C chord and tuck your pinky onto G string fret 3.',
    commonMistake: 'Pinky pulling the G string flat or muting the B string.',
  }),
  makeChord({
    id: 'D7',
    name: 'D7',
    shortName: 'D7',
    root: 'D',
    quality: '7',
    frets: [-1, -1, 0, 2, 1, 2],
    fingers: [0, 0, 0, 2, 1, 3],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'seventh',
    tip: 'A flipped D triangle! Great for blues, folk, and rock n roll turnarounds.',
    commonMistake: 'Strumming strings 5 and 6 — keep aim tight on strings 4–1.',
  }),
  makeChord({
    id: 'A7',
    name: 'A7',
    shortName: 'A7',
    root: 'A',
    quality: '7',
    frets: [-1, 0, 2, 0, 2, 0],
    fingers: [0, 0, 2, 0, 3, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 3,
    category: 'seventh',
    tip: 'Essential 12-bar blues anchor. Leave open G sparkling between fingers 2 and 3.',
    commonMistake: 'Accidental contact between finger 2 and the open G string.',
  }),
  makeChord({
    id: 'E7',
    name: 'E7',
    shortName: 'E7',
    root: 'E',
    quality: '7',
    frets: [0, 2, 0, 1, 0, 0],
    fingers: [0, 2, 0, 1, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 3,
    category: 'seventh',
    tip: 'Just lift your ring finger off E major! Classic blues bite.',
    commonMistake: 'Forgetting to let the open D string ring loud.',
  }),
  makeChord({
    id: 'B7',
    name: 'B7',
    shortName: 'B7',
    root: 'B',
    quality: '7',
    frets: [-1, 2, 1, 2, 0, 2],
    fingers: [0, 2, 1, 3, 0, 4],
    baseFret: 1,
    difficulty: 3,
    stage: 3,
    category: 'seventh',
    tip: 'Plant middle finger on A fret 2 first, then frame D fret 1, G fret 2, and pinky on e fret 2.',
    commonMistake: 'Pinky collapsing and muting the open B string.',
  }),
  makeChord({
    id: 'Fmaj7',
    name: 'F Major 7',
    shortName: 'Fmaj7',
    root: 'F',
    quality: 'maj7',
    frets: [-1, -1, 3, 2, 1, 0],
    fingers: [0, 0, 3, 2, 1, 0],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'seventh',
    nickname: 'Easy F alternative',
    tip: 'The diagonal staircase! Gives you that dreamy F sound while building strength for full F barre.',
    commonMistake: 'Hitting the open low E or A strings.',
  }),
  makeChord({
    id: 'Cmaj7',
    name: 'C Major 7',
    shortName: 'Cmaj7',
    root: 'C',
    quality: 'maj7',
    frets: [-1, 3, 2, 0, 0, 0],
    fingers: [0, 3, 2, 0, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 3,
    category: 'seventh',
    tip: 'Lift index finger off C major. Lush, jazz-tinged warmth.',
    commonMistake: 'Playing low E — keep bass on C (A string fret 3).',
  }),
  // Stage 4: Barre & Power Chords
  makeChord({
    id: 'F',
    name: 'F Major (Barre)',
    shortName: 'F',
    root: 'F',
    quality: 'major',
    frets: [1, 3, 3, 2, 1, 1],
    fingers: [1, 3, 4, 2, 1, 1],
    barres: [{ fret: 1, fromString: 0, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 4,
    stage: 4,
    category: 'barre',
    tip: 'Roll your index finger slightly onto its bony outer edge & pull your elbow lightly toward your ribs instead of crushing with the thumb!',
    commonMistake: 'Pressing flat with the soft middle pad — that buzzes strings G, B, or e.',
  }),
  makeChord({
    id: 'Bm',
    name: 'B Minor (Barre)',
    shortName: 'Bm',
    root: 'B',
    quality: 'minor',
    frets: [-1, 2, 4, 4, 3, 2],
    fingers: [0, 1, 3, 4, 2, 1],
    barres: [{ fret: 2, fromString: 1, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 4,
    stage: 4,
    category: 'barre',
    tip: 'Your index only needs to press A string fret 2 and high e fret 2 cleanly — the other fingers handle the middle strings!',
    commonMistake: 'Strumming the low E string or squeezing the middle of the barre unnecessarily.',
  }),
  makeChord({
    id: 'F#m',
    name: 'F# Minor',
    shortName: 'F#m',
    root: 'F#',
    quality: 'minor',
    frets: [2, 4, 4, 2, 2, 2],
    fingers: [1, 3, 4, 1, 1, 1],
    barres: [{ fret: 2, fromString: 0, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 4,
    stage: 4,
    category: 'barre',
    tip: 'Use your middle finger stacked gently on top of your index for extra effortless leverage on fret 2!',
    commonMistake: 'Sitting the barre finger too far behind the fret wire.',
  }),
  makeChord({
    id: 'B',
    name: 'B Major',
    shortName: 'B',
    root: 'B',
    quality: 'major',
    frets: [-1, 2, 4, 4, 4, 2],
    fingers: [0, 1, 3, 3, 3, 1],
    barres: [{ fret: 2, fromString: 1, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 5,
    stage: 4,
    category: 'barre',
    tip: 'You can mini-barre D, G, B fret 4 with ring finger (and skip high e if needed) while index hits A fret 2.',
    commonMistake: 'Deadening the high e string when flattening the ring finger.',
  }),
  makeChord({
    id: 'E5',
    name: 'E5 Power Chord',
    shortName: 'E5',
    root: 'E',
    quality: '5',
    frets: [0, 2, 2, -1, -1, -1],
    fingers: [0, 1, 1, 0, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 4,
    category: 'power',
    tip: 'Attack only the lowest 2 or 3 strings with palm muting for classic rock crunch.',
    commonMistake: 'Letting treble strings ring open.',
  }),
  makeChord({
    id: 'A5',
    name: 'A5 Power Chord',
    shortName: 'A5',
    root: 'A',
    quality: '5',
    frets: [-1, 0, 2, 2, -1, -1],
    fingers: [0, 0, 1, 2, 0, 0],
    baseFret: 1,
    difficulty: 1,
    stage: 4,
    category: 'power',
    tip: 'Mute the low E lightly with your thumb or pick edge so only A-D-G bark.',
    commonMistake: 'Strumming into open B and e strings.',
  }),
  makeChord({
    id: 'G5',
    name: 'G5 Power Chord',
    shortName: 'G5',
    root: 'G',
    quality: '5',
    frets: [3, 5, 5, -1, -1, -1],
    fingers: [1, 3, 4, 0, 0, 0],
    baseFret: 3,
    difficulty: 2,
    stage: 4,
    category: 'power',
    tip: 'Movable rock shape! Slide this exact pattern anywhere along the low E string.',
    commonMistake: 'Collapsing fingers 3/4 onto the treble strings instead of gently muting them with finger 1.',
  }),
  makeChord({
    id: 'D5',
    name: 'D5 Power Chord',
    shortName: 'D5',
    root: 'D',
    quality: '5',
    frets: [-1, 5, 7, 7, -1, -1],
    fingers: [0, 1, 3, 4, 0, 0],
    baseFret: 5,
    difficulty: 2,
    stage: 4,
    category: 'power',
    tip: 'Use the tip of finger 1 to lightly touch and silence the low E string.',
    commonMistake: 'Accidentally fretting low E at fret 5.',
  }),
  makeChord({
    id: 'Bb',
    name: 'Bb Major',
    shortName: 'Bb',
    root: 'Bb',
    quality: 'major',
    frets: [-1, 1, 3, 3, 3, 1],
    fingers: [0, 1, 3, 3, 3, 1],
    barres: [{ fret: 1, fromString: 1, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 5,
    stage: 5,
    category: 'barre',
    tip: 'Move the A-shape barre up 1 fret. Start by mastering strings 5-4-3-2 cleanly.',
    commonMistake: 'Applying too much wrist tension in fret 1.',
  }),
  makeChord({
    id: 'Fm',
    name: 'F Minor',
    shortName: 'Fm',
    root: 'F',
    quality: 'minor',
    frets: [1, 3, 3, 1, 1, 1],
    fingers: [1, 3, 4, 1, 1, 1],
    barres: [{ fret: 1, fromString: 0, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 4,
    stage: 5,
    category: 'barre',
    tip: 'E-minor shape slid to fret 1 with full barre — stack finger 2 on top of finger 1 for effortless leverage!',
    commonMistake: 'Bending the index knuckle outward.',
  }),
  makeChord({
    id: 'C#m',
    name: 'C# Minor',
    shortName: 'C#m',
    root: 'C#',
    quality: 'minor',
    frets: [-1, 4, 6, 6, 5, 4],
    fingers: [0, 1, 3, 4, 2, 1],
    barres: [{ fret: 4, fromString: 1, toString: 5, finger: 1 }],
    baseFret: 4,
    difficulty: 4,
    stage: 5,
    category: 'barre',
    tip: 'Same shape as Bm, just slid up two frets to fret 4 — lower string tension makes it easier than Bm!',
    commonMistake: 'Forgetting to stop strumming before the low E string.',
  }),
];

export const CHORD_MAP: Record<string, ChordDefinition> = Object.fromEntries(
  CHORD_LIBRARY.map((c) => [c.id, c])
);

/**
 * Barre-free acoustic substitutions ("Easy Swaps") for tough barre chords.
 * Swaps diagram, synth playback, AND live mic detection together so beginners
 * can play full songs smoothly before building barre finger strength.
 */
export const EASY_CHORD_SWAPS: Record<string, ChordDefinition> = {
  F: makeChord({
    id: 'F',
    name: 'F Major (Easy Fmaj7)',
    shortName: 'Fmaj7',
    root: 'F',
    quality: 'maj7',
    frets: [-1, -1, 3, 2, 1, 0],
    fingers: [0, 0, 3, 2, 1, 0],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'open',
    nickname: 'Easy barre-free swap for F',
    tip: 'Diagonal staircase (3-2-1) on strings D–G–B with open high e. Strum top 4 strings only!',
    commonMistake: 'Accidentally hitting the low E or A string.',
  }),
  Bm: makeChord({
    id: 'Bm',
    name: 'B Minor (Easy Bm7)',
    shortName: 'Bm7',
    root: 'B',
    quality: 'm7',
    frets: [-1, 2, 0, 2, 0, 2],
    fingers: [0, 1, 0, 2, 0, 3],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'open',
    nickname: 'Easy barre-free swap for Bm',
    tip: 'Zero barre! Triangle on fret 2 across A, G, and high e strings — let open D and B sparkle.',
    commonMistake: 'Strumming the low E string — aim from the A string down.',
  }),
  B: makeChord({
    id: 'B',
    name: 'B Major (Easy B7)',
    shortName: 'B7',
    root: 'B',
    quality: '7',
    frets: [-1, 2, 1, 2, 0, 2],
    fingers: [0, 2, 1, 3, 0, 4],
    baseFret: 1,
    difficulty: 3,
    stage: 3,
    category: 'seventh',
    nickname: 'Easy barre-free swap for B',
    tip: 'Classic open B7 shape gives bright acoustic harmony with zero barre strain.',
    commonMistake: 'Pinky collapsing and muting the open B string.',
  }),
  'F#m': makeChord({
    id: 'F#m',
    name: 'F# Minor (Easy Mini)',
    shortName: 'F#m*',
    root: 'F#',
    quality: 'minor',
    frets: [-1, -1, 4, 2, 2, 2],
    fingers: [0, 0, 3, 1, 1, 1],
    barres: [{ fret: 2, fromString: 3, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'open',
    nickname: '3-string mini swap for F#m',
    tip: 'Just cover the thin 3 strings on fret 2 instead of all 6 — way gentler on your hand!',
    commonMistake: 'Strumming low E or A string.',
  }),
  Bb: makeChord({
    id: 'Bb',
    name: 'Bb Major (Easy Mini)',
    shortName: 'Bb*',
    root: 'Bb',
    quality: 'major',
    frets: [-1, -1, 3, 3, 3, 1],
    fingers: [0, 0, 2, 3, 4, 1],
    baseFret: 1,
    difficulty: 3,
    stage: 3,
    category: 'open',
    nickname: 'No-barre top-4 swap for Bb',
    tip: 'Play just the top 4 strings — crisp acoustic Bb without spanning the A string barre.',
    commonMistake: 'Hitting the open low E or A strings.',
  }),
  Fm: makeChord({
    id: 'Fm',
    name: 'F Minor (Easy Mini)',
    shortName: 'Fm*',
    root: 'F',
    quality: 'minor',
    frets: [-1, -1, 3, 1, 1, 1],
    fingers: [0, 0, 3, 1, 1, 1],
    barres: [{ fret: 1, fromString: 3, toString: 5, finger: 1 }],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'open',
    nickname: '3-string mini swap for Fm',
    tip: 'Tiny 1st-fret cover on strings G–B–e plus ring finger on D fret 3.',
    commonMistake: 'Strumming low E or A strings.',
  }),
  'C#m': makeChord({
    id: 'C#m',
    name: 'C# Minor (Easy C#m7)',
    shortName: 'C#m7',
    root: 'C#',
    quality: 'm7',
    frets: [-1, 4, 2, 4, 0, 0],
    fingers: [0, 3, 1, 4, 0, 0],
    baseFret: 1,
    difficulty: 2,
    stage: 3,
    category: 'open',
    nickname: 'Lush open swap for C#m',
    tip: 'Zero barre! Let the top B and high e strings ring open for a big acoustic sound.',
    commonMistake: 'Hitting the low E string.',
  }),
};

export function hasEasySwap(chordId: string): boolean {
  return Boolean(EASY_CHORD_SWAPS[chordId]);
}

export function resolvePlayableChord(chordId: string, useEasySwaps: boolean): ChordDefinition {
  if (useEasySwaps && EASY_CHORD_SWAPS[chordId]) {
    return EASY_CHORD_SWAPS[chordId];
  }
  return getChordById(chordId);
}

export function getChordById(id: string): ChordDefinition {
  return CHORD_MAP[id] ?? CHORD_LIBRARY[0];
}

/**
 * Finds anchor fingers (identical string + fret + finger) and sliding fingers
 * (same string + finger, moving frets) between two chords.
 */
export function analyzeChordTransition(
  from: ChordDefinition,
  to: ChordDefinition
): AnchorAnalysis {
  const anchorFingers: AnchorAnalysis['anchorFingers'] = [];
  const slidingFingers: AnchorAnalysis['slidingFingers'] = [];

  for (let s = 0; s < 6; s++) {
    const f1 = from.frets[s];
    const f2 = to.frets[s];
    const fin1 = from.fingers[s];
    const fin2 = to.fingers[s];

    if (f1 > 0 && f2 > 0 && f1 === f2 && fin1 > 0 && fin1 === fin2) {
      anchorFingers.push({
        stringIndex: s,
        fret: f1,
        finger: fin1,
        noteName: pcToNoteName(STANDARD_MIDI[s] + f1),
      });
    } else if (f1 > 0 && f2 > 0 && f1 !== f2 && fin1 > 0 && fin1 === fin2) {
      slidingFingers.push({
        stringIndex: s,
        fromFret: f1,
        toFret: f2,
        finger: fin1,
      });
    }
  }

  const stringLabel = (idx: number) => ['Low E', 'A', 'D', 'G', 'B', 'High e'][idx];
  let keepPositionNote = 'No fixed anchor — lift gently as one compact shape.';
  let coachingTip = `Visualize ${to.shortName}'s shape in mid-air before touching the strings. Move all fingers together, not one at a time.`;

  if (anchorFingers.length > 0) {
    const first = anchorFingers[0];
    keepPositionNote = `Glue finger ${first.finger} on ${stringLabel(first.stringIndex)} fret ${first.fret}${
      anchorFingers.length > 1
        ? ` (+${anchorFingers.length - 1} more anchor${anchorFingers.length > 2 ? 's' : ''})`
        : ''
    }.`;
    coachingTip = `Keep your anchor finger${anchorFingers.length > 1 ? 's' : ''} planted while pivoting the remaining fingers smoothly to ${to.shortName}.`;
  } else if (slidingFingers.length > 0) {
    const s = slidingFingers[0];
    keepPositionNote = `Slide finger ${s.finger} along the ${stringLabel(s.stringIndex)} string (fret ${s.fromFret} → ${s.toFret}).`;
    coachingTip = `Use the ${stringLabel(s.stringIndex)} string as a rail so your hand lands dead-on ${to.shortName} without looking.`;
  }

  return { anchorFingers, slidingFingers, keepPositionNote, coachingTip };
}

export const STRUM_PATTERNS: StrumPattern[] = [
  {
    id: 'quarters',
    name: 'All Downstrokes',
    steps: ['D', '-', 'D', '-', 'D', '-', 'D', '-'],
    beatsPerBar: 4,
    label: '1 · 2 · 3 · 4',
    tip: 'Count aloud evenly. Let your wrist stay loose like shaking water off your hand.',
  },
  {
    id: 'folk',
    name: 'Campfire Strum',
    steps: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    beatsPerBar: 4,
    label: 'D  D-U  -U D-U',
    tip: 'The #1 acoustic pattern in pop/folk history. Keep your arm moving down-up nonstop on every beat!',
  },
  {
    id: 'pop',
    name: 'Steady Pop 8ths',
    steps: ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U'],
    beatsPerBar: 4,
    label: '1 & 2 & 3 & 4 &',
    tip: 'Accent beats 2 and 4 slightly louder for an instant band groove.',
  },
  {
    id: 'rock',
    name: 'Driving Rock',
    steps: ['D', '-', 'D', '-', 'D', 'U', 'D', 'U'],
    beatsPerBar: 4,
    label: 'D  D  D-U D-U',
    tip: 'Lean slightly into beat 1 and beat 3 to create forward momentum.',
  },
  {
    id: 'waltz',
    name: 'Warm 3/4 Waltz',
    steps: ['D', '-', 'D', 'U', 'D', 'U'],
    beatsPerBar: 3,
    label: '1 · 2& · 3&',
    tip: 'Stress the bass string on beat 1, then gently brush the top strings on beats 2 & 3.',
  },
  {
    id: 'ballad68',
    name: 'Slow 6/8 Sway',
    steps: ['D', '-', 'U', 'D', '-', 'U'],
    beatsPerBar: 6,
    label: '1 2 3 · 4 5 6',
    tip: 'Feel two big rolling waves per bar: ONE-two-three, FOUR-five-six.',
  },
];

export function getStrumPatternById(id?: string): StrumPattern {
  return STRUM_PATTERNS.find((p) => p.id === id) ?? STRUM_PATTERNS[1];
}

export const SCALES: ScaleDefinition[] = [
  {
    id: 'minor_pentatonic',
    name: 'Minor Pentatonic (Box 1)',
    shortName: 'Min Pent',
    intervals: [0, 3, 5, 7, 10],
    mood: 'Soulful, rock, blues',
    useFor: 'Soloing over minor chords, blues, and classic rock riffs.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 1 },
      { stringIndex: 0, offset: 3, finger: 4 },
      { stringIndex: 1, offset: 0, finger: 1 },
      { stringIndex: 1, offset: 2, finger: 3 },
      { stringIndex: 2, offset: 0, finger: 1 },
      { stringIndex: 2, offset: 2, finger: 3 },
      { stringIndex: 3, offset: 0, finger: 1 },
      { stringIndex: 3, offset: 2, finger: 3 },
      { stringIndex: 4, offset: 0, finger: 1 },
      { stringIndex: 4, offset: 3, finger: 4 },
      { stringIndex: 5, offset: 0, finger: 1 },
      { stringIndex: 5, offset: 3, finger: 4 },
    ],
  },
  {
    id: 'blues',
    name: 'Minor Blues Scale',
    shortName: 'Blues',
    intervals: [0, 3, 5, 6, 7, 10],
    mood: 'Gritty, expressive, classic',
    useFor: 'Adding the signature blue note tension in blues & rock solos.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 1 },
      { stringIndex: 0, offset: 3, finger: 4 },
      { stringIndex: 1, offset: 0, finger: 1 },
      { stringIndex: 1, offset: 1, finger: 2 },
      { stringIndex: 1, offset: 2, finger: 3 },
      { stringIndex: 2, offset: 0, finger: 1 },
      { stringIndex: 2, offset: 2, finger: 3 },
      { stringIndex: 3, offset: 0, finger: 1 },
      { stringIndex: 3, offset: 2, finger: 3 },
      { stringIndex: 3, offset: 3, finger: 4 },
      { stringIndex: 4, offset: 0, finger: 1 },
      { stringIndex: 4, offset: 3, finger: 4 },
      { stringIndex: 5, offset: 0, finger: 1 },
      { stringIndex: 5, offset: 3, finger: 4 },
    ],
  },
  {
    id: 'major_pentatonic',
    name: 'Major Pentatonic',
    shortName: 'Maj Pent',
    intervals: [0, 2, 4, 7, 9],
    mood: 'Bright, uplifting, melodic',
    useFor: 'Country, pop hooks, and sunny major-key solos.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 2 },
      { stringIndex: 0, offset: 2, finger: 4 },
      { stringIndex: 1, offset: -1, finger: 1 },
      { stringIndex: 1, offset: 2, finger: 4 },
      { stringIndex: 2, offset: -1, finger: 1 },
      { stringIndex: 2, offset: 2, finger: 4 },
      { stringIndex: 3, offset: -1, finger: 1 },
      { stringIndex: 3, offset: 1, finger: 3 },
      { stringIndex: 4, offset: 0, finger: 2 },
      { stringIndex: 4, offset: 2, finger: 4 },
      { stringIndex: 5, offset: 0, finger: 2 },
      { stringIndex: 5, offset: 2, finger: 4 },
    ],
  },
  {
    id: 'major',
    name: 'Major Scale (Ionian)',
    shortName: 'Major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: 'Happy, complete, classic',
    useFor: 'Understanding ALL music theory, intervals, and chord building.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 2 },
      { stringIndex: 0, offset: 2, finger: 4 },
      { stringIndex: 1, offset: -1, finger: 1 },
      { stringIndex: 1, offset: 0, finger: 2 },
      { stringIndex: 1, offset: 2, finger: 4 },
      { stringIndex: 2, offset: -1, finger: 1 },
      { stringIndex: 2, offset: 1, finger: 3 },
      { stringIndex: 2, offset: 2, finger: 4 },
      { stringIndex: 3, offset: -1, finger: 1 },
      { stringIndex: 3, offset: 1, finger: 3 },
      { stringIndex: 3, offset: 2, finger: 4 },
      { stringIndex: 4, offset: 0, finger: 2 },
      { stringIndex: 4, offset: 2, finger: 4 },
      { stringIndex: 5, offset: -1, finger: 1 },
      { stringIndex: 5, offset: 0, finger: 2 },
    ],
  },
  {
    id: 'natural_minor',
    name: 'Natural Minor (Aeolian)',
    shortName: 'Nat Minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    mood: 'Emotional, cinematic, dark',
    useFor: 'Ballads, indie, metal, and expressive minor storytelling.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 1 },
      { stringIndex: 0, offset: 2, finger: 3 },
      { stringIndex: 0, offset: 3, finger: 4 },
      { stringIndex: 1, offset: 0, finger: 1 },
      { stringIndex: 1, offset: 2, finger: 3 },
      { stringIndex: 1, offset: 3, finger: 4 },
      { stringIndex: 2, offset: 0, finger: 1 },
      { stringIndex: 2, offset: 2, finger: 3 },
      { stringIndex: 3, offset: -1, finger: 1 },
      { stringIndex: 3, offset: 0, finger: 2 },
      { stringIndex: 3, offset: 2, finger: 4 },
      { stringIndex: 4, offset: 0, finger: 1 },
      { stringIndex: 4, offset: 1, finger: 2 },
      { stringIndex: 4, offset: 3, finger: 4 },
      { stringIndex: 5, offset: 0, finger: 1 },
      { stringIndex: 5, offset: 2, finger: 3 },
      { stringIndex: 5, offset: 3, finger: 4 },
    ],
  },
  {
    id: 'dorian',
    name: 'Dorian Mode',
    shortName: 'Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: 'Jazzy, funky, hopeful minor',
    useFor: 'Funk grooves, Santana-style rock, and sophisticated jams.',
    patternOffsets: [
      { stringIndex: 0, offset: 0, finger: 1 },
      { stringIndex: 0, offset: 2, finger: 3 },
      { stringIndex: 0, offset: 3, finger: 4 },
      { stringIndex: 1, offset: 0, finger: 1 },
      { stringIndex: 1, offset: 2, finger: 3 },
      { stringIndex: 1, offset: 4, finger: 4 },
      { stringIndex: 2, offset: 0, finger: 1 },
      { stringIndex: 2, offset: 2, finger: 3 },
      { stringIndex: 3, offset: -1, finger: 1 },
      { stringIndex: 3, offset: 0, finger: 2 },
      { stringIndex: 3, offset: 2, finger: 4 },
      { stringIndex: 4, offset: 0, finger: 1 },
      { stringIndex: 4, offset: 2, finger: 3 },
      { stringIndex: 4, offset: 3, finger: 4 },
      { stringIndex: 5, offset: 0, finger: 1 },
      { stringIndex: 5, offset: 2, finger: 3 },
      { stringIndex: 5, offset: 3, finger: 4 },
    ],
  },
];

export const EAR_INTERVALS = [
  { semitones: 0, name: 'Unison', hint: 'Same exact note' },
  { semitones: 2, name: 'Major 2nd', hint: 'Happy Birthday (start)' },
  { semitones: 3, name: 'Minor 3rd', hint: 'Smoke on the Water / Greensleeves' },
  { semitones: 4, name: 'Major 3rd', hint: 'Oh When the Saints' },
  { semitones: 5, name: 'Perfect 4th', hint: 'Amazing Grace / Here Comes the Bride' },
  { semitones: 7, name: 'Perfect 5th', hint: 'Power chord / Star Wars' },
  { semitones: 12, name: 'Octave', hint: 'Somewhere Over the Rainbow' },
];

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}
