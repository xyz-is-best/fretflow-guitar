import { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, CheckCircle2, RotateCcw, Crosshair, Music } from 'lucide-react';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { useWakeLock } from '../hooks/useWakeLock';
import { MicStatusBanner } from '../components/MicStatusBanner';
import { TUNINGS, freqToCentsOff, getTuningById } from '../music/musicTheory';
import { synth } from '../audio/synth';

type TunerMode = 'auto' | 'manual' | 'chromatic';

export function TunerPage() {
  const { state, updateSettings, logSession, completeLesson } = useApp();
  const mic = useMic({ chordDetection: false, pitchDetection: true });
  useWakeLock(mic.status === 'active');

  const tuning = useMemo(
    () => getTuningById(state.settings.tuningId, state.settings.concertPitchHz),
    [state.settings.tuningId, state.settings.concertPitchHz]
  );

  const [tunerMode, setTunerMode] = useState<TunerMode>('auto');
  const [selectedIdx, setSelectedIdx] = useState(0); // 0 = low E .. 5 = high e
  const [tunedStrings, setTunedStrings] = useState<number[]>([]);
  const [loggedRun, setLoggedRun] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef<{ idx: number; since: number } | null>(null);
  const tunedRef = useRef<number[]>([]);
  tunedRef.current = tunedStrings;
  const loggedRef = useRef(false);
  loggedRef.current = loggedRun;

  // Pick nearest string automatically when autoMode is on
  const activeString = useMemo(() => {
    if (tunerMode === 'manual' || !mic.pitch) {
      return tuning.strings[selectedIdx] ?? tuning.strings[0];
    }
    let best = tuning.strings[0];
    let minAbs = Math.abs(freqToCentsOff(mic.pitch.frequency, best.freq));
    for (const s of tuning.strings) {
      const diff = Math.abs(freqToCentsOff(mic.pitch.frequency, s.freq));
      if (diff < minAbs) {
        minAbs = diff;
        best = s;
      }
    }
    return best;
  }, [tunerMode, mic.pitch, selectedIdx, tuning.strings]);

  // Real (unclamped) cents offset against target string (or nearest chromatic pitch)
  const rawCentsOff = useMemo(() => {
    if (!mic.pitch) return 0;
    if (tunerMode === 'chromatic') return mic.pitch.cents;
    return freqToCentsOff(mic.pitch.frequency, activeString.freq);
  }, [mic.pitch, tunerMode, activeString.freq]);

  const isFarFromTarget =
    tunerMode !== 'chromatic' && mic.pitch !== null && Math.abs(rawCentsOff) > 55;
  const centsOff = Math.max(-50, Math.min(50, rawCentsOff));

  const displayNote =
    tunerMode === 'chromatic'
      ? mic.pitch?.noteName ?? '—'
      : isFarFromTarget && mic.pitch
      ? mic.pitch.noteName
      : activeString.note;
  const displayOctave =
    tunerMode === 'chromatic'
      ? mic.pitch?.octave ?? ''
      : isFarFromTarget && mic.pitch
      ? mic.pitch.octave
      : activeString.octave;

  const inTune = mic.pitch !== null && Math.abs(rawCentsOff) <= 5.5;
  const nearTune = mic.pitch !== null && Math.abs(rawCentsOff) <= 15;

  // Reset tuned indicators when switching tuning preset
  useEffect(() => {
    setTunedStrings([]);
    setLoggedRun(false);
    holdStartRef.current = null;
    setHoldProgress(0);
  }, [tuning.id]);

  // Timer-driven hold lock-in (StrictMode-safe: zero side effects inside state updaters!)
  useEffect(() => {
    if (tunerMode === 'chromatic' || !inTune || !mic.pitch) {
      holdStartRef.current = null;
      setHoldProgress(0);
      return;
    }

    const idx = activeString.index;
    if (tunedRef.current.includes(idx)) {
      setHoldProgress(100);
      return;
    }

    if (!holdStartRef.current || holdStartRef.current.idx !== idx) {
      holdStartRef.current = { idx, since: performance.now() };
    }

    const timer = window.setInterval(() => {
      if (!holdStartRef.current || holdStartRef.current.idx !== idx) return;
      const elapsed = performance.now() - holdStartRef.current.since;
      const pct = Math.min(100, Math.round((elapsed / 600) * 100));
      setHoldProgress(pct);

      if (elapsed >= 600 && !tunedRef.current.includes(idx)) {
        window.clearInterval(timer);
        const next = [...tunedRef.current, idx];
        tunedRef.current = next;
        setTunedStrings(next);
        synth.playBeatHitTick(true);

        if (next.length === 6 && !loggedRef.current) {
          loggedRef.current = true;
          setLoggedRun(true);
          synth.playSuccessChime();
          completeLesson('s1-tune');
          logSession({
            activity: `Tuned: ${tuning.shortName}`,
            durationSec: 60,
            accuracy: 98,
            xpEarned: 35,
          });
        }
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [tunerMode, inTune, Boolean(mic.pitch), activeString.index, completeLesson, logSession, tuning.shortName]);

  const handleReset = () => {
    setTunedStrings([]);
    tunedRef.current = [];
    setLoggedRun(false);
    loggedRef.current = false;
    holdStartRef.current = null;
    setHoldProgress(0);
  };

  const needleAngle = (centsOff / 50) * 62;

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Precision Tuner</h1>
          <p className="text-xs text-zinc-400">
            MPM autocorrelation · Sub-cent lock (±5¢ green zone)
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              ['auto', 'Auto', Crosshair],
              ['chromatic', 'Chromatic', Music],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTunerMode(id)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                tunerMode === id
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset tuned strings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
            title="Reset tuned pegs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <MicStatusBanner
        status={mic.status}
        errorMessage={mic.errorMessage}
        rms={mic.rms}
        onStart={mic.start}
        onStop={mic.stop}
        onCalibrate={mic.calibrate}
      />

      {/* Tuning Preset Selector */}
      {tunerMode !== 'chromatic' && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {TUNINGS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => updateSettings({ tuningId: t.id })}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                tuning.id === t.id
                  ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
              }`}
            >
              {t.shortName}
            </button>
          ))}
        </div>
      )}

      {/* Main Arc Gauge Card */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
            inTune ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(360px circle at 50% 45%, rgba(16,185,129,0.16), transparent 65%)',
          }}
        />

        <div className="relative flex flex-col items-center">
          {/* Status badge */}
          <div
            className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase ${
              !mic.pitch
                ? 'bg-white/[0.06] text-zinc-400'
                : inTune
                ? 'bg-emerald-500/20 text-emerald-300'
                : isFarFromTarget
                ? 'bg-rose-500/20 text-rose-200'
                : rawCentsOff < 0
                ? 'bg-sky-500/15 text-sky-300'
                : 'bg-orange-500/15 text-orange-300'
            }`}
          >
            {!mic.pitch
              ? mic.status === 'active'
                ? 'Pluck any string'
                : 'Enable mic to tune'
              : inTune
              ? tunerMode === 'chromatic'
                ? 'Dead On Pitch!'
                : 'In Tune! Hold steady'
              : isFarFromTarget
              ? rawCentsOff < 0
                ? `Way Flat — Hearing ${mic.pitch.fullNote}, need ${activeString.note}${activeString.octave} ↑`
                : `Way Sharp — Hearing ${mic.pitch.fullNote}, need ${activeString.note}${activeString.octave} ↓`
              : rawCentsOff < -12
              ? 'Too Low — Tune UP ↑'
              : rawCentsOff < 0
              ? 'Slightly Flat — Tiny turn up'
              : rawCentsOff > 12
              ? 'Too High — Tune DOWN ↓'
              : 'Slightly Sharp — Tiny turn down'}
          </div>

          {/* Gauge SVG */}
          <svg viewBox="0 0 320 175" className="w-full max-w-[340px]">
            <path
              d="M 35 152 A 125 125 0 0 1 285 152"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 145 28 A 125 125 0 0 1 175 28"
              fill="none"
              stroke="#10b981"
              strokeWidth="12"
              strokeLinecap="round"
              opacity={inTune ? 1 : 0.65}
            />
            {[-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50].map((tick) => {
              const deg = (tick / 50) * 62;
              const rad = ((deg - 90) * Math.PI) / 180;
              const x1 = 160 + Math.cos(rad) * 102;
              const y1 = 152 + Math.sin(rad) * 102;
              const x2 = 160 + Math.cos(rad) * (tick === 0 ? 116 : 111);
              const y2 = 152 + Math.sin(rad) * (tick === 0 ? 116 : 111);
              return (
                <line
                  key={tick}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={tick === 0 ? '#34d399' : 'rgba(148,163,184,0.45)'}
                  strokeWidth={tick === 0 ? 3 : 1.5}
                />
              );
            })}
            <text x="38" y="138" fill="#94a3b8" fontSize="14" fontWeight="700">
              ♭
            </text>
            <text x="273" y="138" fill="#94a3b8" fontSize="14" fontWeight="700">
              ♯
            </text>

            <g
              transform={`rotate(${mic.pitch ? needleAngle : 0} 160 152)`}
              style={{ transition: 'transform 70ms linear' }}
            >
              <line
                x1="160"
                y1="152"
                x2="160"
                y2="34"
                stroke={!mic.pitch ? '#475569' : inTune ? '#10b981' : nearTune ? '#fbbf24' : '#f43f5e'}
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
            <circle cx="160" cy="152" r="9" fill="#e2e8f0" />
            <circle cx="160" cy="152" r="4" fill="#090b10" />
          </svg>

          {/* Note Readout */}
          <div className="-mt-3 text-center">
            <div className="flex items-baseline justify-center gap-1.5">
              <span
                className={`text-6xl font-black tracking-tight ${
                  !mic.pitch
                    ? 'text-zinc-500'
                    : inTune
                    ? 'text-emerald-300'
                    : isFarFromTarget
                    ? 'text-rose-300'
                    : 'text-white'
                }`}
              >
                {displayNote}
              </span>
              <span className="text-2xl font-bold text-zinc-500">{displayOctave}</span>
            </div>

            <div className="mt-1 flex flex-wrap items-center justify-center gap-4 font-mono text-xs text-zinc-400">
              <span>
                {mic.pitch
                  ? `${mic.pitch.frequency.toFixed(1)} Hz`
                  : tunerMode === 'chromatic'
                  ? `A4 = ${state.settings.concertPitchHz} Hz`
                  : `Target ${activeString.freq.toFixed(1)} Hz`}
              </span>
              <span
                className={
                  !mic.pitch
                    ? 'text-zinc-500'
                    : inTune
                    ? 'font-bold text-emerald-300'
                    : isFarFromTarget
                    ? 'font-bold text-rose-300'
                    : 'text-amber-300'
                }
              >
                {mic.pitch
                  ? `${rawCentsOff >= 0 ? '+' : ''}${Math.round(rawCentsOff)}¢`
                  : '0¢'}
              </span>
              {mic.pitch && (
                <span>Clarity {Math.round(mic.pitch.clarity * 100)}%</span>
              )}
            </div>

            {tunerMode !== 'chromatic' && inTune && !tunedStrings.includes(activeString.index) && (
              <div className="mx-auto mt-3 h-1.5 w-36 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Headstock String Selector */}
      {tunerMode !== 'chromatic' && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-white">
              Strings ({tunedStrings.length}/6 locked)
            </h2>
            <span className="text-[11px] text-zinc-400">Tap any peg to hear reference tone</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
            {tuning.strings.map((s) => {
              const isTarget = activeString.index === s.index;
              const isDone = tunedStrings.includes(s.index);
              return (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => {
                    setTunerMode('manual');
                    setSelectedIdx(s.index);
                    synth.playNote(s.freq, { durationSec: 2.4, volume: state.settings.synthVolume });
                  }}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border p-3.5 transition ${
                    isDone
                      ? 'border-emerald-400/50 bg-emerald-500/15'
                      : isTarget
                      ? 'border-amber-400/60 bg-amber-400/12'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  {isDone && (
                    <CheckCircle2 className="absolute top-2 right-2 h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span className="text-[10px] font-semibold text-zinc-400">
                    String {s.stringNumber}
                  </span>
                  <span className="mt-0.5 text-2xl font-black text-white">{s.note}</span>
                  <span className="font-mono text-[10px] text-zinc-500">{s.freq.toFixed(0)} Hz</span>
                  <Volume2 className="mt-1.5 h-3 w-3 text-zinc-500" />
                </button>
              );
            })}
          </div>

          {tunedStrings.length === 6 && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-3 text-sm font-semibold text-emerald-200">
              <span>All 6 strings locked in green! (+35 XP)</span>
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            </div>
          )}
        </section>
      )}

      {/* Reference Pitch Calibration */}
      <section className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div>
          <div className="text-xs font-bold text-zinc-200">Reference Pitch (A4)</div>
          <div className="text-[11px] text-zinc-400">
            Standard is 440 Hz. Adjust if jamming with older recordings.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease reference pitch"
            onClick={() =>
              updateSettings({ concertPitchHz: Math.max(430, state.settings.concertPitchHz - 1) })
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-base font-bold text-white hover:bg-white/20"
          >
            −
          </button>
          <span className="w-16 text-center font-mono text-sm font-bold text-amber-300">
            {state.settings.concertPitchHz} Hz
          </span>
          <button
            type="button"
            aria-label="Increase reference pitch"
            onClick={() =>
              updateSettings({ concertPitchHz: Math.min(448, state.settings.concertPitchHz + 1) })
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-base font-bold text-white hover:bg-white/20"
          >
            +
          </button>
        </div>
      </section>
    </div>
  );
}
