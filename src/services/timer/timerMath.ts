export type TimerWorkerCommand =
  | { type: 'START_COUNTDOWN'; targetEndAt: number }
  | { type: 'ADJUST_TARGET'; targetEndAt: number }
  | { type: 'STOP' }
  | { type: 'SYNC_NOW' };

export interface TimerTickPayload {
  remainingMs: number;
  remainingSec: number;
}

export type TimerWorkerEvent =
  | { type: 'TICK'; remainingMs: number; remainingSec: number }
  | { type: 'COMPLETED' };

/**
 * Calcula los milisegundos restantes respecto a `targetEndAt`, acotados a >= 0.
 */
export function computeRemainingMs(
  targetEndAt: number,
  now: number = Date.now(),
): number {
  if (!Number.isFinite(targetEndAt) || !Number.isFinite(now)) {
    return 0;
  }
  return Math.max(0, targetEndAt - now);
}

/**
 * Calcula los segundos completos transcurridos desde `startedAt` hasta `now`.
 */
export function computeElapsedSec(
  startedAt: number,
  now: number = Date.now(),
): number {
  if (!Number.isFinite(startedAt) || !Number.isFinite(now)) {
    return 0;
  }
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

/**
 * Ajusta dinámicamente el timestamp objetivo sumando o restando `deltaSec`,
 * asegurando que nunca quede por debajo de `now`.
 */
export function computeAdjustedTarget(
  targetEndAt: number,
  deltaSec: number,
  now: number = Date.now(),
): number {
  if (!Number.isFinite(now)) {
    return 0;
  }
  const safeTarget = Number.isFinite(targetEndAt) ? Math.max(targetEndAt, now) : now;
  const safeDeltaMs = Number.isFinite(deltaSec) ? deltaSec * 1000 : 0;
  return Math.max(now, safeTarget + safeDeltaMs);
}

/**
 * Formatea una duración en segundos como `MM:SS` o `HH:MM:SS` si supera 1 hora.
 */
export function formatClock(totalSec: number): string {
  const safeSeconds = Number.isFinite(totalSec)
    ? Math.max(0, Math.floor(totalSec))
    : 0;

  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (hours > 0) {
    const hh = String(hours).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  return `${mm}:${ss}`;
}
