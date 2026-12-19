import { MODULES } from './navigation/modules';
import './LandingPage.css';

interface LandingPageProps {
  canInstall: boolean;
  isInstalled: boolean;
  supportsAppleHomeScreenInstall: boolean;
  onInstall: () => void;
  onSelectModule: (id: (typeof MODULES)[number]['id']) => void;
}

export function LandingPage({
  canInstall,
  isInstalled,
  supportsAppleHomeScreenInstall,
  onInstall,
  onSelectModule,
}: LandingPageProps) {
  const canInstallManually = supportsAppleHomeScreenInstall && !isInstalled;

  return (
    <div className="landing-page">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <p className="landing-eyebrow">
            <span className="landing-live-dot" aria-hidden="true" />
            A musician’s tempo toolkit
          </p>
          <h2 id="landing-title">Find the pulse.<br />Keep it local.</h2>
          <p className="landing-intro">
            Analyze a track, catch a live groove, tap out a tempo, or keep time. Four focused tools,
            right in your browser.
          </p>
          <div className="landing-actions">
            {canInstall && !isInstalled ? (
              <button type="button" className="btn btn-primary" onClick={onInstall}>
                Install BPM Studio
              </button>
            ) : canInstallManually ? (
              <a className="btn btn-primary" href="#install-guide">
                Add to Home Screen
              </a>
            ) : isInstalled ? (
              <button type="button" className="btn btn-primary" onClick={() => onSelectModule('analyzer')}>
                Explore the tools
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => onSelectModule('analyzer')}>
                Explore the tools
              </button>
            )}
            {(canInstall && !isInstalled) || canInstallManually ? (
              <button type="button" className="btn landing-secondary-action" onClick={() => onSelectModule('analyzer')}>
                Explore the tools
              </button>
            ) : null}
          </div>
          <p className="landing-availability">
            {isInstalled ? 'Ready whenever you are.' : 'No account. No uploads. Works offline after your first visit.'}
          </p>
        </div>

        <div className="landing-pulse-visual" aria-hidden="true">
          <div className="landing-pulse-orbit landing-pulse-orbit-outer" />
          <div className="landing-pulse-orbit landing-pulse-orbit-inner" />
          <div className="landing-pulse-core">
            <span>♩</span>
          </div>
          <div className="landing-pulse-wave">
            <i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i />
          </div>
        </div>
      </section>

      <section className="landing-tools" aria-labelledby="landing-tools-title">
        <div className="landing-section-heading">
          <div>
            <p className="landing-kicker">Four ways to find your tempo</p>
            <h2 id="landing-tools-title">Your tools, one tap away</h2>
          </div>
          <span className="landing-tool-count">01 — 04</span>
        </div>
        <div className="landing-feature-grid">
          {MODULES.map((module, index) => (
            <button
              type="button"
              className="landing-feature-card"
              key={module.id}
              onClick={() => onSelectModule(module.id)}
            >
              <span className="landing-feature-topline">
                <span className="landing-feature-icon">{module.icon}</span>
                <span className="landing-feature-index">0{index + 1}</span>
              </span>
              <span className="landing-feature-title">{module.label}</span>
              <span className="landing-feature-description">{module.description}</span>
              <span className="landing-feature-link">Open tool <span aria-hidden="true">↗</span></span>
            </button>
          ))}
        </div>
      </section>

      <section className="landing-value-row" aria-label="Privacy and offline use">
        <div className="landing-value-mark" aria-hidden="true">◎</div>
        <div>
          <h2>Your audio stays yours.</h2>
          <p>
            Audio files and microphone input are processed on your device. Nothing is uploaded.
            Once loaded, BPM Studio works offline, too.
          </p>
        </div>
      </section>

      <section className="landing-install" id="install-guide" aria-labelledby="install-title">
        <div className="landing-install-heading">
          <p className="landing-kicker">Take it with you</p>
          <h2 id="install-title">
            {isInstalled
              ? 'You’re all set.'
              : canInstall
                ? 'Install BPM Studio on this device.'
                : canInstallManually
                  ? 'Add BPM Studio to your home screen.'
                  : 'Use BPM Studio in this browser.'}
          </h2>
          <p>
            {isInstalled
              ? 'BPM Studio is ready whenever you are.'
              : canInstall
                ? 'Your browser supports PWA installation. Choose “Install BPM Studio” above to add it to your device.'
                : canInstallManually
                  ? 'On iPhone or iPad, open this page in Safari, tap Share, then choose Add to Home Screen.'
                  : 'This browser does not currently offer an installation option. You can still use all BPM Studio tools here.'}
          </p>
        </div>
        {canInstallManually ? (
          <div className="landing-install-steps landing-install-steps-single">
            <div className="landing-install-step">
              <span className="landing-step-number">01</span>
              <div>
                <h3>iPhone or iPad</h3>
                <p>In Safari, tap <strong>Share</strong>, then choose <strong>Add to Home Screen</strong>.</p>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
