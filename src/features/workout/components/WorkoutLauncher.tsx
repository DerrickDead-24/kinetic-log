import { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Clock,
  Coffee,
  Flame,
  Play,
  Sparkles,
} from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import type { RoutineDay } from '@/domain/types';
import { feedbackService } from '@/services/audio/feedbackService';
import { useWorkoutStore } from '@/store/useWorkoutStore';

interface WorkoutLauncherProps {
  database?: KineticLogDB;
}

function getTodayDayOfWeek(): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const jsDay = new Date().getDay();
  return (jsDay === 0 ? 7 : jsDay) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export function WorkoutLauncher({ database = db }: WorkoutLauncherProps) {
  const startSession = useWorkoutStore((state) => state.startSession);

  const [days, setDays] = useState<RoutineDay[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [showWarmup, setShowWarmup] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const todayDow = getTodayDayOfWeek();

  useEffect(() => {
    let cancelled = false;

    async function loadDays() {
      try {
        await ensureSeeded(database);
        const ordered = await database.routineDays.orderBy('dayOfWeek').toArray();
        if (cancelled) {
          return;
        }

        const todayMatch =
          ordered.find((day) => day.dayOfWeek === todayDow) ?? ordered[0] ?? null;

        setDays(ordered);
        setSelectedDayId((current) => current ?? todayMatch?.id ?? null);
        setErrorMessage(null);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar la rutina.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadDays();

    return () => {
      cancelled = true;
    };
  }, [database, todayDow]);

  if (isLoading) {
    return (
      <div
        className="space-y-3"
        aria-busy="true"
        aria-label="Preparando selector de entrenamiento"
      >
        <div className="h-52 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
        <div className="h-36 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-500/30 bg-[#18181b] p-5 text-sm text-red-300"
      >
        <p className="font-semibold text-red-200">No se pudo preparar la sesión</p>
        <p className="mt-1">{errorMessage}</p>
      </section>
    );
  }

  const todayDay = days.find((day) => day.dayOfWeek === todayDow) ?? days[0];
  const selectedDay =
    days.find((day) => day.id === selectedDayId) ?? todayDay ?? null;

  if (!selectedDay) {
    return null;
  }

  const isTodaySelected = selectedDay.id === todayDay?.id;

  const handleStart = async () => {
    if (isStarting) {
      return;
    }

    setIsStarting(true);
    try {
      feedbackService.unlockAudio();
      await startSession(selectedDay.id, database);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Error al iniciar el entrenamiento.',
      );
      setIsStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="today-workout-heading"
        className="rounded-2xl border border-emerald-500/30 bg-[#18181b] p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-[#10b981]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Entrenamiento de hoy
          </span>

          <span className="inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-xs font-medium text-zinc-300">
            <Clock className="h-3.5 w-3.5 text-[#10b981]" aria-hidden="true" />
            ~{selectedDay.estimatedMinutes} min
          </span>
        </div>

        <div className="mt-3">
          <p className="text-xs font-bold tracking-wider text-zinc-400 uppercase">
            {selectedDay.code}
            {!isTodaySelected && todayDay
              ? ` · Moviendo sesión (hoy: ${todayDay.code})`
              : ''}
          </p>
          <h2
            id="today-workout-heading"
            className="mt-0.5 text-xl font-bold text-zinc-100"
          >
            {selectedDay.name}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">{selectedDay.focus}</p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-300">
          {selectedDay.isRestDay ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-zinc-300">
              <Coffee className="h-3.5 w-3.5 text-[#10b981]" aria-hidden="true" />
              Recuperación activa · Caminata y movilidad
            </span>
          ) : (
            <span className="rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1">
              {selectedDay.exerciseIds.length} bloques programados
            </span>
          )}
        </div>

        {selectedDay.warmupNotes.length > 0 && (
          <div className="mt-4 rounded-xl border border-[#27272a] bg-[#09090b]/70">
            <button
              type="button"
              aria-expanded={showWarmup}
              onClick={() => setShowWarmup((prev) => !prev)}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200"
            >
              <span className="inline-flex items-center gap-1.5 text-amber-400">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Calentamiento sugerido ({selectedDay.warmupNotes.length})
              </span>
              <ChevronDown
                className={`h-4 w-4 text-zinc-400 transition-transform ${
                  showWarmup ? 'rotate-180 text-[#10b981]' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {showWarmup && (
              <ul className="space-y-1.5 border-t border-[#27272a] px-3.5 py-3 text-xs text-zinc-300">
                {selectedDay.warmupNotes.map((note) => (
                  <li key={note}>• {note}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={isStarting}
          onClick={() => void handleStart()}
          className="mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 py-3 text-base font-bold text-zinc-950 shadow-sm transition-colors hover:bg-emerald-400 active:bg-emerald-500 disabled:opacity-60"
        >
          <Play className="h-5 w-5 fill-current" aria-hidden="true" />
          <span>
            {isStarting ? 'Iniciando...' : 'Iniciar entrenamiento'}
          </span>
        </button>
      </section>

      <section
        aria-labelledby="select-routine-day-heading"
        className="rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3
            id="select-routine-day-heading"
            className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-zinc-400 uppercase"
          >
            <Calendar className="h-3.5 w-3.5 text-[#10b981]" aria-hidden="true" />
            Elegir día de entrenamiento
          </h3>
          {!isTodaySelected && todayDay && (
            <button
              type="button"
              onClick={() => setSelectedDayId(todayDay.id)}
              className="text-xs font-semibold text-[#10b981] hover:underline"
            >
              Volver a hoy ({todayDay.code})
            </button>
          )}
        </div>

        <div className="space-y-2">
          {days.map((day) => {
            const isSelected = day.id === selectedDay.id;
            const isToday = day.id === todayDay?.id;

            return (
              <button
                key={day.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedDayId(day.id)}
                className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-[#10b981] bg-emerald-500/10 text-zinc-100'
                    : 'border-[#27272a] bg-[#09090b] text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      isSelected
                        ? 'bg-[#10b981] text-zinc-950'
                        : 'border border-[#27272a] bg-[#18181b] text-zinc-300'
                    }`}
                  >
                    {day.code}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {day.name}
                    </p>
                    <p className="truncate text-xs text-zinc-400">
                      {day.isRestDay
                        ? 'Descanso activo'
                        : `${day.exerciseIds.length} ejercicios · ~${day.estimatedMinutes} min`}
                    </p>
                  </div>
                </div>

                {isToday && (
                  <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-[#10b981]">
                    Hoy
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
