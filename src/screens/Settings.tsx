import { useState } from 'react';
import { fmt0, fmt1 } from '../lib/format';
import type { Settings } from '../lib/types';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onCalibrate: () => void;
  onManual: () => void;
  onClearTrips: () => Promise<void>;
  offlineReady: boolean;
  tripCount: number;
}

type ToggleKey = 'voice' | 'vibrate' | 'beep' | 'demo';
type ClearState = 'idle' | 'confirm' | 'busy' | 'done';

const TOGGLES: { key: ToggleKey; label: string }[] = [
  { key: 'voice', label: 'Voix de Pollen' },
  { key: 'vibrate', label: 'Vibration en zone rouge' },
  { key: 'beep', label: 'Bip en zone rouge' },
  { key: 'demo', label: 'Mode démo (sans caméra ni GPS)' },
];

export function SettingsScreen({ settings, onChange, onCalibrate, onManual, onClearTrips, offlineReady, tripCount }: Props) {
  const [clear, setClear] = useState<ClearState>('idle');

  async function confirmClear() {
    setClear('busy');
    try {
      await onClearTrips();
      setClear('done');
    } catch {
      setClear('idle');
    }
  }

  return (
    <section className="screen">
      <div className="scroll">
        <h1>Réglages</h1>

        <div className="card field">
          <label htmlFor="name">Ton prénom</label>
          <input
            id="name"
            type="text"
            placeholder="Pour te saluer"
            maxLength={30}
            autoComplete="given-name"
            value={settings.name}
            onChange={(e) => onChange({ ...settings, name: e.target.value })}
          />
        </div>

        <div className="card">
          {TOGGLES.map(({ key, label }) => (
            <div className="toggle" key={key}>
              <label htmlFor={`set-${key}`}>{label}</label>
              <input
                id={`set-${key}`}
                type="checkbox"
                checked={settings[key]}
                onChange={(e) => onChange({ ...settings, [key]: e.target.checked })}
              />
            </div>
          ))}
          <p className="note">
            Le mode démo simule un trajet pour essayer l'appli à la maison, sans caméra ni GPS.
          </p>
        </div>

        <div className="card field">
          <span className="lbl">Calibrage</span>
          <p className="note">
            {!settings.calibrated
              ? 'Caméra pas encore installée.'
              : settings.calibMode === 'auto'
                ? settings.learned.height !== null
                  ? `Automatique. Hauteur apprise ${fmt1(settings.learned.height)} m · champ ${fmt0(settings.calib.hfov)}°.`
                  : 'Automatique. Hauteur et voie en cours d’apprentissage pendant tes premiers trajets.'
                : `Manuel. Champ ${fmt0(settings.calib.hfov)}° · hauteur ${fmt1(settings.calib.height)} m.`}
          </p>
          <button type="button" className="btn btn-ghost" onClick={onCalibrate}>
            Installation guidée
          </button>
          <button type="button" className="btn btn-ghost" onClick={onManual}>
            Réglage manuel
          </button>
        </div>

        <div className="card field">
          <span className="lbl">Données</span>
          <p className="note">
            {`${tripCount} ${tripCount > 1 ? 'trajets enregistrés' : 'trajet enregistré'} sur ce téléphone. Rien n'est envoyé.`}
          </p>
          {clear === 'confirm' || clear === 'busy' ? (
            <div className="confirm">
              <button type="button" className="btn btn-ghost btn-danger" onClick={confirmClear} disabled={clear === 'busy'}>
                Effacer
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setClear('idle')} disabled={clear === 'busy'}>
                Annuler
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => setClear('confirm')}>
              Effacer l'historique
            </button>
          )}
          {clear === 'done' && (
            <p className="note" role="status">
              Historique effacé.
            </p>
          )}
        </div>

        <div className="card field">
          <span className="lbl">Hors ligne</span>
          <p className="note">
            {offlineReady
              ? "Prête hors ligne : l'appli et le modèle de détection sont sur le téléphone."
              : "Pas encore prête hors ligne. Ouvre l'appli une fois avec du réseau."}
          </p>
        </div>

        <div className="card field">
          <span className="lbl">À propos</span>
          <p className="note">
            La distance est une estimation. Pollen ne remplace pas ta vigilance : garde les yeux sur la route.
          </p>
          <p className="note">Pollen v0.1</p>
        </div>
      </div>
    </section>
  );
}
