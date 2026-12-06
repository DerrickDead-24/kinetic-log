import { Capacitor } from '@capacitor/core';
import { CapacitorPlatformAdapter } from '@/services/platform/capacitorPlatformAdapter';

export interface PlatformAdapter {
  requestWakeLock(): Promise<boolean>;
  releaseWakeLock(): Promise<void>;
  vibrate(pattern: number | number[]): void;
  isNative(): boolean;
  scheduleRestNotification(
    targetEndAt: number,
    title: string,
    body: string,
  ): Promise<void>;
  cancelRestNotification(): Promise<void>;
  ensureNotificationPermission(): Promise<boolean>;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release(): Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
  vibrate?: (pattern: number | number[]) => boolean;
}

export class WebPlatformAdapter implements PlatformAdapter {
  private wakeLockSentinel: WakeLockSentinelLike | null = null;
  private shouldHoldWakeLock = false;
  private visibilityListenerAttached = false;

  private readonly handleVisibilityChange = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      this.shouldHoldWakeLock
    ) {
      void this.acquireWakeLock();
    }
  };

  async requestWakeLock(): Promise<boolean> {
    this.shouldHoldWakeLock = true;
    this.attachVisibilityListener();
    return this.acquireWakeLock();
  }

  async releaseWakeLock(): Promise<void> {
    this.shouldHoldWakeLock = false;
    this.detachVisibilityListener();

    if (this.wakeLockSentinel) {
      const sentinel = this.wakeLockSentinel;
      this.wakeLockSentinel = null;
      try {
        await sentinel.release();
      } catch {
        // Ignorar errores si el sistema ya liberó el sentinel.
      }
    }
  }

  vibrate(pattern: number | number[]): void {
    if (typeof navigator === 'undefined') {
      return;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (typeof nav.vibrate === 'function') {
      try {
        nav.vibrate(pattern);
      } catch {
        // Algunos navegadores bloquean vibración sin gesto previo.
      }
    }
  }

  isNative(): boolean {
    return false;
  }

  async ensureNotificationPermission(): Promise<boolean> {
    return false;
  }

  async scheduleRestNotification(
    _targetEndAt: number,
    _title: string,
    _body: string,
  ): Promise<void> {
    // En PWA web los avisos corren vía TimerClient + feedbackService.
  }

  async cancelRestNotification(): Promise<void> {
    // No-op en web.
  }

  private async acquireWakeLock(): Promise<boolean> {
    if (typeof navigator === 'undefined') {
      return false;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
      return false;
    }

    if (this.wakeLockSentinel && !this.wakeLockSentinel.released) {
      return true;
    }

    try {
      this.wakeLockSentinel = await nav.wakeLock.request('screen');
      return true;
    } catch {
      this.wakeLockSentinel = null;
      return false;
    }
  }

  private attachVisibilityListener(): void {
    if (this.visibilityListenerAttached || typeof document === 'undefined') {
      return;
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityListenerAttached = true;
  }

  private detachVisibilityListener(): void {
    if (!this.visibilityListenerAttached || typeof document === 'undefined') {
      return;
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityListenerAttached = false;
  }
}

export const webPlatformAdapter = new WebPlatformAdapter();
let capacitorAdapterInstance: CapacitorPlatformAdapter | null = null;
let overridePlatformAdapter: PlatformAdapter | null = null;

export function getPlatformAdapter(): PlatformAdapter {
  if (overridePlatformAdapter) {
    return overridePlatformAdapter;
  }

  if (Capacitor.isNativePlatform()) {
    if (!capacitorAdapterInstance) {
      capacitorAdapterInstance = new CapacitorPlatformAdapter();
    }
    return capacitorAdapterInstance;
  }

  return webPlatformAdapter;
}

export function setPlatformAdapter(adapter: PlatformAdapter | null): void {
  overridePlatformAdapter = adapter;
}

export const platformAdapter: PlatformAdapter = webPlatformAdapter;
