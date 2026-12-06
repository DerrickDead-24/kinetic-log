import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import { HistoryView } from '@/features/history/HistoryView';
import { RoutinesView } from '@/features/routines/RoutinesView';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-hr-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  while (createdDatabases.length > 0) {
    const dbInstance = createdDatabases.pop();
    if (dbInstance) {
      await dbInstance.delete();
    }
  }
});

describe('HistoryView y ExportPanel', () => {
  it('muestra estado vacío inicialmente y luego renderiza sesiones completadas con series unilaterales y permite eliminarlas', async () => {
    const testDb = createIsolatedDb('history-crud');

    const { unmount } = render(<HistoryView database={testDb} />);
    expect(
      await screen.findByText('Aún no hay entrenamientos completados'),
    ).toBeInTheDocument();
    unmount();

    // Insertar sesión completada con serie unilateral y etiquetas posturales
    const now = Date.now();
    await testDb.sessions.put({
      id: 'sess-hist-1',
      routineDayId: 'day-1-push-a',
      routineDayName: 'Empuje A',
      dateIso: '2026-12-05',
      startedAt: now - 3600_000,
      finishedAt: now,
      durationSec: 3420,
      energyLevel: 4,
      postureTags: ['Postura sólida', 'Hombro cargado'],
      notes: 'Buen control escapular',
      status: 'completed',
    });

    await testDb.setLogs.put({
      id: 'set-hist-1',
      sessionId: 'sess-hist-1',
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
      completedAt: now - 1800_000,
    });

    render(<HistoryView database={testDb} />);

    expect(await screen.findByText('Empuje A')).toBeInTheDocument();
    expect(screen.getByText('Energía 4/5')).toBeInTheDocument();
    expect(screen.getByText('Postura sólida')).toBeInTheDocument();
    expect(screen.getByText('Hombro cargado')).toBeInTheDocument();
    expect(screen.getByText(/Izq 13 \/ Der 16 reps/i)).toBeInTheDocument();
    expect(screen.getByText(/Brecha 3/i)).toBeInTheDocument();

    // Eliminación protegida en 2 pasos
    fireEvent.click(screen.getByRole('button', { name: /eliminar sesión/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /confirmar eliminación/i }),
    );

    expect(
      await screen.findByText('Aún no hay entrenamientos completados'),
    ).toBeInTheDocument();
    expect(await testDb.sessions.count()).toBe(0);
    expect(await testDb.setLogs.count()).toBe(0);
  });

  it('permite cambiar el rango del ExportPanel y ejecutar copia/descarga de reportes sin errores', async () => {
    const testDb = createIsolatedDb('export-panel');
    await ensureSeeded(testDb);

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText: writeTextMock },
    });
    const createObjectUrlMock = vi.fn(() => 'blob:kinetic-test');
    const revokeObjectUrlMock = vi.fn();
    Object.assign(URL, {
      createObjectURL: createObjectUrlMock,
      revokeObjectURL: revokeObjectUrlMock,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    render(<HistoryView database={testDb} />);
    await screen.findByText('Informes Gemini & CSV');

    // Cambiar de rango a Todo el historial y Últimos 7 días
    fireEvent.click(screen.getByRole('button', { name: 'Todo el historial' }));
    expect(
      screen.getByRole('button', { name: 'Todo el historial' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    expect(
      screen.getByRole('button', { name: 'Últimos 7 días' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Copiar Markdown -> muestra confirmación visual "Copiado"
    fireEvent.click(screen.getByRole('button', { name: /copiar markdown/i }));
    expect(await screen.findByText('Copiado')).toBeInTheDocument();
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock.mock.calls[0]?.[0]).toContain(
      '# Kinetic Log — Informe de Entrenamiento para Análisis IA',
    );

    // Descargar Markdown y CSV
    fireEvent.click(
      screen.getByRole('button', { name: /descargar markdown para ia/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: /descargar csv/i }));
    expect(createObjectUrlMock).toHaveBeenCalledTimes(2);
    expect(anchorClickSpy).toHaveBeenCalledTimes(2);
  });
});

describe('RoutinesView — Editor CRUD modular sobre Dexie', () => {
  it('permite editar descanso de un ejercicio, reordenar dentro del día y crear un nuevo preset casero', async () => {
    const testDb = createIsolatedDb('routines-crud');
    render(<RoutinesView database={testDb} />);

    // El primer día (Empuje A) se muestra expandido por defecto con Flexiones de pecho primero
    expect(await screen.findByText('Empuje A')).toBeInTheDocument();
    expect(screen.getByText('Flexiones de pecho')).toBeInTheDocument();

    // 1. Editar descanso de Flexiones de pecho de 90s a 105s
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar Flexiones de pecho' }),
    );

    const editDialog = await screen.findByRole('dialog');
    const restInput = within(editDialog).getByLabelText(/descanso \(s\)/i);
    fireEvent.change(restInput, { target: { value: '105' } });
    fireEvent.click(
      within(editDialog).getByRole('button', { name: /guardar ejercicio/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Descanso 105s')).toBeInTheDocument();
    const updatedPushups = await testDb.exercises.get('ex-pushups');
    expect(updatedPushups?.restSec).toBe(105);

    // 2. Reordenar: bajar Flexiones de pecho una posición dentro de Empuje A
    fireEvent.click(
      screen.getByRole('button', { name: 'Bajar Flexiones de pecho' }),
    );

    await waitFor(async () => {
      const updatedDay = await testDb.routineDays.get('day-1-push-a');
      expect(updatedDay?.exerciseIds.slice(0, 2)).toEqual([
        'ex-decline-pushups',
        'ex-pushups',
      ]);
    });

    // 3. Abrir LoadPresetsModal y crear un nuevo preset casero
    fireEvent.click(screen.getByRole('button', { name: /equipo \/ cargas/i }));
    const presetsDialog = await screen.findByRole('dialog');

    fireEvent.change(
      within(presetsDialog).getByLabelText(/etiqueta del nuevo preset/i),
      { target: { value: 'Mochila 10 kg (libros)' } },
    );
    fireEvent.change(
      within(presetsDialog).getByLabelText(/peso en kilogramos del preset/i),
      { target: { value: '10' } },
    );
    fireEvent.click(
      within(presetsDialog).getByRole('button', {
        name: /crear preset de carga/i,
      }),
    );

    expect(
      await within(presetsDialog).findByText('Mochila 10 kg (libros)'),
    ).toBeInTheDocument();

    const allPresets = await testDb.loadPresets.toArray();
    expect(allPresets).toHaveLength(13);
    expect(
      allPresets.some(
        (preset) =>
          preset.label === 'Mochila 10 kg (libros)' && preset.totalKg === 10,
      ),
    ).toBe(true);
  });
});
