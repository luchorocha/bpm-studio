import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useCallback, useEffect, useState } from 'react';
import { AudioAnalyzerView } from '../modules/audio-analyzer/components/AudioAnalyzerView';
import { LiveDetectorView } from '../modules/live-detector/components/LiveDetectorView';
import { MetronomeView } from '../modules/metronome/components/MetronomeView';
import { TapTempoView } from '../modules/tap-tempo/components/TapTempoView';
import { PwaUpdateBanner } from '../shared/components/PwaUpdateBanner';
import { useInstallPrompt } from '../shared/hooks/useInstallPrompt';
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus';
import { LandingPage } from './LandingPage';
import {
  addAnalyzerHistoryEntry,
  DEFAULT_PREFERENCES,
  loadPreferences,
  saveLastModule,
  saveLiveDetectorSettings,
  saveMetronomeConfig,
  saveTapTempoSettings,
  saveThemePreference,
} from '../shared/storage/preferencesStore';
import type {
  AnalyzerHistoryEntry,
  AppPreferences,
  LiveDetectorSettings,
  MetronomePersistedConfig,
  ModuleId,
  TapTempoSettings,
  ThemeMode,
} from '../shared/types/app';
import { AppShell } from './layouts/AppShell';
import { getModuleFromHash, MODULES } from './navigation/modules';

function applyThemeAttribute(theme: ThemeMode): void {
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#eef2f7');
  }
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SystemBars')) {
    try {
      void SystemBars.setStyle({
        style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {
        // Ignore bridge errors if the native plugin is unavailable in test mocks.
      });
    } catch {
      // Ignore synchronous unavailability when platform bridge is mocked.
    }
  }
}

function isStandaloneAppLaunch(): boolean {
  const displayMode =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return displayMode || iosStandalone || Capacitor.isNativePlatform();
}

export function App() {
  const isNative = Capacitor.isNativePlatform();
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [isLandingPage, setIsLandingPage] = useState(() => {
    if (isNative) return false;
    const hash = window.location.hash;
    if (hash === '' || hash === '#') return !isStandaloneAppLaunch();
    return hash === '#/home' || hash === '#install-guide';
  });
  const [activeModule, setActiveModule] = useState<ModuleId>(() => {
    return getModuleFromHash(window.location.hash) ?? DEFAULT_PREFERENCES.lastModule;
  });
  const [isAudioActive, setIsAudioActive] = useState(false);

  const isOnline = useOnlineStatus();
  const { canInstall, isInstalled, supportsAppleHomeScreenInstall, triggerInstall } = useInstallPrompt();

  useEffect(() => {
    let mounted = true;
    void loadPreferences().then((loaded) => {
      if (!mounted) return;
      setPrefs(loaded);
      applyThemeAttribute(loaded.theme);
      if (!getModuleFromHash(window.location.hash)) {
        setActiveModule(loaded.lastModule);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    applyThemeAttribute(prefs.theme);
  }, [prefs.theme]);

  useEffect(() => {
    const onHashChange = () => {
      const fromHash = getModuleFromHash(window.location.hash);
      if (fromHash) {
        setActiveModule(fromHash);
        setIsLandingPage(false);
        void saveLastModule(fromHash);
      } else if (window.location.hash === '' || window.location.hash === '#' || window.location.hash === '#/home') {
        setIsLandingPage(!isNative);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isNative]);

  const handleSelectModule = useCallback((id: ModuleId) => {
    setActiveModule(id);
    setIsLandingPage(false);
    window.location.hash = `#/${id}`;
    void saveLastModule(id);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setPrefs((prev) => {
      const nextTheme: ThemeMode = prev.theme === 'dark' ? 'light' : 'dark';
      void saveThemePreference(nextTheme);
      return { ...prev, theme: nextTheme };
    });
  }, []);

  const handleUpdateTapSettings = useCallback((next: TapTempoSettings) => {
    setPrefs((prev) => ({ ...prev, tapTempo: next }));
    void saveTapTempoSettings(next);
  }, []);

  const handleUpdateLiveSettings = useCallback((next: LiveDetectorSettings) => {
    setPrefs((prev) => ({ ...prev, liveDetector: next }));
    void saveLiveDetectorSettings(next);
  }, []);

  const handleUpdateMetronomeConfig = useCallback((next: MetronomePersistedConfig) => {
    setPrefs((prev) => ({ ...prev, metronome: next, lastBpm: next.bpm }));
    void saveMetronomeConfig(next);
  }, []);

  const handleRecordAnalyzerHistory = useCallback((entry: AnalyzerHistoryEntry) => {
    void addAnalyzerHistoryEntry(entry).then((nextHistory) => {
      setPrefs((prev) => ({
        ...prev,
        recentAnalyses: nextHistory,
        lastBpm: Math.round(entry.bpm),
      }));
    });
  }, []);

  const handleSendBpmToMetronome = useCallback(
    (bpm: number) => {
      setPrefs((prev) => {
        const nextMetronome = { ...prev.metronome, bpm };
        void saveMetronomeConfig(nextMetronome);
        return { ...prev, metronome: nextMetronome, lastBpm: bpm };
      });
      handleSelectModule('metronome');
    },
    [handleSelectModule],
  );

  const currentModule = MODULES.find((m) => m.id === activeModule) ?? MODULES[0]!;

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={handleSelectModule}
      theme={prefs.theme}
      onToggleTheme={handleToggleTheme}
      isOnline={isOnline}
      canInstall={canInstall}
      onInstall={() => {
        void triggerInstall();
      }}
      banner={<PwaUpdateBanner isAudioActive={isAudioActive} />}
    >
      {isLandingPage && !isNative ? (
        <LandingPage
          canInstall={canInstall}
          isInstalled={isInstalled || isStandaloneAppLaunch()}
          supportsAppleHomeScreenInstall={supportsAppleHomeScreenInstall}
          onInstall={() => {
            void triggerInstall();
          }}
          onSelectModule={handleSelectModule}
        />
      ) : (
        <>
          <div className="module-header">
            <h2 className="module-title">{currentModule.label}</h2>
          </div>

          {activeModule === 'analyzer' ? (
            <AudioAnalyzerView
              recentAnalyses={prefs.recentAnalyses}
              onRecordHistory={handleRecordAnalyzerHistory}
              onSendToMetronome={handleSendBpmToMetronome}
              onPlaybackActiveChange={setIsAudioActive}
            />
          ) : activeModule === 'live' ? (
            <LiveDetectorView
              settings={prefs.liveDetector}
              onUpdateSettings={handleUpdateLiveSettings}
              onSendToMetronome={handleSendBpmToMetronome}
              onActiveChange={setIsAudioActive}
            />
          ) : activeModule === 'tap' ? (
            <TapTempoView
              settings={prefs.tapTempo}
              onUpdateSettings={handleUpdateTapSettings}
              onSendToMetronome={handleSendBpmToMetronome}
            />
          ) : (
            <MetronomeView
              config={prefs.metronome}
              onUpdateConfig={handleUpdateMetronomeConfig}
              onPlaybackActiveChange={setIsAudioActive}
            />
          )}
        </>
      )}
    </AppShell>
  );
}
