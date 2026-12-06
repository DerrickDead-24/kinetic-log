import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type KineticLogDB } from '@/db/database';

const capacitorMocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  checkPermissions: vi.fn(async () => ({ display: 'granted' as const })),
  requestPermissions: vi.fn(async () => ({ display: 'granted' as const })),
  schedule: vi.fn(async () => ({ notifications: [] })),
  cancel: vi.fn(async () => undefined),
  impact: vi.fn(async () => undefined),
  notification: vi.fn(async () => undefined),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: capacitorMocks.isNativePlatform,
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: capacitorMocks.checkPermissions,
    requestPermissions: capacitorMocks.requestPermissions,
    schedule: capacitorMocks.schedule,
    cancel: capacitorMocks.cancel,
  },
}));

vi.mock('@capacitor/haptics', () => ({
  ImpactStyle: { Heavy: 'HEAVY', Medium: 'MEDIUM', Light: 'LIGHT' },
  NotificationType: { Success: 'SUCCESS', Warning: 'WARNING', Error: 'ERROR' },
  Haptics: {
    impact: capacitorMocks.impact,
    notification: capacitorMocks.notification,
  },
}));

import {
  CapacitorPlatformAdapter,
  REST_NOTIFICATION_ID,
} from '@/services/platform/capacitorPlatformAdapter';
import {
  WebPlatformAdapter,
  getPlatformAdapter,
  setPlatformAdapter,
} from '@/services/platform/platformAdapter';
import { useWorkoutStore } from '@/store/useWorkoutStore';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-platform-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

describe('PlatformAdapter y CapacitorPlatformAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capacitorMocks.isNativePlatform.mockReturnValue(false);
    capacitorMocks.checkPermissions.mockResolvedValue({ display: 'granted' });
    capacitorMocks.requestPermissions.mockResolvedValue({ display: 'granted' });
    setPlatformAdapter(null);
    localStorage.clear();
    useWorkoutStore.setState({
      activeSession: null,
      activeDay: null,
      exercises: [],
      loadPresets: [],
      currentExerciseIndex: 0,
      completedSets: [],
      unilateralDraft: null,
      restTimer: null,
      checklistProgress: {},
      audioEnabled: true,
    });
  });

  afterEach(async () => {
    setPlatformAdapter(null);
    while (createdDatabases.length > 0) {
      const dbInstance = createdDatabases.pop();
      if (dbInstance) {
        await dbInstance.delete();
      }
    }
  });

  it('retorna WebPlatformAdapter (isNative === false) en navegador / jsdom sin lanzar errores', async () => {
    const adapter = getPlatformAdapter();
    expect(adapter).toBeInstanceOf(WebPlatformAdapter);
    expect(adapter.isNative()).toBe(false);

    await expect(adapter.ensureNotificationPermission()).resolves.toBe(false);
    await expect(
      adapter.scheduleRestNotification(
        Date.now() + 60_000,
        'Descanso terminado',
        'Listo para la siguiente serie',
      ),
    ).resolves.toBeUndefined();
    await expect(adapter.cancelRestNotification()).resolves.toBeUndefined();
  });

  it('CapacitorPlatformAdapter solicita permisos, cancela ID previo antes de programar y dispara háptica', async () => {
    capacitorMocks.isNativePlatform.mockReturnValue(true);
    capacitorMocks.checkPermissions.mockResolvedValueOnce({ display: 'prompt' as never });
    capacitorMocks.requestPermissions.mockResolvedValueOnce({ display: 'granted' });

    const nativeAdapter = new CapacitorPlatformAdapter();
    expect(nativeAdapter.isNative()).toBe(true);

    const targetEndAt = Date.now() + 90_000;
    await nativeAdapter.scheduleRestNotification(
      targetEndAt,
      'Descanso terminado',
      'Listo para la siguiente serie',
    );

    expect(capacitorMocks.cancel).toHaveBeenCalledWith({
      notifications: [{ id: REST_NOTIFICATION_ID }],
    });
    expect(capacitorMocks.requestPermissions).toHaveBeenCalledTimes(1);
    expect(capacitorMocks.schedule).toHaveBeenCalledWith({
      notifications: [
        {
          id: REST_NOTIFICATION_ID,
          title: 'Descanso terminado',
          body: 'Listo para la siguiente serie',
          schedule: {
            at: new Date(targetEndAt),
            allowWhileIdle: true,
          },
        },
      ],
    });

    await nativeAdapter.cancelRestNotification();
    expect(capacitorMocks.cancel).toHaveBeenCalledTimes(2);

    nativeAdapter.vibrate(30);
    expect(capacitorMocks.impact).toHaveBeenCalledWith({ style: 'LIGHT' });

    nativeAdapter.vibrate([120, 80, 120]);
    expect(capacitorMocks.notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
  });

  it('useWorkoutStore programa, reprograma y cancela notificaciones en el ciclo del restTimer tanto en web como en nativo', async () => {
    // 1. Entorno web por defecto: sin errores
    const webDb = createIsolatedDb('web-store');
    await useWorkoutStore.getState().startSession('day-1-push-a', webDb);
    await useWorkoutStore.getState().logStandardSet(
      {
        exerciseId: 'ex-pushups',
        value: 12,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
      },
      webDb,
    );
    useWorkoutStore.getState().adjustRestTimer(15);
    await useWorkoutStore.getState().completeOrSkipRestTimer(webDb);
    await useWorkoutStore.getState().finishSession(webDb);
    expect(capacitorMocks.schedule).not.toHaveBeenCalled();

    // 2. Entorno nativo simulado: programa, reprograma al ajustar y cancela al saltar/finalizar
    capacitorMocks.isNativePlatform.mockReturnValue(true);
    const nativeAdapter = getPlatformAdapter();
    expect(nativeAdapter).toBeInstanceOf(CapacitorPlatformAdapter);

    const scheduleSpy = vi.spyOn(nativeAdapter, 'scheduleRestNotification');
    const cancelSpy = vi.spyOn(nativeAdapter, 'cancelRestNotification');
    const permSpy = vi.spyOn(nativeAdapter, 'ensureNotificationPermission');

    const nativeDb = createIsolatedDb('native-store');
    await useWorkoutStore.getState().startSession('day-1-push-a', nativeDb);
    expect(permSpy).toHaveBeenCalledTimes(1);

    await useWorkoutStore.getState().logStandardSet(
      {
        exerciseId: 'ex-pushups',
        value: 14,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
      },
      nativeDb,
    );
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    useWorkoutStore.getState().adjustRestTimer(15);
    expect(scheduleSpy).toHaveBeenCalledTimes(2);

    // Cada scheduleRestNotification cancela primero cualquier alerta previa (2 veces)
    expect(cancelSpy).toHaveBeenCalledTimes(2);
    cancelSpy.mockClear();

    await useWorkoutStore.getState().completeOrSkipRestTimer(nativeDb);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    await useWorkoutStore.getState().finishSession(nativeDb);
    expect(cancelSpy).toHaveBeenCalledTimes(2);
  });
});
