import { db, type KineticLogDB } from '@/db/database';
import {
  SEED_EXERCISES,
  SEED_LOAD_PRESETS,
  SEED_ROUTINE_DAYS,
} from '@/db/seedData';

/**
 * Precarga idempotente del catálogo inicial.
 * Solo inserta si la tabla `routineDays` está vacía para respetar futuras ediciones del usuario.
 */
export async function ensureSeeded(
  database: KineticLogDB = db,
): Promise<boolean> {
  return database.transaction(
    'rw',
    [database.loadPresets, database.exercises, database.routineDays],
    async () => {
      const existingDays = await database.routineDays.count();
      if (existingDays > 0) {
        return false;
      }

      await database.loadPresets.bulkPut(SEED_LOAD_PRESETS);
      await database.exercises.bulkPut(SEED_EXERCISES);
      await database.routineDays.bulkPut(SEED_ROUTINE_DAYS);
      return true;
    },
  );
}
