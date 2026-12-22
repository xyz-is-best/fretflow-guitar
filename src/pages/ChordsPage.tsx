import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  Zap,
  CheckCircle2,
  Play,
  Square,
  Sparkles,
  RotateCcw,
  Radio,
  FlipHorizontal,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { useWakeLock } from '../hooks/useWakeLock';
import { MicStatusBanner } from '../components/MicStatusBanner';
import { ChordDiagram } from '../components/ChordDiagram';
import { TakeRecorder } from '../components/TakeRecorder';
import {
  CHORD_LIBRARY,
  NOTE_NAMES,
  analyzeChordTransition,
  getEffectiveBaseMidis,
  getSoundingChord,
  hasEasySwap,
  pcToEnharmonic,
  resolvePlayableChord,
} from '../music/musicTheory';
import { scoreChordAgainstChroma } from '../audio/chordDetector';
import { synth } from '../audio/synth';
import { getCardMasteryLevel } from '../store/sm2';

type ChordsMode = 'check' | 'changes' | 'detect';

// Exact mapping to curriculum.ts lesson IDs (prevents phantom IDs!)
const CHORD_LESSON_MAP: Record<string, string> = {
  Em: 's1-em',
  Am: 's1-am',
  D: 's1-d',
  G: 's2-g',
  C: 's2-c',
  Fmaj7: 's3-fmaj7',
  F: 's4-f-barre',
  Bm: 's4-bm',
};

const TRANSITION_LESSON_MAP: Record<string, string> = {
  'Em->Am': 's1-trans-em-am',
  'Am->Em': 's1-trans-em-am',
  'G->Cadd9': 's2-g-cadd9',
  'Cadd9->G': 's2-g-cadd9',
  'C->F': 's4-trans-c-f',
  'F->C': 's4-trans-c-f',
};

export function ChordsPage() {
  const {
    state,
    navIntent,
    clearNavIntent,
    updateSettings,
    recordChordReview,
    recordTransitionResult,
    completeLesson,
  } = useApp();

  const [mode, setMode] = useState<ChordsMode>('check');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedChordId, setSelectedChordId] = useState<string>('Em');
  const [fromChordId, setFromChordId] = useState<string>('Em');
  const [toChordId, setToChordId] = useState<string>('Am');

  const baseMidis = useMemo(
    () => getEffectiveBaseMidis(state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  useEffect(() => {
    if (!navIntent || navIntent.tab !== 'chords' || !navIntent.payload) return;
    const p = navIntent.payload;
    if (p.mode === 'check' || p.mode === 'changes' || p.mode === 'detect') {
      setMode(p.mode);
    }
    if (p.chordId) setSelectedChordId(p.chordId);
    if (p.from) setFromChordId(p.from);
    if (p.to) setToChordId(p.to);
    clearNavIntent();
  }, [navIntent, clearNavIntent]);

  const selectedChord = useMemo(
    () => resolvePlayableChord(selectedChordId, state.settings.easyChordSwaps),
    [selectedChordId, state.settings.easyChordSwaps]
  );
  const selectedHasEasySwap = hasEasySwap(selectedChordId);
  const fromChord = useMemo(
    () => resolvePlayableChord(fromChordId, state.settings.easyChordSwaps),
    [fromChordId, state.settings.easyChordSwaps]
  );
  const toChord = useMemo(
    () => resolvePlayableChord(toChordId, state.settings.easyChordSwaps),
    [toChordId, state.settings.easyChordSwaps]
  );
  const anchorInfo = useMemo(
    () => analyzeChordTransition(fromChord, toChord),
    [fromChord, toChord]
  );

  const candidateChords = useMemo(() => {
    if (mode === 'changes') return [fromChord, toChord];
    return CHORD_LIBRARY;
  }, [mode, fromChord, toChord]);

  const mic = useMic({ chordDetection: true, pitchDetection: false, candidateChords });

  const filteredChords = useMemo(() => {
    if (categoryFilter === 'all') return CHORD_LIBRARY;
    return CHORD_LIBRARY.filter((c) => c.category === categoryFilter);
  }, [categoryFilter]);

  // --- Mode 1: Single Chord Live Diagnostic (with bass disambiguation + tuning/capo!) ---
  const targetMatch = useMemo(() => {
    const gate = Math.max(0.008, state.settings.noiseGate * 1.15);
    if (!mic.chordFrame || mic.status !== 'active' || mic.rms < gate) {
      return null;
    }
    return scoreChordAgainstChroma(
      mic.chordFrame.chroma,
      selectedChord,
      {
        bassPc: mic.chordFrame.bassPc,
        bassEnergyByPc: mic.chordFrame.bassEnergyByPc,
      },
      baseMidis
    );
  }, [mic.chordFrame, mic.status, mic.rms, state.settings.noiseGate, selectedChord, baseMidis]);

  const [peakScore, setPeakScore] = useState(0);
  const [cleanPassBanner, setCleanPassBanner] = useState<string | null>(null);
  const chordOpenedAtRef = useRef(Date.now());
  const bannerTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
  }, []);

  useEffect(() => {
    setPeakScore(0);
    setCleanPassBanner(null);
    chordOpenedAtRef.current = Date.now();
  }, [selectedChordId, state.settings.capoFret, state.settings.tuningId]);

  useEffect(() => {
    if (targetMatch && targetMatch.score > peakScore) {
      setPeakScore(targetMatch.score);
    }
  }, [targetMatch, peakScore]);

  const handleSaveChordCheck = (scoreToSave: number) => {
    const elapsed = Math.max(15, Math.round((Date.now() - chordOpenedAtRef.current) / 1000));
    recordChordReview(selectedChord.id, scoreToSave, elapsed);
    if (scoreToSave >= 80) {
      synth.playSuccessChime();
      const lessonId = CHORD_LESSON_MAP[selectedChord.id];
      if (lessonId) completeLesson(lessonId);
    }
    setCleanPassBanner(`Saved ${scoreToSave}% to Spaced Repetition!`);
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setCleanPassBanner(null), 2600);
  };

  // --- Mode 2: 1-Minute Chord Changes Drill (StrictMode-safe, non-drifting timer!) ---
  const [drillRunning, setDrillRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [changesCount, setChangesCount] = useState(0);
  const [expectedSide, setExpectedSide] = useState<'from' | 'to'>('from');
  const [autoMicDetect, setAutoMicDetect] = useState(true);
  const [drillSummary, setDrillSummary] = useState<string | null>(null);

  useWakeLock(drillRunning || mic.status === 'active');

  const drillEndAtRef = useRef(0);
  const changesCountRef = useRef(0);
  const accuracyHitsRef = useRef<number[]>([]);
  const expectedSideRef = useRef<'from' | 'to'>('from');
  const lastSwitchAtRef = useRef(0);
  const lastOnsetMsRef = useRef(0);
  const fromRef = useRef(fromChord);
  const toRef = useRef(toChord);
  const recordTransRef = useRef(recordTransitionResult);
  const completeLessonRef = useRef(completeLesson);
  fromRef.current = fromChord;
  toRef.current = toChord;
  recordTransRef.current = recordTransitionResult;
  completeLessonRef.current = completeLesson;

  // Clean wall-clock countdown (never torn down by changesCount/accuracyHits updates!)
  useEffect(() => {
    if (!drillRunning) return;
    drillEndAtRef.current = Date.now() + 60_000;
    let finished = false;

    const timer = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((drillEndAtRef.current - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem <= 0 && !finished) {
        finished = true;
        window.clearInterval(timer);
        setDrillRunning(false);
        const finalCount = changesCountRef.current;
        const hits = accuracyHitsRef.current;
        const avgAcc =
          hits.length > 0
            ? Math.round(hits.reduce((a, b) => a + b, 0) / hits.length)
            : Math.min(92, 62 + finalCount);
        const fId = fromRef.current.id;
        const tId = toRef.current.id;
        recordTransRef.current(fId, tId, finalCount, avgAcc, 60);
        const lessonId = TRANSITION_LESSON_MAP[`${fId}->${tId}`];
        if (lessonId && finalCount >= 18) {
          completeLessonRef.current(lessonId);
        }
        synth.playSuccessChime();
        setDrillSummary(`${finalCount} clean changes/min · ${avgAcc}% clarity saved!`);
        setSecondsLeft(60);
      }
    }, 200);

    return () => window.clearInterval(timer);
  }, [drillRunning]);

  // Auto-advance chord counter with latched onset (380ms) + bass-aware margin check!
  useEffect(() => {
    if (!drillRunning || !autoMicDetect || !mic.chordFrame || mic.status !== 'active') return;
    const now = performance.now();
    if (mic.chordFrame.onsetDetected) {
      lastOnsetMsRef.current = now;
    }
    if (now - lastSwitchAtRef.current < 450) return;

    const isFrom = expectedSideRef.current === 'from';
    const targetChord = isFrom ? fromChord : toChord;
    const otherChord = isFrom ? toChord : fromChord;
    const bassCtx = {
      bassPc: mic.chordFrame.bassPc,
      bassEnergyByPc: mic.chordFrame.bassEnergyByPc,
    };

    const targetS = scoreChordAgainstChroma(mic.chordFrame.chroma, targetChord, bassCtx, baseMidis).score;
    const otherS = scoreChordAgainstChroma(mic.chordFrame.chroma, otherChord, bassCtx, baseMidis).score;

    const needOnset = changesCountRef.current > 0;
    const onsetOk = !needOnset || now - lastOnsetMsRef.current <= 380;

    if (onsetOk && targetS >= 66 && targetS - otherS >= 4) {
      lastSwitchAtRef.current = now;
      lastOnsetMsRef.current = 0;
      changesCountRef.current += 1;
      accuracyHitsRef.current.push(targetS);
      setChangesCount(changesCountRef.current);
      const nextSide = isFrom ? 'to' : 'from';
      expectedSideRef.current = nextSide;
      setExpectedSide(nextSide);
      synth.playBeatHitTick(targetS >= 84);
    }
  }, [drillRunning, autoMicDetect, mic.chordFrame, mic.status, fromChord, toChord, baseMidis]);

  const stopDrillCleanly = () => {
    setDrillRunning(false);
    setSecondsLeft(60);
    setChangesCount(0);
    setExpectedSide('from');
    changesCountRef.current = 0;
    accuracyHitsRef.current = [];
    expectedSideRef.current = 'from';
  };

  const startDrill = () => {
    setDrillSummary(null);
    changesCountRef.current = 0;
    accuracyHitsRef.current = [];
    expectedSideRef.current = 'from';
    lastSwitchAtRef.current = 0;
    setChangesCount(0);
    setSecondsLeft(60);
    setExpectedSide('from');
    setDrillRunning(true);
    if (autoMicDetect && mic.status !== 'active') {
      void mic.start();
    }
  };

  const manualSwitchCount = () => {
    if (!drillRunning) return;
    changesCountRef.current += 1;
    accuracyHitsRef.current.push(88);
    setChangesCount(changesCountRef.current);
    const nextSide = expectedSideRef.current === 'from' ? 'to' : 'from';
    expectedSideRef.current = nextSide;
    setExpectedSide(nextSide);
    synth.playBeatHitTick(true);
  };

  const transStat = state.transitions[`${fromChord.id}->${toChord.id}`];

  return (
    <div className="space-y-5 pb-8">
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Chord Coach</h1>
          <p className="text-xs text-zinc-400">
            String-by-string clarity feedback &amp; 1-minute anchor drills
            {state.settings.capoFret > 0 ? ` · Capo ${state.settings.capoFret}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            updateSettings({
              handedness: state.settings.handedness === 'right' ? 'left' : 'right',
            })
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10"
        >
          <FlipHorizontal className="h-3.5 w-3.5" />
          {state.settings.handedness === 'left' ? 'Lefty' : 'Righty'}
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/[0.04] p-1">
        {(
          [
            ['check', 'Chord Check'],
            ['changes', '1-Min Changes'],
            ['detect', 'Free Detect'],
          ] as Array<[ChordsMode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setDrillRunning(false);
              setMode(m);
            }}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === m
                ? 'bg-amber-400 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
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

      {/* MODE 1: CHORD LIBRARY & LIVE CHECK */}
      {mode === 'check' && (
        <div className="space-y-4">
          <section className="glass-card rounded-3xl p-5">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div className="flex flex-col items-center">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                  <ChordDiagram
                    chord={selectedChord}
                    size="lg"
                    leftHanded={state.settings.handedness === 'left'}
                    showFingers={state.settings.showFingerNumbers}
                    showNoteNames={state.settings.showNoteNamesOnDiagram}
                    noteStatuses={targetMatch?.noteStatuses}
                    baseMidis={baseMidis}
                    onPlayString={(_, midi) =>
                      synth.playMidi(midi, {
                        volume: state.settings.synthVolume,
                        concertA4: state.settings.concertPitchHz,
                      })
                    }
                  />
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      synth.strumChord(selectedChord, {
                        direction: 'down',
                        volume: state.settings.synthVolume,
                        baseMidis,
                        concertA4: state.settings.concertPitchHz,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" /> Strum
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        showNoteNamesOnDiagram: !state.settings.showNoteNamesOnDiagram,
                      })
                    }
                    className="rounded-xl border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
                  >
                    {state.settings.showNoteNamesOnDiagram ? 'Show Fingers' : 'Show Notes'}
                  </button>
                </div>
              </div>

              <div className="w-full min-w-0 flex-1 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-2xl font-black text-white">{selectedChord.name}</h2>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                        Tier {selectedChord.difficulty}
                      </span>
                    </div>
                    {selectedChord.nickname && (
                      <p className="text-xs font-medium text-amber-300">{selectedChord.nickname}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-black text-amber-300">
                      {targetMatch ? `${targetMatch.score}%` : peakScore > 0 ? `${peakScore}%` : '—'}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      {targetMatch ? 'Live match' : 'Best ring'}
                    </div>
                  </div>
                </div>

                {/* Note-by-Note Live Ring Bars */}
                <div className="space-y-2 rounded-2xl border border-white/10 bg-black/25 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                    <span>Note Ring Diagnostics</span>
                    <span className="text-zinc-500">
                      {mic.status === 'active' ? 'Strum slowly!' : 'Enable mic to score'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {(targetMatch?.noteStatuses ??
                      getSoundingChord(selectedChord, baseMidis).pitchClasses.map((pc) => ({
                        pc,
                        noteName: pcToEnharmonic(pc, selectedChord.id),
                        energy: 0,
                        status: 'missing' as const,
                      }))
                    ).map((ns) => (
                      <div
                        key={ns.pc}
                        className={`rounded-xl border px-2.5 py-2 text-center transition ${
                          !targetMatch
                            ? 'border-white/10 bg-white/[0.03]'
                            : ns.status === 'strong'
                            ? 'border-emerald-400/50 bg-emerald-500/15'
                            : ns.status === 'weak'
                            ? 'border-amber-400/40 bg-amber-500/12'
                            : 'border-rose-400/40 bg-rose-500/12'
                        }`}
                      >
                        <div className="text-sm font-black text-white">{ns.noteName}</div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/40">
                          <div
                            className={`h-full rounded-full transition-all duration-100 ${
                              ns.status === 'strong'
                                ? 'bg-emerald-400'
                                : ns.status === 'weak'
                                ? 'bg-amber-400'
                                : 'bg-rose-400'
                            }`}
                            style={{ width: `${Math.min(100, Math.round(ns.energy * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-zinc-300">
                    {targetMatch ? targetMatch.diagnosticHint : selectedChord.tip}
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-zinc-400">
                  <span className="font-semibold text-rose-300">Watch out: </span>
                  {selectedChord.commonMistake}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveChordCheck(peakScore > 0 ? peakScore : 85)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {peakScore > 0 ? `Log Best (${peakScore}%)` : 'Mark Practiced'}
                  </button>
                  {selectedHasEasySwap && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ easyChordSwaps: !state.settings.easyChordSwaps })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        state.settings.easyChordSwaps
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                          : 'border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {state.settings.easyChordSwaps ? 'Easy Swap ON' : 'Use Easy Swap'}
                    </button>
                  )}
                  {cleanPassBanner && (
                    <span className="text-xs font-semibold text-emerald-300">{cleanPassBanner}</span>
                  )}
                </div>

                <TakeRecorder />
              </div>
            </div>
          </section>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              ['all', 'All'],
              ['open', 'Open'],
              ['seventh', '7ths & Maj7'],
              ['suspended', 'Sus & Add9'],
              ['barre', 'Barre'],
              ['power', 'Power'],
            ].map(([cat, lbl]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  categoryFilter === cat
                    ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
            {filteredChords.map((c) => {
              const mastery = getCardMasteryLevel(state.cards[`chord:${c.id}`]);
              const active = c.id === selectedChordId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedChordId(c.id)}
                  className={`flex flex-col items-center rounded-2xl border px-2 py-2.5 transition ${
                    active
                      ? 'border-amber-400/70 bg-amber-400/15'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="text-sm font-black text-white">{c.shortName}</span>
                  <span
                    className={`mt-0.5 text-[10px] font-semibold capitalize ${
                      mastery === 'mastered'
                        ? 'text-emerald-300'
                        : mastery === 'solid'
                        ? 'text-sky-300'
                        : mastery === 'learning'
                        ? 'text-amber-300'
                        : 'text-zinc-500'
                    }`}
                  >
                    {mastery}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 2: 1-MINUTE CHORD CHANGES */}
      {mode === 'changes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                From Chord
              </label>
              <select
                value={fromChordId}
                onChange={(e) => setFromChordId(e.target.value)}
                disabled={drillRunning}
                className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm font-bold text-white"
              >
                {CHORD_LIBRARY.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortName} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                To Chord
              </label>
              <select
                value={toChordId}
                onChange={(e) => setToChordId(e.target.value)}
                disabled={drillRunning}
                className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm font-bold text-white"
              >
                {CHORD_LIBRARY.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortName} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-400/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-100">
            <div className="flex items-center gap-1.5 font-bold text-sky-300">
              <Sparkles className="h-3.5 w-3.5" /> Anchor Finger Coaching
            </div>
            <p className="mt-1 font-medium">{anchorInfo.keepPositionNote}</p>
            <p className="mt-0.5 text-sky-200/80">{anchorInfo.coachingTip}</p>
          </div>

          <section className="glass-card rounded-3xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="font-mono text-4xl font-black text-white">{changesCount}</div>
                <div className="text-[11px] text-zinc-400">
                  Changes · Best: {transStat?.bestChangesPerMin ?? 0}/min
                </div>
              </div>
              <div className="text-right">
                <div
                  className={`font-mono text-3xl font-black ${
                    drillRunning && secondsLeft <= 10 ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {secondsLeft}s
                </div>
                <div className="text-[11px] text-zinc-400">Target ≥ 30/min</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { side: 'from' as const, chord: fromChord },
                { side: 'to' as const, chord: toChord },
              ].map(({ side, chord }) => {
                const isNext = drillRunning && expectedSide === side;
                return (
                  <div
                    key={side}
                    onClick={() =>
                      synth.strumChord(chord, {
                        volume: state.settings.synthVolume,
                        baseMidis,
                        concertA4: state.settings.concertPitchHz,
                      })
                    }
                    className={`flex cursor-pointer flex-col items-center rounded-2xl border p-3 transition ${
                      isNext
                        ? 'scale-[1.02] border-amber-400 bg-amber-400/12 shadow-lg shadow-amber-500/15'
                        : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="text-base font-black text-white">{chord.shortName}</span>
                      {isNext && (
                        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                          PLAY
                        </span>
                      )}
                    </div>
                    <ChordDiagram
                      chord={chord}
                      size="sm"
                      leftHanded={state.settings.handedness === 'left'}
                      baseMidis={baseMidis}
                      anchorStrings={anchorInfo.anchorFingers.map((a) => a.stringIndex)}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={autoMicDetect}
                  onChange={(e) => setAutoMicDetect(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
                Auto-count with live mic
              </label>

              <div className="flex items-center gap-2">
                {drillRunning && (
                  <button
                    type="button"
                    onClick={manualSwitchCount}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/25"
                  >
                    <Zap className="h-4 w-4 text-amber-300" /> +1 Count
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (drillRunning ? stopDrillCleanly() : startDrill())}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold transition ${
                    drillRunning
                      ? 'bg-rose-500 text-white hover:bg-rose-400'
                      : 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                  }`}
                >
                  {drillRunning ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" /> Start 60s Drill
                    </>
                  )}
                </button>
              </div>
            </div>

            {drillSummary && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
                <span>{drillSummary}</span>
                <button type="button" onClick={startDrill} className="inline-flex items-center gap-1 text-emerald-300">
                  <RotateCcw className="h-3.5 w-3.5" /> Again
                </button>
              </div>
            )}
          </section>

          <div className="flex flex-wrap gap-2">
            {[
              ['Em', 'Am'],
              ['G', 'D'],
              ['G', 'Cadd9'],
              ['Am', 'C'],
              ['C', 'G'],
              ['C', 'F'],
              ['A7', 'D7'],
            ].map(([a, b]) => (
              <button
                key={`${a}-${b}`}
                type="button"
                disabled={drillRunning}
                onClick={() => {
                  setFromChordId(a);
                  setToChordId(b);
                }}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40"
              >
                {a} ↔ {b}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MODE 3: FREE CHORD DETECTOR */}
      {mode === 'detect' && (
        <section className="glass-card space-y-5 rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Radio className="h-4 w-4" /> Dual-Res Chromagram Analyzer
            </div>
            <span className="font-mono text-[11px] text-zinc-500">D2–E5 + Bass</span>
          </div>

          <div className="flex flex-col items-center gap-4 text-center">
            <div className="text-6xl font-black tracking-tight text-white">
              {mic.chordFrame?.bestMatch ? mic.chordFrame.bestMatch.chord.shortName : '—'}
            </div>
            <div className="text-sm text-zinc-400">
              {mic.chordFrame?.bestMatch
                ? `${mic.chordFrame.bestMatch.chord.name} · ${mic.chordFrame.bestMatch.score}% confidence`
                : mic.status === 'active'
                ? 'Strum any chord clearly...'
                : 'Tap Enable Mic above to recognize chords live'}
            </div>

            {mic.chordFrame?.bestMatch && (
              <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                <ChordDiagram
                  chord={mic.chordFrame.bestMatch.chord}
                  size="md"
                  leftHanded={state.settings.handedness === 'left'}
                  baseMidis={baseMidis}
                  noteStatuses={mic.chordFrame.bestMatch.noteStatuses}
                />
              </div>
            )}
          </div>

          {/* 12-Bin Live Chromagram Bars (overflow-safe on 360px phones) */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              12-Note Pitch Class Energy
            </div>
            <div className="overflow-x-auto">
              <div className="grid min-w-[300px] grid-cols-12 items-end gap-1 rounded-2xl bg-black/35 p-2.5 h-28">
                {NOTE_NAMES.map((note, pc) => {
                  const val = mic.chordFrame?.chroma[pc] ?? 0;
                  const isChordTone = mic.chordFrame?.bestMatch?.chord.pitchClasses.includes(pc);
                  return (
                    <div key={note} className="flex h-full flex-col items-center justify-end gap-1">
                      <div
                        className={`w-full rounded-t-md transition-all duration-75 ${
                          isChordTone
                            ? 'bg-emerald-400'
                            : val > 0.35
                            ? 'bg-amber-400/75'
                            : 'bg-zinc-700'
                        }`}
                        style={{ height: `${Math.max(4, Math.round(val * 100))}%` }}
                      />
                      <span className="text-[8.5px] font-bold tracking-tight text-zinc-400 sm:text-[9.5px]">
                        {note}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {mic.chordFrame && mic.chordFrame.topMatches.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {mic.chordFrame.topMatches.slice(0, 3).map((m) => (
                <div
                  key={m.chord.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-center"
                >
                  <div className="text-sm font-black text-white">{m.chord.shortName}</div>
                  <div className="font-mono text-xs text-amber-300">{m.score}%</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
