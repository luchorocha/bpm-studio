import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '../../../shared/components/Card';
import { ResetIcon } from '../../../shared/components/Icons';
import {
  SettingsButton,
  SettingsDrawer,
  SettingsSection,
} from '../../../shared/components/SettingsDrawer';
import { StatusBanner } from '../../../shared/components/StatusBanner';
import type { TapTempoSettings } from '../../../shared/types/app';
import {
  createInitialTapState,
  DEFAULT_TAP_CONFIG,
  registerTap,
  resetTapTempo,
  setTapMultiplier,
} from '../services/tapTempoEngine';
import type { TapTempoConfig, TempoMultiplier } from '../types/tapTempo';
import './TapTempoView.css';

interface TapTempoViewProps {
  settings: TapTempoSettings;
  onUpdateSettings: (next: TapTempoSettings) => void;
  onSendToMetronome?: (bpm: number) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function TapTempoView({
  settings,
  onUpdateSettings,
  onSendToMetronome,
}: TapTempoViewProps) {
  const config: TapTempoConfig = {
    minBpm: settings.minBpm,
    maxBpm: settings.maxBpm,
    inactivityResetMs: settings.inactivityResetMs,
    windowSize: DEFAULT_TAP_CONFIG.windowSize,
  };

  const [tapState, setTapState] = useState(() => createInitialTapState(1));
  const [flashActive, setFlashActive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const flashTimerRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const clearTimers = useCallback(() => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const triggerTap = useCallback(() => {
    const now = performance.now();
    setTapState((prev) => registerTap(prev, now, configRef.current));

    setFlashActive(true);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashActive(false);
    }, 110);

    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
    }
    inactivityTimerRef.current = window.setTimeout(() => {
      setTapState((prev) => resetTapTempo(prev));
    }, configRef.current.inactivityResetMs);
  }, []);

  const handleReset = useCallback(() => {
    clearTimers();
    setFlashActive(false);
    setTapState((prev) => resetTapTempo(prev));
  }, [clearTimers]);

  const handleMultiplier = useCallback((mult: TempoMultiplier) => {
    setTapState((prev) => setTapMultiplier(prev, mult));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (isEditableElement(event.target)) return;

      if (
        event.target instanceof HTMLButtonElement &&
        event.target.dataset.tapPad !== 'true'
      ) {
        return;
      }

      event.preventDefault();
      triggerTap();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerTap]);

  const displayedRounded =
    tapState.displayedBpm !== null ? Math.round(tapState.displayedBpm) : '--';

  const stabilityLabel = (() => {
    switch (tapState.stability) {
      case 'steady':
        return 'Steady';
      case 'variable':
        return 'Variable';
      case 'collecting':
        return 'Collecting';
      default:
        return 'Ready';
    }
  })();

  const handleBoundsChange = (field: keyof TapTempoSettings, rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    const next = { ...settings, [field]: rawValue };
    if (next.minBpm < 20) next.minBpm = 20;
    if (next.maxBpm > 400) next.maxBpm = 400;
    if (next.minBpm >= next.maxBpm) {
      if (field === 'minBpm') next.minBpm = next.maxBpm - 10;
      else next.maxBpm = next.minBpm + 10;
    }
    if (next.inactivityResetMs < 1000) next.inactivityResetMs = 1000;
    onUpdateSettings(next);
  };

  const unitLabel =
    tapState.multiplier === 1
      ? 'BPM'
      : tapState.multiplier === 2
        ? 'BPM (×2 Double)'
        : 'BPM (/2 Half)';

  return (
    <div className="tap-layout">
      <Card
        headerAction={
          <SettingsButton
            label="Open tap tempo settings"
            onClick={() => setSettingsOpen(true)}
          />
        }
      >
        <div
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-label={`Estimated tempo: ${displayedRounded} BPM`}
        >
          {displayedRounded === '--' ? 'Tempo reset' : `${displayedRounded} BPM`}
        </div>

        <button
          type="button"
          className="tap-pad-btn"
          data-tap-pad="true"
          data-active={flashActive ? 'true' : 'false'}
          aria-label="Tap tempo pad. Tap repeatedly, click, or press Spacebar."
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            triggerTap();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.repeat) {
              e.preventDefault();
              triggerTap();
            }
          }}
        >
          <div className="tap-pad-meta">
            <span className="tap-pad-stat">{stabilityLabel}</span>
            <span className="tap-pad-stat tabular-nums">Taps: {tapState.tapCount}</span>
          </div>

          <div className="tap-pad-readout">
            <div className="tap-pad-bpm tabular-nums">{displayedRounded}</div>
            <div className="tap-pad-unit">{unitLabel}</div>
          </div>

          <span className="tap-pad-hint">Tap anywhere • Spacebar</span>
        </button>

        <div className="tap-controls-row">
          <div className="segmented-group" role="group" aria-label="Tempo multiplier">
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={tapState.multiplier === 0.5}
              onClick={() => handleMultiplier(0.5)}
              aria-label="Half tempo (/2)"
            >
              /2 Half
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={tapState.multiplier === 1}
              onClick={() => handleMultiplier(1)}
              aria-label="Normal tempo (x1)"
            >
              ×1 Normal
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={tapState.multiplier === 2}
              onClick={() => handleMultiplier(2)}
              aria-label="Double tempo (x2)"
            >
              ×2 Double
            </button>
          </div>

          <div className="tap-actions-group">
            <button
              type="button"
              className="btn tap-action-btn"
              onClick={handleReset}
              aria-label="Reset tap tempo"
            >
              <ResetIcon />
              <span>Reset</span>
            </button>
            {onSendToMetronome && tapState.displayedBpm !== null ? (
              <button
                type="button"
                className="btn btn-primary tap-action-btn"
                onClick={() =>
                  onSendToMetronome(
                    Math.min(300, Math.max(30, Math.round(tapState.displayedBpm!))),
                  )
                }
              >
                Use in Metronome
              </button>
            ) : null}
          </div>
        </div>
      </Card>

      {tapState.lastIgnoredReason ? (
        <StatusBanner variant="warning" role="status">
          {tapState.lastIgnoredReason === 'too-fast'
            ? `Tap ignored: faster than ${settings.maxBpm} BPM limit.`
            : `Pause exceeded ${settings.minBpm} BPM lower bound; started a new sequence.`}
        </StatusBanner>
      ) : null}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Tap Tempo Settings"
      >
        <SettingsSection title="Tempo Bounds">
          <div className="tap-settings-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="tap-min-bpm">
                Min BPM
              </label>
              <input
                id="tap-min-bpm"
                type="number"
                className="input-control tabular-nums"
                min={20}
                max={settings.maxBpm - 10}
                value={settings.minBpm}
                onChange={(e) => handleBoundsChange('minBpm', Number(e.target.value))}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="tap-max-bpm">
                Max BPM
              </label>
              <input
                id="tap-max-bpm"
                type="number"
                className="input-control tabular-nums"
                min={settings.minBpm + 10}
                max={400}
                value={settings.maxBpm}
                onChange={(e) => handleBoundsChange('maxBpm', Number(e.target.value))}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="tap-reset-timeout">
                Auto-Reset Timeout
              </label>
              <select
                id="tap-reset-timeout"
                className="select-control"
                value={settings.inactivityResetMs}
                onChange={(e) =>
                  handleBoundsChange('inactivityResetMs', Number(e.target.value))
                }
              >
                <option value={2000}>2.0 seconds</option>
                <option value={2500}>2.5 seconds</option>
                <option value={3500}>3.5 seconds</option>
                <option value={5000}>5.0 seconds</option>
              </select>
            </div>
          </div>
        </SettingsSection>

        <SettingsSection
          title="Interval History"
          description="Median-filtered intervals in milliseconds. Struck-through values were rejected as outliers."
        >
          {tapState.recentIntervals.length === 0 ? (
            <p className="settings-empty">
              Tap at least twice to inspect interval consistency.
            </p>
          ) : (
            <div className="tap-intervals-list" aria-label="Recent tap intervals">
              {tapState.recentIntervals.map((sample, idx) => (
                <span
                  key={`${idx}-${sample.intervalMs}`}
                  className="tap-interval-chip"
                  data-accepted={sample.accepted ? 'true' : 'false'}
                  title={
                    sample.accepted
                      ? `${Math.round(sample.instantBpm)} BPM`
                      : 'Rejected statistical outlier'
                  }
                >
                  {Math.round(sample.intervalMs)} ms
                </span>
              ))}
            </div>
          )}
        </SettingsSection>
      </SettingsDrawer>
    </div>
  );
}
