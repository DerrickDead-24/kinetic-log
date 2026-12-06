import { useEffect, useRef, useState } from 'react';
import { FastForward, Timer } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { feedbackService } from '@/services/audio/feedbackService';
import { TimerClient } from '@/services/timer/timerClient';
import { computeRemainingMs, formatClock } from '@/services/timer/timerMath';
import { useWorkoutStore } from '@/store/useWorkoutStore';

interface RestTimerBarProps {
  database?: KineticLogDB;
}

export function RestTimerBar({ database = db }: RestTimerBarProps) {
  const restTimer = useWorkoutStore((state) => state.restTimer);
  const adjustRestTimer = useWorkoutStore((state) => state.adjustRestTimer);
  const completeOrSkipRestTimer = useWorkoutStore(
    (state) => state.completeOrSkipRestTimer,
  );

  const [remainingSec, setRemainingSec] = useState<number>(() =>
    restTimer
      ? Math.ceil(computeRemainingMs(restTimer.targetEndAt, Date.now()) / 1000)
      : 0,
  );

  const clientRef = useRef<TimerClient | null>(null);
  const lastSetIdRef = useRef<string | null>(null);
  const lastTickedSecondRef = useRef<number | null>(null);
  const dbRef = useRef<KineticLogDB>(database);
  dbRef.current = database;

  useEffect(() => {
    if (!restTimer?.active) {
      clientRef.current?.dispose();
      clientRef.current = null;
      lastSetIdRef.current = null;
      lastTickedSecondRef.current = null;
      return;
    }

    if (!clientRef.current) {
      const client = new TimerClient();
      client.onTick(({ remainingMs, remainingSec: nextSec }) => {
        setRemainingSec(nextSec);

        if (
          remainingMs > 0 &&
          (nextSec === 3 || nextSec === 2 || nextSec === 1) &&
          lastTickedSecondRef.current !== nextSec
        ) {
          lastTickedSecondRef.current = nextSec;
          feedbackService.playCountdownTick();
        }
      });

      client.onComplete(() => {
        feedbackService.playRestFinished();
        void useWorkoutStore.getState().completeOrSkipRestTimer(dbRef.current);
      });

      clientRef.current = client;
    }

    if (lastSetIdRef.current !== restTimer.lastSetId) {
      lastSetIdRef.current = restTimer.lastSetId;
      lastTickedSecondRef.current = null;
      clientRef.current.start(restTimer.targetEndAt);
    } else {
      lastTickedSecondRef.current = null;
      clientRef.current.adjust(restTimer.targetEndAt);
    }
  }, [restTimer?.active, restTimer?.lastSetId, restTimer?.targetEndAt]);

  useEffect(() => {
    return () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  if (!restTimer?.active) {
    return null;
  }

  const totalBaseSec = Math.max(1, restTimer.targetSec);
  const progressPercent = Math.min(
    100,
    Math.max(0, (remainingSec / totalBaseSec) * 100),
  );

  return (
    <aside
      aria-label="Temporizador de descanso"
      className="fixed inset-x-0 bottom-[64px] z-30 mx-auto w-full max-w-md px-3 pb-2"
    >
      <div className="overflow-hidden rounded-2xl border border-emerald-500/40 bg-[#18181b]/95 p-3 shadow-2xl backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-[#10b981]">
              <Timer className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                Descanso activo
              </p>
              <p
                className="font-mono text-2xl leading-none font-bold text-zinc-100 tabular-nums"
                aria-live="off"
              >
                {formatClock(remainingSec)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustRestTimer(-15)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-bold text-zinc-200 active:bg-zinc-800"
            >
              -15s
            </button>

            <button
              type="button"
              onClick={() => adjustRestTimer(15)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-bold text-zinc-200 active:bg-zinc-800"
            >
              +15s
            </button>

            <button
              type="button"
              onClick={() => void completeOrSkipRestTimer(database)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#10b981] px-3.5 text-xs font-bold text-zinc-950 active:bg-emerald-400"
            >
              <FastForward className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Saltar
            </button>
          </div>
        </div>

        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#09090b]">
          <div
            className="h-full rounded-full bg-[#10b981] transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </aside>
  );
}
