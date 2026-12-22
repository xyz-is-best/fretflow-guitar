import type { UserSettings } from '../types';

/**
 * Single place to tailor FretFlow's starting preferences and adaptive thresholds
 * to fit your personal setup as you grow.
 */
export const APP_DEFAULTS: UserSettings = {
  onboarded: false,
  skillLevel: 'zero',
  guitarType: 'acoustic',
  // Standard guitars use your LEFT hand to fret chords and RIGHT hand to strum.
  // Only flip to 'left' if you own a left-handed guitar strung in reverse.
  handedness: 'right',
  dailyGoalMinutes: 10,
  adaptiveSkill: true,
  easyChordSwaps: true,
  tuningId: 'standard',
  capoFret: 0,
  noiseGate: 0.009,
  metronomeSound: 'wood',
  metronomeVolume: 0.65,
  synthVolume: 0.6,
  showFingerNumbers: true,
  showNoteNamesOnDiagram: false,
  concertPitchHz: 440,
  autoAdvanceBpm: true,
  userName: '',
};

/**
 * Adaptive stage promotion rules (used when `adaptiveSkill` is enabled).
 * Adjust these numbers anytime to speed up or slow down how quickly new chords unlock.
 */
export const ADAPTIVE_STAGE_THRESHOLDS = {
  stage2: { minPracticedChords: 3, minAccuracy: 75, minSongs: 0 },
  stage3: { minSolidChords: 5, minSongs: 1 },
  stage4: { minSolidChords: 9, minTransitionCpm: 22 },
  stage5: { minSolidChords: 13, minSongs: 3 },
};
