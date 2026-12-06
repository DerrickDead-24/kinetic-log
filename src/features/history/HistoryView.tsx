import { useCallback, useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';
import { ExportPanel } from '@/features/history/components/ExportPanel';
import { SessionDetailCard } from '@/features/history/components/SessionDetailCard';
import {
  type ExportRange,
  filterSessionsByRange,
} from '@/services/export/exportData';

interface HistoryViewProps {
  database?: KineticLogDB;
}

export function HistoryView({ database = db }: HistoryViewProps) {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [setLogs, setSetLogs] = useState<SetLog[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [range, setRange] = useState<ExportRange>('4weeks');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHistoryData = useCallback(async () => {
    await ensureSeeded(database);
    const [completedSessions, allLogs, allExercises] = await Promise.all([
      database.sessions.where('status').equals('completed').toArray(),
      database.setLogs.toArray(),
      database.exercises.toArray(),
    ]);

    completedSessions.sort((a, b) => b.startedAt - a.startedAt);
    setSessions(completedSessions);
    setSetLogs(allLogs);
    setExercises(allExercises);
  }, [database]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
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

        completedSessions.sort((a, b) => b.startedAt - a.startedAt);
        setSessions(completedSessions);
        setSetLogs(allLogs);
        setExercises(allExercises);
        setErrorMessage(null);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar el historial.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [database]);

  const filteredSessions = useMemo(
    () => filterSessionsByRange(sessions, range),
    [range, sessions],
  );

  const logsBySession = useMemo(() => {
    const map = new Map<string, SetLog[]>();
    for (const log of setLogs) {
      const bucket = map.get(log.sessionId);
      if (bucket) {
        bucket.push(log);
      } else {
        map.set(log.sessionId, [log]);
      }
    }
    return map;
  }, [setLogs]);

  const handleDeleteSession = async (sessionId: string) => {
    await database.transaction(
      'rw',
      [database.sessions, database.setLogs],
      async () => {
        await database.setLogs.where('sessionId').equals(sessionId).delete();
        await database.sessions.delete(sessionId);
      },
    );
    await loadHistoryData();
  };

  if (isLoading) {
    return (
      <div
        className="space-y-3"
        aria-busy="true"
        aria-label="Cargando historial de sesiones"
      >
        <div className="h-48 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
        <div className="h-24 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-500/30 bg-[#18181b] p-5 text-sm text-red-300"
      >
        <p className="font-semibold text-red-200">Error al leer el historial</p>
        <p className="mt-1">{errorMessage}</p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <ExportPanel
        range={range}
        onRangeChange={setRange}
        filteredSessions={filteredSessions}
        allSetLogs={setLogs}
        exercises={exercises}
        database={database}
        onBackupRestored={loadHistoryData}
      />

      {sessions.length === 0 ? (
        <section className="rounded-2xl border border-[#27272a] bg-[#18181b] p-6 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[#10b981]">
            <History className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-zinc-100">
            Aún no hay entrenamientos completados
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            Inicia tu primera sesión desde la pestaña Entrenar para visualizar
            tu bitácora, brechas unilaterales y reportes listos para IA.
          </p>
        </section>
      ) : filteredSessions.length === 0 ? (
        <section className="rounded-2xl border border-[#27272a] bg-[#18181b] p-5 text-center">
          <p className="text-sm font-semibold text-zinc-200">
            Sin sesiones en el corte seleccionado
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Amplía el filtro a &laquo;Todo el historial&raquo; para consultar
            sesiones anteriores.
          </p>
        </section>
      ) : (
        <div className="space-y-2.5">
          {filteredSessions.map((session, index) => (
            <SessionDetailCard
              key={session.id}
              session={session}
              sets={logsBySession.get(session.id) ?? []}
              defaultExpanded={index === 0}
              onDelete={handleDeleteSession}
            />
          ))}
        </div>
      )}
    </div>
  );
}
