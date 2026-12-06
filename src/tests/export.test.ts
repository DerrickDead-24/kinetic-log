import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '@/db/seedData';
import type { SetLog, WorkoutSession } from '@/domain/types';
import {
  CSV_HEADER,
  filterSessionsByRange,
  generateCsvReport,
  generateMarkdownReport,
} from '@/services/export/exportData';

const REF_DATE = new Date('2026-12-05T18:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function buildSampleSessions(): WorkoutSession[] {
  return [
    {
      id: 'sess-recent',
      routineDayId: 'day-1-push-a',
      routineDayName: 'Empuje A',
      dateIso: '2026-12-04',
      startedAt: REF_DATE.getTime() - 1 * DAY_MS,
      finishedAt: REF_DATE.getTime() - 1 * DAY_MS + 3300_000,
      durationSec: 3300,
      energyLevel: 4,
      postureTags: ['Postura sólida', 'Tensión cuello'],
      notes: 'Sesión muy firme, "buen" bombeo',
      status: 'completed',
    },
    {
      id: 'sess-3weeks',
      routineDayId: 'day-2-pull-a',
      routineDayName: 'Tirón y Agarre A (Supino)',
      dateIso: '2026-11-20',
      startedAt: REF_DATE.getTime() - 15 * DAY_MS,
      finishedAt: REF_DATE.getTime() - 15 * DAY_MS + 3600_000,
      durationSec: 3600,
      energyLevel: 5,
      postureTags: ['Postura sólida'],
      notes: 'Dominadas fluidas',
      status: 'completed',
    },
    {
      id: 'sess-old',
      routineDayId: 'day-1-push-a',
      routineDayName: 'Empuje A',
      dateIso: '2026-10-01',
      startedAt: REF_DATE.getTime() - 65 * DAY_MS,
      finishedAt: REF_DATE.getTime() - 65 * DAY_MS + 3000_000,
      durationSec: 3000,
      energyLevel: 3,
      postureTags: [],
      notes: '',
      status: 'completed',
    },
    {
      id: 'sess-abandoned',
      routineDayId: 'day-4-push-b',
      routineDayName: 'Empuje B',
      dateIso: '2026-12-05',
      startedAt: REF_DATE.getTime() - 1000,
      finishedAt: REF_DATE.getTime(),
      durationSec: 600,
      energyLevel: null,
      postureTags: [],
      notes: '',
      status: 'abandoned',
    },
  ];
}

function buildSampleSetLogs(): SetLog[] {
  return [
    // 4 series al tope (16 reps, RIR 2) en Flexiones de pecho -> listo para progresar
    ...[1, 2, 3, 4].map(
      (setNumber): SetLog => ({
        id: `set-push-${setNumber}`,
        sessionId: 'sess-recent',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber,
        type: 'reps',
        isUnilateral: false,
        value: 16,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 90,
        note: setNumber === 1 ? 'Cadencia 2-0-1, control "total"' : undefined,
        completedAt: REF_DATE.getTime() - 1 * DAY_MS + setNumber * 100_000,
      }),
    ),
    // Serie unilateral con asimetría >= 10% (Izq 12 vs Der 16 -> 25% brecha izquierda)
    {
      id: 'set-lat-1',
      sessionId: 'sess-recent',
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
      restSecActual: 76,
      completedAt: REF_DATE.getTime() - 1 * DAY_MS + 600_000,
    },
  ];
}

describe('Servicios puros de exportación (CSV y Markdown IA)', () => {
  it('filtra sesiones completadas por rango week, 4weeks y all ordenadas descendentemente', () => {
    const sessions = buildSampleSessions();

    const week = filterSessionsByRange(sessions, 'week', REF_DATE);
    expect(week.map((s) => s.id)).toEqual(['sess-recent']);

    const fourWeeks = filterSessionsByRange(sessions, '4weeks', REF_DATE);
    expect(fourWeeks.map((s) => s.id)).toEqual(['sess-recent', 'sess-3weeks']);

    const all = filterSessionsByRange(sessions, 'all', REF_DATE);
    expect(all.map((s) => s.id)).toEqual([
      'sess-recent',
      'sess-3weeks',
      'sess-old',
    ]);
  });

  it('genera CSV válido RFC 4180 con BOM UTF-8, columnas exactas, escapado de comas/comillas y brecha unilateral', () => {
    const sessions = filterSessionsByRange(buildSampleSessions(), 'week', REF_DATE);
    const logs = buildSampleSetLogs();

    const csv = generateCsvReport(sessions, logs);

    // Inicia con BOM UTF-8
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines).toHaveLength(6); // cabecera + 5 series

    // Escapado RFC 4180 de comas y comillas dobles en nota_serie y nota_sesion
    expect(lines[1]).toContain('"Cadencia 2-0-1, control ""total"""');
    expect(lines[1]).toContain('"Sesión muy firme, ""buen"" bombeo"');

    // Fila unilateral con Izq=12, Der=16, brecha_pct=25, lado_debil=left
    const unilateralLine = lines[5]!;
    expect(unilateralLine).toContain(
      'Elevaciones laterales,1,reps,si,,12,16,25,left,Mancuerna 4 kg,4,2,75,76',
    );
  });

  it('genera reporte Markdown estructurado con resumen ejecutivo, progresión lista, asimetría >=10% y tabla', () => {
    const sessions = filterSessionsByRange(
      buildSampleSessions(),
      '4weeks',
      REF_DATE,
    );
    const logs = buildSampleSetLogs();

    const markdown = generateMarkdownReport({
      sessions,
      setLogs: logs,
      exercises: SEED_EXERCISES,
      rangeLabel: 'Últimas 4 semanas',
    });

    // 1. Resumen ejecutivo y conteo de etiquetas
    expect(markdown).toContain('## 1. Resumen Ejecutivo');
    expect(markdown).toContain('- **Sesiones completadas:** 2');
    expect(markdown).toContain('- **Energía promedio percibida:** 4.5 / 5');
    expect(markdown).toContain('Postura sólida: 2');
    expect(markdown).toContain('Tensión cuello: 1');

    // 2. Señales de progresión y asimetría >= 10%
    expect(markdown).toContain('**Flexiones de pecho** (Peso corporal): Listo para subir carga/exigencia');
    expect(markdown).toContain(
      '**Elevaciones laterales**: brecha del **25%** (Izq 12 vs Der 16) — lado rezagado: **izquierdo**',
    );

    // 3. Tabla Markdown de detalle por sesión
    expect(markdown).toContain(
      '| Ejercicio | Serie | Resultado | Carga | RIR | Descanso real | Nota |',
    );
    expect(markdown).toContain('| Elevaciones laterales | 1 | Izq 12 / Der 16 reps | Mancuerna 4 kg | 2 | 76s | - |');
  });
});
