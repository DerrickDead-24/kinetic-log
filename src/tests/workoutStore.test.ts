import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type KineticLogDB } from '@/db/database';
import {
  WORKOUT_STORE_STORAGE_KEY,
  useWorkoutStore,
} from '@/store/useWorkoutStore';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-store-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

function resetStoreAndStorage(): void {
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
}

describe('useWorkoutStore (Zustand + Dexie + flujo unilateral)', () => {
  beforeEach(() => {
    resetStoreAndStorage();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    resetStoreAndStorage();
    while (createdDatabases.length > 0) {
      const dbInstance = createdDatabases.pop();
      if (dbInstance) {
        await dbInstance.delete();
      }
    }
  });

  it('inicia sesión en Dexie con status in_progress y carga ejercicios ordenados del día', async () => {
    const testDb = createIsolatedDb('start-session');

    const session = await useWorkoutStore
      .getState()
      .startSession('day-1-push-a', testDb);

    expect(session.status).toBe('in_progress');
    expect(session.routineDayId).toBe('day-1-push-a');
    expect(session.routineDayName).toBe('Empuje A');

    const storedSession = await testDb.sessions.get(session.id);
    expect(storedSession).toEqual(session);

    const state = useWorkoutStore.getState();
    expect(state.activeDay?.id).toBe('day-1-push-a');
    expect(state.exercises.map((ex) => ex.id)).toEqual([
      'ex-pushups',
      'ex-decline-pushups',
      'ex-pike-pushups',
      'ex-lateral-raises',
      'ex-overhead-triceps',
    ]);
    expect(state.loadPresets).toHaveLength(12);
    expect(state.currentExerciseIndex).toBe(0);
  });

  it('registra una serie bilateral estándar en Dexie e inicia restTimer con el descanso correcto', async () => {
    const testDb = createIsolatedDb('standard-set');
    const session = await useWorkoutStore
      .getState()
      .startSession('day-1-push-a', testDb);

    const logged = await useWorkoutStore.getState().logStandardSet(
      {
        exerciseId: 'ex-pushups',
        value: 14,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        note: 'Técnica sólida',
      },
      testDb,
    );

    expect(logged.setNumber).toBe(1);
    expect(logged.isUnilateral).toBe(false);
    expect(logged.value).toBe(14);
    expect(logged.leftValue).toBeNull();
    expect(logged.rightValue).toBeNull();
    expect(logged.restSecTarget).toBe(90);

    const dbLogs = await testDb.setLogs
      .where('sessionId')
      .equals(session.id)
      .toArray();
    expect(dbLogs).toHaveLength(1);
    expect(dbLogs[0]).toEqual(logged);

    const { restTimer, completedSets } = useWorkoutStore.getState();
    expect(completedSets).toHaveLength(1);
    expect(restTimer).not.toBeNull();
    expect(restTimer?.active).toBe(true);
    expect(restTimer?.exerciseId).toBe('ex-pushups');
    expect(restTimer?.lastSetId).toBe(logged.id);
    expect(restTimer?.targetSec).toBe(90);
    expect(restTimer!.targetEndAt - restTimer!.startedAt).toBe(90_000);
  });

  it('ejecuta el flujo unilateral Izq -> Der -> descanso único y persiste un único SetLog en Dexie', async () => {
    const testDb = createIsolatedDb('unilateral-flow');
    const session = await useWorkoutStore
      .getState()
      .startSession('day-1-push-a', testDb);

    // 1. Registrar primer lado (por defecto left_first en Elevaciones laterales)
    useWorkoutStore.getState().recordUnilateralFirstSide({
      exerciseId: 'ex-lateral-raises',
      value: 15,
      loadLabel: 'Mancuerna 4 kg',
      loadKg: 4,
      rir: 2,
    });

    const midState = useWorkoutStore.getState();
    expect(midState.unilateralDraft).toEqual({
      exerciseId: 'ex-lateral-raises',
      setNumber: 1,
      firstSide: 'left',
      firstValue: 15,
      loadLabel: 'Mancuerna 4 kg',
      loadKg: 4,
      rir: 2,
    });
    // Regla crítica: el descanso NO debe arrancar tras el primer lado
    expect(midState.restTimer).toBeNull();
    expect(
      await testDb.setLogs.where('sessionId').equals(session.id).count(),
    ).toBe(0);

    // 2. Completar segundo lado (derecho)
    const combinedSet = await useWorkoutStore
      .getState()
      .completeUnilateralSecondSide({ value: 16, rir: 2 }, testDb);

    expect(combinedSet.isUnilateral).toBe(true);
    expect(combinedSet.value).toBeNull();
    expect(combinedSet.leftValue).toBe(15);
    expect(combinedSet.rightValue).toBe(16);
    expect(combinedSet.setNumber).toBe(1);

    const dbLogs = await testDb.setLogs
      .where('sessionId')
      .equals(session.id)
      .toArray();
    expect(dbLogs).toHaveLength(1);
    expect(dbLogs[0]).toEqual(combinedSet);

    const afterState = useWorkoutStore.getState();
    expect(afterState.unilateralDraft).toBeNull();
    expect(afterState.completedSets).toHaveLength(1);
    // Dispara exactamente un restTimer con los 75s del ejercicio
    expect(afterState.restTimer?.active).toBe(true);
    expect(afterState.restTimer?.exerciseId).toBe('ex-lateral-raises');
    expect(afterState.restTimer?.lastSetId).toBe(combinedSet.id);
    expect(afterState.restTimer?.targetSec).toBe(75);
  });

  it('ajusta restTimer dinámicamente y actualiza restSecActual en Dexie al completar o saltar', async () => {
    const testDb = createIsolatedDb('rest-timer-adjust');
    let fakeNow = 1_796_510_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    await useWorkoutStore.getState().startSession('day-1-push-a', testDb);

    const logged = await useWorkoutStore.getState().logStandardSet(
      {
        exerciseId: 'ex-pushups',
        value: 12,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
      },
      testDb,
    );

    const initialTarget = useWorkoutStore.getState().restTimer!.targetEndAt;
    useWorkoutStore.getState().adjustRestTimer(15);
    expect(useWorkoutStore.getState().restTimer?.targetEndAt).toBe(
      initialTarget + 15_000,
    );

    // Simular 42 segundos reales transcurridos
    fakeNow += 42_000;
    await useWorkoutStore.getState().completeOrSkipRestTimer(testDb);

    expect(useWorkoutStore.getState().restTimer).toBeNull();
    const updatedInDb = await testDb.setLogs.get(logged.id);
    expect(updatedInDb?.restSecActual).toBe(42);
    expect(useWorkoutStore.getState().completedSets[0]?.restSecActual).toBe(42);
  });

  it('maneja checklist, metadata de sesión, persistencia en localStorage y cierre completo/abandono', async () => {
    const testDb = createIsolatedDb('checklist-and-finish');
    let fakeNow = 1_796_520_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const session = await useWorkoutStore
      .getState()
      .startSession('day-3-core-intervals', testDb);

    // Verificar persistencia inmediata en localStorage bajo la clave esperada
    const rawPersisted = localStorage.getItem(WORKOUT_STORE_STORAGE_KEY);
    expect(rawPersisted).not.toBeNull();
    const parsedPersisted = JSON.parse(rawPersisted!) as {
      state: { activeSession: { id: string } | null };
    };
    expect(parsedPersisted.state.activeSession?.id).toBe(session.id);

    // Marcar 2 ítems de estiramiento postural
    await useWorkoutStore
      .getState()
      .toggleChecklistItem('ex-posture-stretching', 0, testDb);
    await useWorkoutStore
      .getState()
      .toggleChecklistItem('ex-posture-stretching', 2, testDb);

    expect(
      useWorkoutStore.getState().checklistProgress['ex-posture-stretching'],
    ).toEqual([true, false, true, false]);

    const checklistLogs = await testDb.setLogs
      .where('[sessionId+exerciseId]')
      .equals([session.id, 'ex-posture-stretching'])
      .toArray();
    expect(checklistLogs).toHaveLength(1);
    expect(checklistLogs[0]?.value).toBe(2);

    // Actualizar metadatos de sesión
    await useWorkoutStore.getState().updateSessionMeta(
      {
        energyLevel: 4,
        postureTags: ['espalda-neutra', 'cuello-relajado'],
        notes: 'Intervalos fluidos',
      },
      testDb,
    );

    const sessionInDbAfterMeta = await testDb.sessions.get(session.id);
    expect(sessionInDbAfterMeta?.energyLevel).toBe(4);
    expect(sessionInDbAfterMeta?.postureTags).toEqual([
      'espalda-neutra',
      'cuello-relajado',
    ]);
    expect(sessionInDbAfterMeta?.notes).toBe('Intervalos fluidos');

    // Avanzar 35 minutos y finalizar sesión
    fakeNow += 35 * 60 * 1000;
    const finished = await useWorkoutStore.getState().finishSession(testDb);
    expect(finished?.status).toBe('completed');
    expect(finished?.durationSec).toBe(35 * 60);
    expect(finished?.finishedAt).toBe(fakeNow);

    const dbFinished = await testDb.sessions.get(session.id);
    expect(dbFinished?.status).toBe('completed');
    expect(dbFinished?.durationSec).toBe(35 * 60);

    // Store activo queda limpio
    expect(useWorkoutStore.getState().activeSession).toBeNull();
    expect(useWorkoutStore.getState().completedSets).toHaveLength(0);

    // Probar abandono en una segunda sesión
    const secondSession = await useWorkoutStore
      .getState()
      .startSession('day-7-rest', testDb);
    fakeNow += 120_000;
    await useWorkoutStore.getState().abandonSession(testDb);

    const dbAbandoned = await testDb.sessions.get(secondSession.id);
    expect(dbAbandoned?.status).toBe('abandoned');
    expect(dbAbandoned?.durationSec).toBe(120);
    expect(useWorkoutStore.getState().activeSession).toBeNull();
  });
});
