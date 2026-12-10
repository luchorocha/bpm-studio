import { beforeEach, describe, expect, it } from 'vitest';
import { localDb } from '../shared/storage/db';
import {
  addAnalyzerHistoryEntry,
  DEFAULT_PREFERENCES,
  loadPreferences,
  saveLastModule,
  saveThemePreference,
} from '../shared/storage/preferencesStore';

describe('preferencesStore (IndexedDB)', () => {
  beforeEach(async () => {
    localDb.resetConnection();
    await localDb.delete('app-preferences-v1');
  });

  it('returns default preferences when store is empty', async () => {
    const prefs = await loadPreferences();
    expect(prefs).toEqual(DEFAULT_PREFERENCES);
  });

  it('persists theme and lastModule updates', async () => {
    await saveThemePreference('light');
    await saveLastModule('tap');

    const reloaded = await loadPreferences();
    expect(reloaded.theme).toBe('light');
    expect(reloaded.lastModule).toBe('tap');
  });

  it('keeps at most 10 recent analyzer entries and updates lastBpm', async () => {
    for (let i = 0; i < 12; i++) {
      await addAnalyzerHistoryEntry({
        id: `entry-${i}`,
        fileName: `track-${i}.wav`,
        durationSeconds: 180,
        bpm: 100 + i,
        confidence: 0.9,
        confidenceLevel: 'high',
        analyzedAt: 1000 + i,
      });
    }

    const prefs = await loadPreferences();
    expect(prefs.recentAnalyses).toHaveLength(10);
    expect(prefs.recentAnalyses[0]?.id).toBe('entry-11');
    expect(prefs.lastBpm).toBe(111);
  });
});
