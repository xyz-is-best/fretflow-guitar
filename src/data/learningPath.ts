export type PathNodeType =
  | 'tuner'
  | 'chord'
  | 'transition'
  | 'song'
  | 'tab'
  | 'scale'
  | 'ear';

export interface PathNode {
  id: string;
  unitId: number;
  title: string;
  shortLabel: string;
  type: PathNodeType;
  targetId?: string;
  fromChord?: string;
  toChord?: string;
  xpReward: number;
  goalHint: string;
}

export interface LearningUnit {
  id: number;
  title: string;
  subtitle: string;
  accent: 'emerald' | 'amber' | 'sky' | 'rose' | 'violet';
  guideTitle: string;
  guideTips: string[];
  nodes: PathNode[];
}

export const LEARNING_UNITS: LearningUnit[] = [
  {
    id: 1,
    title: 'Unit 1 · First Sounds',
    subtitle: 'Tune up, play 3 real chords & rock your first riff',
    accent: 'emerald',
    guideTitle: 'First Sounds Quick Guide',
    guideTips: [
      'Sit upright with the guitar resting on your right thigh (or left for classical posture).',
      'Press right behind the metal fret wire — not directly on top of it — for a clean ring with half the effort.',
      'Curved fingertips let the open strings underneath ring loud instead of muting out.',
      'Your LEFT hand presses chords, and your RIGHT hand strums down over the sound hole.',
    ],
    nodes: [
      {
        id: 'u1-tune',
        unitId: 1,
        title: 'Tune Your Guitar',
        shortLabel: 'Tune',
        type: 'tuner',
        xpReward: 40,
        goalHint: 'Lock all 6 strings inside the green ±5¢ zone.',
      },
      {
        id: 'u1-em',
        unitId: 1,
        title: 'Your First Chord: Em',
        shortLabel: 'Em',
        type: 'chord',
        targetId: 'Em',
        xpReward: 50,
        goalHint: '2 fingers, all 6 strings! Strum Em cleanly 3 times.',
      },
      {
        id: 'u1-am',
        unitId: 1,
        title: 'Shape Shift: Am',
        shortLabel: 'Am',
        type: 'chord',
        targetId: 'Am',
        xpReward: 50,
        goalHint: 'Drop Em down 1 string + add finger 1. Strings 5–1.',
      },
      {
        id: 'u1-switch-em-am',
        unitId: 1,
        title: 'Switch: Em ↔ Am',
        shortLabel: 'Em↔Am',
        type: 'transition',
        fromChord: 'Em',
        toChord: 'Am',
        xpReward: 60,
        goalHint: 'Keep fingers 2 & 3 moving together like a single team.',
      },
      {
        id: 'u1-first-song',
        unitId: 1,
        title: 'First Jam Highway',
        shortLabel: 'Jam 1',
        type: 'song',
        targetId: 'first-two-chords',
        xpReward: 80,
        goalHint: 'Play along on the scrolling chord highway!',
      },
      {
        id: 'u1-riff-035',
        unitId: 1,
        title: '0-3-5 Rock Riff',
        shortLabel: '0-3-5',
        type: 'tab',
        targetId: 'smoke-classic-riff',
        xpReward: 75,
        goalHint: 'Your first scrolling single-note rock riff!',
      },
      {
        id: 'u1-d',
        unitId: 1,
        title: 'Bright Triangle: D',
        shortLabel: 'D',
        type: 'chord',
        targetId: 'D',
        xpReward: 55,
        goalHint: 'Aim strictly at the top 4 strings (D, G, B, e).',
      },
      {
        id: 'u1-boss-shanty',
        unitId: 1,
        title: 'Unit 1 Song: Drunken Sailor',
        shortLabel: 'Boss',
        type: 'song',
        targetId: 'drunken-sailor',
        xpReward: 120,
        goalHint: 'Finish Unit 1 with a stomping Em ↔ D sea shanty!',
      },
    ],
  },
  {
    id: 2,
    title: 'Unit 2 · Campfire Chords',
    subtitle: 'Unlock G, C, and 80% of acoustic pop & folk',
    accent: 'amber',
    guideTitle: 'Campfire Secrets',
    guideTips: [
      'G and Cadd9 share two glued anchor fingers (ring & pinky on fret 3). Never lift them during the switch!',
      'Keep your thumb behind the center of the neck when reaching for C major.',
      'Down-down-up, up-down-up is the #1 acoustic rhythm — keep your strumming wrist moving non-stop like a pendulum.',
    ],
    nodes: [
      {
        id: 'u2-g',
        unitId: 2,
        title: 'Big Open G',
        shortLabel: 'G',
        type: 'chord',
        targetId: 'G',
        xpReward: 60,
        goalHint: 'Plant ring & pinky on fret 3 for rock-solid switches.',
      },
      {
        id: 'u2-cadd9',
        unitId: 2,
        title: 'Secret Weapon: Cadd9',
        shortLabel: 'Cadd9',
        type: 'chord',
        targetId: 'Cadd9',
        xpReward: 60,
        goalHint: 'Drop fingers 1 & 2 down 1 string from G.',
      },
      {
        id: 'u2-switch-g-cadd9',
        unitId: 2,
        title: 'Anchor Cheat: G ↔ Cadd9',
        shortLabel: 'G↔C9',
        type: 'transition',
        fromChord: 'G',
        toChord: 'Cadd9',
        xpReward: 70,
        goalHint: 'Glue fingers 3 & 4 — switch at lightning speed!',
      },
      {
        id: 'u2-c',
        unitId: 2,
        title: 'Classic C Major',
        shortLabel: 'C',
        type: 'chord',
        targetId: 'C',
        xpReward: 65,
        goalHint: 'Arch index finger cleanly so open high e sings.',
      },
      {
        id: 'u2-pop-anthem',
        unitId: 2,
        title: '4-Chord Pop Anthem',
        shortLabel: 'Pop',
        type: 'song',
        targetId: 'four-chord-anthem',
        xpReward: 100,
        goalHint: 'G – D – Em – C flowing down the highway!',
      },
      {
        id: 'u2-amazing-grace',
        unitId: 2,
        title: 'Amazing Grace (Waltz)',
        shortLabel: 'Grace',
        type: 'song',
        targetId: 'amazing-grace',
        xpReward: 100,
        goalHint: 'Glide through a classic 3/4 acoustic waltz.',
      },
      {
        id: 'u2-oasis',
        unitId: 2,
        title: 'Unit 2 Boss: Acoustic Anthem',
        shortLabel: 'Boss',
        type: 'song',
        targetId: 'wonder-campfire',
        xpReward: 130,
        goalHint: 'Em7–G–Dsus4–Cadd9 with anchor perfection!',
      },
    ],
  },
  {
    id: 3,
    title: 'Unit 3 · Melodies & Folk',
    subtitle: 'Scroll through real tabs, 7ths & timeless ballads',
    accent: 'sky',
    guideTitle: 'Melody & Tone Guide',
    guideTips: [
      'Hold single notes until the next note arrives — choppy playing loses warmth.',
      'Fmaj7 gives you the full beauty of F major without any tiring barre grip.',
      'In 3/4 waltzes, lean gently on beat 1 (bass string) and whisper beats 2 & 3.',
    ],
    nodes: [
      {
        id: 'u3-fmaj7',
        unitId: 3,
        title: 'Easy F Shortcut: Fmaj7',
        shortLabel: 'Fmaj7',
        type: 'chord',
        targetId: 'Fmaj7',
        xpReward: 65,
        goalHint: 'The 3-2-1 diagonal staircase. Top 4 strings only.',
      },
      {
        id: 'u3-ode',
        unitId: 3,
        title: 'Ode to Joy (Highway)',
        shortLabel: 'Ode',
        type: 'tab',
        targetId: 'ode-to-joy',
        xpReward: 95,
        goalHint: 'Follow the glowing pills across strings B & e.',
      },
      {
        id: 'u3-doowop',
        unitId: 3,
        title: '50s Stand-By-Me Loop',
        shortLabel: '50s',
        type: 'song',
        targetId: 'fifties-doowop',
        xpReward: 95,
        goalHint: 'C – Am – F (Easy) – G soul groove.',
      },
      {
        id: 'u3-ear',
        unitId: 3,
        title: 'Ear Check: Major vs Minor',
        shortLabel: 'Ear',
        type: 'ear',
        xpReward: 70,
        goalHint: 'Spot sunny Major vs moody Minor by ear alone.',
      },
      {
        id: 'u3-rising',
        unitId: 3,
        title: 'Rising Sun Ballad',
        shortLabel: 'Sun',
        type: 'song',
        targetId: 'midnight-rising',
        xpReward: 110,
        goalHint: 'Am – C – D – Fmaj7 – E7 dramatic turns.',
      },
      {
        id: 'u3-greensleeves',
        unitId: 3,
        title: 'Unit 3 Boss: Greensleeves',
        shortLabel: 'Boss',
        type: 'tab',
        targetId: 'greensleeves',
        xpReward: 140,
        goalHint: 'Lead melody across strings G, B, and high e!',
      },
    ],
  },
  {
    id: 4,
    title: 'Unit 4 · Blues & Rock',
    subtitle: 'Dominant 7ths, power chords & gritty riffs',
    accent: 'rose',
    guideTitle: 'Blues & Rock Tips',
    guideTips: [
      'A7, D7, and E7 unlock the universal 12-bar blues jam — the language of rock and soul.',
      'Power chords (E5, G5, A5) only use 2 or 3 low strings; rest your right palm softly near the bridge for punch.',
      'For full F barre, roll your index finger onto its bony side edge instead of squeezing hard!',
    ],
    nodes: [
      {
        id: 'u4-a7',
        unitId: 4,
        title: 'Blues Spark: A7',
        shortLabel: 'A7',
        type: 'chord',
        targetId: 'A7',
        xpReward: 65,
        goalHint: 'Two fingers with open G sparkling right between them.',
      },
      {
        id: 'u4-blues-a',
        unitId: 4,
        title: '12-Bar Blues in A',
        shortLabel: 'Blues A',
        type: 'song',
        targetId: 'twelve-bar-blues-a',
        xpReward: 115,
        goalHint: 'A7 – D7 – E7 turnaround highway!',
      },
      {
        id: 'u4-blues-riff',
        unitId: 4,
        title: 'Acoustic Blues Walk',
        shortLabel: 'Walk',
        type: 'tab',
        targetId: 'blues-boogie-riff',
        xpReward: 100,
        goalHint: 'Groovy low-E riff walking up to open D.',
      },
      {
        id: 'u4-rock',
        unitId: 4,
        title: 'Garage Power Groove',
        shortLabel: 'Power',
        type: 'song',
        targetId: 'garage-rock-riff',
        xpReward: 115,
        goalHint: 'Slam E5 – G5 – A5 – D5 down the highway!',
      },
      {
        id: 'u4-f-barre',
        unitId: 4,
        title: 'Level Up: Full F Barre',
        shortLabel: 'F',
        type: 'chord',
        targetId: 'F',
        xpReward: 110,
        goalHint: 'Use Easy Swap anytime, or conquer the real barre here!',
      },
      {
        id: 'u4-boss-indie',
        unitId: 4,
        title: 'Unit 4 Boss: C–G–Am–F',
        shortLabel: 'Boss',
        type: 'song',
        targetId: 'sunset-indie-barre',
        xpReward: 150,
        goalHint: 'Smooth full-speed indie progression mastery.',
      },
    ],
  },
  {
    id: 5,
    title: 'Unit 5 · Lead & Mastery',
    subtitle: 'Scales, arpeggios & expressive playing',
    accent: 'violet',
    guideTitle: 'Soloing & Expression',
    guideTips: [
      'A Minor Pentatonic Box 1 lets you improvise instantly over Am, G, C, and A-blues tracks.',
      'Hold chord shapes during arpeggio tabs so every plucked string blooms together like a harp.',
      'Slow is smooth, and smooth is fast — loop tricky bars at 75% before pushing to 100%!',
    ],
    nodes: [
      {
        id: 'u5-pent',
        unitId: 5,
        title: 'A Minor Pentatonic Box',
        shortLabel: 'Pent',
        type: 'scale',
        targetId: 'minor_pentatonic',
        xpReward: 95,
        goalHint: 'Learn the #1 soloing shape used in thousands of songs.',
      },
      {
        id: 'u5-blues-scale',
        unitId: 5,
        title: 'Add the Blue Note',
        shortLabel: 'Blues',
        type: 'scale',
        targetId: 'blues',
        xpReward: 95,
        goalHint: 'One extra fret turns pentatonic into gritty vocal blues.',
      },
      {
        id: 'u5-arpeggio',
        unitId: 5,
        title: 'Rising Sun Arpeggio',
        shortLabel: 'Arp',
        type: 'tab',
        targetId: 'rising-arpeggio-tab',
        xpReward: 130,
        goalHint: 'Hold each chord shape & pick one ringing string at a time.',
      },
      {
        id: 'u5-scarborough',
        unitId: 5,
        title: 'Final Showcase: Scarborough Fair',
        shortLabel: 'Crown',
        type: 'song',
        targetId: 'scarborough-fair',
        xpReward: 180,
        goalHint: 'Flow smoothly through the haunting Dorian waltz!',
      },
    ],
  },
];

export const ALL_PATH_NODES: PathNode[] = LEARNING_UNITS.flatMap((u) => u.nodes);

export function findNextActiveNode(completedIds: string[]): PathNode {
  return ALL_PATH_NODES.find((n) => !completedIds.includes(n.id)) ?? ALL_PATH_NODES[ALL_PATH_NODES.length - 1];
}
