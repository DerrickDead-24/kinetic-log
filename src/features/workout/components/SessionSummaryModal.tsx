import { useEffect, useState } from 'react';
import { CheckCircle2, Trash2, X } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { computeElapsedSec, formatClock } from '@/services/timer/timerMath';
import { useWorkoutStore } from '@/store/useWorkoutStore';

interface SessionSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  database?: KineticLogDB;
}

const ENERGY_LEVELS: readonly (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export const POSTURE_AND_DISCOMFORT_TAGS: readonly string[] = [
  'Postura sólida',
  'Pisada equilibrada',
  'Tensión cuello',
  'Molestia cadera/cintura',
  'Fatiga agarre',
  'Hombro cargado',
];

export function SessionSummaryModal({
  isOpen,
  onClose,
  database = db,
}: SessionSummaryModalProps) {
  const activeSession = useWorkoutStore((state) => state.activeSession);
  const completedSets = useWorkoutStore((state) => state.completedSets);
  const updateSessionMeta = useWorkoutStore((state) => state.updateSessionMeta);
  const finishSession = useWorkoutStore((state) => state.finishSession);
  const abandonSession = useWorkoutStore((state) => state.abandonSession);

  const [energyLevel, setEnergyLevel] = useState<1 | 2 | 3 | 4 | 5 | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [confirmDiscard, setConfirmDiscard] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && activeSession) {
      setEnergyLevel(activeSession.energyLevel);
      setSelectedTags(activeSession.postureTags);
      setNotes(activeSession.notes);
      setConfirmDiscard(false);
    }
  }, [activeSession, isOpen]);

  if (!isOpen || !activeSession) {
    return null;
  }

  const elapsedSec = computeElapsedSec(activeSession.startedAt, Date.now());
  const workedExerciseCount = new Set(
    completedSets.map((item) => item.exerciseId),
  ).size;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleSaveSession = async () => {
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    try {
      await updateSessionMeta(
        {
          energyLevel,
          postureTags: selectedTags,
          notes: notes.trim(),
        },
        database,
      );
      await finishSession(database);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmAbandon = async () => {
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    try {
      await abandonSession(database);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-summary-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-xs sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#27272a] bg-[#18181b] p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
              Cierre de sesión
            </p>
            <h2 id="session-summary-title" className="text-lg font-bold">
              {activeSession.routineDayName}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Cerrar resumen"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-zinc-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Métricas rápidas */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-2.5 text-center">
            <p className="text-[11px] text-zinc-400">Duración</p>
            <p className="mt-0.5 font-mono text-base font-bold text-zinc-100">
              {formatClock(elapsedSec)}
            </p>
          </div>
          <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-2.5 text-center">
            <p className="text-[11px] text-zinc-400">Series</p>
            <p className="mt-0.5 font-mono text-base font-bold text-[#10b981]">
              {completedSets.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-2.5 text-center">
            <p className="text-[11px] text-zinc-400">Ejercicios</p>
            <p className="mt-0.5 font-mono text-base font-bold text-zinc-100">
              {workedExerciseCount}
            </p>
          </div>
        </div>

        {/* Energía 1 a 5 */}
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-zinc-300">
            Nivel de energía percibida (1 a 5)
          </p>
          <div className="grid grid-cols-5 gap-2">
            {ENERGY_LEVELS.map((level) => {
              const isSelected = energyLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-label={`Energía ${level}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    setEnergyLevel((prev) => (prev === level ? null : level))
                  }
                  className={`min-h-[48px] rounded-xl border text-base font-bold transition-colors ${
                    isSelected
                      ? 'border-[#10b981] bg-emerald-500/15 text-[#10b981]'
                      : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>
        </div>

        {/* Etiquetas de postura y molestias */}
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-zinc-300">
            Postura y sensaciones articulares
          </p>
          <div className="flex flex-wrap gap-1.5">
            {POSTURE_AND_DISCOMFORT_TAGS.map((tag) => {
              const isSelected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleTag(tag)}
                  className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'border-[#10b981] bg-emerald-500/15 font-semibold text-[#10b981]'
                      : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notas */}
        <div className="mt-4 space-y-1.5">
          <label
            htmlFor="session-summary-notes"
            className="block text-xs font-semibold text-zinc-300"
          >
            Notas de entrenamiento
          </label>
          <textarea
            id="session-summary-notes"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Sensaciones, ajustes de carga o recordatorios para la próxima semana..."
            className="w-full rounded-xl border border-[#27272a] bg-[#09090b] p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
          />
        </div>

        {/* Botón principal Guardar */}
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void handleSaveSession()}
          className="mt-5 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-base font-bold text-zinc-950 active:bg-emerald-400 disabled:opacity-60"
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          Guardar entrenamiento
        </button>

        {/* Acción secundaria protegida Descartar */}
        <div className="mt-3 border-t border-[#27272a] pt-3">
          {!confirmDiscard ? (
            <button
              type="button"
              onClick={() => setConfirmDiscard(true)}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Descartar sesión
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#27272a] bg-[#09090b] text-xs font-semibold text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirmAbandon()}
                className="min-h-[44px] flex-1 rounded-xl border border-red-500/40 bg-red-500/15 text-xs font-bold text-red-300"
              >
                Confirmar descarte
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
