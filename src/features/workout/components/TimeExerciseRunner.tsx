import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { Exercise, LoadPreset } from '@/domain/types';
import {
  LoadPresetPicker,
  type LoadSelection,
} from '@/features/workout/components/LoadPresetPicker';
import { feedbackService } from '@/services/audio/feedbackService';
import { formatClock } from '@/services/timer/timerMath';

interface TimeExerciseRunnerProps {
  exercise: Exercise;
  nextSetNumber: number;
  presets: LoadPreset[];
  selectedLoad: LoadSelection;
  onSelectLoad: (load: LoadSelection) => void;
  onLogTimeSet: (params: {
    seconds: number;
    rir: number | null;
    note?: string;
  }) => Promise<void>;
}

const RIR_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: 'Sin RIR', value: null },
  { label: '0', value: 0 },
  { label: '1', value: 1 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4+', value: 4 },
];

export function TimeExerciseRunner({
  exercise,
  nextSetNumber,
  presets,
  selectedLoad,
  onSelectLoad,
  onLogTimeSet,
}: TimeExerciseRunnerProps) {
  const [seconds, setSeconds] = useState<number>(exercise.targetMin);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [selectedRir, setSelectedRir] = useState<number | null>(
    exercise.targetRir,
  );
  const [note, setNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const startedAtRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const intervalId = setInterval(() => {
      if (startedAtRef.current === null) {
        return;
      }
      const totalMs =
        accumulatedMsRef.current + (Date.now() - startedAtRef.current);
      setSeconds(Math.max(1, Math.floor(totalMs / 1000)));
    }, 200);

    return () => {
      clearInterval(intervalId);
    };
  }, [isRunning]);

  const handleToggleStopwatch = () => {
    if (isRunning) {
      if (startedAtRef.current !== null) {
        accumulatedMsRef.current += Date.now() - startedAtRef.current;
        startedAtRef.current = null;
      }
      const measured = Math.max(1, Math.floor(accumulatedMsRef.current / 1000));
      setSeconds(measured);
      setIsRunning(false);
      return;
    }

    feedbackService.unlockAudio();
    if (accumulatedMsRef.current === 0) {
      setSeconds(0);
    }
    startedAtRef.current = Date.now();
    setIsRunning(true);
  };

  const handleResetStopwatch = () => {
    startedAtRef.current = null;
    accumulatedMsRef.current = 0;
    setIsRunning(false);
    setSeconds(exercise.targetMin);
  };

  const handleAdjustManual = (deltaSec: number) => {
    setSeconds((prev) => {
      const next = Math.max(5, prev + deltaSec);
      if (!isRunning) {
        accumulatedMsRef.current = next * 1000;
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    try {
      if (isRunning && startedAtRef.current !== null) {
        accumulatedMsRef.current += Date.now() - startedAtRef.current;
        startedAtRef.current = null;
        setIsRunning(false);
      }

      await onLogTimeSet({
        seconds: Math.max(1, seconds),
        rir: selectedRir,
        note: note.trim() ? note.trim() : undefined,
      });

      accumulatedMsRef.current = 0;
      setSeconds(exercise.targetMin);
      setNote('');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#27272a] bg-[#09090b] p-4 text-center">
        <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
          Cronómetro de ejecución
        </p>

        <p className="mt-2 font-mono text-4xl font-extrabold text-zinc-100 tabular-nums">
          {formatClock(seconds)}
        </p>
        <p className="mt-0.5 text-xs text-zinc-400">{seconds} segundos</p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleToggleStopwatch}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold ${
              isRunning
                ? 'border border-amber-500/40 bg-amber-500/20 text-amber-200'
                : 'border border-emerald-500/40 bg-emerald-500/15 text-[#10b981]'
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
            onClick={handleResetStopwatch}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#18181b] px-4 text-sm font-semibold text-zinc-200"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reiniciar
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-3 border-t border-[#27272a] pt-3">
          <button
            type="button"
            onClick={() => handleAdjustManual(-5)}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#27272a] bg-[#18181b] text-sm font-bold text-zinc-200 active:bg-zinc-800"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
            5s
          </button>
          <button
            type="button"
            onClick={() => handleAdjustManual(5)}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#27272a] bg-[#18181b] text-sm font-bold text-zinc-200 active:bg-zinc-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            5s
          </button>
        </div>
      </div>

      <LoadPresetPicker
        presets={presets}
        defaultPresetId={exercise.defaultLoadPresetId}
        selectedLoad={selectedLoad}
        onSelect={onSelectLoad}
      />

      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-zinc-400">
          RIR opcional
        </span>
        <div className="grid grid-cols-6 gap-1.5">
          {RIR_OPTIONS.map((option) => {
            const isSelected = selectedRir === option.value;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedRir(option.value)}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-[#10b981] bg-emerald-500/15 text-[#10b981]'
                    : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <input
        type="text"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Nota rápida opcional..."
        aria-label="Nota de serie por tiempo"
        className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
      />

      <button
        type="button"
        disabled={isSaving}
        onClick={() => void handleSubmit()}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-base font-bold text-zinc-950 active:bg-emerald-400 disabled:opacity-60"
      >
        <Check className="h-5 w-5" aria-hidden="true" />
        Registrar serie {nextSetNumber}
      </button>
    </div>
  );
}
