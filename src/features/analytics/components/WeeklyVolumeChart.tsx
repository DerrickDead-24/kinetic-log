import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WeeklyVolumePoint } from '@/domain/analytics';

interface WeeklyVolumeChartProps {
  data: WeeklyVolumePoint[];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WeeklyVolumePoint }>;
}

function WeeklyVolumeTooltip({ active, payload }: CustomTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-xl border border-[#27272a] bg-[#18181b] px-3 py-2 text-xs text-zinc-100 shadow-xl">
      <p className="font-bold text-[#10b981]">Semana del {point.weekLabel}</p>
      <p className="mt-1 text-zinc-200">
        Series totales: <strong>{point.totalSets}</strong>
      </p>
      <p className="text-zinc-300">
        Sesiones: <strong>{point.sessions}</strong>
      </p>
      <p className="text-zinc-400">Duración: {point.durationMin} min</p>
    </div>
  );
}

export function WeeklyVolumeChart({ data }: WeeklyVolumeChartProps) {
  const hasAnyData = data.some(
    (point) => point.totalSets > 0 || point.sessions > 0,
  );

  return (
    <section
      aria-labelledby="weekly-volume-heading"
      className="space-y-3 rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#10b981] uppercase">
            Constancia y Volumen
          </p>
          <h3
            id="weekly-volume-heading"
            className="text-sm font-bold text-zinc-100"
          >
            Series totales por semana
          </h3>
        </div>
        <BarChart3 className="h-4 w-4 text-zinc-400" aria-hidden="true" />
      </div>

      {!hasAnyData ? (
        <div className="flex h-40 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] p-4 text-center text-xs text-zinc-400">
          Sin series registradas en este rango semanal.
        </div>
      ) : (
        <div className="h-56 w-full">
          <ResponsiveContainer
            width="100%"
            height={224}
            minWidth={240}
            initialDimension={{ width: 320, height: 224 }}
          >
            <BarChart
              data={data}
              margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#27272a"
                vertical={false}
              />
              <XAxis
                dataKey="weekLabel"
                stroke="#71717a"
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#27272a' }}
              />
              <YAxis
                stroke="#71717a"
                allowDecimals={false}
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                content={<WeeklyVolumeTooltip />}
              />
              <Bar
                dataKey="totalSets"
                name="Series"
                fill="#10b981"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
