import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type KineticLogDB } from '@/db/database';
import { ensureSeeded } from '@/db/seed';
import { WorkoutView } from '@/features/workout/WorkoutView';
import { useWorkoutStore } from '@/store/useWorkoutStore';

const createdDatabases: KineticLogDB[] = [];

function createIsolatedDb(suffix: string): KineticLogDB {
  const uniqueName = `kinetic-log-view-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const instance = createDatabase(uniqueName);
  createdDatabases.push(instance);
  return instance;
}

function resetWorkoutState(): void {
  localStorage.clear();
  act(() => {
    useWorkoutStore.setState({
      activeSession: null,
      activeDay: null,
      exercises: [],
      loadPresets: [],
      currentExerciseIndex: 0,
      completedSets: [],
      unilateralDraft: null,
      restTimer: null,
      checklistProgress: {},
      audioEnabled: true,
    });
  });
}

describe('WorkoutView — Runner de entrenamiento en vivo', () => {
  beforeEach(() => {
    resetWorkoutState();
  });

  afterEach(async () => {
    cleanup();
    resetWorkoutState();
    while (createdDatabases.length > 0) {
      const dbInstance = createdDatabases.pop();
      if (dbInstance) {
        await dbInstance.delete();
      }
    }
  });

  it('muestra el launcher con los días precargados, inicia Empuje A y registra serie bilateral activando RestTimerBar', async () => {
    const testDb = createIsolatedDb('bilateral-runner');
    render(<WorkoutView database={testDb} />);

    expect(await screen.findByText('Entrenamiento de hoy')).toBeInTheDocument();

    // Seleccionar explícitamente Empuje A e iniciar sesión
    const pushAButton = screen.getByRole('button', { name: /LUN.*Empuje A/i });
    fireEvent.click(pushAButton);

    fireEvent.click(
      screen.getByRole('button', { name: /iniciar entrenamiento/i }),
    );

    // Aparece el primer ejercicio: Flexiones de pecho
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Flexiones de pecho' }),
    ).toBeInTheDocument();

    // Ajustar +1 repetición (de 10 a 11) y registrar serie 1
    fireEvent.click(
      screen.getByRole('button', { name: /sumar una repetición/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /registrar serie 1/i }),
    );

    // Serie aparece en la lista de hoy y en Dexie
    expect(await screen.findByText('11 reps')).toBeInTheDocument();

    const storedSets = await testDb.setLogs.toArray();
    expect(storedSets).toHaveLength(1);
    expect(storedSets[0]?.value).toBe(11);
    expect(storedSets[0]?.isUnilateral).toBe(false);

    // RestTimerBar visible con controles -15s, +15s y Saltar
    const restAside = screen.getByRole('complementary', {
      name: /temporizador de descanso/i,
    });
    expect(restAside).toBeInTheDocument();
    const buttonsInRest = within(restAside).getAllByRole('button');
    expect(buttonsInRest.map((btn) => btn.textContent?.trim())).toEqual([
      '-15s',
      '+15s',
      'Saltar',
    ]);

    // Saltar descanso cierra el banner
    fireEvent.click(within(restAside).getByRole('button', { name: /saltar/i }));
    await waitFor(() => {
      expect(
        screen.queryByRole('complementary', {
          name: /temporizador de descanso/i,
        }),
      ).not.toBeInTheDocument();
    });
  });

  it('ejecuta el flujo guiado unilateral en Elevaciones laterales sin activar descanso hasta confirmar el lado derecho', async () => {
    const testDb = createIsolatedDb('unilateral-runner');
    render(<WorkoutView database={testDb} />);

    await screen.findByText('Entrenamiento de hoy');
    fireEvent.click(screen.getByRole('button', { name: /LUN.*Empuje A/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /iniciar entrenamiento/i }),
    );

    await screen.findByRole('heading', { level: 2, name: 'Flexiones de pecho' });

    // Navegar a Elevaciones laterales desde la tira de ejercicios
    const exerciseStrip = screen.getByRole('tablist', {
      name: /ejercicios del día/i,
    });
    fireEvent.click(
      within(exerciseStrip).getByRole('tab', { name: /elevaciones laterales/i }),
    );

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Elevaciones laterales',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Paso 1\/2 — Lado Izquierdo/i),
    ).toBeInTheDocument();

    // Ajustar lado izquierdo a 14 reps (targetMin 12 + 2)
    const addLeftBtn = screen.getByRole('button', {
      name: /sumar repetición lado izquierdo/i,
    });
    fireEvent.click(addLeftBtn);
    fireEvent.click(addLeftBtn);

    // Guardar lado izquierdo -> pasa a Paso 2/2 y NO abre RestTimerBar
    fireEvent.click(
      screen.getByRole('button', {
        name: /guardar izquierdo → ir a derecho/i,
      }),
    );

    expect(screen.getByText(/Paso 2\/2 — Lado Derecho/i)).toBeInTheDocument();
    expect(screen.getByText(/14 reps/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', {
        name: /temporizador de descanso/i,
      }),
    ).not.toBeInTheDocument();
    expect(await testDb.setLogs.count()).toBe(0);

    // Sumar 1 rep en el lado derecho (15 reps) -> muestra aviso de brecha y confirma
    fireEvent.click(
      screen.getByRole('button', { name: /sumar repetición lado derecho/i }),
    );
    expect(screen.getByText(/Brecha de 1 reps/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: /confirmar derecho e iniciar descanso/i,
      }),
    );

    // Verifica que aparece la serie combinada y se activa RestTimerBar
    expect(await screen.findByText(/Izq 14 \/ Der 15 reps/i)).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: /temporizador de descanso/i }),
    ).toBeInTheDocument();

    const storedSets = await testDb.setLogs.toArray();
    expect(storedSets).toHaveLength(1);
    expect(storedSets[0]?.isUnilateral).toBe(true);
    expect(storedSets[0]?.leftValue).toBe(14);
    expect(storedSets[0]?.rightValue).toBe(15);
  });

  it('marca ítems del checklist postural y guarda el cierre de sesión con energía y postura en Dexie', async () => {
    const testDb = createIsolatedDb('checklist-summary-close');
    render(<WorkoutView database={testDb} />);

    await screen.findByText('Entrenamiento de hoy');

    // Elegir Miércoles: Core, Cardio Intervalos y Postura
    fireEvent.click(
      screen.getByRole('button', {
        name: /MIÉ.*Core, Cardio Intervalos y Postura/i,
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /iniciar entrenamiento/i }),
    );

    await screen.findByRole('heading', { level: 2, name: 'Zancadas' });

    // Navegar a Estiramiento postural
    const exerciseStrip = screen.getByRole('tablist', {
      name: /ejercicios del día/i,
    });
    fireEvent.click(
      within(exerciseStrip).getByRole('tab', {
        name: /estiramiento postural/i,
      }),
    );

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Estiramiento postural',
      }),
    ).toBeInTheDocument();

    // Marcar ítem del checklist "Gato-vaca"
    const catCowCheckbox = screen.getByRole('checkbox', { name: /gato-vaca/i });
    expect(catCowCheckbox).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(catCowCheckbox);

    await waitFor(() => {
      expect(catCowCheckbox).toHaveAttribute('aria-checked', 'true');
    });

    // Abrir modal Terminar
    fireEvent.click(screen.getByRole('button', { name: /terminar/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/cierre de sesión/i)).toBeInTheDocument();

    // Elegir Energía 4, etiqueta "Postura sólida" y nota
    fireEvent.click(within(dialog).getByRole('button', { name: 'Energía 4' }));
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Postura sólida' }),
    );
    fireEvent.change(
      within(dialog).getByLabelText(/notas de entrenamiento/i),
      { target: { value: 'Buen control abdominal y movilidad.' } },
    );

    // Guardar entrenamiento
    fireEvent.click(
      within(dialog).getByRole('button', { name: /guardar entrenamiento/i }),
    );

    // Vuelve al launcher
    expect(await screen.findByText('Entrenamiento de hoy')).toBeInTheDocument();

    // Verificar persistencia final en Dexie
    const sessions = await testDb.sessions.toArray();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.status).toBe('completed');
    expect(sessions[0]?.energyLevel).toBe(4);
    expect(sessions[0]?.postureTags).toEqual(['Postura sólida']);
    expect(sessions[0]?.notes).toBe('Buen control abdominal y movilidad.');
  });

  it('muestra Última sesión y el badge Listo para subir carga cuando la sesión previa cumplió tope y RIR', async () => {
    const testDb = createIsolatedDb('last-session-progression');
    await ensureSeeded(testDb);

    await testDb.sessions.put({
      id: 'prev-sess-1',
      routineDayId: 'day-1-push-a',
      routineDayName: 'Empuje A',
      dateIso: '2026-12-01',
      startedAt: 1_796_000_000_000,
      finishedAt: 1_796_003_000_000,
      durationSec: 3000,
      energyLevel: 5,
      postureTags: [],
      notes: '',
      status: 'completed',
    });

    for (let setNumber = 1; setNumber <= 4; setNumber += 1) {
      await testDb.setLogs.put({
        id: `prev-set-${setNumber}`,
        sessionId: 'prev-sess-1',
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
        completedAt: 1_796_000_100_000 + setNumber * 1000,
      });
    }

    render(<WorkoutView database={testDb} />);
    await screen.findByText('Entrenamiento de hoy');

    fireEvent.click(screen.getByRole('button', { name: /LUN.*Empuje A/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /iniciar entrenamiento/i }),
    );

    expect(await screen.findByText(/Última sesión:/i)).toBeInTheDocument();
    expect(screen.getByText(/Listo para subir carga/i)).toBeInTheDocument();
  });
});
