import type {
  AnalyzerHistoryEntry,
  AppPreferences,
  LiveDetectorSettings,
  MetronomePersistedConfig,
  ModuleId,
  TapTempoSettings,
  ThemeMode,
} from '../types/app';
import { localDb } from './db';

const PREFS_KEY = 'app-preferences-v1';
const MAX_ANALYZER_HISTORY = 10;

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'dark',
  lastModule: 'metronome',
  lastBpm: 120,
  tapTempo: {
    minBpm: 30,
    maxBpm: 300,
    inactivityResetMs: 2500,
  },
  liveDetector: {
    minBpm: 50,
    maxBpm: 260,
    sensitivity: 0.55,
  },
  metronome: {
    bpm: 120,
    timeSignatureId: '4/4',
    subdivision: 'quarter',
    soundType: 'high-click',
    volume: 0.85,
    accents: [true, false, false, false],
    compoundGrouping: 'dotted-quarter',
    countInMeasures: 0,
    fixedMeasures: null,
  },
  recentAnalyses: [],
};

function mergePreferences(stored: Partial<AppPreferences> | undefined): AppPreferences {
  if (!stored) return structuredClone(DEFAULT_PREFERENCES);
  return {
    theme: stored.theme === 'light' ? 'light' : 'dark',
    lastModule: stored.lastModule ?? DEFAULT_PREFERENCES.lastModule,
    lastBpm: typeof stored.lastBpm === 'number' ? stored.lastBpm : DEFAULT_PREFERENCES.lastBpm,
    tapTempo: {
      ...DEFAULT_PREFERENCES.tapTempo,
      ...(stored.tapTempo ?? {}),
    },
    liveDetector: {
      ...DEFAULT_PREFERENCES.liveDetector,
      ...(stored.liveDetector ?? {}),
    },
    metronome: {
      ...DEFAULT_PREFERENCES.metronome,
      ...(stored.metronome ?? {}),
      accents: Array.isArray(stored.metronome?.accents)
        ? stored.metronome.accents
        : DEFAULT_PREFERENCES.metronome.accents,
    },
    recentAnalyses: Array.isArray(stored.recentAnalyses) ? stored.recentAnalyses : [],
  };
}

export async function loadPreferences(): Promise<AppPreferences> {
  const stored = await localDb.get<Partial<AppPreferences>>(PREFS_KEY);
  return mergePreferences(stored);
}

export async function updatePreferences(
  patch: Partial<AppPreferences>,
): Promise<AppPreferences> {
  const current = await loadPreferences();
  const next = mergePreferences({ ...current, ...patch });
  await localDb.set(PREFS_KEY, next);
  return next;
}

export async function saveThemePreference(theme: ThemeMode): Promise<void> {
  await updatePreferences({ theme });
}

export async function saveLastModule(lastModule: ModuleId): Promise<void> {
  await updatePreferences({ lastModule });
}

export async function saveTapTempoSettings(tapTempo: TapTempoSettings): Promise<void> {
  await updatePreferences({ tapTempo });
}

export async function saveLiveDetectorSettings(liveDetector: LiveDetectorSettings): Promise<void> {
  await updatePreferences({ liveDetector });
}

export async function saveMetronomeConfig(metronome: MetronomePersistedConfig): Promise<void> {
  await updatePreferences({ metronome, lastBpm: metronome.bpm });
}

export async function addAnalyzerHistoryEntry(
  entry: AnalyzerHistoryEntry,
): Promise<AnalyzerHistoryEntry[]> {
  const prefs = await loadPreferences();
  const filtered = prefs.recentAnalyses.filter((item) => item.id !== entry.id);
  const nextHistory = [entry, ...filtered].slice(0, MAX_ANALYZER_HISTORY);
  await updatePreferences({ recentAnalyses: nextHistory, lastBpm: Math.round(entry.bpm) });
  return nextHistory;
}
