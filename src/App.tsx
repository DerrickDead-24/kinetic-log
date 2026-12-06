import { Suspense, lazy, useState } from 'react';
import { AppShell, type NavTabId } from '@/components/ui/AppShell';
import { WorkoutView } from '@/features/workout/WorkoutView';
import { RoutinesView } from '@/features/routines/RoutinesView';
import { HistoryView } from '@/features/history/HistoryView';

const AnalyticsView = lazy(
  () => import('@/features/analytics/AnalyticsView'),
);

function AnalyticsFallbackSkeleton() {
  return (
    <div
      className="space-y-3"
      aria-busy="true"
      aria-label="Cargando módulo de telemetría"
    >
      <div className="h-12 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-24 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
        <div className="h-24 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
      </div>
      <div className="h-56 animate-pulse rounded-2xl border border-[#27272a] bg-[#18181b]" />
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('workout');

  return (
    <AppShell activeTab={activeTab} onTabChange={setActiveTab}>
      {activeTab === 'workout' && <WorkoutView />}
      {activeTab === 'routines' && <RoutinesView />}
      {activeTab === 'history' && <HistoryView />}
      {activeTab === 'analytics' && (
        <Suspense fallback={<AnalyticsFallbackSkeleton />}>
          <AnalyticsView />
        </Suspense>
      )}
    </AppShell>
  );
}

export default App;
