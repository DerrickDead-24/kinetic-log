import { ShieldCheck, Zap } from 'lucide-react';
import type { PostureTagSummaryItem } from '@/domain/analytics';
import type { WorkoutSession } from '@/domain/types';

interface PostureInsightsCardProps {
  tags: PostureTagSummaryItem[];
  sessions: WorkoutSession[];
}

export function PostureInsightsCard({
  tags,
  sessions,
}: PostureInsightsCardProps) {
  const recentEnergySessions = [...sessions]
    .filter((s) => s.status === 'completed' && s.energyLevel !== null)
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-6);

  return (
    <section
      aria-labelledby="posture-insights-heading"
      className="space-y-4 rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#10b981] uppercase">
            Radar Corporal
          </p>
          <h3
            id="posture-insights-heading"
            className="text-sm font-bold text-zinc-100"
          >
            Postura, molestias y energía reciente
          </h3>
        </div>
        <ShieldCheck className="h-4 w-4 text-zinc-400" aria-hidden="true" />
      </div>

      {/* Etiquetas más frecuentes */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">
          Frecuencia de etiquetas registradas
        </p>

        {tags.length === 0 ? (
          <p className="rounded-xl border border-[#27272a] bg-[#09090b] px-3 py-2.5 text-xs text-zinc-400">
            Sin etiquetas de postura registradas en este periodo.
          </p>
        ) : (
          <ul className="space-y-2">
            {tags.map((item) => (
              <li key={item.tag} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">{item.tag}</span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {item.count} ({item.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#09090b]">
                  <div
                    className="h-full rounded-full bg-[#10b981]"
                    style={{ width: `${Math.min(100, item.pct)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Tendencia reciente de energía */}
      <div className="space-y-2 border-t border-[#27272a] pt-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          Tendencia reciente de energía (últimas sesiones)
        </p>

        {recentEnergySessions.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Aún no se ha registrado nivel de energía al cerrar sesiones.
          </p>
        ) : (
          <div className="grid grid-cols-6 gap-1.5">
            {recentEnergySessions.map((session) => {
              const level = session.energyLevel ?? 0;
              const barHeightPct = Math.round((level / 5) * 100);
              return (
                <div
                  key={session.id}
                  className="flex flex-col items-center gap-1 rounded-xl border border-[#27272a] bg-[#09090b] p-2"
                >
                  <div className="flex h-12 w-3 items-end overflow-hidden rounded-full bg-[#18181b]">
                    <div
                      className="w-full rounded-full bg-amber-400"
                      style={{ height: `${barHeightPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-zinc-100">
                    {level}/5
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    {session.dateIso.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
