import { useEffect, useState } from 'react';
import { Check, Coffee, Flag, Volume2, VolumeX } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import type { Exercise } from '@/domain/types';
import { ExerciseCard } from '@/features/workout/components/ExerciseCard';
import { RestTimerBar } from '@/features/workout/components/RestTimerBar';
import { SessionSummaryModal } from '@/features/workout/components/SessionSummaryModal';
import { WorkoutLauncher } from '@/features/workout/components/WorkoutLauncher';
import { computeElapsedSec, formatClock } from '@/services/timer/timerMath';
import { useWorkoutStore } from '@/store/useWorkoutStore';

interface WorkoutViewProps {
  database?: KineticLogDB;
}

function getExerciseProgress(
  exercise: Exercise,
  completedSetsCount: number,
  checklistFlags: boolean[] | undefined,
): { label: string; isComplete: boolean } {
  if (exercise.type === 'checklist') {
    const total = exercise.checklistItems?.length ?? exercise.targetMax;
    const done = checklistFlags ? checklistFlags.filter(Boolean).length : 0;
    return {
      label: `${done}/${total}`,
      isComplete: total > 0 && done >= total,
    };
  }

  return {
    label: `${completedSetsCount}/${exercise.targetSets}`,
    isComplete: completedSetsCount >= exercise.targetSets,
  };
}

export function WorkoutView({ database = db }: WorkoutViewProps) {
  const activeSession = useWorkoutStore((state) => state.activeSession);
  const activeDay = useWorkoutStore((state) => state.activeDay);
  const exercises = useWorkoutStore((state) => state.exercises);
  const currentExerciseIndex = useWorkoutStore(
    (state) => state.currentExerciseIndex,
  );
  const completedSets = useWorkoutStore((state) => state.completedSets);
  const checklistProgress = useWorkoutStore((state) => state.checklistProgress);
  const restTimer = useWorkoutStore((state) => state.restTimer);
  const audioEnabled = useWorkoutStore((state) => state.audioEnabled);

  const setCurrentExerciseIndex = useWorkoutStore(
    (state) => state.setCurrentExerciseIndex,
  );
  const toggleAudio = useWorkoutStore((state) => state.toggleAudio);

  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isSummaryOpen, setIsSummaryOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!activeSession) {
      setElapsedSec(0);
      setIsSummaryOpen(false);
      return;
    }

    const updateClock = () => {
      setElapsedSec(computeElapsedSec(activeSession.startedAt, Date.now()));
    };

    updateClock();
    const intervalId = setInterval(updateClock, 1000);
    return () => {
      clearInterval(intervalId);
    };
  }, [activeSession]);

  if (!activeSession) {
    return <WorkoutLauncher database={database} />;
  }

  const currentExercise =
    exercises[currentExerciseIndex] ?? exercises[0] ?? null;

  return (
    <div className={`space-y-3 ${restTimer?.active ? 'pb-28' : ''}`}>
      {/* Barra superior compacta de sesión en vivo */}
      <section className="flex items-center justify-between gap-2 rounded-2xl border border-[#27272a] bg-[#18181b] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-zinc-100">
            {activeDay?.name ?? activeSession.routineDayName}
          </p>
          <p className="font-mono text-xs font-semibold text-[#10b981] tabular-nums">
            {formatClock(elapsedSec)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={audioEnabled ? 'Silenciar audio' : 'Activar audio'}
            aria-pressed={!audioEnabled}
            onClick={toggleAudio}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-zinc-300 active:bg-zinc-800"
          >
            {audioEnabled ? (
              <Volume2 className="h-4 w-4 text-[#10b981]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-zinc-500" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsSummaryOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 text-xs font-bold text-[#10b981] active:bg-emerald-500/25"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            Terminar
          </button>
        </div>
      </section>

      {/* Tira horizontal scrolleable de ejercicios */}
      {exercises.length > 0 && (
        <div
          role="tablist"
          aria-label="Ejercicios del día"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {exercises.map((ex, index) => {
            const setsForEx = completedSets.filter(
              (item) => item.exerciseId === ex.id,
            ).length;
            const progress = getExerciseProgress(
              ex,
              setsForEx,
              checklistProgress[ex.id],
            );
            const isCurrent = index === currentExerciseIndex;

            return (
              <button
                key={ex.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                onClick={() => setCurrentExerciseIndex(index)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  isCurrent
                    ? 'border-[#10b981] bg-emerald-500/15 text-zinc-100'
                    : progress.isComplete
                      ? 'border-emerald-500/30 bg-[#18181b] text-emerald-300'
                      : 'border-[#27272a] bg-[#18181b] text-zinc-400'
                }`}
              >
                <span className="max-w-[140px] truncate">{ex.name}</span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                    progress.isComplete
                      ? 'bg-[#10b981] text-zinc-950'
                      : 'bg-[#09090b] text-zinc-300'
                  }`}
                >
                  {progress.isComplete && (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  )}
                  {progress.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Contenido principal del ejercicio activo o día de descanso */}
      {currentExercise ? (
        <ExerciseCard
          key={currentExercise.id}
          exercise={currentExercise}
          database={database}
        />
      ) : (
        <section className="rounded-2xl border border-[#27272a] bg-[#18181b] p-6 text-center">
          <Coffee
            className="mx-auto h-8 w-8 text-[#10b981]"
            aria-hidden="true"
          />
          <h2 className="mt-2 text-base font-bold text-zinc-100">
            Sesión de descanso activo en curso
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Completa tu caminata ligera o movilidad suave y pulsa Terminar para
            guardar tus sensaciones del día.
          </p>
        </section>
      )}

      <RestTimerBar database={database} />

      <SessionSummaryModal
        isOpen={isSummaryOpen}
        onClose={() => setIsSummaryOpen(false)}
        database={database}
      />
    </div>
  );
}
