import { CalendarCheck2, Flame, Layers, Zap } from 'lucide-react';
import type { OverviewKpis } from '@/domain/analytics';

interface KpiGridProps {
  kpis: OverviewKpis;
}

export function KpiGrid({ kpis }: KpiGridProps) {
  return (
    <section
      aria-label="Indicadores clave de entrenamiento"
      className="grid grid-cols-2 gap-2.5"
    >
      <article className="rounded-2xl border border-[#27272a] bg-[#18181b] p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Sesiones (7d)
          </span>
          <CalendarCheck2
            className="h-4 w-4 text-[#10b981]"
            aria-hidden="true"
          />
        </div>
        <p className="mt-1.5 font-mono text-2xl font-extrabold text-zinc-100">
          {kpis.sessionsLast7Days}
          <span className="ml-1.5 text-sm font-semibold text-zinc-400">
            / {kpis.totalSessions}
          </span>
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-400">
          {kpis.totalMinutes} min acumulados
        </p>
      </article>

      <article className="rounded-2xl border border-[#27272a] bg-[#18181b] p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Adherencia
          </span>
          <Flame className="h-4 w-4 text-[#10b981]" aria-hidden="true" />
        </div>
        <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#10b981]">
          {kpis.currentWeekAdherencePct}%
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-400">
          Meta semanal: 6 días
        </p>
      </article>

      <article className="rounded-2xl border border-[#27272a] bg-[#18181b] p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Series totales
          </span>
          <Layers className="h-4 w-4 text-[#10b981]" aria-hidden="true" />
        </div>
        <p className="mt-1.5 font-mono text-2xl font-extrabold text-zinc-100">
          {kpis.totalSets}
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-400">
          Registradas en el corte
        </p>
      </article>

      <article className="rounded-2xl border border-[#27272a] bg-[#18181b] p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Energía prom.
          </span>
          <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" />
        </div>
        <p className="mt-1.5 font-mono text-2xl font-extrabold text-zinc-100">
          {kpis.avgEnergy !== null ? `${kpis.avgEnergy}/5` : 'N/D'}
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-400">
          Nivel percibido medio
        </p>
      </article>
    </section>
  );
}
