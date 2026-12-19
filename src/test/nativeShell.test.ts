import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDb } from '../shared/storage/db';

const { registerSWMock } = vi.hoisted(() => ({
  registerSWMock: vi.fn(() => async () => {}),
}));

vi.mock('virtual:pwa-register', () => ({ registerSW: registerSWMock }));

type CapacitorWindow = Window & {
  androidBridge?: Record<string, unknown>;
  Capacitor?: {
    PluginHeaders?: Array<{ name: string; methods: Array<{ name: string; rtype?: string }> }>;
    nativePromise?: (pluginName: string, methodName: string, options?: unknown) => Promise<unknown>;
  };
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
    delete (window as CapacitorWindow).Capacitor;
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

describe('Native SystemBars theme synchronization', () => {
  beforeEach(async () => {
    vi.resetModules();
    window.location.hash = '';
    delete (window as CapacitorWindow).androidBridge;
    delete (window as CapacitorWindow).Capacitor;
    localDb.resetConnection();
    await localDb.delete('app-preferences-v1');
  });

  afterEach(() => {
    cleanup();
    delete (window as CapacitorWindow).androidBridge;
    delete (window as CapacitorWindow).Capacitor;
  });

  it('syncs SystemBars style with the active app theme on Android', async () => {
    const setStyleMock = vi.fn(async () => undefined);
    setNativeBridge(true);
    vi.doMock('@capacitor/core', async () => {
      const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core');
      return {
        ...actual,
        Capacitor: {
          ...actual.Capacitor,
          isNativePlatform: actual.Capacitor.isNativePlatform,
          isPluginAvailable: (name: string) => name === 'SystemBars',
        },
        SystemBars: {
          ...actual.SystemBars,
          setStyle: setStyleMock,
        },
      };
    });

    const { App } = await import('../app/App');
    const user = userEvent.setup();
    render(createElement(App));

    await waitFor(() => {
      expect(setStyleMock).toHaveBeenCalledWith({ style: 'DARK' });
    });

    await user.click(screen.getByRole('button', { name: /open menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /switch to light theme/i }));

    await waitFor(() => {
      expect(setStyleMock).toHaveBeenCalledWith({ style: 'LIGHT' });
    });
    vi.doUnmock('@capacitor/core');
  });

  it('opens the app directly instead of showing the landing page in the native shell', async () => {
    setNativeBridge(true);
    window.location.hash = '#/home';

    const { App } = await import('../app/App');
    render(createElement(App));

    expect(
      screen.getByRole('heading', { level: 2, name: /audio analyzer|live detector|tap tempo|metronome/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /find the pulse/i })).not.toBeInTheDocument();
  });

  it('does not invoke SystemBars native bridge in a regular browser', async () => {
    const setStyleMock = vi.fn(async () => undefined);
    setNativeBridge(false);
    vi.doMock('@capacitor/core', async () => {
      const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core');
      return {
        ...actual,
        Capacitor: {
          ...actual.Capacitor,
          isNativePlatform: actual.Capacitor.isNativePlatform,
          isPluginAvailable: (name: string) => name === 'SystemBars',
        },
        SystemBars: {
          ...actual.SystemBars,
          setStyle: setStyleMock,
        },
      };
    });

    const { App } = await import('../app/App');
    render(createElement(App));

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
    expect(setStyleMock).not.toHaveBeenCalled();
    vi.doUnmock('@capacitor/core');
  });
});
