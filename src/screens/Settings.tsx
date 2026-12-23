import { useState } from 'react';
import { LANGS, t, type LangSetting } from '../i18n';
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

const TOGGLES: ToggleKey[] = ['voice', 'vibrate', 'beep', 'demo'];

/** Language names are always written in their own language, so anyone can find theirs. */
const LANG_NAMES = { fr: 'Français', en: 'English' } as const;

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
        <h1>{t.settings.title}</h1>

        <div className="card field">
          <label htmlFor="name">{t.settings.name}</label>
          <input
            id="name"
            type="text"
            placeholder={t.settings.namePlaceholder}
            maxLength={30}
            autoComplete="given-name"
            value={settings.name}
            onChange={(e) => onChange({ ...settings, name: e.target.value })}
          />
        </div>

        <div className="card field">
          <label htmlFor="lang">{t.settings.language}</label>
          <select
            id="lang"
            value={settings.lang}
            onChange={(e) => onChange({ ...settings, lang: e.target.value as LangSetting })}
          >
            <option value="auto">{t.settings.languageAuto}</option>
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </div>

        <div className="card">
          {TOGGLES.map((key) => (
            <div className="toggle" key={key}>
              <label htmlFor={`set-${key}`}>{t.settings.toggles[key]}</label>
              <input
                id={`set-${key}`}
                type="checkbox"
                checked={settings[key]}
                onChange={(e) => onChange({ ...settings, [key]: e.target.checked })}
              />
            </div>
          ))}
          <p className="note">{t.settings.demoNote}</p>
        </div>

        <div className="card field">
          <span className="lbl">{t.settings.calibration}</span>
          <p className="note">
            {!settings.calibrated
              ? t.settings.notInstalled
              : settings.calibMode === 'auto'
                ? settings.learned.height !== null
                  ? t.settings.autoLearned(fmt1(settings.learned.height), fmt0(settings.calib.hfov))
                  : t.settings.autoLearning
                : t.settings.manual(fmt0(settings.calib.hfov), fmt1(settings.calib.height))}
          </p>
          <button type="button" className="btn btn-ghost" onClick={onCalibrate}>
            {t.settings.guided}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onManual}>
            {t.common.manualSetup}
          </button>
        </div>

        <div className="card field">
          <span className="lbl">{t.settings.data}</span>
          <p className="note">{t.settings.tripCount(tripCount)}</p>
          {clear === 'confirm' || clear === 'busy' ? (
            <div className="confirm">
              <button type="button" className="btn btn-ghost btn-danger" onClick={confirmClear} disabled={clear === 'busy'}>
                {t.settings.clear}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setClear('idle')} disabled={clear === 'busy'}>
                {t.common.cancel}
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => setClear('confirm')}>
              {t.settings.clearHistory}
            </button>
          )}
          {clear === 'done' && (
            <p className="note" role="status">
              {t.settings.cleared}
            </p>
          )}
        </div>

        <div className="card field">
          <span className="lbl">{t.settings.offline}</span>
          <p className="note">
            {offlineReady ? t.settings.offlineReady : t.settings.offlineNotReady}
          </p>
        </div>

        <div className="card field">
          <span className="lbl">{t.settings.about}</span>
          <p className="note">{t.common.disclaimer}</p>
          <p className="note">Pollen v{__APP_VERSION__}</p>
        </div>
      </div>
    </section>
  );
}
