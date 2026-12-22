import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  ArrowLeft,
  Sparkles,
  Star,
  Repeat,
  Flame,
  FastForward,
} from 'lucide-react';
import type { ChordDefinition, SongItem } from '../types';
import { useApp } from '../store/appStore';
import { useMic } from '../hooks/useMic';
import { useWakeLock } from '../hooks/useWakeLock';
import { MicStatusBanner } from './MicStatusBanner';
import { ChordDiagram } from './ChordDiagram';
import {
  getEffectiveBaseMidis,
  getStrumPatternById,
  hasEasySwap,
  pcToEnharmonic,
  resolvePlayableChord,
} from '../music/musicTheory';
import { scoreChordAgainstChroma } from '../audio/chordDetector';
import { synth } from '../audio/synth';

// Rocksmith+ inspired 6-string color protocol (0=Low E bottom .. 5=High e top)
const STRING_COLORS = [
  '#f43f5e', // Low E - crimson
  '#fbbf24', // A - amber
  '#38bdf8', // D - azure
  '#fb923c', // G - orange
  '#34d399', // B - emerald
  '#a78bfa', // high e - violet
];

interface HighwayEvent {
  index: number;
  startBeat: number;
  durationBeats: number;
  chordId?: string;
  chord?: ChordDefinition;
  cue?: string;
  stringIndex?: number;
  fret?: number;
  midi?: number;
  label?: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface Popup {
  text: string;
  color: string;
  y: number;
  life: number;
}

interface ScrollingHighwayProps {
  song: SongItem;
  onBack: () => void;
  onComplete: (accuracyPct: number, bpm: number, durationSec: number, maxCombo: number) => void;
  embedded?: boolean;
  backLabel?: string;
}

export function ScrollingHighway({
  song,
  onBack,
  onComplete,
  embedded = false,
  backLabel = 'Back',
}: ScrollingHighwayProps) {
  const { state, updateSettings } = useApp();
  const isTab = song.mode === 'tab';

  const baseMidis = useMemo(
    () =>
      getEffectiveBaseMidis(
        state.settings.tuningId,
        state.settings.capoFret,
        state.settings.concertPitchHz
      ),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  const beatsPerBar = song.timeSignature === '3/4' ? 3 : song.timeSignature === '6/8' ? 6 : 4;
  const strumPattern = useMemo(
    () => getStrumPatternById(song.strumPatternId),
    [song.strumPatternId]
  );

  const songHasBarreSwaps = useMemo(
    () => !isTab && song.chordsUsed.some((id) => hasEasySwap(id)),
    [isTab, song.chordsUsed]
  );

  const highwayEvents: HighwayEvent[] = useMemo(() => {
    if (isTab) {
      return (song.tabEvents ?? []).map((ev, index) => ({
        index,
        startBeat: ev.bar * beatsPerBar + ev.beat,
        durationBeats: ev.durationBeats,
        stringIndex: ev.stringIndex,
        fret: ev.fret,
        midi: ev.midi,
        label: ev.label,
      }));
    }
    return (song.chordEvents ?? []).map((ev, index) => ({
      index,
      startBeat: ev.bar * beatsPerBar + ev.beat,
      durationBeats: ev.durationBeats,
      chordId: ev.chordId,
      chord: resolvePlayableChord(ev.chordId, state.settings.easyChordSwaps),
      cue: ev.cue,
    }));
  }, [song, isTab, beatsPerBar, state.settings.easyChordSwaps]);

  const totalBeats = useMemo(() => {
    if (highwayEvents.length === 0) return 8;
    const last = highwayEvents[highwayEvents.length - 1];
    return last.startBeat + last.durationBeats;
  }, [highwayEvents]);

  const candidateChords = useMemo(
    () => song.chordsUsed.map((id) => resolvePlayableChord(id, state.settings.easyChordSwaps)),
    [song.chordsUsed, state.settings.easyChordSwaps]
  );

  const mic = useMic({
    chordDetection: !isTab,
    pitchDetection: isTab,
    candidateChords: isTab ? undefined : candidateChords,
  });

  const [playMode, setPlayMode] = useState<'flow' | 'wait'>('flow');
  const [tempoPct, setTempoPct] = useState(100);
  const [guideAudio, setGuideAudio] = useState(true);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [running, setRunning] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(null);
  const [waitingNow, setWaitingNow] = useState(false);
  const [summary, setSummary] = useState<{
    accuracy: number;
    stars: number;
    maxCombo: number;
    nextBpm?: number;
  } | null>(null);

  useWakeLock(running || mic.status === 'active');

  const effectiveBpm = Math.round((song.bpm * tempoPct) / 100);
  const currentEv = highwayEvents[Math.min(activeIdx, Math.max(0, highwayEvents.length - 1))];
  const nextEv = highwayEvents[activeIdx + 1] ?? null;

  // Canvas & simulation state in refs for silky 60fps zero-re-render scrolling!
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadBeatRef = useRef(-3); // Starts 3 beats ahead so first block glides in!
  const runningRef = useRef(false);
  const lastFrameMsRef = useRef(0);
  const lastBeatClickedRef = useRef(-999);
  const startedAtMsRef = useRef(0);
  const hitStateRef = useRef<Map<number, 'hit' | 'miss'>>(new Map());
  const eventPeakScoreRef = useRef<Map<number, number>>(new Map());
  const sparksRef = useRef<Spark[]>([]);
  const popupsRef = useRef<Popup[]>([]);
  const flashAlphaRef = useRef(0);
  const flashColorRef = useRef('#22d3ee');
  const activeStringGlowRef = useRef<number[]>([0, 0, 0, 0, 0, 0]);
  const comboRef = useRef(0);
  const maxComboRef = useRef(0);
  const scoreRef = useRef(0);
  const waitingRef = useRef(false);
  const waitCooldownRef = useRef(0);
  const lastOnsetRef = useRef(0);
  const lastTabRmsRef = useRef(0);
  const prevTargetKeyRef = useRef('');
  const latestChromaScoreRef = useRef(0);
  const lastAudioTriggerIdxRef = useRef(-1);
  const activeIdxRef = useRef(0);
  const finishedRef = useRef(false);

  // Sync volatile settings to refs for RAF loop
  const bpmRef = useRef(effectiveBpm);
  bpmRef.current = effectiveBpm;
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const guideAudioRef = useRef(guideAudio);
  guideAudioRef.current = guideAudio;
  const loopRef = useRef(loopEnabled);
  loopRef.current = loopEnabled;
  const eventsRef = useRef(highwayEvents);
  eventsRef.current = highwayEvents;
  const baseMidisRef = useRef(baseMidis);
  baseMidisRef.current = baseMidis;
  const micStatusRef = useRef(mic.status);
  micStatusRef.current = mic.status;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Live chord/pitch match calculation
  const liveChordMatch = useMemo(() => {
    if (isTab || !currentEv?.chord || !mic.chordFrame || mic.status !== 'active') return null;
    return scoreChordAgainstChroma(
      mic.chordFrame.chroma,
      currentEv.chord,
      {
        bassPc: mic.chordFrame.bassPc,
        bassEnergyByPc: mic.chordFrame.bassEnergyByPc,
      },
      baseMidis
    );
  }, [isTab, currentEv, mic.chordFrame, mic.status, baseMidis]);

  const liveScore = useMemo(() => {
    if (mic.status !== 'active') return 0;
    if (isTab && currentEv?.midi !== undefined) {
      if (!mic.pitch) return 0;
      const diff = Math.abs(mic.pitch.midi - (currentEv.midi + state.settings.capoFret));
      if (diff === 0) {
        return Math.max(65, Math.round(100 - Math.max(0, Math.abs(mic.pitch.cents) - 8) * 1.5));
      }
      return 0;
    }
    return liveChordMatch?.score ?? 0;
  }, [mic.status, mic.pitch, isTab, currentEv, liveChordMatch, state.settings.capoFret]);

  latestChromaScoreRef.current = liveScore;

  // Track recent note/chord onset for forgiving Wait Mode & repeated-note detection
  useEffect(() => {
    if (mic.status !== 'active') return;
    const now = performance.now();
    if (isTab) {
      const prev = lastTabRmsRef.current;
      lastTabRmsRef.current = mic.rms;
      if (mic.rms > state.settings.noiseGate * 1.6 && mic.rms - prev > Math.max(0.008, prev * 0.4)) {
        lastOnsetRef.current = now;
      }
    } else if (mic.chordFrame?.onsetDetected) {
      lastOnsetRef.current = now;
    }
  }, [mic.status, mic.rms, mic.chordFrame, isTab, state.settings.noiseGate]);

  // Helper: trigger juicy burst particles + floating word on the highway!
  const spawnHitFeedback = (label: string, color: string, stringIndex?: number) => {
    const canvas = canvasRef.current;
    const w = canvas ? canvas.clientWidth : 600;
    const h = canvas ? canvas.clientHeight : 230;
    const hitX = w * 0.22;
    const topPad = 48;
    const botPad = 24;
    const laneH = Math.max(100, h - topPad - botPad);
    const y =
      stringIndex !== undefined
        ? topPad + ((5 - stringIndex) / 5) * laneH
        : topPad + laneH * 0.5;

    flashAlphaRef.current = 0.9;
    flashColorRef.current = color;
    if (stringIndex !== undefined) {
      activeStringGlowRef.current[stringIndex] = 1.0;
    } else {
      for (let i = 0; i < 6; i++) activeStringGlowRef.current[i] = 0.9;
    }

    popupsRef.current.push({ text: label, color, y: y - 16, life: 1.0 });
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.4;
      const spd = 75 + Math.random() * 140;
      sparksRef.current.push({
        x: hitX,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        color,
        life: 0.75 + Math.random() * 0.35,
        size: 3 + Math.random() * 3.5,
      });
    }
  };

  const registerEventHit = (ev: HighwayEvent, accScore: number) => {
    if (hitStateRef.current.has(ev.index)) return;
    hitStateRef.current.set(ev.index, 'hit');
    eventPeakScoreRef.current.set(ev.index, Math.max(accScore, eventPeakScoreRef.current.get(ev.index) ?? 0));

    comboRef.current += 1;
    maxComboRef.current = Math.max(maxComboRef.current, comboRef.current);
    const mult = comboRef.current >= 10 ? 3 : comboRef.current >= 5 ? 2 : 1;
    scoreRef.current += Math.round(accScore * mult);

    setCombo(comboRef.current);
    setScore(scoreRef.current);

    const lbl = accScore >= 85 ? 'PERFECT!' : accScore >= 70 ? 'GREAT!' : 'NICE!';
    const col = accScore >= 85 ? '#34d399' : '#22d3ee';
    spawnHitFeedback(lbl, col, ev.stringIndex);
    synth.playBeatHitTick(accScore >= 82);
  };

  const finishSong = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    runningRef.current = false;
    setRunning(false);
    setWaitingNow(false);
    waitingRef.current = false;
    setCountdownLabel(null);

    const evs = eventsRef.current;
    const scores = evs.map((e) => {
      if (micStatusRef.current !== 'active') return 90;
      return eventPeakScoreRef.current.get(e.index) ?? 0;
    });
    const avgAcc =
      scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    const stars = avgAcc >= 86 ? 3 : avgAcc >= 65 ? 2 : avgAcc >= 35 ? 1 : 1;
    const dur = Math.max(
      12,
      Math.round((performance.now() - (startedAtMsRef.current || performance.now())) / 1000)
    );
    const nextBpm =
      state.settings.autoAdvanceBpm && avgAcc >= 86 && tempoPct < 120
        ? Math.round((song.bpm * Math.min(120, tempoPct + 5)) / 100)
        : undefined;

    synth.playSuccessChime();
    onCompleteRef.current(avgAcc, bpmRef.current, dur, maxComboRef.current);
    setSummary({ accuracy: avgAcc, stars, maxCombo: maxComboRef.current, nextBpm });
  };

  // Continuous live scoring while highway rolls past active event!
  useEffect(() => {
    if (!running || mic.status !== 'active') return;
    const ev = highwayEvents[activeIdx];
    if (!ev) return;

    const beat = playheadBeatRef.current;
    const inWindow = beat >= ev.startBeat - 0.55 && beat <= ev.startBeat + ev.durationBeats + 0.15;

    if (liveScore > 0 && inWindow) {
      const prev = eventPeakScoreRef.current.get(ev.index) ?? 0;
      if (liveScore > prev) eventPeakScoreRef.current.set(ev.index, liveScore);
    }

    const threshold = isTab ? 72 : 64;
    const now = performance.now();

    if (playMode === 'wait' && waitingRef.current && now > waitCooldownRef.current) {
      const targetKey = isTab ? `t:${ev.midi}` : `c:${ev.chordId}`;
      const isRepeat = targetKey === prevTargetKeyRef.current && ev.index > 0;
      const onsetOk = !isRepeat || now - lastOnsetRef.current <= 420;
      if (liveScore >= threshold && onsetOk) {
        prevTargetKeyRef.current = targetKey;
        waitCooldownRef.current = now + 380;
        lastOnsetRef.current = 0;
        registerEventHit(ev, liveScore);
        waitingRef.current = false;
        setWaitingNow(false);
        // Advance highway slightly past hit line so next chord glides in smoothly!
        playheadBeatRef.current = Math.max(playheadBeatRef.current, ev.startBeat + 0.08);
      }
    } else if (playMode === 'flow' && inWindow && !hitStateRef.current.has(ev.index) && liveScore >= threshold) {
      registerEventHit(ev, liveScore);
    }
  }, [running, mic.status, liveScore, activeIdx, highwayEvents, isTab, playMode]);

  // Main 60fps Canvas Render & Clock Loop
  useEffect(() => {
    let rafId = 0;

    const drawFrame = (nowMs: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const dtSec = lastFrameMsRef.current > 0 ? Math.min(0.06, (nowMs - lastFrameMsRef.current) / 1000) : 0.016;
      lastFrameMsRef.current = nowMs;

      const evs = eventsRef.current;
      const beatsPerSec = bpmRef.current / 60;

      // Advance highway playhead when playing & NOT parked in Wait Mode
      if (runningRef.current) {
        const nextBeat = playheadBeatRef.current + dtSec * beatsPerSec;

        // Wait Mode parks the highway RIGHT on the Play Line until player hits it!
        if (playModeRef.current === 'wait') {
          const pendingEv = evs.find((e) => !hitStateRef.current.has(e.index));
          if (pendingEv && nextBeat >= pendingEv.startBeat) {
            playheadBeatRef.current = pendingEv.startBeat;
            if (!waitingRef.current) {
              waitingRef.current = true;
              setWaitingNow(true);
              if (activeIdxRef.current !== pendingEv.index) {
                activeIdxRef.current = pendingEv.index;
                setActiveIdx(pendingEv.index);
              }
              if (guideAudioRef.current && lastAudioTriggerIdxRef.current !== pendingEv.index) {
                lastAudioTriggerIdxRef.current = pendingEv.index;
                if (isTab && pendingEv.midi !== undefined) {
                  synth.playMidi(pendingEv.midi + state.settings.capoFret, {
                    volume: state.settings.synthVolume * 0.65,
                    concertA4: state.settings.concertPitchHz,
                  });
                } else if (pendingEv.chord) {
                  synth.strumChord(pendingEv.chord, {
                    volume: state.settings.synthVolume * 0.55,
                    baseMidis: baseMidisRef.current,
                    concertA4: state.settings.concertPitchHz,
                  });
                }
              }
            }
          } else {
            playheadBeatRef.current = nextBeat;
          }
        } else {
          // Flow Mode: non-stop smooth scroll!
          playheadBeatRef.current = nextBeat;
        }

        const curBeat = playheadBeatRef.current;

        // Count-in label before beat 0
        if (curBeat < 0) {
          const count = Math.ceil(Math.abs(curBeat));
          setCountdownLabel(`${count}`);
        } else {
          setCountdownLabel((prev) => (prev === null ? null : null));
        }

        // Sample-accurate metronome click on integer beats (only in Flow mode or count-in)
        const intBeat = Math.floor(curBeat);
        if (intBeat > lastBeatClickedRef.current && intBeat >= -3 && intBeat < totalBeats) {
          lastBeatClickedRef.current = intBeat;
          if (playModeRef.current === 'flow' || intBeat < 0) {
            const isBarStart = intBeat >= 0 && intBeat % beatsPerBar === 0;
            synth.playMetronomeClick(isBarStart || intBeat === -3, {
              sound: state.settings.metronomeSound,
              volume: state.settings.metronomeVolume * (intBeat < 0 ? 0.72 : 0.45),
            });
          }
        }

        // Trigger guide audio when event crosses the Play Line in Flow mode
        if (playModeRef.current === 'flow') {
          for (const ev of evs) {
            if (curBeat >= ev.startBeat && lastAudioTriggerIdxRef.current < ev.index) {
              lastAudioTriggerIdxRef.current = ev.index;
              if (activeIdxRef.current !== ev.index) {
                activeIdxRef.current = ev.index;
                setActiveIdx(ev.index);
              }
              if (guideAudioRef.current) {
                if (isTab && ev.midi !== undefined) {
                  synth.playMidi(ev.midi + state.settings.capoFret, {
                    volume: state.settings.synthVolume * 0.65,
                    durationSec: ev.durationBeats / beatsPerSec,
                    concertA4: state.settings.concertPitchHz,
                  });
                } else if (ev.chord) {
                  synth.strumChord(ev.chord, {
                    volume: state.settings.synthVolume * 0.52,
                    durationSec: ev.durationBeats / beatsPerSec,
                    baseMidis: baseMidisRef.current,
                    concertA4: state.settings.concertPitchHz,
                  });
                }
              }
            }

            // Detect missed events once past grace window (only when mic is active!)
            if (
              micStatusRef.current === 'active' &&
              !hitStateRef.current.has(ev.index) &&
              curBeat > ev.startBeat + ev.durationBeats * 0.85
            ) {
              hitStateRef.current.set(ev.index, 'miss');
              comboRef.current = 0;
              setCombo(0);
              popupsRef.current.push({ text: 'MISS', color: '#fb7185', y: 92, life: 0.9 });
            }
          }
        }

        // Progress bar %
        const pct = Math.max(0, Math.min(100, (curBeat / Math.max(1, totalBeats)) * 100));
        setProgressPct(pct);

        // End of song or seamless loop!
        if (curBeat >= totalBeats + 0.5) {
          if (loopRef.current) {
            playheadBeatRef.current = -2;
            lastBeatClickedRef.current = -999;
            lastAudioTriggerIdxRef.current = -1;
            hitStateRef.current.clear();
            eventPeakScoreRef.current.clear();
            activeIdxRef.current = 0;
            setActiveIdx(0);
          } else {
            finishSong();
          }
        }
      }

      // ================== DRAW SIMPLY-GUITAR-INSPIRED HIGHWAY ==================
      ctx.save();
      ctx.scale(dpr, dpr);

      const hitX = w * 0.22;
      const topPad = 48;
      const botPad = 26;
      const laneH = Math.max(100, h - topPad - botPad);
      const pxPerBeat = Math.max(66, Math.min(118, w * 0.145));
      const curBeat = playheadBeatRef.current;

      // 1. Vibrant stage backdrop gradient
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#3b1d8a');
      bgGrad.addColorStop(0.45, '#251a63');
      bgGrad.addColorStop(1, '#12314d');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Dark obsidian fretboard track (edge-to-edge!)
      ctx.fillStyle = '#12151f';
      ctx.fillRect(0, topPad - 6, w, laneH + 12);

      // Subtle glossy highlight rails on top & bottom edge of fretboard
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, topPad - 6, w, 2);
      ctx.fillRect(0, topPad + laneH + 4, w, 2);

      // 3. Moving vertical beat & measure bar lines
      const firstBeat = Math.max(-4, Math.floor(curBeat - 2));
      const lastBeat = Math.ceil(curBeat + (w - hitX) / pxPerBeat + 1);
      for (let b = firstBeat; b <= lastBeat; b++) {
        const x = hitX + (b - curBeat) * pxPerBeat;
        if (x < -10 || x > w + 10) continue;
        const isMeasure = b >= 0 && b % beatsPerBar === 0;
        ctx.strokeStyle = isMeasure ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.09)';
        ctx.lineWidth = isMeasure ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(x, topPad - 6);
        ctx.lineTo(x, topPad + laneH + 6);
        ctx.stroke();

        // Bar number label at bottom edge
        if (isMeasure) {
          ctx.fillStyle = 'rgba(226,232,240,0.45)';
          ctx.font = '700 10px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${Math.floor(b / beatsPerBar) + 1}`, x, h - 8);
        }
      }

      // 4. 6 Horizontal Guitar Strings (high e top .. low E bottom!)
      for (let row = 0; row < 6; row++) {
        const stringIdx = 5 - row;
        const y = topPad + (row / 5) * laneH;
        const glow = activeStringGlowRef.current[stringIdx];
        if (glow > 0.01) {
          activeStringGlowRef.current[stringIdx] = Math.max(0, glow - dtSec * 3.4);
        }

        ctx.strokeStyle =
          glow > 0.08
            ? STRING_COLORS[stringIdx]
            : isTab
            ? `${STRING_COLORS[stringIdx]}70`
            : 'rgba(226,232,240,0.36)';
        ctx.lineWidth = (1.2 + row * 0.38) + glow * 2.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();

        // String letters at very left edge
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(['e', 'B', 'G', 'D', 'A', 'E'][row], 8, y + 3.5);
      }

      // 5. Draw scrolling CHORD BARS or TAB FRET PILLS!
      for (const ev of evs) {
        const x = hitX + (ev.startBeat - curBeat) * pxPerBeat;
        const durW = Math.max(18, ev.durationBeats * pxPerBeat);
        if (x + durW < -40 || x > w + 80) continue;

        const status = hitStateRef.current.get(ev.index);
        const isCurrent = Math.abs(ev.startBeat - curBeat) <= 0.4;

        if (!isTab && ev.chord) {
          // Sustain highway ribbon behind the chord bar
          const ribColor =
            status === 'hit'
              ? 'rgba(52,211,153,0.22)'
              : status === 'miss'
              ? 'rgba(251,113,133,0.16)'
              : isCurrent
              ? 'rgba(34,211,238,0.24)'
              : 'rgba(255,255,255,0.08)';
          ctx.fillStyle = ribColor;
          roundRect(ctx, x, topPad + 6, Math.max(20, durW - 6), laneH - 12, 8);
          ctx.fill();

          // Strum-pattern guide ticks inside the ribbon
          const subSteps = strumPattern.steps.length;
          for (let s = 1; s < subSteps; s++) {
            const sym = strumPattern.steps[s];
            if (sym === '-') continue;
            const sx = x + (s / subSteps) * durW;
            if (sx > x + durW - 6) continue;
            ctx.fillStyle = sym === 'D' ? 'rgba(251,191,36,0.55)' : 'rgba(56,189,248,0.55)';
            ctx.font = '800 10px ui-sans-serif, system-ui';
            ctx.textAlign = 'center';
            ctx.fillText(sym === 'D' ? '↓' : '↑', sx, topPad + laneH - 10);
          }

          // Simply-Guitar signature crisp vertical STRUM BAR
          const barW = 18;
          ctx.save();
          if (isCurrent || waitingRef.current && ev.index === activeIdxRef.current) {
            ctx.shadowColor = status === 'hit' ? '#34d399' : '#22d3ee';
            ctx.shadowBlur = 18;
          }
          ctx.fillStyle =
            status === 'hit'
              ? '#34d399'
              : status === 'miss'
              ? '#fb7185'
              : '#f8fafc';
          roundRect(ctx, x - barW / 2, topPad - 2, barW, laneH + 4, 8);
          ctx.fill();
          ctx.restore();

          // Floating black pill chord badge DIRECTLY above the bar!
          const badgeLabel = ev.chord.shortName;
          ctx.font = '900 16px ui-sans-serif, system-ui';
          const tw = Math.max(40, ctx.measureText(badgeLabel).width + 20);
          const bx = x - tw / 2;
          const by = topPad - 39;

          ctx.fillStyle =
            status === 'hit' ? '#059669' : status === 'miss' ? '#e11d48' : '#090b10';
          roundRect(ctx, bx, by, tw, 26, 8);
          ctx.fill();
          ctx.strokeStyle = status === 'hit' ? '#6ee7b7' : 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Little downward pointer triangle
          ctx.fillStyle =
            status === 'hit' ? '#059669' : status === 'miss' ? '#e11d48' : '#090b10';
          ctx.beginPath();
          ctx.moveTo(x - 6, by + 26);
          ctx.lineTo(x + 6, by + 26);
          ctx.lineTo(x, by + 33);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(badgeLabel, x, by + 18.5);
        } else if (isTab && ev.stringIndex !== undefined) {
          // Single-note TAB rounded pill on the exact color-coded string!
          const row = 5 - ev.stringIndex;
          const y = topPad + (row / 5) * laneH;
          const pillCol =
            status === 'hit'
              ? '#34d399'
              : status === 'miss'
              ? '#fb7185'
              : STRING_COLORS[ev.stringIndex];

          // Sustain tail bar
          if (ev.durationBeats >= 1.2) {
            ctx.fillStyle = `${pillCol}55`;
            roundRect(ctx, x, y - 5, Math.max(12, durW - 14), 10, 5);
            ctx.fill();
          }

          // Pill body
          const pw = 34;
          const ph = 26;
          ctx.save();
          if (isCurrent) {
            ctx.shadowColor = pillCol;
            ctx.shadowBlur = 16;
          }
          ctx.fillStyle = status === 'hit' ? '#10b981' : '#f8fafc';
          roundRect(ctx, x - pw / 2, y - ph / 2, pw, ph, 8);
          ctx.fill();
          ctx.strokeStyle = pillCol;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#090b10';
          ctx.font = '900 14px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${ev.fret ?? 0}`, x, y + 5);
        }
      }

      // 6. Glowing Neon Cyan PLAY LINE (the signature Simply Guitar focal bar!)
      const bloom = Math.max(0.28, flashAlphaRef.current);
      const glowGrad = ctx.createLinearGradient(hitX - 36, 0, hitX + 16, 0);
      glowGrad.addColorStop(0, 'rgba(34,211,238,0)');
      glowGrad.addColorStop(0.75, flashAlphaRef.current > 0.35 ? 'rgba(52,211,153,0.48)' : 'rgba(34,211,238,0.34)');
      glowGrad.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(hitX - 36, topPad - 10, 52, laneH + 20);

      ctx.save();
      ctx.shadowColor = flashAlphaRef.current > 0.3 ? flashColorRef.current : '#22d3ee';
      ctx.shadowBlur = 14 + bloom * 18;
      ctx.fillStyle = flashAlphaRef.current > 0.35 ? flashColorRef.current : '#22d3ee';
      roundRect(ctx, hitX - 3, topPad - 12, 6, laneH + 24, 3);
      ctx.fill();
      ctx.restore();

      // Top triangle caret over the Play Line
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(hitX - 9, topPad - 24);
      ctx.lineTo(hitX + 9, topPad - 24);
      ctx.lineTo(hitX, topPad - 13);
      ctx.closePath();
      ctx.fill();

      if (flashAlphaRef.current > 0) {
        flashAlphaRef.current = Math.max(0, flashAlphaRef.current - dtSec * 3.0);
      }

      // 7. Sparks & floating feedback popups
      for (let i = sparksRef.current.length - 1; i >= 0; i--) {
        const sp = sparksRef.current[i];
        sp.x += sp.vx * dtSec;
        sp.y += sp.vy * dtSec;
        sp.vy += 260 * dtSec;
        sp.life -= dtSec * 1.9;
        if (sp.life <= 0) {
          sparksRef.current.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * sp.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (let i = popupsRef.current.length - 1; i >= 0; i--) {
        const p = popupsRef.current[i];
        p.y -= 42 * dtSec;
        p.life -= dtSec * 1.3;
        if (p.life <= 0) {
          popupsRef.current.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.font = '900 18px ui-sans-serif, system-ui';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 4;
        ctx.strokeText(p.text, hitX + 4, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, hitX + 4, p.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [isTab, beatsPerBar, totalBeats, strumPattern, state.settings.capoFret, state.settings.concertPitchHz, state.settings.metronomeSound, state.settings.metronomeVolume, state.settings.synthVolume]);

  const startOrResume = () => {
    if (summary) {
      resetRun();
    }
    synth.getContext();
    startedAtMsRef.current = startedAtMsRef.current || performance.now();
    finishedRef.current = false;
    runningRef.current = true;
    setRunning(true);
    if (mic.status !== 'active') {
      void mic.start();
    }
  };

  const pauseRun = () => {
    runningRef.current = false;
    setRunning(false);
  };

  const resetRun = () => {
    runningRef.current = false;
    finishedRef.current = false;
    setRunning(false);
    playheadBeatRef.current = -3;
    lastBeatClickedRef.current = -999;
    lastAudioTriggerIdxRef.current = -1;
    startedAtMsRef.current = 0;
    hitStateRef.current.clear();
    eventPeakScoreRef.current.clear();
    sparksRef.current = [];
    popupsRef.current = [];
    comboRef.current = 0;
    maxComboRef.current = 0;
    scoreRef.current = 0;
    activeIdxRef.current = 0;
    waitingRef.current = false;
    setActiveIdx(0);
    setCombo(0);
    setScore(0);
    setProgressPct(0);
    setWaitingNow(false);
    setCountdownLabel(null);
    setSummary(null);
  };

  const manualAdvanceCurrent = () => {
    if (!currentEv) return;
    registerEventHit(currentEv, 85);
    waitingRef.current = false;
    setWaitingNow(false);
    if (activeIdx + 1 < highwayEvents.length) {
      activeIdxRef.current = activeIdx + 1;
      setActiveIdx(activeIdx + 1);
      playheadBeatRef.current = highwayEvents[activeIdx].startBeat + 0.1;
    } else {
      playheadBeatRef.current = totalBeats + 0.6;
    }
  };

  return (
    <div className={embedded ? 'space-y-3' : 'space-y-3.5 pb-8'}>
      {/* Edge-to-edge slim top progress rail */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 transition-[width] duration-100"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Header HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            pauseRun();
            onBack();
          }}
          className="btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-2 border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-black text-white sm:text-base">{song.title}</div>
          <div className="text-[10px] font-semibold text-zinc-400">
            {effectiveBpm} BPM · {song.timeSignature} · Key {song.key}
            {state.settings.capoFret > 0 ? ` · Capo ${state.settings.capoFret}` : ''}
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs font-black">
          {combo >= 2 && (
            <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-300">
              <Flame className="h-3.5 w-3.5" /> {combo}x
            </span>
          )}
          <span className="rounded-full bg-cyan-500/20 px-2.5 py-1 text-cyan-200">{score} pts</span>
        </div>
      </div>

      {/* FLAGSHIP 60FPS SCROLLING HIGHWAY */}
      <section className="relative overflow-hidden rounded-3xl border border-white/15 shadow-2xl shadow-violet-950/50">
        <canvas
          ref={canvasRef}
          className="block h-[228px] w-full touch-none sm:h-[264px]"
        />

        {/* Count-in overlay */}
        {running && countdownLabel && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="animate-pop-in rounded-3xl bg-black/60 px-7 py-3 font-mono text-6xl font-black text-cyan-300 backdrop-blur-sm">
              {countdownLabel}
            </div>
          </div>
        )}

        {/* Wait Mode halo badge */}
        {running && waitingNow && currentEv && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-amber-300/60 bg-amber-400/20 px-3.5 py-1 text-xs font-black text-amber-200 backdrop-blur-sm">
            {isTab
              ? `Play ${['E', 'A', 'D', 'G', 'B', 'e'][currentEv.stringIndex ?? 0]} fret ${currentEv.fret}`
              : `Strum ${currentEv.chord?.shortName} cleanly!`}
          </div>
        )}

        {/* Idle Start Overlay */}
        {!running && !summary && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/38 backdrop-blur-[2px]">
            <button
              type="button"
              onClick={startOrResume}
              className="btn-3d inline-flex items-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-8 py-3.5 text-base font-black text-zinc-950 shadow-xl shadow-emerald-500/30 hover:bg-emerald-300"
            >
              <Play className="h-5 w-5 fill-current" />
              {progressPct > 1 ? 'Resume Flow' : 'Play Highway'}
            </button>
            <div className="rounded-full bg-black/50 px-3 py-1 text-[11px] font-semibold text-zinc-200">
              {playMode === 'flow'
                ? 'Continuous Right → Left scroll · Mic listens live'
                : 'Wait Mode · Highway pauses until you nail each chord/note'}
            </div>
          </div>
        )}

        {/* Finish Celebration Overlay */}
        {summary && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0d1020]/90 p-5 text-center backdrop-blur-md">
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-10 w-10 transition ${
                    n <= summary.stars
                      ? 'animate-pop-in fill-amber-400 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]'
                      : 'text-zinc-700'
                  }`}
                />
              ))}
            </div>
            <div className="text-2xl font-black text-white">
              {summary.accuracy >= 85 ? 'Awesome Flow!' : 'Song Complete!'}
            </div>
            <div className="flex items-center gap-4 font-mono text-sm">
              <span className="text-emerald-300">{summary.accuracy}% accuracy</span>
              <span className="text-amber-300">{summary.maxCombo}x max combo</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={resetRun}
                className="btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-4 border-zinc-700 bg-white/10 px-4 py-2 text-xs font-bold text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Replay
              </button>
              {summary.nextBpm && (
                <button
                  type="button"
                  onClick={() => {
                    setTempoPct((p) => Math.min(120, p + 5));
                    resetRun();
                  }}
                  className="btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-4 border-cyan-700 bg-cyan-400 px-4 py-2 text-xs font-black text-zinc-950"
                >
                  <FastForward className="h-3.5 w-3.5" /> {summary.nextBpm} BPM
                </button>
              )}
              <button
                type="button"
                onClick={onBack}
                className="btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-4 border-emerald-700 bg-emerald-400 px-5 py-2 text-xs font-black text-zinc-950"
              >
                Continue
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Compact Control Dock */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#131728]/90 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          {running ? (
            <button
              type="button"
              onClick={pauseRun}
              className="btn-3d inline-flex items-center gap-1 rounded-xl border-b-2 border-rose-700 bg-rose-500 px-3 py-1.5 text-xs font-black text-white"
            >
              <Pause className="h-3.5 w-3.5 fill-current" /> Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={startOrResume}
              className="btn-3d inline-flex items-center gap-1 rounded-xl border-b-2 border-emerald-700 bg-emerald-400 px-3 py-1.5 text-xs font-black text-zinc-950"
            >
              <Play className="h-3.5 w-3.5 fill-current" /> Play
            </button>
          )}
          <button
            type="button"
            onClick={resetRun}
            aria-label="Restart song"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-zinc-200 hover:bg-white/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {running && waitingNow && (
            <button
              type="button"
              onClick={manualAdvanceCurrent}
              className="rounded-xl bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/30"
            >
              Next →
            </button>
          )}
        </div>

        <div className="flex rounded-xl bg-black/40 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => {
              waitingRef.current = false;
              setWaitingNow(false);
              setPlayMode('flow');
            }}
            className={`rounded-lg px-2.5 py-1 transition ${
              playMode === 'flow' ? 'bg-cyan-400 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            Flow
          </button>
          <button
            type="button"
            onClick={() => setPlayMode('wait')}
            className={`rounded-lg px-2.5 py-1 transition ${
              playMode === 'wait' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            Wait
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <input
            type="range"
            min={50}
            max={120}
            step={5}
            value={tempoPct}
            aria-label="Highway speed"
            onChange={(e) => setTempoPct(Number(e.target.value))}
            className="w-16 accent-cyan-400 sm:w-20"
          />
          <span className="w-9 font-mono font-bold text-cyan-300">{tempoPct}%</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setGuideAudio((v) => !v)}
            aria-label="Toggle guide audio"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
              guideAudio ? 'bg-sky-500/20 text-sky-300' : 'bg-white/5 text-zinc-500'
            }`}
          >
            {guideAudio ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setLoopEnabled((v) => !v)}
            aria-label="Toggle loop"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
              loopEnabled ? 'bg-amber-400/20 text-amber-300' : 'bg-white/5 text-zinc-500'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>
          {songHasBarreSwaps && (
            <button
              type="button"
              onClick={() => updateSettings({ easyChordSwaps: !state.settings.easyChordSwaps })}
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-bold ${
                state.settings.easyChordSwaps
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-white/5 text-zinc-400'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {state.settings.easyChordSwaps ? 'Easy' : 'Barre'}
            </button>
          )}
        </div>
      </div>

      {/* Mic Banner */}
      <MicStatusBanner
        status={mic.status}
        errorMessage={mic.errorMessage}
        rms={mic.rms}
        onStart={mic.start}
        onStop={mic.stop}
        onCalibrate={mic.calibrate}
        compact
      />

      {/* Docked Current + Next Chord Visual Companion (both visible above fold on mobile!) */}
      {!isTab && currentEv?.chord && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1.45fr_1fr]">
          <div className="glass-card flex items-center gap-2.5 rounded-2xl p-2.5 sm:gap-4 sm:p-3.5">
            <div className="shrink-0 origin-left scale-90 sm:scale-100">
              <ChordDiagram
                chord={currentEv.chord}
                size="sm"
                leftHanded={state.settings.handedness === 'left'}
                baseMidis={baseMidis}
                noteStatuses={liveChordMatch?.noteStatuses}
                onPlayString={(_, midi) =>
                  synth.playMidi(midi, {
                    volume: state.settings.synthVolume,
                    concertA4: state.settings.concertPitchHz,
                  })
                }
              />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
              <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-300 sm:text-[10px]">
                Now
              </div>
              <div className="text-xl font-black text-white sm:text-2xl">{currentEv.chord.shortName}</div>
              <p className="line-clamp-2 text-[10px] text-zinc-300 sm:text-xs">
                {currentEv.cue ?? currentEv.chord.tip}
              </p>
              <div className="font-mono text-[10px] font-bold text-emerald-300 sm:text-[11px]">
                {mic.status === 'active' ? `${liveScore}%` : '—'}
              </div>
            </div>
          </div>

          {nextEv?.chord && (
            <div className="glass-subtle flex items-center gap-2 rounded-2xl p-2.5 sm:gap-3 sm:p-3">
              <div className="shrink-0 origin-left scale-85 sm:scale-100">
                <ChordDiagram
                  chord={nextEv.chord}
                  size="sm"
                  leftHanded={state.settings.handedness === 'left'}
                  baseMidis={baseMidis}
                />
              </div>
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 sm:text-[10px]">
                  Next
                </div>
                <div className="text-base font-black text-zinc-200 sm:text-lg">{nextEv.chord.shortName}</div>
                <div className="hidden truncate text-[11px] text-zinc-500 sm:block">{nextEv.chord.name}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {isTab && currentEv && (
        <div className="glass-subtle flex items-center justify-between rounded-2xl px-4 py-3 text-xs">
          <div>
            <span className="font-bold text-cyan-300">Target Note: </span>
            <span className="font-black text-white">
              {['Low E', 'A', 'D', 'G', 'B', 'High e'][currentEv.stringIndex ?? 0]} string · Fret{' '}
              {currentEv.fret ?? 0}
            </span>
            <span className="ml-2 text-zinc-400">
              ({pcToEnharmonic((currentEv.midi ?? 40) + state.settings.capoFret, song.key)})
            </span>
          </div>
          <span className="font-mono font-bold text-emerald-300">
            {mic.pitch ? `${mic.pitch.fullNote}` : '—'}
          </span>
        </div>
      )}
    </div>
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
