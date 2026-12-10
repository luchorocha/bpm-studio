import { registerSW } from 'virtual:pwa-register';

export interface SwUpdateState {
  offlineReady: boolean;
  needRefresh: boolean;
  applyUpdate: () => Promise<void>;
}

type SwListener = (state: SwUpdateState) => void;

class ServiceWorkerController {
  private offlineReady = false;
  private needRefresh = false;
  private updateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
  private listeners = new Set<SwListener>();
  private initialized = false;

  init(): void {
    if (this.initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    this.initialized = true;

    try {
      this.updateFn = registerSW({
        immediate: true,
        onOfflineReady: () => {
          this.offlineReady = true;
          this.notify();
        },
        onNeedRefresh: () => {
          this.needRefresh = true;
          this.notify();
        },
        onRegisteredSW: (_swUrl, registration) => {
          if (!registration) return;
          // Periodically check for updates when online without interrupting user sessions.
          window.addEventListener('online', () => {
            void registration.update();
          });
        },
      });
    } catch {
      // Service worker registration may fail in insecure contexts or restricted environments.
    }
  }

  subscribe(listener: SwListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): SwUpdateState {
    return {
      offlineReady: this.offlineReady,
      needRefresh: this.needRefresh,
      applyUpdate: () => this.applyUpdate(),
    };
  }

  async applyUpdate(): Promise<void> {
    if (!this.updateFn) return;
    await this.updateFn(true);
  }

  dismissOfflineReady(): void {
    this.offlineReady = false;
    this.notify();
  }

  private notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const serviceWorkerController = new ServiceWorkerController();
