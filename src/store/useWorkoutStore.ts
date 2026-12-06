import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { db, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import type {
  Exercise,
  LoadPreset,
  RoutineDay,
  SetLog,
  WorkoutSession,
} from '@/domain/types';
import { feedbackService } from '@/services/audio/feedbackService';
import { getPlatformAdapter } from '@/services/platform/platformAdapter';
import {
  computeAdjustedTarget,
  computeElapsedSec,
} from '@/services/timer/timerMath';

export const WORKOUT_STORE_STORAGE_KEY = 'kinetic-log-active-session-v1';

export interface UnilateralDraft {
  exerciseId: string;
  setNumber: number;
  firstSide: 'left' | 'right';
  firstValue: number;
  loadLabel: string;
  loadKg: number | null;
  rir: number | null;
  note?: string;
}

export interface RestTimerState {
  active: boolean;
  exerciseId: string;
  lastSetId: string;
  startedAt: number;
  targetEndAt: number;
  targetSec: number;
}

export interface LogStandardSetInput {
  exerciseId: string;
  value: number;
  loadLabel: string;
  loadKg: number | null;
  rir: number | null;
  note?: string;
  autoStartRest?: boolean;
}

export interface RecordUnilateralFirstSideInput {
  exerciseId: string;
  side?: 'left' | 'right';
  value: number;
  loadLabel: string;
  loadKg: number | null;
  rir: number | null;
  note?: string;
}

export interface CompleteUnilateralSecondSideInput {
  value: number;
  rir?: number | null;
  note?: string;
  autoStartRest?: boolean;
}

export interface SessionMetaPatch {
  energyLevel?: 1 | 2 | 3 | 4 | 5 | null;
  postureTags?: string[];
  notes?: string;
}

export interface WorkoutPersistedState {
  activeSession: WorkoutSession | null;
  activeDay: RoutineDay | null;
  exercises: Exercise[];
  loadPresets: LoadPreset[];
  currentExerciseIndex: number;
  completedSets: SetLog[];
  unilateralDraft: UnilateralDraft | null;
  restTimer: RestTimerState | null;
  checklistProgress: Record<string, boolean[]>;
  audioEnabled: boolean;
}

export interface WorkoutStoreActions {
  startSession: (
    routineDayId: string,
    database?: KineticLogDB,
  ) => Promise<WorkoutSession>;
  setCurrentExerciseIndex: (index: number) => void;
  logStandardSet: (
    input: LogStandardSetInput,
    database?: KineticLogDB,
  ) => Promise<SetLog>;
  recordUnilateralFirstSide: (input: RecordUnilateralFirstSideInput) => void;
  completeUnilateralSecondSide: (
    input: CompleteUnilateralSecondSideInput,
    database?: KineticLogDB,
  ) => Promise<SetLog>;
  cancelUnilateralDraft: () => void;
  adjustRestTimer: (deltaSec: number) => void;
  completeOrSkipRestTimer: (database?: KineticLogDB) => Promise<void>;
  toggleChecklistItem: (
    exerciseId: string,
    itemIndex: number,
    database?: KineticLogDB,
  ) => Promise<void>;
  updateSessionMeta: (
    patch: SessionMetaPatch,
    database?: KineticLogDB,
  ) => Promise<void>;
  finishSession: (database?: KineticLogDB) => Promise<WorkoutSession | null>;
  abandonSession: (database?: KineticLogDB) => Promise<void>;
  toggleAudio: () => void;
}

export type WorkoutStore = WorkoutPersistedState & WorkoutStoreActions;

const EMPTY_ACTIVE_STATE: Omit<WorkoutPersistedState, 'audioEnabled'> = {
  activeSession: null,
  activeDay: null,
  exercises: [],
  loadPresets: [],
  currentExerciseIndex: 0,
  completedSets: [],
  unilateralDraft: null,
  restTimer: null,
  checklistProgress: {},
};

function createId(prefix: string): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getLocalDateIso(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getNextSetNumber(completedSets: SetLog[], exerciseId: string): number {
  let maxSet = 0;
  for (const set of completedSets) {
    if (set.exerciseId === exerciseId && set.setNumber > maxSet) {
      maxSet = set.setNumber;
    }
  }
  return maxSet + 1;
}

function buildRestTimer(
  exercise: Exercise,
  lastSetId: string,
  now: number,
  autoStartRest?: boolean,
): RestTimerState | null {
  if (autoStartRest === false || exercise.restSec <= 0) {
    return null;
  }

  return {
    active: true,
    exerciseId: exercise.id,
    lastSetId,
    startedAt: now,
    targetEndAt: now + exercise.restSec * 1000,
    targetSec: exercise.restSec,
  };
}

function resolveDefaultFirstSide(exercise: Exercise): 'left' | 'right' {
  return exercise.defaultSideOrder === 'right_first' ? 'right' : 'left';
}

export const useWorkoutStore = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      ...EMPTY_ACTIVE_STATE,
      audioEnabled: true,

      startSession: async (routineDayId, database = db) => {
        await ensureSeeded(database);

        const day = await database.routineDays.get(routineDayId);
        if (!day) {
          throw new Error(`No se encontró el día de rutina "${routineDayId}".`);
        }

        const [allExercises, allPresets] = await Promise.all([
          database.exercises.toArray(),
          database.loadPresets.toArray(),
        ]);

        const exerciseById = new Map(allExercises.map((ex) => [ex.id, ex]));
        const orderedExercises = day.exerciseIds
          .map((id) => exerciseById.get(id))
          .filter((ex): ex is Exercise => ex !== undefined);

        const checklistProgress: Record<string, boolean[]> = {};
        for (const exercise of orderedExercises) {
          if (exercise.type === 'checklist') {
            const count =
              exercise.checklistItems?.length ?? exercise.targetMax ?? 0;
            checklistProgress[exercise.id] = Array.from(
              { length: count },
              () => false,
            );
          }
        }

        const startedAt = Date.now();
        const session: WorkoutSession = {
          id: createId('sess'),
          routineDayId: day.id,
          routineDayName: day.name,
          dateIso: getLocalDateIso(startedAt),
          startedAt,
          finishedAt: null,
          durationSec: 0,
          energyLevel: null,
          postureTags: [],
          notes: '',
          status: 'in_progress',
        };

        await database.sessions.put(session);
        const adapter = getPlatformAdapter();
        void adapter.requestWakeLock();
        if (adapter.isNative()) {
          void adapter.ensureNotificationPermission();
        }

        set({
          activeSession: session,
          activeDay: day,
          exercises: orderedExercises,
          loadPresets: allPresets,
          currentExerciseIndex: 0,
          completedSets: [],
          unilateralDraft: null,
          restTimer: null,
          checklistProgress,
        });

        return session;
      },

      setCurrentExerciseIndex: (index) => {
        const { exercises } = get();
        if (exercises.length === 0) {
          set({ currentExerciseIndex: 0 });
          return;
        }

        const clamped = Math.max(0, Math.min(index, exercises.length - 1));
        set({ currentExerciseIndex: clamped });
      },

      logStandardSet: async (input, database = db) => {
        const { activeSession, exercises, completedSets } = get();
        if (!activeSession) {
          throw new Error('No hay una sesión activa para registrar la serie.');
        }

        const exercise = exercises.find((ex) => ex.id === input.exerciseId);
        if (!exercise) {
          throw new Error(
            `El ejercicio "${input.exerciseId}" no pertenece a la sesión activa.`,
          );
        }

        const now = Date.now();
        const setNumber = getNextSetNumber(completedSets, exercise.id);

        const setLog: SetLog = {
          id: createId('set'),
          sessionId: activeSession.id,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          setNumber,
          type: exercise.type,
          isUnilateral: false,
          value: input.value,
          leftValue: null,
          rightValue: null,
          loadLabel: input.loadLabel,
          loadKg: input.loadKg,
          rir: input.rir,
          restSecTarget: exercise.restSec,
          restSecActual: null,
          ...(input.note !== undefined ? { note: input.note } : {}),
          completedAt: now,
        };

        await database.setLogs.put(setLog);

        const nextRestTimer = buildRestTimer(
          exercise,
          setLog.id,
          now,
          input.autoStartRest,
        );

        set((state) => ({
          completedSets: [...state.completedSets, setLog],
          restTimer: nextRestTimer,
        }));

        if (nextRestTimer) {
          void getPlatformAdapter().scheduleRestNotification(
            nextRestTimer.targetEndAt,
            'Descanso terminado',
            'Listo para la siguiente serie',
          );
        }

        feedbackService.playSetLogged();
        return setLog;
      },

      recordUnilateralFirstSide: (input) => {
        const { activeSession, exercises, completedSets } = get();
        if (!activeSession) {
          throw new Error('No hay una sesión activa para registrar lado unilateral.');
        }

        const exercise = exercises.find((ex) => ex.id === input.exerciseId);
        if (!exercise) {
          throw new Error(
            `El ejercicio "${input.exerciseId}" no pertenece a la sesión activa.`,
          );
        }

        const firstSide = input.side ?? resolveDefaultFirstSide(exercise);
        const setNumber = getNextSetNumber(completedSets, exercise.id);

        set({
          unilateralDraft: {
            exerciseId: exercise.id,
            setNumber,
            firstSide,
            firstValue: input.value,
            loadLabel: input.loadLabel,
            loadKg: input.loadKg,
            rir: input.rir,
            ...(input.note !== undefined ? { note: input.note } : {}),
          },
          // Regla estricta: no iniciar descanso hasta completar el segundo lado.
          restTimer: null,
        });
      },

      completeUnilateralSecondSide: async (input, database = db) => {
        const { activeSession, exercises, unilateralDraft } = get();
        if (!activeSession) {
          throw new Error('No hay una sesión activa para completar la serie unilateral.');
        }
        if (!unilateralDraft) {
          throw new Error('No existe un primer lado registrado en unilateralDraft.');
        }

        const exercise = exercises.find(
          (ex) => ex.id === unilateralDraft.exerciseId,
        );
        if (!exercise) {
          throw new Error(
            `El ejercicio "${unilateralDraft.exerciseId}" no pertenece a la sesión activa.`,
          );
        }

        const now = Date.now();
        const leftValue =
          unilateralDraft.firstSide === 'left'
            ? unilateralDraft.firstValue
            : input.value;
        const rightValue =
          unilateralDraft.firstSide === 'right'
            ? unilateralDraft.firstValue
            : input.value;

        const mergedNote = input.note ?? unilateralDraft.note;
        const finalRir =
          input.rir !== undefined ? input.rir : unilateralDraft.rir;

        const setLog: SetLog = {
          id: createId('set'),
          sessionId: activeSession.id,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          setNumber: unilateralDraft.setNumber,
          type: exercise.type,
          isUnilateral: true,
          value: null,
          leftValue,
          rightValue,
          loadLabel: unilateralDraft.loadLabel,
          loadKg: unilateralDraft.loadKg,
          rir: finalRir,
          restSecTarget: exercise.restSec,
          restSecActual: null,
          ...(mergedNote !== undefined ? { note: mergedNote } : {}),
          completedAt: now,
        };

        await database.setLogs.put(setLog);

        const nextRestTimer = buildRestTimer(
          exercise,
          setLog.id,
          now,
          input.autoStartRest,
        );

        set((state) => ({
          completedSets: [...state.completedSets, setLog],
          unilateralDraft: null,
          restTimer: nextRestTimer,
        }));

        if (nextRestTimer) {
          void getPlatformAdapter().scheduleRestNotification(
            nextRestTimer.targetEndAt,
            'Descanso terminado',
            'Listo para la siguiente serie',
          );
        }

        feedbackService.playSetLogged();
        return setLog;
      },

      cancelUnilateralDraft: () => {
        set({ unilateralDraft: null });
      },

      adjustRestTimer: (deltaSec) => {
        const { restTimer } = get();
        if (!restTimer) {
          return;
        }

        const now = Date.now();
        const nextTargetEndAt = computeAdjustedTarget(
          restTimer.targetEndAt,
          deltaSec,
          now,
        );

        set({
          restTimer: {
            ...restTimer,
            targetEndAt: nextTargetEndAt,
          },
        });

        void getPlatformAdapter().scheduleRestNotification(
          nextTargetEndAt,
          'Descanso terminado',
          'Listo para la siguiente serie',
        );
      },

      completeOrSkipRestTimer: async (database = db) => {
        const { restTimer } = get();
        if (!restTimer) {
          return;
        }

        const restSecActual = computeElapsedSec(restTimer.startedAt, Date.now());
        await database.setLogs.update(restTimer.lastSetId, { restSecActual });
        void getPlatformAdapter().cancelRestNotification();

        set((state) => ({
          completedSets: state.completedSets.map((item) =>
            item.id === restTimer.lastSetId
              ? { ...item, restSecActual }
              : item,
          ),
          restTimer: null,
        }));
      },

      toggleChecklistItem: async (exerciseId, itemIndex, database = db) => {
        const { activeSession, exercises, checklistProgress, completedSets } =
          get();
        if (!activeSession) {
          throw new Error('No hay una sesión activa para actualizar el checklist.');
        }

        const exercise = exercises.find((ex) => ex.id === exerciseId);
        if (!exercise || exercise.type !== 'checklist') {
          throw new Error(
            `El ejercicio "${exerciseId}" no es un checklist válido de esta sesión.`,
          );
        }

        const itemCount =
          exercise.checklistItems?.length ?? exercise.targetMax ?? 0;
        const existingFlags =
          checklistProgress[exerciseId] ??
          Array.from({ length: itemCount }, () => false);

        if (itemIndex < 0 || itemIndex >= existingFlags.length) {
          throw new Error(`Índice de checklist fuera de rango: ${itemIndex}.`);
        }

        const nextFlags = existingFlags.map((flag, idx) =>
          idx === itemIndex ? !flag : flag,
        );
        const checkedCount = nextFlags.filter(Boolean).length;

        const existingLog = completedSets.find(
          (item) =>
            item.exerciseId === exerciseId && item.type === 'checklist',
        );

        if (checkedCount === 0) {
          if (existingLog) {
            await database.setLogs.delete(existingLog.id);
          }

          set((state) => ({
            checklistProgress: {
              ...state.checklistProgress,
              [exerciseId]: nextFlags,
            },
            completedSets: existingLog
              ? state.completedSets.filter((item) => item.id !== existingLog.id)
              : state.completedSets,
          }));
          return;
        }

        const now = Date.now();
        const nextSetLog: SetLog = existingLog
          ? {
              ...existingLog,
              value: checkedCount,
              completedAt: now,
            }
          : {
              id: createId('set'),
              sessionId: activeSession.id,
              exerciseId: exercise.id,
              exerciseName: exercise.name,
              setNumber: 1,
              type: 'checklist',
              isUnilateral: false,
              value: checkedCount,
              leftValue: null,
              rightValue: null,
              loadLabel: 'Peso corporal',
              loadKg: 0,
              rir: null,
              restSecTarget: 0,
              restSecActual: null,
              completedAt: now,
            };

        await database.setLogs.put(nextSetLog);

        set((state) => ({
          checklistProgress: {
            ...state.checklistProgress,
            [exerciseId]: nextFlags,
          },
          completedSets: existingLog
            ? state.completedSets.map((item) =>
                item.id === existingLog.id ? nextSetLog : item,
              )
            : [...state.completedSets, nextSetLog],
        }));
      },

      updateSessionMeta: async (patch, database = db) => {
        const { activeSession } = get();
        if (!activeSession) {
          throw new Error('No hay una sesión activa para actualizar.');
        }

        const updatedSession: WorkoutSession = {
          ...activeSession,
          ...(patch.energyLevel !== undefined
            ? { energyLevel: patch.energyLevel }
            : {}),
          ...(patch.postureTags !== undefined
            ? { postureTags: [...patch.postureTags] }
            : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        };

        await database.sessions.update(activeSession.id, {
          energyLevel: updatedSession.energyLevel,
          postureTags: updatedSession.postureTags,
          notes: updatedSession.notes,
        });

        set({ activeSession: updatedSession });
      },

      finishSession: async (database = db) => {
        const { activeSession, restTimer } = get();
        if (!activeSession) {
          return null;
        }

        const now = Date.now();

        if (restTimer) {
          const restSecActual = computeElapsedSec(restTimer.startedAt, now);
          await database.setLogs.update(restTimer.lastSetId, { restSecActual });
        }

        const durationSec = computeElapsedSec(activeSession.startedAt, now);
        const finishedSession: WorkoutSession = {
          ...activeSession,
          finishedAt: now,
          durationSec,
          status: 'completed',
        };

        await database.sessions.put(finishedSession);
        const adapter = getPlatformAdapter();
        void adapter.cancelRestNotification();
        await adapter.releaseWakeLock();

        set({ ...EMPTY_ACTIVE_STATE });
        return finishedSession;
      },

      abandonSession: async (database = db) => {
        const { activeSession, restTimer } = get();
        if (!activeSession) {
          return;
        }

        const now = Date.now();

        if (restTimer) {
          const restSecActual = computeElapsedSec(restTimer.startedAt, now);
          await database.setLogs.update(restTimer.lastSetId, { restSecActual });
        }

        const durationSec = computeElapsedSec(activeSession.startedAt, now);
        const abandonedSession: WorkoutSession = {
          ...activeSession,
          finishedAt: now,
          durationSec,
          status: 'abandoned',
        };

        await database.sessions.put(abandonedSession);
        const adapter = getPlatformAdapter();
        void adapter.cancelRestNotification();
        await adapter.releaseWakeLock();

        set({ ...EMPTY_ACTIVE_STATE });
      },

      toggleAudio: () => {
        set((state) => {
          const next = !state.audioEnabled;
          feedbackService.setMuted(!next);
          return { audioEnabled: next };
        });
      },
    }),
    {
      name: WORKOUT_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): WorkoutPersistedState => ({
        activeSession: state.activeSession,
        activeDay: state.activeDay,
        exercises: state.exercises,
        loadPresets: state.loadPresets,
        currentExerciseIndex: state.currentExerciseIndex,
        completedSets: state.completedSets,
        unilateralDraft: state.unilateralDraft,
        restTimer: state.restTimer,
        checklistProgress: state.checklistProgress,
        audioEnabled: state.audioEnabled,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          feedbackService.setMuted(!state.audioEnabled);
        }
      },
    },
  ),
);
