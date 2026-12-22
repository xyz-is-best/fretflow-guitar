import type { AppState, DailyTask, Sm2Card } from '../types';
import { CHORD_LIBRARY } from '../music/musicTheory';
import { SONG_LIBRARY } from '../data/curriculum';
import { ADAPTIVE_STAGE_THRESHOLDS } from '../config/defaults';

const DAY_MS = 24 * 60 * 60 * 1000;

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = `${now.getMonth() + 1}`.padStart(2, '0');
  const d = `${now.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialCard(id: string, kind: Sm2Card['kind'], now = Date.now()): Sm2Card {
  return {
    id,
    kind,
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueDate: now,
    lastReviewed: 0,
    lastAccuracy: 0,
    bestAccuracy: 0,
    attempts: 0,
  };
}

/**
 * Motor-skill-adapted SM-2 spaced repetition algorithm.
 * Converts an objective accuracy score (0..100%) into SM-2 quality (0..5),
 * so guitarists don't even have to guess "was that hard or easy?" — the mic measures it!
 */
export function reviewSm2Card(
  existing: Sm2Card | undefined,
  id: string,
  kind: Sm2Card['kind'],
  accuracyPct: number,
  now = Date.now()
): Sm2Card {
  const card: Sm2Card = existing
    ? { ...existing }
    : createInitialCard(id, kind, now);

  const clampedAcc = Math.max(0, Math.min(100, Math.round(accuracyPct)));

  // Map objective sound-detection accuracy to SM-2 quality (0-5)
  let quality = 1;
  if (clampedAcc >= 93) quality = 5;
  else if (clampedAcc >= 84) quality = 4;
  else if (clampedAcc >= 72) quality = 3;
  else if (clampedAcc >= 55) quality = 2;
  else if (clampedAcc >= 35) quality = 1;
  else quality = 0;

  if (quality < 3) {
    // Re-queue soon (same day or tomorrow) — error-free motor consolidation
    card.repetitions = 0;
    card.intervalDays = quality === 2 ? 0.5 : 0.05;
  } else {
    card.repetitions += 1;
    if (card.repetitions === 1) card.intervalDays = 1;
    else if (card.repetitions === 2) card.intervalDays = 3;
    else if (card.repetitions === 3) card.intervalDays = 7;
    else card.intervalDays = Math.round(card.intervalDays * card.easeFactor * 10) / 10;
  }

  // Standard SM-2 ease update with safe bounds
  const nextEase = card.easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  card.easeFactor = Math.max(1.3, Math.min(3.0, Number(nextEase.toFixed(2))));

  card.dueDate = now + card.intervalDays * DAY_MS;
  card.lastReviewed = now;
  card.lastAccuracy = clampedAcc;
  card.bestAccuracy = Math.max(card.bestAccuracy, clampedAcc);
  card.attempts += 1;

  return card;
}

export function getCardMasteryLevel(card?: Sm2Card): 'new' | 'learning' | 'solid' | 'mastered' {
  if (!card || card.attempts === 0) return 'new';
  if (card.repetitions >= 4 && card.bestAccuracy >= 88 && card.intervalDays >= 7) return 'mastered';
  if (card.repetitions >= 2 && card.lastAccuracy >= 78) return 'solid';
  return 'learning';
}

export interface AdaptiveStageInfo {
  stage: 1 | 2 | 3 | 4 | 5;
  label: string;
  reason: string;
  nextHint: string;
  isAdaptive: boolean;
}

const STAGE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'First 10 Minutes',
  2: 'Open Chords & Rhythm',
  3: 'Songs, 7ths & Feel',
  4: 'Barre & Power Chords',
  5: 'Scales, Lead & Improv',
};

/**
 * Dynamically adapts your learning stage based on actual measured accuracy,
 * solid/mastered chords, songs completed, and 1-minute chord change speed.
 * Respects manual override when `adaptiveSkill` is turned off.
 */
export function computeAdaptiveStage(state: AppState): AdaptiveStageInfo {
  const baseStage: 1 | 2 | 3 | 4 =
    state.settings.skillLevel === 'zero'
      ? 1
      : state.settings.skillLevel === 'beginner'
      ? 2
      : state.settings.skillLevel === 'returning'
      ? 3
      : 4;

  if (!state.settings.adaptiveSkill) {
    return {
      stage: baseStage,
      label: STAGE_LABELS[baseStage],
      reason: 'Manual skill level selected in Settings.',
      nextHint: 'Enable Adaptive Level in Stats to auto-advance as you improve.',
      isAdaptive: false,
    };
  }

  const chordCards = CHORD_LIBRARY.map((c) => state.cards[`chord:${c.id}`]).filter(
    (c): c is Sm2Card => Boolean(c && c.attempts > 0)
  );
  const practicedWell = chordCards.filter(
    (c) => c.bestAccuracy >= ADAPTIVE_STAGE_THRESHOLDS.stage2.minAccuracy
  ).length;
  const solidCount = chordCards.filter((c) => {
    const lvl = getCardMasteryLevel(c);
    return lvl === 'solid' || lvl === 'mastered';
  }).length;
  const songsPassed = Object.values(state.cards).filter(
    (c) => c.kind === 'song' && c.bestAccuracy >= 80
  ).length;
  const bestCpm = Object.values(state.transitions).reduce(
    (max, t) => Math.max(max, t.bestChangesPerMin),
    0
  );

  let stage: 1 | 2 | 3 | 4 | 5 = baseStage;
  if (practicedWell >= ADAPTIVE_STAGE_THRESHOLDS.stage2.minPracticedChords) {
    stage = Math.max(stage, 2) as 1 | 2 | 3 | 4 | 5;
  }
  if (
    solidCount >= ADAPTIVE_STAGE_THRESHOLDS.stage3.minSolidChords ||
    songsPassed >= ADAPTIVE_STAGE_THRESHOLDS.stage3.minSongs
  ) {
    stage = Math.max(stage, 3) as 1 | 2 | 3 | 4 | 5;
  }
  if (
    solidCount >= ADAPTIVE_STAGE_THRESHOLDS.stage4.minSolidChords ||
    bestCpm >= ADAPTIVE_STAGE_THRESHOLDS.stage4.minTransitionCpm
  ) {
    stage = Math.max(stage, 4) as 1 | 2 | 3 | 4 | 5;
  }
  if (
    solidCount >= ADAPTIVE_STAGE_THRESHOLDS.stage5.minSolidChords &&
    songsPassed >= ADAPTIVE_STAGE_THRESHOLDS.stage5.minSongs
  ) {
    stage = 5;
  }

  let nextHint = 'You unlocked the full roadmap — keep sharpening speed & ear precision!';
  if (stage === 1) {
    const rem = Math.max(0, ADAPTIVE_STAGE_THRESHOLDS.stage2.minPracticedChords - practicedWell);
    nextHint = `Hit ≥75% on ${rem} more chord${rem === 1 ? '' : 's'} to unlock Stage 2 automatically.`;
  } else if (stage === 2) {
    const rem = Math.max(0, ADAPTIVE_STAGE_THRESHOLDS.stage3.minSolidChords - solidCount);
    nextHint = `Get ${rem} more solid chord${rem === 1 ? '' : 's'} (or pass 1 song ≥80%) to reach Stage 3.`;
  } else if (stage === 3) {
    nextHint = `Reach ${ADAPTIVE_STAGE_THRESHOLDS.stage4.minTransitionCpm} changes/min or ${ADAPTIVE_STAGE_THRESHOLDS.stage4.minSolidChords} solid chords to unlock Stage 4.`;
  } else if (stage === 4) {
    nextHint = `Pass ${ADAPTIVE_STAGE_THRESHOLDS.stage5.minSongs} songs ≥80% and build ${ADAPTIVE_STAGE_THRESHOLDS.stage5.minSolidChords} solid chords to unlock Stage 5.`;
  }

  return {
    stage,
    label: STAGE_LABELS[stage],
    reason:
      stage > baseStage
        ? `Auto-leveled from Stage ${baseStage} → Stage ${stage} based on your real accuracy!`
        : `Adaptive tracking active · ${practicedWell} chord${practicedWell === 1 ? '' : 's'} ≥75%`,
    nextHint,
    isAdaptive: true,
  };
}

/**
 * Generates an evidence-based interleaved daily practice plan sized to the user's goal.
 * Prioritizes:
 * 1. Quick tuning lock-in (60s)
 * 2. Due SM-2 chords (spaced retrieval)
 * 3. Weakest / next chord transition (1-Minute Changes)
 * 4. Song application in Wait Mode / Groove Mode
 * 5. Optional Ear & Fretboard recall (for ≥10 min sessions)
 */
export function generateDailyPlan(state: AppState, now = Date.now()): DailyTask[] {
  const goal = state.settings.dailyGoalMinutes;
  const tasks: DailyTask[] = [];
  const today = todayIsoDate();

  // Check recent completion signals from today's logs
  const todayLogs = state.sessions.filter((s) => s.date === today);
  const hasTuned = todayLogs.some((s) => s.activity.toLowerCase().includes('tune'));

  // 1. Always begin in tune (motor + ear encoding depends on correct pitch!)
  tasks.push({
    id: 'daily-tune',
    title: '60-Second Tuning Check',
    subtitle: 'Lock all 6 strings within ±5 cents',
    durationMin: 1,
    type: 'tune',
    targetNav: 'tuner',
    reason: 'Training your ear on an out-of-tune guitar slows progress.',
    completed: hasTuned,
  });

  // 2. Find most urgent due SM-2 chord OR next unlearned chord using adaptive stage!
  const adaptive = computeAdaptiveStage(state);
  const skillMaxStage = adaptive.stage;

  const eligibleChords = CHORD_LIBRARY.filter((c) => c.stage <= skillMaxStage);
  const dueChords = eligibleChords
    .filter((c) => {
      const card = state.cards[`chord:${c.id}`];
      return card && card.dueDate <= now;
    })
    .sort((a, b) => {
      const ca = state.cards[`chord:${a.id}`];
      const cb = state.cards[`chord:${b.id}`];
      return (ca?.lastAccuracy ?? 0) - (cb?.lastAccuracy ?? 0);
    });

  const nextNewChord = eligibleChords.find((c) => !state.cards[`chord:${c.id}`]);
  const focusChord = dueChords[0] ?? nextNewChord ?? eligibleChords[0];

  if (focusChord) {
    const card = state.cards[`chord:${focusChord.id}`];
    const doneChord = todayLogs.some((s) => s.activity === `Chord: ${focusChord.id}`);
    tasks.push({
      id: `daily-chord-${focusChord.id}`,
      title: dueChords.length > 0 ? `Review Chord: ${focusChord.shortName}` : `Learn Chord: ${focusChord.shortName}`,
      subtitle: card
        ? `Last accuracy ${card.lastAccuracy}% · Aim for 88%+ clean ring`
        : focusChord.nickname ?? focusChord.tip.slice(0, 56),
      durationMin: 2,
      type: 'chord',
      targetId: focusChord.id,
      targetNav: 'chords',
      payload: { mode: 'check', chordId: focusChord.id },
      reason:
        dueChords.length > 0
          ? 'Spaced repetition due right before forgetting kicks in.'
          : 'Unlocks your next song progression immediately.',
      completed: doneChord,
    });
  }

  // 3. Pick highest-value 1-minute chord transition drill
  const defaultPairs: Array<[string, string]> =
    skillMaxStage === 1
      ? [['Em', 'Am'], ['Am', 'D'], ['E', 'A']]
      : skillMaxStage === 2
      ? [['G', 'Cadd9'], ['G', 'D'], ['Em', 'C'], ['C', 'D']]
      : skillMaxStage === 3
      ? [['Am', 'Fmaj7'], ['A7', 'D7'], ['G', 'C']]
      : [['C', 'F'], ['G', 'Bm'], ['Am', 'F']];

  const sortedPair = [...defaultPairs].sort((a, b) => {
    const sa = state.transitions[`${a[0]}->${a[1]}`];
    const sb = state.transitions[`${b[0]}->${b[1]}`];
    return (sa?.bestChangesPerMin ?? 0) - (sb?.bestChangesPerMin ?? 0);
  })[0];

  const transStat = state.transitions[`${sortedPair[0]}->${sortedPair[1]}`];
  const doneTrans = todayLogs.some(
    (s) =>
      s.activity.includes(`${sortedPair[0]} ↔ ${sortedPair[1]}`) ||
      s.activity.includes(`${sortedPair[1]} ↔ ${sortedPair[0]}`)
  );

  tasks.push({
    id: `daily-trans-${sortedPair[0]}-${sortedPair[1]}`,
    title: `1-Minute Changes: ${sortedPair[0]} ↔ ${sortedPair[1]}`,
    subtitle: transStat
      ? `Personal best: ${transStat.bestChangesPerMin}/min · Beat it cleanly!`
      : 'Use anchor fingers to switch smoothly without pausing',
    durationMin: 2,
    type: 'transition',
    targetNav: 'chords',
    payload: { mode: 'changes', from: sortedPair[0], to: sortedPair[1] },
    reason: 'Interleaved switching builds muscle memory 2× faster than static holds.',
    completed: doneTrans,
  });

  // 4. Real song application (Wait Mode → Groove Mode)
  const songCandidates = SONG_LIBRARY.filter((s) => s.recommendedStage <= skillMaxStage + 1);
  const focusSong =
    songCandidates.find((s) => {
      const c = state.cards[`song:${s.id}`];
      return !c || c.bestAccuracy < 88;
    }) ?? songCandidates[0];

  const doneSong = todayLogs.some(
    (s) => s.activity.includes(focusSong.id) || s.activity.includes(focusSong.title)
  );
  tasks.push({
    id: `daily-song-${focusSong.id}`,
    title: `Play: ${focusSong.title}`,
    subtitle: `${focusSong.genre} · ${focusSong.bpm} BPM · Wait Mode available`,
    durationMin: goal >= 15 ? 5 : 3,
    type: 'song',
    targetId: focusSong.id,
    targetNav: 'play',
    payload: { songId: focusSong.id },
    reason: 'Immediate musical reward keeps practice addictive and cements timing.',
    completed: doneSong,
  });

  // 5. Add Ear / Fretboard active recall for 10+ min daily goals
  if (goal >= 10) {
    const doneEar = todayLogs.some((s) => s.activity.toLowerCase().includes('ear'));
    tasks.push({
      id: 'daily-ear',
      title: 'Ear & Interval Recall',
      subtitle: 'Recognize Major, Minor & intervals by sound',
      durationMin: 2,
      type: 'ear',
      targetNav: 'lab',
      payload: { tool: 'ear' },
      reason: 'Connects what your ears imagine directly to your fingertips.',
      completed: doneEar,
    });
  }

  // 6. Add Scale / Rhythm accuracy drill for 15+ min daily goals
  if (goal >= 15) {
    const doneScale = todayLogs.some((s) => s.activity.toLowerCase().includes('scale'));
    tasks.push({
      id: 'daily-scale',
      title: 'Precision Scale & Intonation',
      subtitle: 'A Minor Pentatonic Box 1 · Hit every note dead-center',
      durationMin: 3,
      type: 'warmup',
      targetNav: 'lab',
      payload: { tool: 'scales' },
      reason: 'Builds finger independence and single-note pitch accuracy.',
      completed: doneScale,
    });
  }

  return tasks;
}
