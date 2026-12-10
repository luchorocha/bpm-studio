import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAudioCapabilities } from '../../../shared/audio/audioContextManager';
import { BpmReadout } from '../../../shared/components/BpmReadout';
import { Card } from '../../../shared/components/Card';
import { MicIcon, StopIcon } from '../../../shared/components/Icons';
import {
  SettingsButton,
  SettingsDrawer,
  SettingsSection,
} from '../../../shared/components/SettingsDrawer';
import { StatusBanner } from '../../../shared/components/StatusBanner';
import type { LiveDetectorSettings } from '../../../shared/types/app';
import { LiveDetectorController } from '../services/liveDetectorController';
import type { LiveDetectorSnapshot } from '../types/liveDetector';
import './LiveDetectorView.css';

interface LiveDetectorViewProps {
  settings: LiveDetectorSettings;
  onUpdateSettings: (next: LiveDetectorSettings) => void;
  onSendToMetronome?: (bpm: number) => void;
  onActiveChange?: (active: boolean) => void;
}

const INITIAL_SNAPSHOT: LiveDetectorSnapshot = {
  status: 'idle',
  bpm: null,
  confidence: 0,
  signalLevel: 0,
  isSignalActive: false,
  onsetPulse: false,
  activeSeconds: 0,
  errorMessage: null,
};

export function LiveDetectorView({
  settings,
  onUpdateSettings,
  onSendToMetronome,
  onActiveChange,
}: LiveDetectorViewProps) {
  const capabilities = useMemo(() => getAudioCapabilities(), []);
  const [snapshot, setSnapshot] = useState<LiveDetectorSnapshot>(INITIAL_SNAPSHOT);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const controllerRef = useRef<LiveDetectorController | null>(null);
  const latestSnapshotRef = useRef<LiveDetectorSnapshot>(INITIAL_SNAPSHOT);
  const lastUiSyncRef = useRef<number>(0);
  const levelBarRef = useRef<HTMLDivElement | null>(null);
  const onsetLedRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const controller = new LiveDetectorController(settings, {
      onSnapshot: (nextSnap) => {
        const prevStatus = latestSnapshotRef.current.status;
        latestSnapshotRef.current = nextSnap;

        const now = performance.now();
        if (nextSnap.status !== prevStatus || now - lastUiSyncRef.current >= 140) {
          lastUiSyncRef.current = now;
          setSnapshot(nextSnap);
        }
      },
    });
    controllerRef.current = controller;

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      controller.dispose();
      controllerRef.current = null;
      onActiveChange?.(false);
    };
    // Mount controller once; config updates propagate via updateConfig below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.updateConfig(settings);
  }, [settings]);

  const isRunning =
    snapshot.status === 'initializing' ||
    snapshot.status === 'listening' ||
    snapshot.status === 'establishing' ||
    snapshot.status === 'locked';

  useEffect(() => {
    onActiveChange?.(isRunning);
  }, [isRunning, onActiveChange]);

  useEffect(() => {
    if (!isRunning) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (levelBarRef.current) levelBarRef.current.style.width = '0%';
      if (onsetLedRef.current) onsetLedRef.current.setAttribute('data-pulse', 'false');
      return;
    }

    const animateMeters = () => {
      const snap = latestSnapshotRef.current;
      if (levelBarRef.current) {
        levelBarRef.current.style.width = `${Math.round(snap.signalLevel * 100)}%`;
      }
      if (onsetLedRef.current) {
        onsetLedRef.current.setAttribute('data-pulse', snap.onsetPulse ? 'true' : 'false');
      }
      rafRef.current = requestAnimationFrame(animateMeters);
    };

    rafRef.current = requestAnimationFrame(animateMeters);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isRunning]);

  const handleToggle = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;

    if (controller.getIsRunning()) {
      controller.stop();
      return;
    }

    try {
      await controller.start();
    } catch {
      // Error state is already emitted by LiveDetectorController
    }
  }, []);

  const handleRangeChange = (field: 'minBpm' | 'maxBpm', raw: number) => {
    if (!Number.isFinite(raw)) return;
    const next = { ...settings, [field]: raw };
    if (next.minBpm < 35) next.minBpm = 35;
    if (next.maxBpm > 260) next.maxBpm = 260;
    if (next.minBpm >= next.maxBpm) {
      if (field === 'minBpm') next.minBpm = next.maxBpm - 10;
      else next.maxBpm = next.minBpm + 10;
    }
    onUpdateSettings(next);
  };

  const statusBadge = (() => {
    switch (snapshot.status) {
      case 'locked':
        return <span className="badge badge-success">Tempo Locked</span>;
      case 'establishing':
        return <span className="badge badge-warning">Establishing Rhythm…</span>;
      case 'listening':
        return (
          <span className="badge badge-accent">
            {snapshot.isSignalActive ? 'Signal Active · Collecting' : 'Listening for Music'}
          </span>
        );
      case 'initializing':
        return <span className="badge badge-accent">Starting Microphone…</span>;
      case 'error':
        return <span className="badge badge-danger">Microphone Error</span>;
      default:
        return <span className="badge">Microphone Idle</span>;
    }
  })();

  const unsupportedReason = !capabilities.secureContext
    ? 'Live microphone access requires HTTPS or localhost.'
    : !capabilities.mediaDevicesSupported || !capabilities.webAudioSupported
      ? 'Microphone capture or Web Audio API is unavailable in this browser.'
      : null;

  return (
    <div className="live-layout">
      {unsupportedReason ? (
        <StatusBanner variant="danger" role="alert">
          {unsupportedReason}
        </StatusBanner>
      ) : null}

      {snapshot.status === 'error' && snapshot.errorMessage ? (
        <StatusBanner variant="danger" role="alert">
          {snapshot.errorMessage}
        </StatusBanner>
      ) : null}

      <StatusBanner variant="info">
        Analyzed locally on your device — no audio is recorded or transmitted.
      </StatusBanner>

      <Card
        headerAction={
          <SettingsButton
            label="Open live detector settings"
            onClick={() => setSettingsOpen(true)}
          />
        }
      >
        <BpmReadout
          value={snapshot.status === 'locked' && snapshot.bpm !== null ? snapshot.bpm : '--'}
          unitLabel={
            snapshot.status === 'locked'
              ? 'BPM (Live Estimate)'
              : isRunning
                ? 'Analyzing incoming rhythm…'
                : 'Press Start to listen'
          }
          ariaLabel={
            snapshot.status === 'locked' && snapshot.bpm !== null
              ? `Live detected tempo: ${snapshot.bpm} BPM`
              : 'Live tempo detector idle or collecting'
          }
          sublabel={
            <div className="live-hero-meta">
              {statusBadge}
              {isRunning ? (
                <span className="live-meta tabular-nums">
                  Stability {Math.round(snapshot.confidence * 100)}%
                </span>
              ) : null}
            </div>
          }
        />

        <div className="live-meter-row" aria-label="Microphone input level and onset indicator">
          <span className="live-meter-label">Input</span>
          <div className="live-level-track">
            <div ref={levelBarRef} className="live-level-fill" />
          </div>
          <div
            ref={onsetLedRef}
            className="onset-led"
            data-pulse="false"
            title="Transient onset pulse"
            aria-label="Transient onset pulse indicator"
          />
        </div>

        <div className="live-actions">
          <button
            type="button"
            className={`btn live-toggle-btn ${isRunning ? 'btn-danger' : 'btn-primary'}`}
            disabled={Boolean(unsupportedReason)}
            onClick={() => {
              void handleToggle();
            }}
          >
            {isRunning ? <StopIcon /> : <MicIcon />}
            <span>{isRunning ? 'Stop Microphone' : 'Start Live Detection'}</span>
          </button>

          {onSendToMetronome && snapshot.status === 'locked' && snapshot.bpm !== null ? (
            <button
              type="button"
              className="btn"
              onClick={() =>
                onSendToMetronome(Math.min(300, Math.max(30, Math.round(snapshot.bpm!))))
              }
            >
              Open in Metronome
            </button>
          ) : null}
        </div>
      </Card>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Live Detector Settings"
      >
        <SettingsSection title="Detection">
          <div className="live-controls-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="live-sensitivity">
                <span>Transient Sensitivity</span>
                <span className="tabular-nums">{Math.round(settings.sensitivity * 100)}%</span>
              </label>
              <input
                id="live-sensitivity"
                type="range"
                className="range-control"
                min={0.1}
                max={0.95}
                step={0.05}
                value={settings.sensitivity}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    sensitivity: Number(e.target.value),
                  })
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="live-min-bpm">
                Min BPM
              </label>
              <input
                id="live-min-bpm"
                type="number"
                className="input-control tabular-nums"
                min={35}
                max={settings.maxBpm - 10}
                value={settings.minBpm}
                onChange={(e) => handleRangeChange('minBpm', Number(e.target.value))}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="live-max-bpm">
                Max BPM
              </label>
              <input
                id="live-max-bpm"
                type="number"
                className="input-control tabular-nums"
                min={settings.minBpm + 10}
                max={260}
                value={settings.maxBpm}
                onChange={(e) => handleRangeChange('maxBpm', Number(e.target.value))}
              />
            </div>
          </div>
        </SettingsSection>

        {!capabilities.audioWorkletSupported && capabilities.webAudioSupported ? (
          <SettingsSection title="Engine">
            <p className="settings-empty">
              Running in compatibility mode using the AnalyserNode fallback.
            </p>
          </SettingsSection>
        ) : null}
      </SettingsDrawer>
    </div>
  );
}
