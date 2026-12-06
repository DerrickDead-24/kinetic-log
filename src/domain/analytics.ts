import { calculateUnilateralGap } from '@/domain/metrics';
import type { SetLog, WorkoutSession } from '@/domain/types';

export type AnalyticsTimeWindow = '4weeks' | '8weeks' | 'all';

export interface OverviewKpis {
  totalSessions: number;
  sessionsLast7Days: number;
  totalSets: number;
  totalMinutes: number;
  avgEnergy: number | null;
  currentWeekAdherencePct: number;
}

export interface WeeklyVolumePoint {
  weekKey: string;
  weekLabel: string;
  sessions: number;
  totalSets: number;
  durationMin: number;
}

export interface ExerciseProgressionPoint {
  dateIso: string;
  dateLabel: string;
  bestValue: number;
  avgValue: number;
  maxLoadKg: number | null;
  avgRir: number | null;
  totalSets: number;
}

export interface UnilateralSymmetryPoint {
  dateIso: string;
  dateLabel: string;
  leftAvg: number;
  rightAvg: number;
  gapPercent: number;
  weakerSide: 'left' | 'right' | 'balanced';
}

export interface PostureTagSummaryItem {
  tag: string;
  count: number;
  pct: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WEEKLY_TARGET_SESSIONS = 6;
const SHORT_MONTHS_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

function toLocalNoon(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12,
    0,
    0,
    0,
  );
}

function parseDateIsoToLocalNoon(dateIso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) {
    return toLocalNoon(new Date(dateIso));
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function formatDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatShortDateLabel(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS_ES[date.getMonth()] ?? '';
  return `${day} ${month}`;
}

function getMondayOfWeek(date: Date): Date {
  const noon = toLocalNoon(date);
  const dayOfWeek = noon.getDay(); // 0 = Dom, 1 = Lun ... 6 = Sab
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return new Date(
    noon.getFullYear(),
    noon.getMonth(),
    noon.getDate() + diffToMonday,
    12,
    0,
    0,
    0,
  );
}

function getSessionWeekKey(session: WorkoutSession): string {
  const sessionDate = parseDateIsoToLocalNoon(session.dateIso);
  return formatDateIso(getMondayOfWeek(sessionDate));
}

export function filterCompletedSessionsByWindow(
  sessions: WorkoutSession[],
  window: AnalyticsTimeWindow,
  referenceDate: Date = new Date(),
): WorkoutSession[] {
  const completed = sessions.filter((s) => s.status === 'completed');
  if (window === 'all') {
    return [...completed].sort((a, b) => a.startedAt - b.startedAt);
  }

  const days = window === '4weeks' ? 28 : 56;
  const cutoffMs = referenceDate.getTime() - days * MS_PER_DAY;

  return completed
    .filter((session) => session.startedAt >= cutoffMs)
    .sort((a, b) => a.startedAt - b.startedAt);
}

/**
 * Calcula KPIs generales de constancia, volumen y energía.
 */
export function computeOverviewKpis(
  sessions: WorkoutSession[],
  setLogs: SetLog[],
  referenceDate: Date = new Date(),
): OverviewKpis {
  const completed = sessions.filter((session) => session.status === 'completed');
  const completedIds = new Set(completed.map((session) => session.id));

  const cutoff7DaysMs = referenceDate.getTime() - 7 * MS_PER_DAY;
  const sessionsLast7Days = completed.filter(
    (session) => session.startedAt >= cutoff7DaysMs,
  ).length;

  const totalSets = setLogs.filter((log) =>
    completedIds.has(log.sessionId),
  ).length;

  const totalDurationSec = completed.reduce(
    (acc, session) => acc + session.durationSec,
    0,
  );
  const totalMinutes = Math.round(totalDurationSec / 60);

  const energyScores = completed
    .map((session) => session.energyLevel)
    .filter((value): value is 1 | 2 | 3 | 4 | 5 => value !== null);
  const avgEnergy =
    energyScores.length > 0
      ? Number(
          (
            energyScores.reduce((acc, value) => acc + value, 0) /
            energyScores.length
          ).toFixed(1),
        )
      : null;

  const currentWeekKey = formatDateIso(getMondayOfWeek(referenceDate));
  const currentWeekSessions = completed.filter(
    (session) => getSessionWeekKey(session) === currentWeekKey,
  ).length;
  const currentWeekAdherencePct = Math.min(
    100,
    Math.round((currentWeekSessions / WEEKLY_TARGET_SESSIONS) * 100),
  );

  return {
    totalSessions: completed.length,
    sessionsLast7Days,
    totalSets,
    totalMinutes,
    avgEnergy,
    currentWeekAdherencePct,
  };
}

/**
 * Agrupa las últimas `weeksCount` semanas (Lunes a Domingo), rellenando con 0 los huecos.
 */
export function buildWeeklyVolumeSeries(
  sessions: WorkoutSession[],
  setLogs: SetLog[],
  weeksCount: number = 8,
  referenceDate: Date = new Date(),
): WeeklyVolumePoint[] {
  const safeWeeksCount = Math.max(1, Math.floor(weeksCount));
  const currentMonday = getMondayOfWeek(referenceDate);

  const buckets = new Map<
    string,
    {
      weekKey: string;
      weekLabel: string;
      sessions: number;
      totalSets: number;
      totalDurationSec: number;
    }
  >();

  for (let offset = safeWeeksCount - 1; offset >= 0; offset -= 1) {
    const monday = new Date(
      currentMonday.getFullYear(),
      currentMonday.getMonth(),
      currentMonday.getDate() - offset * 7,
      12,
      0,
      0,
      0,
    );
    const weekKey = formatDateIso(monday);
    buckets.set(weekKey, {
      weekKey,
      weekLabel: formatShortDateLabel(monday),
      sessions: 0,
      totalSets: 0,
      totalDurationSec: 0,
    });
  }

  const setsCountBySession = new Map<string, number>();
  for (const log of setLogs) {
    setsCountBySession.set(
      log.sessionId,
      (setsCountBySession.get(log.sessionId) ?? 0) + 1,
    );
  }

  for (const session of sessions) {
    if (session.status !== 'completed') {
      continue;
    }
    const weekKey = getSessionWeekKey(session);
    const bucket = buckets.get(weekKey);
    if (!bucket) {
      continue;
    }

    bucket.sessions += 1;
    bucket.totalSets += setsCountBySession.get(session.id) ?? 0;
    bucket.totalDurationSec += session.durationSec;
  }

  return [...buckets.values()].map((bucket) => ({
    weekKey: bucket.weekKey,
    weekLabel: bucket.weekLabel,
    sessions: bucket.sessions,
    totalSets: bucket.totalSets,
    durationMin: Math.round(bucket.totalDurationSec / 60),
  }));
}

/**
 * Construye la serie cronológica de progresión de un ejercicio por sesión completada.
 */
export function buildExerciseProgressionSeries(
  exerciseId: string,
  sessions: WorkoutSession[],
  setLogs: SetLog[],
): ExerciseProgressionPoint[] {
  const completedSessions = sessions
    .filter((session) => session.status === 'completed')
    .sort((a, b) => a.startedAt - b.startedAt);

  const logsBySession = new Map<string, SetLog[]>();
  for (const log of setLogs) {
    if (log.exerciseId !== exerciseId) {
      continue;
    }
    const list = logsBySession.get(log.sessionId);
    if (list) {
      list.push(log);
    } else {
      logsBySession.set(log.sessionId, [log]);
    }
  }

  const points: ExerciseProgressionPoint[] = [];

  for (const session of completedSessions) {
    const sessionLogs = logsBySession.get(session.id);
    if (!sessionLogs || sessionLogs.length === 0) {
      continue;
    }

    const bestCandidates: number[] = [];
    const avgCandidates: number[] = [];
    const loadKgValues: number[] = [];
    const rirValues: number[] = [];

    for (const log of sessionLogs) {
      if (
        log.isUnilateral &&
        log.leftValue !== null &&
        log.rightValue !== null
      ) {
        bestCandidates.push(Math.min(log.leftValue, log.rightValue));
        avgCandidates.push((log.leftValue + log.rightValue) / 2);
      } else if (log.value !== null) {
        bestCandidates.push(log.value);
        avgCandidates.push(log.value);
      }

      if (log.loadKg !== null) {
        loadKgValues.push(log.loadKg);
      }
      if (log.rir !== null) {
        rirValues.push(log.rir);
      }
    }

    if (bestCandidates.length === 0) {
      continue;
    }

    const bestValue = Number(Math.max(...bestCandidates).toFixed(1));
    const avgValue = Number(
      (
        avgCandidates.reduce((acc, v) => acc + v, 0) / avgCandidates.length
      ).toFixed(1),
    );
    const maxLoadKg =
      loadKgValues.length > 0 ? Math.max(...loadKgValues) : null;
    const avgRir =
      rirValues.length > 0
        ? Number(
            (
              rirValues.reduce((acc, v) => acc + v, 0) / rirValues.length
            ).toFixed(1),
          )
        : null;

    points.push({
      dateIso: session.dateIso,
      dateLabel: formatShortDateLabel(parseDateIsoToLocalNoon(session.dateIso)),
      bestValue,
      avgValue,
      maxLoadKg,
      avgRir,
      totalSets: sessionLogs.length,
    });
  }

  return points;
}

/**
 * Construye la evolución cronológica de simetría Izquierdo vs Derecho para ejercicios unilaterales.
 */
export function buildUnilateralSymmetrySeries(
  exerciseId: string,
  sessions: WorkoutSession[],
  setLogs: SetLog[],
): UnilateralSymmetryPoint[] {
  const completedSessions = sessions
    .filter((session) => session.status === 'completed')
    .sort((a, b) => a.startedAt - b.startedAt);

  const logsBySession = new Map<string, SetLog[]>();
  for (const log of setLogs) {
    if (
      log.exerciseId !== exerciseId ||
      !log.isUnilateral ||
      log.leftValue === null ||
      log.rightValue === null
    ) {
      continue;
    }
    const list = logsBySession.get(log.sessionId);
    if (list) {
      list.push(log);
    } else {
      logsBySession.set(log.sessionId, [log]);
    }
  }

  const points: UnilateralSymmetryPoint[] = [];

  for (const session of completedSessions) {
    const sessionLogs = logsBySession.get(session.id);
    if (!sessionLogs || sessionLogs.length === 0) {
      continue;
    }

    const leftSum = sessionLogs.reduce((acc, l) => acc + (l.leftValue ?? 0), 0);
    const rightSum = sessionLogs.reduce(
      (acc, l) => acc + (l.rightValue ?? 0),
      0,
    );
    const leftAvg = Number((leftSum / sessionLogs.length).toFixed(1));
    const rightAvg = Number((rightSum / sessionLogs.length).toFixed(1));

    const gap = calculateUnilateralGap(leftAvg, rightAvg);

    points.push({
      dateIso: session.dateIso,
      dateLabel: formatShortDateLabel(parseDateIsoToLocalNoon(session.dateIso)),
      leftAvg,
      rightAvg,
      gapPercent: gap.gapPercent,
      weakerSide: gap.weakerSide,
    });
  }

  return points;
}

/**
 * Resume la frecuencia y porcentaje de cada etiqueta de postura / molestia en sesiones completadas.
 */
export function buildPostureTagSummary(
  sessions: WorkoutSession[],
): PostureTagSummaryItem[] {
  const completed = sessions.filter((session) => session.status === 'completed');
  if (completed.length === 0) {
    return [];
  }

  const counts = new Map<string, number>();
  for (const session of completed) {
    for (const tag of session.postureTags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({
      tag,
      count,
      pct: Math.round((count / completed.length) * 100),
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
