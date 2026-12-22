import type { SongItem } from '../types';
import { EXPANDED_SONGS } from './songs';

export interface StageLesson {
  id: string;
  stage: number;
  title: string;
  durationMin: number;
  summary: string;
  actionType: 'tuner' | 'chord' | 'transition' | 'song' | 'scale' | 'ear';
  targetId?: string;
  payload?: Record<string, string>;
}

export interface RoadmapStage {
  stage: number;
  title: string;
  subtitle: string;
  goal: string;
  unlockChords: string[];
  lessons: StageLesson[];
}

export const ROADMAP_STAGES: RoadmapStage[] = [
  {
    stage: 1,
    title: 'First 10 Minutes',
    subtitle: 'Zero experience → Real music immediately',
    goal: 'Tune your guitar, fret Em & Am cleanly, and play your first song loop.',
    unlockChords: ['Em', 'Am', 'E', 'A', 'D'],
    lessons: [
      {
        id: 's1-tune',
        stage: 1,
        title: 'Tune Every String to Green',
        durationMin: 2,
        summary: 'Use the live cents meter to lock E–A–D–G–B–e within ±5 cents.',
        actionType: 'tuner',
      },
      {
        id: 's1-em',
        stage: 1,
        title: 'Your First Clean Chord: Em',
        durationMin: 2,
        summary: 'Two fingers, all 6 strings. Hit 85%+ microphone clarity score.',
        actionType: 'chord',
        targetId: 'Em',
      },
      {
        id: 's1-am',
        stage: 1,
        title: 'Shape Shift: A Minor (Am)',
        durationMin: 2,
        summary: 'Shift down one string and add your index finger. Strum strings 5–1.',
        actionType: 'chord',
        targetId: 'Am',
      },
      {
        id: 's1-trans-em-am',
        stage: 1,
        title: '1-Minute Drill: Em ↔ Am',
        durationMin: 2,
        summary: 'Hit 25+ clean chord switches in 60 seconds with steady downstrokes.',
        actionType: 'transition',
        payload: { from: 'Em', to: 'Am' },
      },
      {
        id: 's1-d',
        stage: 1,
        title: 'Bright Triangle: D Major',
        durationMin: 2,
        summary: 'Top 4 strings only. Keep fingertips arched so high e sings.',
        actionType: 'chord',
        targetId: 'D',
      },
    ],
  },
  {
    stage: 2,
    title: 'Open Chords & Rhythm',
    subtitle: 'Unlock 80% of acoustic pop & folk songs',
    goal: 'Master G, C, Dm, Cadd9, and the Campfire Strum pattern with solid timing.',
    unlockChords: ['G', 'C', 'Dm', 'Em7', 'Am7', 'Cadd9', 'Dsus4', 'Dsus2', 'Asus2', 'Asus4'],
    lessons: [
      {
        id: 's2-g',
        stage: 2,
        title: 'Master G Major',
        durationMin: 3,
        summary: 'Big, bright open chord. Keep finger 1 clear of the open D string.',
        actionType: 'chord',
        targetId: 'G',
      },
      {
        id: 's2-c',
        stage: 2,
        title: 'Master C Major',
        durationMin: 3,
        summary: 'Drop your thumb slightly behind the neck to unlock the fret 3 stretch.',
        actionType: 'chord',
        targetId: 'C',
      },
      {
        id: 's2-g-cadd9',
        stage: 2,
        title: 'Anchor Cheat: G ↔ Cadd9',
        durationMin: 2,
        summary: 'Leave ring & pinky glued down — effortless stadium rock switches.',
        actionType: 'transition',
        payload: { from: 'G', to: 'Cadd9' },
      },
      {
        id: 's2-song-axis',
        stage: 2,
        title: 'Play: 4-Chord Anthem',
        durationMin: 4,
        summary: 'G – D – Em – C in Wait Mode first, then live groove at 86 BPM.',
        actionType: 'song',
        targetId: 'four-chord-anthem',
      },
      {
        id: 's2-ear-1',
        stage: 2,
        title: 'Ear Check: Major vs Minor',
        durationMin: 2,
        summary: 'Train your ear to recognize bright Major vs moody Minor immediately.',
        actionType: 'ear',
      },
    ],
  },
  {
    stage: 3,
    title: 'Songs, 7ths & Feel',
    subtitle: 'Sound expressive instead of robotic',
    goal: 'Add bluesy 7ths, Fmaj7 staircase, waltz feel, and clean single-note melodies.',
    unlockChords: ['G7', 'C7', 'D7', 'A7', 'E7', 'B7', 'Fmaj7', 'Cmaj7'],
    lessons: [
      {
        id: 's3-fmaj7',
        stage: 3,
        title: 'Beautiful Shortcut: Fmaj7',
        durationMin: 2,
        summary: 'Builds the exact finger posture for full F barre without the hand fatigue.',
        actionType: 'chord',
        targetId: 'Fmaj7',
      },
      {
        id: 's3-melody',
        stage: 3,
        title: 'First Melody Tab: Ode to Joy',
        durationMin: 4,
        summary: 'Use single-note pitch detection in Wait Mode to play every note in tune.',
        actionType: 'song',
        targetId: 'ode-to-joy',
      },
      {
        id: 's3-blues',
        stage: 3,
        title: 'Play: 12-Bar Blues in A',
        durationMin: 4,
        summary: 'A7 – D7 – E7 turnaround groove with swinging rhythm lock.',
        actionType: 'song',
        targetId: 'twelve-bar-blues-a',
      },
      {
        id: 's3-waltz',
        stage: 3,
        title: 'Play: Midnight Folk Ballad',
        durationMin: 4,
        summary: 'Am – C – D – Fmaj7 – E7 in steady 4/4 folk-rock rhythm.',
        actionType: 'song',
        targetId: 'midnight-rising',
      },
    ],
  },
  {
    stage: 4,
    title: 'Barre & Power Chords',
    subtitle: 'Break free of the first 3 frets forever',
    goal: 'Conquer F major, Bm, and movable rock power chords with relaxed leverage.',
    unlockChords: ['F', 'Bm', 'F#m', 'B', 'E5', 'A5', 'G5', 'D5'],
    lessons: [
      {
        id: 's4-power',
        stage: 4,
        title: 'Instant Rock: E5–G5–A5 Riff',
        durationMin: 4,
        summary: 'Tight palm-muted power chords — huge sound from just 2 fingers.',
        actionType: 'song',
        targetId: 'garage-rock-riff',
      },
      {
        id: 's4-f-barre',
        stage: 4,
        title: 'Unlock Full F Barre',
        durationMin: 4,
        summary: 'Roll index finger onto its bony edge and check each string energy bar.',
        actionType: 'chord',
        targetId: 'F',
      },
      {
        id: 's4-trans-c-f',
        stage: 4,
        title: '1-Minute Drill: C ↔ F',
        durationMin: 2,
        summary: 'The classic guitarist milestone! Target 20 clean switches/min.',
        actionType: 'transition',
        payload: { from: 'C', to: 'F' },
      },
      {
        id: 's4-bm',
        stage: 4,
        title: 'A-Shape Barre: Bm',
        durationMin: 3,
        summary: 'Master the #1 minor barre chord across pop, indie, and worship.',
        actionType: 'chord',
        targetId: 'Bm',
      },
    ],
  },
  {
    stage: 5,
    title: 'Scales, Lead & Improv',
    subtitle: 'Play solos, riffs, and connect the neck',
    goal: 'Memorize Minor Pentatonic & Blues boxes and lock melodic lines to the beat.',
    unlockChords: ['Bb', 'Fm', 'C#m'],
    lessons: [
      {
        id: 's5-pent',
        stage: 5,
        title: 'A Minor Pentatonic Box 1',
        durationMin: 4,
        summary: 'The golden soloing shape used in thousands of iconic rock & blues solos.',
        actionType: 'scale',
        targetId: 'minor_pentatonic',
      },
      {
        id: 's5-blues-scale',
        stage: 5,
        title: 'Add the Blue Note',
        durationMin: 3,
        summary: 'One extra fret turns pentatonic into gritty, vocal blues.',
        actionType: 'scale',
        targetId: 'blues',
      },
      {
        id: 's5-greensleeves',
        stage: 5,
        title: 'Fingerstyle Melody: Greensleeves',
        durationMin: 5,
        summary: 'Beautiful expressive minor melody in 3/4 time.',
        actionType: 'song',
        targetId: 'greensleeves',
      },
    ],
  },
];

export const SONG_LIBRARY: SongItem[] = EXPANDED_SONGS;

export function getSongById(id: string, customSongs: SongItem[] = []): SongItem | undefined {
  return [...SONG_LIBRARY, ...customSongs].find((s) => s.id === id);
}
