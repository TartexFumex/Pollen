import { useCallback, useEffect, useRef, useState } from 'react';
import { TabBar } from './components/TabBar';
import { resolveLang, setLang, t } from './i18n';
import { blendLearned, type LearnedCalib } from './lib/autocalib';
import { setupOffline } from './lib/offline';
import type { ScreenName } from './lib/screens';
import { addTrip, clearTrips, deleteTrip, listTrips, restoreTrip, loadSettings, saveSettings } from './lib/storage';
import type { Calibration as Calib, Settings, Trip } from './lib/types';
import { say, unlockAudio } from './lib/voice';
import { fmt0, safePct } from './lib/format';
import { Calibration } from './screens/Calibration';
import { Drive } from './screens/Drive';
import { Home } from './screens/Home';
import { Recap } from './screens/Recap';
import { Setup } from './screens/Setup';
import { SettingsScreen } from './screens/Settings';
import { Trips } from './screens/Trips';

export function App() {
  const [screen, setScreen] = useState<ScreenName>('home');
  const [settings, setSettings] = useState<Settings>(loadSettings);
  // Set during render so that every screen below reads the right dictionary.
  setLang(resolveLang(settings.lang));
  const [trips, setTrips] = useState<Trip[]>([]);
  const [recap, setRecap] = useState<{ trip: Trip; back: ScreenName } | null>(null);
  const [calibThenDrive, setCalibThenDrive] = useState(false);
  const [manualBack, setManualBack] = useState<ScreenName>('setup');
  const [offlineReady, setOfflineReady] = useState(false);
  const [removed, setRemoved] = useState<Trip | null>(null);
  const removedTimer = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    void listTrips().then(setTrips);
  }, []);

  useEffect(() => {
    refresh();
    setupOffline(setOfflineReady);
  }, [refresh]);

  const updateSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
  };

  const start = () => {
    unlockAudio();
    if (!settings.calibrated && !settings.demo) {
      setCalibThenDrive(true);
      setScreen('setup');
      return;
    }
    setScreen('drive');
  };

  const openCalib = () => {
    setCalibThenDrive(false);
    setScreen('setup');
  };

  const finishCalib = (s: Settings) => {
    updateSettings(s);
    setScreen(calibThenDrive ? 'drive' : 'home');
    setCalibThenDrive(false);
  };

  // Guided setup: horizon measured by the sensors, the rest is learned while driving.
  const doneSetup = (horizon: number | null) => {
    finishCalib({
      ...settings,
      calibrated: true,
      calibMode: 'auto',
      calib: { ...settings.calib, horizon: horizon ?? settings.calib.horizon },
    });
  };

  // Manual setup: the values entered are the reference.
  const saveCalib = (calib: Calib) => {
    finishCalib({ ...settings, calib, calibrated: true, calibMode: 'manuel' });
  };

  // Values offered on the manual setup page: the learned ones if we were in automatic mode.
  const manualStart: Settings =
    settings.calibMode === 'auto'
      ? {
          ...settings,
          calib: {
            ...settings.calib,
            height: settings.learned.height ?? settings.calib.height,
            lane: settings.learned.lane ?? settings.calib.lane,
          },
        }
      : settings;

  const keepLearned = (learned: LearnedCalib | null) => {
    if (!learned || learned.samples < 30 || learned.height === null || learned.lane === null) return;
    const prev = settings.learned;
    updateSettings({
      ...settings,
      learned: {
        height: blendLearned(prev.height, prev.weight, learned.height, learned.samples),
        lane: blendLearned(prev.lane, prev.weight, learned.lane, learned.samples),
        // Capped so the app adapts if you change cars or mounts.
        weight: Math.min(1500, prev.weight + learned.samples),
      },
    });
  };

  const endTrip = async (trip: Trip, learned: LearnedCalib | null) => {
    keepLearned(learned);
    const saved = await addTrip(trip);
    const p = safePct(saved);
    if (p !== null && settings.voice) say(t.app.spokenRecap(fmt0(p)));
    setRecap({ trip: saved, back: 'home' });
    setScreen('recap');
    refresh();
  };

  const openTrip = (trip: Trip, back: ScreenName) => {
    setRecap({ trip, back });
    setScreen('recap');
  };

  const removeTrip = async (trip: Trip, back: ScreenName) => {
    if (trip.id === undefined) return;
    await deleteTrip(trip.id);
    refresh();
    setRecap(null);
    setScreen(back);
    setRemoved(trip);
    window.clearTimeout(removedTimer.current);
    removedTimer.current = window.setTimeout(() => setRemoved(null), 6000);
  };

  const undoRemove = async () => {
    if (!removed) return;
    window.clearTimeout(removedTimer.current);
    const trip = removed;
    setRemoved(null);
    await restoreTrip(trip);
    refresh();
  };

  useEffect(() => () => window.clearTimeout(removedTimer.current), []);

  const tabbed = screen === 'home' || screen === 'trips' || screen === 'settings';

  return (
    <div id="app" className={screen === 'drive' ? 'wide' : undefined}>
      {screen === 'home' && (
        <Home settings={settings} trips={trips} onStart={start} onCalibrate={openCalib} onOpenTrip={(t) => openTrip(t, 'home')} />
      )}
      {screen === 'drive' && <Drive settings={settings} offlineReady={offlineReady} onStop={(t, l) => void endTrip(t, l)} />}
      {screen === 'recap' && recap && (
        <Recap trip={recap.trip} onDone={() => setScreen(recap.back)} onDelete={() => removeTrip(recap.trip, recap.back)} />
      )}
      {screen === 'trips' && <Trips trips={trips} onOpen={(t) => openTrip(t, 'trips')} />}
      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          onChange={updateSettings}
          onCalibrate={openCalib}
          onManual={() => {
            setCalibThenDrive(false);
            setManualBack('settings');
            setScreen('calib');
          }}
          onClearTrips={async () => {
            await clearTrips();
            refresh();
          }}
          offlineReady={offlineReady}
          tripCount={trips.length}
        />
      )}
      {screen === 'setup' && (
        <Setup
          settings={settings}
          doneLabel={calibThenDrive ? t.app.setupDoneDrive : t.common.save}
          onDone={doneSetup}
          onDashTop={(dashTop) => updateSettings({ ...settings, dashTop })}
          onManual={() => {
            setManualBack('setup');
            setScreen('calib');
          }}
          onCancel={() => setScreen('home')}
        />
      )}
      {screen === 'calib' && (
        <Calibration
          settings={manualStart}
          saveLabel={calibThenDrive ? t.app.saveAndStart : t.common.save}
          onSave={saveCalib}
          onCancel={() => setScreen(manualBack)}
          onAuto={() => {
            updateSettings({ ...settings, calibMode: 'auto' });
            setScreen('setup');
          }}
        />
      )}
      {removed && tabbed && (
        <div className="toast toast-undo" role="status">
          <span>{t.app.tripDeleted}</span>
          <button type="button" onClick={() => void undoRemove()}>
            {t.app.undo}
          </button>
        </div>
      )}
      {tabbed && <TabBar current={screen} onNavigate={setScreen} />}
    </div>
  );
}
