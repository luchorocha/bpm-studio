export interface AudioCapabilities {
  webAudioSupported: boolean;
  audioWorkletSupported: boolean;
  mediaDevicesSupported: boolean;
  secureContext: boolean;
}

type AudioContextConstructor = typeof AudioContext;

function resolveAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function getAudioCapabilities(): AudioCapabilities {
  const AudioCtx = resolveAudioContextConstructor();
  const webAudioSupported = AudioCtx !== null;
  const audioWorkletSupported =
    typeof AudioWorkletNode !== 'undefined' &&
    AudioCtx !== null &&
    'audioWorklet' in AudioCtx.prototype;
  const mediaDevicesSupported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getUserMedia === 'function';
  const secureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;

  return {
    webAudioSupported,
    audioWorkletSupported,
    mediaDevicesSupported,
    secureContext,
  };
}

/**
 * Coordinates shared AudioContext lifecycle per logical consumer so one module
 * stopping or unmounting never closes an AudioContext actively used by another.
 */
class AudioContextManager {
  private sharedContext: AudioContext | null = null;
  private activeLeases = new Set<string>();
  private registeredWorklets = new WeakMap<AudioContext, Set<string>>();

  acquireContext(consumerId: string): AudioContext {
    const AudioCtx = resolveAudioContextConstructor();
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }

    if (!this.sharedContext || this.sharedContext.state === 'closed') {
      this.sharedContext = new AudioCtx({ latencyHint: 'interactive' });
    }

    this.activeLeases.add(consumerId);
    return this.sharedContext;
  }

  async ensureResumed(consumerId: string): Promise<AudioContext> {
    const ctx = this.acquireContext(consumerId);
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx;
  }

  async registerWorkletModule(ctx: AudioContext, moduleUrl: string): Promise<void> {
    if (!ctx.audioWorklet) {
      throw new Error('AudioWorklet is not supported in this browser.');
    }

    let loaded = this.registeredWorklets.get(ctx);
    if (!loaded) {
      loaded = new Set<string>();
      this.registeredWorklets.set(ctx, loaded);
    }

    if (loaded.has(moduleUrl)) {
      return;
    }

    await ctx.audioWorklet.addModule(moduleUrl);
    loaded.add(moduleUrl);
  }

  releaseContext(consumerId: string): void {
    this.activeLeases.delete(consumerId);
    if (this.activeLeases.size === 0 && this.sharedContext && this.sharedContext.state === 'running') {
      void this.sharedContext.suspend().catch(() => {
        // Ignore suspend errors during teardown.
      });
    }
  }

  async closeIfIdle(): Promise<void> {
    if (this.activeLeases.size === 0 && this.sharedContext && this.sharedContext.state !== 'closed') {
      const ctx = this.sharedContext;
      this.sharedContext = null;
      await ctx.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  getActiveConsumers(): string[] {
    return Array.from(this.activeLeases);
  }
}

export const audioContextManager = new AudioContextManager();
