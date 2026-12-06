import type { Exercise, SetLog } from '@/domain/types';

export interface UnilateralGapResult {
  diff: number;
  gapPercent: number;
  weakerSide: 'left' | 'right' | 'balanced';
}

export interface ProgressionEvaluationResult {
  readyToProgress: boolean;
  reason: string;
}

/**
 * Calcula la brecha absoluta y porcentual entre el lado izquierdo y derecho.
 */
export function calculateUnilateralGap(
  left: number,
  right: number,
): UnilateralGapResult {
  const safeLeft = Math.max(0, left);
  const safeRight = Math.max(0, right);
  const diff = Math.abs(safeLeft - safeRight);

  if (safeLeft === safeRight) {
    return {
      diff: 0,
      gapPercent: 0,
      weakerSide: 'balanced',
    };
  }

  const maxVal = Math.max(safeLeft, safeRight);
  const gapPercent = Number(((diff / maxVal) * 100).toFixed(1));
  const weakerSide = safeLeft < safeRight ? 'left' : 'right';

  return {
    diff,
    gapPercent,
    weakerSide,
  };
}

/**
 * Evalúa si un ejercicio cumplió todas las series esperadas en el tope del rango
 * respetando el RIR objetivo (en unilaterales toma el mínimo entre ambos lados).
 */
export function evaluateProgression(
  sets: Pick<SetLog, 'value' | 'leftValue' | 'rightValue' | 'rir' | 'isUnilateral'>[],
  exercise: Pick<Exercise, 'targetSets' | 'targetMax' | 'targetRir' | 'type'>,
): ProgressionEvaluationResult {
  if (exercise.type === 'checklist') {
    return {
      readyToProgress: false,
      reason: 'Los ejercicios tipo checklist no utilizan progresión de carga.',
    };
  }

  if (sets.length < exercise.targetSets) {
    return {
      readyToProgress: false,
      reason: `Faltan series completadas (${sets.length}/${exercise.targetSets}) para evaluar progresión.`,
    };
  }

  for (let index = 0; index < sets.length; index += 1) {
    const set = sets[index];
    const setLabel = `Serie ${index + 1}`;

    if (set.isUnilateral) {
      if (set.leftValue === null || set.rightValue === null) {
        return {
          readyToProgress: false,
          reason: `${setLabel} incompleta: faltan registros en lado izquierdo o derecho.`,
        };
      }

      const effectiveValue = Math.min(set.leftValue, set.rightValue);
      if (effectiveValue < exercise.targetMax) {
        if (set.leftValue < exercise.targetMax && set.rightValue < exercise.targetMax) {
          return {
            readyToProgress: false,
            reason: `${setLabel} por debajo del tope (${exercise.targetMax}) en ambos lados (${set.leftValue} izq / ${set.rightValue} der).`,
          };
        }
        if (set.leftValue < exercise.targetMax) {
          return {
            readyToProgress: false,
            reason: `${setLabel} con lado izquierdo por debajo del tope (${set.leftValue}/${exercise.targetMax}).`,
          };
        }
        return {
          readyToProgress: false,
          reason: `${setLabel} con lado derecho por debajo del tope (${set.rightValue}/${exercise.targetMax}).`,
        };
      }
    } else if (set.value === null || set.value < exercise.targetMax) {
      return {
        readyToProgress: false,
        reason: `${setLabel} por debajo del tope objetivo (${set.value ?? 0}/${exercise.targetMax}).`,
      };
    }

    if (exercise.targetRir !== null) {
      if (set.rir === null || set.rir < exercise.targetRir) {
        return {
          readyToProgress: false,
          reason: `${setLabel} con RIR insuficiente (${set.rir ?? 'sin dato'} vs objetivo RIR ${exercise.targetRir}).`,
        };
      }
    }
  }

  return {
    readyToProgress: true,
    reason: `Tope (${exercise.targetMax}) alcanzado en las ${sets.length} series${
      exercise.targetRir !== null ? ` respetando RIR ≥ ${exercise.targetRir}` : ''
    }. Listo para subir carga.`,
  };
}
