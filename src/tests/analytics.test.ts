import { describe, expect, it } from 'vitest';
import {
  buildExerciseProgressionSeries,
  buildPostureTagSummary,
  buildUnilateralSymmetrySeries,
  buildWeeklyVolumeSeries,
  computeOverviewKpis,
} from '@/domain/analytics';
import type { SetLog, WorkoutSession } from '@/domain/types';

// Sábado 5 de diciembre de 2026 (semana Lun 30 nov - Dom 6 dic)
const REF_DATE = new Date(2026, 11, 5, 14, 0, 0);

function makeSession(
  id: string,
  dateIso: string,
  overrides: Partial<WorkoutSession> = {},
): WorkoutSession {
  const [y, m, d] = dateIso.split('-').map(Number);
  const startedAt = new Date(y!, m! - 1, d!, 10, 0, 0).getTime();
  return {
    id,
    routineDayId: 'day-1-push-a',
    routineDayName: 'Empuje A',
    dateIso,
    startedAt,
    finishedAt: startedAt + 3600_000,
    durationSec: 3600,
    energyLevel: 4,
    postureTags: [],
    notes: '',
    status: 'completed',
    ...overrides,
  };
}

describe('Motor puro de telemetría (src/domain/analytics.ts)', () => {
  it('calcula computeOverviewKpis con datos vacíos y con múltiples sesiones en distintas semanas', () => {
    expect(computeOverviewKpis([], [], REF_DATE)).toEqual({
      totalSessions: 0,
      sessionsLast7Days: 0,
      totalSets: 0,
      totalMinutes: 0,
      avgEnergy: null,
      currentWeekAdherencePct: 0,
    });

    const sessions: WorkoutSession[] = [
      makeSession('s1', '2026-12-01', { durationSec: 3000, energyLevel: 4 }),
      makeSession('s2', '2026-12-03', { durationSec: 3600, energyLevel: 5 }),
      makeSession('s3', '2026-12-05', { durationSec: 2400, energyLevel: 3 }),
      makeSession('s4', '2026-11-18', { durationSec: 3600, energyLevel: 4 }),
      makeSession('s-abandoned', '2026-12-04', {
        status: 'abandoned',
        energyLevel: 1,
      }),
    ];

    const setLogs: SetLog[] = [
      {
        id: 'l1',
        sessionId: 's1',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 14,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[0]!.startedAt + 1000,
      },
      {
        id: 'l2',
        sessionId: 's2',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 15,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[1]!.startedAt + 1000,
      },
      {
        id: 'l-ignored',
        sessionId: 's-abandoned',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 10,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[4]!.startedAt + 1000,
      },
    ];

    const kpis = computeOverviewKpis(sessions, setLogs, REF_DATE);
    expect(kpis).toEqual({
      totalSessions: 4,
      sessionsLast7Days: 3,
      totalSets: 2,
      totalMinutes: 210, // (3000+3600+2400+3600)/60
      avgEnergy: 4,
      currentWeekAdherencePct: 50, // 3 de 6 sesiones en la semana del 30 nov
    });
  });

  it('genera buildWeeklyVolumeSeries con semanas consecutivas y huecos intermedios en 0', () => {
    const sessions: WorkoutSession[] = [
      makeSession('w-now', '2026-12-03', { durationSec: 3600 }), // semana 2026-11-30
      makeSession('w-old', '2026-11-17', { durationSec: 1800 }), // semana 2026-11-16 (hueco en 2026-11-23)
    ];

    const logs: SetLog[] = [
      {
        id: 'set-1',
        sessionId: 'w-now',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 14,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[0]!.startedAt + 1000,
      },
      {
        id: 'set-2',
        sessionId: 'w-now',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 2,
        type: 'reps',
        isUnilateral: false,
        value: 15,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[0]!.startedAt + 2000,
      },
      {
        id: 'set-3',
        sessionId: 'w-old',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 12,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: sessions[1]!.startedAt + 1000,
      },
    ];

    const series = buildWeeklyVolumeSeries(sessions, logs, 4, REF_DATE);
    expect(series).toHaveLength(4);
    expect(series.map((p) => p.weekKey)).toEqual([
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);

    expect(series[0]).toMatchObject({ sessions: 0, totalSets: 0, durationMin: 0 });
    expect(series[1]).toMatchObject({ sessions: 1, totalSets: 1, durationMin: 30 });
    expect(series[2]).toMatchObject({ sessions: 0, totalSets: 0, durationMin: 0 });
    expect(series[3]).toMatchObject({ sessions: 1, totalSets: 2, durationMin: 60 });
  });

  it('construye buildExerciseProgressionSeries para ejercicios bilaterales y unilaterales', () => {
    const s1 = makeSession('s1', '2026-11-28');
    const s2 = makeSession('s2', '2026-12-04');

    const logs: SetLog[] = [
      // Bilateral: Flexiones
      {
        id: 'b1',
        sessionId: 's1',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 12,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Mochila 4 kg',
        loadKg: 4,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: s1.startedAt + 1000,
      },
      {
        id: 'b2',
        sessionId: 's1',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 2,
        type: 'reps',
        isUnilateral: false,
        value: 14,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Mochila 4+2 kg',
        loadKg: 6,
        rir: 1,
        restSecTarget: 90,
        restSecActual: 90,
        completedAt: s1.startedAt + 2000,
      },
      // Unilateral: Elevaciones laterales (min efectivo = 12, promedio = (12+16)/2 = 14)
      {
        id: 'u1',
        sessionId: 's2',
        exerciseId: 'ex-lateral-raises',
        exerciseName: 'Elevaciones laterales',
        setNumber: 1,
        type: 'reps',
        isUnilateral: true,
        value: null,
        leftValue: 12,
        rightValue: 16,
        loadLabel: 'Mancuerna 4 kg',
        loadKg: 4,
        rir: 2,
        restSecTarget: 75,
        restSecActual: 75,
        completedAt: s2.startedAt + 1000,
      },
    ];

    const bilateralPoints = buildExerciseProgressionSeries(
      'ex-pushups',
      [s2, s1],
      logs,
    );
    expect(bilateralPoints).toHaveLength(1);
    expect(bilateralPoints[0]).toMatchObject({
      dateIso: '2026-11-28',
      bestValue: 14,
      avgValue: 13,
      maxLoadKg: 6,
      avgRir: 1.5,
      totalSets: 2,
    });

    const unilateralPoints = buildExerciseProgressionSeries(
      'ex-lateral-raises',
      [s1, s2],
      logs,
    );
    expect(unilateralPoints).toHaveLength(1);
    expect(unilateralPoints[0]).toMatchObject({
      dateIso: '2026-12-04',
      bestValue: 12,
      avgValue: 14,
      maxLoadKg: 4,
      avgRir: 2,
      totalSets: 1,
    });
  });

  it('construye buildUnilateralSymmetrySeries y buildPostureTagSummary correctamente', () => {
    const s1 = makeSession('s1', '2026-11-25', {
      postureTags: ['Postura sólida', 'Hombro cargado'],
    });
    const s2 = makeSession('s2', '2026-12-02', {
      postureTags: ['Postura sólida', 'Pisada equilibrada'],
    });

    const logs: SetLog[] = [
      {
        id: 'sym-1',
        sessionId: 's1',
        exerciseId: 'ex-one-arm-backpack-row',
        exerciseName: 'Remo unilateral con mochila',
        setNumber: 1,
        type: 'reps',
        isUnilateral: true,
        value: null,
        leftValue: 10,
        rightValue: 14,
        loadLabel: 'Mochila completa 12 kg',
        loadKg: 12,
        rir: 2,
        restSecTarget: 75,
        restSecActual: 75,
        completedAt: s1.startedAt + 1000,
      },
      {
        id: 'sym-2',
        sessionId: 's2',
        exerciseId: 'ex-one-arm-backpack-row',
        exerciseName: 'Remo unilateral con mochila',
        setNumber: 1,
        type: 'reps',
        isUnilateral: true,
        value: null,
        leftValue: 14,
        rightValue: 14,
        loadLabel: 'Mochila completa 12 kg',
        loadKg: 12,
        rir: 2,
        restSecTarget: 75,
        restSecActual: 75,
        completedAt: s2.startedAt + 1000,
      },
    ];

    const symmetry = buildUnilateralSymmetrySeries(
      'ex-one-arm-backpack-row',
      [s2, s1],
      logs,
    );

    expect(symmetry).toHaveLength(2);
    expect(symmetry[0]).toMatchObject({
      dateIso: '2026-11-25',
      leftAvg: 10,
      rightAvg: 14,
      gapPercent: 28.6,
      weakerSide: 'left',
    });
    expect(symmetry[1]).toMatchObject({
      dateIso: '2026-12-02',
      leftAvg: 14,
      rightAvg: 14,
      gapPercent: 0,
      weakerSide: 'balanced',
    });

    const postureSummary = buildPostureTagSummary([s1, s2]);
    expect(postureSummary).toEqual([
      { tag: 'Postura sólida', count: 2, pct: 100 },
      { tag: 'Hombro cargado', count: 1, pct: 50 },
      { tag: 'Pisada equilibrada', count: 1, pct: 50 },
    ]);
  });
});
