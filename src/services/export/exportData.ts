import { calculateUnilateralGap, evaluateProgression } from '@/domain/metrics';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';

export type ExportRange = 'week' | '4weeks' | 'all';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const CSV_HEADER =
  'fecha,dia_rutina,duracion_min,energia_1_5,etiquetas_postura,ejercicio,serie,tipo,unilateral,valor,valor_izq,valor_der,brecha_pct,lado_debil,carga,carga_kg,rir,descanso_obj_s,descanso_real_s,nota_serie,nota_sesion';

/**
 * Filtra sesiones completadas según el rango temporal solicitado y las ordena
 * de más reciente a más antigua (`startedAt` descendente).
 */
export function filterSessionsByRange(
  sessions: WorkoutSession[],
  range: ExportRange,
  referenceDate: Date = new Date(),
): WorkoutSession[] {
  const completed = sessions.filter((session) => session.status === 'completed');

  const filtered =
    range === 'all'
      ? completed
      : completed.filter((session) => {
          const days = range === 'week' ? 7 : 28;
          const cutoffMs = referenceDate.getTime() - days * MS_PER_DAY;
          return session.startedAt >= cutoffMs;
        });

  return [...filtered].sort((a, b) => b.startedAt - a.startedAt);
}

function escapeCsvField(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Genera un reporte CSV válido (RFC 4180) con BOM UTF-8 (\uFEFF).
 */
export function generateCsvReport(
  sessions: WorkoutSession[],
  setLogs: SetLog[],
): string {
  const orderedSessions = [...sessions]
    .filter((session) => session.status === 'completed')
    .sort((a, b) => b.startedAt - a.startedAt);

  const logsBySession = new Map<string, SetLog[]>();
  for (const log of setLogs) {
    const group = logsBySession.get(log.sessionId);
    if (group) {
      group.push(log);
    } else {
      logsBySession.set(log.sessionId, [log]);
    }
  }

  const rows: string[] = [CSV_HEADER];

  for (const session of orderedSessions) {
    const sessionLogs = [...(logsBySession.get(session.id) ?? [])].sort(
      (a, b) => a.completedAt - b.completedAt || a.setNumber - b.setNumber,
    );

    const durationMin = Number((session.durationSec / 60).toFixed(1));
    const postureTagsText = session.postureTags.join('; ');

    for (const log of sessionLogs) {
      const hasUnilateralValues =
        log.isUnilateral && log.leftValue !== null && log.rightValue !== null;
      const gap = hasUnilateralValues
        ? calculateUnilateralGap(log.leftValue!, log.rightValue!)
        : null;

      const columns = [
        escapeCsvField(session.dateIso),
        escapeCsvField(session.routineDayName),
        escapeCsvField(durationMin),
        escapeCsvField(session.energyLevel),
        escapeCsvField(postureTagsText),
        escapeCsvField(log.exerciseName),
        escapeCsvField(log.setNumber),
        escapeCsvField(log.type),
        escapeCsvField(log.isUnilateral ? 'si' : 'no'),
        escapeCsvField(log.value),
        escapeCsvField(log.leftValue),
        escapeCsvField(log.rightValue),
        escapeCsvField(gap ? gap.gapPercent : null),
        escapeCsvField(gap ? gap.weakerSide : null),
        escapeCsvField(log.loadLabel),
        escapeCsvField(log.loadKg),
        escapeCsvField(log.rir),
        escapeCsvField(log.restSecTarget),
        escapeCsvField(log.restSecActual),
        escapeCsvField(log.note ?? ''),
        escapeCsvField(session.notes),
      ];

      rows.push(columns.join(','));
    }
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function formatSetResultForMarkdown(log: SetLog): string {
  if (log.isUnilateral) {
    return `Izq ${log.leftValue ?? 0} / Der ${log.rightValue ?? 0} reps`;
  }
  if (log.type === 'time') {
    return `${log.value ?? 0}s`;
  }
  if (log.type === 'interval') {
    return `${log.value ?? 0} rondas`;
  }
  if (log.type === 'checklist') {
    return `${log.value ?? 0} ítems`;
  }
  return `${log.value ?? 0} reps`;
}

function formatSpanishSide(side: 'left' | 'right' | 'balanced'): string {
  if (side === 'left') return 'izquierdo';
  if (side === 'right') return 'derecho';
  return 'equilibrado';
}

/**
 * Genera un informe Markdown estructurado en español optimizado para análisis con Gemini.
 */
export function generateMarkdownReport(params: {
  sessions: WorkoutSession[];
  setLogs: SetLog[];
  exercises: Exercise[];
  rangeLabel: string;
}): string {
  const orderedSessions = [...params.sessions]
    .filter((session) => session.status === 'completed')
    .sort((a, b) => b.startedAt - a.startedAt);

  const sessionIdSet = new Set(orderedSessions.map((session) => session.id));
  const includedLogs = params.setLogs.filter((log) =>
    sessionIdSet.has(log.sessionId),
  );

  const totalDurationSec = orderedSessions.reduce(
    (acc, session) => acc + session.durationSec,
    0,
  );
  const totalMinutes = Math.round(totalDurationSec / 60);

  const energyValues = orderedSessions
    .map((session) => session.energyLevel)
    .filter((val): val is 1 | 2 | 3 | 4 | 5 => val !== null);
  const avgEnergy =
    energyValues.length > 0
      ? `${(energyValues.reduce((acc, v) => acc + v, 0) / energyValues.length).toFixed(1)} / 5`
      : 'Sin registros';

  const tagCounts = new Map<string, number>();
  for (const session of orderedSessions) {
    for (const tag of session.postureTags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  const dateSpan =
    orderedSessions.length > 0
      ? `${orderedSessions.at(-1)!.dateIso} a ${orderedSessions[0]!.dateIso}`
      : 'Sin sesiones en el periodo';

  const lines: string[] = [
    '# Kinetic Log — Informe de Entrenamiento para Análisis IA',
    '',
    '## 1. Resumen Ejecutivo',
    `- **Corte seleccionado:** ${params.rangeLabel} (${dateSpan})`,
    `- **Sesiones completadas:** ${orderedSessions.length}`,
    `- **Tiempo total entrenado:** ${totalMinutes} min`,
    `- **Series totales registradas:** ${includedLogs.length}`,
    `- **Energía promedio percibida:** ${avgEnergy}`,
  ];

  if (tagCounts.size === 0) {
    lines.push('- **Etiquetas de postura y sensaciones:** Ninguna registrada');
  } else {
    const sortedTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]);
    lines.push('- **Etiquetas de postura y sensaciones:**');
    for (const [tag, count] of sortedTags) {
      lines.push(`  - ${tag}: ${count}`);
    }
  }

  // 2. Señales de Progresión y Simetría
  lines.push('', '## 2. Señales de Progresión y Simetría');

  const exerciseById = new Map(params.exercises.map((ex) => [ex.id, ex]));
  const sessionOrderMap = new Map(
    orderedSessions.map((session, idx) => [session.id, idx]),
  );

  // Última sesión por ejercicio dentro del rango
  const latestSessionForExercise = new Map<string, string>();
  for (const log of includedLogs) {
    const currentBestSessionId = latestSessionForExercise.get(log.exerciseId);
    if (!currentBestSessionId) {
      latestSessionForExercise.set(log.exerciseId, log.sessionId);
      continue;
    }
    const currentRank =
      sessionOrderMap.get(currentBestSessionId) ?? Number.MAX_SAFE_INTEGER;
    const candidateRank =
      sessionOrderMap.get(log.sessionId) ?? Number.MAX_SAFE_INTEGER;
    if (candidateRank < currentRank) {
      latestSessionForExercise.set(log.exerciseId, log.sessionId);
    }
  }

  const readyToProgressLines: string[] = [];
  for (const [exerciseId, latestSessionId] of latestSessionForExercise.entries()) {
    const exercise = exerciseById.get(exerciseId);
    if (!exercise) {
      continue;
    }

    const latestSets = includedLogs
      .filter(
        (log) =>
          log.exerciseId === exerciseId && log.sessionId === latestSessionId,
      )
      .sort((a, b) => a.setNumber - b.setNumber);

    const evaluation = evaluateProgression(latestSets, exercise);
    if (evaluation.readyToProgress) {
      const sampleLoad = latestSets[0]?.loadLabel ?? 'Peso corporal';
      readyToProgressLines.push(
        `- **${exercise.name}** (${sampleLoad}): Listo para subir carga/exigencia — ${evaluation.reason}`,
      );
    }
  }

  lines.push('### Sobrecarga progresiva (Listos para subir carga/exigencia)');
  if (readyToProgressLines.length === 0) {
    lines.push(
      '- Ningún ejercicio alcanzó todavía el tope en todas las series con el RIR objetivo en su última sesión.',
    );
  } else {
    lines.push(...readyToProgressLines);
  }

  // Asimetrías unilaterales >= 10%
  const asymmetryLines: string[] = [];
  const worstGapByExercise = new Map<
    string,
    {
      exerciseName: string;
      gapPercent: number;
      weakerSide: 'left' | 'right';
      leftValue: number;
      rightValue: number;
    }
  >();

  for (const log of includedLogs) {
    if (
      !log.isUnilateral ||
      log.leftValue === null ||
      log.rightValue === null
    ) {
      continue;
    }

    const gap = calculateUnilateralGap(log.leftValue, log.rightValue);
    if (gap.gapPercent >= 10 && gap.weakerSide !== 'balanced') {
      const existing = worstGapByExercise.get(log.exerciseId);
      if (!existing || gap.gapPercent > existing.gapPercent) {
        worstGapByExercise.set(log.exerciseId, {
          exerciseName: log.exerciseName,
          gapPercent: gap.gapPercent,
          weakerSide: gap.weakerSide,
          leftValue: log.leftValue,
          rightValue: log.rightValue,
        });
      }
    }
  }

  for (const item of worstGapByExercise.values()) {
    asymmetryLines.push(
      `- **${item.exerciseName}**: brecha del **${item.gapPercent}%** (Izq ${item.leftValue} vs Der ${item.rightValue}) — lado rezagado: **${formatSpanishSide(item.weakerSide)}**.`,
    );
  }

  lines.push('', '### Alertas de simetría unilateral (brecha >= 10 %)');
  if (asymmetryLines.length === 0) {
    lines.push('- Sin asimetrías unilaterales relevantes (>= 10 %) en este periodo.');
  } else {
    lines.push(...asymmetryLines);
  }

  // 3. Detalle por Sesión
  lines.push('', '## 3. Detalle por Sesión');

  if (orderedSessions.length === 0) {
    lines.push('_No hay sesiones completadas en el rango seleccionado._');
    return lines.join('\n');
  }

  const logsBySession = new Map<string, SetLog[]>();
  for (const log of includedLogs) {
    const list = logsBySession.get(log.sessionId);
    if (list) {
      list.push(log);
    } else {
      logsBySession.set(log.sessionId, [log]);
    }
  }

  for (const session of orderedSessions) {
    const durationMin = Math.max(1, Math.round(session.durationSec / 60));
    const energyLabel =
      session.energyLevel !== null ? `${session.energyLevel}/5` : 'Sin dato';
    const postureLabel =
      session.postureTags.length > 0
        ? session.postureTags.join(', ')
        : 'Sin etiquetas';

    lines.push(
      '',
      `### ${session.dateIso} — ${session.routineDayName}`,
      `- **Duración:** ${durationMin} min | **Energía:** ${energyLabel} | **Postura:** ${postureLabel}`,
    );

    if (session.notes.trim().length > 0) {
      lines.push(`- **Nota de sesión:** ${session.notes.trim()}`);
    }

    const sessionSets = [...(logsBySession.get(session.id) ?? [])].sort(
      (a, b) => a.completedAt - b.completedAt || a.setNumber - b.setNumber,
    );

    if (sessionSets.length === 0) {
      lines.push('', '_Sesión sin series numéricas registradas (descanso activo / movilidad libre)._');
      continue;
    }

    lines.push(
      '',
      '| Ejercicio | Serie | Resultado | Carga | RIR | Descanso real | Nota |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    );

    for (const log of sessionSets) {
      const resultCell = escapeMarkdownCell(formatSetResultForMarkdown(log));
      const loadCell = escapeMarkdownCell(log.loadLabel || 'Peso corporal');
      const rirCell = log.rir !== null ? String(log.rir) : '-';
      const restCell =
        log.restSecActual !== null ? `${log.restSecActual}s` : '-';
      const noteCell = log.note ? escapeMarkdownCell(log.note) : '-';

      lines.push(
        `| ${escapeMarkdownCell(log.exerciseName)} | ${log.setNumber} | ${resultCell} | ${loadCell} | ${rirCell} | ${restCell} | ${noteCell} |`,
      );
    }
  }

  return lines.join('\n');
}
