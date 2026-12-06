import { useEffect, useState, type ReactNode } from 'react';
import {
  ClipboardList,
  Download,
  Dumbbell,
  History,
  RefreshCw,
  TrendingUp,
  Wifi,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  PWA_UPDATE_EVENT,
  type PwaUpdateEventDetail,
  usePwaInstall,
} from '@/hooks/usePwaInstall';

export type NavTabId = 'workout' | 'routines' | 'history' | 'analytics';

interface NavTabItem {
  id: NavTabId;
  label: string;
  icon: LucideIcon;
}

export const NAV_TABS: readonly NavTabItem[] = [
  { id: 'workout', label: 'Entrenar', icon: Dumbbell },
  { id: 'routines', label: 'Rutinas', icon: ClipboardList },
  { id: 'history', label: 'Historial', icon: History },
  { id: 'analytics', label: 'Progreso', icon: TrendingUp },
] as const;

interface AppShellProps {
  activeTab: NavTabId;
  onTabChange: (tab: NavTabId) => void;
  children: ReactNode;
}

export function AppShell({ activeTab, onTabChange, children }: AppShellProps) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [updateHandler, setUpdateHandler] = useState<
    ((reloadPage?: boolean) => Promise<void>) | null
  >(null);

  const { canInstall, promptInstall } = usePwaInstall();

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handlePwaUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<PwaUpdateEventDetail>;
      if (typeof customEvent.detail?.updateSW === 'function') {
        setUpdateHandler(() => customEvent.detail.updateSW);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(PWA_UPDATE_EVENT, handlePwaUpdate);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(PWA_UPDATE_EVENT, handlePwaUpdate);
    };
  }, []);

  const currentTab = NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col border-x border-[#27272a]/60 bg-[#09090b] text-zinc-100">
      <header className="pt-safe sticky top-0 z-20 border-b border-[#27272a] bg-[#09090b]/95 backdrop-blur">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-widest text-zinc-400 uppercase">
              Kinetic Log
            </p>
            <h1 className="truncate text-xl font-bold tracking-tight text-zinc-100">
              {currentTab.label}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-[#10b981] active:bg-emerald-500/25"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Instalar</span>
              </button>
            )}

            <div
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                isOnline
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-[#10b981]'
                  : 'border-zinc-700 bg-[#18181b] text-zinc-300'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Offline</span>
                </>
              )}
            </div>
          </div>
        </div>

        {updateHandler && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-t border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs"
          >
            <span className="font-medium text-emerald-200">
              Nueva versión offline lista
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void updateHandler(true)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#10b981] px-2.5 text-[11px] font-bold text-zinc-950"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Actualizar
              </button>
              <button
                type="button"
                aria-label="Ocultar aviso de actualización"
                onClick={() => setUpdateHandler(null)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 overflow-y-auto px-4 pt-4 pb-24">
        {children}
      </main>

      <nav
        aria-label="Navegación principal"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md border-t border-[#27272a] bg-[#18181b]/95 backdrop-blur"
      >
        <div className="grid grid-cols-4 px-1 py-1">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors select-none focus-visible:ring-2 focus-visible:ring-[#10b981] focus-visible:outline-none ${
                  isActive
                    ? 'bg-emerald-500/10 text-[#10b981]'
                    : 'text-zinc-400 hover:text-zinc-200 active:bg-zinc-800/60'
                }`}
              >
                <Icon
                  className="h-5 w-5"
                  strokeWidth={isActive ? 2.4 : 2}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
