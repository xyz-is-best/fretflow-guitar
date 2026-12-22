import type {
  ChordDefinition,
  ChordDetectionFrame,
  PitchDetectionResult,
} from '../types';
import {
  STANDARD_MIDI,
  freqToCentsOff,
  freqToMidiFloat,
  midiToFreq,
  midiToNoteInfo,
} from '../music/musicTheory';
import { computeRms, detectPitchMPM, PitchSmoother } from './pitchDetector';
import { ChordRecognizer } from './chordDetector';
import { synth } from './synth';

export type MicStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported' | 'error';

export interface MicSnapshot {
  status: MicStatus;
  errorMessage: string | null;
  rms: number;
  rmsDb: number;
  isDucked: boolean;
  sampleRate: number;
  pitch: PitchDetectionResult | null;
  chordFrame: ChordDetectionFrame | null;
}

type SnapshotListener = (snapshot: MicSnapshot) => void;

class AudioInputEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeBuffer: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(4096 * 4));
  private bassHistory: Float32Array = new Float32Array(8192);
  private bassFilled = 0;
  private rafId: number | null = null;
  private stopDebounceId: number | null = null;
  private lastProcessMs = 0;
  private lastChordFrame: ChordDetectionFrame | null = null;

  private pitchSmoother = new PitchSmoother(5);
  private chordRecognizer = new ChordRecognizer();

  private listeners = new Set<SnapshotListener>();
  private wantChordDetection = false;
  private wantPitchDetection = true;
  private chordCandidates: ChordDefinition[] | undefined = undefined;
  private baseMidis: [number, number, number, number, number, number] = STANDARD_MIDI;
  private noiseGate = 0.009;
  private concertA4 = 440;

  public status: MicStatus = 'idle';
  public errorMessage: string | null = null;

  public configure(opts: {
    noiseGate?: number;
    concertA4?: number;
    chordDetection?: boolean;
    pitchDetection?: boolean;
    candidateChords?: ChordDefinition[];
    baseMidis?: [number, number, number, number, number, number];
  }): void {
    if (opts.noiseGate !== undefined) this.noiseGate = opts.noiseGate;
    if (opts.concertA4 !== undefined) this.concertA4 = opts.concertA4;
    if (opts.chordDetection !== undefined) this.wantChordDetection = opts.chordDetection;
    if (opts.pitchDetection !== undefined) this.wantPitchDetection = opts.pitchDetection;
    if ('candidateChords' in opts) this.chordCandidates = opts.candidateChords;
    if (opts.baseMidis) this.baseMidis = opts.baseMidis;
  }

  public isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  public isSecureOrigin(): boolean {
    if (typeof window === 'undefined') return true;
    const host = window.location.hostname;
    return (
      window.isSecureContext ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]'
    );
  }

  public async start(): Promise<boolean> {
    if (this.stopDebounceId !== null) {
      window.clearTimeout(this.stopDebounceId);
      this.stopDebounceId = null;
    }

    if (this.status === 'requesting') return false;
    if (this.status === 'active' && this.analyser) {
      if (this.ctx && this.ctx.state !== 'running') {
        await this.ctx.resume().catch(() => undefined);
      }
      return true;
    }

    if (!this.isSupported()) {
      this.status = 'unsupported';
      this.errorMessage = this.isSecureOrigin()
        ? 'Your browser does not support microphone capture.'
        : 'Mobile browsers require HTTPS for microphone access. Deploy free on GitHub Pages / Cloudflare / Vercel to unlock live mic on your phone.';
      this.emitEmpty();
      return false;
    }

    this.status = 'requesting';
    this.errorMessage = null;
    this.emitEmpty();

    let ctx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });

      if (ctx.state !== 'running') {
        await ctx.resume().catch(() => undefined);
      }

      const activeCtx = ctx;
      activeCtx.onstatechange = () => {
        if (
          this.status === 'active' &&
          (activeCtx.state === 'suspended' || (activeCtx.state as string) === 'interrupted')
        ) {
          void activeCtx.resume().catch(() => undefined);
        }
      };

      const source = activeCtx.createMediaStreamSource(stream);
      const analyser = activeCtx.createAnalyser();
      analyser.fftSize = activeCtx.sampleRate >= 80000 ? 8192 : 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      this.stream = stream;
      this.ctx = activeCtx;
      this.source = source;
      this.analyser = analyser;
      this.timeBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      this.bassHistory = new Float32Array(analyser.fftSize * 2);
      this.bassFilled = 0;
      this.lastChordFrame = null;
      this.pitchSmoother.reset();
      this.chordRecognizer.reset();
      this.status = 'active';
      this.errorMessage = null;

      this.startLoop();
      return true;
    } catch (err) {
      // Prevent AudioContext leak on denied/errored mic request!
      if (ctx) {
        void ctx.close().catch(() => undefined);
      }
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'denied';
        this.errorMessage =
          'Microphone permission was blocked. Allow mic access in your browser/site settings and tap Retry.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.status = 'error';
        this.errorMessage = 'No microphone detected on this device.';
      } else {
        this.status = 'error';
        this.errorMessage = err instanceof Error ? err.message : 'Unable to start microphone.';
      }
      this.emitEmpty();
      return false;
    }
  }

  public stop(): void {
    if (this.stopDebounceId !== null) {
      window.clearTimeout(this.stopDebounceId);
      this.stopDebounceId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.onstatechange = null;
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.status = 'idle';
    this.bassFilled = 0;
    this.lastChordFrame = null;
    this.pitchSmoother.reset();
    this.chordRecognizer.reset();
    this.emitEmpty();
  }

  public subscribe(listener: SnapshotListener): () => void {
    if (this.stopDebounceId !== null) {
      window.clearTimeout(this.stopDebounceId);
      this.stopDebounceId = null;
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.status === 'active') {
        this.stopDebounceId = window.setTimeout(() => {
          if (this.listeners.size === 0 && this.status === 'active') {
            this.stop();
          }
        }, 350);
      }
    };
  }

  public async calibrateNoiseFloor(durationMs = 1200): Promise<number> {
    const started = await this.start();
    if (!started || !this.analyser) return this.noiseGate;

    const samples: number[] = [];
    const endAt = performance.now() + durationMs;
    const temp = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    while (performance.now() < endAt && this.analyser) {
      this.analyser.getFloatTimeDomainData(temp);
      samples.push(computeRms(temp));
      await new Promise((r) => setTimeout(r, 45));
    }

    if (samples.length === 0) return this.noiseGate;
    samples.sort((a, b) => a - b);
    const p85 = samples[Math.floor(samples.length * 0.85)];
    const recommended = Math.min(0.045, Math.max(0.005, p85 * 2.6));
    this.noiseGate = Number(recommended.toFixed(4));
    return this.noiseGate;
  }

  private emitEmpty(): void {
    const snapshot: MicSnapshot = {
      status: this.status,
      errorMessage: this.errorMessage,
      rms: 0,
      rmsDb: -96,
      isDucked: false,
      sampleRate: this.ctx?.sampleRate ?? 48000,
      pitch: null,
      chordFrame: null,
    };
    this.listeners.forEach((cb) => cb(snapshot));
  }

  private appendToBassHistory(frame: Float32Array, hopSamples: number): void {
    const hop = Math.min(frame.length, Math.max(512, hopSamples));
    const tail = frame.subarray(frame.length - hop);
    if (hop >= this.bassHistory.length) {
      this.bassHistory.set(tail.subarray(tail.length - this.bassHistory.length));
      this.bassFilled = this.bassHistory.length;
      return;
    }
    this.bassHistory.copyWithin(0, hop);
    this.bassHistory.set(tail, this.bassHistory.length - hop);
    this.bassFilled = Math.min(this.bassHistory.length, this.bassFilled + hop);
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const tick = (nowMs: number) => {
      if (this.status !== 'active' || !this.analyser || !this.ctx) {
        this.rafId = null;
        return;
      }

      const interval = this.wantChordDetection ? 45 : 32;
      if (nowMs - this.lastProcessMs >= interval) {
        const dtSec =
          this.lastProcessMs > 0
            ? Math.min(0.12, (nowMs - this.lastProcessMs) / 1000)
            : interval / 1000;
        this.lastProcessMs = nowMs;
        this.analyser.getFloatTimeDomainData(this.timeBuffer);
        const rms = computeRms(this.timeBuffer);
        const rmsDb = rms > 1e-6 ? Math.max(-96, 20 * Math.log10(rms)) : -96;
        const isDucked = synth.isAudioDucked(nowMs);

        // Skip speaker-click bleed from contaminating bassHistory!
        if (this.wantChordDetection && !isDucked) {
          this.appendToBassHistory(this.timeBuffer, Math.round(this.ctx.sampleRate * dtSec));
        }

        let pitch: PitchDetectionResult | null = null;
        if (this.wantPitchDetection && !isDucked) {
          const pitchRaw = detectPitchMPM(this.timeBuffer, this.ctx.sampleRate, {
            rmsThreshold: this.noiseGate,
            concertA4: this.concertA4,
          });
          if (pitchRaw) {
            const smoothedFreq = this.pitchSmoother.push(pitchRaw.frequency);
            // Recompute full note metadata from smoothedFreq so octave-spike holdover never contradicts noteName!
            const midiFloat = freqToMidiFloat(smoothedFreq, this.concertA4);
            const midi = Math.round(midiFloat);
            const targetFreq = midiToFreq(midi, this.concertA4);
            const noteInfo = midiToNoteInfo(midi);
            pitch = {
              frequency: smoothedFreq,
              midi,
              noteName: noteInfo.noteName,
              octave: noteInfo.octave,
              fullNote: noteInfo.fullNote,
              pitchClass: noteInfo.pitchClass,
              cents: Math.max(-50, Math.min(50, freqToCentsOff(smoothedFreq, targetFreq))),
              clarity: pitchRaw.clarity,
              rms,
            };
          } else {
            this.pitchSmoother.miss();
          }
        }

        let chordFrame: ChordDetectionFrame | null = null;
        if (this.wantChordDetection) {
          if (isDucked) {
            // Hold last chord softly across brief metronome click ticks instead of flashing null!
            chordFrame = this.lastChordFrame
              ? { ...this.lastChordFrame, onsetDetected: false, onsetStrength: 0 }
              : null;
          } else {
            chordFrame = this.chordRecognizer.analyze(this.timeBuffer, this.ctx.sampleRate, {
              rmsThreshold: Math.max(0.008, this.noiseGate * 1.15),
              concertA4: this.concertA4,
              candidateChords: this.chordCandidates,
              baseMidis: this.baseMidis,
              nowMs,
              bassBuffer:
                this.bassFilled >= this.bassHistory.length ? this.bassHistory : undefined,
            });
            this.lastChordFrame = chordFrame;
          }
        }

        const snapshot: MicSnapshot = {
          status: this.status,
          errorMessage: this.errorMessage,
          rms: isDucked ? 0 : rms,
          rmsDb: isDucked ? -96 : rmsDb,
          isDucked,
          sampleRate: this.ctx.sampleRate,
          pitch,
          chordFrame,
        };
        this.listeners.forEach((cb) => cb(snapshot));
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }
}

export const audioEngine = new AudioInputEngine();
