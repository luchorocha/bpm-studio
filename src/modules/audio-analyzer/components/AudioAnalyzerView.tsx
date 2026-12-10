import { useCallback, useEffect, useRef, useState } from 'react';
import { BpmReadout } from '../../../shared/components/BpmReadout';
import { Card } from '../../../shared/components/Card';
import {
  PauseIcon,
  PlayIcon,
  ResetIcon,
  UploadIcon,
} from '../../../shared/components/Icons';
import { StatusBanner } from '../../../shared/components/StatusBanner';
import type { AnalyzerHistoryEntry } from '../../../shared/types/app';
import { AudioAnalyzerController } from '../services/analyzerController';
import type {
  AnalyzerProgressEvent,
  DecodedAudioSummary,
  TempoAnalysisResult,
} from '../types/analyzer';
import './AudioAnalyzerView.css';

interface AudioAnalyzerViewProps {
  recentAnalyses: AnalyzerHistoryEntry[];
  onRecordHistory: (entry: AnalyzerHistoryEntry) => void;
  onSendToMetronome?: (bpm: number) => void;
  onPlaybackActiveChange?: (active: boolean) => void;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AudioAnalyzerView({
  recentAnalyses,
  onRecordHistory,
  onSendToMetronome,
  onPlaybackActiveChange,
}: AudioAnalyzerViewProps) {
  const controllerRef = useRef<AudioAnalyzerController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [status, setStatus] = useState<'idle' | 'analyzing' | 'ready' | 'error'>('idle');
  const [progress, setProgress] = useState<AnalyzerProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [summary, setSummary] = useState<Omit<DecodedAudioSummary, 'monoPcm'> | null>(null);
  const [result, setResult] = useState<TempoAnalysisResult | null>(null);
  const [adjustedBpm, setAdjustedBpm] = useState<number>(120);

  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);

  useEffect(() => {
    controllerRef.current = new AudioAnalyzerController();
    return () => {
      controllerRef.current?.cancel();
      controllerRef.current = null;
      onPlaybackActiveChange?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  const runAnalysis = useCallback(
    async (file: File) => {
      const controller = controllerRef.current;
      if (!controller) return;

      setStatus('analyzing');
      setErrorMsg(null);
      setResult(null);
      setProgress({
        stage: 'decoding',
        progress: 0.05,
        message: 'Decoding audio locally…',
      });

      try {
        const outcome = await controller.analyzeFile({
          file,
          onProgress: (ev) => setProgress(ev),
        });

        setSummary(outcome.summary);
        setResult(outcome.result);
        setAdjustedBpm(outcome.result.primaryBpm);
        setStatus('ready');

        if (outcome.result.primaryBpm > 0) {
          onRecordHistory({
            id: `${file.name}-${file.size}-${Date.now()}`,
            fileName: file.name,
            durationSeconds: outcome.summary.durationSeconds,
            bpm: outcome.result.primaryBpm,
            confidence: outcome.result.confidence,
            confidenceLevel: outcome.result.confidenceLevel,
            analyzedAt: Date.now(),
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setStatus('idle');
          setProgress(null);
          return;
        }
        setStatus('error');
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to analyze the selected audio file.',
        );
      }
    },
    [onRecordHistory],
  );

  const handleFileChosen = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;

      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlayingAudio(false);
      onPlaybackActiveChange?.(false);
      setCurrentTime(0);
      setPlaybackDuration(0);

      setSelectedFile(file);
      setObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });

      void runAnalysis(file);
    },
    [onPlaybackActiveChange, runAnalysis],
  );

  const handleCancelAnalysis = () => {
    controllerRef.current?.cancel();
    setStatus('idle');
    setProgress(null);
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlayingAudio(true);
        onPlaybackActiveChange?.(true);
      } catch {
        setErrorMsg('Audio playback could not start in this browser.');
      }
    } else {
      audio.pause();
      setIsPlayingAudio(false);
      onPlaybackActiveChange?.(false);
    }
  };

  const confidenceBadge = result ? (
    <span
      className={`badge ${
        result.confidenceLevel === 'high'
          ? 'badge-success'
          : result.confidenceLevel === 'medium'
            ? 'badge-warning'
            : 'badge-danger'
      }`}
    >
      Confidence: {result.confidenceLevel.toUpperCase()} ({Math.round(result.confidence * 100)}%)
    </span>
  ) : null;

  return (
    <div className="analyzer-layout">
      <Card
        title="Local Audio File"
        subtitle="MP3, WAV, OGG, and browser-supported M4A/AAC. Files stay 100% on your device."
      >
        <div
          className="dropzone"
          data-dragging={isDragging ? 'true' : 'false'}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            handleFileChosen(dropped);
          }}
        >
          <UploadIcon width={28} height={28} />
          <p className="dropzone-title">
            {selectedFile ? selectedFile.name : 'Drop an audio file here'}
          </p>
          <p className="dropzone-hint">
            {summary
              ? `${formatDuration(summary.durationSeconds)} · ${summary.channels}ch · ${Math.round(summary.originalSampleRate / 1000)} kHz`
              : 'No file is ever uploaded or sent over the network.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              Choose Audio File
            </button>
            {selectedFile && status !== 'analyzing' ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void runAnalysis(selectedFile);
                }}
              >
                <ResetIcon />
                <span>Analyze Again</span>
              </button>
            ) : null}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            aria-label="Upload local audio file"
            accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              handleFileChosen(file);
              e.target.value = '';
            }}
          />
        </div>

        {objectUrl ? (
          <div style={{ marginTop: 14 }}>
            <audio
              ref={audioRef}
              src={objectUrl}
              preload="metadata"
              onLoadedMetadata={(e) => {
                setPlaybackDuration(e.currentTarget.duration || 0);
              }}
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
              }}
              onEnded={() => {
                setIsPlayingAudio(false);
                onPlaybackActiveChange?.(false);
              }}
            />
            <div className="player-row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  void togglePlayback();
                }}
                aria-label={isPlayingAudio ? 'Pause audio preview' : 'Play audio preview'}
              >
                {isPlayingAudio ? <PauseIcon /> : <PlayIcon />}
                <span>{isPlayingAudio ? 'Pause' : 'Play'}</span>
              </button>
              <input
                type="range"
                aria-label="Audio playback position"
                className="range-control player-scrubber"
                min={0}
                max={playbackDuration > 0 ? playbackDuration : summary?.durationSeconds ?? 1}
                step={0.1}
                value={currentTime}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setCurrentTime(t);
                  if (audioRef.current) {
                    audioRef.current.currentTime = t;
                  }
                }}
              />
              <span className="badge tabular-nums">
                {formatDuration(currentTime)} /{' '}
                {formatDuration(playbackDuration || summary?.durationSeconds || 0)}
              </span>
            </div>
          </div>
        ) : null}
      </Card>

      {status === 'analyzing' && progress ? (
        <Card title="Analyzing Tempo" subtitle={progress.message}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress.progress * 100)}
            >
              <div
                className="progress-fill"
                style={{ width: `${Math.round(progress.progress * 100)}%` }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge tabular-nums">
                {Math.round(progress.progress * 100)}% · {progress.stage}
              </span>
              <button type="button" className="btn btn-sm btn-danger" onClick={handleCancelAnalysis}>
                Cancel
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {status === 'error' && errorMsg ? (
        <StatusBanner variant="danger" role="alert">
          {errorMsg}
        </StatusBanner>
      ) : null}

      {status === 'ready' && result ? (
        <>
          {result.warnings.map((w, idx) => (
            <StatusBanner key={idx} variant="warning">
              {w}
            </StatusBanner>
          ))}

          <Card title="Estimated Tempo">
            <BpmReadout
              value={adjustedBpm > 0 ? Math.round(adjustedBpm * 10) / 10 : '--'}
              unitLabel={
                adjustedBpm !== result.primaryBpm
                  ? `BPM (Adjusted from ${result.primaryBpm})`
                  : 'BPM (Global Estimate)'
              }
              ariaLabel={`Analyzed tempo: ${adjustedBpm} BPM`}
              sublabel={
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                  {confidenceBadge}
                  <span className="badge tabular-nums">
                    Rounded: {adjustedBpm > 0 ? Math.round(adjustedBpm) : '--'} BPM
                  </span>
                </div>
              }
            />

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                justifyContent: 'center',
                marginTop: 14,
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAdjustedBpm((b) => Math.max(20, Math.round((b - 1) * 10) / 10))}
              >
                -1 BPM
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAdjustedBpm((b) => Math.min(320, Math.round((b + 1) * 10) / 10))}
              >
                +1 BPM
              </button>
              {result.halfTimeBpm > 0 ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAdjustedBpm(result.halfTimeBpm)}
                >
                  Half-time ({result.halfTimeBpm})
                </button>
              ) : null}
              {result.doubleTimeBpm > 0 ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAdjustedBpm(result.doubleTimeBpm)}
                >
                  Double-time ({result.doubleTimeBpm})
                </button>
              ) : null}
              {adjustedBpm !== result.primaryBpm && result.primaryBpm > 0 ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAdjustedBpm(result.primaryBpm)}
                >
                  Restore ({result.primaryBpm})
                </button>
              ) : null}
              {onSendToMetronome && adjustedBpm > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    onSendToMetronome(Math.min(300, Math.max(30, Math.round(adjustedBpm))))
                  }
                >
                  Open in Metronome
                </button>
              ) : null}
            </div>
          </Card>

          <div className="grid-2">
            <Card title="Alternative Tempo Candidates" subtitle="Click a candidate to apply it">
              {result.candidates.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>No clear alternatives found.</p>
              ) : (
                <div className="candidates-grid">
                  {result.candidates.map((cand) => (
                    <button
                      key={cand.bpm}
                      type="button"
                      className="segmented-btn tabular-nums"
                      aria-pressed={Math.abs(adjustedBpm - cand.bpm) < 0.2}
                      onClick={() => setAdjustedBpm(cand.bpm)}
                    >
                      {cand.bpm} BPM ({cand.relativeStrength}%)
                    </button>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Confidence Breakdown" subtitle="Derived from periodicity, separation, and section stability">
              <div className="confidence-metrics">
                <div className="metric-tile">
                  <div className="metric-tile-label">Periodicity</div>
                  <div className="metric-tile-value tabular-nums">
                    {result.confidenceBreakdown.periodicityStrength}%
                  </div>
                </div>
                <div className="metric-tile">
                  <div className="metric-tile-label">Separation</div>
                  <div className="metric-tile-value tabular-nums">
                    {result.confidenceBreakdown.candidateSeparation}%
                  </div>
                </div>
                <div className="metric-tile">
                  <div className="metric-tile-label">Section Stability</div>
                  <div className="metric-tile-value tabular-nums">
                    {result.confidenceBreakdown.sectionStability}%
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      {recentAnalyses.length > 0 ? (
        <Card
          title="Recent Local Analyses"
          subtitle="Only tempo metadata is stored locally; original audio files are never saved"
        >
          <div className="history-list">
            {recentAnalyses.map((entry) => (
              <div key={entry.id} className="history-item">
                <div>
                  <strong>{entry.fileName}</strong>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {formatDuration(entry.durationSeconds)} · {entry.confidenceLevel.toUpperCase()} ({Math.round(entry.confidence * 100)}%)
                  </div>
                </div>
                <span className="badge badge-accent tabular-nums">{entry.bpm} BPM</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
