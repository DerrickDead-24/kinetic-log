import Dexie, { type EntityTable } from 'dexie';
import type {
  Exercise,
  LoadPreset,
  RoutineDay,
  SetLog,
  WorkoutSession,
} from '@/domain/types';

export const DB_SCHEMA_VERSION = 1;
export const DEFAULT_DB_NAME = 'KineticLogDB';

export class KineticLogDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  routineDays!: EntityTable<RoutineDay, 'id'>;
  loadPresets!: EntityTable<LoadPreset, 'id'>;
  sessions!: EntityTable<WorkoutSession, 'id'>;
  setLogs!: EntityTable<SetLog, 'id'>;

  constructor(name: string = DEFAULT_DB_NAME) {
    super(name);
    this.version(DB_SCHEMA_VERSION).stores({
      exercises: 'id, muscleGroup, type',
      routineDays: 'id, dayOfWeek',
      loadPresets: 'id, category',
      sessions: 'id, dateIso, routineDayId, status, startedAt',
      setLogs: 'id, sessionId, exerciseId, completedAt, [sessionId+exerciseId]',
    });
  }
}

export function createDatabase(name: string): KineticLogDB {
  return new KineticLogDB(name);
}

export const db = new KineticLogDB();
