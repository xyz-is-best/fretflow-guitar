import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Volume2,
  Ear,
  Grid3X3,
  Timer,
  Crosshair,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { useWakeLock } from '../hooks/useWakeLock';
import { MicStatusBanner } from '../components/MicStatusBanner';
import { FretboardView } from '../components/FretboardView';
import {
  EAR_INTERVALS,
  NOTE_NAMES,
  SCALES,
  getEffectiveBaseMidis,
  midiToFreq,
  noteNameToPc,
  pcToEnharmonic,
} from '../music/musicTheory';
import { PrecisionBeatScheduler, type Subdivision } from '../audio/scheduler';
import { synth } from '../audio/synth';
import type { NoteName } from '../types';

type LabTool = 'metronome' | 'scales' | 'ear' | 'fretboard';

export function LabPage() {
  const { state, navIntent, clearNavIntent, logSession, completeLesson } = useApp();
  const [tool, setTool] = useState<LabTool>('metronome');
  const [scaleId, setScaleId] = useState('minor_pentatonic');
  const [scaleRoot, setScaleRoot] = useState<NoteName>('A');
  const [showBoxPattern, setShowBoxPattern] = useState(true);

  const baseMidis = useMemo(
    () => getEffectiveBaseMidis(state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  useEffect(() => {
    if (!navIntent || navIntent.tab !== 'lab' || !navIntent.payload) return;
    const p = navIntent.payload;
    if (p.tool === 'metronome' || p.tool === 'scales' || p.tool === 'ear' || p.tool === 'fretboard') {
      setTool(p.tool);
    }
    if (p.scaleId) setScaleId(p.scaleId);
    clearNavIntent();
  }, [navIntent, clearNavIntent]);

  const mic = useMic({ chordDetection: false, pitchDetection: true });
  const pendingTimersRef = useRef<number[]>([]);

  const clearPendingTimers = () => {
    pendingTimersRef.current.forEach((id) => window.clearTimeout(id));
    pendingTimersRef.current = [];
  };

  useEffect(() => () => clearPendingTimers(), []);

  // --- Tool 1: Sample-Accurate Web Audio Lookahead Metronome ---
  const [bpm, setBpm] = useState(84);
  const [beatsPerBar, setBeatsPerBar] = useState<3 | 4 | 6>(4);
  const [subdivision, setSubdivision] = useState<Subdivision>(1);
  const [muteFourthBar, setMuteFourthBar] = useState(false);
  const [metroOn, setMetroOn] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(-1);
  const [isMutedBar, setIsMutedBar] = useState(false);
  const [lastTimingMs, setLastTimingMs] = useState<number | null>(null);
  const [timingHistory, setTimingHistory] = useState<number[]>([]);
  const tapTimesRef = useRef<number[]>([]);
  const schedulerRef = useRef<PrecisionBeatScheduler | null>(null);
  const lastOnsetRmsRef = useRef(0);
  const lastHitMsRef = useRef(0);

  useWakeLock(metroOn || mic.status === 'active');

  useEffect(() => {
    if (!metroOn) {
      schedulerRef.current?.stop();
      schedulerRef.current = null;
      setCurrentBeat(-1);
      setIsMutedBar(false);
      return;
    }

    const sched = new PrecisionBeatScheduler({
      bpm,
      beatsPerBar,
      subdivision,
      sound: state.settings.metronomeSound,
      volume: state.settings.metronomeVolume,
      muteEveryFourthBar: muteFourthBar,
      onBeat: ({ beatInBar, subStep, isMutedBar: muted }) => {
        if (subStep === 0) {
          setCurrentBeat(beatInBar);
          setIsMutedBar(muted);
        }
      },
    });
    schedulerRef.current = sched;
    sched.start();

    return () => {
      sched.stop();
    };
    // Intentionally recreate only on start/stop toggle — live option updates go via updateOptions!
  }, [metroOn]);

  useEffect(() => {
    schedulerRef.current?.updateOptions({
      bpm,
      beatsPerBar,
      subdivision,
      sound: state.settings.metronomeSound,
      volume: state.settings.metronomeVolume,
      muteEveryFourthBar: muteFourthBar,
    });
  }, [bpm, beatsPerBar, subdivision, muteFourthBar, state.settings.metronomeSound, state.settings.metronomeVolume]);

  // Measure live strum/clap timing against hardware-scheduled beat timestamps (ignores speaker ducked frames!)
  useEffect(() => {
    if (!metroOn || mic.status !== 'active' || mic.isDucked || !schedulerRef.current) return;
    const prev = lastOnsetRmsRef.current;
    lastOnsetRmsRef.current = mic.rms;
    const now = performance.now();
    const beats = schedulerRef.current.lastBeatPerfTimes;
    if (
      beats.length > 0 &&
      mic.rms > state.settings.noiseGate * 2.2 &&
      mic.rms - prev > 0.015 &&
      now - lastHitMsRef.current > 240
    ) {
      lastHitMsRef.current = now;
      let closestDelta = now - beats[beats.length - 1];
      for (const bt of beats) {
        const d = now - bt;
        if (Math.abs(d) < Math.abs(closestDelta)) closestDelta = d;
      }
      const rounded = Math.round(closestDelta);
      setLastTimingMs(rounded);
      setTimingHistory((h) => [...h.slice(-11), rounded]);
    }
  }, [mic.rms, mic.status, mic.isDucked, metroOn, state.settings.noiseGate]);

  const handleTapTempo = () => {
    const now = performance.now();
    const arr = tapTimesRef.current.filter((t) => now - t < 2500);
    arr.push(now);
    tapTimesRef.current = arr;
    if (arr.length >= 2) {
      const diffs = [];
      for (let i = 1; i < arr.length; i++) diffs.push(arr[i] - arr[i - 1]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      setBpm(Math.max(40, Math.min(220, Math.round(60000 / avg))));
    }
  };

  const timingLockPct = useMemo(() => {
    if (timingHistory.length === 0) return 0;
    const tight = timingHistory.filter((d) => Math.abs(d) <= 45).length;
    return Math.round((tight / timingHistory.length) * 100);
  }, [timingHistory]);

  // --- Tool 2: Scales + Box 1 Finger Pattern Overlay ---
  const activeScale = useMemo(
    () => SCALES.find((s) => s.id === scaleId) ?? SCALES[0],
    [scaleId]
  );
  const scaleRootPc = noteNameToPc(scaleRoot);
  const scalePcs = useMemo(
    () => activeScale.intervals.map((i) => (scaleRootPc + i) % 12),
    [activeScale, scaleRootPc]
  );

  // Compute real Box 1 fret coordinates (handles D/Eb/E/F cleanly including open fret 0!)
  const boxPatternCoords = useMemo(() => {
    if (!showBoxPattern) return undefined;
    const lowERootFret = ((scaleRootPc - (baseMidis[0] % 12)) + 12) % 12;
    const buildAt = (anchor: number) =>
      activeScale.patternOffsets
        .map((p) => ({
          stringIndex: p.stringIndex,
          fret: anchor + p.offset,
          finger: p.finger,
        }))
        .filter((c) => c.fret >= 0 && c.fret <= 12);

    const primary = buildAt(lowERootFret);
    const minNeeded = Math.ceil(activeScale.patternOffsets.length * 0.75);
    if (primary.length >= minNeeded) return primary;

    const shiftedUp = buildAt(lowERootFret + 12);
    if (shiftedUp.length > primary.length) return shiftedUp;
    return primary;
  }, [showBoxPattern, activeScale, scaleRootPc, baseMidis]);

  const playScalePreview = () => {
    clearPendingTimers();
    const baseMidi = 45 + ((scaleRootPc - 9 + 12) % 12);
    activeScale.intervals.concat([12]).forEach((semi, idx) => {
      const freq = midiToFreq(baseMidi + semi, state.settings.concertPitchHz);
      const id = window.setTimeout(() => {
        synth.playNote(freq, { volume: state.settings.synthVolume * 0.72, durationSec: 0.7 });
      }, idx * 230);
      pendingTimersRef.current.push(id);
    });
  };

  const markScalePracticed = () => {
    logSession({
      activity: `Scale: ${scaleRoot} ${activeScale.shortName}`,
      durationSec: 120,
      accuracy: 90,
      xpEarned: 30,
    });
    if (scaleId === 'minor_pentatonic') completeLesson('s5-pent');
    if (scaleId === 'blues') completeLesson('s5-blues-scale');
    synth.playSuccessChime();
  };

  // --- Tool 3: Ear Training (Zero stale-state bugs + button lockout after guess!) ---
  const [earKind, setEarKind] = useState<'quality' | 'interval'>('quality');
  const [earPrompt, setEarPrompt] = useState<{
    rootMidi: number;
    answer: string;
    extra?: number;
  }>({ rootMidi: 55, answer: 'Major' });
  const [earResult, setEarResult] = useState<string | null>(null);
  const [earLocked, setEarLocked] = useState(true);
  const [earPlayed, setEarPlayed] = useState(false);
  const [earStreak, setEarStreak] = useState(0);

  const playEarSound = (prompt = earPrompt, kind = earKind) => {
    clearPendingTimers();
    setEarPlayed(true);
    setEarLocked(false);
    if (kind === 'quality') {
      const third = prompt.answer === 'Minor' ? 3 : 4;
      [0, third, 7].forEach((semi, i) => {
        const id = window.setTimeout(() => {
          synth.playMidi(prompt.rootMidi + semi, {
            volume: state.settings.synthVolume * 0.65,
            durationSec: 1.7,
            concertA4: state.settings.concertPitchHz,
          });
        }, i * 32);
        pendingTimersRef.current.push(id);
      });
    } else {
      const semi = prompt.extra ?? 7;
      synth.playMidi(prompt.rootMidi, {
        volume: state.settings.synthVolume * 0.7,
        durationSec: 1.1,
        concertA4: state.settings.concertPitchHz,
      });
      const id = window.setTimeout(() => {
        synth.playMidi(prompt.rootMidi + semi, {
          volume: state.settings.synthVolume * 0.7,
          durationSec: 1.3,
          concertA4: state.settings.concertPitchHz,
        });
      }, 520);
      pendingTimersRef.current.push(id);
    }
  };

  const nextEarQuestion = (kind = earKind) => {
    setEarResult(null);
    setEarLocked(false);
    const rootMidi = 48 + Math.floor(Math.random() * 12);
    if (kind === 'quality') {
      const answer = Math.random() > 0.5 ? 'Major' : 'Minor';
      const q = { rootMidi, answer };
      setEarPrompt(q);
      playEarSound(q, kind);
    } else {
      const choice = EAR_INTERVALS[1 + Math.floor(Math.random() * (EAR_INTERVALS.length - 1))];
      const q = { rootMidi, answer: choice.name, extra: choice.semitones };
      setEarPrompt(q);
      playEarSound(q, kind);
    }
  };

  const guessEar = (guess: string) => {
    if (earLocked) return;
    setEarLocked(true);
    if (guess === earPrompt.answer) {
      const nextStreak = earStreak + 1;
      setEarStreak(nextStreak);
      setEarResult(`Spot on! That was ${earPrompt.answer}.`);
      synth.playBeatHitTick(true);
      if (nextStreak >= 5) {
        completeLesson('s2-ear-1');
      }
      if (nextStreak % 5 === 0) {
        logSession({ activity: 'Ear Training', durationSec: 60, accuracy: 95, xpEarned: 30 });
      }
    } else {
      setEarStreak(0);
      setEarResult(`Close — that was ${earPrompt.answer}. Hit New Sound to continue!`);
      synth.playBeatHitTick(false);
    }
  };

  // --- Tool 4: Fretboard Note Trainer ---
  const [quizPos, setQuizPos] = useState<{ stringIndex: number; fret: number }>({
    stringIndex: 0,
    fret: 5,
  });
  const [quizMsg, setQuizMsg] = useState<string | null>(null);
  const [quizStreak, setQuizStreak] = useState(0);
  const quizLockedRef = useRef(false);

  const targetNotePc = (baseMidis[quizPos.stringIndex] + quizPos.fret) % 12;
  const targetNoteName = pcToEnharmonic(targetNotePc);

  const rollNextFret = () => {
    quizLockedRef.current = false;
    setQuizPos({
      stringIndex: Math.floor(Math.random() * 6),
      fret: 1 + Math.floor(Math.random() * 11),
    });
    setQuizMsg(null);
  };

  useEffect(() => {
    if (tool !== 'fretboard' || mic.status !== 'active' || !mic.pitch || quizLockedRef.current) return;
    if (mic.pitch.pitchClass === targetNotePc && Math.abs(mic.pitch.cents) < 25) {
      quizLockedRef.current = true;
      setQuizStreak((s) => s + 1);
      setQuizMsg(`Nailed ${targetNoteName}!`);
      synth.playBeatHitTick(true);
      const t = window.setTimeout(rollNextFret, 850);
      pendingTimersRef.current.push(t);
    }
  }, [tool, mic.status, mic.pitch, targetNotePc, targetNoteName]);

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h1 className="text-xl font-extrabold text-white">Practice Lab</h1>
        <p className="text-xs text-zinc-400">
          Hardware-clock metronome, scale boxes, ear training &amp; fretboard recall
        </p>
      </div>

      {/* Tool Tabs */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-white/[0.04] p-1">
        {(
          [
            ['metronome', 'Rhythm', Timer],
            ['scales', 'Scales', Grid3X3],
            ['ear', 'Ear', Ear],
            ['fretboard', 'Quiz', Crosshair],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTool(id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition ${
              tool === id ? 'bg-amber-400 text-zinc-950 shadow' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* METRONOME & RHYTHM TIMING */}
      {tool === 'metronome' && (
        <div className="space-y-4">
          <MicStatusBanner
            status={mic.status}
            errorMessage={mic.errorMessage}
            rms={mic.rms}
            onStart={mic.start}
            onStop={mic.stop}
            onCalibrate={mic.calibrate}
            compact
          />

          <section className="glass-card space-y-5 rounded-3xl p-6 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {Array.from({ length: beatsPerBar }).map((_, i) => (
                <div
                  key={i}
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl font-mono text-base font-black transition-all ${
                    isMutedBar
                      ? 'bg-white/[0.04] text-zinc-600 ring-1 ring-amber-400/25'
                      : currentBeat === i
                      ? i === 0
                        ? 'animate-beat-pop bg-amber-400 text-zinc-950 shadow-lg shadow-amber-500/30'
                        : beatsPerBar === 6 && i === 3
                        ? 'animate-beat-pop bg-sky-400 text-zinc-950'
                        : 'animate-beat-pop bg-emerald-400 text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-500'
                  }`}
                >
                  {i + 1}
                </div>
              ))}
            </div>

            {isMutedBar && (
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Silent Bar — Hold the pulse internally!
              </div>
            )}

            <div>
              <div className="font-mono text-6xl font-black text-white">{bpm}</div>
              <div className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
                Beats Per Minute · Web Audio Clock
              </div>
            </div>

            <div className="mx-auto max-w-sm space-y-3">
              <input
                type="range"
                min={40}
                max={220}
                value={bpm}
                aria-label="Tempo BPM"
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
              <div className="flex flex-wrap items-center justify-center gap-2">
                {[-5, -1, +1, +5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setBpm((b) => Math.max(40, Math.min(220, b + d)))}
                    className="h-10 min-w-[44px] rounded-xl border border-white/10 bg-white/5 px-3 font-mono text-xs font-bold text-zinc-200 hover:bg-white/10"
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className="h-10 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 text-xs font-bold text-amber-300"
                >
                  Tap Tempo
                </button>
              </div>
            </div>

            {/* Time Sig & Subdivision */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {([3, 4, 6] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBeatsPerBar(b)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold ${
                    beatsPerBar === b ? 'bg-white/15 text-white' : 'text-zinc-500'
                  }`}
                >
                  {b === 6 ? '6/8' : `${b}/4`}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-white/10" />
              {([
                [1, 'Quarter'],
                [2, '8ths'],
                [3, 'Triplet'],
              ] as Array<[Subdivision, string]>).map(([s, lbl]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubdivision(s)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                    subdivision === s
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={muteFourthBar}
                onChange={(e) => setMuteFourthBar(e.target.checked)}
                className="h-4 w-4 accent-amber-400"
              />
              Pro drill: Silence every 4th bar (builds internal clock)
            </label>

            <div>
              <button
                type="button"
                onClick={() => {
                  setMetroOn((v) => !v);
                  setTimingHistory([]);
                  setLastTimingMs(null);
                }}
                className={`inline-flex items-center gap-2 rounded-2xl px-8 py-3.5 text-sm font-bold transition ${
                  metroOn ? 'bg-rose-500 text-white' : 'bg-amber-400 text-zinc-950'
                }`}
              >
                {metroOn ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                {metroOn ? 'Stop Metronome' : 'Start Metronome'}
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 text-xs">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="font-semibold">Live Beat Lock</span>
                <span className="font-mono text-emerald-300">
                  {timingHistory.length > 0 ? `${timingLockPct}% tight (±45ms)` : 'Strum with the click'}
                </span>
              </div>
              {lastTimingMs !== null && (
                <div className="mt-2 font-mono text-sm font-bold">
                  <span
                    className={
                      Math.abs(lastTimingMs) <= 30
                        ? 'text-emerald-300'
                        : Math.abs(lastTimingMs) <= 60
                        ? 'text-amber-300'
                        : 'text-rose-300'
                    }
                  >
                    {Math.abs(lastTimingMs) <= 20
                      ? `DEAD ON (${lastTimingMs}ms)`
                      : lastTimingMs < 0
                      ? `${Math.abs(lastTimingMs)}ms EARLY`
                      : `${lastTimingMs}ms LATE`}
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* SCALES & INTERACTIVE FRETBOARD */}
      {tool === 'scales' && (
        <div className="space-y-4">
          <MicStatusBanner
            status={mic.status}
            errorMessage={mic.errorMessage}
            rms={mic.rms}
            onStart={mic.start}
            onStop={mic.stop}
            onCalibrate={mic.calibrate}
            compact
          />

          <section className="glass-card space-y-4 rounded-3xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-white">
                  {scaleRoot} {activeScale.name}
                </h2>
                <p className="text-xs text-zinc-400">
                  {activeScale.mood} · {activeScale.useFor}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBoxPattern((v) => !v)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                    showBoxPattern
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-zinc-300'
                  }`}
                >
                  {showBoxPattern ? 'Box 1 Fingers' : 'All Notes'}
                </button>
                <button
                  type="button"
                  onClick={playScalePreview}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Hear Scale
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pb-1">
              {NOTE_NAMES.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setScaleRoot(n)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                    scaleRoot === n
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SCALES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScaleId(s.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    scaleId === s.id
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400'
                  }`}
                >
                  {s.shortName}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-2">
              <FretboardView
                highlightPcs={scalePcs}
                rootPc={scaleRootPc}
                keyHint={scaleRoot}
                fingerPattern={boxPatternCoords}
                activeMidi={mic.pitch?.midi ?? null}
                baseMidis={baseMidis}
                leftHanded={state.settings.handedness === 'left'}
                concertA4={state.settings.concertPitchHz}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-zinc-400">
                Amber = Root ({scaleRoot}). Numbers 1–4 = recommended left-hand fingers.
              </p>
              <button
                type="button"
                onClick={markScalePracticed}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Log Scale Practice
              </button>
            </div>
          </section>
        </div>
      )}

      {/* EAR TRAINING */}
      {tool === 'ear' && (
        <section className="glass-card space-y-5 rounded-3xl p-6 text-center">
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEarKind('quality');
                nextEarQuestion('quality');
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                earKind === 'quality' ? 'bg-amber-400 text-zinc-950' : 'bg-white/5 text-zinc-300'
              }`}
            >
              Major vs Minor
            </button>
            <button
              type="button"
              onClick={() => {
                setEarKind('interval');
                nextEarQuestion('interval');
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                earKind === 'interval' ? 'bg-amber-400 text-zinc-950' : 'bg-white/5 text-zinc-300'
              }`}
            >
              Intervals
            </button>
          </div>

          <div className="text-xs font-semibold text-amber-300">
            Streak: {earStreak} in a row
          </div>

          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => playEarSound()}
              className="inline-flex items-center gap-2 rounded-2xl bg-sky-400 px-6 py-3 text-sm font-bold text-zinc-950 hover:bg-sky-300"
            >
              <Volume2 className="h-4 w-4" /> {earPlayed ? 'Replay Sound' : 'Play Sound'}
            </button>
            <button
              type="button"
              onClick={() => nextEarQuestion()}
              className="rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
            >
              New Sound
            </button>
          </div>

          <div className="mx-auto grid max-w-md grid-cols-2 gap-2.5 sm:grid-cols-3">
            {(earKind === 'quality'
              ? ['Major', 'Minor']
              : EAR_INTERVALS.slice(1).map((i) => i.name)
            ).map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={earLocked}
                onClick={() => guessEar(opt)}
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white transition hover:border-amber-400/50 hover:bg-amber-400/10 disabled:opacity-45"
              >
                {opt}
              </button>
            ))}
          </div>

          {earResult && (
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> {earResult}
            </div>
          )}
        </section>
      )}

      {/* FRETBOARD NOTE QUIZ */}
      {tool === 'fretboard' && (
        <div className="space-y-4">
          <MicStatusBanner
            status={mic.status}
            errorMessage={mic.errorMessage}
            rms={mic.rms}
            onStart={mic.start}
            onStop={mic.stop}
            onCalibrate={mic.calibrate}
            compact
          />

          <section className="glass-card space-y-4 rounded-3xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Name or Play This Fret</h2>
                <p className="text-xs text-zinc-400">
                  {['Low E', 'A', 'D', 'G', 'B', 'High e'][quizPos.stringIndex]} string · Fret{' '}
                  {quizPos.fret}
                </p>
              </div>
              <span className="rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
                Streak: {quizStreak}
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-2">
              <FretboardView
                targetPos={quizPos}
                showNoteNames={false}
                activeMidi={mic.pitch?.midi ?? null}
                baseMidis={baseMidis}
                leftHanded={state.settings.handedness === 'left'}
                concertA4={state.settings.concertPitchHz}
              />
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {NOTE_NAMES.map((note) => (
                <button
                  key={note}
                  type="button"
                  onClick={() => {
                    if (note === targetNoteName) {
                      setQuizStreak((s) => s + 1);
                      setQuizMsg(`Correct! ${note}`);
                      synth.playMidi(baseMidis[quizPos.stringIndex] + quizPos.fret, {
                        concertA4: state.settings.concertPitchHz,
                      });
                      const t = window.setTimeout(rollNextFret, 700);
                      pendingTimersRef.current.push(t);
                    } else {
                      setQuizStreak(0);
                      setQuizMsg(`Not ${note} — try again!`);
                    }
                  }}
                  className="rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-white hover:border-amber-400/50 hover:bg-amber-400/10"
                >
                  {note}
                </button>
              ))}
            </div>

            {quizMsg && (
              <div className="text-center text-xs font-bold text-emerald-300">{quizMsg}</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
