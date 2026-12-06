import { useState, type FormEvent } from 'react';
import { Dumbbell, Plus, Trash2, X } from 'lucide-react';
import { db, type KineticLogDB } from '@/db/database';
import type { Exercise, LoadPreset } from '@/domain/types';

interface LoadPresetsModalProps {
  isOpen: boolean;
  presets: LoadPreset[];
  exercises: Exercise[];
  database?: KineticLogDB;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

const CATEGORY_OPTIONS: ReadonlyArray<{
  value: LoadPreset['category'];
  label: string;
}> = [
  { value: 'bodyweight', label: 'Peso corporal' },
  { value: 'dumbbell', label: 'Mancuerna' },
  { value: 'backpack', label: 'Mochila lastrada' },
  { value: 'gripper', label: 'Hand Gripper' },
  { value: 'custom', label: 'Personalizado' },
];

function createPresetId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `preset-custom-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `preset-custom-${Date.now()}`;
}

export function LoadPresetsModal({
  isOpen,
  presets,
  exercises,
  database = db,
  onClose,
  onChanged,
}: LoadPresetsModalProps) {
  const [label, setLabel] = useState('');
  const [category, setCategory] =
    useState<LoadPreset['category']>('backpack');
  const [totalKgText, setTotalKgText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmReassignId, setConfirmReassignId] = useState<string | null>(
    null,
  );

  if (!isOpen) {
    return null;
  }

  const fallbackPresetId =
    presets.find((item) => item.id === 'preset-bodyweight')?.id ??
    presets.find((item) => item.category === 'bodyweight')?.id ??
    presets[0]?.id ??
    'preset-bodyweight';

  const handleCreatePreset = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) {
      setErrorMessage('Escribe una etiqueta para el equipo o carga.');
      return;
    }

    const parsedKg =
      totalKgText.trim().length > 0
        ? Number(totalKgText.replace(',', '.'))
        : null;
    if (parsedKg !== null && (!Number.isFinite(parsedKg) || parsedKg < 0)) {
      setErrorMessage('El peso en kg debe ser un número mayor o igual a 0.');
      return;
    }

    const nextPreset: LoadPreset = {
      id: createPresetId(),
      label: trimmed,
      category,
      totalKg: parsedKg,
    };

    await database.loadPresets.put(nextPreset);
    setLabel('');
    setTotalKgText('');
    setErrorMessage(null);
    await onChanged();
  };

  const handleDeletePreset = async (presetId: string) => {
    if (presetId === 'preset-bodyweight') {
      return;
    }

    const linkedExercises = exercises.filter(
      (ex) => ex.defaultLoadPresetId === presetId,
    );

    if (linkedExercises.length > 0 && confirmReassignId !== presetId) {
      setConfirmReassignId(presetId);
      return;
    }

    await database.transaction(
      'rw',
      [database.loadPresets, database.exercises],
      async () => {
        if (linkedExercises.length > 0) {
          await Promise.all(
            linkedExercises.map((ex) =>
              database.exercises.update(ex.id, {
                defaultLoadPresetId: fallbackPresetId,
              }),
            ),
          );
        }
        await database.loadPresets.delete(presetId);
      },
    );

    setConfirmReassignId(null);
    await onChanged();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="load-presets-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-xs sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-[#27272a] bg-[#18181b] p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
              Inventario Local
            </p>
            <h2 id="load-presets-title" className="text-lg font-bold">
              Equipo y Cargas Caseras
            </h2>
          </div>

          <button
            type="button"
            aria-label="Cerrar gestor de cargas"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#27272a] bg-[#09090b] text-zinc-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Formulario para crear preset */}
        <form
          onSubmit={(event) => void handleCreatePreset(event)}
          className="space-y-2.5 rounded-xl border border-[#27272a] bg-[#09090b] p-3.5"
        >
          <p className="text-xs font-semibold text-zinc-200">
            Agregar nuevo preset casero
          </p>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300"
            >
              {errorMessage}
            </p>
          )}

          <input
            type="text"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Ej. Mochila 10 kg (libros)"
            aria-label="Etiqueta del nuevo preset"
            className="min-h-[42px] w-full rounded-xl border border-[#27272a] bg-[#18181b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Categoría del preset"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as LoadPreset['category'])
              }
              className="min-h-[42px] rounded-xl border border-[#27272a] bg-[#18181b] px-2.5 text-xs text-zinc-100"
            >
              {CATEGORY_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>

            <input
              type="number"
              min="0"
              step="0.5"
              value={totalKgText}
              onChange={(event) => setTotalKgText(event.target.value)}
              placeholder="Kg totales (opc.)"
              aria-label="Peso en kilogramos del preset"
              className="min-h-[42px] rounded-xl border border-[#27272a] bg-[#18181b] px-3 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <button
            type="submit"
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#10b981] px-4 text-xs font-bold text-zinc-950 active:bg-emerald-400"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Crear preset de carga
          </button>
        </form>

        {/* Lista de presets existentes */}
        <ul className="space-y-2">
          {presets.map((preset) => {
            const usageCount = exercises.filter(
              (ex) => ex.defaultLoadPresetId === preset.id,
            ).length;
            const isBaseBodyweight = preset.id === 'preset-bodyweight';
            const awaitingReassign = confirmReassignId === preset.id;

            return (
              <li
                key={preset.id}
                className="rounded-xl border border-[#27272a] bg-[#09090b] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Dumbbell
                      className="h-4 w-4 shrink-0 text-[#10b981]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-zinc-100">
                        {preset.label}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {preset.totalKg !== null ? `${preset.totalKg} kg · ` : ''}
                        {usageCount > 0
                          ? `Usado en ${usageCount} ej.`
                          : 'Sin asignar por defecto'}
                      </p>
                    </div>
                  </div>

                  {!isBaseBodyweight && !awaitingReassign && (
                    <button
                      type="button"
                      aria-label={`Eliminar preset ${preset.label}`}
                      onClick={() => void handleDeletePreset(preset.id)}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#27272a] bg-[#18181b] text-zinc-400 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {awaitingReassign && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#27272a] pt-2">
                    <span className="text-[11px] text-amber-300">
                      Se reasignarán {usageCount} ej. a Peso corporal
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmReassignId(null)}
                        className="rounded-lg border border-[#27272a] px-2.5 py-1 text-[11px] text-zinc-300"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-300"
                      >
                        Confirmar
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
