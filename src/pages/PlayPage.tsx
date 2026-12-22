import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Volume2,
  Repeat,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  ArrowLeft,
  Sliders,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { useWakeLock } from '../hooks/useWakeLock';
import { MicStatusBanner } from '../components/MicStatusBanner';
import { ChordDiagram } from '../components/ChordDiagram';
import { SONG_LIBRARY, getSongById } from '../data/curriculum';
import {
  CHORD_LIBRARY,
  getChordById,
  getEffectiveBaseMidis,
  getStrumPatternById,
  hasEasySwap,
  pcToEnharmonic,
  resolvePlayableChord,
} from '../music/musicTheory';
import { scoreChordAgainstChroma } from '../audio/chordDetector';
import { synth } from '../audio/synth';
import type { SongChordEvent, SongItem } from '../types';

const SONG_LESSON_MAP: Record<string, string> = {
  'four-chord-anthem': 's2-song-axis',
  'ode-to-joy': 's3-melody',
  'twelve-bar-blues-a': 's3-blues',
  'midnight-rising': 's3-waltz',
  'garage-rock-riff': 's4-power',
  greensleeves: 's5-greensleeves',
};

export function PlayPage() {
  const {
    state,
    navIntent,
    clearNavIntent,
    recordSongResult,
    addCustomSong,
    deleteCustomSong,
    completeLesson,
  } = useApp();

  const allSongs = useMemo(
    () => [...SONG_LIBRARY, ...state.customSongs],
    [state.customSongs]
  );

  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);

  // Builder form state
  const [newTitle, setNewTitle] = useState('');
  const [newBpm, setNewBpm] = useState(84);
  const [newChordsText, setNewChordsText] = useState('G, D, Em, C');
  const [builderError, setBuilderError] = useState<string | null>(null);

  useEffect(() => {
    if (!navIntent || navIntent.tab !== 'play' || !navIntent.payload) return;
    if (navIntent.payload.songId) {
      setSelectedSongId(navIntent.payload.songId);
    }
    clearNavIntent();
  }, [navIntent, clearNavIntent]);

  const activeSong = useMemo(
    () => (selectedSongId ? getSongById(selectedSongId, state.customSongs) ?? null : null),
    [selectedSongId, state.customSongs]
  );

  const handleCreateCustomSong = () => {
    const rawTokens = newChordsText
      .split(/[\s,|\-–]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const invalid: string[] = [];
    const validIds: string[] = [];

    for (const tok of rawTokens) {
      const found = CHORD_LIBRARY.find((c) => c.id.toLowerCase() === tok.toLowerCase());
      if (found) validIds.push(found.id);
      else invalid.push(tok);
    }

    if (invalid.length > 0) {
      setBuilderError(`Unknown chord${invalid.length > 1 ? 's' : ''}: ${invalid.join(', ')}`);
      return;
    }
    if (validIds.length < 2) {
      setBuilderError('Enter at least 2 chords (e.g. G, D, Em, C).');
      return;
    }

    setBuilderError(null);
    const events: SongChordEvent[] = validIds.map((chordId, idx) => ({
      bar: idx,
      beat: 0,
      durationBeats: 4,
      chordId,
      cue: `Bar ${idx + 1}`,
    }));
    const uniqueChords = Array.from(new Set(validIds));
    const song: SongItem = {
      id: `custom-${Date.now()}`,
      title: newTitle.trim() || `${validIds.slice(0, 4).join('–')} Loop`,
      artist: 'Custom Practice Loop',
      genre: 'Custom',
      difficulty: 2,
      bpm: Math.max(45, Math.min(180, newBpm)),
      timeSignature: '4/4',
      mode: 'chords',
      key: getChordById(uniqueChords[0]).root,
      recommendedStage: 1,
      strumPatternId: 'folk',
      chordsUsed: uniqueChords,
      chordEvents: events,
      description: 'Custom chord progression with live Wait Mode and accuracy coaching.',
    };
    addCustomSong(song);
    setShowBuilder(false);
    setNewTitle('');
    setSelectedSongId(song.id);
  };

  if (activeSong) {
    return (
      <SongPlayerView
        key={activeSong.id}
        song={activeSong}
        onBack={() => setSelectedSongId(null)}
        onComplete={(acc, bpm, dur) => {
          recordSongResult(activeSong.id, acc, bpm, dur);
          const lessonId = SONG_LESSON_MAP[activeSong.id];
          if (acc >= 80 && lessonId) {
            completeLesson(lessonId);
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Songs &amp; Riffs</h1>
          <p className="text-xs text-zinc-400">
            Wait Mode listens until you nail each chord/note · Groove Mode tests real timing
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowBuilder((v) => !v);
            setBuilderError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300"
        >
          <Plus className="h-3.5 w-3.5" /> Custom Loop
        </button>
      </div>

      {showBuilder && (
        <section className="glass-card space-y-3 rounded-3xl p-4">
          <div className="text-sm font-bold text-white">Build Any Chord Progression</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Title (e.g. Campfire Jam)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <input
              type="text"
              placeholder="Chords (e.g. Am, Fmaj7, C, G)"
              value={newChordsText}
              onChange={(e) => {
                setNewChordsText(e.target.value);
                if (builderError) setBuilderError(null);
              }}
              className="rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={45}
                max={180}
                value={newBpm}
                onChange={(e) => setNewBpm(Number(e.target.value))}
                aria-label="Tempo in BPM"
                className="w-20 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 font-mono text-xs text-white"
              />
              <span className="text-xs text-zinc-400">BPM</span>
              <button
                type="button"
                onClick={handleCreateCustomSong}
                className="ml-auto rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Create
              </button>
            </div>
          </div>
          {builderError && (
            <p className="text-xs font-semibold text-rose-300">{builderError}</p>
          )}
          <p className="text-[11px] text-zinc-500">
            Supports all {CHORD_LIBRARY.length} built-in chords: Em, Am, G, C, D, Cadd9, Fmaj7, F, Bm, A7, D7, E7, E5, G5...
          </p>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {allSongs.map((song) => {
          const card = state.cards[`song:${song.id}`];
          const isCustom = song.id.startsWith('custom-');
          return (
            <div
              key={song.id}
              onClick={() => setSelectedSongId(song.id)}
              className="group glass-subtle relative flex cursor-pointer flex-col justify-between gap-3 rounded-2xl p-4 transition hover:border-amber-400/40 hover:bg-white/[0.06]"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white group-hover:text-amber-200">
                        {song.title}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          song.mode === 'tab'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-400/15 text-amber-300'
                        }`}
                      >
                        {song.mode}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {song.artist} · {song.bpm} BPM · {song.timeSignature}
                    </div>
                  </div>
                  {isCustom && (
                    <button
                      type="button"
                      aria-label={`Delete ${song.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCustomSong(song.id);
                      }}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-zinc-400">{song.description}</p>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex flex-wrap gap-1">
                  {song.chordsUsed.map((cid) => (
                    <span
                      key={cid}
                      className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-zinc-200"
                    >
                      {cid}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  {card?.bestAccuracy ? (
                    <span className="text-emerald-300">Best {card.bestAccuracy}%</span>
                  ) : (
                    <span className="text-zinc-500">Tier {song.difficulty}</span>
                  )}
                  <ChevronRight className="h-4 w-4 text-zinc-500 group-hover:text-amber-300" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SongPlayerView({
  song,
  onBack,
  onComplete,
}: {
  song: SongItem;
  onBack: () => void;
  onComplete: (accuracyPct: number, bpm: number, durationSec: number) => void;
}) {
  const { state, updateSettings } = useApp();
  const isTab = song.mode === 'tab';
  const events = isTab ? song.tabEvents ?? [] : song.chordEvents ?? [];
  const songHasBarreSwaps = useMemo(
    () => !isTab && song.chordsUsed.some((id) => hasEasySwap(id)),
    [isTab, song.chordsUsed]
  );
  const candidateChords = useMemo(
    () => song.chordsUsed.map((id) => resolvePlayableChord(id, state.settings.easyChordSwaps)),
    [song.chordsUsed, state.settings.easyChordSwaps]
  );

  const baseMidis = useMemo(
    () => getEffectiveBaseMidis(state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  const mic = useMic({
    chordDetection: !isTab,
    pitchDetection: isTab,
    candidateChords: isTab ? undefined : candidateChords,
  });

  const [playMode, setPlayMode] = useState<'wait' | 'groove'>('wait');
  const [tempoPct, setTempoPct] = useState(100);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStart, setLoopStart] = useState(0);
  const [loopEnd, setLoopEnd] = useState(Math.max(0, events.length - 1));
  const [backingSynth, setBackingSynth] = useState(true);
  const [running, setRunning] = useState(false);
  const [countingIn, setCountingIn] = useState<number | null>(null);
  const [eventIdx, setEventIdx] = useState(0);
  const [beatInEvent, setBeatInEvent] = useState(0);
  const [strumStepIdx, setStrumStepIdx] = useState(-1);
  const [hits, setHits] = useState<number[]>([]);
  const [sessionDone, setSessionDone] = useState<{ accuracy: number; nextBpm?: number } | null>(null);

  useWakeLock(running || mic.status === 'active');

  const startedAtRef = useRef<number>(0);
  const lastHitAtRef = useRef<number>(0);
  const peakInBarRef = useRef<number>(0);
  const hitsRef = useRef<number[]>([]);
  hitsRef.current = hits;
  const eventIdxRef = useRef(0);
  eventIdxRef.current = eventIdx;
  const backingSynthRef = useRef(backingSynth);
  backingSynthRef.current = backingSynth;
  const activeTabNoteRef = useRef<HTMLDivElement | null>(null);

  const effectiveBpm = Math.round((song.bpm * tempoPct) / 100);
  const strumPattern = useMemo(
    () => getStrumPatternById(song.strumPatternId),
    [song.strumPatternId]
  );

  const currentChordEvent = !isTab ? (song.chordEvents ?? [])[eventIdx] : undefined;
  const currentTabEvent = isTab ? (song.tabEvents ?? [])[eventIdx] : undefined;
  const currentChord = currentChordEvent
    ? resolvePlayableChord(currentChordEvent.chordId, state.settings.easyChordSwaps)
    : null;

  // Auto-scroll active TAB note smoothly into view
  useEffect(() => {
    if (isTab && activeTabNoteRef.current) {
      activeTabNoteRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [isTab, eventIdx]);

  const finishRun = (recordedHits: number[]) => {
    setRunning(false);
    setCountingIn(null);
    setStrumStepIdx(-1);
    const accuracy =
      recordedHits.length > 0
        ? Math.round(recordedHits.reduce((a, b) => a + b, 0) / recordedHits.length)
        : 0;
    const durationSec = Math.max(
      15,
      Math.round((performance.now() - (startedAtRef.current || performance.now())) / 1000)
    );
    onComplete(accuracy, effectiveBpm, durationSec);
    synth.playSuccessChime();
    let nextBpm: number | undefined;
    if (state.settings.autoAdvanceBpm && accuracy >= 88 && tempoPct < 120) {
      nextBpm = Math.round((song.bpm * Math.min(120, tempoPct + 5)) / 100);
    }
    setSessionDone({ accuracy, nextBpm });
  };

  const advanceEvent = (hitScore: number) => {
    const nextHits = [...hitsRef.current, hitScore];
    hitsRef.current = nextHits;
    setHits(nextHits);
    peakInBarRef.current = 0;

    const maxIdx = loopEnabled ? Math.min(events.length - 1, loopEnd) : events.length - 1;
    const minIdx = loopEnabled ? Math.max(0, Math.min(loopStart, maxIdx)) : 0;

    if (eventIdxRef.current >= maxIdx) {
      if (loopEnabled) {
        eventIdxRef.current = minIdx;
        setEventIdx(minIdx);
      } else {
        finishRun(nextHits);
      }
    } else {
      const next = eventIdxRef.current + 1;
      eventIdxRef.current = next;
      setEventIdx(next);
    }
  };

  // Single memoized chord match (passes bassContext + baseMidis for Capo & Dsus2/Asus4!)
  const liveChordMatch = useMemo(() => {
    if (isTab || !currentChord || !mic.chordFrame || mic.status !== 'active') return null;
    return scoreChordAgainstChroma(
      mic.chordFrame.chroma,
      currentChord,
      {
        bassPc: mic.chordFrame.bassPc,
        bassEnergyByPc: mic.chordFrame.bassEnergyByPc,
      },
      baseMidis
    );
  }, [isTab, currentChord, mic.chordFrame, mic.status, baseMidis]);

  // Live microphone match evaluator
  const liveScore = useMemo(() => {
    if (mic.status !== 'active') return 0;
    if (isTab && currentTabEvent) {
      if (!mic.pitch) return 0;
      const semitoneDiff = Math.abs(mic.pitch.midi - (currentTabEvent.midi + state.settings.capoFret));
      if (semitoneDiff === 0) {
        const centPenalty = Math.max(0, Math.abs(mic.pitch.cents) - 6) * 1.6;
        return Math.max(60, Math.round(100 - centPenalty));
      }
      return 0;
    }
    return liveChordMatch?.score ?? 0;
  }, [mic.status, mic.pitch, isTab, currentTabEvent, liveChordMatch, state.settings.capoFret]);

  // Track peak clarity inside each Groove Mode bar (never samples decayed end-of-bar silence!)
  useEffect(() => {
    if (running && playMode === 'groove' && liveScore > peakInBarRef.current) {
      peakInBarRef.current = liveScore;
    }
  }, [running, playMode, liveScore]);

  const liveNoteStatuses = liveChordMatch?.noteStatuses;

  // Refs to keep Groove Mode & Wait Mode closures fresh without restarting timers!
  const micStatusRef = useRef(mic.status);
  micStatusRef.current = mic.status;
  const advanceEventRef = useRef(advanceEvent);
  advanceEventRef.current = advanceEvent;
  const currentChordRef = useRef(currentChord);
  currentChordRef.current = currentChord;
  const currentTabRef = useRef(currentTabEvent);
  currentTabRef.current = currentTabEvent;
  const baseMidisRef = useRef(baseMidis);
  baseMidisRef.current = baseMidis;
  const effectiveBpmRef = useRef(effectiveBpm);
  effectiveBpmRef.current = effectiveBpm;

  // Wait Mode auto-advance — latched onset (380ms) works reliably for BOTH chord & TAB repeats!
  const prevTargetKeyRef = useRef<string>('');
  const lastChordOnsetRef = useRef(0);
  const lastTabRmsRef = useRef(0);
  const lastTabOnsetRef = useRef(0);

  useEffect(() => {
    if (!running || playMode !== 'wait' || countingIn !== null || mic.status !== 'active') return;
    const now = performance.now();

    if (isTab) {
      const prevR = lastTabRmsRef.current;
      lastTabRmsRef.current = mic.rms;
      if (mic.rms > state.settings.noiseGate * 1.6 && mic.rms - prevR > Math.max(0.008, prevR * 0.45)) {
        lastTabOnsetRef.current = now;
      }
    } else if (mic.chordFrame?.onsetDetected) {
      lastChordOnsetRef.current = now;
    }

    const threshold = isTab ? 72 : 66;
    const targetKey = isTab
      ? `t:${currentTabEvent?.midi ?? -1}`
      : `c:${currentChord?.id ?? ''}`;
    const isRepeat = targetKey === prevTargetKeyRef.current;
    const needFreshOnset = isRepeat && hitsRef.current.length > 0;
    const hasRecentOnset = isTab
      ? now - lastTabOnsetRef.current <= 380
      : now - lastChordOnsetRef.current <= 380;
    const onsetReady = needFreshOnset ? hasRecentOnset : mic.rms > state.settings.noiseGate;

    if (liveScore >= threshold && onsetReady && now - lastHitAtRef.current > 440) {
      lastHitAtRef.current = now;
      lastChordOnsetRef.current = 0;
      lastTabOnsetRef.current = 0;
      prevTargetKeyRef.current = targetKey;
      synth.playBeatHitTick(liveScore >= 85);
      advanceEventRef.current(liveScore);
    }
  }, [running, playMode, countingIn, mic.status, mic.rms, mic.chordFrame, liveScore, isTab, currentTabEvent, currentChord, state.settings.noiseGate, eventIdx]);

  // Groove Mode: Web Audio clock-aligned beat/strum/advance scheduler
  useEffect(() => {
    if (!running || playMode !== 'groove' || countingIn !== null) return;
    const ev = events[eventIdx];
    if (!ev) return;

    const bpmNow = effectiveBpmRef.current;
    const beats = Math.max(1, Math.round(ev.durationBeats));
    const beatMs = 60000 / bpmNow;
    const totalMs = (60000 / bpmNow) * ev.durationBeats;
    const timeouts: number[] = [];

    peakInBarRef.current = 0;
    setBeatInEvent(0);

    const ctx = synth.getContext();
    const startAudio = ctx.currentTime + 0.03;

    if (backingSynthRef.current) {
      if (isTab && currentTabRef.current) {
        synth.playMidi(currentTabRef.current.midi + state.settings.capoFret, {
          volume: state.settings.synthVolume * 0.7,
          durationSec: totalMs / 1000,
          concertA4: state.settings.concertPitchHz,
          startTime: startAudio,
        });
      } else if (currentChordRef.current) {
        synth.strumChord(currentChordRef.current, {
          volume: state.settings.synthVolume * 0.55,
          durationSec: totalMs / 1000,
          baseMidis: baseMidisRef.current,
          concertA4: state.settings.concertPitchHz,
          startTime: startAudio,
        });
      }
    }

    for (let b = 0; b < beats; b++) {
      synth.playMetronomeClick(b === 0, {
        sound: state.settings.metronomeSound,
        volume: state.settings.metronomeVolume * 0.65,
        startTime: startAudio + (b * beatMs) / 1000,
      });
      timeouts.push(
        window.setTimeout(() => {
          setBeatInEvent(b);
        }, b * beatMs + 30)
      );
    }

    if (!isTab) {
      const stepCount = strumPattern.steps.length;
      const stepMs = totalMs / stepCount;
      for (let s = 0; s < stepCount; s++) {
        timeouts.push(window.setTimeout(() => setStrumStepIdx(s), s * stepMs + 30));
      }
    }

    // Advance event using ref-fresh mic.status + peak-in-bar clarity (zero fake 55% floor!)
    timeouts.push(
      window.setTimeout(() => {
        const score = micStatusRef.current === 'active' ? peakInBarRef.current : 100;
        advanceEventRef.current(score);
      }, totalMs + 30)
    );

    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, [running, playMode, countingIn, eventIdx, isTab]);

  // 1-2-3-4 count-in before Groove Mode begins
  useEffect(() => {
    if (!running || playMode !== 'groove' || countingIn === null) return;
    const beatMs = 60000 / effectiveBpm;
    synth.playMetronomeClick(countingIn === 1, {
      sound: state.settings.metronomeSound,
      volume: state.settings.metronomeVolume * 0.75,
    });
    const t = window.setTimeout(() => {
      if (countingIn >= (song.timeSignature === '3/4' ? 3 : 4)) {
        setCountingIn(null);
      } else {
        setCountingIn(countingIn + 1);
      }
    }, beatMs);
    return () => window.clearTimeout(t);
  }, [running, playMode, countingIn, effectiveBpm, song.timeSignature, state.settings.metronomeSound, state.settings.metronomeVolume]);

  const startPlay = () => {
    setSessionDone(null);
    hitsRef.current = [];
    setHits([]);
    const startIdx = loopEnabled ? loopStart : 0;
    eventIdxRef.current = startIdx;
    setEventIdx(startIdx);
    prevTargetKeyRef.current = '';
    peakInBarRef.current = 0;
    startedAtRef.current = performance.now();
    lastHitAtRef.current = 0;
    setCountingIn(playMode === 'groove' ? 1 : null);
    setRunning(true);
    if (mic.status !== 'active') {
      void mic.start();
    }
  };

  const resetPlay = () => {
    setRunning(false);
    setCountingIn(null);
    setStrumStepIdx(-1);
    setBeatInEvent(0);
    eventIdxRef.current = loopEnabled ? loopStart : 0;
    setEventIdx(loopEnabled ? loopStart : 0);
    hitsRef.current = [];
    setHits([]);
    setSessionDone(null);
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            onBack();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Songs
        </button>

        <div className="text-center">
          <h1 className="text-base font-extrabold text-white">{song.title}</h1>
          <p className="text-[11px] text-zinc-400">
            {effectiveBpm} BPM · {song.timeSignature} · Key of {song.key}
            {state.settings.capoFret > 0 ? ` · Capo ${state.settings.capoFret}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setLoopEnabled((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            loopEnabled
              ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
              : 'border-white/10 bg-white/5 text-zinc-400'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" /> A-B Loop
        </button>
      </div>

      {loopEnabled && (
        <div className="glass-subtle flex flex-wrap items-center justify-center gap-3 rounded-xl px-3 py-2 text-xs text-zinc-300">
          <label className="flex items-center gap-1.5">
            From step
            <select
              value={loopStart}
              onChange={(e) => {
                const v = Number(e.target.value);
                setLoopStart(v);
                if (v > loopEnd) setLoopEnd(v);
              }}
              className="rounded-lg bg-zinc-900 px-2 py-1 font-mono text-white"
            >
              {events.map((_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            To step
            <select
              value={loopEnd}
              onChange={(e) => setLoopEnd(Math.max(loopStart, Number(e.target.value)))}
              className="rounded-lg bg-zinc-900 px-2 py-1 font-mono text-white"
            >
              {events.map((_, i) => (
                <option key={i} value={i} disabled={i < loopStart}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <MicStatusBanner
        status={mic.status}
        errorMessage={mic.errorMessage}
        rms={mic.rms}
        onStart={mic.start}
        onStop={mic.stop}
        onCalibrate={mic.calibrate}
        compact
      />

      {/* Mode & Tempo Controls */}
      <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
        <div className="flex rounded-xl bg-black/40 p-1">
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setCountingIn(null);
              setPlayMode('wait');
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              playMode === 'wait' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            Wait Mode
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setCountingIn(null);
              setPlayMode('groove');
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              playMode === 'groove' ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            Groove Mode
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-300">
          <Sliders className="h-3.5 w-3.5 text-zinc-500" />
          <input
            type="range"
            min={50}
            max={120}
            step={5}
            value={tempoPct}
            aria-label="Playback speed percentage"
            onChange={(e) => setTempoPct(Number(e.target.value))}
            className="w-24 accent-amber-400"
          />
          <span className="w-10 font-mono font-bold text-amber-300">{tempoPct}%</span>
        </div>

        <button
          type="button"
          onClick={() => setBackingSynth((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
            backingSynth ? 'bg-sky-500/20 text-sky-300' : 'bg-white/5 text-zinc-500'
          }`}
        >
          <Volume2 className="h-3.5 w-3.5" /> Guide Audio
        </button>

        {songHasBarreSwaps && (
          <button
            type="button"
            onClick={() =>
              updateSettings({ easyChordSwaps: !state.settings.easyChordSwaps })
            }
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
              state.settings.easyChordSwaps
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/5 text-zinc-400'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {state.settings.easyChordSwaps ? 'Easy Swaps ON' : 'Full Barres'}
          </button>
        )}
      </div>

      {/* Main Play Stage */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-5">
        {countingIn !== null && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Count In
            </div>
            <div className="font-mono text-7xl font-black text-white">{countingIn}</div>
          </div>
        )}

        <div className="mb-3 flex items-center justify-between text-[11px] text-zinc-400">
          <span>
            Step {Math.min(eventIdx + 1, events.length)} / {events.length}
          </span>
          {running && playMode === 'groove' && currentChordEvent && (
            <div className="flex items-center gap-1.5">
              {Array.from({ length: Math.max(1, Math.round(currentChordEvent.durationBeats)) }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full transition ${
                    beatInEvent === i ? 'scale-125 bg-amber-400' : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          )}
          <span className="font-mono text-emerald-300">
            Match: {mic.status === 'active' ? `${liveScore}%` : '—'}
          </span>
        </div>

        <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-150"
            style={{ width: `${((eventIdx + 1) / Math.max(1, events.length)) * 100}%` }}
          />
        </div>

        {!isTab && currentChord ? (
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-around">
            <div className="flex flex-col items-center">
              <div className="mb-1 text-xs font-bold uppercase tracking-wider text-amber-300">
                {playMode === 'wait' ? 'Play This Chord' : 'Now Playing'}
              </div>
              <div className="text-4xl font-black text-white">{currentChord.shortName}</div>
              <div className="mb-3 text-xs text-zinc-400">
                {currentChordEvent?.cue ?? currentChord.name}
              </div>
              <ChordDiagram
                chord={currentChord}
                size="md"
                leftHanded={state.settings.handedness === 'left'}
                baseMidis={baseMidis}
                noteStatuses={liveNoteStatuses}
                onPlayString={(_, midi) =>
                  synth.playMidi(midi, {
                    volume: state.settings.synthVolume,
                    concertA4: state.settings.concertPitchHz,
                  })
                }
              />
              <button
                type="button"
                onClick={() =>
                  synth.strumChord(currentChord, {
                    volume: state.settings.synthVolume,
                    baseMidis,
                    concertA4: state.settings.concertPitchHz,
                  })
                }
                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-white/15"
              >
                <Volume2 className="h-3 w-3 text-amber-300" /> Hear Chord
              </button>
            </div>

            <div className="w-full max-w-xs space-y-4">
              <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Strum Pattern · {strumPattern.name}
                </div>
                <div className="mt-2 flex items-center justify-between gap-1">
                  {strumPattern.steps.map((step, i) => {
                    const active = running && playMode === 'groove' && strumStepIdx === i;
                    return (
                      <div
                        key={i}
                        className={`flex h-9 flex-1 items-center justify-center rounded-lg font-mono text-xs font-black transition ${
                          active
                            ? 'scale-110 bg-amber-400 text-zinc-950 shadow'
                            : step === 'D'
                            ? 'bg-amber-400/20 text-amber-300'
                            : step === 'U'
                            ? 'bg-sky-400/20 text-sky-300'
                            : 'bg-white/[0.03] text-zinc-600'
                        }`}
                      >
                        {step === '-' ? '·' : step}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-zinc-400">{strumPattern.tip}</p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Coming Up Next
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(song.chordEvents ?? []).slice(eventIdx + 1, eventIdx + 5).map((ev, i) => (
                    <div
                      key={`${ev.bar}-${i}`}
                      className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm font-bold text-zinc-300"
                    >
                      {ev.chordId}
                    </div>
                  ))}
                  {eventIdx + 1 >= events.length && (
                    <span className="text-xs text-emerald-300">Final chord!</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-sky-400/25 bg-sky-500/10 p-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Target Melody Note
                </div>
                <div className="mt-0.5 text-3xl font-black text-white">
                  {currentTabEvent
                    ? `${['E', 'A', 'D', 'G', 'B', 'e'][currentTabEvent.stringIndex]} string · Fret ${currentTabEvent.fret}`
                    : 'Done!'}
                </div>
                {currentTabEvent && (
                  <div className="text-xs text-zinc-300">
                    Note:{' '}
                    {pcToEnharmonic(currentTabEvent.midi + state.settings.capoFret, song.key)} · Heard:{' '}
                    {mic.pitch
                      ? `${mic.pitch.fullNote} (${mic.pitch.cents >= 0 ? '+' : ''}${Math.round(mic.pitch.cents)}¢)`
                      : '—'}
                  </div>
                )}
              </div>
              {currentTabEvent && (
                <button
                  type="button"
                  aria-label="Play target melody note"
                  onClick={() =>
                    synth.playMidi(currentTabEvent.midi + state.settings.capoFret, {
                      volume: state.settings.synthVolume,
                      concertA4: state.settings.concertPitchHz,
                    })
                  }
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-amber-300 hover:bg-white/20"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-4">
              <div className="flex min-w-max flex-col gap-2 font-mono text-xs">
                {[5, 4, 3, 2, 1, 0].map((sIdx) => (
                  <div key={sIdx} className="flex items-center gap-2">
                    <span className="w-5 text-right font-bold text-zinc-500">
                      {['E', 'A', 'D', 'G', 'B', 'e'][sIdx]}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(song.tabEvents ?? []).map((ev, i) => {
                        const isCur = i === eventIdx;
                        const isDone = i < eventIdx;
                        const isThisString = ev.stringIndex === sIdx;
                        return (
                          <div
                            key={i}
                            ref={isCur && sIdx === 5 ? activeTabNoteRef : null}
                            className={`flex h-7 w-9 items-center justify-center rounded-lg border text-xs font-bold transition ${
                              isCur && isThisString
                                ? 'scale-110 border-amber-400 bg-amber-400 text-zinc-950 shadow'
                                : isDone && isThisString
                                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                : isThisString
                                ? 'border-white/15 bg-white/10 text-white'
                                : 'border-transparent text-zinc-700'
                            }`}
                          >
                            {isThisString ? ev.fret : '—'}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Transport Controls */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={resetPlay}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10"
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </button>

          <button
            type="button"
            onClick={() => {
              if (running) {
                setRunning(false);
                setCountingIn(null);
              } else {
                startPlay();
              }
            }}
            className={`inline-flex items-center gap-2 rounded-2xl px-7 py-3 text-sm font-bold transition ${
              running
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
            }`}
          >
            {running ? (
              <>
                <Pause className="h-4 w-4 fill-current" /> Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" /> Start {playMode === 'wait' ? 'Wait Mode' : 'Groove'}
              </>
            )}
          </button>

          {running && playMode === 'wait' && (
            <button
              type="button"
              onClick={() => advanceEvent(80)}
              className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
            >
              Skip / Next →
            </button>
          )}
        </div>

        {sessionDone && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-100">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Run Complete · {sessionDone.accuracy}% accuracy logged!
            </div>
            {sessionDone.nextBpm && (
              <button
                type="button"
                onClick={() => {
                  setTempoPct((t) => Math.min(120, t + 5));
                  resetPlay();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1 font-bold text-zinc-950"
              >
                <Sparkles className="h-3.5 w-3.5" /> Level up to {sessionDone.nextBpm} BPM
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
