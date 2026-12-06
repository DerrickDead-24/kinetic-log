import { DB_SCHEMA_VERSION, db, type KineticLogDB } from '@/db/database';
import type { DatabaseBackup } from '@/domain/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertRecordArray(
  value: unknown,
  tableName: string,
): asserts value is Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error(`El respaldo es inválido: "data.${tableName}" debe ser un arreglo.`);
  }

  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!isRecord(item) || typeof item.id !== 'string' || item.id.trim().length === 0) {
      throw new Error(
        `El respaldo es inválido: "data.${tableName}[${index}]" no contiene un id válido.`,
      );
    }
  }
}

export function validateBackupPayload(raw: unknown): DatabaseBackup {
  if (!isRecord(raw)) {
    throw new Error('El archivo de respaldo debe ser un objeto JSON válido.');
  }

  if (raw.app !== 'kinetic-log') {
    throw new Error('El respaldo no pertenece a la aplicación "kinetic-log".');
  }

  if (
    typeof raw.schemaVersion !== 'number' ||
    !Number.isInteger(raw.schemaVersion) ||
    raw.schemaVersion < 1
  ) {
    throw new Error('El respaldo no tiene una versión de esquema ("schemaVersion") válida.');
  }

  if (typeof raw.exportedAt !== 'string' || raw.exportedAt.trim().length === 0) {
    throw new Error('El respaldo no incluye una fecha de exportación ("exportedAt") válida.');
  }

  if (!isRecord(raw.data)) {
    throw new Error('El respaldo es inválido: falta el objeto "data".');
  }

  assertRecordArray(raw.data.exercises, 'exercises');
  assertRecordArray(raw.data.routineDays, 'routineDays');
  assertRecordArray(raw.data.loadPresets, 'loadPresets');
  assertRecordArray(raw.data.sessions, 'sessions');
  assertRecordArray(raw.data.setLogs, 'setLogs');

  return raw as unknown as DatabaseBackup;
}

export async function exportDatabaseBackup(
  database: KineticLogDB = db,
): Promise<DatabaseBackup> {
  const [exercises, routineDays, loadPresets, sessions, setLogs] =
    await database.transaction(
      'r',
      [
        database.exercises,
        database.routineDays,
        database.loadPresets,
        database.sessions,
        database.setLogs,
      ],
      async () =>
        Promise.all([
          database.exercises.toArray(),
          database.routineDays.toArray(),
          database.loadPresets.toArray(),
          database.sessions.toArray(),
          database.setLogs.toArray(),
        ]),
    );

  return {
    schemaVersion: DB_SCHEMA_VERSION,
    app: 'kinetic-log',
    exportedAt: new Date().toISOString(),
    data: {
      exercises,
      routineDays,
      loadPresets,
      sessions,
      setLogs,
    },
  };
}

export async function importDatabaseBackup(
  raw: unknown,
  database: KineticLogDB = db,
): Promise<void> {
  const backup = validateBackupPayload(raw);

  await database.transaction(
    'rw',
    [
      database.exercises,
      database.routineDays,
      database.loadPresets,
      database.sessions,
      database.setLogs,
    ],
    async () => {
      await Promise.all([
        database.exercises.clear(),
        database.routineDays.clear(),
        database.loadPresets.clear(),
        database.sessions.clear(),
        database.setLogs.clear(),
      ]);

      await Promise.all([
        database.loadPresets.bulkPut(backup.data.loadPresets),
        database.exercises.bulkPut(backup.data.exercises),
        database.routineDays.bulkPut(backup.data.routineDays),
        database.sessions.bulkPut(backup.data.sessions),
        database.setLogs.bulkPut(backup.data.setLogs),
      ]);
    },
  );
}
