import { getPlatformAdapter } from '@/services/platform/platformAdapter';

type AudioContextConstructor = new () => AudioContext;

interface WindowWithWebkitAudio {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

export class FeedbackService {
  private audioContext: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlockAudio(): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignorar si el navegador requiere otro gesto.
      });
    }
  }

  playSetLogged(): void {
    getPlatformAdapter().vibrate(30);
    if (this.muted) {
      return;
    }

    this.playTone({
      frequency: 660,
      durationSec: 0.08,
      type: 'sine',
      peakGain: 0.14,
      delaySec: 0,
    });
  }

  playCountdownTick(): void {
    if (this.muted) {
      return;
    }

    this.playTone({
      frequency: 520,
      durationSec: 0.045,
      type: 'sine',
      peakGain: 0.08,
      delaySec: 0,
    });
  }

  playRestFinished(): void {
    getPlatformAdapter().vibrate([120, 80, 120]);
    if (this.muted) {
      return;
    }

    this.playTone({
      frequency: 784,
      durationSec: 0.11,
      type: 'triangle',
      peakGain: 0.18,
      delaySec: 0,
    });
    this.playTone({
      frequency: 1046.5,
      durationSec: 0.15,
      type: 'triangle',
      peakGain: 0.18,
      delaySec: 0.14,
    });
  }

  playIntervalSwitch(phase: 'work' | 'rest'): void {
    const adapter = getPlatformAdapter();
    if (phase === 'work') {
      adapter.vibrate([80, 40, 80]);
    } else {
      adapter.vibrate(100);
    }

    if (this.muted) {
      return;
    }

    if (phase === 'work') {
      this.playTone({
        frequency: 620,
        durationSec: 0.09,
        type: 'triangle',
        peakGain: 0.16,
        delaySec: 0,
      });
      this.playTone({
        frequency: 930,
        durationSec: 0.13,
        type: 'triangle',
        peakGain: 0.18,
        delaySec: 0.1,
      });
      return;
    }

    this.playTone({
      frequency: 698,
      durationSec: 0.09,
      type: 'sine',
      peakGain: 0.15,
      delaySec: 0,
    });
    this.playTone({
      frequency: 440,
      durationSec: 0.14,
      type: 'sine',
      peakGain: 0.14,
      delaySec: 0.1,
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.audioContext) {
      return this.audioContext;
    }

    if (typeof window === 'undefined') {
      return null;
    }

    const win = window as unknown as WindowWithWebkitAudio;
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (typeof Ctor !== 'function') {
      return null;
    }

    try {
      this.audioContext = new Ctor();
      return this.audioContext;
    } catch {
      return null;
    }
  }

  private playTone(options: {
    frequency: number;
    durationSec: number;
    type: OscillatorType;
    peakGain: number;
    delaySec: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }

      const startAt = ctx.currentTime + options.delaySec;
      const stopAt = startAt + options.durationSec;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = options.type;
      oscillator.frequency.setValueAtTime(options.frequency, startAt);

      gainNode.gain.setValueAtTime(0.0001, startAt);
      gainNode.gain.exponentialRampToValueAtTime(
        options.peakGain,
        startAt + 0.015,
      );
      gainNode.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startAt);
      oscillator.stop(stopAt + 0.01);
    } catch {
      // Manejo silencioso si el contexto de audio no puede reproducir.
    }
  }
}

export const feedbackService = new FeedbackService();
