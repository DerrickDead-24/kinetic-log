import { useEffect, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import {
  type AnalyticsTimeWindow,
  buildPostureTagSummary,
  buildWeeklyVolumeSeries,
  computeOverviewKpis,
  filterCompletedSessionsByWindow,
} from '@/domain/analytics';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';
import { ExerciseProgressionChart } from '@/features/analytics/components/ExerciseProgressionChart';
import { KpiGrid } from '@/features/analytics/components/KpiGrid';
import { PostureInsightsCard } from '@/features/analytics/components/PostureInsightsCard';
import { SymmetryChart } from '@/features/analytics/components/SymmetryChart';
import { WeeklyVolumeChart } from '@/features/analytics/components/WeeklyVolumeChart';

interface AnalyticsViewProps {
  database?: KineticLogDB;
}

const TIME_WINDOW_OPTIONS: ReadonlyArray<{
  id: AnalyticsTimeWindow;
  label: string;
}> = [
  { id: '4weeks', label: 'Últimas 4 semanas' },
  { id: '8weeks', label: 'Últimas 8 semanas' },
  { id: 'all', label: 'Todo' },
];

export function AnalyticsView({ database = db }: AnalyticsViewProps) {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [setLogs, setSetLogs] = useState<SetLog[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [timeWindow, setTimeWindow] = useState<AnalyticsTimeWindow>('8weeks');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadAnalytics() {
      try {
        await ensureSeeded(database);
        const [completedSessions, allLogs, allExercises] = await Promise.all([
          database.sessions.where('status').equals('completed').toArray(),
          database.setLogs.toArray(),
          database.exercises.toArray(),
        ]);

        if (cancelled) {
          return;
        }

        setSessions(completedSessions);
        setSetLogs(allLogs);
        setExercises(allExercises);
        setErrorMessage(null);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar la telemetría local.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadAnalytics();

    return () => {
      cancelled = true;
    };
  }, [database]);

  const filteredSessions = useMemo(
    () => filterCompletedSessionsByWindow(sessions, timeWindow),
    [sessions, timeWindow],
  );

  const filteredSetLogs = useMemo(() => {
    const allowedIds = new Set(filteredSessions.map((session) => session.id));
    return setLogs.filter((log) => allowedIds.has(log.sessionId));
  }, [filteredSessions, setLogs]);

  const kpis = useMemo(
    () => computeOverviewKpis(filteredSessions, filteredSetLogs),
    [filteredSessions, filteredSetLogs],
  );

  const weeksToDisplay =
    timeWindow === '4weeks' ? 4 : timeWindow === '8weeks' ? 8 : 12;

  const weeklyVolumeData = useMemo(
    () =>
      buildWeeklyVolumeSeries(
        filteredSessions,
        filteredSetLogs,
        weeksToDisplay,
      ),
    [filteredSessions, filteredSetLogs, weeksToDisplay],
  );

  const postureSummary = useMemo(
    () => buildPostureTagSummary(filteredSessions),
    [filteredSessions],
  );

  if (isLoading) {
    return (
      <div
        className="space-y-3"
        aria-busy="true"
        aria-label="Cargando telemetría de progreso"
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-24 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
          <div className="h-24 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
        </div>
        <div className="h-60 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-500/30 bg-[#18181b] p-5 text-sm text-red-300"
      >
        <p className="font-semibold text-red-200">
          Error al cargar telemetría
        </p>
        <p className="mt-1">{errorMessage}</p>
      </section>
    );
  }

  if (sessions.length === 0) {
    return (
      <section className="rounded-2xl border border-[#27272a] bg-[#18181b] p-6 text-center">
        <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[#10b981]">
          <TrendingUp className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
          Telemetría y Progreso
        </p>
        <h2 className="mt-1 text-base font-bold text-zinc-100">
          Completa tu primer entrenamiento para desbloquear gráficas
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          A medida que registres sesiones en la pestaña Entrenar, aquí verás tu
          volumen semanal, curvas de progresión por ejercicio, simetría
          Izquierdo vs. Derecho y radar de postura.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* Selector de ventana temporal */}
      <div
        role="group"
        aria-label="Ventana temporal de análisis"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#27272a] bg-[#18181b] p-1.5"
      >
        {TIME_WINDOW_OPTIONS.map((option) => {
          const isSelected = timeWindow === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setTimeWindow(option.id)}
              className={`min-h-[40px] rounded-xl px-2 text-xs font-semibold transition-colors ${
                isSelected
                  ? 'bg-emerald-500/15 text-[#10b981]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <KpiGrid kpis={kpis} />

      <WeeklyVolumeChart data={weeklyVolumeData} />

      <ExerciseProgressionChart
        exercises={exercises}
        sessions={filteredSessions}
        setLogs={filteredSetLogs}
      />

      <SymmetryChart
        exercises={exercises}
        sessions={filteredSessions}
        setLogs={filteredSetLogs}
      />

      <PostureInsightsCard tags={postureSummary} sessions={filteredSessions} />
    </div>
  );
}

export default AnalyticsView;
