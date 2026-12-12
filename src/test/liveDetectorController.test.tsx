import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveDetectorView } from '../modules/live-detector/components/LiveDetectorView';
import { LiveDetectorController } from '../modules/live-detector/services/liveDetectorController';
import { audioContextManager } from '../shared/audio/audioContextManager';
import { DEFAULT_PREFERENCES } from '../shared/storage/preferencesStore';

function setupMockMediaEnvironment(options: { worklet?: boolean } = {}) {
  const stopTrack = vi.fn();
  const trackListeners = new Map<string, Set<() => void>>();

  const mockTrack = {
    kind: 'audio',
    stop: stopTrack,
    addEventListener: vi.fn((ev: string, cb: () => void) => {
      if (!trackListeners.has(ev)) trackListeners.set(ev, new Set());
      trackListeners.get(ev)!.add(cb);
    }),
    removeEventListener: vi.fn((ev: string, cb: () => void) => {
      trackListeners.get(ev)?.delete(cb);
    }),
    emitEnded: () => {
      trackListeners.get('ended')?.forEach((cb) => cb());
    },
  };

  const mockStream = {
    getTracks: () => [mockTrack],
    getAudioTracks: () => [mockTrack],
  } as unknown as MediaStream;

  const getUserMedia = vi.fn(async () => mockStream);

  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });

  const makeNode = () => ({
    type: 'highpass',
    frequency: { setValueAtTime: vi.fn() },
    Q: { setValueAtTime: vi.fn() },
    gain: { setValueAtTime: vi.fn() },
    fftSize: 1024,
    connect: vi.fn(),
    disconnect: vi.fn(),
    getFloatTimeDomainData: vi.fn((arr: Float32Array) => arr.fill(0)),
  });

  const addModule = vi.fn(async () => {});

  const mockCtx = {
    currentTime: 0,
    state: 'running' as AudioContextState,
    destination: {},
    audioWorklet: { addModule },
    createMediaStreamSource: vi.fn(() => makeNode()),
    createBiquadFilter: vi.fn(() => makeNode()),
    createGain: vi.fn(() => makeNode()),
    createAnalyser: vi.fn(() => makeNode()),
  } as unknown as AudioContext;

  function MockAudioContext() {
    return mockCtx;
  }
  if (options.worklet) {
    Object.defineProperty(MockAudioContext.prototype, 'audioWorklet', {
      value: {},
      configurable: true,
    });
    vi.stubGlobal(
      'AudioWorkletNode',
      class MockAudioWorkletNode {
        port = { onmessage: null as ((event: MessageEvent) => void) | null };
        connect = vi.fn();
        disconnect = vi.fn();
      },
    );
  } else {
    // Exercise the AnalyserNode path cleanly in jsdom.
    vi.stubGlobal('AudioWorkletNode', undefined);
  }
  vi.stubGlobal('AudioContext', MockAudioContext);

  vi.spyOn(audioContextManager, 'ensureResumed').mockResolvedValue(mockCtx);
  const releaseSpy = vi.spyOn(audioContextManager, 'releaseContext').mockImplementation(() => {});

  return { mockTrack, stopTrack, getUserMedia, addModule, releaseSpy };
}

describe('LiveDetectorController & LiveDetectorView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('initializes microphone on start, handles track disconnection, and cleans up resources on stop', async () => {
    const { mockTrack, stopTrack, getUserMedia, releaseSpy } = setupMockMediaEnvironment();
    const snapshots: string[] = [];

    const controller = new LiveDetectorController(DEFAULT_PREFERENCES.liveDetector, {
      onSnapshot: (s) => snapshots.push(s.status),
    });

    await controller.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(controller.getIsRunning()).toBe(true);
    expect(snapshots).toContain('listening');

    // Simulate unplugging mic mid-session
    mockTrack.emitEnded();
    expect(controller.getIsRunning()).toBe(false);
    expect(stopTrack).toHaveBeenCalled();
    expect(releaseSpy).toHaveBeenCalledWith('live-bpm-detector');
    expect(snapshots.at(-1)).toBe('error');

    // Repeated start / stop remains clean
    await controller.start();
    controller.stop();
    expect(controller.getIsRunning()).toBe(false);
  });

  it('falls back to the AnalyserNode engine when the AudioWorklet module fails to load', async () => {
    const { addModule, getUserMedia } = setupMockMediaEnvironment({ worklet: true });
    addModule.mockRejectedValueOnce(new Error('Worklet blocked'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const snapshots: string[] = [];

    const controller = new LiveDetectorController(DEFAULT_PREFERENCES.liveDetector, {
      onSnapshot: (s) => snapshots.push(s.status),
    });

    await controller.start();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(controller.getIsRunning()).toBe(true);
    expect(snapshots).toContain('listening');
    expect(snapshots).not.toContain('error');
    expect(warn).toHaveBeenCalled();

    controller.stop();
    expect(controller.getIsRunning()).toBe(false);
  });

  it('handles permission denial and missing microphone errors gracefully in the UI', async () => {
    const { getUserMedia } = setupMockMediaEnvironment();
    getUserMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));

    render(
      <LiveDetectorView
        settings={DEFAULT_PREFERENCES.liveDetector}
        onUpdateSettings={vi.fn()}
      />,
    );

    const startBtn = screen.getByRole('button', { name: /start live detection/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/permission was denied/i);
    });

    getUserMedia.mockRejectedValueOnce(new DOMException('No device', 'NotFoundError'));
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/no microphone was found/i);
    });
  });

  it('moves detection settings into the gear dialog', () => {
    render(
      <LiveDetectorView
        settings={DEFAULT_PREFERENCES.liveDetector}
        onUpdateSettings={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText(/min bpm/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open live detector settings/i }));

    expect(
      screen.getByRole('dialog', { name: /live detector settings/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/min bpm/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/max bpm/i)).toBeInTheDocument();
  });
});
