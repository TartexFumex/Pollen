import { useState } from 'react';
import { dismissInstall, promptInstall, useInstallMode } from '../lib/install';

/** Carte discrète de l'accueil qui propose d'installer Pollen sur l'écran d'accueil. */
export function InstallCard() {
  const mode = useInstallMode();
  const [showSteps, setShowSteps] = useState(false);

  if (mode === 'hidden') return null;

  return (
    <div className="card install" role="region" aria-label="Installer Pollen">
      <div className="row">
        <span className="badge-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="6" y="2" width="12" height="20" rx="3" />
            <path d="M12 7v7M9 11l3 3 3-3" />
          </svg>
        </span>
        <div className="grow">
          <strong>Installer Pollen</strong>
          <span className="note">Une icône sur l'écran d'accueil, en plein écran et même sans réseau.</span>
        </div>
      </div>

      {mode === 'ios' && showSteps && (
        <ol className="install-steps">
          <li>
            Touche le bouton <strong>Partager</strong>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M8 7l4-4 4 4" />
              <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
            </svg>
            en bas de Safari (en haut sur iPad).
          </li>
          <li>
            Choisis <strong>Sur l'écran d'accueil</strong> (fais défiler la liste si besoin).
          </li>
          <li>
            Touche <strong>Ajouter</strong> : Pollen apparaît avec tes applis.
          </li>
        </ol>
      )}

      <div className="install-actions">
        <button type="button" className="btn-small btn-quiet" onClick={() => dismissInstall()}>
          Plus tard
        </button>
        {mode === 'prompt' && (
          <button type="button" className="btn-small" onClick={() => void promptInstall()}>
            Installer
          </button>
        )}
        {mode === 'ios' && !showSteps && (
          <button type="button" className="btn-small" onClick={() => setShowSteps(true)}>
            Comment faire ?
          </button>
        )}
      </div>
    </div>
  );
}
