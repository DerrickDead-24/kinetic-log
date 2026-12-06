import {
  computeRemainingMs,
  type TimerTickPayload,
  type TimerWorkerCommand,
  type TimerWorkerEvent,
} from '@/services/timer/timerMath';

type TickListener = (payload: TimerTickPayload) => void;
type CompleteListener = () => void;

export class TimerClient {
  private worker: Worker | null = null;
  private fallbackIntervalId: ReturnType<typeof setInterval> | null = null;
  private targetEndAt: number | null = null;
  private completedEmitted = false;
  private disposed = false;

  private readonly tickListeners = new Set<TickListener>();
  private readonly completeListeners = new Set<CompleteListener>();
  private readonly handleVisibilityChange = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible'
    ) {
      this.syncNow();
    }
  };

  constructor() {
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(
          new URL('../../workers/timer.worker.ts', import.meta.url),
          { type: 'module' },
        );
        this.worker.addEventListener(
          'message',
          (event: MessageEvent<TimerWorkerEvent>) => {
            this.handleWorkerEvent(event.data);
          },
        );
      } catch {
        this.worker = null;
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  start(targetEndAt: number): void {
    if (this.disposed) {
      return;
    }

    this.targetEndAt = targetEndAt;
    this.completedEmitted = false;

    if (this.worker) {
      this.postToWorker({ type: 'START_COUNTDOWN', targetEndAt });
      return;
    }

    this.clearFallbackInterval();
    this.evaluateFallback();
    if (this.targetEndAt !== null) {
      this.fallbackIntervalId = setInterval(() => {
        this.evaluateFallback();
      }, 250);
    }
  }

  adjust(targetEndAt: number): void {
    if (this.disposed) {
      return;
    }

    this.targetEndAt = targetEndAt;
    if (computeRemainingMs(targetEndAt, Date.now()) > 0) {
      this.completedEmitted = false;
    }

    if (this.worker) {
      this.postToWorker({ type: 'ADJUST_TARGET', targetEndAt });
      return;
    }

    if (
      computeRemainingMs(targetEndAt, Date.now()) > 0 &&
      this.fallbackIntervalId === null
    ) {
      this.fallbackIntervalId = setInterval(() => {
        this.evaluateFallback();
      }, 250);
    }
    this.evaluateFallback();
  }

  stop(): void {
    this.targetEndAt = null;
    this.completedEmitted = false;

    if (this.worker) {
      this.postToWorker({ type: 'STOP' });
    }
    this.clearFallbackInterval();
  }

  syncNow(): void {
    if (this.disposed || this.targetEndAt === null) {
      return;
    }

    if (this.worker) {
      this.postToWorker({ type: 'SYNC_NOW' });
      return;
    }

    this.evaluateFallback();
  }

  onTick(cb: TickListener): () => void {
    this.tickListeners.add(cb);
    return () => {
      this.tickListeners.delete(cb);
    };
  }

  onComplete(cb: CompleteListener): () => void {
    this.completeListeners.add(cb);
    return () => {
      this.completeListeners.delete(cb);
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.stop();
    this.disposed = true;

    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
    }

    this.tickListeners.clear();
    this.completeListeners.clear();
  }

  private postToWorker(command: TimerWorkerCommand): void {
    this.worker?.postMessage(command);
  }

  private handleWorkerEvent(event: TimerWorkerEvent): void {
    if (this.disposed) {
      return;
    }

    if (event.type === 'TICK') {
      this.emitTick({
        remainingMs: event.remainingMs,
        remainingSec: event.remainingSec,
      });
      return;
    }

    if (event.type === 'COMPLETED' && !this.completedEmitted) {
      this.completedEmitted = true;
      this.targetEndAt = null;
      this.emitComplete();
    }
  }

  private clearFallbackInterval(): void {
    if (this.fallbackIntervalId !== null) {
      clearInterval(this.fallbackIntervalId);
      this.fallbackIntervalId = null;
    }
  }

  private evaluateFallback(): void {
    if (this.disposed || this.targetEndAt === null) {
      return;
    }

    const remainingMs = computeRemainingMs(this.targetEndAt, Date.now());
    const remainingSec = Math.ceil(remainingMs / 1000);

    this.emitTick({ remainingMs, remainingSec });

    if (remainingMs <= 0 && !this.completedEmitted) {
      this.completedEmitted = true;
      this.targetEndAt = null;
      this.clearFallbackInterval();
      this.emitComplete();
    }
  }

  private emitTick(payload: TimerTickPayload): void {
    for (const listener of this.tickListeners) {
      listener(payload);
    }
  }

  private emitComplete(): void {
    for (const listener of this.completeListeners) {
      listener();
    }
  }
}
