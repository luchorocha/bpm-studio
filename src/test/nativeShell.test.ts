import { beforeEach, describe, expect, it, vi } from 'vitest';

const { registerSWMock } = vi.hoisted(() => ({
  registerSWMock: vi.fn(() => async () => {}),
}));

vi.mock('virtual:pwa-register', () => ({ registerSW: registerSWMock }));

type CapacitorWindow = Window & {
  androidBridge?: Record<string, unknown>;
};

function setNativeBridge(present: boolean): void {
  const w = window as CapacitorWindow;
  if (present) {
    // The Android shell injects window.androidBridge; @capacitor/core's
    // getPlatformId() reads it dynamically on every platform check.
    w.androidBridge = {};
  } else {
    delete w.androidBridge;
  }
}

describe('Native Capacitor shell gating', () => {
  beforeEach(() => {
    vi.resetModules();
    registerSWMock.mockClear();
    delete (window as CapacitorWindow).androidBridge;
    // jsdom has no service worker support; the controller requires the API to exist.
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: {},
      configurable: true,
    });
  });

  it('skips service worker registration inside the native shell', async () => {
    setNativeBridge(true);
    const { Capacitor } = await import('@capacitor/core');
    const { serviceWorkerController } = await import('../pwa/serviceWorkerClient');
    expect(Capacitor.isNativePlatform()).toBe(true);

    serviceWorkerController.init();

    expect(registerSWMock).not.toHaveBeenCalled();
  });

  it('registers the service worker in a regular browser', async () => {
    setNativeBridge(false);
    const { Capacitor } = await import('@capacitor/core');
    const { serviceWorkerController } = await import('../pwa/serviceWorkerClient');
    expect(Capacitor.isNativePlatform()).toBe(false);

    serviceWorkerController.init();

    expect(registerSWMock).toHaveBeenCalledTimes(1);
  });

  it('stays inert after repeated init calls in the native shell', async () => {
    setNativeBridge(true);
    const { serviceWorkerController } = await import('../pwa/serviceWorkerClient');

    serviceWorkerController.init();
    serviceWorkerController.init();

    expect(registerSWMock).not.toHaveBeenCalled();
    expect(serviceWorkerController.getSnapshot().offlineReady).toBe(false);
    expect(serviceWorkerController.getSnapshot().needRefresh).toBe(false);
  });
});
