import type { ReactNode } from 'react';
import { DownloadIcon, MoonIcon, SunIcon } from '../../shared/components/Icons';
import type { ModuleId, ThemeMode } from '../../shared/types/app';
import { MODULES } from '../navigation/modules';

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isOnline: boolean;
  canInstall: boolean;
  onInstall: () => void;
  banner?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  activeModule,
  onSelectModule,
  theme,
  onToggleTheme,
  isOnline,
  canInstall,
  onInstall,
  banner,
  children,
}: AppShellProps) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <div className="app-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h1 className="app-brand-title">BPM Studio</h1>
            <span className="app-brand-subtitle">Local Audio Tempo Utility</span>
          </div>
        </div>

        <div className="app-header-actions">
          <span
            className={`badge ${isOnline ? 'badge-success' : 'badge-warning'}`}
            aria-label={isOnline ? 'Network status: Online' : 'Network status: Offline mode active'}
          >
            <span aria-hidden="true">{isOnline ? '●' : '◐'}</span>
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>

          {canInstall ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onInstall}
              aria-label="Install BPM Studio app"
            >
              <DownloadIcon />
              <span>Install</span>
            </button>
          ) : null}

          <button
            type="button"
            className="btn btn-sm"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="app-sidebar" aria-label="Primary module navigation">
          <nav className="sidebar-nav-list">
            {MODULES.map((mod) => {
              const isCurrent = mod.id === activeModule;
              return (
                <button
                  key={mod.id}
                  type="button"
                  className="sidebar-nav-btn"
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={() => onSelectModule(mod.id)}
                >
                  {mod.icon}
                  <span>{mod.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="sidebar-meta">
            <strong>100% Local Processing</strong>
            <p style={{ margin: '6px 0 0' }}>
              All decoding, microphone analysis, and synthesis run locally in your browser.
            </p>
          </div>
        </aside>

        <main className="app-main" id="main-content">
          {banner}
          {children}
        </main>
      </div>

      <nav className="app-bottom-nav" aria-label="Mobile module navigation">
        {MODULES.map((mod) => {
          const isCurrent = mod.id === activeModule;
          return (
            <button
              key={mod.id}
              type="button"
              className="bottom-nav-btn"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onSelectModule(mod.id)}
            >
              {mod.icon}
              <span>{mod.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
