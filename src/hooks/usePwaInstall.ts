import { useCallback, useEffect, useState } from 'react';
import { getPlatformAdapter } from '@/services/platform/platformAdapter';

export const PWA_UPDATE_EVENT = 'kinetic-pwa-update-ready';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaUpdateEventDetail {
  updateSW: (reloadPage?: boolean) => Promise<void>;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const isDisplayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(isDisplayStandalone || nav.standalone);
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    detectStandaloneMode(),
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt,
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) {
      return false;
    }

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  const canInstall =
    !isStandalone &&
    !getPlatformAdapter().isNative() &&
    deferredPrompt !== null;

  return {
    canInstall,
    promptInstall,
    isStandalone,
  };
}
