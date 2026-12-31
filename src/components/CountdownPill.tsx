'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock, Pause } from 'lucide-react';

interface CountdownPillProps {
  timerEndsAt: string | null;
  pausedRemainingMs?: number | null;
  onExpiredChange?: (isExpired: boolean) => void;
}

export function CountdownPill({
  timerEndsAt,
  pausedRemainingMs,
  onExpiredChange,
}: CountdownPillProps) {
  const [tickNow, setTickNow] = useState<number>(() => Date.now());
  const lastExpiredRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!timerEndsAt) {
      if (lastExpiredRef.current !== false) {
        lastExpiredRef.current = false;
        onExpiredChange?.(false);
      }
      return;
    }

    const targetMs = new Date(timerEndsAt).getTime();

    const tick = () => {
      const now = Date.now();
      setTickNow(now);
      const expired = targetMs - now <= 0;
      if (lastExpiredRef.current !== expired) {
        lastExpiredRef.current = expired;
        onExpiredChange?.(expired);
      }
    };

    const kickoff = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 250);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(interval);
    };
  }, [timerEndsAt, onExpiredChange]);

  const isPaused =
    !timerEndsAt &&
    typeof pausedRemainingMs === 'number' &&
    pausedRemainingMs > 0;

  if (!timerEndsAt && !isPaused) return null;

  const remainingMs = isPaused
    ? (pausedRemainingMs ?? 0)
    : Math.max(0, new Date(timerEndsAt!).getTime() - tickNow);

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const isExpired = !isPaused && remainingMs <= 0;
  const isUrgent = !isPaused && !isExpired && totalSeconds <= 15;

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
        isExpired
          ? 'border-red-400/70 bg-red-500/20 text-red-100'
          : isUrgent
            ? 'animate-timer-urgent text-amber-100'
            : isPaused
              ? 'border-slate-400/40 bg-white/10 text-slate-200'
              : 'border-[#F59E0B]/60 bg-[#F59E0B]/20 text-amber-100 dark:border-[#FACC15]/60 dark:bg-[#FACC15]/20'
      }`}
      aria-live="polite"
    >
      {isPaused ? (
        <Pause className="h-3.5 w-3.5" />
      ) : (
        <Clock className="h-3.5 w-3.5" />
      )}
      <span>
        {isExpired
          ? 'Locked · 00:00'
          : isPaused
            ? `Paused · ${formatted}`
            : formatted}
      </span>
    </div>
  );
}
