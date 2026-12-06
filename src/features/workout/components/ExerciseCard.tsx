import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckSquare,
  History,
  MessageSquarePlus,
  Minus,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { calculateUnilateralGap, evaluateProgression } from '@/domain/metrics';
import type { Exercise, SetLog } from '@/domain/types';
import { IntervalRunner } from '@/features/workout/components/IntervalRunner';
import {
  LoadPresetPicker,
  type LoadSelection,
} from '@/features/workout/components/LoadPresetPicker';
import { TimeExerciseRunner } from '@/features/workout/components/TimeExerciseRunner';
import { useWorkoutStore } from '@/store/useWorkoutStore';

interface ExerciseCardProps {
  exercise: Exercise;
  database?: KineticLogDB;
}

const RIR_CHIPS: Array<{ label: string; value: number }> = [
  { label: '0', value: 0 },
  { label: '1', value: 1 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4+', value: 4 },
];

function formatPrescription(exercise: Exercise): string {
  if (exercise.type === 'interval' && exercise.intervalConfig) {
    const { rounds, workSec, restSec } = exercise.intervalConfig;
    return `${rounds} rondas · ${workSec}s / ${restSec}s`;
  }
  if (exercise.type === 'checklist') {
    const total = exercise.checklistItems?.length ?? exercise.targetMax;
    return `${total} ítems posturales`;
  }
  if (exercise.type === 'time' && exercise.targetMin >= 600) {
    return `${exercise.targetSets} × ${Math.round(exercise.targetMin / 60)}-${Math.round(exercise.targetMax / 60)} min`;
  }
  return `${exercise.targetSets} × ${exercise.targetMin}-${exercise.targetMax} ${exercise.targetUnit}`;
}

function formatLastSetSummary(sets: SetLog[]): string {
  const first = sets[0];
  if (!first) {
    return '';
  }

  const valuesText = sets
    .map((set) =>
      set.isUnilateral
        ? `${set.leftValue ?? 0}/${set.rightValue ?? 0}`
        : `${set.value ?? 0}`,
    )
    .join(', ');

  const unitSuffix = first.type === 'time' ? 's' : first.type === 'interval' ? ' rondas' : ' reps';
  const loadPart = first.loadLabel ? ` · ${first.loadLabel}` : '';
  const rirPart = first.rir !== null ? ` · RIR ${first.rir}` : '';

  return `${valuesText}${unitSuffix}${loadPart}${rirPart}`;
}

export function ExerciseCard({ exercise, database = db }: ExerciseCardProps) {
  const activeSession = useWorkoutStore((state) => state.activeSession);
  const loadPresets = useWorkoutStore((state) => state.loadPresets);
  const completedSets = useWorkoutStore((state) => state.completedSets);
  const unilateralDraft = useWorkoutStore((state) => state.unilateralDraft);
  const checklistProgress = useWorkoutStore((state) => state.checklistProgress);

  const logStandardSet = useWorkoutStore((state) => state.logStandardSet);
  const recordUnilateralFirstSide = useWorkoutStore(
    (state) => state.recordUnilateralFirstSide,
  );
  const completeUnilateralSecondSide = useWorkoutStore(
    (state) => state.completeUnilateralSecondSide,
  );
  const cancelUnilateralDraft = useWorkoutStore(
    (state) => state.cancelUnilateralDraft,
  );
  const toggleChecklistItem = useWorkoutStore(
    (state) => state.toggleChecklistItem,
  );

  const defaultLoad = useMemo<LoadSelection>(() => {
    const preset = loadPresets.find(
      (item) => item.id === exercise.defaultLoadPresetId,
    );
    return preset
      ? { label: preset.label, totalKg: preset.totalKg }
      : { label: 'Peso corporal', totalKg: 0 };
  }, [exercise.defaultLoadPresetId, loadPresets]);

  const [selectedLoad, setSelectedLoad] = useState<LoadSelection>(defaultLoad);
  const [repsInput, setRepsInput] = useState<number>(exercise.targetMin);
  const [secondSideReps, setSecondSideReps] = useState<number>(
    exercise.targetMin,
  );
  const [selectedRir, setSelectedRir] = useState<number>(
    exercise.targetRir ?? 2,
  );
  const [showNoteField, setShowNoteField] = useState<boolean>(false);
  const [noteText, setNoteText] = useState<string>('');
  const [lastSessionSets, setLastSessionSets] = useState<SetLog[]>([]);

  useEffect(() => {
    setSelectedLoad(defaultLoad);
    setRepsInput(exercise.targetMin);
    setSecondSideReps(exercise.targetMin);
    setSelectedRir(exercise.targetRir ?? 2);
    setShowNoteField(false);
    setNoteText('');
  }, [defaultLoad, exercise.id, exercise.targetMin, exercise.targetRir]);

  const activeDraft =
    unilateralDraft?.exerciseId === exercise.id ? unilateralDraft : null;

  useEffect(() => {
    if (activeDraft) {
      setSecondSideReps(activeDraft.firstValue);
      if (activeDraft.rir !== null) {
        setSelectedRir(activeDraft.rir);
      }
    }
  }, [activeDraft]);

  useEffect(() => {
    let cancelled = false;

    async function loadPreviousCompletedExerciseSets() {
      try {
        const allExerciseLogs = await database.setLogs
          .where('exerciseId')
          .equals(exercise.id)
          .toArray();

        const previousLogs = allExerciseLogs.filter(
          (log) => log.sessionId !== activeSession?.id,
        );

        if (previousLogs.length === 0) {
          if (!cancelled) {
            setLastSessionSets([]);
          }
          return;
        }

        const uniqueSessionIds = Array.from(
          new Set(previousLogs.map((log) => log.sessionId)),
        );
        const relatedSessions = await database.sessions.bulkGet(uniqueSessionIds);

        const completedSessions = relatedSessions
          .filter(
            (sess): sess is NonNullable<typeof sess> =>
              sess !== undefined && sess.status === 'completed',
          )
          .sort((a, b) => b.startedAt - a.startedAt);

        const latestSession = completedSessions[0];
        if (!latestSession) {
          if (!cancelled) {
            setLastSessionSets([]);
          }
          return;
        }

        const latestSets = previousLogs
          .filter((log) => log.sessionId === latestSession.id)
          .sort((a, b) => a.setNumber - b.setNumber);

        if (!cancelled) {
          setLastSessionSets(latestSets);
        }
      } catch {
        if (!cancelled) {
          setLastSessionSets([]);
        }
      }
    }

    void loadPreviousCompletedExerciseSets();

    return () => {
      cancelled = true;
    };
  }, [activeSession?.id, database, exercise.id]);

  const exerciseCompletedSets = useMemo(
    () =>
      completedSets
        .filter((set) => set.exerciseId === exercise.id)
        .sort((a, b) => a.setNumber - b.setNumber),
    [completedSets, exercise.id],
  );

  const nextSetNumber = exerciseCompletedSets.length + 1;

  const progressionStatus = useMemo(() => {
    if (lastSessionSets.length === 0) {
      return null;
    }
    return evaluateProgression(lastSessionSets, exercise);
  }, [exercise, lastSessionSets]);

  const handleLogBilateralReps = async () => {
    await logStandardSet(
      {
        exerciseId: exercise.id,
        value: Math.max(0, repsInput),
        loadLabel: selectedLoad.label,
        loadKg: selectedLoad.totalKg,
        rir: selectedRir,
        note: noteText.trim() ? noteText.trim() : undefined,
      },
      database,
    );
    setNoteText('');
    setShowNoteField(false);
  };

  const firstSideDirection: 'left' | 'right' =
    exercise.defaultSideOrder === 'right_first' ? 'right' : 'left';
  const firstSideName = firstSideDirection === 'left' ? 'Izquierdo' : 'Derecho';
  const secondSideName =
    (activeDraft?.firstSide ?? firstSideDirection) === 'left'
      ? 'Derecho'
      : 'Izquierdo';

  const handleSaveFirstSide = () => {
    const cleanReps = Math.max(0, repsInput);
    recordUnilateralFirstSide({
      exerciseId: exercise.id,
      side: firstSideDirection,
      value: cleanReps,
      loadLabel: selectedLoad.label,
      loadKg: selectedLoad.totalKg,
      rir: selectedRir,
      note: noteText.trim() ? noteText.trim() : undefined,
    });
    setSecondSideReps(cleanReps);
  };

  const handleConfirmSecondSide = async () => {
    await completeUnilateralSecondSide(
      {
        value: Math.max(0, secondSideReps),
        rir: selectedRir,
        note: noteText.trim() ? noteText.trim() : undefined,
      },
      database,
    );
    setNoteText('');
    setShowNoteField(false);
  };

  const unilateralGapPreview = useMemo(() => {
    if (!activeDraft) {
      return null;
    }
    const leftVal =
      activeDraft.firstSide === 'left' ? activeDraft.firstValue : secondSideReps;
    const rightVal =
      activeDraft.firstSide === 'right'
        ? activeDraft.firstValue
        : secondSideReps;

    return calculateUnilateralGap(leftVal, rightVal);
  }, [activeDraft, secondSideReps]);

  const checklistItems = exercise.checklistItems ?? [];
  const checklistFlags =
    checklistProgress[exercise.id] ?? checklistItems.map(() => false);

  return (
    <section
      aria-labelledby="active-exercise-title"
      className="space-y-4 rounded-2xl border border-[#27272a] bg-[#18181b] p-4 shadow-sm"
    >
      {/* Cabecera del ejercicio */}
      <header className="space-y-2 border-b border-[#27272a] pb-3">
        <div className="flex items-start justify-between gap-2">
          <h2
            id="active-exercise-title"
            className="text-lg leading-snug font-bold text-zinc-100"
          >
            {exercise.name}
          </h2>
          <span className="shrink-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-[#10b981]">
            {formatPrescription(exercise)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-300">
          {exercise.restSec > 0 && (
            <span className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5">
              Descanso {exercise.restSec}s
            </span>
          )}

          {exercise.targetRir !== null && (
            <span className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5">
              RIR {exercise.targetRir}
              {exercise.lastSetRir !== null ? ' | Última 0-1' : ''}
            </span>
          )}

          {exercise.isUnilateral && (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-semibold text-[#10b981]">
              Unilateral ({firstSideDirection === 'left' ? 'Izq → Der' : 'Der → Izq'})
            </span>
          )}
        </div>

        {exercise.notes && (
          <p className="text-xs text-zinc-400">{exercise.notes}</p>
        )}

        {lastSessionSets.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 text-zinc-300">
              <History className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              <span>
                <strong className="text-zinc-200">Última sesión:</strong>{' '}
                {formatLastSetSummary(lastSessionSets)}
              </span>
            </div>

            {progressionStatus?.readyToProgress && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-[#10b981]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Listo para subir carga
              </span>
            )}
          </div>
        )}
      </header>

      {/* 1. Modo REPS BILATERAL */}
      {exercise.type === 'reps' && !exercise.isUnilateral && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-semibold">
                Serie {nextSetNumber} de {exercise.targetSets}
              </span>
              <span>
                Objetivo: {exercise.targetMin}-{exercise.targetMax} reps
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Restar una repetición"
                onClick={() => setRepsInput((val) => Math.max(0, val - 1))}
                className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
              >
                <Minus className="h-5 w-5" aria-hidden="true" />
              </button>

              <input
                type="number"
                inputMode="numeric"
                min="0"
                aria-label="Repeticiones"
                value={repsInput}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  setRepsInput(
                    Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0,
                  );
                }}
                className="min-h-[52px] w-full rounded-xl border border-[#27272a] bg-[#09090b] text-center font-mono text-2xl font-extrabold text-zinc-100 focus:border-[#10b981] focus:outline-none"
              />

              <button
                type="button"
                aria-label="Sumar una repetición"
                onClick={() => setRepsInput((val) => val + 1)}
                className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <LoadPresetPicker
            presets={loadPresets}
            defaultPresetId={exercise.defaultLoadPresetId}
            selectedLoad={selectedLoad}
            onSelect={setSelectedLoad}
          />

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-zinc-400">
              RIR (repeticiones en recámara)
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {RIR_CHIPS.map((chip) => {
                const isSelected = selectedRir === chip.value;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedRir(chip.value)}
                    className={`min-h-[44px] rounded-xl border text-sm font-bold transition-colors ${
                      isSelected
                        ? 'border-[#10b981] bg-emerald-500/15 text-[#10b981]'
                        : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowNoteField((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              {showNoteField ? 'Ocultar nota' : 'Añadir nota corta'}
            </button>

            {showNoteField && (
              <input
                type="text"
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
                placeholder="Ej. última repetición lenta..."
                aria-label="Nota de serie"
                className="mt-2 min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleLogBilateralReps()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-base font-bold text-zinc-950 shadow-sm active:bg-emerald-400"
          >
            <Check className="h-5 w-5" aria-hidden="true" />
            Registrar Serie {nextSetNumber}
          </button>
        </div>
      )}

      {/* 2. Modo REPS UNILATERAL (Flujo guiado en 2 pasos) */}
      {exercise.type === 'reps' && exercise.isUnilateral && (
        <div className="space-y-4">
          {!activeDraft ? (
            <>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
                <p className="text-xs font-bold tracking-wider text-[#10b981] uppercase">
                  Paso 1/2 — Lado {firstSideName}
                </p>
                <p className="mt-0.5 text-xs text-zinc-300">
                  Serie {nextSetNumber} · El descanso iniciará tras completar ambos lados.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label={`Restar repetición lado ${firstSideName.toLowerCase()}`}
                  onClick={() => setRepsInput((val) => Math.max(0, val - 1))}
                  className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
                >
                  <Minus className="h-5 w-5" aria-hidden="true" />
                </button>

                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  aria-label={`Repeticiones lado ${firstSideName.toLowerCase()}`}
                  value={repsInput}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    setRepsInput(
                      Number.isFinite(parsed)
                        ? Math.max(0, Math.floor(parsed))
                        : 0,
                    );
                  }}
                  className="min-h-[52px] w-full rounded-xl border border-[#27272a] bg-[#09090b] text-center font-mono text-2xl font-extrabold text-zinc-100 focus:border-[#10b981] focus:outline-none"
                />

                <button
                  type="button"
                  aria-label={`Sumar repetición lado ${firstSideName.toLowerCase()}`}
                  onClick={() => setRepsInput((val) => val + 1)}
                  className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <LoadPresetPicker
                presets={loadPresets}
                defaultPresetId={exercise.defaultLoadPresetId}
                selectedLoad={selectedLoad}
                onSelect={setSelectedLoad}
              />

              <button
                type="button"
                onClick={handleSaveFirstSide}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-base font-bold text-zinc-950 active:bg-emerald-400"
              >
                <span>
                  Guardar {firstSideName} → Ir a {secondSideName}
                </span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-zinc-200">
                  {activeDraft.firstSide === 'left' ? 'Izquierdo' : 'Derecho'}:{' '}
                  <strong className="text-[#10b981]">
                    {activeDraft.firstValue} reps
                  </strong>
                </span>
                <span className="text-zinc-400">{activeDraft.loadLabel}</span>
              </div>

              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5">
                <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                  Paso 2/2 — Lado {secondSideName}
                </p>
                <p className="mt-0.5 text-xs text-zinc-300">
                  Confirma las repeticiones del segundo lado para guardar la serie e iniciar el descanso.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label={`Restar repetición lado ${secondSideName.toLowerCase()}`}
                  onClick={() =>
                    setSecondSideReps((val) => Math.max(0, val - 1))
                  }
                  className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
                >
                  <Minus className="h-5 w-5" aria-hidden="true" />
                </button>

                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  aria-label={`Repeticiones lado ${secondSideName.toLowerCase()}`}
                  value={secondSideReps}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    setSecondSideReps(
                      Number.isFinite(parsed)
                        ? Math.max(0, Math.floor(parsed))
                        : 0,
                    );
                  }}
                  className="min-h-[52px] w-full rounded-xl border border-[#27272a] bg-[#09090b] text-center font-mono text-2xl font-extrabold text-zinc-100 focus:border-[#10b981] focus:outline-none"
                />

                <button
                  type="button"
                  aria-label={`Sumar repetición lado ${secondSideName.toLowerCase()}`}
                  onClick={() => setSecondSideReps((val) => val + 1)}
                  className="inline-flex min-h-[52px] w-16 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-lg font-bold text-zinc-100 active:bg-zinc-800"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {unilateralGapPreview &&
                unilateralGapPreview.weakerSide !== 'balanced' && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      Brecha de {unilateralGapPreview.diff} reps (
                      {unilateralGapPreview.gapPercent}%) · lado más débil:{' '}
                      <strong>
                        {unilateralGapPreview.weakerSide === 'left'
                          ? 'izquierdo'
                          : 'derecho'}
                      </strong>
                    </span>
                  </div>
                )}

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-zinc-400">
                  RIR de la serie
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {RIR_CHIPS.map((chip) => {
                    const isSelected = selectedRir === chip.value;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedRir(chip.value)}
                        className={`min-h-[44px] rounded-xl border text-sm font-bold transition-colors ${
                          isSelected
                            ? 'border-[#10b981] bg-emerald-500/15 text-[#10b981]'
                            : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelUnilateralDraft}
                  className="inline-flex min-h-[52px] items-center justify-center gap-1 rounded-xl border border-[#27272a] bg-[#09090b] px-4 text-sm font-semibold text-zinc-300 active:bg-zinc-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={() => void handleConfirmSecondSide()}
                  className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-sm font-bold text-zinc-950 active:bg-emerald-400"
                >
                  <Check className="h-5 w-5" aria-hidden="true" />
                  Confirmar {secondSideName} e Iniciar Descanso
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Modo TIME */}
      {exercise.type === 'time' && (
        <TimeExerciseRunner
          exercise={exercise}
          nextSetNumber={nextSetNumber}
          presets={loadPresets}
          selectedLoad={selectedLoad}
          onSelectLoad={setSelectedLoad}
          onLogTimeSet={async ({ seconds, rir, note }) => {
            await logStandardSet(
              {
                exerciseId: exercise.id,
                value: seconds,
                loadLabel: selectedLoad.label,
                loadKg: selectedLoad.totalKg,
                rir,
                note,
              },
              database,
            );
          }}
        />
      )}

      {/* 4. Modo INTERVAL */}
      {exercise.type === 'interval' && (
        <IntervalRunner
          exercise={exercise}
          onLogRounds={async (roundsCompleted, note) => {
            await logStandardSet(
              {
                exerciseId: exercise.id,
                value: roundsCompleted,
                loadLabel: 'Peso corporal',
                loadKg: 0,
                rir: null,
                note,
                autoStartRest: false,
              },
              database,
            );
          }}
        />
      )}

      {/* 5. Modo CHECKLIST */}
      {exercise.type === 'checklist' && (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-zinc-400">
            Marca cada postura al completarla ({checklistFlags.filter(Boolean).length}/
            {checklistItems.length})
          </p>

          <div className="space-y-2">
            {checklistItems.map((itemLabel, idx) => {
              const checked = Boolean(checklistFlags[idx]);
              return (
                <button
                  key={itemLabel}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() =>
                    void toggleChecklistItem(exercise.id, idx, database)
                  }
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors ${
                    checked
                      ? 'border-[#10b981] bg-emerald-500/10 text-zinc-100'
                      : 'border-[#27272a] bg-[#09090b] text-zinc-300'
                  }`}
                >
                  {checked ? (
                    <CheckSquare
                      className="h-5 w-5 shrink-0 text-[#10b981]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Square
                      className="h-5 w-5 shrink-0 text-zinc-500"
                      aria-hidden="true"
                    />
                  )}
                  <span>{itemLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Series registradas hoy en esta sesión */}
      {exerciseCompletedSets.length > 0 && (
        <div className="space-y-2 border-t border-[#27272a] pt-3">
          <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
            Series de hoy ({exerciseCompletedSets.length})
          </p>

          <ul className="space-y-1.5">
            {exerciseCompletedSets.map((loggedSet) => (
              <li
                key={loggedSet.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/15 font-bold text-[#10b981]">
                    {loggedSet.setNumber}
                  </span>

                  {loggedSet.isUnilateral ? (
                    <span className="font-semibold text-zinc-100">
                      Izq {loggedSet.leftValue} / Der {loggedSet.rightValue}{' '}
                      reps
                    </span>
                  ) : loggedSet.type === 'time' ? (
                    <span className="font-semibold text-zinc-100">
                      {loggedSet.value}s
                    </span>
                  ) : loggedSet.type === 'interval' ? (
                    <span className="font-semibold text-zinc-100">
                      {loggedSet.value} rondas
                    </span>
                  ) : loggedSet.type === 'checklist' ? (
                    <span className="font-semibold text-zinc-100">
                      {loggedSet.value}/{checklistItems.length} ítems
                    </span>
                  ) : (
                    <span className="font-semibold text-zinc-100">
                      {loggedSet.value} reps
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>{loggedSet.loadLabel}</span>
                  {loggedSet.rir !== null && <span>· RIR {loggedSet.rir}</span>}
                  {loggedSet.restSecActual !== null && (
                    <span className="text-[#10b981]">
                      · pausa {loggedSet.restSecActual}s
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
