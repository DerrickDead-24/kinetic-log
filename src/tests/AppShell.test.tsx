import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '@/App';
import { useWorkoutStore } from '@/store/useWorkoutStore';

describe('AppShell y navegación inferior', () => {
  beforeEach(() => {
    localStorage.clear();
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

  it('inicia por defecto en la vista Entrenar y cambia correctamente al pulsar cada pestaña inferior', async () => {
    render(<App />);

    const nav = screen.getByRole('navigation', { name: /navegación principal/i });
    const tabEntrenar = within(nav).getByRole('button', { name: /entrenar/i });
    const tabRutinas = within(nav).getByRole('button', { name: /rutinas/i });
    const tabHistorial = within(nav).getByRole('button', { name: /historial/i });
    const tabProgreso = within(nav).getByRole('button', { name: /progreso/i });

    // Vista inicial: Entrenar con WorkoutLauncher cargado desde Dexie
    expect(screen.getByRole('heading', { level: 1, name: 'Entrenar' })).toBeInTheDocument();
    expect(await screen.findByText('Entrenamiento de hoy')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /iniciar entrenamiento/i }),
    ).toBeInTheDocument();
    expect(tabEntrenar).toHaveAttribute('aria-current', 'page');

    // Cambiar a Rutinas
    fireEvent.click(tabRutinas);
    expect(screen.getByRole('heading', { level: 1, name: 'Rutinas' })).toBeInTheDocument();
    expect(await screen.findByText('Empuje A')).toBeInTheDocument();
    expect(screen.getByText('Descanso Activo')).toBeInTheDocument();
    expect(tabRutinas).toHaveAttribute('aria-current', 'page');
    expect(tabEntrenar).not.toHaveAttribute('aria-current');

    // Cambiar a Historial
    fireEvent.click(tabHistorial);
    expect(screen.getByRole('heading', { level: 1, name: 'Historial' })).toBeInTheDocument();
    expect(await screen.findByText('Informes Gemini & CSV')).toBeInTheDocument();
    expect(
      screen.getByText('Aún no hay entrenamientos completados'),
    ).toBeInTheDocument();
    expect(tabHistorial).toHaveAttribute('aria-current', 'page');

    // Cambiar a Progreso (AnalyticsView cargado mediante React.lazy)
    fireEvent.click(tabProgreso);
    expect(screen.getByRole('heading', { level: 1, name: 'Progreso' })).toBeInTheDocument();
    expect(
      await screen.findByText(
        /completa tu primer entrenamiento para desbloquear gráficas/i,
      ),
    ).toBeInTheDocument();
    expect(tabProgreso).toHaveAttribute('aria-current', 'page');

    // Volver a Entrenar
    fireEvent.click(tabEntrenar);
    expect(screen.getByRole('heading', { level: 1, name: 'Entrenar' })).toBeInTheDocument();
    expect(await screen.findByText('Entrenamiento de hoy')).toBeInTheDocument();
    expect(tabEntrenar).toHaveAttribute('aria-current', 'page');
  });

  it('refleja dinámicamente el estado de conexión Online / Offline en la cabecera', async () => {
    render(<App />);
    await screen.findByText('Entrenamiento de hoy');

    const statusBadge = screen.getByRole('status');
    expect(statusBadge).toHaveTextContent(/online/i);

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(statusBadge).toHaveTextContent(/offline/i);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(statusBadge).toHaveTextContent(/online/i);
  });
});
