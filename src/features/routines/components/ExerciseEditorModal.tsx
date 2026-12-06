import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import type {
  Exercise,
  ExerciseType,
  LoadPreset,
  MuscleGroup,
} from '@/domain/types';

interface ExerciseEditorModalProps {
  isOpen: boolean;
  initialExercise: Exercise | null;
  loadPresets: LoadPreset[];
  database?: KineticLogDB;
  onClose: () => void;
  onSaved: (saved: Exercise) => Promise<void> | void;
}

const MUSCLE_GROUP_OPTIONS: ReadonlyArray<{ value: MuscleGroup; label: string }> =
  [
    { value: 'chest', label: 'Pecho' },
    { value: 'shoulders_front', label: 'Hombro anterior' },
    { value: 'shoulders_side', label: 'Hombro lateral' },
    { value: 'shoulders_rear', label: 'Hombro posterior' },
    { value: 'triceps', label: 'Tríceps' },
    { value: 'back_width', label: 'Espalda (amplitud)' },
    { value: 'back_density', label: 'Espalda (densidad)' },
    { value: 'biceps', label: 'Bíceps' },
    { value: 'forearms', label: 'Antebrazos / Agarre' },
    { value: 'legs', label: 'Piernas' },
    { value: 'core', label: 'Core / Abdomen' },
    { value: 'cardio', label: 'Cardio' },
    { value: 'mobility', label: 'Movilidad / Postura' },
  ];

const TYPE_OPTIONS: ReadonlyArray<{ value: ExerciseType; label: string }> = [
  { value: 'reps', label: 'Repeticiones' },
  { value: 'time', label: 'Tiempo (s)' },
  { value: 'interval', label: 'Intervalos' },
  { value: 'checklist', label: 'Checklist' },
];

function createExerciseId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `ex-custom-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `ex-custom-${Date.now()}`;
}

export function ExerciseEditorModal({
  isOpen,
  initialExercise,
  loadPresets,
  database = db,
  onClose,
  onSaved,
}: ExerciseEditorModalProps) {
  const defaultPresetId =
    loadPresets.find((p) => p.id === 'preset-bodyweight')?.id ??
    loadPresets[0]?.id ??
    'preset-bodyweight';

  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>('chest');
  const [type, setType] = useState<ExerciseType>('reps');
  const [isUnilateral, setIsUnilateral] = useState(false);
  const [defaultSideOrder, setDefaultSideOrder] = useState<
    'left_first' | 'right_first'
  >('left_first');
  const [targetSets, setTargetSets] = useState(3);
  const [targetMin, setTargetMin] = useState(8);
  const [targetMax, setTargetMax] = useState(12);
  const [restSec, setRestSec] = useState(75);
  const [targetRirText, setTargetRirText] = useState('2');
  const [lastSetRirText, setLastSetRirText] = useState('1');
  const [selectedPresetId, setSelectedPresetId] = useState(defaultPresetId);

  const [workSec, setWorkSec] = useState(60);
  const [intervalRestSec, setIntervalRestSec] = useState(35);
  const [rounds, setRounds] = useState(9);

  const [checklistItems, setChecklistItems] = useState<string[]>([
    'Gato-vaca',
  ]);
  const [newChecklistItem, setNewChecklistItem] = useState('');

  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (initialExercise) {
      setName(initialExercise.name);
      setMuscleGroup(initialExercise.muscleGroup);
      setType(initialExercise.type);
      setIsUnilateral(initialExercise.isUnilateral);
      setDefaultSideOrder(
        initialExercise.defaultSideOrder === 'right_first'
          ? 'right_first'
          : 'left_first',
      );
      setTargetSets(initialExercise.targetSets);
      setTargetMin(initialExercise.targetMin);
      setTargetMax(initialExercise.targetMax);
      setRestSec(initialExercise.restSec);
      setTargetRirText(
        initialExercise.targetRir !== null
          ? String(initialExercise.targetRir)
          : '',
      );
      setLastSetRirText(
        initialExercise.lastSetRir !== null
          ? String(initialExercise.lastSetRir)
          : '',
      );
      setSelectedPresetId(initialExercise.defaultLoadPresetId);
      setWorkSec(initialExercise.intervalConfig?.workSec ?? 60);
      setIntervalRestSec(initialExercise.intervalConfig?.restSec ?? 35);
      setRounds(initialExercise.intervalConfig?.rounds ?? 9);
      setChecklistItems(
        initialExercise.checklistItems &&
          initialExercise.checklistItems.length > 0
          ? [...initialExercise.checklistItems]
          : ['Movilidad articular'],
      );
      setNotes(initialExercise.notes ?? '');
    } else {
      setName('');
      setMuscleGroup('chest');
      setType('reps');
      setIsUnilateral(false);
      setDefaultSideOrder('left_first');
      setTargetSets(3);
      setTargetMin(8);
      setTargetMax(12);
      setRestSec(75);
      setTargetRirText('2');
      setLastSetRirText('1');
      setSelectedPresetId(defaultPresetId);
      setWorkSec(60);
      setIntervalRestSec(35);
      setRounds(9);
      setChecklistItems(['Estiramiento suave']);
      setNotes('');
    }

    setNewChecklistItem('');
    setValidationError(null);
  }, [defaultPresetId, initialExercise, isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistItem.trim();
    if (!trimmed) {
      return;
    }
    setChecklistItems((prev) => [...prev, trimmed]);
    setNewChecklistItem('');
  };

  const handleRemoveChecklistItem = (index: number) => {
    setChecklistItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSaving) {
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setValidationError('El nombre del ejercicio es obligatorio.');
      return;
    }

    if (restSec < 0 || !Number.isFinite(restSec)) {
      setValidationError('El descanso debe ser mayor o igual a 0 segundos.');
      return;
    }

    if (type === 'reps' || type === 'time') {
      if (targetSets < 1) {
        setValidationError('Las series objetivo deben ser al menos 1.');
        return;
      }
      if (targetMin < 1 || targetMax < targetMin) {
        setValidationError(
          'El rango mínimo debe ser válido y menor o igual al máximo.',
        );
        return;
      }
    }

    if (type === 'interval' && (workSec < 1 || rounds < 1 || intervalRestSec < 0)) {
      setValidationError(
        'Configura rondas >= 1, trabajo >= 1s y descanso >= 0s.',
      );
      return;
    }

    const cleanedChecklist = checklistItems
      .map((item) => item.trim())
      .filter(Boolean);
    if (type === 'checklist' && cleanedChecklist.length === 0) {
      setValidationError('Agrega al menos un ítem en el checklist.');
      return;
    }

    const parsedTargetRir =
      targetRirText.trim() !== '' ? Number(targetRirText) : null;
    const parsedLastSetRir =
      lastSetRirText.trim() !== '' ? Number(lastSetRirText) : null;

    const targetUnit: Exercise['targetUnit'] =
      type === 'time'
        ? 'sec'
        : type === 'interval'
          ? 'rounds'
          : type === 'checklist'
            ? 'items'
            : 'reps';

    const effectiveUnilateral = type === 'reps' ? isUnilateral : false;

    const exerciseToSave: Exercise = {
      id: initialExercise?.id ?? createExerciseId(),
      name: cleanName,
      muscleGroup,
      type,
      isUnilateral: effectiveUnilateral,
      defaultSideOrder: effectiveUnilateral ? defaultSideOrder : 'none',
      targetSets:
        type === 'interval' || type === 'checklist'
          ? 1
          : Math.floor(targetSets),
      targetMin:
        type === 'interval'
          ? Math.floor(rounds)
          : type === 'checklist'
            ? cleanedChecklist.length
            : Math.floor(targetMin),
      targetMax:
        type === 'interval'
          ? Math.floor(rounds)
          : type === 'checklist'
            ? cleanedChecklist.length
            : Math.floor(targetMax),
      targetUnit,
      restSec:
        type === 'interval'
          ? Math.floor(intervalRestSec)
          : type === 'checklist'
            ? 0
            : Math.floor(restSec),
      targetRir:
        type === 'reps' || type === 'time'
          ? parsedTargetRir !== null && Number.isFinite(parsedTargetRir)
            ? Math.max(0, Math.floor(parsedTargetRir))
            : null
          : null,
      lastSetRir:
        type === 'reps' || type === 'time'
          ? parsedLastSetRir !== null && Number.isFinite(parsedLastSetRir)
            ? Math.max(0, Math.floor(parsedLastSetRir))
            : null
          : null,
      defaultLoadPresetId: selectedPresetId,
      ...(type === 'interval'
        ? {
            intervalConfig: {
              workSec: Math.floor(workSec),
              restSec: Math.floor(intervalRestSec),
              rounds: Math.floor(rounds),
            },
          }
        : {}),
      ...(type === 'checklist' ? { checklistItems: cleanedChecklist } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    setIsSaving(true);
    try {
      await database.exercises.put(exerciseToSave);
      await onSaved(exerciseToSave);
      onClose();
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : 'No se pudo guardar el ejercicio.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-editor-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-xs sm:items-center"
    >
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="max-h-[90dvh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-[#27272a] bg-[#18181b] p-5 text-zinc-100 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
              Catálogo de Ejercicios
            </p>
            <h2 id="exercise-editor-title" className="text-lg font-bold">
              {initialExercise ? 'Editar ejercicio' : 'Nuevo ejercicio'}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Cerrar editor de ejercicio"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-zinc-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {validationError && (
          <p
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300"
          >
            {validationError}
          </p>
        )}

        {/* Nombre */}
        <div className="space-y-1">
          <label
            htmlFor="ex-editor-name"
            className="block text-xs font-semibold text-zinc-300"
          >
            Nombre del ejercicio
          </label>
          <input
            id="ex-editor-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Remo con mochila"
            className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100 focus:border-[#10b981] focus:outline-none"
          />
        </div>

        {/* Grupo muscular y tipo */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label
              htmlFor="ex-editor-muscle"
              className="block text-xs font-semibold text-zinc-300"
            >
              Grupo muscular
            </label>
            <select
              id="ex-editor-muscle"
              value={muscleGroup}
              onChange={(event) =>
                setMuscleGroup(event.target.value as MuscleGroup)
              }
              className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-2.5 text-xs text-zinc-100 focus:border-[#10b981] focus:outline-none"
            >
              {MUSCLE_GROUP_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ex-editor-type"
              className="block text-xs font-semibold text-zinc-300"
            >
              Modalidad
            </label>
            <select
              id="ex-editor-type"
              value={type}
              onChange={(event) => setType(event.target.value as ExerciseType)}
              className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-2.5 text-xs text-zinc-100 focus:border-[#10b981] focus:outline-none"
            >
              {TYPE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Unilateral toggle */}
        {type === 'reps' && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#27272a] bg-[#09090b] px-3 py-2.5">
            <div>
              <p className="text-xs font-semibold text-zinc-200">
                Unilateral (Izq → Der)
              </p>
              <p className="text-[11px] text-zinc-400">
                Registra cada lado antes del descanso único
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isUnilateral}
              aria-label="Activar modo unilateral"
              onClick={() => setIsUnilateral((prev) => !prev)}
              className={`min-h-[36px] rounded-full border px-3 text-xs font-bold transition-colors ${
                isUnilateral
                  ? 'border-[#10b981] bg-emerald-500/20 text-[#10b981]'
                  : 'border-[#27272a] bg-[#18181b] text-zinc-400'
              }`}
            >
              {isUnilateral ? 'Sí' : 'No'}
            </button>
          </div>
        )}

        {/* Configuración para REPS o TIME */}
        {(type === 'reps' || type === 'time') && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-sets"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Series
                </label>
                <input
                  id="ex-editor-sets"
                  type="number"
                  min="1"
                  value={targetSets}
                  onChange={(event) => setTargetSets(Number(event.target.value))}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-min"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Mín ({type === 'time' ? 's' : 'reps'})
                </label>
                <input
                  id="ex-editor-min"
                  type="number"
                  min="1"
                  value={targetMin}
                  onChange={(event) => setTargetMin(Number(event.target.value))}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-max"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Máx ({type === 'time' ? 's' : 'reps'})
                </label>
                <input
                  id="ex-editor-max"
                  type="number"
                  min="1"
                  value={targetMax}
                  onChange={(event) => setTargetMax(Number(event.target.value))}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-rest"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Descanso (s)
                </label>
                <input
                  id="ex-editor-rest"
                  type="number"
                  min="0"
                  value={restSec}
                  onChange={(event) => setRestSec(Number(event.target.value))}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-rir"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  RIR obj.
                </label>
                <input
                  id="ex-editor-rir"
                  type="number"
                  min="0"
                  max="5"
                  value={targetRirText}
                  placeholder="-"
                  onChange={(event) => setTargetRirText(event.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ex-editor-last-rir"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  RIR últ.
                </label>
                <input
                  id="ex-editor-last-rir"
                  type="number"
                  min="0"
                  max="5"
                  value={lastSetRirText}
                  placeholder="-"
                  onChange={(event) => setLastSetRirText(event.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
                />
              </div>
            </div>
          </>
        )}

        {/* Configuración para INTERVAL */}
        {type === 'interval' && (
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="ex-editor-rounds"
                className="block text-xs font-semibold text-zinc-300"
              >
                Rondas
              </label>
              <input
                id="ex-editor-rounds"
                type="number"
                min="1"
                value={rounds}
                onChange={(event) => setRounds(Number(event.target.value))}
                className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="ex-editor-work-sec"
                className="block text-xs font-semibold text-zinc-300"
              >
                Trabajo (s)
              </label>
              <input
                id="ex-editor-work-sec"
                type="number"
                min="1"
                value={workSec}
                onChange={(event) => setWorkSec(Number(event.target.value))}
                className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="ex-editor-interval-rest"
                className="block text-xs font-semibold text-zinc-300"
              >
                Pausa (s)
              </label>
              <input
                id="ex-editor-interval-rest"
                type="number"
                min="0"
                value={intervalRestSec}
                onChange={(event) =>
                  setIntervalRestSec(Number(event.target.value))
                }
                className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-sm text-zinc-100"
              />
            </div>
          </div>
        )}

        {/* Configuración para CHECKLIST */}
        {type === 'checklist' && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-300">
              Ítems del checklist ({checklistItems.length})
            </p>
            <ul className="space-y-1.5">
              {checklistItems.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-3 py-2 text-xs"
                >
                  <span className="truncate text-zinc-200">{item}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ítem ${item}`}
                    onClick={() => handleRemoveChecklistItem(idx)}
                    className="text-zinc-400 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <input
                type="text"
                value={newChecklistItem}
                onChange={(event) => setNewChecklistItem(event.target.value)}
                placeholder="Nuevo estiramiento..."
                aria-label="Nuevo ítem de checklist"
                className="min-h-[40px] flex-1 rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs text-zinc-100"
              />
              <button
                type="button"
                onClick={handleAddChecklistItem}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-bold text-[#10b981]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Añadir
              </button>
            </div>
          </div>
        )}

        {/* Preset de carga por defecto */}
        <div className="space-y-1">
          <label
            htmlFor="ex-editor-preset"
            className="block text-xs font-semibold text-zinc-300"
          >
            Carga por defecto
          </label>
          <select
            id="ex-editor-preset"
            value={selectedPresetId}
            onChange={(event) => setSelectedPresetId(event.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs text-zinc-100 focus:border-[#10b981] focus:outline-none"
          >
            {loadPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
                {preset.totalKg !== null ? ` (${preset.totalKg} kg)` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Notas técnicas */}
        <div className="space-y-1">
          <label
            htmlFor="ex-editor-notes"
            className="block text-xs font-semibold text-zinc-300"
          >
            Notas técnicas
          </label>
          <textarea
            id="ex-editor-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Claves posturales o cadencia..."
            className="w-full rounded-xl border border-[#27272a] bg-[#09090b] p-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-sm font-bold text-zinc-950 active:bg-emerald-400 disabled:opacity-60"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          Guardar ejercicio
        </button>
      </form>
    </div>
  );
}
