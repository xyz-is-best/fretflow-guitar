import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Volume2,
  CheckCircle2,
  Star,
  Sparkles,
  ChevronRight,
  Music2,
} from 'lucide-react';
import type { PathNode } from '../data/learningPath';
import type { SongItem } from '../types';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { ChordDiagram } from './ChordDiagram';
import { MicStatusBanner } from './MicStatusBanner';
import { ScrollingHighway } from './ScrollingHighway';
import { getSongById } from '../data/curriculum';
import {
  analyzeChordTransition,
  getEffectiveBaseMidis,
  resolvePlayableChord,
} from '../music/musicTheory';
import { scoreChordAgainstChroma } from '../audio/chordDetector';
import { synth } from '../audio/synth';

interface LessonRunnerProps {
  node: PathNode;
  onClose: () => void;
  onFinished: (node: PathNode, stars: number) => void;
}

export function LessonRunner({ node, onClose, onFinished }: LessonRunnerProps) {
  const { state, navigate, recordChordReview, recordSongResult, completeNode } = useApp();

  const baseMidis = useMemo(
    () =>
      getEffectiveBaseMidis(
        state.settings.tuningId,
        state.settings.capoFret,
        state.settings.concertPitchHz
      ),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  // If the node IS a full song or tab, launch the flagship ScrollingHighway directly!
  if ((node.type === 'song' || node.type === 'tab') && node.targetId) {
    const song = getSongById(node.targetId, state.customSongs);
    if (song) {
      return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0b0d17] p-3 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <ScrollingHighway
              song={song}
              backLabel="Path"
              onBack={onClose}
              onComplete={(acc, bpm, dur) => {
                const stars = acc >= 85 ? 3 : acc >= 65 ? 2 : 1;
                recordSongResult(song.id, acc, bpm, dur);
                completeNode(node.id, stars, node.xpReward, `Song: ${song.id}`, acc);
              }}
            />
          </div>
        </div>
      );
    }
  }

  // Interactive step-by-step lesson for chord & transition nodes
  if (node.type === 'chord' && node.targetId) {
    return (
      <ChordLessonFlow
        node={node}
        chordId={node.targetId}
        baseMidis={baseMidis}
        onClose={onClose}
        onComplete={(acc) => {
          const stars = acc >= 85 ? 3 : acc >= 68 ? 2 : 1;
          recordChordReview(node.targetId!, acc, 90);
          completeNode(node.id, stars, node.xpReward, `Lesson: ${node.title}`, acc);
          onFinished(node, stars);
        }}
      />
    );
  }

  if (node.type === 'transition' && node.fromChord && node.toChord) {
    return (
      <TransitionLessonFlow
        node={node}
        fromId={node.fromChord}
        toId={node.toChord}
        baseMidis={baseMidis}
        onClose={onClose}
        onComplete={(acc) => {
          const stars = acc >= 82 ? 3 : acc >= 65 ? 2 : 1;
          completeNode(node.id, stars, node.xpReward, `Lesson: ${node.title}`, acc);
          onFinished(node, stars);
        }}
      />
    );
  }

  // Quick guided launcher for Tuner / Scale / Ear nodes
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="glass-card animate-pop-in w-full max-w-md space-y-5 rounded-3xl p-6 text-center">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lesson"
            className="rounded-xl bg-white/10 p-1.5 text-zinc-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-400 text-zinc-950 shadow-lg shadow-emerald-500/30">
          <Music2 className="h-8 w-8 stroke-[2.5]" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-2xl font-black text-white">{node.title}</h2>
          <p className="text-sm text-zinc-300">{node.goalHint}</p>
        </div>

        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              if (node.type === 'tuner') navigate('tuner');
              else if (node.type === 'scale')
                navigate('lab', { tool: 'scales', scaleId: node.targetId ?? 'minor_pentatonic' });
              else navigate('lab', { tool: 'ear' });
            }}
            className="btn-3d w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 py-3.5 text-sm font-black text-zinc-950"
          >
            Open {node.type === 'tuner' ? 'Precision Tuner' : node.type === 'scale' ? 'Scale Explorer' : 'Ear Trainer'}
          </button>
          <button
            type="button"
            onClick={() => {
              synth.playSuccessChime();
              completeNode(node.id, 3, node.xpReward, `Lesson: ${node.title}`, 95);
              onFinished(node, 3);
            }}
            className="btn-3d w-full rounded-2xl border-b-4 border-zinc-700 bg-white/10 py-3 text-xs font-bold text-white"
          >
            Already Done? Mark Complete (+{node.xpReward} XP)
          </button>
        </div>
      </div>
    </div>
  );
}

function ChordLessonFlow({
  node,
  chordId,
  baseMidis,
  onClose,
  onComplete,
}: {
  node: PathNode;
  chordId: string;
  baseMidis: [number, number, number, number, number, number];
  onClose: () => void;
  onComplete: (accuracy: number) => void;
}) {
  const { state } = useApp();
  const chord = useMemo(
    () => resolvePlayableChord(chordId, state.settings.easyChordSwaps),
    [chordId, state.settings.easyChordSwaps]
  );

  const [step, setStep] = useState<'learn' | 'strum3' | 'highway' | 'done'>('learn');
  const [hits, setHits] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const lastHitRef = useRef(0);

  const mic = useMic({
    enabled: step === 'strum3',
    chordDetection: true,
    pitchDetection: false,
    candidateChords: [chord],
  });

  const liveMatch = useMemo(() => {
    if (step !== 'strum3' || !mic.chordFrame || mic.status !== 'active') return null;
    return scoreChordAgainstChroma(
      mic.chordFrame.chroma,
      chord,
      { bassPc: mic.chordFrame.bassPc, bassEnergyByPc: mic.chordFrame.bassEnergyByPc },
      baseMidis
    );
  }, [step, mic.chordFrame, mic.status, chord, baseMidis]);

  useEffect(() => {
    if (step !== 'strum3' || !liveMatch || !mic.chordFrame) return;
    const now = performance.now();
    const onsetOk = hits === 0 || mic.chordFrame.onsetDetected;
    if (onsetOk && liveMatch.score >= 65 && now - lastHitRef.current > 650) {
      lastHitRef.current = now;
      const next = hits + 1;
      setHits(next);
      setScores((arr) => [...arr, liveMatch.score]);
      synth.playBeatHitTick(liveMatch.score >= 82);
      if (next >= 3) {
        setTimeout(() => setStep('highway'), 550);
      }
    }
  }, [step, liveMatch, mic.chordFrame, hits]);

  const miniSong: SongItem = useMemo(
    () => ({
      id: `lesson-${node.id}`,
      title: `${chord.shortName} Mini Groove`,
      artist: 'Guided Lesson',
      genre: 'Lesson',
      difficulty: 1,
      bpm: 72,
      timeSignature: '4/4',
      mode: 'chords',
      key: chord.root,
      recommendedStage: node.unitId,
      strumPatternId: 'quarters',
      chordsUsed: [chordId],
      chordEvents: [
        { bar: 0, beat: 0, durationBeats: 4, chordId, cue: 'First clean strum' },
        { bar: 1, beat: 0, durationBeats: 4, chordId, cue: 'Let every string ring' },
        { bar: 2, beat: 0, durationBeats: 4, chordId, cue: 'Stay loose!' },
        { bar: 3, beat: 0, durationBeats: 4, chordId, cue: 'Final ring!' },
      ],
      description: '',
    }),
    [node.id, node.unitId, chord.shortName, chord.root, chordId]
  );

  const stepIndex = step === 'learn' ? 1 : step === 'strum3' ? 2 : step === 'highway' ? 3 : 4;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0b0d17] p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top lesson bar */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit lesson"
            className="rounded-xl bg-white/10 p-2 text-zinc-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
              style={{ width: `${(stepIndex / 4) * 100}%` }}
            />
          </div>
          <span className="font-mono text-xs font-bold text-amber-300">+{node.xpReward} XP</span>
        </div>

        {step === 'learn' && (
          <div className="glass-card animate-pop-in space-y-5 rounded-3xl p-6 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> Step 1 of 3 · Meet {chord.shortName}
            </div>
            <h2 className="text-3xl font-black text-white">{chord.name}</h2>
            <div className="flex justify-center">
              <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
                <ChordDiagram
                  chord={chord}
                  size="lg"
                  leftHanded={state.settings.handedness === 'left'}
                  baseMidis={baseMidis}
                  onPlayString={(_, midi) =>
                    synth.playMidi(midi, {
                      volume: state.settings.synthVolume,
                      concertA4: state.settings.concertPitchHz,
                    })
                  }
                />
              </div>
            </div>
            <p className="mx-auto max-w-md text-sm text-zinc-300">{chord.tip}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() =>
                  synth.strumChord(chord, {
                    volume: state.settings.synthVolume,
                    baseMidis,
                    concertA4: state.settings.concertPitchHz,
                  })
                }
                className="btn-3d inline-flex items-center gap-2 rounded-2xl border-b-4 border-sky-700 bg-sky-400 px-6 py-3 text-sm font-black text-zinc-950"
              >
                <Volume2 className="h-4 w-4" /> Hear {chord.shortName}
              </button>
              <button
                type="button"
                onClick={() => setStep('strum3')}
                className="btn-3d inline-flex items-center gap-1.5 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-7 py-3 text-sm font-black text-zinc-950"
              >
                I&apos;ve Got It <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {step === 'strum3' && (
          <div className="glass-card animate-pop-in space-y-4 rounded-3xl p-6 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-300">
              Step 2 of 3 · Play {chord.shortName} 3 Clean Times
            </div>

            <MicStatusBanner
              status={mic.status}
              errorMessage={mic.errorMessage}
              rms={mic.rms}
              onStart={mic.start}
              onStop={mic.stop}
              onCalibrate={mic.calibrate}
              compact
            />

            <div className="flex items-center justify-center gap-3 py-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl transition ${
                    i < hits
                      ? 'animate-pop-in bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/30'
                      : 'bg-white/10 text-zinc-500'
                  }`}
                >
                  <CheckCircle2 className="h-6 w-6" />
                </div>
              ))}
            </div>

            <div className="flex justify-center">
              <ChordDiagram
                chord={chord}
                size="md"
                leftHanded={state.settings.handedness === 'left'}
                baseMidis={baseMidis}
                noteStatuses={liveMatch?.noteStatuses}
              />
            </div>

            <p className="text-xs text-zinc-300">
              {liveMatch ? liveMatch.diagnosticHint : `Strum ${chord.shortName} clearly into your mic!`}
            </p>

            <button
              type="button"
              onClick={() => {
                const next = hits + 1;
                setHits(next);
                setScores((arr) => [...arr, 85]);
                synth.playBeatHitTick(true);
                if (next >= 3) setStep('highway');
              }}
              className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-zinc-200 hover:bg-white/15"
            >
              Practicing silently? Count Strum ({hits}/3)
            </button>
          </div>
        )}

        {step === 'highway' && (
          <ScrollingHighway
            song={miniSong}
            embedded
            backLabel="Skip"
            onBack={() => {
              const avg =
                scores.length > 0
                  ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
                  : 85;
              onComplete(avg);
              setStep('done');
            }}
            onComplete={(acc) => {
              onComplete(Math.max(acc, 75));
              setStep('done');
            }}
          />
        )}

        {step === 'done' && (
          <LessonVictory
            title={`${chord.shortName} Unlocked!`}
            xp={node.xpReward}
            onContinue={onClose}
          />
        )}
      </div>
    </div>
  );
}

function TransitionLessonFlow({
  node,
  fromId,
  toId,
  baseMidis,
  onClose,
  onComplete,
}: {
  node: PathNode;
  fromId: string;
  toId: string;
  baseMidis: [number, number, number, number, number, number];
  onClose: () => void;
  onComplete: (accuracy: number) => void;
}) {
  const { state } = useApp();
  const fromChord = useMemo(
    () => resolvePlayableChord(fromId, state.settings.easyChordSwaps),
    [fromId, state.settings.easyChordSwaps]
  );
  const toChord = useMemo(
    () => resolvePlayableChord(toId, state.settings.easyChordSwaps),
    [toId, state.settings.easyChordSwaps]
  );
  const anchor = useMemo(
    () => analyzeChordTransition(fromChord, toChord),
    [fromChord, toChord]
  );

  const [step, setStep] = useState<'coach' | 'highway' | 'done'>('coach');

  const miniSong: SongItem = useMemo(
    () => ({
      id: `lesson-${node.id}`,
      title: `${fromChord.shortName} ↔ ${toChord.shortName} Flow`,
      artist: 'Anchor Switch Drill',
      genre: 'Lesson',
      difficulty: 1,
      bpm: 74,
      timeSignature: '4/4',
      mode: 'chords',
      key: fromChord.root,
      recommendedStage: node.unitId,
      strumPatternId: 'quarters',
      chordsUsed: [fromId, toId],
      chordEvents: [
        { bar: 0, beat: 0, durationBeats: 4, chordId: fromId, cue: 'Start clean' },
        { bar: 1, beat: 0, durationBeats: 4, chordId: toId, cue: anchor.keepPositionNote },
        { bar: 2, beat: 0, durationBeats: 4, chordId: fromId, cue: 'Switch smooth!' },
        { bar: 3, beat: 0, durationBeats: 4, chordId: toId, cue: 'Keep anchor glued!' },
        { bar: 4, beat: 0, durationBeats: 4, chordId: fromId, cue: 'Home chord!' },
      ],
      description: '',
    }),
    [node.id, node.unitId, fromId, toId, fromChord.shortName, fromChord.root, toChord.shortName, anchor.keepPositionNote]
  );

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0b0d17] p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit lesson"
            className="rounded-xl bg-white/10 p-2 text-zinc-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
              style={{ width: step === 'coach' ? '33%' : step === 'highway' ? '66%' : '100%' }}
            />
          </div>
          <span className="font-mono text-xs font-bold text-amber-300">+{node.xpReward} XP</span>
        </div>

        {step === 'coach' && (
          <div className="glass-card animate-pop-in space-y-5 rounded-3xl p-6 text-center">
            <h2 className="text-2xl font-black text-white">
              {fromChord.shortName} ↔ {toChord.shortName}
            </h2>
            <p className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-xs font-semibold text-sky-200">
              {anchor.keepPositionNote} {anchor.coachingTip}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {[fromChord, toChord].map((c) => (
                <div
                  key={c.id}
                  onClick={() =>
                    synth.strumChord(c, {
                      volume: state.settings.synthVolume,
                      baseMidis,
                      concertA4: state.settings.concertPitchHz,
                    })
                  }
                  className="flex cursor-pointer flex-col items-center rounded-2xl border border-white/10 bg-black/30 p-3"
                >
                  <div className="mb-1 text-lg font-black text-white">{c.shortName}</div>
                  <ChordDiagram
                    chord={c}
                    size="sm"
                    leftHanded={state.settings.handedness === 'left'}
                    baseMidis={baseMidis}
                    anchorStrings={anchor.anchorFingers.map((a) => a.stringIndex)}
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setStep('highway')}
              className="btn-3d inline-flex items-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-8 py-3.5 text-sm font-black text-zinc-950"
            >
              Play Switch Highway <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {step === 'highway' && (
          <ScrollingHighway
            song={miniSong}
            embedded
            backLabel="Finish"
            onBack={() => {
              onComplete(85);
              setStep('done');
            }}
            onComplete={(acc) => {
              onComplete(Math.max(acc, 78));
              setStep('done');
            }}
          />
        )}

        {step === 'done' && (
          <LessonVictory
            title="Switch Mastered!"
            xp={node.xpReward}
            onContinue={onClose}
          />
        )}
      </div>
    </div>
  );
}

function LessonVictory({
  title,
  xp,
  onContinue,
}: {
  title: string;
  xp: number;
  onContinue: () => void;
}) {
  return (
    <div className="glass-card animate-pop-in relative overflow-hidden rounded-3xl p-8 text-center">
      {/* Subtle confetti burst */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around">
        {['#34d399', '#fbbf24', '#22d3ee', '#a78bfa', '#fb7185', '#fbbf24'].map((c, i) => (
          <span
            key={i}
            className="animate-confetti h-3 w-3 rounded-sm"
            style={{ backgroundColor: c, animationDelay: `${i * 75}ms` }}
          />
        ))}
      </div>
      <div className="mb-3 flex justify-center gap-2">
        {[1, 2, 3].map((n) => (
          <Star
            key={n}
            className="h-11 w-11 fill-amber-400 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]"
          />
        ))}
      </div>
      <h2 className="text-3xl font-black text-white">{title}</h2>
      <p className="mt-1 font-mono text-base font-bold text-amber-300">+{xp} XP earned!</p>
      <button
        type="button"
        onClick={onContinue}
        className="btn-3d mt-6 inline-flex items-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-8 py-3.5 text-sm font-black text-zinc-950"
      >
        Back to Path <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
