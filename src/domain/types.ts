export type ExerciseType = 'reps' | 'time' | 'interval' | 'checklist';

export type MuscleGroup =
  | 'chest'
  | 'shoulders_front'
  | 'shoulders_side'
  | 'shoulders_rear'
  | 'triceps'
  | 'back_width'
  | 'back_density'
  | 'biceps'
  | 'forearms'
  | 'legs'
  | 'core'
  | 'cardio'
  | 'mobility';

export interface LoadPreset {
  id: string;
  label: string;
  category: 'bodyweight' | 'dumbbell' | 'backpack' | 'gripper' | 'custom';
  totalKg: number | null;
  notes?: string;
}

export interface IntervalConfig {
  workSec: number;
  restSec: number;
  rounds: number;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  type: ExerciseType;
  isUnilateral: boolean;
  defaultSideOrder: 'left_first' | 'right_first' | 'none';
  targetSets: number;
  targetMin: number;
  targetMax: number;
  targetUnit: 'reps' | 'sec' | 'rounds' | 'items';
  restSec: number;
  targetRir: number | null;
  lastSetRir: number | null;
  defaultLoadPresetId: string;
  intervalConfig?: IntervalConfig;
  checklistItems?: string[];
  notes?: string;
}

export interface RoutineDay {
  id: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  code: string;
  name: string;
  focus: string;
  estimatedMinutes: number;
  exerciseIds: string[];
  warmupNotes: string[];
  cooldownNotes: string[];
  isRestDay?: boolean;
}

export interface WorkoutSession {
  id: string;
  routineDayId: string;
  routineDayName: string;
  dateIso: string;
  startedAt: number;
  finishedAt: number | null;
  durationSec: number;
  energyLevel: 1 | 2 | 3 | 4 | 5 | null;
  postureTags: string[];
  notes: string;
  status: 'in_progress' | 'completed' | 'abandoned';
}

export interface SetLog {
  id: string;
  sessionId: string;
  exerciseId: string;
  exerciseName: string;
  setNumber: number;
  type: ExerciseType;
  isUnilateral: boolean;
  value: number | null;
  leftValue: number | null;
  rightValue: number | null;
  loadLabel: string;
  loadKg: number | null;
  rir: number | null;
  restSecTarget: number;
  restSecActual: number | null;
  note?: string;
  completedAt: number;
}

export interface DatabaseBackup {
  schemaVersion: number;
  app: 'kinetic-log';
  exportedAt: string;
  data: {
    exercises: Exercise[];
    routineDays: RoutineDay[];
    loadPresets: LoadPreset[];
    sessions: WorkoutSession[];
    setLogs: SetLog[];
  };
}
