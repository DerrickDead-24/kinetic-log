import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimerClient } from '@/services/timer/timerClient';
import {
  computeAdjustedTarget,
  computeElapsedSec,
  computeRemainingMs,
  formatClock,
} from '@/services/timer/timerMath';

describe('timerMath', () => {
  it('calcula remainingMs acotado a >= 0 y elapsedSec entero', () => {
    expect(computeRemainingMs(10_000, 4_500)).toBe(5_500);
    expect(computeRemainingMs(10_000, 12_000)).toBe(0);
    expect(computeElapsedSec(10_000, 55_900)).toBe(45);
    expect(computeElapsedSec(10_000, 5_000)).toBe(0);
  });

  it('ajusta el timestamp objetivo dinámicamente (+15s / -15s) sin caer debajo de now', () => {
    const now = 100_000;
    const target = 120_000; // 20s restantes

    expect(computeAdjustedTarget(target, 15, now)).toBe(135_000);
    expect(computeAdjustedTarget(target, -15, now)).toBe(105_000);
    expect(computeAdjustedTarget(target, -30, now)).toBe(now);
  });

  it('formatea reloj en MM:SS y en HH:MM:SS cuando supera una hora', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(5)).toBe('00:05');
    expect(formatClock(75)).toBe('01:15');
    expect(formatClock(3600)).toBe('01:00:00');
    expect(formatClock(3665)).toBe('01:01:05');
    expect(formatClock(-10)).toBe('00:00');
  });
});

describe('TimerClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mantiene precisión tras un salto de reloj simulando suspensión de pantalla de 45s y sincroniza al volver', () => {
    const client = new TimerClient();
    const ticks: Array<{ remainingMs: number; remainingSec: number }> = [];
    const onComplete = vi.fn();

    client.onTick((payload) => ticks.push(payload));
    client.onComplete(onComplete);

    const startNow = Date.now();
    client.start(startNow + 60_000);

    expect(ticks.at(-1)).toEqual({ remainingMs: 60_000, remainingSec: 60 });
    expect(onComplete).not.toHaveBeenCalled();

    // Simular pantalla suspendida 45s sin ticks intermedios (salto absoluto del reloj)
    vi.setSystemTime(startNow + 45_000);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(ticks.at(-1)).toEqual({ remainingMs: 15_000, remainingSec: 15 });
    expect(onComplete).not.toHaveBeenCalled();

    // Salto final más allá de los 60s -> expira y dispara onComplete una sola vez
    vi.setSystemTime(startNow + 62_000);
    client.syncNow();
    client.syncNow();

    expect(ticks.at(-1)).toEqual({ remainingMs: 0, remainingSec: 0 });
    expect(onComplete).toHaveBeenCalledTimes(1);

    client.dispose();
  });

  it('soporta ajuste dinámico +15s / -15s sin valores negativos y dispara onComplete exactamente una vez', () => {
    const client = new TimerClient();
    const ticks: Array<{ remainingMs: number; remainingSec: number }> = [];
    const onComplete = vi.fn();

    client.onTick((payload) => ticks.push(payload));
    client.onComplete(onComplete);

    const startNow = Date.now();
    const initialTarget = startNow + 20_000;
    client.start(initialTarget);

    // Sumar +15s
    const plus15Target = computeAdjustedTarget(initialTarget, 15, Date.now());
    client.adjust(plus15Target);
    expect(ticks.at(-1)).toEqual({ remainingMs: 35_000, remainingSec: 35 });

    // Restar -40s -> acotado a now (0 restante)
    const clampedTarget = computeAdjustedTarget(plus15Target, -40, Date.now());
    expect(clampedTarget).toBe(Date.now());
    client.adjust(clampedTarget);

    expect(ticks.at(-1)).toEqual({ remainingMs: 0, remainingSec: 0 });
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Avanzar timers no debe volver a disparar onComplete
    vi.advanceTimersByTime(2_000);
    expect(onComplete).toHaveBeenCalledTimes(1);

    client.dispose();
  });
});
