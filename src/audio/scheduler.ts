import { synth } from './synth';

export type Subdivision = 1 | 2 | 3; // 1 = quarters, 2 = 8ths, 3 = triplets

export interface SchedulerOptions {
  bpm: number;
  beatsPerBar: number;
  subdivision?: Subdivision;
  sound?: 'click' | 'wood' | 'soft';
  volume?: number;
  muteEveryFourthBar?: boolean;
  onBeat?: (info: {
    beatInBar: number;
    subStep: number;
    barIndex: number;
    audioTime: number;
    perfTimeMs: number;
    isMutedBar: boolean;
  }) => void;
}

/**
 * Sample-accurate Web Audio API lookahead metronome scheduler.
 * Zero cumulative JS timer drift — beats are placed directly on the audio
 * hardware clock (`AudioContext.currentTime`) 120ms in advance.
 * Properly cancels all pending visual `onBeat` timeouts on stop and prevents
 * burst catch-up after background tab suspension.
 */
export class PrecisionBeatScheduler {
  private timerId: number | null = null;
  private beatTimeoutIds = new Set<number>();
  private isRunning = false;
  private runToken = 0;
  private nextNoteTime = 0;
  private stepCounter = 0;
  private options: SchedulerOptions;
  public lastBeatPerfTimes: number[] = [];

  constructor(options: SchedulerOptions) {
    this.options = options;
  }

  public updateOptions(patch: Partial<SchedulerOptions>): void {
    const prevBpm = this.options.bpm;
    const prevBpb = this.options.beatsPerBar;
    const prevSub = this.options.subdivision ?? 1;
    this.options = { ...this.options, ...patch };
    if (patch.bpm !== undefined && patch.bpm !== prevBpm) {
      this.lastBeatPerfTimes = [];
    }
    if (
      (patch.beatsPerBar !== undefined && patch.beatsPerBar !== prevBpb) ||
      (patch.subdivision !== undefined && patch.subdivision !== prevSub)
    ) {
      // Snap cleanly to start of next bar so time-signature change never lands mid-beat
      this.stepCounter = 0;
      this.lastBeatPerfTimes = [];
    }
  }

  public start(): void {
    if (this.isRunning) return;
    const ctx = synth.getContext();
    this.isRunning = true;
    const token = ++this.runToken;
    this.stepCounter = 0;
    this.lastBeatPerfTimes = [];
    this.nextNoteTime = ctx.currentTime + 0.08;

    const tick = () => {
      if (!this.isRunning || token !== this.runToken) return;
      const nowAudio = ctx.currentTime;
      if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => undefined);
        this.timerId = window.setTimeout(tick, 40);
        return;
      }

      // Guard against background-tab catch-up burst
      if (nowAudio - this.nextNoteTime > 0.25) {
        this.nextNoteTime = nowAudio + 0.05;
      }

      const scheduleAheadSec = 0.12;
      while (this.nextNoteTime < nowAudio + scheduleAheadSec) {
        const sub = this.options.subdivision ?? 1;
        const bpb = this.options.beatsPerBar;
        const totalSubStepsPerBar = bpb * sub;
        const stepInBar = this.stepCounter % totalSubStepsPerBar;
        const beatInBar = Math.floor(stepInBar / sub);
        const subStep = stepInBar % sub;
        const barIndex = Math.floor(this.stepCounter / totalSubStepsPerBar);

        const isMainBeat = subStep === 0;
        const isAccent = isMainBeat && beatInBar === 0;
        const isCompoundMedium = isMainBeat && bpb === 6 && beatInBar === 3;
        const isMutedBar = Boolean(this.options.muteEveryFourthBar && barIndex % 4 === 3);

        if (!isMutedBar) {
          synth.playMetronomeClick(isAccent, {
            sound: this.options.sound ?? 'wood',
            volume: this.options.volume ?? 0.65,
            startTime: this.nextNoteTime,
            subBeat: !isMainBeat,
            medium: isCompoundMedium,
          });
        }

        const delayMs = Math.max(0, (this.nextNoteTime - nowAudio) * 1000);
        const perfTimeMs = performance.now() + delayMs;

        if (isMainBeat) {
          this.lastBeatPerfTimes.push(perfTimeMs);
          if (this.lastBeatPerfTimes.length > 10) this.lastBeatPerfTimes.shift();
        }

        const cb = this.options.onBeat;
        if (cb) {
          const captured = {
            beatInBar,
            subStep,
            barIndex,
            audioTime: this.nextNoteTime,
            perfTimeMs,
            isMutedBar,
          };
          const tId = window.setTimeout(() => {
            this.beatTimeoutIds.delete(tId);
            if (this.isRunning && token === this.runToken) cb(captured);
          }, delayMs);
          this.beatTimeoutIds.add(tId);
        }

        const secondsPerBeat = 60 / Math.max(30, this.options.bpm);
        this.nextNoteTime += secondsPerBeat / sub;
        this.stepCounter++;
      }

      this.timerId = window.setTimeout(tick, 25);
    };

    tick();
  }

  public stop(): void {
    this.isRunning = false;
    this.runToken++;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.beatTimeoutIds.forEach((id) => window.clearTimeout(id));
    this.beatTimeoutIds.clear();
  }
}
