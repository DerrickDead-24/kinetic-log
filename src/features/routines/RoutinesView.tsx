import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronDown,
  Clock,
  Coffee,
  Dumbbell,
  Flame,
  Pencil,
  Plus,
  Repeat,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import type { Exercise, LoadPreset, RoutineDay } from '@/domain/types';
import { ExerciseEditorModal } from '@/features/routines/components/ExerciseEditorModal';
import { LoadPresetsModal } from '@/features/routines/components/LoadPresetsModal';

interface RoutinesViewProps {
  database?: KineticLogDB;
}

function formatTargetRange(exercise: Exercise): string {
  if (exercise.type === 'interval' && exercise.intervalConfig) {
    const { rounds, workSec, restSec } = exercise.intervalConfig;
    return `${rounds} rondas · ${workSec}s / ${restSec}s`;
  }

  if (exercise.type === 'checklist') {
    const count = exercise.checklistItems?.length ?? exercise.targetMax;
    return `Checklist · ${count} ítems`;
  }

  if (exercise.type === 'time') {
    if (exercise.targetMin >= 600) {
      const minMinutes = Math.round(exercise.targetMin / 60);
      const maxMinutes = Math.round(exercise.targetMax / 60);
      return `${exercise.targetSets}×${minMinutes}-${maxMinutes} min`;
    }
    return `${exercise.targetSets}×${exercise.targetMin}-${exercise.targetMax} s`;
  }

  return `${exercise.targetSets}×${exercise.targetMin}-${exercise.targetMax} reps`;
}

function formatRest(restSec: number): string {
  if (restSec <= 0) {
    return 'Sin pausa fija';
  }
  return `Descanso ${restSec}s`;
}

function formatSideOrder(order: Exercise['defaultSideOrder']): string {
  if (order === 'right_first') {
    return 'Unilateral (Der → Izq)';
  }
  return 'Unilateral (Izq → Der)';
}

export function RoutinesView({ database = db }: RoutinesViewProps) {
  const [days, setDays] = useState<RoutineDay[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [presets, setPresets] = useState<LoadPreset[]>([]);
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);
  const [addingForDayId, setAddingForDayId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [linkToDayIdOnCreate, setLinkToDayIdOnCreate] = useState<string | null>(
    null,
  );
  const [presetsModalOpen, setPresetsModalOpen] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reloadCatalog = useCallback(async () => {
    await ensureSeeded(database);
    const [loadedDays, loadedExercises, loadedPresets] = await Promise.all([
      database.routineDays.orderBy('dayOfWeek').toArray(),
      database.exercises.toArray(),
      database.loadPresets.toArray(),
    ]);

    setDays(loadedDays);
    setExercises(loadedExercises);
    setPresets(loadedPresets);
    setExpandedDayId((prev) => prev ?? loadedDays[0]?.id ?? null);
  }, [database]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        await ensureSeeded(database);
        const [loadedDays, loadedExercises, loadedPresets] = await Promise.all([
          database.routineDays.orderBy('dayOfWeek').toArray(),
          database.exercises.toArray(),
          database.loadPresets.toArray(),
        ]);

        if (cancelled) {
          return;
        }

        setDays(loadedDays);
        setExercises(loadedExercises);
        setPresets(loadedPresets);
        setExpandedDayId((prev) => prev ?? loadedDays[0]?.id ?? null);
        setErrorMessage(null);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar la rutina local.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [database]);

  const exerciseMap = new Map(exercises.map((ex) => [ex.id, ex]));
  const presetMap = new Map(presets.map((p) => [p.id, p]));

  const handleMoveExercise = async (
    day: RoutineDay,
    index: number,
    direction: -1 | 1,
  ) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= day.exerciseIds.length) {
      return;
    }

    const nextIds = [...day.exerciseIds];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIndex, 0, moved);

    await database.routineDays.update(day.id, { exerciseIds: nextIds });
    await reloadCatalog();
  };

  const handleRemoveFromDay = async (day: RoutineDay, exerciseId: string) => {
    const nextIds = day.exerciseIds.filter((id) => id !== exerciseId);
    await database.routineDays.update(day.id, { exerciseIds: nextIds });
    await reloadCatalog();
  };

  const handleAttachExistingExercise = async (
    day: RoutineDay,
    exerciseId: string,
  ) => {
    if (day.exerciseIds.includes(exerciseId)) {
      return;
    }

    const nextIds = [...day.exerciseIds, exerciseId];
    await database.routineDays.update(day.id, {
      exerciseIds: nextIds,
      isRestDay: false,
    });
    setAddingForDayId(null);
    await reloadCatalog();
  };

  const openEditModal = (exercise: Exercise) => {
    setEditingExercise(exercise);
    setLinkToDayIdOnCreate(null);
    setEditorOpen(true);
  };

  const openCreateModalForDay = (dayId: string) => {
    setEditingExercise(null);
    setLinkToDayIdOnCreate(dayId);
    setAddingForDayId(null);
    setEditorOpen(true);
  };

  const handleExerciseSaved = async (saved: Exercise) => {
    if (linkToDayIdOnCreate) {
      const targetDay = await database.routineDays.get(linkToDayIdOnCreate);
      if (targetDay && !targetDay.exerciseIds.includes(saved.id)) {
        await database.routineDays.update(targetDay.id, {
          exerciseIds: [...targetDay.exerciseIds, saved.id],
          isRestDay: false,
        });
      }
    }
    setLinkToDayIdOnCreate(null);
    await reloadCatalog();
  };

  if (isLoading) {
    return (
      <div
        className="space-y-3"
        aria-busy="true"
        aria-label="Cargando rutina semanal"
      >
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-20 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]"
          />
        ))}
      </div>
    );
  }

  if (errorMessage) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-500/30 bg-[#18181b] p-5 text-sm text-red-300"
      >
        <p className="font-semibold text-red-200">Error al leer IndexedDB</p>
        <p className="mt-1 text-red-300/90">{errorMessage}</p>
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[#27272a] bg-[#18181b] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[#10b981]">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
                Planificación Modular
              </p>
              <h2 className="text-base font-semibold text-zinc-100">
                Semana de 6 días + Descanso
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPresetsModalOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-bold text-zinc-200 hover:border-emerald-500/40 active:bg-zinc-800"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#10b981]" aria-hidden="true" />
            Equipo / Cargas
          </button>
        </div>
      </section>

      <div className="space-y-2.5">
        {days.map((day) => {
          const isExpanded = expandedDayId === day.id;
          const dayExercises = day.exerciseIds
            .map((id) => exerciseMap.get(id))
            .filter((ex): ex is Exercise => ex !== undefined);
          const availableToAttach = exercises.filter(
            (ex) => !day.exerciseIds.includes(ex.id),
          );

          return (
            <article
              key={day.id}
              className="overflow-hidden rounded-2xl border border-[#27272a] bg-[#18181b]"
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => {
                  setExpandedDayId((current) =>
                    current === day.id ? null : day.id,
                  );
                  setAddingForDayId(null);
                }}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-zinc-800/40 focus-visible:ring-2 focus-visible:ring-[#10b981] focus-visible:outline-none"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-xl border text-xs font-bold tracking-wider ${
                      day.isRestDay
                        ? 'border-zinc-700 bg-[#09090b] text-zinc-400'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-[#10b981]'
                    }`}
                  >
                    {day.code}
                  </span>

                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-zinc-100">
                      {day.name}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {day.focus}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-2 py-1 text-[11px] font-medium text-zinc-300">
                    <Clock className="h-3 w-3 text-[#10b981]" aria-hidden="true" />
                    {day.estimatedMinutes} min
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-zinc-400 transition-transform ${
                      isExpanded ? 'rotate-180 text-[#10b981]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </button>

              {isExpanded && (
                <div className="space-y-3 border-t border-[#27272a] bg-[#09090b]/60 p-4">
                  {day.warmupNotes.length > 0 && (
                    <div className="rounded-xl border border-[#27272a] bg-[#18181b]/70 p-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                        <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                        Calentamiento
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-zinc-300">
                        {day.warmupNotes.map((note) => (
                          <li key={note}>• {note}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {day.isRestDay && dayExercises.length === 0 ? (
                    <div className="rounded-xl border border-[#27272a] bg-[#18181b] p-4 text-center">
                      <Coffee
                        className="mx-auto h-6 w-6 text-[#10b981]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-sm font-medium text-zinc-100">
                        Día de recuperación activa
                      </p>
                      <p className="mt-1 text-xs text-zinc-400">
                        Sin bloques de fuerza ni series registradas. Prioriza
                        caminata ligera, sueño e hidratación.
                      </p>
                    </div>
                  ) : (
                    <ol className="space-y-2.5">
                      {dayExercises.map((exercise, index) => {
                        const preset = presetMap.get(
                          exercise.defaultLoadPresetId,
                        );

                        return (
                          <li
                            key={exercise.id}
                            className="rounded-xl border border-[#27272a] bg-[#18181b] p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-zinc-100">
                                  <span className="mr-1.5 text-xs font-bold text-[#10b981]">
                                    {index + 1}.
                                  </span>
                                  {exercise.name}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-[#10b981]">
                                {formatTargetRange(exercise)}
                              </span>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-zinc-300">
                                <Dumbbell
                                  className="h-3 w-3 text-zinc-400"
                                  aria-hidden="true"
                                />
                                {preset?.label ?? 'Peso corporal'}
                              </span>

                              <span className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-zinc-300">
                                {formatRest(exercise.restSec)}
                              </span>

                              {exercise.targetRir !== null && (
                                <span className="rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-zinc-300">
                                  RIR {exercise.targetRir}
                                  {exercise.lastSetRir !== null
                                    ? ` · última ${exercise.lastSetRir}`
                                    : ''}
                                </span>
                              )}

                              {exercise.isUnilateral && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-[#10b981]">
                                  <Repeat
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  {formatSideOrder(exercise.defaultSideOrder)}
                                </span>
                              )}
                            </div>

                            {exercise.checklistItems &&
                              exercise.checklistItems.length > 0 && (
                                <ul className="mt-2 grid grid-cols-1 gap-1 border-t border-[#27272a] pt-2 text-xs text-zinc-400">
                                  {exercise.checklistItems.map((item) => (
                                    <li key={item}>✓ {item}</li>
                                  ))}
                                </ul>
                              )}

                            {/* Barra discreta de acciones CRUD */}
                            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#27272a] pt-2.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  aria-label={`Subir ${exercise.name}`}
                                  onClick={() =>
                                    void handleMoveExercise(day, index, -1)
                                  }
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#27272a] bg-[#09090b] text-zinc-300 disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === dayExercises.length - 1}
                                  aria-label={`Bajar ${exercise.name}`}
                                  onClick={() =>
                                    void handleMoveExercise(day, index, 1)
                                  }
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#27272a] bg-[#09090b] text-zinc-300 disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Editar ${exercise.name}`}
                                  onClick={() => openEditModal(exercise)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-emerald-500/40"
                                >
                                  <Pencil className="h-3 w-3 text-[#10b981]" aria-hidden="true" />
                                  Editar
                                </button>

                                <button
                                  type="button"
                                  aria-label={`Quitar ${exercise.name} del día`}
                                  onClick={() =>
                                    void handleRemoveFromDay(day, exercise.id)
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 text-[11px] font-semibold text-zinc-400 hover:text-red-300"
                                >
                                  <X className="h-3 w-3" aria-hidden="true" />
                                  Quitar
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {/* Botón y panel para agregar ejercicio al día */}
                  {addingForDayId === day.id ? (
                    <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-[#18181b] p-3.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-zinc-100">
                          Agregar ejercicio a {day.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => setAddingForDayId(null)}
                          className="text-xs text-zinc-400 hover:text-zinc-200"
                        >
                          Cerrar
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openCreateModalForDay(day.id)}
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#10b981] px-3 text-xs font-bold text-zinc-950"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Crear nuevo ejercicio
                      </button>

                      {availableToAttach.length > 0 && (
                        <div className="max-h-44 space-y-1.5 overflow-y-auto border-t border-[#27272a] pt-2">
                          <p className="text-[11px] font-semibold text-zinc-400">
                            O vincular del catálogo existente:
                          </p>
                          {availableToAttach.map((candidate) => (
                            <button
                              key={candidate.id}
                              type="button"
                              onClick={() =>
                                void handleAttachExistingExercise(
                                  day,
                                  candidate.id,
                                )
                              }
                              className="flex min-h-[38px] w-full items-center justify-between rounded-lg border border-[#27272a] bg-[#09090b] px-3 py-1.5 text-left text-xs text-zinc-200 hover:border-emerald-500/40"
                            >
                              <span className="truncate font-medium">
                                {candidate.name}
                              </span>
                              <span className="shrink-0 text-[11px] text-[#10b981]">
                                + Vincular
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingForDayId(day.id)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-700 bg-[#18181b]/70 px-3 text-xs font-bold text-[#10b981] hover:border-emerald-500/40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Agregar ejercicio
                    </button>
                  )}

                  {day.cooldownNotes.length > 0 && (
                    <div className="rounded-xl border border-[#27272a] bg-[#18181b]/70 p-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#10b981] uppercase">
                        <ShieldCheck
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Enfriamiento y Postura
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-zinc-300">
                        {day.cooldownNotes.map((note) => (
                          <li key={note}>• {note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <ExerciseEditorModal
        isOpen={editorOpen}
        initialExercise={editingExercise}
        loadPresets={presets}
        database={database}
        onClose={() => {
          setEditorOpen(false);
          setEditingExercise(null);
          setLinkToDayIdOnCreate(null);
        }}
        onSaved={handleExerciseSaved}
      />

      <LoadPresetsModal
        isOpen={presetsModalOpen}
        presets={presets}
        exercises={exercises}
        database={database}
        onClose={() => setPresetsModalOpen(false)}
        onChanged={reloadCatalog}
      />
    </div>
  );
}
