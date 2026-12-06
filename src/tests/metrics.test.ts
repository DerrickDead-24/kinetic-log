import { describe, expect, it } from 'vitest';
import { calculateUnilateralGap, evaluateProgression } from '@/domain/metrics';

describe('Métricas puras: brecha unilateral y progresión por RIR', () => {
  describe('calculateUnilateralGap', () => {
    it('retorna balanced cuando ambos lados son iguales (incluyendo cero)', () => {
      expect(calculateUnilateralGap(12, 12)).toEqual({
        diff: 0,
        gapPercent: 0,
        weakerSide: 'balanced',
      });

      expect(calculateUnilateralGap(0, 0)).toEqual({
        diff: 0,
        gapPercent: 0,
        weakerSide: 'balanced',
      });
    });

    it('detecta correctamente cuando el lado izquierdo está rezagado', () => {
      const result = calculateUnilateralGap(10, 12);
      expect(result).toEqual({
        diff: 2,
        gapPercent: 16.7,
        weakerSide: 'left',
      });
    });

    it('detecta correctamente cuando el lado derecho está rezagado', () => {
      const result = calculateUnilateralGap(15, 12);
      expect(result).toEqual({
        diff: 3,
        gapPercent: 20,
        weakerSide: 'right',
      });
    });
  });

  describe('evaluateProgression', () => {
    it('aprueba subir carga cuando todas las series bilaterales alcanzan el tope respetando el RIR', () => {
      const result = evaluateProgression(
        [
          { value: 16, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
          { value: 16, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
          { value: 16, leftValue: null, rightValue: null, rir: 3, isUnilateral: false },
          { value: 17, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
        ],
        { targetSets: 4, targetMax: 16, targetRir: 2, type: 'reps' },
      );

      expect(result.readyToProgress).toBe(true);
      expect(result.reason).toMatch(/listo para subir carga/i);
    });

    it('bloquea la progresión si el RIR es insuficiente aunque se alcance el tope de repeticiones', () => {
      const result = evaluateProgression(
        [
          { value: 16, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
          { value: 16, leftValue: null, rightValue: null, rir: 1, isUnilateral: false },
          { value: 16, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
          { value: 16, leftValue: null, rightValue: null, rir: 2, isUnilateral: false },
        ],
        { targetSets: 4, targetMax: 16, targetRir: 2, type: 'reps' },
      );

      expect(result.readyToProgress).toBe(false);
      expect(result.reason).toMatch(/RIR insuficiente/i);
    });

    it('bloquea la progresión unilateral cuando el lado izquierdo queda por debajo del tope', () => {
      const result = evaluateProgression(
        [
          { value: null, leftValue: 15, rightValue: 15, rir: 2, isUnilateral: true },
          { value: null, leftValue: 13, rightValue: 15, rir: 2, isUnilateral: true },
          { value: null, leftValue: 15, rightValue: 16, rir: 2, isUnilateral: true },
          { value: null, leftValue: 15, rightValue: 15, rir: 2, isUnilateral: true },
        ],
        { targetSets: 4, targetMax: 15, targetRir: 2, type: 'reps' },
      );

      expect(result.readyToProgress).toBe(false);
      expect(result.reason).toMatch(/lado izquierdo/i);
    });

    it('aprueba la progresión unilateral cuando ambos lados cumplen el tope y el RIR', () => {
      const result = evaluateProgression(
        [
          { value: null, leftValue: 15, rightValue: 16, rir: 2, isUnilateral: true },
          { value: null, leftValue: 15, rightValue: 15, rir: 2, isUnilateral: true },
          { value: null, leftValue: 16, rightValue: 16, rir: 3, isUnilateral: true },
          { value: null, leftValue: 15, rightValue: 15, rir: 2, isUnilateral: true },
        ],
        { targetSets: 4, targetMax: 15, targetRir: 2, type: 'reps' },
      );

      expect(result.readyToProgress).toBe(true);
    });

    it('bloquea cuando faltan series y aprueba ejercicios por tiempo con targetRir null', () => {
      const incomplete = evaluateProgression(
        [{ value: 60, leftValue: null, rightValue: null, rir: null, isUnilateral: false }],
        { targetSets: 3, targetMax: 60, targetRir: null, type: 'time' },
      );
      expect(incomplete.readyToProgress).toBe(false);
      expect(incomplete.reason).toMatch(/faltan series/i);

      const readyTime = evaluateProgression(
        [
          { value: 60, leftValue: null, rightValue: null, rir: null, isUnilateral: false },
          { value: 60, leftValue: null, rightValue: null, rir: null, isUnilateral: false },
          { value: 65, leftValue: null, rightValue: null, rir: null, isUnilateral: false },
        ],
        { targetSets: 3, targetMax: 60, targetRir: null, type: 'time' },
      );
      expect(readyTime.readyToProgress).toBe(true);
    });
  });
});
