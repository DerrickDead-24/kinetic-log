import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import { AnalyticsView } from '@/features/analytics/AnalyticsView';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-analytics-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

afterEach(async () => {
  cleanup();
  while (createdDatabases.length > 0) {
    const dbInstance = createdDatabases.pop();
    if (dbInstance) {
      await dbInstance.delete();
    }
  }
});

describe('AnalyticsView — Tablero de telemetría con Recharts', () => {
  it('renderiza limpiamente el estado vacío cuando aún no hay sesiones completadas', async () => {
    const testDb = createIsolatedDb('empty');

    render(<AnalyticsView database={testDb} />);

    expect(
      await screen.findByText(
        /completa tu primer entrenamiento para desbloquear gráficas/i,
      ),
    ).toBeInTheDocument();
  });

  it('renderiza KPIs, gráficas multi-semana, simetría y postura y permite cambiar selectores sin errores', async () => {
    const testDb = createIsolatedDb('populated');
    await ensureSeeded(testDb);

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const toIso = (ts: number): string => {
      const d = new Date(ts);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const sess1Start = now - 10 * dayMs;
    const sess2Start = now - 2 * dayMs;

    await testDb.sessions.bulkPut([
      {
        id: 'an-sess-1',
        routineDayId: 'day-1-push-a',
        routineDayName: 'Empuje A',
        dateIso: toIso(sess1Start),
        startedAt: sess1Start,
        finishedAt: sess1Start + 3300_000,
        durationSec: 3300,
        energyLevel: 4,
        postureTags: ['Postura sólida'],
        notes: 'Semana 1',
        status: 'completed',
      },
      {
        id: 'an-sess-2',
        routineDayId: 'day-1-push-a',
        routineDayName: 'Empuje A',
        dateIso: toIso(sess2Start),
        startedAt: sess2Start,
        finishedAt: sess2Start + 3600_000,
        durationSec: 3600,
        energyLevel: 5,
        postureTags: ['Postura sólida', 'Hombro cargado'],
        notes: 'Semana 2',
        status: 'completed',
      },
    ]);

    await testDb.setLogs.bulkPut([
      {
        id: 'an-set-1',
        sessionId: 'an-sess-1',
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
        completedAt: sess1Start + 600_000,
      },
      {
        id: 'an-set-2',
        sessionId: 'an-sess-2',
        exerciseId: 'ex-pushups',
        exerciseName: 'Flexiones de pecho',
        setNumber: 1,
        type: 'reps',
        isUnilateral: false,
        value: 16,
        leftValue: null,
        rightValue: null,
        loadLabel: 'Peso corporal',
        loadKg: 0,
        rir: 2,
        restSecTarget: 90,
        restSecActual: 88,
        completedAt: sess2Start + 600_000,
      },
      {
        id: 'an-set-3',
        sessionId: 'an-sess-2',
        exerciseId: 'ex-lateral-raises',
        exerciseName: 'Elevaciones laterales',
        setNumber: 1,
        type: 'reps',
        isUnilateral: true,
        value: null,
        leftValue: 13,
        rightValue: 16,
        loadLabel: 'Mancuerna 4 kg',
        loadKg: 4,
        rir: 2,
        restSecTarget: 75,
        restSecActual: 75,
        completedAt: sess2Start + 1200_000,
      },
    ]);

    render(<AnalyticsView database={testDb} />);

    // Verificar bloques principales del dashboard
    expect(
      await screen.findByText('Series totales por semana'),
    ).toBeInTheDocument();
    expect(screen.getByText('Progresión por ejercicio y RIR')).toBeInTheDocument();
    expect(screen.getByText('Izquierdo vs. Derecho')).toBeInTheDocument();
    expect(screen.getByText('Postura sólida')).toBeInTheDocument();
    expect(screen.getByText('Hombro cargado')).toBeInTheDocument();

    // Alerta unilateral en Elevaciones laterales (13 vs 16 = 18.8% brecha izquierda)
    expect(screen.getByText(/18\.8%/)).toBeInTheDocument();
    expect(screen.getByText(/lado rezagado:/i)).toHaveTextContent(/izquierdo/i);

    // Cambiar ejercicio en selector de progresión
    const progressionSelect = screen.getByLabelText(
      /seleccionar ejercicio para progresión/i,
    );
    fireEvent.change(progressionSelect, {
      target: { value: 'ex-pushups' },
    });
    expect(progressionSelect).toHaveValue('ex-pushups');

    // Cambiar ventana temporal a "Últimas 4 semanas" y "Todo"
    fireEvent.click(screen.getByRole('button', { name: 'Últimas 4 semanas' }));
    expect(
      screen.getByRole('button', { name: 'Últimas 4 semanas' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Todo' }));
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
