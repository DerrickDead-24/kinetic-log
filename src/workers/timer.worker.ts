import {
  computeRemainingMs,
  type TimerWorkerCommand,
  type TimerWorkerEvent,
} from '../services/timer/timerMath';

interface TimerWorkerScope {
  postMessage(message: TimerWorkerEvent): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<TimerWorkerCommand>) => void,
  ): void;
}

const workerScope = globalThis as unknown as TimerWorkerScope;

let targetEndAt: number | null = null;
let intervalId: ReturnType<typeof setInterval> | null = null;
let completedEmitted = false;

function clearTicker(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function evaluateAndEmit(): void {
  if (targetEndAt === null) {
    return;
  }

  const remainingMs = computeRemainingMs(targetEndAt, Date.now());
  const remainingSec = Math.ceil(remainingMs / 1000);

  workerScope.postMessage({
    type: 'TICK',
    remainingMs,
    remainingSec,
  });

  if (remainingMs <= 0 && !completedEmitted) {
    completedEmitted = true;
    targetEndAt = null;
    clearTicker();
    workerScope.postMessage({ type: 'COMPLETED' });
  }
}

function ensureTickerRunning(): void {
  if (intervalId === null) {
    intervalId = setInterval(evaluateAndEmit, 250);
  }
}

workerScope.addEventListener('message', (event: MessageEvent<TimerWorkerCommand>) => {
  const command = event.data;

  switch (command.type) {
    case 'START_COUNTDOWN': {
      clearTicker();
      targetEndAt = command.targetEndAt;
      completedEmitted = false;
      evaluateAndEmit();
      if (targetEndAt !== null) {
        ensureTickerRunning();
      }
      break;
    }

    case 'ADJUST_TARGET': {
      targetEndAt = command.targetEndAt;
      if (computeRemainingMs(targetEndAt, Date.now()) > 0) {
        completedEmitted = false;
        ensureTickerRunning();
      }
      evaluateAndEmit();
      break;
    }

    case 'STOP': {
      clearTicker();
      targetEndAt = null;
      completedEmitted = false;
      break;
    }

    case 'SYNC_NOW': {
      evaluateAndEmit();
      break;
    }
  }
});
