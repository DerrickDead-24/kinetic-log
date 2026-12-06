import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { PlatformAdapter } from '@/services/platform/platformAdapter';

export const REST_NOTIFICATION_ID = 9001;

interface WakeLockSentinelLike {
  released?: boolean;
  release(): Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

export class CapacitorPlatformAdapter implements PlatformAdapter {
  private wakeLockSentinel: WakeLockSentinelLike | null = null;

  isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  async requestWakeLock(): Promise<boolean> {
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

  async releaseWakeLock(): Promise<void> {
    if (!this.wakeLockSentinel) {
      return;
    }

    const sentinel = this.wakeLockSentinel;
    this.wakeLockSentinel = null;
    try {
      await sentinel.release();
    } catch {
      // Ignorar si ya fue liberado.
    }
  }

  vibrate(pattern: number | number[]): void {
    if (Array.isArray(pattern) && pattern.length > 1) {
      void Haptics.notification({ type: NotificationType.Success }).catch(
        () => undefined,
      );
      return;
    }

    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  }

  async ensureNotificationPermission(): Promise<boolean> {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') {
        return true;
      }

      const requested = await LocalNotifications.requestPermissions();
      return requested.display === 'granted';
    } catch {
      return false;
    }
  }

  async cancelRestNotification(): Promise<void> {
    try {
      await LocalNotifications.cancel({
        notifications: [{ id: REST_NOTIFICATION_ID }],
      });
    } catch {
      // Ignorar si no había notificación pendiente.
    }
  }

  async scheduleRestNotification(
    targetEndAt: number,
    title: string,
    body: string,
  ): Promise<void> {
    try {
      await this.cancelRestNotification();

      if (!Number.isFinite(targetEndAt) || targetEndAt <= Date.now()) {
        return;
      }

      const granted = await this.ensureNotificationPermission();
      if (!granted) {
        return;
      }

      await LocalNotifications.schedule({
        notifications: [
          {
            id: REST_NOTIFICATION_ID,
            title,
            body,
            schedule: {
              at: new Date(targetEndAt),
              allowWhileIdle: true,
            },
          },
        ],
      });
    } catch {
      // Fallo silencioso para no interrumpir la sesión en curso.
    }
  }
}
