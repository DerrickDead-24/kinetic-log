import { afterEach, describe, expect, it } from 'vitest';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
  validateBackupPayload,
} from '@/db/backup';
import { createDatabase, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import {
  SEED_EXERCISES,
  SEED_LOAD_PRESETS,
  SEED_ROUTINE_DAYS,
} from '@/db/seedData';
import type { SetLog, WorkoutSession } from '@/domain/types';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

afterEach(async () => {
  while (createdDatabases.length > 0) {
    const dbInstance = createdDatabases.pop();
    if (dbInstance) {
      await dbInstance.delete();
    }
  }
});

describe('Base de datos Dexie, seed idempotente y respaldo atómico', () => {
  it('precarga los 7 días, el catálogo completo de ejercicios y los 12 presets caseros', async () => {
    const testDb = createIsolatedDb('seed-complete');

    const firstRun = await ensureSeeded(testDb);
    expect(firstRun).toBe(true);

    const [days, exercises, presets] = await Promise.all([
      testDb.routineDays.orderBy('dayOfWeek').toArray(),
      testDb.exercises.toArray(),
      testDb.loadPresets.toArray(),
    ]);

    expect(days).toHaveLength(7);
    expect(days.map((d) => d.dayOfWeek)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(days[6].isRestDay).toBe(true);
    expect(days[6].name).toBe('Descanso Activo');

    expect(exercises).toHaveLength(SEED_EXERCISES.length);
    expect(presets).toHaveLength(12);
    expect(presets.map((p) => p.label)).toEqual(
      expect.arrayContaining([
        'Peso corporal',
        'Mancuerna 2 kg',
        'Mancuerna 4 kg',
        '2x Mancuerna 2 kg',
        '2x Mancuerna 4 kg',
        'Mochila 4 kg',
        'Mochila 4+2 kg',
        'Mochila 4+4 kg',
        'Mochila completa 12 kg',
        'Gripper 10 kg',
        'Gripper 15 kg',
        'Gripper 20 kg',
      ]),
    );

    const intervals = exercises.find((ex) => ex.id === 'ex-cardio-intervals');
    expect(intervals?.type).toBe('interval');
    expect(intervals?.intervalConfig).toEqual({
      workSec: 60,
      restSec: 35,
      rounds: 9,
    });

    const stretching = exercises.find((ex) => ex.id === 'ex-posture-stretching');
    expect(stretching?.type).toBe('checklist');
    expect(stretching?.checklistItems).toHaveLength(4);
  });

  it('mantiene idempotencia al ejecutar ensureSeeded dos veces y respeta ediciones previas', async () => {
    const testDb = createIsolatedDb('idempotency');

    const first = await ensureSeeded(testDb);
    expect(first).toBe(true);

    // Simular edición del usuario en un ejercicio y un día
    await testDb.exercises.update('ex-pushups', {
      name: 'Flexiones con lastre personalizado',
      targetMax: 18,
    });
    await testDb.routineDays.update('day-1-push-a', {
      estimatedMinutes: 65,
    });

    const second = await ensureSeeded(testDb);
    expect(second).toBe(false);

    expect(await testDb.routineDays.count()).toBe(SEED_ROUTINE_DAYS.length);
    expect(await testDb.exercises.count()).toBe(SEED_EXERCISES.length);
    expect(await testDb.loadPresets.count()).toBe(SEED_LOAD_PRESETS.length);

    const editedExercise = await testDb.exercises.get('ex-pushups');
    expect(editedExercise?.name).toBe('Flexiones con lastre personalizado');
    expect(editedExercise?.targetMax).toBe(18);

    const editedDay = await testDb.routineDays.get('day-1-push-a');
    expect(editedDay?.estimatedMinutes).toBe(65);
  });

  it('cumple integridad referencial entre días, ejercicios y presets de carga', async () => {
    const testDb = createIsolatedDb('referential-integrity');
    await ensureSeeded(testDb);

    const [days, exercises, presets] = await Promise.all([
      testDb.routineDays.toArray(),
      testDb.exercises.toArray(),
      testDb.loadPresets.toArray(),
    ]);

    const exerciseIds = new Set(exercises.map((ex) => ex.id));
    const presetIds = new Set(presets.map((p) => p.id));

    for (const day of days) {
      for (const exId of day.exerciseIds) {
        expect(exerciseIds.has(exId)).toBe(true);
      }
    }

    for (const exercise of exercises) {
      expect(presetIds.has(exercise.defaultLoadPresetId)).toBe(true);
    }
  });

  it('exporta y restaura un respaldo completo con igualdad total en las 5 tablas', async () => {
    const testDb = createIsolatedDb('backup-restore');
    await ensureSeeded(testDb);

    const sampleSession: WorkoutSession = {
      id: 'sess-001',
      routineDayId: 'day-1-push-a',
      routineDayName: 'Empuje A',
      dateIso: '2026-12-05',
      startedAt: 1796510000000,
      finishedAt: 1796513480000,
      durationSec: 3480,
      energyLevel: 4,
      postureTags: ['escapulas-activas'],
      notes: 'Buena sensación general.',
      status: 'completed',
    };

    const sampleSetLog: SetLog = {
      id: 'set-001',
      sessionId: 'sess-001',
      exerciseId: 'ex-lateral-raises',
      exerciseName: 'Elevaciones laterales',
      setNumber: 1,
      type: 'reps',
      isUnilateral: true,
      value: null,
      leftValue: 16,
      rightValue: 18,
      loadLabel: 'Mancuerna 4 kg',
      loadKg: 4,
      rir: 2,
      restSecTarget: 75,
      restSecActual: 78,
      completedAt: 1796511200000,
    };

    await testDb.sessions.put(sampleSession);
    await testDb.setLogs.put(sampleSetLog);

    const backup = await exportDatabaseBackup(testDb);
    expect(backup.app).toBe('kinetic-log');
    expect(backup.schemaVersion).toBe(1);
    expect(backup.data.sessions).toHaveLength(1);
    expect(backup.data.setLogs).toHaveLength(1);

    // Simular serialización JSON y modificación destructiva de la BD
    const serialized = JSON.parse(JSON.stringify(backup)) as unknown;
    await testDb.sessions.clear();
    await testDb.setLogs.clear();
    await testDb.exercises.delete('ex-pushups');
    await testDb.routineDays.update('day-1-push-a', { name: 'Temporal' });

    expect(await testDb.sessions.count()).toBe(0);
    expect(await testDb.exercises.get('ex-pushups')).toBeUndefined();

    await importDatabaseBackup(serialized, testDb);

    const restored = await exportDatabaseBackup(testDb);
    expect(restored.data).toEqual(backup.data);
  });

  it('rechaza payloads corruptos sin modificar ni borrar los datos existentes', async () => {
    const testDb = createIsolatedDb('corrupt-backup');
    await ensureSeeded(testDb);

    const beforeDays = await testDb.routineDays.count();
    const beforeExercises = await testDb.exercises.count();

    expect(() => validateBackupPayload(null)).toThrow(/objeto JSON válido/i);

    await expect(
      importDatabaseBackup(
        {
          app: 'otra-app',
          schemaVersion: 1,
          exportedAt: '2026-12-05T00:00:00.000Z',
          data: {
            exercises: [],
            routineDays: [],
            loadPresets: [],
            sessions: [],
            setLogs: [],
          },
        },
        testDb,
      ),
    ).rejects.toThrow(/kinetic-log/i);

    await expect(
      importDatabaseBackup(
        {
          app: 'kinetic-log',
          exportedAt: '2026-12-05T00:00:00.000Z',
          data: {
            exercises: [],
            routineDays: [],
            loadPresets: [],
            sessions: [],
            setLogs: [],
          },
        },
        testDb,
      ),
    ).rejects.toThrow(/schemaVersion/i);

    await expect(
      importDatabaseBackup(
        {
          app: 'kinetic-log',
          schemaVersion: 1,
          exportedAt: '2026-12-05T00:00:00.000Z',
          data: {
            exercises: 'no-es-array',
            routineDays: [],
            loadPresets: [],
            sessions: [],
            setLogs: [],
          },
        },
        testDb,
      ),
    ).rejects.toThrow(/exercises/i);

    // La base de datos permanece intacta
    expect(await testDb.routineDays.count()).toBe(beforeDays);
    expect(await testDb.exercises.count()).toBe(beforeExercises);
  });
});
