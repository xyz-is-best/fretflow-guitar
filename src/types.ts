export type NoteName =
  | 'C'
  | 'C#'
  | 'D'
  | 'Eb'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'Ab'
  | 'A'
  | 'Bb'
  | 'B';

export type NavTab = 'today' | 'tuner' | 'chords' | 'play' | 'lab' | 'progress';

export type ChordQuality =
  | 'major'
  | 'minor'
  | '7'
  | 'maj7'
  | 'm7'
  | 'sus2'
  | 'sus4'
  | 'add9'
  | '5'
  | 'dim';

export interface BarreDefinition {
  fret: number;
  fromString: number; // 0 = low E, 5 = high e
  toString: number;
  finger: number;
}

export interface ChordDefinition {
  id: string;
  name: string;
  shortName: string;
  root: NoteName;
  rootPc: number; // 0-11 (C=0)
  quality: ChordQuality;
  /** 6 elements from low E (index 0) to high e (index 5). -1 = muted, 0 = open, >0 = fret */
  frets: [number, number, number, number, number, number];
  /** 0 = muted/open, 1=index, 2=middle, 3=ring, 4=pinky */
  fingers: [number, number, number, number, number, number];
  barres?: BarreDefinition[];
  baseFret: number;
  /** Pitch classes (0-11) belonging to this chord */
  pitchClasses: number[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  stage: number;
  category: 'open' | 'seventh' | 'suspended' | 'barre' | 'power';
  tip: string;
  commonMistake: string;
  /** Helpful mnemonic or nickname */
  nickname?: string;
}

export interface TuningString {
  stringNumber: number; // 6 (low E) down to 1 (high e)
  index: number; // 0 (low E) to 5 (high e)
  note: NoteName;
  octave: number;
  midi: number;
  freq: number;
  label: string;
}

export interface TuningDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  strings: TuningString[];
}

export interface PitchDetectionResult {
  frequency: number;
  noteName: NoteName;
  octave: number;
  fullNote: string; // e.g. "E2"
  midi: number;
  pitchClass: number;
  cents: number; // -50 to +50
  clarity: number; // 0 to 1
  rms: number;
}

export interface ChordNoteStatus {
  pc: number;
  noteName: NoteName;
  energy: number; // 0 to 1 normalized
  status: 'strong' | 'weak' | 'missing';
}

export interface ChordMatch {
  chord: ChordDefinition;
  score: number; // 0 to 100
  confidence: number; // 0 to 1
  noteStatuses: ChordNoteStatus[];
  intrusiveNotes: NoteName[];
  diagnosticHint: string;
}

export interface ChordDetectionFrame {
  chroma: number[]; // 12-bin normalized energy (C..B)
  bassPc: number; // strongest low-register pitch class (-1 if silent)
  bassEnergyByPc: number[]; // 12-bin low-register energy
  bestMatch: ChordMatch | null;
  topMatches: ChordMatch[];
  rms: number;
  onsetDetected: boolean;
  onsetStrength: number;
}

export interface AnchorAnalysis {
  anchorFingers: Array<{
    stringIndex: number;
    fret: number;
    finger: number;
    noteName: NoteName;
  }>;
  slidingFingers: Array<{
    stringIndex: number;
    fromFret: number;
    toFret: number;
    finger: number;
  }>;
  keepPositionNote: string;
  coachingTip: string;
}

export interface StrumPattern {
  id: string;
  name: string;
  /** 8 eighth-note steps (1 & 2 & 3 & 4 &) or 12 for 6/8 */
  steps: Array<'D' | 'U' | 'x' | '-'>;
  beatsPerBar: number;
  label: string;
  tip: string;
}

export interface SongChordEvent {
  bar: number;
  beat: number; // 0-indexed beat within bar
  durationBeats: number;
  chordId: string;
  cue?: string;
}

export interface TabNoteEvent {
  bar: number;
  beat: number; // fractional allowed (0, 0.5, 1, 1.5...)
  durationBeats: number;
  stringIndex: number; // 0 = low E, 5 = high e
  fret: number;
  midi: number;
  label?: string;
}

export interface SongItem {
  id: string;
  title: string;
  artist: string;
  genre: string;
  collection?: 'starter' | 'campfire' | 'folk' | 'pop' | 'blues' | 'rock' | 'riffs' | 'melody';
  difficulty: 1 | 2 | 3 | 4 | 5;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  mode: 'chords' | 'tab';
  description: string;
  strumPatternId?: string;
  chordsUsed: string[];
  chordEvents?: SongChordEvent[];
  tabEvents?: TabNoteEvent[];
  key: NoteName;
  recommendedStage: number;
}

export interface ScaleDefinition {
  id: string;
  name: string;
  shortName: string;
  intervals: number[]; // semitones from root
  mood: string;
  useFor: string;
  /** Pattern box relative to root fret on low E or start fret */
  patternOffsets: Array<{ stringIndex: number; offset: number; finger: number }>;
}

export interface Sm2Card {
  id: string; // e.g. "chord:Em" or "trans:Em->Am"
  kind: 'chord' | 'transition' | 'song' | 'scale';
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  dueDate: number; // timestamp ms
  lastReviewed: number;
  lastAccuracy: number;
  bestAccuracy: number;
  bestOneMinChanges?: number;
  attempts: number;
}

export interface TransitionStat {
  key: string; // e.g. "Em->G"
  fromId: string;
  toId: string;
  bestChangesPerMin: number;
  lastChangesPerMin: number;
  avgAccuracy: number;
  attempts: number;
  lastPracticed: number;
}

export interface PracticeSessionLog {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: number;
  durationSec: number;
  activity: string;
  accuracy: number;
  xpEarned: number;
  bpm?: number;
}

export type SkillLevel = 'zero' | 'beginner' | 'returning' | 'intermediate';
export type GuitarType = 'acoustic' | 'electric' | 'classical';

export interface UserSettings {
  onboarded: boolean;
  skillLevel: SkillLevel;
  guitarType: GuitarType;
  handedness: 'right' | 'left';
  dailyGoalMinutes: 5 | 10 | 15 | 20;
  adaptiveSkill: boolean;
  easyChordSwaps: boolean;
  tuningId: string;
  capoFret: number; // 0 to 11
  noiseGate: number; // 0.004 to 0.05
  metronomeSound: 'click' | 'wood' | 'soft';
  metronomeVolume: number; // 0 to 1
  synthVolume: number; // 0 to 1
  showFingerNumbers: boolean;
  showNoteNamesOnDiagram: boolean;
  concertPitchHz: number; // default 440
  autoAdvanceBpm: boolean;
  userName: string;
}

export interface AppState {
  settings: UserSettings;
  cards: Record<string, Sm2Card>;
  transitions: Record<string, TransitionStat>;
  sessions: PracticeSessionLog[];
  completedLessons: string[];
  nodeStars?: Record<string, number>;
  xp: number;
  streakDays: number;
  lastPracticeDate: string | null;
  dailyMinutesToday: number;
  dailyDate: string;
  customSongs: SongItem[];
  calibratedNoiseFloor: number;
}

export interface DailyTask {
  id: string;
  title: string;
  subtitle: string;
  durationMin: number;
  type: 'tune' | 'warmup' | 'chord' | 'transition' | 'song' | 'ear';
  targetId?: string;
  targetBpm?: number;
  targetNav: NavTab;
  payload?: Record<string, string>;
  reason: string;
  completed: boolean;
}
