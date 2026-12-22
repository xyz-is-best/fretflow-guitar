import { useState } from 'react';
import { Mic, MicOff, SlidersHorizontal, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { MicStatus } from '../audio/audioEngine';
import { useApp } from '../store/appStore';

interface MicStatusBannerProps {
  status: MicStatus;
  errorMessage: string | null;
  rms: number;
  onStart: () => Promise<boolean>;
  onStop: () => void;
  onCalibrate: () => Promise<number>;
  compact?: boolean;
}

export function MicStatusBanner({
  status,
  errorMessage,
  rms,
  onStart,
  onStop,
  onCalibrate,
  compact = false,
}: MicStatusBannerProps) {
  const { setCalibratedNoiseFloor } = useApp();
  const [calibrating, setCalibrating] = useState(false);
  const [calDone, setCalDone] = useState<number | null>(null);

  const isActive = status === 'active';
  const meterPct = Math.min(100, Math.round(Math.pow(rms * 14, 0.72) * 100));

  const handleCalibrate = async () => {
    setCalibrating(true);
    setCalDone(null);
    const floor = await onCalibrate();
    setCalibratedNoiseFloor(floor);
    setCalibrating(false);
    setCalDone(floor);
    setTimeout(() => setCalDone(null), 2600);
  };

  return (
    <div className="space-y-2">
      <div
        className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
          isActive
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : status === 'denied' || status === 'error' || status === 'unsupported'
            ? 'border-rose-500/30 bg-rose-500/10'
            : 'border-white/10 bg-white/[0.04]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30">
            {isActive && (
              <span className="animate-pulse-ring absolute inset-0 rounded-xl bg-emerald-400/40" />
            )}
            {isActive ? (
              <Mic className="h-4.5 w-4.5 text-emerald-400" />
            ) : (
              <MicOff className="h-4.5 w-4.5 text-zinc-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-zinc-100 uppercase">
                {isActive
                  ? 'Listening Live'
                  : status === 'requesting'
                  ? 'Opening Mic...'
                  : status === 'denied'
                  ? 'Mic Blocked'
                  : status === 'unsupported'
                  ? 'Mic Unavailable'
                  : 'Mic Standby'}
              </span>
              {calDone !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Gate {Math.round(calDone * 1000)}
                </span>
              )}
            </div>
            {isActive ? (
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-black/40 sm:w-32">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      meterPct > 88
                        ? 'bg-rose-400'
                        : meterPct > 18
                        ? 'bg-emerald-400'
                        : 'bg-zinc-500'
                    }`}
                    style={{ width: `${meterPct}%` }}
                  />
                </div>
                {!compact && (
                  <span className="font-mono text-[10px] text-zinc-400">
                    {meterPct > 88 ? 'Too loud' : meterPct > 14 ? 'Good signal' : 'Play louder'}
                  </span>
                )}
              </div>
            ) : (
              <p className="truncate text-[11px] text-zinc-400">
                {compact ? 'Tap to enable live detection' : 'Raw guitar audio — zero cloud upload'}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isActive && !compact && (
            <button
              type="button"
              onClick={handleCalibrate}
              disabled={calibrating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
              title="Stay quiet for 1 second to calibrate room noise"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{calibrating ? 'Quiet...' : 'Calibrate'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (isActive ? onStop() : void onStart())}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              isActive
                ? 'bg-white/10 text-zinc-100 hover:bg-white/15'
                : 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
            }`}
          >
            {isActive ? 'Stop' : status === 'requesting' ? '...' : 'Enable Mic'}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
