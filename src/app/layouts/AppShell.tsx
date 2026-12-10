import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CloseIcon, DownloadIcon, MenuIcon, MoonIcon, SunIcon } from '../../shared/components/Icons';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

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

        <div className="header-menu-wrapper" ref={menuRef}>
          <button
            type="button"
            className="btn btn-ghost header-menu-btn"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="header-menu-popover"
            aria-haspopup="menu"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
            {canInstall ? <span className="header-menu-dot" aria-hidden="true" /> : null}
          </button>

          {menuOpen ? (
            <div
              id="header-menu-popover"
              className="header-menu-popover"
              role="menu"
              aria-label="App options"
            >
              <div className="header-menu-status">
                <span className="header-menu-status-label">Connection</span>
                <span
                  className={`badge ${isOnline ? 'badge-success' : 'badge-warning'}`}
                  aria-label={isOnline ? 'Network status: Online' : 'Network status: Offline mode active'}
                >
                  <span aria-hidden="true">{isOnline ? '●' : '◐'}</span>
                  <span>{isOnline ? 'Online' : 'Offline'}</span>
                </span>
              </div>

              <button
                type="button"
                role="menuitem"
                className="header-menu-item"
                onClick={() => {
                  onToggleTheme();
                  setMenuOpen(false);
                }}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              >
                {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
              </button>

              {canInstall ? (
                <button
                  type="button"
                  role="menuitem"
                  className="header-menu-item header-menu-item-accent"
                  onClick={() => {
                    setMenuOpen(false);
                    onInstall();
                  }}
                  aria-label="Install BPM Studio app"
                >
                  <DownloadIcon />
                  <span>Install app</span>
                </button>
              ) : null}
            </div>
          ) : null}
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
