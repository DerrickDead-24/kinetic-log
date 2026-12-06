import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Trash2,
  Zap,
} from 'lucide-react';
import { calculateUnilateralGap } from '@/domain/metrics';
import type { SetLog, WorkoutSession } from '@/domain/types';
import { formatClock } from '@/services/timer/timerMath';

interface SessionDetailCardProps {
  session: WorkoutSession;
  sets: SetLog[];
  defaultExpanded?: boolean;
  onDelete: (sessionId: string) => Promise<void>;
}

interface ExerciseGroup {
  exerciseId: string;
  exerciseName: string;
  items: SetLog[];
}

function formatSetResult(set: SetLog): string {
  if (set.isUnilateral) {
    return `Izq ${set.leftValue ?? 0} / Der ${set.rightValue ?? 0} reps`;
  }
  if (set.type === 'time') {
    return `${set.value ?? 0}s`;
  }
  if (set.type === 'interval') {
    return `${set.value ?? 0} rondas`;
  }
  if (set.type === 'checklist') {
    return `${set.value ?? 0} ítems`;
  }
  return `${set.value ?? 0} reps`;
}

export function SessionDetailCard({
  session,
  sets,
  defaultExpanded = false,
  onDelete,
}: SessionDetailCardProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const groupedSets = useMemo<ExerciseGroup[]>(() => {
    const ordered = [...sets].sort(
      (a, b) => a.completedAt - b.completedAt || a.setNumber - b.setNumber,
    );
    const groups = new Map<string, ExerciseGroup>();

    for (const item of ordered) {
      const existing = groups.get(item.exerciseId);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(item.exerciseId, {
          exerciseId: item.exerciseId,
          exerciseName: item.exerciseName,
          items: [item],
        });
      }
    }

    return [...groups.values()];
  }, [sets]);

  const handleConfirmDelete = async () => {
    if (isDeleting) {
      return;
    }
    setIsDeleting(true);
    try {
      await onDelete(session.id);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-[#27272a] bg-[#18181b]">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => {
          setIsExpanded((prev) => !prev);
          setConfirmDelete(false);
        }}
        className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-zinc-800/40 focus-visible:ring-2 focus-visible:ring-[#10b981] focus-visible:outline-none"
      >
        <div className="flex w-full items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
              {session.dateIso}
            </p>
            <h3 className="mt-0.5 truncate text-base font-bold text-zinc-100">
              {session.routineDayName}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-2 py-1 font-mono text-xs font-semibold text-zinc-300">
              <Clock className="h-3 w-3 text-[#10b981]" aria-hidden="true" />
              {formatClock(session.durationSec)}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 transition-transform ${
                isExpanded ? 'rotate-180 text-[#10b981]' : ''
              }`}
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 font-medium text-zinc-300">
            {sets.length} series
          </span>

          {session.energyLevel !== null && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-semibold text-[#10b981]">
              <Zap className="h-3 w-3" aria-hidden="true" />
              Energía {session.energyLevel}/5
            </span>
          )}

          {session.postureTags.map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-zinc-300"
            >
              {tag}
            </span>
          ))}
        </div>

        {session.notes.trim().length > 0 && (
          <p className="line-clamp-2 text-xs text-zinc-400">{session.notes}</p>
        )}
      </button>

      {isExpanded && (
        <div className="space-y-3 border-t border-[#27272a] bg-[#09090b]/60 p-4">
          {groupedSets.length === 0 ? (
            <p className="text-xs text-zinc-400">
              Sesión completada sin series individuales registradas.
            </p>
          ) : (
            <div className="space-y-2.5">
              {groupedSets.map((group) => (
                <div
                  key={group.exerciseId}
                  className="rounded-xl border border-[#27272a] bg-[#18181b] p-3"
                >
                  <p className="text-sm font-semibold text-zinc-100">
                    {group.exerciseName}
                  </p>

                  <ul className="mt-2 space-y-1.5">
                    {group.items.map((set) => {
                      const gap =
                        set.isUnilateral &&
                        set.leftValue !== null &&
                        set.rightValue !== null
                          ? calculateUnilateralGap(
                              set.leftValue,
                              set.rightValue,
                            )
                          : null;

                      return (
                        <li
                          key={set.id}
                          className="rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-zinc-100">
                              <span className="mr-1.5 text-[#10b981]">
                                #{set.setNumber}
                              </span>
                              {formatSetResult(set)}
                            </span>

                            <span className="text-[11px] text-zinc-400">
                              {set.loadLabel}
                              {set.rir !== null ? ` · RIR ${set.rir}` : ''}
                              {set.restSecActual !== null
                                ? ` · pausa ${set.restSecActual}s`
                                : ''}
                            </span>
                          </div>

                          {gap && gap.weakerSide !== 'balanced' && (
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-300">
                              <AlertTriangle
                                className="h-3 w-3 text-amber-400"
                                aria-hidden="true"
                              />
                              Brecha {gap.diff} ({gap.gapPercent}%) · más débil:{' '}
                              {gap.weakerSide === 'left'
                                ? 'izquierdo'
                                : 'derecho'}
                            </p>
                          )}

                          {set.note && (
                            <p className="mt-1 text-[11px] text-zinc-400">
                              Nota: {set.note}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {/* Eliminación protegida de 2 pasos */}
          <div className="border-t border-[#27272a] pt-2.5">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-zinc-400 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Eliminar sesión
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[42px] flex-1 rounded-xl border border-[#27272a] bg-[#18181b] text-xs font-semibold text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[42px] flex-1 rounded-xl border border-red-500/40 bg-red-500/15 text-xs font-bold text-red-300 disabled:opacity-60"
                >
                  Confirmar eliminación
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
