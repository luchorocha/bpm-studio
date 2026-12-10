import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAudioCapabilities } from '../../../shared/audio/audioContextManager';
import { BpmReadout } from '../../../shared/components/BpmReadout';
import { Card } from '../../../shared/components/Card';
import { PlayIcon, StopIcon } from '../../../shared/components/Icons';
import {
  SettingsButton,
  SettingsDrawer,
  SettingsSection,
} from '../../../shared/components/SettingsDrawer';
import { StatusBanner } from '../../../shared/components/StatusBanner';
import type { MetronomePersistedConfig } from '../../../shared/types/app';
import { MetronomeScheduler } from '../audio/metronomeScheduler';
import {
  clampMetronomeBpm,
  getTempoUnitDescription,
  getTimeSignature,
  MAX_METRONOME_BPM,
  MIN_METRONOME_BPM,
  normalizeAccents,
  TIME_SIGNATURES,
} from '../services/timeSignatures';
import type {
  MetronomePlaybackSnapshot,
  MetronomeSoundType,
  SubdivisionMode,
} from '../types/metronome';
import './MetronomeView.css';

interface MetronomeViewProps {
  config: MetronomePersistedConfig;
  onUpdateConfig: (next: MetronomePersistedConfig) => void;
  onPlaybackActiveChange?: (active: boolean) => void;
}

const SOUND_OPTIONS: Array<{ id: MetronomeSoundType; label: string }> = [
  { id: 'high-click', label: 'High Click' },
  { id: 'low-click', label: 'Low Click' },
  { id: 'woodblock', label: 'Woodblock' },
  { id: 'electronic', label: 'Electronic Beep' },
  { id: 'soft-perc', label: 'Soft Percussion' },
];

const SUBDIVISION_OPTIONS: Array<{ id: SubdivisionMode; label: string }> = [
  { id: 'quarter', label: '1× Beat' },
  { id: 'eighth', label: '2× Eighth' },
  { id: 'triplet', label: '3× Triplet' },
  { id: 'sixteenth', label: '4× Sixteenth' },
];

export function MetronomeView({
  config,
  onUpdateConfig,
  onPlaybackActiveChange,
}: MetronomeViewProps) {
  const capabilities = useMemo(() => getAudioCapabilities(), []);
  const sig = useMemo(() => getTimeSignature(config.timeSignatureId), [config.timeSignatureId]);
  const accents = useMemo(() => normalizeAccents(config.accents, sig), [config.accents, sig]);

  const [bpmDraft, setBpmDraft] = useState(String(config.bpm));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playback, setPlayback] = useState<MetronomePlaybackSnapshot>({
    isPlaying: false,
    isCountIn: false,
    currentMeasure: 1,
    currentBeat: 0,
    currentSubdivision: 0,
    isAccent: false,
    interruptedByBrowser: false,
  });

  const schedulerRef = useRef<MetronomeScheduler | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSnapshotRef = useRef<MetronomePlaybackSnapshot>(playback);

  useEffect(() => {
    setBpmDraft(String(config.bpm));
  }, [config.bpm]);

  useEffect(() => {
    const scheduler = new MetronomeScheduler(config, {
      onStateChange: (snapshot) => {
        lastSnapshotRef.current = snapshot;
        setPlayback(snapshot);
        onPlaybackActiveChange?.(snapshot.isPlaying);
      },
      onComplete: () => {
        onPlaybackActiveChange?.(false);
      },
    });
    schedulerRef.current = scheduler;

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      scheduler.dispose();
      schedulerRef.current = null;
      onPlaybackActiveChange?.(false);
    };
    // Mount scheduler once; config updates flow via updateConfig below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    schedulerRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    if (!playback.isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tickVisual = () => {
      const scheduler = schedulerRef.current;
      if (!scheduler || !scheduler.getIsPlaying()) return;
      const snap = scheduler.pollVisualState();
      const prev = lastSnapshotRef.current;
      if (
        snap.currentBeat !== prev.currentBeat ||
        snap.currentSubdivision !== prev.currentSubdivision ||
        snap.currentMeasure !== prev.currentMeasure ||
        snap.isCountIn !== prev.isCountIn ||
        snap.interruptedByBrowser !== prev.interruptedByBrowser
      ) {
        lastSnapshotRef.current = snap;
        setPlayback(snap);
      }
      rafRef.current = requestAnimationFrame(tickVisual);
    };

    rafRef.current = requestAnimationFrame(tickVisual);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playback.isPlaying]);

  const handleTogglePlay = useCallback(async () => {
    const scheduler = schedulerRef.current;
    if (!scheduler) return;

    if (scheduler.getIsPlaying()) {
      scheduler.stop();
      return;
    }

    setErrorMsg(null);
    try {
      await scheduler.start();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to initialize Web Audio playback in this browser.',
      );
    }
  }, []);

  const setBpm = useCallback(
    (nextRaw: number) => {
      const clamped = clampMetronomeBpm(nextRaw);
      onUpdateConfig({ ...config, bpm: clamped });
    },
    [config, onUpdateConfig],
  );

  const commitBpmDraft = useCallback(() => {
    const parsed = Number(bpmDraft);
    if (!Number.isFinite(parsed)) {
      setBpmDraft(String(config.bpm));
      return;
    }
    const clamped = clampMetronomeBpm(parsed);
    setBpmDraft(String(clamped));
    if (clamped !== config.bpm) {
      onUpdateConfig({ ...config, bpm: clamped });
    }
  }, [bpmDraft, config, onUpdateConfig]);

  const handleTimeSignatureChange = (sigId: string) => {
    const target = getTimeSignature(sigId);
    onUpdateConfig({
      ...config,
      timeSignatureId: target.id,
      accents: [...target.defaultAccents],
    });
  };

  const handleToggleAccent = (index: number) => {
    const nextAccents = [...accents];
    nextAccents[index] = !nextAccents[index];
    onUpdateConfig({ ...config, accents: nextAccents });
  };

  const unitDescription = getTempoUnitDescription(sig, config.compoundGrouping);

  const playbackLabel = playback.isPlaying
    ? playback.isCountIn
      ? `Count-in ${playback.currentMeasure}/${config.countInMeasures}`
      : config.fixedMeasures !== null
        ? `Bar ${playback.currentMeasure}/${config.fixedMeasures}`
        : `Bar ${playback.currentMeasure}`
    : 'Stopped';

  return (
    <div className="metronome-layout">
      {!capabilities.webAudioSupported ? (
        <StatusBanner variant="danger" role="alert">
          Web Audio API is not supported in this browser, so metronome audio cannot play.
        </StatusBanner>
      ) : null}

      {errorMsg ? (
        <StatusBanner variant="danger" role="alert">
          {errorMsg}
        </StatusBanner>
      ) : null}

      {playback.interruptedByBrowser ? (
        <StatusBanner variant="warning" role="alert">
          Audio playback was suspended by the browser (for example when backgrounded or locked on mobile). Return to the foreground or press Stop and Start to resume.
        </StatusBanner>
      ) : null}

      <Card
        headerAction={
          <SettingsButton
            label="Open metronome settings"
            onClick={() => setSettingsOpen(true)}
          />
        }
      >
        <div className="metronome-hero">
          <BpmReadout
            value={config.bpm}
            unitLabel={unitDescription}
            ariaLabel={`Metronome tempo ${config.bpm} BPM, ${unitDescription}`}
            sublabel={
              <div className="metronome-status-row">
                <span className="metronome-meta">{sig.label}</span>
                <span
                  className="metronome-meta tabular-nums"
                  data-active={playback.isPlaying ? 'true' : 'false'}
                >
                  {playbackLabel}
                </span>
              </div>
            }
          />

          <div
            className="beat-strip"
            role="group"
            aria-label="Beat indicators and accent toggles"
          >
            {accents.map((isAccented, idx) => {
              const isCurrent = playback.isPlaying && playback.currentBeat === idx;
              return (
                <button
                  key={`${sig.id}-${idx}`}
                  type="button"
                  className="beat-cell"
                  data-accent={isAccented ? 'true' : 'false'}
                  data-active={isCurrent ? 'true' : 'false'}
                  aria-pressed={isAccented}
                  aria-label={`Beat ${idx + 1}, ${isAccented ? 'accented' : 'regular'}${isCurrent ? ', active now' : ''}. Click to toggle accent.`}
                  onClick={() => handleToggleAccent(idx)}
                >
                  <span className="beat-cell-num">{idx + 1}</span>
                  <span className="beat-cell-tag">{isAccented ? 'Accent' : 'Beat'}</span>
                </button>
              );
            })}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="metronome-bpm-slider">
              Tempo
            </label>
            <input
              id="metronome-bpm-slider"
              type="range"
              className="range-control"
              min={MIN_METRONOME_BPM}
              max={MAX_METRONOME_BPM}
              value={config.bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
            />
          </div>

          <div className="metronome-bpm-controls">
            <button type="button" className="btn btn-sm" onClick={() => setBpm(config.bpm - 5)}>
              -5
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setBpm(config.bpm - 1)}>
              -1
            </button>
            <input
              type="number"
              aria-label="Metronome BPM numeric input"
              className="input-control metronome-bpm-input"
              min={MIN_METRONOME_BPM}
              max={MAX_METRONOME_BPM}
              value={bpmDraft}
              onChange={(e) => setBpmDraft(e.target.value)}
              onBlur={commitBpmDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitBpmDraft();
                }
              }}
            />
            <button type="button" className="btn btn-sm" onClick={() => setBpm(config.bpm + 1)}>
              +1
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setBpm(config.bpm + 5)}>
              +5
            </button>
          </div>

          <button
            type="button"
            className={`btn metronome-play-btn ${playback.isPlaying ? 'btn-danger' : 'btn-primary'}`}
            disabled={!capabilities.webAudioSupported}
            onClick={() => {
              void handleTogglePlay();
            }}
          >
            {playback.isPlaying ? <StopIcon /> : <PlayIcon />}
            <span>{playback.isPlaying ? 'Stop Metronome' : 'Start Metronome'}</span>
          </button>
        </div>
      </Card>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Metronome Settings"
      >
        <SettingsSection
          title="Meter & Subdivisions"
          description="Tap the beat cells above to toggle individual accents."
        >
          <div className="settings-stack">
            <div className="field-group">
              <span className="field-label">Time Signature</span>
              <div className="segmented-group" role="group" aria-label="Time signature presets">
                {TIME_SIGNATURES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="segmented-btn"
                    aria-pressed={config.timeSignatureId === item.id}
                    onClick={() => handleTimeSignatureChange(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {sig.denominator === 8 ? (
              <div className="field-group">
                <span className="field-label">Compound Pulse Basis</span>
                <div className="segmented-group" role="group" aria-label="Compound pulse grouping">
                  <button
                    type="button"
                    className="segmented-btn"
                    aria-pressed={config.compoundGrouping === 'dotted-quarter'}
                    onClick={() =>
                      onUpdateConfig({ ...config, compoundGrouping: 'dotted-quarter' })
                    }
                  >
                    {sig.beatsPerMainGroup === 3 ? 'Dotted Quarter (♩.)' : 'Quarter Beat (♩)'}
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    aria-pressed={config.compoundGrouping === 'eighth'}
                    onClick={() => onUpdateConfig({ ...config, compoundGrouping: 'eighth' })}
                  >
                    Eighth Note (♪)
                  </button>
                </div>
              </div>
            ) : null}

            <div className="field-group">
              <span className="field-label">Subdivision</span>
              <div className="segmented-group" role="group" aria-label="Subdivision options">
                {SUBDIVISION_OPTIONS.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    className="segmented-btn"
                    aria-pressed={config.subdivision === sub.id}
                    onClick={() => onUpdateConfig({ ...config, subdivision: sub.id })}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </SettingsSection>

        <SettingsSection title="Sound & Practice">
          <div className="settings-stack">
            <div className="field-group">
              <label className="field-label" htmlFor="metronome-sound-select">
                Click Sound
              </label>
              <select
                id="metronome-sound-select"
                className="select-control"
                value={config.soundType}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    soundType: e.target.value as MetronomeSoundType,
                  })
                }
              >
                {SOUND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="metronome-volume-slider">
                <span>Volume</span>
                <span className="tabular-nums">{Math.round(config.volume * 100)}%</span>
              </label>
              <input
                id="metronome-volume-slider"
                type="range"
                className="range-control"
                min={0}
                max={1}
                step={0.05}
                value={config.volume}
                onChange={(e) =>
                  onUpdateConfig({ ...config, volume: Number(e.target.value) })
                }
              />
            </div>

            <div className="settings-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="metronome-count-in">
                  Count-in
                </label>
                <select
                  id="metronome-count-in"
                  className="select-control"
                  value={config.countInMeasures}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      countInMeasures: Number(e.target.value),
                    })
                  }
                >
                  <option value={0}>Off</option>
                  <option value={1}>1 Bar</option>
                  <option value={2}>2 Bars</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="metronome-fixed-measures">
                  Playback Length
                </label>
                <select
                  id="metronome-fixed-measures"
                  className="select-control"
                  value={config.fixedMeasures === null ? 'infinite' : String(config.fixedMeasures)}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      fixedMeasures:
                        e.target.value === 'infinite' ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="infinite">Continuous</option>
                  <option value="4">4 Bars</option>
                  <option value="8">8 Bars</option>
                  <option value="16">16 Bars</option>
                  <option value="32">32 Bars</option>
                </select>
              </div>
            </div>
          </div>
        </SettingsSection>
      </SettingsDrawer>
    </div>
  );
}
