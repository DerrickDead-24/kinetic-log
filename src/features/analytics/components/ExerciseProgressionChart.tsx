import { useEffect, useMemo, useState } from 'react';
import { Sparkles, TrendingUp } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  type ExerciseProgressionPoint,
  buildExerciseProgressionSeries,
} from '@/domain/analytics';
import { evaluateProgression } from '@/domain/metrics';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';

interface ExerciseProgressionChartProps {
  exercises: Exercise[];
  sessions: WorkoutSession[];
  setLogs: SetLog[];
}

interface ProgressionTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ExerciseProgressionPoint }>;
  unitLabel: string;
}

function ProgressionTooltip({
  active,
  payload,
  unitLabel,
}: ProgressionTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-xl border border-[#27272a] bg-[#18181b] px-3 py-2 text-xs text-zinc-100 shadow-xl">
      <p className="font-bold text-[#10b981]">{point.dateIso}</p>
      <p className="mt-1 text-zinc-200">
        Mejor serie efectiva:{' '}
        <strong>
          {point.bestValue} {unitLabel}
        </strong>
      </p>
      <p className="text-zinc-300">
        Promedio: {point.avgValue} {unitLabel} ({point.totalSets} series)
      </p>
      {point.maxLoadKg !== null && (
        <p className="text-zinc-300">Carga máx.: {point.maxLoadKg} kg</p>
      )}
      {point.avgRir !== null && (
        <p className="text-amber-300">RIR promedio: {point.avgRir}</p>
      )}
    </div>
  );
}

export function ExerciseProgressionChart({
  exercises,
  sessions,
  setLogs,
}: ExerciseProgressionChartProps) {
  const loggedExerciseIds = useMemo(() => {
    const completedIds = new Set(
      sessions.filter((s) => s.status === 'completed').map((s) => s.id),
    );
    const ids = new Set<string>();
    for (const log of setLogs) {
      if (completedIds.has(log.sessionId)) {
        ids.add(log.exerciseId);
      }
    }
    return ids;
  }, [sessions, setLogs]);

  const orderedExercises = useMemo(() => {
    return [...exercises]
      .filter((ex) => ex.type !== 'checklist')
      .sort((a, b) => {
        const aHas = loggedExerciseIds.has(a.id) ? 0 : 1;
        const bHas = loggedExerciseIds.has(b.id) ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        return a.name.localeCompare(b.name);
      });
  }, [exercises, loggedExerciseIds]);

  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    () => orderedExercises[0]?.id ?? '',
  );

  useEffect(() => {
    if (
      orderedExercises.length > 0 &&
      !orderedExercises.some((ex) => ex.id === selectedExerciseId)
    ) {
      setSelectedExerciseId(orderedExercises[0]!.id);
    }
  }, [orderedExercises, selectedExerciseId]);

  const selectedExercise =
    orderedExercises.find((ex) => ex.id === selectedExerciseId) ??
    orderedExercises[0] ??
    null;

  const seriesData = useMemo(() => {
    if (!selectedExercise) {
      return [];
    }
    return buildExerciseProgressionSeries(
      selectedExercise.id,
      sessions,
      setLogs,
    );
  }, [selectedExercise, sessions, setLogs]);

  const latestProgressionCheck = useMemo(() => {
    if (!selectedExercise) {
      return null;
    }

    const completedDescending = sessions
      .filter((s) => s.status === 'completed')
      .sort((a, b) => b.startedAt - a.startedAt);

    for (const session of completedDescending) {
      const sets = setLogs
        .filter(
          (log) =>
            log.sessionId === session.id &&
            log.exerciseId === selectedExercise.id,
        )
        .sort((a, b) => a.setNumber - b.setNumber);

      if (sets.length > 0) {
        return evaluateProgression(sets, selectedExercise);
      }
    }

    return null;
  }, [selectedExercise, sessions, setLogs]);

  const unitLabel =
    selectedExercise?.type === 'time'
      ? 's'
      : selectedExercise?.type === 'interval'
        ? 'rondas'
        : 'reps';

  return (
    <section
      aria-labelledby="exercise-progression-heading"
      className="space-y-3 rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#10b981] uppercase">
            Curva de Sobrecarga
          </p>
          <h3
            id="exercise-progression-heading"
            className="text-sm font-bold text-zinc-100"
          >
            Progresión por ejercicio y RIR
          </h3>
        </div>
        <TrendingUp className="h-4 w-4 text-zinc-400" aria-hidden="true" />
      </div>

      {orderedExercises.length > 0 && (
        <select
          aria-label="Seleccionar ejercicio para progresión"
          value={selectedExercise?.id ?? ''}
          onChange={(event) => setSelectedExerciseId(event.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-semibold text-zinc-100 focus:border-[#10b981] focus:outline-none"
        >
          {orderedExercises.map((ex) => {
            const hasData = loggedExerciseIds.has(ex.id);
            return (
              <option key={ex.id} value={ex.id}>
                {ex.name}
                {hasData ? '' : ' (sin datos)'}
              </option>
            );
          })}
        </select>
      )}

      {latestProgressionCheck && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            latestProgressionCheck.readyToProgress
              ? 'border-emerald-500/40 bg-emerald-500/10 text-[#10b981]'
              : 'border-[#27272a] bg-[#09090b] text-zinc-300'
          }`}
        >
          {latestProgressionCheck.readyToProgress && (
            <Sparkles
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
          )}
          <div>
            {latestProgressionCheck.readyToProgress && (
              <p className="font-bold">Listo para subir carga</p>
            )}
            <p className="text-[11px] leading-relaxed opacity-90">
              {latestProgressionCheck.reason}
            </p>
          </div>
        </div>
      )}

      {seriesData.length === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] p-4 text-center text-xs text-zinc-400">
          Aún no hay sesiones registradas para este ejercicio en la ventana
          actual.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="h-56 w-full">
            <ResponsiveContainer
              width="100%"
              height={224}
              minWidth={240}
              initialDimension={{ width: 320, height: 224 }}
            >
              <ComposedChart
                data={seriesData}
                margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="kineticBestGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#27272a"
                  vertical={false}
                />
                <XAxis
                  dataKey="dateLabel"
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#27272a' }}
                />
                <YAxis
                  yAxisId="left"
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 5]}
                  stroke="#f59e0b"
                  tick={{ fill: '#f59e0b', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={28}
                />
                <Tooltip
                  content={<ProgressionTooltip unitLabel={unitLabel} />}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="bestValue"
                  name="Mejor efectivo"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#kineticBestGrad)"
                  dot={{ r: 3.5, fill: '#10b981', strokeWidth: 0 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avgRir"
                  name="RIR promedio"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  connectNulls
                  dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-center gap-4 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
              Mejor efectivo ({unitLabel})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
              RIR promedio
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
