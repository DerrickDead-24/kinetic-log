import { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { LoadPreset } from '@/domain/types';

export interface LoadSelection {
  label: string;
  totalKg: number | null;
}

interface LoadPresetPickerProps {
  presets: LoadPreset[];
  defaultPresetId: string;
  selectedLoad: LoadSelection;
  onSelect: (load: LoadSelection) => void;
}

export function LoadPresetPicker({
  presets,
  defaultPresetId,
  selectedLoad,
  onSelect,
}: LoadPresetPickerProps) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customKg, setCustomKg] = useState('');

  const sortedPresets = useMemo(() => {
    const defaultPreset = presets.find((item) => item.id === defaultPresetId);
    const preferredCategory = defaultPreset?.category;

    return [...presets].sort((a, b) => {
      if (a.id === defaultPresetId) return -1;
      if (b.id === defaultPresetId) return 1;
      if (preferredCategory) {
        if (a.category === preferredCategory && b.category !== preferredCategory) {
          return -1;
        }
        if (b.category === preferredCategory && a.category !== preferredCategory) {
          return 1;
        }
      }
      return 0;
    });
  }, [presets, defaultPresetId]);

  const isCustomSelected = !presets.some(
    (preset) => preset.label === selectedLoad.label,
  );

  const handleApplyCustom = () => {
    const trimmed = customLabel.trim();
    if (!trimmed) {
      return;
    }

    const parsedKg =
      customKg.trim().length > 0 ? Number(customKg.replace(',', '.')) : null;
    const validKg =
      parsedKg !== null && Number.isFinite(parsedKg) && parsedKg >= 0
        ? parsedKg
        : null;

    onSelect({
      label: trimmed,
      totalKg: validKg,
    });
    setShowCustomForm(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-400">Carga / Lastre</span>
        <span className="text-xs font-semibold text-[#10b981]">
          {selectedLoad.label}
          {selectedLoad.totalKg !== null && selectedLoad.totalKg > 0
            ? ` (${selectedLoad.totalKg} kg)`
            : ''}
        </span>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {sortedPresets.map((preset) => {
          const isSelected = preset.label === selectedLoad.label;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onSelect({ label: preset.label, totalKg: preset.totalKg });
                setShowCustomForm(false);
              }}
              className={`min-h-[40px] shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                isSelected
                  ? 'border-[#10b981] bg-emerald-500/15 font-semibold text-[#10b981]'
                  : 'border-[#27272a] bg-[#09090b] text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <button
          type="button"
          aria-expanded={showCustomForm}
          onClick={() => setShowCustomForm((prev) => !prev)}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
            isCustomSelected || showCustomForm
              ? 'border-[#10b981] bg-emerald-500/15 font-semibold text-[#10b981]'
              : 'border-dashed border-zinc-700 bg-[#09090b] text-zinc-300'
          }`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Personalizado
        </button>
      </div>

      {showCustomForm && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#27272a] bg-[#09090b] p-3">
          <input
            type="text"
            value={customLabel}
            onChange={(event) => setCustomLabel(event.target.value)}
            placeholder="Ej. Mochila 4+2+2 kg"
            aria-label="Etiqueta de carga personalizada"
            className="min-h-[42px] w-full rounded-lg border border-[#27272a] bg-[#18181b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.5"
              value={customKg}
              onChange={(event) => setCustomKg(event.target.value)}
              placeholder="Kg totales (opcional)"
              aria-label="Kilogramos totales personalizados"
              className="min-h-[42px] flex-1 rounded-lg border border-[#27272a] bg-[#18181b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#10b981] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleApplyCustom}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#10b981] px-4 text-xs font-bold text-zinc-950"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              Aplicar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
