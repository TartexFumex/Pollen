import { useState } from 'react';
import { t } from '../i18n';
import { dismissInstall, promptInstall, useInstallMode } from '../lib/install';

/** Low-key card on the home screen offering to install Pollen on the device's home screen. */
export function InstallCard() {
  const mode = useInstallMode();
  const [showSteps, setShowSteps] = useState(false);

  if (mode === 'hidden') return null;

  return (
    <div className="card install" role="region" aria-label={t.install.title}>
      <div className="row">
        <span className="badge-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="6" y="2" width="12" height="20" rx="3" />
            <path d="M12 7v7M9 11l3 3 3-3" />
          </svg>
        </span>
        <div className="grow">
          <strong>{t.install.title}</strong>
          <span className="note">{t.install.text}</span>
        </div>
      </div>

      {mode === 'ios' && showSteps && (
        <ol className="install-steps">
          <li>
            {t.install.step1[0]} <strong>{t.install.step1[1]}</strong>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M8 7l4-4 4 4" />
              <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
            </svg>
            {t.install.step1[2]}
          </li>
          <li>
            {t.install.step2[0]} <strong>{t.install.step2[1]}</strong> {t.install.step2[2]}
          </li>
          <li>
            {t.install.step3[0]} <strong>{t.install.step3[1]}</strong> {t.install.step3[2]}
          </li>
        </ol>
      )}

      <div className="install-actions">
        <button type="button" className="btn-small btn-quiet" onClick={() => dismissInstall()}>
          {t.install.later}
        </button>
        {mode === 'prompt' && (
          <button type="button" className="btn-small" onClick={() => void promptInstall()}>
            {t.install.install}
          </button>
        )}
        {mode === 'ios' && !showSteps && (
          <button type="button" className="btn-small" onClick={() => setShowSteps(true)}>
            {t.install.how}
          </button>
        )}
      </div>
    </div>
  );
}
