import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Scale } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  type UnilateralSymmetryPoint,
  buildUnilateralSymmetrySeries,
} from '@/domain/analytics';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';

interface SymmetryChartProps {
  exercises: Exercise[];
  sessions: WorkoutSession[];
  setLogs: SetLog[];
}

interface SymmetryTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: UnilateralSymmetryPoint }>;
}

function SymmetryTooltip({ active, payload }: SymmetryTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-xl border border-[#27272a] bg-[#18181b] px-3 py-2 text-xs text-zinc-100 shadow-xl">
      <p className="font-bold text-zinc-100">{point.dateIso}</p>
      <p className="mt-1 text-cyan-400">
        Izquierdo prom.: <strong>{point.leftAvg}</strong>
      </p>
      <p className="text-[#10b981]">
        Derecho prom.: <strong>{point.rightAvg}</strong>
      </p>
      <p className="mt-1 text-amber-300">Brecha: {point.gapPercent}%</p>
    </div>
  );
}

export function SymmetryChart({
  exercises,
  sessions,
  setLogs,
}: SymmetryChartProps) {
  const unilateralExercises = useMemo(() => {
    const completedIds = new Set(
      sessions.filter((s) => s.status === 'completed').map((s) => s.id),
    );
    const loggedIds = new Set(
      setLogs
        .filter((l) => l.isUnilateral && completedIds.has(l.sessionId))
        .map((l) => l.exerciseId),
    );

    return exercises
      .filter((ex) => ex.isUnilateral)
      .sort((a, b) => {
        const aHas = loggedIds.has(a.id) ? 0 : 1;
        const bHas = loggedIds.has(b.id) ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        return a.name.localeCompare(b.name);
      });
  }, [exercises, sessions, setLogs]);

  const [selectedId, setSelectedId] = useState<string>(
    () => unilateralExercises[0]?.id ?? '',
  );

  useEffect(() => {
    if (
      unilateralExercises.length > 0 &&
      !unilateralExercises.some((ex) => ex.id === selectedId)
    ) {
      setSelectedId(unilateralExercises[0]!.id);
    }
  }, [selectedId, unilateralExercises]);

  const activeExercise =
    unilateralExercises.find((ex) => ex.id === selectedId) ??
    unilateralExercises[0] ??
    null;

  const seriesData = useMemo(() => {
    if (!activeExercise) {
      return [];
    }
    return buildUnilateralSymmetrySeries(activeExercise.id, sessions, setLogs);
  }, [activeExercise, sessions, setLogs]);

  const latestPoint = seriesData.at(-1) ?? null;

  return (
    <section
      aria-labelledby="symmetry-chart-heading"
      className="space-y-3 rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-cyan-400 uppercase">
            Simetría Unilateral
          </p>
          <h3
            id="symmetry-chart-heading"
            className="text-sm font-bold text-zinc-100"
          >
            Izquierdo vs. Derecho
          </h3>
        </div>
        <Scale className="h-4 w-4 text-zinc-400" aria-hidden="true" />
      </div>

      {unilateralExercises.length > 0 && (
        <select
          aria-label="Seleccionar ejercicio unilateral"
          value={activeExercise?.id ?? ''}
          onChange={(event) => setSelectedId(event.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-semibold text-zinc-100 focus:border-[#10b981] focus:outline-none"
        >
          {unilateralExercises.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>
      )}

      {latestPoint && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            latestPoint.gapPercent < 10
              ? 'border-emerald-500/30 bg-emerald-500/10 text-[#10b981]'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {latestPoint.gapPercent < 10 ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Equilibrado</strong> · brecha actual:{' '}
                {latestPoint.gapPercent}% (Izq {latestPoint.leftAvg} vs Der{' '}
                {latestPoint.rightAvg})
              </span>
            </>
          ) : (
            <>
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                Brecha del <strong>{latestPoint.gapPercent}%</strong> · lado
                rezagado:{' '}
                <strong>
                  {latestPoint.weakerSide === 'left' ? 'izquierdo' : 'derecho'}
                </strong>
              </span>
            </>
          )}
        </div>
      )}

      {seriesData.length === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] p-4 text-center text-xs text-zinc-400">
          Sin registros unilaterales para este ejercicio en la ventana
          seleccionada.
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
              <BarChart
                data={seriesData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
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
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                  content={<SymmetryTooltip />}
                />
                <Bar
                  dataKey="leftAvg"
                  name="Izquierdo"
                  fill="#06b6d4"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={20}
                />
                <Bar
                  dataKey="rightAvg"
                  name="Derecho"
                  fill="#10b981"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-center gap-4 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#06b6d4]" />
              Izquierdo
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
              Derecho
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
