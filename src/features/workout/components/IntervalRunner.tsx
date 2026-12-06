import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { Exercise } from '@/domain/types';
import { feedbackService } from '@/services/audio/feedbackService';
import { TimerClient } from '@/services/timer/timerClient';
import { formatClock } from '@/services/timer/timerMath';

interface IntervalRunnerProps {
  exercise: Exercise;
  onLogRounds: (roundsCompleted: number, note?: string) => Promise<void>;
}

export function IntervalRunner({ exercise, onLogRounds }: IntervalRunnerProps) {
  const config = exercise.intervalConfig ?? {
    workSec: 60,
    restSec: 35,
    rounds: exercise.targetMax || 9,
  };

  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [roundsToLog, setRoundsToLog] = useState<number>(config.rounds);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [remainingSec, setRemainingSec] = useState<number>(config.workSec);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const clientRef = useRef<TimerClient | null>(null);
  const remainingMsRef = useRef<number>(config.workSec * 1000);
  const phaseRef = useRef<'work' | 'rest'>('work');
  const roundRef = useRef<number>(1);

  useEffect(() => {
    const client = new TimerClient();

    client.onTick(({ remainingMs, remainingSec: nextSec }) => {
      remainingMsRef.current = remainingMs;
      setRemainingSec(nextSec);
    });

    client.onComplete(() => {
      if (phaseRef.current === 'work') {
        const finishedRound = roundRef.current;
        setRoundsToLog(finishedRound);

        if (finishedRound >= config.rounds) {
          setIsRunning(false);
          setIsFinished(true);
          remainingMsRef.current = 0;
          setRemainingSec(0);
          feedbackService.playRestFinished();
          return;
        }

        if (config.restSec > 0) {
          phaseRef.current = 'rest';
          setPhase('rest');
          remainingMsRef.current = config.restSec * 1000;
          setRemainingSec(config.restSec);
          feedbackService.playIntervalSwitch('rest');
          client.start(Date.now() + config.restSec * 1000);
        } else {
          const nextRound = finishedRound + 1;
          roundRef.current = nextRound;
          setCurrentRound(nextRound);
          remainingMsRef.current = config.workSec * 1000;
          setRemainingSec(config.workSec);
          feedbackService.playIntervalSwitch('work');
          client.start(Date.now() + config.workSec * 1000);
        }
        return;
      }

      // Fin de descanso -> pasar a siguiente ronda de TRABAJO
      const nextRound = roundRef.current + 1;
      roundRef.current = nextRound;
      phaseRef.current = 'work';
      setCurrentRound(nextRound);
      setPhase('work');
      remainingMsRef.current = config.workSec * 1000;
      setRemainingSec(config.workSec);
      feedbackService.playIntervalSwitch('work');
      client.start(Date.now() + config.workSec * 1000);
    });

    clientRef.current = client;

    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [config.restSec, config.rounds, config.workSec]);

  const handleToggleRun = () => {
    const client = clientRef.current;
    if (!client) {
      return;
    }

    if (isRunning) {
      client.stop();
      setIsRunning(false);
      return;
    }

    feedbackService.unlockAudio();

    if (isFinished || remainingMsRef.current <= 0) {
      phaseRef.current = 'work';
      roundRef.current = 1;
      setPhase('work');
      setCurrentRound(1);
      setIsFinished(false);
      remainingMsRef.current = config.workSec * 1000;
      setRemainingSec(config.workSec);
    }

    setIsRunning(true);
    client.start(Date.now() + remainingMsRef.current);
  };

  const handleReset = () => {
    clientRef.current?.stop();
    phaseRef.current = 'work';
    roundRef.current = 1;
    remainingMsRef.current = config.workSec * 1000;
    setIsRunning(false);
    setIsFinished(false);
    setPhase('work');
    setCurrentRound(1);
    setRemainingSec(config.workSec);
    setRoundsToLog(config.rounds);
  };

  const handleSave = async () => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    try {
      clientRef.current?.stop();
      setIsRunning(false);
      await onLogRounds(
        Math.max(1, roundsToLog),
        `${config.workSec}s trabajo / ${config.restSec}s descanso`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const isWorkPhase = phase === 'work';

  return (
    <div className="space-y-4">
      <div
        className={`rounded-2xl border p-5 text-center transition-colors ${
          isWorkPhase
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-amber-500/40 bg-amber-500/10'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-bold tracking-wider uppercase">
          <span className={isWorkPhase ? 'text-[#10b981]' : 'text-amber-400'}>
            {isFinished
              ? 'INTERVALOS COMPLETADOS'
              : isWorkPhase
                ? 'TRABAJO'
                : 'DESCANSO'}
          </span>
          <span className="rounded-full border border-[#27272a] bg-[#09090b] px-2.5 py-0.5 text-zinc-200">
            Ronda {currentRound} / {config.rounds}
          </span>
        </div>

        <p className="mt-3 font-mono text-5xl font-extrabold tracking-tight text-zinc-100 tabular-nums">
          {formatClock(remainingSec)}
        </p>

        <p className="mt-2 text-xs text-zinc-400">
           Esquema: {config.workSec}s activos · {config.restSec}s pausa
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleToggleRun}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${
              isRunning
                ? 'border border-amber-500/40 bg-amber-500/20 text-amber-200'
                : 'bg-[#10b981] text-zinc-950'
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                Pausar
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                Iniciar
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-4 text-sm font-semibold text-zinc-200 active:bg-zinc-800"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reiniciar
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-300">
            Rondas completadas a guardar
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Restar una ronda"
              onClick={() => setRoundsToLog((val) => Math.max(1, val - 1))}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#27272a] bg-[#18181b] text-zinc-200"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[2.5rem] text-center font-mono text-lg font-bold text-zinc-100">
              {roundsToLog}
            </span>
            <button
              type="button"
              aria-label="Sumar una ronda"
              onClick={() => setRoundsToLog((val) => val + 1)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#27272a] bg-[#18181b] text-zinc-200"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={() => void handleSave()}
          className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-sm font-bold text-zinc-950 active:bg-emerald-400 disabled:opacity-60"
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          Registrar rondas completadas ({roundsToLog})
        </button>
      </div>
    </div>
  );
}
